/**
 * sales.js — the manager puts players up for sale, like listing them for loan.
 *
 *   LIST_FOR_SALE { playerId, terms }: terms = { price, sellOn, where, weeks }
 *     price   the asking price (clubs bid up to it; well over his worth, few do)
 *     sellOn  0 / 0.1 / 0.15 / 0.2 / 0.25: a share of his next sale to another
 *             club comes back to the manager (clubs bid a little less for it)
 *     where   "any" | "league" | "country" | "abroad": where the buyer plays
 *     weeks   1–8 weeks on the market
 *   Every week on the market brings one to three offers from clubs of any
 *   league and country (the career's league and the world's simulated clubs)
 *   that he'd fit and that can afford him; they stay on the table until the
 *   listing closes, and the manager accepts one (RESPOND_SALE_OFFER) or lets
 *   them lapse. Being put up for sale hurts: his morale drops on the day and
 *   a little more every week he's on the list (a player who asked to leave is
 *   pleased instead); taken off the list he gets some of it back.
 *
 *   A transfer request (requestListings): a player who asks to leave goes on
 *   the market by himself, at a quick-sale price, for REQUEST_WEEKS weeks. The
 *   manager can sell him earlier but not take him off it; what does is getting
 *   his morale back (dynamics.REQUEST_SETTLED). Out of time, he goes to the
 *   best offer.
 *
 *   A sale to a league club puts him in its squad; to a club of another
 *   league, he leaves the career's squads (leagueAlumni files his record) and
 *   joins that club in the world's moves (state.world.moves), so the database
 *   view of the world has him there.
 *
 *   Sell-on clauses (state.sellOnClauses): when the buying club sells him on —
 *   the league's AI transfers, the world market's deals, or (a club abroad) a
 *   simulated move in a later window — the manager gets his share, by mail.
 *   Buying him back voids it; it lapses after SELL_ON_SEASONS seasons.
 *
 *   A loan club's approach (loanClubApproaches): when a player the manager
 *   loaned out comes home, the club he was at may ask to sign him for good —
 *   one offer, open for two weeks, in Team Management's Sell & Loan.
 *
 *   New arrivals (noteJoiners / isNewArrival): every player who joins the
 *   manager's squad, however he came, is stamped `joined: { s, w }`; Sell &
 *   Loan highlights him for NEW_ARRIVAL_WEEKS weeks.
 */
import { getSeasonLength } from "./weekFlow";
import { playerValue } from "./customSquad";
import { aiTransferWindow } from "./aiTransfers";
import { seeded } from "./sim";
import { hashStr } from "./fictional";
import { diff } from "./difficulty";
import { feeFreshness } from "./lastFee";
import { clubRating, homeLeague, loanListing, loanActions, isLastKeeper } from "./loans";

export const saleActions = {
  LIST_FOR_SALE: "LIST_FOR_SALE",
  CANCEL_SALE_LISTING: "CANCEL_SALE_LISTING",
  RESPOND_SALE_OFFER: "RESPOND_SALE_OFFER",
};
const SALE_ACTION_TYPES = new Set(Object.values(saleActions));
export const isSaleAction = (type) => SALE_ACTION_TYPES.has(type);

export const SELL_ON_TERMS = [
  { id: 0, label: "None" },
  { id: 0.1, label: "10%" },
  { id: 0.15, label: "15%" },
  { id: 0.2, label: "20%" },
  { id: 0.25, label: "25%" },
];
export const SALE_WHERE_TERMS = [
  { id: "any", label: "Anywhere" },
  { id: "league", label: "My league" },
  { id: "country", label: "My country" },
  { id: "abroad", label: "Abroad" },
];
export const SALE_MAX_WEEKS = 8;
export const MAX_SALE_OFFERS = 3; // new offers a week
export const MAX_PENDING_SALE_OFFERS = 9;
/** Morale: on the day he's listed, every week on the list, and back when he comes off it. */
export const SALE_LISTED_MORALE = 15;
export const SALE_WEEKLY_MORALE = 5;
export const SALE_DELIST_MORALE = 8;
export const SELL_ON_SEASONS = 6;
export const NEW_ARRIVAL_WEEKS = 2;
/** A loan club's one approach stays open this many weeks. */
export const APPROACH_WEEKS = 2;
/** A player who has asked to leave: weeks to win him back, and the share of his worth he goes for. */
export const REQUEST_WEEKS = 5;
export const REQUEST_PRICE = 0.75;
const REQUEST_MIN_SQUAD = 16; // (insolvency.MIN_SQUAD) never sold from under a squad this small

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const str = (v) => (v == null ? "" : String(v));
const money = (n) => `$${((n || 0) / 1e6).toFixed(n && n < 1e6 ? 2 : 1)}M`;
const roundFee = (v) => (v >= 1e6 ? Math.round(v / 5e4) * 5e4 : Math.max(10000, Math.round(v / 1e4) * 1e4));
/** The most a world club of this rating pays for one player (worldMarket.maxFeeFor). */
const maxFeeFor = (rating) => Math.round(4e5 * Math.exp(((rating || 60) - 55) / 5.2));
const myTeam = (state) => state?.teams?.find((t) => t.id === state.playerTeam) || null;
const playerMine = (state, id) => myTeam(state)?.players?.find((p) => str(p.id) === str(id)) || null;
const snap = (p) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, value: p.value, wage: p.wage });
const teamSnap = (t) => (t ? { id: t.id, name: t.name, color: t.teamColor || "", logo: t.teamLogoUrl || "" } : null);
const mailItem = (state, id, subject, body, extra = {}) => ({
  id: `${id}_${state.currentSeason}_${state.currentWeek}_${Math.random().toString(36).slice(2, 7)}`,
  subject,
  body,
  type: "transfer",
  read: false,
  week: state.currentWeek,
  season: state.currentSeason,
  timestamp: Date.now(),
  ...extra,
});
/** Mail about a sale: "Go to" Team Management's Sell & Loan tab. */
const MARKET_LINK = { screen: "TeamManagement", params: { tab: "market" } };
const withMail = (state, mails) => (mails.length ? { ...state, mailbox: [...mails, ...(state.mailbox || [])].slice(0, 200) } : state);
const setMorale = (state, playerId, delta) =>
  delta
    ? {
        ...state,
        teams: state.teams.map((t) =>
          t.id === state.playerTeam ? { ...t, players: t.players.map((p) => (str(p.id) === str(playerId) ? { ...p, morale: clamp(Math.round((p.morale ?? 75) + delta), 5, 100) } : p)) } : t,
        ),
      }
    : state;
