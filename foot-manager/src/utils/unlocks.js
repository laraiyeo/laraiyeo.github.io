/**
 * unlocks.js — what is opened with coins: countries to manage and play in,
 * nations to lead at a summer tournament, and extra save slots.
 *
 * App-wide, not part of a save: what is bought counts in every save at once.
 *   • Free: FREE_COUNTRIES, and at each tournament the five weakest nations.
 *   • Pro opens everything for as long as it lasts (proStatus.js).
 *   • Bought: paid from the one wallet. The wallet takes the coins and notes
 *     the key in one step (utReducer UNLOCK), so the two can't come apart; the
 *     copy kept here is read at once, without waiting for Ultimate Team.
 *   • Countries that saves from before this were in: open for good.
 *
 * Every read is synchronous. Until storage has been read, and until it is
 * known whether this person is Pro, everything reads as open: nobody is
 * wrongly shut out.
 */
import { useEffect, useState } from "react";
import { WORLD_COUNTRIES, ALL_TIERS, tierInEdition, fictionalLeagueName } from "../data/worldLeagues";
import { isPro, proKnown, onProChange } from "./proStatus";

const KEY = "fm_unlocks_v1"; // { open: { key: when }, waiting: [slots whose country isn't known yet] }
const storage = () => require("@react-native-async-storage/async-storage").default;

/** England, and one country each from North America, South America, Asia and Oceania. */
export const FREE_COUNTRIES = ["England", "USA", "Uruguay", "South Korea", "Australia"];

/** Coins by how strong a country's clubs are (its top division, 2026/27). Any other country costs the last step. */
const COUNTRY_STEPS = [
  { coins: 30000, names: ["Spain", "Italy", "Germany", "France"] },
  { coins: 20000, names: ["Brazil", "Portugal", "Turkey", "Netherlands", "Argentina"] },
  { coins: 12000, names: ["Greece", "Mexico", "Japan", "Belgium", "Scotland", "Denmark", "Poland", "Czechia", "Saudi Arabia"] },
  { coins: 8000, names: ["Austria", "Norway", "Colombia", "UAE", "Croatia", "Ecuador", "Chile", "Romania", "Ukraine", "Sweden", "Paraguay", "Cyprus", "Peru", "Switzerland"] },
];
const COUNTRY_LAST = 5000;
/** Coins by a nation's overall. */
const NATION_STEPS = [[83, 12000], [80, 9000], [77, 6000], [74, 4000], [0, 2500]];
export const FREE_NATIONS = 5;
/** Save slots beyond the first three. */
const SLOT_PRICES = { 4: 10000, 5: 20000 };
export const EXTRA_SLOTS = Object.keys(SLOT_PRICES).map(Number);

const price = {};
COUNTRY_STEPS.forEach((s) => s.names.forEach((n) => (price[n] = s.coins)));
// (players' nationalities are written differently for a few: "United States", "Korea Republic")
const known = {};
WORLD_COUNTRIES.forEach((c) => {
  known[c.nationality] = c.country;
  known[c.country] = c.country;
});

let ready = false;
let open = {};
let waiting = [];
let wallet = null; // UTContext: { spend(key, price) → true when paid }
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());
const persist = () => storage().setItem(KEY, JSON.stringify({ open, waiting })).catch(() => {});

const free = () => !ready || !proKnown() || isPro();
const cKey = (name) => `country:${known[name] || name}`;
const nKey = (name) => `nation:${name}`;

// ── Countries ────────────────────────────────────────────────────────────────

/** May clubs of this country be picked? (a country the game has no leagues of is never shut) */
export const countryOpen = (name) => free() || !known[name] || FREE_COUNTRIES.includes(known[name]) || !!open[cKey(name)];
export const countryPrice = (name) => (!known[name] || FREE_COUNTRIES.includes(known[name]) ? 0 : price[known[name]] || COUNTRY_LAST);
/** How many countries are open now. */
export const openCountries = () => WORLD_COUNTRIES.filter((c) => countryOpen(c.country)).map((c) => c.country);

// ── Nations at a summer tournament ───────────────────────────────────────────