const wantsOut = (state, id) => (state?.dynamics?.requests || []).some((x) => str(x) === str(id));

/**
 * What he's worth on the market: his transfer value, or — when that lags
 * (a young player's database value) — about what his OVR, age, position and
 * potential say (customSquad.playerValue). A player who has just been sold is
 * worth that fee, and it takes most of a season to wear off (lastFee.js).
 */
export function saleWorth(player, state) {
  if (!player) return 0;
  let profile = 0;
  try {
    const ovr = player.overall || 50;
    profile = playerValue({ overall: ovr, age: player.age || 25, position: player.position || "MID", potential: Math.max(ovr, player.potential || ovr) });
  } catch (e) {
    profile = 0;
  }
  const usual = Math.max(player.value || 0, Math.round(profile * 0.9));
  return Math.round(usual - (usual - (player.value || 0)) * feeFreshness(player, state));
}

/** The live sale listing (or a loan club's approach) for a player, if any. */
export function saleListing(state, playerId) {
  return (state?.saleListings || []).find((l) => l && l.active && str(l.playerId) === str(playerId)) || null;
}
export const pendingSaleOffers = (l) => (l?.offers || []).filter((o) => o.status === "pending");

/** Can he be listed for sale now? */
export function canListForSale(state, player) {
  if (!player) return { ok: false, reason: "Player not found." };
  if (player.isLoan) return { ok: false, reason: "He is on loan to you from another club." };
  if (player.loanOut || player.loanedOut) return { ok: false, reason: "He is away on loan." };
  const l = saleListing(state, player.id);
  if (l && l.kind !== "approach") return { ok: false, reason: l.kind === "request" ? "He has asked to leave and is already on the transfer list." : "Already on the transfer list." };
  if (isLastKeeper(state, player)) return { ok: false, reason: "He's your only goalkeeper: sign or promote another keeper before selling him." };
  return { ok: true };
}

/** Terms with every field filled in and in range. */
export function normalizeSaleTerms(terms, player, state) {
  const t = terms || {};
  const price = Math.max(10000, Math.round(Number(t.price) || saleWorth(player, state) || 100000));
  return {
    price,
    sellOn: SELL_ON_TERMS.some((x) => x.id === t.sellOn) ? t.sellOn : 0,
    where: SALE_WHERE_TERMS.some((x) => x.id === t.where) ? t.where : "any",
    weeks: clamp(Math.round(Number(t.weeks) || 3), 1, SALE_MAX_WEEKS),
  };
}

/**
 * Clubs that would buy him: league clubs and the world's clubs (every other
 * league, at home and abroad) he'd fit — about their level or better, a
 * young player a little below — and what each could pay at most.
 * @returns [{ team, fit, rating, abroad, league: { key, name, country, flag }, maxPay }]
 */
export function saleSuitors(state, player, where = "any") {
  if (!player) return [];
  const ovr = player.overall || 50;
  const youth = (player.age || 25) <= 21 ? 4 : (player.age || 25) <= 24 ? 2 : 0;
  const old = (player.age || 25) >= 32 ? -3 : 0;
  const home = homeLeague(state);
  const out = [];
  const fits = (fit) => fit >= -5 && fit <= 12;
  if (where !== "abroad") {
    for (const t of state?.teams || []) {
      if (t.id === state.playerTeam || t.guest || t.tournamentSide || !(t.players || []).length || (t.players || []).length >= 30) continue;
      const rating = clubRating(t);
      const fit = ovr - rating + youth + old;
      if (!fits(fit)) continue;
      out.push({ team: t, fit, rating, abroad: false, league: home, maxPay: Math.max(0, (t.budget || 0) * 0.6) });
    }
  }
  const world = state?.world;
  if (where !== "league" && world?.leagues && world?.teams) {
    const inLeague = new Set((state.teams || []).filter((t) => !t.guest).map((t) => str(t.id)));
    for (const [key, lg] of Object.entries(world.leagues)) {
      if (key === world.userLeague) continue;
      const meta = world.meta?.[key] || {};
      const country = meta.country || "";
      if (where === "country" && home.country && country !== home.country) continue;
      if (where === "abroad" && (!country || country === home.country)) continue;
      for (const id of lg.teams || []) {
        const w = world.teams[str(id)];
        if (!w || inLeague.has(str(id))) continue;
        const rating = w.rating || 60;
        const fit = ovr - rating + youth + old;
        if (!fits(fit)) continue;
        out.push({
          team: { id: str(id), name: w.name, shortName: w.short, teamColor: w.color || "", teamLogoUrl: w.logo || "" },
          fit,
          rating,
          abroad: true,
          league: { key, name: meta.name || key, country, flag: meta.flag || "" },
          maxPay: maxFeeFor(rating) * 1.3,
        });
      }
    }
  }
  return out;
}

/** For the listing form: how many clubs could afford him at this price, and how likely offers are. */
export function saleTermsOutlook(state, player, terms) {
  const t = normalizeSaleTerms(terms, player, state);
  const worth = saleWorth(player, state);
  const all = saleSuitors(state, player, t.where);
  const clubs = all.filter((x) => x.maxPay >= t.price * 0.7).length;
  const ratio = worth ? t.price / worth : 1;
  const odds = !clubs ? "none" : ratio <= 1.1 && clubs >= 5 ? "good" : ratio <= 1.45 && clubs >= 2 ? "fair" : "slim";
  return { clubs, odds, worth, terms: t };
}