const nameOf = (e) => e?.nation || e?.name;
/** The five weakest of a tournament's nations ([{ name, rating }]). */
export function freeNations(entrants) {
  return [...(entrants || [])].sort((a, b) => a.rating - b.rating || String(nameOf(a)).localeCompare(String(nameOf(b)))).slice(0, FREE_NATIONS).map(nameOf);
}
/** May this nation be led at the tournament these entrants play in? */
export const nationOpen = (name, entrants) => free() || !!open[nKey(name)] || freeNations(entrants).includes(name);
export function nationPrice(name, entrants) {
  if (freeNations(entrants).includes(name)) return 0;
  const r = Math.round((entrants || []).find((e) => nameOf(e) === name)?.rating || 0);
  return NATION_STEPS.find(([from]) => r >= from)[1];
}

// ── Save slots ───────────────────────────────────────────────────────────────

export const slotOpen = (slot) => !SLOT_PRICES[slot] || free() || !!open[`slot:${slot}`];
export const slotPrice = (slot) => SLOT_PRICES[slot] || 0;

// ── Buying ───────────────────────────────────────────────────────────────────

/** UTContext hands over the wallet's way of paying. */
export function setUnlockWallet(w) {
  wallet = w;
}
/** Keys the wallet has paid for: open from now on. */
export function adoptUnlocks(paid) {
  const fresh = Object.keys(paid || {}).filter((k) => !open[k]);
  if (!fresh.length) return;
  open = { ...open, ...Object.fromEntries(fresh.map((k) => [k, paid[k]])) };
  if (ready) persist();
  tell();
}
/** Pay for a key and open it. @returns true when it is open afterwards */
function buy(key, coins) {
  if (open[key]) return true;
  if (!wallet?.spend(key, coins)) return false;
  adoptUnlocks({ [key]: Date.now() });
  return true;
}
export const unlockCountry = (name) => (countryPrice(name) ? buy(cKey(name), countryPrice(name)) : true);
export const unlockNation = (name, entrants) => (nationPrice(name, entrants) ? buy(nKey(name), nationPrice(name, entrants)) : true);
export const unlockSlot = (slot) => (slotPrice(slot) ? buy(`slot:${slot}`, slotPrice(slot)) : true);

// ── What the device remembers ────────────────────────────────────────────────

/** Countries with a division of this name (as any save may have it written). */
function countriesOfLeague(league) {
  const n = String(league || "").toLowerCase();
  if (!n) return [];
  const names = (t) => [t.name, tierInEdition(t, 26)?.name, tierInEdition(t, 27)?.name, fictionalLeagueName(t)];
  return [...new Set(ALL_TIERS.filter((t) => names(t).some((x) => x && x.toLowerCase() === n)).map((t) => t.country))];
}

let reading = null;
/**
 * Read once at the start. The first time ever, the countries of the saves that
 * are already there (listSaves, saveSystem.js) are opened for good; a save that
 * doesn't say where it is played waits until it is opened (adoptCareer).
 */
export function loadUnlocks(listSaves) {
  reading = reading || (async () => {
    try {
      const saved = JSON.parse((await storage().getItem(KEY)) || "null");
      if (saved) {
        open = { ...saved.open, ...open };
        waiting = saved.waiting || [];
      } else {
        for (const s of (await listSaves()) || []) {
          if (s.empty) continue;
          const list = known[s.country] ? [s.country] : countriesOfLeague(s.league);
          list.forEach((c) => (open = { ...open, [cKey(c)]: 1 }));
          if (!list.length) waiting.push(s.slot);
        }
        persist();
      }
      ready = true;
      tell();
    } catch (e) {
      console.warn("Unlocks couldn't be read:", e?.message || e); // (everything stays open)
    }
  })();
  return reading;
}
/** The career in this slot is open: if it was waiting to tell its country, this is it. */
export function adoptCareer(slot, country) {
  if (!ready || !waiting.includes(slot) || !country) return;
  waiting = waiting.filter((x) => x !== slot);
  if (known[country]) open = { ...open, [cKey(country)]: 1 };
  persist();
  tell();
}

/** Everything above, for a screen: it re-renders when something opens or Pro changes. */
export function useUnlocks() {
  const [, tick] = useState(0);
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    listeners.add(again);
    const off = onProChange(again);
    again(); // (something may have changed between the first render and now)
    return () => {
      listeners.delete(again);
      off();
    };
  }, []);
  return { ready: ready && proKnown(), countryOpen, countryPrice, unlockCountry, openCountries, nationOpen, nationPrice, unlockNation, slotOpen, slotPrice, unlockSlot };
}