/** "$12.0M · 15% sell-on · anywhere · 3 weeks on the market" */
export function saleTermsText(terms) {
  if (!terms) return "";
  const where = SALE_WHERE_TERMS.find((x) => x.id === terms.where);
  return [
    `asking ${money(terms.price)}`,
    terms.sellOn ? `${Math.round(terms.sellOn * 100)}% sell-on` : null,
    where && where.id !== "any" ? where.label.toLowerCase().replace("my ", "your ") : "anywhere",
    terms.weeks ? `${terms.weeks} week${terms.weeks === 1 ? "" : "s"} on the market` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "🇩🇪 Bundesliga · Germany" — where an offer's club plays. */
export const saleOfferWhere = (o) => [o?.flag ? `${o.flag} ${o.leagueName || ""}`.trim() : o?.leagueName, o?.country].filter(Boolean).join(" · ");

/**
 * A club's bid (`x`: a suitor), or null when it won't get near the asking
 * price. Most bid close to what he's worth — a bigger club a little more —
 * up to the asking price; a sell-on clause takes a little off.
 */
export function makeSaleOffer(state, player, x, terms, rng = Math.random) {
  const t = normalizeSaleTerms(terms, player, state);
  const worth = saleWorth(player, state);
  const level = clamp(1 + (x.rating - (player.overall || 50)) * 0.02, 0.85, 1.2);
  const keen = clamp(0.82 + (x.fit || 0) * 0.01 + rng() * 0.3, 0.75, 1.2);
  const clubMax = Math.min(worth * level * keen * (1 - t.sellOn * 0.6), x.maxPay);
  if (clubMax < t.price * 0.7) return null;
  const amount = diff(state, "bid") * (clubMax >= t.price ? (rng() < 0.4 ? t.price : t.price * (0.85 + rng() * 0.15)) : clubMax * (0.94 + rng() * 0.06));
  return offerFrom(state, player, x, Math.min(t.price, roundFee(amount), dealCap(player, state, worth)), t.sellOn);
}

/** Nobody pays more for a player than he has just cost: the most a club bids, freed again over the season after his last transfer. */
function dealCap(player, state, worth) {
  const f = feeFreshness(player, state);
  return f > 0 ? Math.max(10000, Math.floor((worth * (1 + (1 - f) * 0.45)) / 1e4) * 1e4) : Infinity;
}

/** An offer's record: the club, where it plays, the fee (and the sell-on clause it accepts). */
function offerFrom(state, player, x, amount, sellOn = 0) {
  return {
    id: `so_${player.id}_${x.team.id}_${state.currentSeason}_${state.currentWeek}_${Math.random().toString(36).slice(2, 6)}`,
    teamId: x.team.id,
    teamName: x.team.name,
    teamColor: x.team.teamColor || "",
    teamLogoUrl: x.team.teamLogoUrl || "",
    abroad: !!x.abroad,
    leagueKey: x.league?.key || null,
    leagueName: x.league?.name || "",
    country: x.league?.country || "",
    flag: x.league?.flag || "",
    rating: Math.round(x.rating || 60),
    amount,
    sellOn,
    status: "pending",
  };
}

/** Pick n suitors, from different leagues and countries where possible, the best fits first (a little luck). */
function pickSuitors(list, n, rng) {
  const scored = list.map((x) => ({ x, sc: -Math.abs((x.fit || 0) - 2) + rng() * 4 })).sort((a, b) => b.sc - a.sc);
  const pool = scored.slice(0, 24).map((y) => y.x);
  const picked = [];
  const leagues = new Set();
  const countries = new Set();
  for (const pass of [0, 1, 2]) {
    for (const x of pool) {
      if (picked.length >= n) break;
      if (picked.includes(x)) continue;
      const lk = x.league?.key || "?";
      const ck = x.league?.country || lk;
      if (pass === 0 && (leagues.has(lk) || countries.has(ck))) continue;
      if (pass === 1 && leagues.has(lk)) continue;
      picked.push(x);
      leagues.add(lk);
      countries.add(ck);
    }
  }
  return picked;
}

// ── The reducer ─────────────────────────────────────────────────────────────
export function saleReducer(state, action) {
  const p = action.payload || {};
  if (action.type === saleActions.LIST_FOR_SALE) return listForSale(state, p.playerId, p.terms);
  if (action.type === saleActions.CANCEL_SALE_LISTING) return cancelSaleListing(state, p.playerId);
  if (action.type === saleActions.RESPOND_SALE_OFFER) return respondSaleOffer(state, p);
  return state;
}

function listForSale(state, playerId, rawTerms) {
  const p = playerMine(state, playerId);
  if (!canListForSale(state, p).ok) return state;
  const terms = normalizeSaleTerms(rawTerms, p, state);
  const prev = saleListing(state, p.id); // a loan club's approach: its offer stays on the table
  const hit = wantsOut(state, p.id) ? -5 : SALE_LISTED_MORALE;
  const listing = {
    playerId: p.id,
    playerName: p.name,
    position: p.position,
    overall: p.overall,
    kind: "list",
    listedSeason: state.currentSeason,
    listedWeek: state.currentWeek,
    terms,
    weeks: terms.weeks,
    ticks: 0,
    offers: prev ? pendingSaleOffers(prev) : [],
    passed: [],
    moraleLost: hit,
    active: true,
    status: "listed",
  };
  const s = {
    ...state,
    saleListings: [listing, ...(state.saleListings || []).filter((l) => str(l.playerId) !== str(p.id))].slice(0, 60),
  };
  return setMorale(s, p.id, -hit);
}

function closeListing(state, l, status, { restore = true } = {}) {
  const s = {
    ...state,
    saleListings: (state.saleListings || []).map((x) => (x === l ? { ...x, active: false, status, offers: (x.offers || []).map((o) => (o.status === "pending" ? { ...o, status: status === "sold" ? "declined" : "lapsed" } : o)) } : x)),
  };
  // Off the list: he gets some of his morale back (never more than he lost)
  return restore && l.kind !== "approach" && l.moraleLost > 0 ? setMorale(s, l.playerId, Math.min(SALE_DELIST_MORALE, l.moraleLost)) : s;
}

function cancelSaleListing(state, playerId) {
  const l = saleListing(state, playerId);
  if (l?.kind === "request") return state; // his wish, not the manager's: only better morale changes his mind
  return l ? closeListing(state, l, "cancelled") : state;
}

function respondSaleOffer(state, { playerId, offerId, accept }) {
  const l = saleListing(state, playerId);
  const offer = l?.offers?.find((o) => o.id === offerId && o.status === "pending");
  if (!offer) return state;
  if (!accept) {
    const next = { ...l, offers: l.offers.map((o) => (o.id === offerId ? { ...o, status: "rejected" } : o)) };
    // A loan club's approach is its one offer: turned down, it's over
    if (l.kind === "approach") return { ...state, saleListings: state.saleListings.map((x) => (x === l ? { ...next, active: false, status: "rejected" } : x)) };
    return { ...state, saleListings: state.saleListings.map((x) => (x === l ? next : x)) };
  }
  const sold = sellPlayerTo(state, playerId, offer);
  if (sold === state) return state;
  return {
    ...sold,
    saleListings: (sold.saleListings || []).map((x) =>
      str(x.playerId) === str(playerId) && x.active
        ? { ...x, active: false, status: "sold", soldTo: offer.teamName, offers: x.offers.map((o) => (o.id === offerId ? { ...o, status: "accepted" } : o.status === "pending" ? { ...o, status: "declined" } : o)) }
        : x,
    ),
  };
}

/**
 * Sell one of the manager's players to a club (an offer: teamId, teamName,
 * amount, abroad?, league fields, sellOn?). A league club takes him into its
 * squad; a club of another league takes him off the career's books and into
 * the world's moves.
 */
export function sellPlayerTo(state, playerId, offer) {
  const me = myTeam(state);
  const p = playerMine(state, playerId);
  if (!me || !p || p.isLoan || !offer) return state;
  const fee = Math.max(0, Math.round(offer.amount || 0));
  const leagueClub = offer.abroad ? null : state.teams.find((t) => !t.guest && str(t.id) === str(offer.teamId));
  const wt = offer.abroad ? state.world?.teams?.[str(offer.teamId)] : null;
  if (!leagueClub && !wt) return state;
  const buyer = leagueClub || { id: str(offer.teamId), name: wt.name || offer.teamName, teamColor: wt.color || offer.teamColor || "", teamLogoUrl: wt.logo || offer.teamLogoUrl || "" };
  const hist = (p.teamHistory || []).map((h, i, arr) => (i === arr.length - 1 && !h.endSeason ? { ...h, endSeason: state.currentSeason, endWeek: state.currentWeek } : h));
  const { joined, ...rest } = p;
  const moved = {
    ...rest,
    teamId: buyer.id,
    teamName: buyer.name,
    lastTransferSeason: state.currentSeason,
    teamHistory: [...hist, { teamId: buyer.id, teamName: buyer.name, teamColor: buyer.teamColor || "", teamLogoUrl: buyer.teamLogoUrl || "", startSeason: state.currentSeason, startWeek: state.currentWeek }],
  };
  let s = {
    ...state,
    teams: state.teams.map((t) => {
      if (t.id === me.id) return { ...t, players: t.players.filter((x) => str(x.id) !== str(p.id)), budget: (t.budget || 0) + fee };
      if (leagueClub && t.id === leagueClub.id) return { ...t, players: [...t.players.filter((x) => str(x.id) !== str(p.id)), moved], budget: (t.budget || 0) - fee };
      return t;
    }),
  };
  // Abroad: he joins that club in the world's deals (the database view of the world has him there)
  if (!leagueClub && s.world) s = { ...s, world: { ...s.world, moves: [...(s.world.moves || []), { id: str(p.id), from: str(me.id), to: str(buyer.id), s: state.currentSeason, w: state.currentWeek, fee }] } };
  // Off the loan list too
  const ll = loanListing(s, p.id);
  if (ll) s = { ...s, loanedPlayers: s.loanedPlayers.map((x) => (x === ll ? { ...x, active: false, status: "cancelled", offers: (x.offers || []).map((o) => (o.status === "pending" ? { ...o, status: "withdrawn" } : o)) } : x)) };
  const where = offer.abroad && (offer.leagueName || offer.country) ? ` (${[offer.leagueName, offer.country].filter(Boolean).join(", ")})` : "";
  const pct = Number(offer.sellOn) || 0;
  s = {
    ...s,
    finances: [
      { id: `fin_sell_${p.id}_${Date.now()}`, type: "transfer_out", description: `Sold ${p.name} to ${buyer.name}`, amount: fee, balance: (me.budget || 0) + fee, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now() },
      ...(s.finances || []),
    ].slice(0, 400),
    transferHistory: [
      ...(s.transferHistory || []),
      { type: "OUT", playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: fee, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), fromTeam: me.name, fromTeamId: me.id, toTeam: buyer.name, toTeamId: buyer.id, toTeamColor: buyer.teamColor || "", toTeamLogoUrl: buyer.teamLogoUrl || "", ...(offer.abroad ? { abroad: true } : {}), ...(pct ? { sellOn: pct } : {}) },
    ],
    ...(pct
      ? {
          sellOnClauses: [
            ...(s.sellOnClauses || []),
            { playerId: p.id, playerName: p.name, position: p.position, age: p.age, buyerId: str(buyer.id), buyerName: buyer.name, abroad: !leagueClub, pct, fee, s: state.currentSeason, w: state.currentWeek, rating: offer.rating || null, status: "open" },
          ].slice(-80),
        }
      : {}),
  };
  return withMail(s, [
    mailItem(
      state,
      `mail_sell_${p.id}`,
      `Player Sold: ${p.name}`,
      `${p.name} (${p.position}, ${p.overall} OVR) has been sold to ${buyer.name}${where} for ${money(fee)}. The funds have been added to your budget.${pct ? `\n\nYou keep a ${Math.round(pct * 100)}% sell-on clause: when ${buyer.name} sell him on, ${Math.round(pct * 100)}% of the fee comes to you.` : ""}`,
      {
        playerId: p.id,
        data: { kind: "transfer", direction: "out", playerId: p.id, player: snap(p), fee, from: teamSnap(me), to: { id: buyer.id, name: buyer.name, color: buyer.teamColor || "", logo: buyer.teamLogoUrl || "" }, ...(pct ? { sellOn: pct } : {}) },
      },
    ),
  ]);
}

// ── Transfer requests ───────────────────────────────────────────────────────
/** What a player who wants out goes for: a quick sale. */
export const requestPrice = (p) => roundFee((p?.value || saleWorth(p)) * REQUEST_PRICE);

/**
 * Keeps the market in step with the dressing room: everyone who has asked to
 * leave (state.dynamics.requests) is on it, and a player who has taken his
 * request back is off it. Runs after the weekly morale round and a talk.
 */
export function requestListings(state) {
  const wants = new Set((state?.dynamics?.requests || []).map(str));
  const open = (state?.saleListings || []).filter((l) => l?.active && l.kind === "request");
  let s = state;
  const mails = [];
  for (const l of open) {
    if (wants.has(str(l.playerId)) && playerMine(s, l.playerId)) continue;
    const stays = playerMine(s, l.playerId);
    s = closeListing(s, l, "withdrawn", { restore: false });
    if (stays) mails.push(mailItem(s, `mail_req_off_${l.playerId}`, `${l.playerName} wants to stay`, `${l.playerName} has taken back his transfer request: his morale is up again and he is off the transfer list.`, { type: "dynamics", playerId: l.playerId }));
  }
  for (const id of wants) {
    const p = playerMine(s, id);
    const prev = p && saleListing(s, p.id);
    if (!p || p.isLoan || p.loanOut || p.loanedOut || prev?.kind === "request") continue;
    const listing = {
      playerId: p.id, playerName: p.name, position: p.position, overall: p.overall, kind: "request", listedSeason: s.currentSeason, listedWeek: s.currentWeek,
      terms: { price: requestPrice(p), sellOn: 0, where: "any", weeks: REQUEST_WEEKS }, weeks: REQUEST_WEEKS, ticks: 0, tickKey: `${s.currentSeason}|${s.currentWeek}`,
      offers: prev ? pendingSaleOffers(prev) : [], passed: [], moraleLost: 0, active: true, status: "listed",
    };
    s = { ...s, saleListings: [listing, ...(s.saleListings || []).filter((l) => str(l.playerId) !== str(p.id))].slice(0, 60) };
  }
  return withMail(s, mails);
}

/** Out of time: he goes to the best offer on the table (or the best a club will make today). */
function sellOnRequest(state, playerId) {
  const l = saleListing(state, playerId);
  const p = playerMine(state, playerId);
  if (!l || !p) return state;
  const seniors = (myTeam(state).players || []).filter((x) => !x.isLoan && !x.loanOut && !x.loanedOut).length;
  const wait = (why) => ({
    ...state,
    saleListings: state.saleListings.map((x) => (x === l ? { ...x, weeks: (x.ticks || 0) + 1 } : x)),
    ...(l.held ? {} : { mailbox: [mailItem(state, `mail_req_wait_${p.id}`, `${p.name} still wants to go`, why, { playerId: p.id, link: MARKET_LINK }), ...(state.mailbox || [])].slice(0, 200) }),
  });
  const hold = (why) => {
    const s = wait(why);
    return { ...s, saleListings: s.saleListings.map((x) => (x.active && str(x.playerId) === str(p.id) ? { ...x, held: true } : x)) };
  };
  if (isLastKeeper(state, p)) return hold(`${p.name}'s five weeks are up, but he is your only goalkeeper. He goes as soon as you have another one.`);
  if (seniors <= REQUEST_MIN_SQUAD) return hold(`${p.name}'s five weeks are up, but the squad is too small to let him go. He leaves once you have more than ${REQUEST_MIN_SQUAD} players.`);
  let s = state;
  let best = pendingSaleOffers(l).filter((o) => o.abroad ? state.world?.teams?.[str(o.teamId)] : state.teams.some((t) => !t.guest && str(t.id) === str(o.teamId))).sort((a, b) => b.amount - a.amount)[0];
  if (!best) {
    const price = l.terms?.price || requestPrice(p);
    const x = saleSuitors(state, p, "any").sort((a, b) => Math.min(b.maxPay, price) - Math.min(a.maxPay, price) || b.fit - a.fit)[0];
    if (!x) return hold(`${p.name}'s five weeks are up, but no club has come in for him yet. He goes to the first one that does.`);
    best = offerFrom(state, p, x, Math.min(price, roundFee(Math.max(10000, Math.min(x.maxPay, price) * 0.85))));
    s = { ...state, saleListings: state.saleListings.map((y) => (y === l ? { ...y, offers: [...(y.offers || []), best] } : y)) };
  }
  const sold = respondSaleOffer(s, { playerId: p.id, offerId: best.id, accept: true });
  if (sold === s) return state;
  const next = { ...sold, dynamics: { ...(sold.dynamics || {}), requests: (sold.dynamics?.requests || []).filter((x) => str(x) !== str(p.id)) } };
  return withMail(next, [mailItem(state, `mail_req_sold_${p.id}`, `${p.name} has got his move`, `${p.name} asked to leave and five weeks later he was still unhappy, so he was sold to the best offer: ${best.teamName}, ${money(best.amount)}.`, { type: "dynamics", playerId: p.id })]);
}

// ── The weekly tick ─────────────────────────────────────────────────────────
/**
 * ADVANCE_WEEK: offers for listed players (and the week's morale cost),
 * listings that run out, loan clubs' approaches that lapse, sell-on clauses.
 */
export function salesWeek(state) {
  if (!state?.playerTeam) return state;
  let s = state;
  const list = s.saleListings || [];
  if (list.some((l) => l?.active)) {
    const mails = [];
    const due = []; // transfer requests whose time is up
    let morale = [];
    const next = list.map((l) => {
      if (!l?.active) return l;
      // Once a week (ADVANCE_WEEK can pass through the hooks twice: a bye week settled first)
      const key = `${s.currentSeason}|${s.currentWeek}`;
      if (l.tickKey === key) return l;
      const p = playerMine(s, l.playerId);
      if (!p || p.loanOut) return { ...l, active: false, status: "cancelled" };
      const ticks = (l.ticks || 0) + 1;
      const pending = pendingSaleOffers(l);
      if (l.kind === "request" && ticks > (l.weeks || 1)) {
        due.push(p.id);
        return { ...l, ticks };
      }
      if (ticks > (l.weeks || 1)) {
        if (l.kind === "approach") {
          mails.push(mailItem(s, `mail_sale_lapsed_${p.id}`, `${l.offers?.[0]?.teamName || "The club"} move on`, `${l.offers?.[0]?.teamName || "The club"} waited two weeks for an answer about ${p.name} and have moved on: their offer has lapsed.`, { playerId: p.id }));
          return { ...l, ticks, active: false, status: "expired", offers: (l.offers || []).map((o) => (o.status === "pending" ? { ...o, status: "lapsed" } : o)) };
        }
        mails.push(
          mailItem(
            s,
            `mail_sale_expired_${p.id}`,
            `Off the transfer list: ${p.name}`,
            (l.offers || []).length
              ? `No offer for ${p.name} was accepted in time, so he has been taken off the transfer list.${pending.length ? ` ${pending.length} offer${pending.length === 1 ? "" : "s"} lapsed.` : ""} He's relieved to stay.`
              : `No club met your terms for ${p.name} in ${l.weeks} week${l.weeks === 1 ? "" : "s"} on the transfer list, so he has been taken off it. He's relieved to stay.`,
            { playerId: p.id },
          ),
        );
        if (l.moraleLost > 0) morale.push([p.id, Math.min(SALE_DELIST_MORALE, l.moraleLost)]);
        return { ...l, ticks, active: false, status: "expired", offers: (l.offers || []).map((o) => (o.status === "pending" ? { ...o, status: "lapsed" } : o)) };
      }
      if (l.kind === "approach") return { ...l, ticks };
      // A week on the list: it wears on him (a player who asked to leave doesn't mind)
      let lost = l.moraleLost || 0;
      if (!wantsOut(s, p.id)) {
        morale.push([p.id, -SALE_WEEKLY_MORALE]);
        lost += SALE_WEEKLY_MORALE;
      }
      // New offers: clubs that fit him and can get near the price, from different leagues
      const rng = Math.random;
      const asked = new Set([...(l.offers || []).map((o) => str(o.teamId)), ...(l.passed || []).map(str)]);
      const suitors = saleSuitors(s, p, l.terms?.where).filter((x) => !asked.has(str(x.team.id)));
      const room = Math.max(0, MAX_PENDING_SALE_OFFERS - pending.length);
      const roll = rng();
      const want = Math.min(room, MAX_SALE_OFFERS, roll < 0.2 ? 3 : roll < 0.6 ? 2 : 1);
      const fresh = [];
      const passed = [];
      for (const x of pickSuitors(suitors, Math.min(suitors.length, want * 3), rng)) {
        if (fresh.length >= want) break;
        const o = makeSaleOffer(s, p, x, l.terms, rng);
        if (o) fresh.push(o);
        else passed.push(str(x.team.id));
      }
      if (fresh.length) {
        const left = (l.weeks || 1) - ticks;
        mails.push(
          mailItem(
            s,
            `mail_sale_offer_${p.id}`,
            fresh.length > 1 ? `${fresh.length} offers for ${p.name}` : `Offer for ${p.name}`,
            (l.kind === "request" ? `${p.name} has asked to leave.\n\n` : "") + fresh.map((o) => `${o.teamName}${o.leagueName ? ` (${o.leagueName}${o.country ? `, ${o.country}` : ""})` : ""} bid ${money(o.amount)} for ${p.name}.`).join("\n") +
              `\n\nYour asking price: ${money(l.terms?.price)}${l.terms?.sellOn ? ` with a ${Math.round(l.terms.sellOn * 100)}% sell-on clause` : ""}. Accept one in Team Management (Sell & Loan); offers stay open until the listing closes${left > 0 ? ` in ${left} week${left === 1 ? "" : "s"}` : " after this week"}.${l.kind === "request" ? " If he is still unhappy then, he goes to the best offer." : ""}`,
            { playerId: p.id, link: MARKET_LINK, data: { kind: "saleOffer", playerId: p.id, player: snap(p), offers: fresh } },
          ),
        );
      }
      return { ...l, ticks, moraleLost: lost, offers: [...(l.offers || []), ...fresh], passed: [...(l.passed || []), ...passed] };
    });
    const key = `${s.currentSeason}|${s.currentWeek}`;
    s = { ...s, saleListings: next.map((l, i) => (l !== list[i] && l?.ticks !== list[i]?.ticks ? { ...l, tickKey: key } : l)) };
    for (const [id, d] of morale) s = setMorale(s, id, d);
    s = withMail(s, mails);
    for (const id of due) s = sellOnRequest(s, id);
  }
  return sellOnWeek(s);
}

// ── Sell-on clauses ─────────────────────────────────────────────────────────
const after = (x, c) => (x.s || x.season || 0) > c.s || ((x.s || x.season || 0) === c.s && (x.w ?? x.week ?? 0) > c.w);
const inLeagueNow = (state, id) => {
  for (const t of state.teams || []) if (!t.guest && (t.players || []).some((p) => str(p.id) === str(id))) return t;
  return null;
};

/** Pay the clauses whose player has been sold on (and close the ones that lapsed). */
export function sellOnWeek(state) {
  const list = state?.sellOnClauses;
  if (!list?.some((c) => c.status === "open")) return state;
  const me = myTeam(state);
  if (!me) return state;
  const season = state.currentSeason || 1;
  const week = state.currentWeek || 1;
  const retired = new Set((state.retiredIds || []).map(str));
  const pays = [];
  let changed = false;
  const next = list.map((c) => {
    if (c.status !== "open") return c;
    if (season - c.s > SELL_ON_SEASONS || retired.has(str(c.playerId))) {
      changed = true;
      return { ...c, status: "lapsed" };
    }
    // Bought back by the manager: the clause is void
    if (playerMine(state, c.playerId)) {
      changed = true;
      return { ...c, status: "void" };
    }
    let sale = null;
    if (!c.abroad) {
      const t = (state.transferHistory || []).find((x) => str(x.playerId) === str(c.playerId) && str(x.fromTeamId) === str(c.buyerId) && !x.loan && !x.released && after(x, c));
      if (t) sale = { fee: t.amount || 0, toId: t.toTeamId, toName: t.toTeam };
      else if (!inLeagueNow(state, c.playerId) && !(state.loansAbroad || []).some((e) => str(e?.player?.id) === str(c.playerId))) {
        // His club has left the league (or let him go): follow him in the world from here
        changed = true;
        return { ...c, abroad: true };
      }
    } else {
      const m = (state.world?.moves || []).find((x) => str(x.id) === str(c.playerId) && str(x.from) === str(c.buyerId) && !x.loan && after(x, c));
      if (m) sale = { fee: m.fee || 0, toId: m.to, toName: state.world?.teams?.[str(m.to)]?.name || "a club abroad" };
      else if (aiTransferWindow(week, season) && (season > c.s || week - c.w >= 20)) {
        // A club abroad sells him on in a later window (seeded: a reload never changes it)
        const r = seeded(hashStr(`sellon|${c.playerId}|${season}|${week}`));
        const age = (c.age || 25) + (season - c.s);
        const chance = age <= 23 ? 0.05 : age <= 28 ? 0.035 : age <= 31 ? 0.015 : 0.005;
        if (r() < chance) {
          const dest = pickDestination(state, c, r);
          if (dest) {
            const growth = age <= 23 ? 1.15 + r() * 0.8 : age <= 28 ? 0.9 + r() * 0.5 : 0.55 + r() * 0.35;
            sale = { fee: roundFee((c.fee || 100000) * growth), toId: dest.id, toName: dest.name, sim: true };
          }
        }
      }
    }
    if (!sale) return c;
    changed = true;
    if (str(sale.toId) === str(state.playerTeam)) return { ...c, status: "void" };
    const cut = Math.round((sale.fee * c.pct) / 1000) * 1000;
    pays.push({ c, sale, cut });
    return { ...c, status: cut > 0 ? "paid" : "lapsed", paid: cut, soldOnTo: sale.toName, soldOnFee: sale.fee, paidS: season, paidW: week };
  });
  if (!changed) return state;
  let s = { ...state, sellOnClauses: next };
  // Simulated moves abroad go into the world's deals (the database player moves there)
  const simMoves = pays.filter((x) => x.sale.sim && s.world).map((x) => ({ id: str(x.c.playerId), from: str(x.c.buyerId), to: str(x.sale.toId), s: season, w: week, fee: x.sale.fee }));
  if (simMoves.length) s = { ...s, world: { ...s.world, moves: [...(s.world.moves || []), ...simMoves] } };
  const total = pays.reduce((n, x) => n + x.cut, 0);
  if (total > 0) {
    let bal = me.budget || 0;
    s = {
      ...s,
      teams: s.teams.map((t) => (t.id === me.id ? { ...t, budget: (t.budget || 0) + total } : t)),
      finances: [
        ...pays.filter((x) => x.cut > 0).map((x) => {
          bal += x.cut;
          return { id: `fin_sellon_${x.c.playerId}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, type: "transfer_out", description: `Sell-on clause: ${x.c.playerName} (${x.c.buyerName} → ${x.sale.toName})`, amount: x.cut, balance: bal, week, season, timestamp: Date.now() };
        }),
        ...(s.finances || []),
      ].slice(0, 400),
    };
    s = withMail(
      s,
      pays.filter((x) => x.cut > 0).map((x) =>
        mailItem(s, `mail_sellon_${x.c.playerId}`, `Sell-on clause pays out: ${x.c.playerName}`, `${x.c.buyerName} have sold ${x.c.playerName} to ${x.sale.toName} for ${money(x.sale.fee)}. Your ${Math.round(x.c.pct * 100)}% sell-on clause brings in ${money(x.cut)}, added to your budget.`, {
          playerId: x.c.playerId,
          data: { kind: "sellOn", playerId: x.c.playerId, fee: x.sale.fee, cut: x.cut, pct: x.c.pct, from: x.c.buyerName, to: x.sale.toName },
        }),
      ),
    );
  }
  return s;
}

/** A club a step up from the one that bought him (the world's clubs), for a simulated sale. */
function pickDestination(state, c, r) {
  const teams = state.world?.teams;
  if (!teams) return null;
  const base = teams[str(c.buyerId)]?.rating || c.rating || 65;
  // (never the career's own league: its squads live in state.teams)
  const career = new Set([...(state.teams || []).map((t) => str(t.id)), ...(state.world?.leagues?.[state.world?.userLeague]?.teams || []).map(str)]);
  const cands = Object.entries(teams).filter(([id, w]) => id !== str(c.buyerId) && !career.has(id) && (w.rating || 60) >= base - 1 && (w.rating || 60) <= base + 8);
  if (!cands.length) return null;
  const [id, w] = cands[Math.floor(r() * cands.length)];
  return { id, name: w.name };
}

// ── A loan club's approach ──────────────────────────────────────────────────
/**
 * Players just back from a loan out (`returned`: [{ player, team }] — the
 * club he was at): that club may ask to sign him for good. One offer each,
 * open for APPROACH_WEEKS weeks, more likely when he played a lot there.
 */
export function loanClubApproaches(state, returned, rng = Math.random) {
  if (!returned?.length || !state?.playerTeam) return state;
  const mails = [];
  const fresh = [];
  for (const { player: p, team } of returned) {
    if (!p || !team || saleListing(state, p.id)) continue;
    const apps = p.statistics?.[state.currentSeason]?.appearances || 0;
    const chance = clamp(0.3 + Math.min(apps, 25) * 0.012 + ((p.age || 25) <= 23 ? 0.1 : 0), 0.3, 0.75);
    if (rng() >= chance) continue;
    const leagueClub = !team.abroad ? state.teams.find((t) => !t.guest && str(t.id) === str(team.id)) : null;
    const wt = !leagueClub ? state.world?.teams?.[str(team.id)] : null;
    if (!leagueClub && !wt) continue;
    const rating = leagueClub ? clubRating(leagueClub) : wt.rating || team.rating || 60;
    const lg = leagueClub ? homeLeague(state) : { key: team.leagueKey || null, name: team.leagueName || "", country: team.country || "", flag: team.flag || "" };
    const x = { team: leagueClub || { id: str(team.id), name: wt.name || team.name, teamColor: wt.color || team.teamColor || "", teamLogoUrl: wt.logo || team.teamLogoUrl || "" }, fit: (p.overall || 50) - rating, rating, abroad: !leagueClub, league: lg, maxPay: leagueClub ? Math.max(0, (leagueClub.budget || 0) * 0.6) : maxFeeFor(rating) * 1.3 };
    // They bid about what he's worth (they know him well), if they can afford it
    const worth = saleWorth(p, state);
    const level = clamp(1 + (rating - (p.overall || 50)) * 0.02, 0.85, 1.2);
    const bid = Math.min(worth * level * (0.9 + rng() * 0.2), x.maxPay);
    if (bid < worth * 0.6) continue;
    const offer = offerFrom(state, p, x, Math.min(roundFee(bid), dealCap(p, state, worth)), 0);
    fresh.push({ playerId: p.id, playerName: p.name, position: p.position, overall: p.overall, kind: "approach", listedSeason: state.currentSeason, listedWeek: state.currentWeek, weeks: APPROACH_WEEKS, ticks: 0, terms: null, offers: [{ ...offer, approach: true }], passed: [], moraleLost: 0, active: true, status: "listed" });
    mails.push(
      mailItem(
        state,
        `mail_sale_approach_${p.id}`,
        `${offer.teamName} want to keep ${p.name}`,
        `${p.name} impressed at ${offer.teamName} during his loan, and they'd like to sign him permanently: they offer ${money(offer.amount)}. It's their one offer — accept or decline it in Team Management (Sell & Loan) within ${APPROACH_WEEKS} weeks.`,
        { playerId: p.id, link: MARKET_LINK, data: { kind: "saleOffer", approach: true, playerId: p.id, player: snap(p), offers: [offer] } },
      ),
    );
  }
  if (!fresh.length) return state;
  return withMail({ ...state, saleListings: [...fresh, ...(state.saleListings || [])].slice(0, 60) }, mails);
}

// ── New arrivals ────────────────────────────────────────────────────────────
const SKIP_JOIN = new Set(["LOAD_GAME", "INITIALIZE_GAME", "INITIALIZE_GAME_WITH_DATA", "INIT_WORLD", "TAKE_JOB"]);

/**
 * After an action: players who weren't in the manager's squad before and are
 * now get `joined: { s, w }` (players coming back from a loan out are not new).
 */
export function noteJoiners(prev, next, action) {
  if (!prev?.teams || !next?.teams || prev.teams === next.teams || !prev.playerTeam || prev.playerTeam !== next.playerTeam) return next;
  if (action && SKIP_JOIN.has(action.type)) return next;
  const before = myTeam(prev);
  const now = myTeam(next);
  if (!before || !now || before.players === now.players || !(before.players || []).length) return next;
  const had = new Set(before.players.map((p) => str(p.id)));
  const fresh = now.players.filter((p) => !had.has(str(p.id)) && !p.joined);
  if (!fresh.length) return next;
  const backs = new Set(
    (next.transferHistory || [])
      .slice(-60)
      .filter((t) => t.loanReturn && t.season === next.currentSeason && t.week === next.currentWeek)
      .map((t) => str(t.playerId)),
  );
  const ids = new Set(fresh.filter((p) => !backs.has(str(p.id))).map((p) => str(p.id)));
  if (!ids.size) return next;
  const stamp = { s: next.currentSeason || 1, w: next.currentWeek || 1 };
  return { ...next, teams: next.teams.map((t) => (t === now ? { ...t, players: t.players.map((p) => (ids.has(str(p.id)) ? { ...p, joined: stamp } : p)) } : t)) };
}

/** Weeks since he joined (no stamp — an old save: his last move into the club), or null. */
export function weeksSinceJoined(state, p) {
  let j = p?.joined;
  if (!j && p) {
    const hist = state?.transferHistory || [];
    for (let i = hist.length - 1; i >= Math.max(0, hist.length - 120) && !j; i--) {
      const t = hist[i];
      if (str(t.playerId) === str(p.id) && str(t.toTeamId) === str(state.playerTeam) && !t.loanReturn && t.season != null) j = { s: t.season, w: t.week || 1 };
    }
  }
  if (!j) return null;
  const len = getSeasonLength(state) || 38;
  return Math.max(0, ((state.currentSeason || 1) - j.s) * len + (state.currentWeek || 1) - (j.w || 1));
}
/** Joined in the last NEW_ARRIVAL_WEEKS weeks. */
export function isNewArrival(state, p) {
  const n = weeksSinceJoined(state, p);
  return n != null && n < NEW_ARRIVAL_WEEKS;
}
