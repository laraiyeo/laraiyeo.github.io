/**
 * tournaments.js — international summer tournaments the manager can take
 * charge in: the World Cup, the continental championships and the Club World
 * Cup (data/tournamentData.js has the calendar, formats and hosts).
 *
 * Flow
 *  1. About two weeks before the last league week a must-answer mail lists
 *     that summer's tournaments; the manager enters one or stays with his club
 *     (`state.tournamentEntry`). Several in one summer → only one can be entered.
 *  2. When the season is closed (ADVANCE_SEASON) and he entered, the career is
 *     in tournament mode (`state.tournament`) before the new season's first
 *     week: pick a nation (or club) → pick 22 players → the draw → groups of
 *     four → single-match knockout to a winner. His matches go through the
 *     normal match day (a "tournament view" of the state, tournamentMode.js);
 *     everyone else's are simulated with the same engine as AI league games.
 *  3. At the final whistle: awards (Golden Ball / Boot / Glove, Best Young
 *     Player), honours for the players (`state.tournamentHonours`, shown on
 *     their player screens), the roll of honour (`state.tournamentHistory`).
 *     "Back to club" ends tournament mode and the club season starts as usual.
 *
 * The club career is never touched by a tournament match: tournament teams,
 * fixtures and stats live in `state.tournament` and are thrown away (apart
 * from the history and honours) when it closes.
 *
 * Pure. Reducer: tournamentReducer (actions in TOURNAMENT_ACTIONS), hooks:
 * tournamentHooks (invitation mail, the manager's answer, the start).
 */
import {
  TOURNAMENTS,
  TOURNAMENT_ORDER,
  NATIONS,
  NATION_BY_NAME,
  nationId,
  HOSTS,
  HOST_CITIES,
  PAST_WINNERS,
  CWC_EXTRA_CLUBS,
  COUNTRY_CONFED,
  COUNTRY_NATION,
} from "../data/tournamentData";
import { TIER_BY_KEY } from "../data/worldLeagues";
import { BASE_YEAR } from "./schedule";
import { editionInfo, editionOf } from "./edition";
import { seeded, seededShuffle } from "./sim";
import { hashStr, fakeTeamName } from "./fictional";
import { generatedSquadRows } from "./world";
import { getSeasonLength } from "./weekFlow";
import { simulateWeekMatches, processAIMatchStats } from "./matchSimulation";
import { resolveShootout } from "./cup";
import { decidedText } from "./extraTime";
import { TOURNAMENT_ACTIONS } from "./tournamentMode";
import { registerDrawSource, attachDraw } from "./draws";
import { flagEmoji } from "./flags";
import { matchLogEntries, foldIntlIntoCareer } from "./intlStats";
import { worldPool, worldPoolReady, squadAt } from "./worldSim";
import { ageDbRow } from "./worldPlayers";
import { playSide } from "./cupSim";
import { simulateScore, settleLevel } from "./sim";
import { fakePlayerName } from "./fictional";
import { tournamentPrizeLines } from "./tournamentPrizes";
import { pay } from "./clubReducer";

export { TOURNAMENT_ACTIONS };

export const SQUAD_SIZE = 22;
/**
 * A club that qualified for the Club World Cup takes its whole squad (like a
 * European campaign): no 22 to name. Nations still pick 22.
 */
export const wholeSquad = (T) => !!T && T.kind === "clubs" && !!T.auto;
/** The manager's club squad for the Club World Cup: everyone not out on loan. */
export function clubTournamentSquad(state) {
  const team = (state?.teams || []).find((t) => str(t.id) === str(state?.playerTeam));
  const retired = new Set((state?.retiredIds || []).map(str));
  return (team?.players || []).filter((p) => !p.loanedOut && !retired.has(str(p.id))).map((p) => ({ id: str(p.id), player: p, club: team.name, mine: true }));
}
/** Positions of an AI squad of 22 (the manager picks his own). */
export const SQUAD_QUOTA = { GK: 3, DEF: 7, MID: 7, FWD: 5 };
const POS = ["GK", "DEF", "MID", "FWD"];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const str = (v) => (v == null ? "" : String(v));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ── Calendar ─────────────────────────────────────────────────────────────────

/** Year of the summer at the end of club season `season` (season 1 = 2025/26 → 2026). */
export const summerYear = (season) => BASE_YEAR + Math.max(1, Number(season) || 1);

/** Tournament keys played in the summer of `year`, most prestigious first. */
export const tournamentsForYear = (year) => TOURNAMENT_ORDER.filter((k) => TOURNAMENTS[k].years(year));

/** Display name: "FIFA World Cup 2026" / "World Championship 2026" (unlicensed). */
export function tournamentName(key, year, realNames = true, short = false) {
  const def = TOURNAMENTS[key];
  if (!def) return "Tournament";
  const n = (short ? def.short : def.names)[realNames === false ? 1 : 0];
  return year ? `${n} ${year}` : n;
}

/** The next few summers and what is played in each (for the Home card / hall of fame). */
export function upcomingSummers(fromSeason, count = 4) {
  return Array.from({ length: count }, (_, i) => {
    const year = summerYear(fromSeason + i);
    return { season: fromSeason + i, year, keys: tournamentsForYear(year) };
  });
}

/** Hosts of an edition (later editions rotate between the confederation's big nations). */
export function hostsFor(key, year) {
  const fixed = HOSTS[key]?.[year];
  if (fixed) return fixed;
  const def = TOURNAMENTS[key];
  if (def.kind === "clubs") return ["United States"];
  const confeds = Object.keys(def.slots).filter((c) => c !== "PLAYOFF");
  const pool = NATIONS.filter((n) => confeds.includes(n.confed) && n.level >= 72);
  return pool.length ? [pool[hashStr(`${key}|${year}|host`) % pool.length].name] : [];
}

/** One-line format: "48 nations · 12 groups of 4 · Round of 32". */
export function formatLine(key) {
  const d = TOURNAMENTS[key];
  return `${d.field} ${d.kind === "clubs" ? "clubs" : "nations"} · ${d.groups} groups of 4 · ${koRoundName(d.ko)}`;
}

export const koRoundName = (teams) => (teams === 2 ? "Final" : teams === 4 ? "Semi-finals" : teams === 8 ? "Quarter-finals" : `Round of ${teams}`);

/** Every round of an edition: three group matchdays, then the knockout rounds. */
export function roundList(def) {
  const out = [1, 2, 3].map((n) => ({ n, name: `Group stage · Matchday ${n}`, short: `MD${n}`, stage: "group" }));
  for (let t = def.ko, i = 0; t >= 2; t /= 2, i++) out.push({ n: 4 + i, name: koRoundName(t), short: t === 2 ? "Final" : t === 4 ? "SF" : t === 8 ? "QF" : `R${t}`, stage: "ko", ko: i, teams: t });
  return out;
}

/** Calendar date of a round (and the day within it) as { iso, label }. */
function roundDate(def, year, round, k = 0) {
  const [m, d] = def.start || [5, 14];
  // Group matchdays five days apart (each over four days), a rest, then a knockout round every four days
  const offset = round <= 3 ? (round - 1) * 5 + (k % 4) : 16 + (round - 4) * 4 + (k % 2);
  const dt = new Date(year, m, d + offset, 12);
  return { iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`, label: `${DAYS[dt.getDay()]} ${dt.getDate()} ${MONTHS[dt.getMonth()]}` };
}

// ── Invitation ───────────────────────────────────────────────────────────────

export const inviteMailId = (year) => `mail_tourn_invite_${year}`;

/** This summer's tournaments the manager can be offered: national sides only (a Club World Cup is earned by the club, never chosen). */
export function enterableTournaments(state, year) {
  return tournamentsForYear(year).filter((k) => TOURNAMENTS[k].kind !== "clubs");
}

export const cwcMailId = (year) => `mail_cwc_qual_${year}`;

/** The summer's club tournament (a Club World Cup), when there is one and a full field of clubs (world careers). */
export function clubTournamentFor(state, year) {
  return tournamentsForYear(year).find((k) => TOURNAMENTS[k].kind === "clubs" && qualifyClubs(state, k, year).length >= TOURNAMENTS[k].field) || null;
}

/** Is the manager's club in this summer's Club World Cup? (decided two weeks before the season ends, then fixed) */
export function clubQualified(state, year) {
  const q = state?.cwcQual;
  if (q?.year === year) return q.mine && q.clubId === str(state.playerTeam) ? q.key : null;
  const key = clubTournamentFor(state, year);
  return key && qualifyClubs(state, key, year).some((e) => e.mine) ? key : null;
}

/** Two weeks before the end of the season: the club qualified for the Club World Cup (no choice — it plays, like in Europe). */
function sendClubQualification(state, year) {
  if (state.cwcQual?.year === year) return state;
  const key = clubTournamentFor(state, year);
  if (!key) return state;
  const field = qualifyClubs(state, key, year);
  const me = field.find((e) => e.mine);
  let s = { ...state, cwcQual: { year, key, mine: !!me, clubId: str(state.playerTeam) } };
  if (!me) return s;
  const rn = state.realNames !== false;
  const name = tournamentName(key, year, rn);
  const hosts = hostsFor(key, year);
  const confedOf = (c) => field.filter((e) => e.confed === c).length;
  const mail = {
    id: cwcMailId(year),
    subject: `We're in the ${name}!`,
    summary: `${me.name} will play at the ${name} this summer${hosts.length ? ` in ${hosts.join(" & ")}` : ""}. ${formatLine(key)}.`,
    body:
      `${me.name} have qualified for the ${name}${hosts.length ? `, hosted by ${hosts.join(" & ")}` : ""}. ` +
      `${field.length} clubs from every continent take part (${confedOf("UEFA")} from Europe, ${confedOf("CONMEBOL")} from South America and the rest from the other confederations): ${formatLine(key)}.\n\n` +
      "There is nothing to decide — like a European campaign, the club plays in it. When the season ends your whole squad travels and you lead it through the groups and the knockout rounds. " +
      "Two weeks before the final you will hear about this summer's national-team tournaments, should you want to manage at one afterwards.",
    type: "cup",
    read: false,
    week: state.currentWeek,
    season: state.currentSeason,
    timestamp: Date.now(),
    data: { kind: "tournamentInvite", year, keys: [key], qualified: true, clubId: me.id },
  };
  s = { ...s, tournamentEntry: { year, key, auto: true, season: state.currentSeason, at: Date.now() }, mailbox: [mail, ...(s.mailbox || [])] };
  return s;
}

/** About two weeks before the last league week: which tournament (if any) this summer? */
export function maybeSendInvite(state) {
  if (!state?.playerTeam || state.sacked || state.tournament) return state;
  const seasonLength = getSeasonLength(state);
  if ((state.currentWeek || 1) < seasonLength - 2) return state;
  const year = summerYear(state.currentSeason);
  if (state.tournamentEntry?.year === year) return state;
  // The club's Club World Cup place comes first: the national-team invitation waits for it
  const withClub = sendClubQualification(state, year);
  if (withClub.tournamentEntry?.year === year) return withClub;
  return inviteMail(withClub, year);
}

/** The national-team invitation (sent before the summer, or during a Club World Cup the club plays in). */
function inviteMail(state, year, { during = null } = {}) {
  const id = inviteMailId(year);
  if ((state.mailbox || []).some((m) => m.id === id)) return state;
  const done = new Set((state.tournamentHistory || []).filter((h) => h.year === year).map((h) => h.key));
  const keys = enterableTournaments(state, year).filter((k) => !done.has(k));
  if (!keys.length) return state;
  const rn = state.realNames !== false;
  const names = keys.map((k) => tournamentName(k, year, rn));
  const several = keys.length > 1;
  const lines = keys.map((k) => {
    const d = TOURNAMENTS[k];
    const hosts = hostsFor(k, year);
    return `• ${tournamentName(k, year, rn)} — ${formatLine(k)}${hosts.length ? `. Hosts: ${hosts.join(", ")}` : ""}.${d.kind === "clubs" ? " You would take charge of one of the 32 clubs." : " You would pick the nation you represent."}`;
  });
  const mail = {
    id,
    subject: several ? `Summer ${year}: ${names.length} tournaments — will you manage at one?` : `Summer ${year}: ${names[0]} — will you manage?`,
    summary: during
      ? `The ${during} ends in two weeks. ${several ? `Will you manage a national side at one of these ${names.length} tournaments afterwards?` : `Will you take a national side to the ${names[0]} afterwards?`}`
      : `The season ends in two weeks. ${several ? `Will you manage a national side at one of these ${names.length} summer tournaments?` : `Will you take a national side to the ${names[0]} this summer?`}`,
    body:
      (during ? `The ${during} ends in two weeks, and the summer brings ${several ? "several tournaments" : `the ${names[0]}`}. ` : `The season ends in two weeks and the summer brings ${several ? "several tournaments" : `the ${names[0]}`}. `) +
      `Federations have asked whether you would take charge of a side for ${several ? "one of them" : "it"}:\n\n${lines.join("\n")}\n\n` +
      (several ? "They are played at the same time, so you can only manage at one. " : "") +
      "The five lowest rated nations take you for free; the others are opened once with coins, or all of them with Pro. " +
      "Pick a nation, choose 22 players from its pool and lead them through the groups and the knockout rounds. Your club's next season starts when you're back.",
    type: "general",
    read: false,
    week: state.currentWeek,
    season: state.currentSeason,
    timestamp: Date.now(),
    requiresReply: true,
    data: { kind: "tournamentInvite", year, keys, ...(during ? { after: true } : {}) },
    // (the first answer keeps the summer free: automated play-throughs stay with the club)
    choices: [
      during
        ? { label: "Head back to the club afterwards", hint: "Rest, plan and scout for next season", effect: {} }
        : { label: "Stay with the club this summer", hint: "Rest, plan and scout for next season", effect: {} },
      ...keys.map((k) => ({
        label: `Manage at the ${tournamentName(k, year, rn)}`,
        hint: `${formatLine(k)}${several ? " — the only one you can enter" : ""}`,
        primary: true,
        effect: { tournament: k, tournamentYear: year },
      })),
    ],
  };
  return { ...state, mailbox: [mail, ...(state.mailbox || [])] };
}

/** The manager answered an invitation: remember the entry (or that he declined). */
export function syncEntry(state) {
  const mails = (state?.mailbox || []).filter((m) => m?.data?.kind === "tournamentInvite" && m.answered && m.answered !== "(lapsed)");
  let s = state;
  for (const m of mails) {
    const year = m.data.year;
    const choice = (m.choices || []).find((c) => c.label === m.answered);
    const key = choice?.effect?.tournament && TOURNAMENTS[choice.effect.tournament] ? choice.effect.tournament : null;
    // Asked during the Club World Cup: what follows it
    if (m.data.after) {
      if (s.tournamentEntry?.year === year && s.tournamentEntry.auto && !("next" in s.tournamentEntry)) s = { ...s, tournamentEntry: { ...s.tournamentEntry, next: key } };
      continue;
    }
    if (s.tournamentEntry?.year === year) continue;
    s = { ...s, tournamentEntry: { year, key, season: m.season, at: m.answeredAt || Date.now() } };
  }
  return s;
}

/** Entered and declined summers (for the hall of fame). */
export const entryFor = (state, year) => (state?.tournamentEntry?.year === year ? state.tournamentEntry : null);

// ── Qualification ────────────────────────────────────────────────────────────

function nationEntrant(n, extra = {}) {
  return { id: nationId(n.name), name: n.name, nation: n.name, confed: n.confed, rating: n.level, color: n.color, code: n.code, ...extra };
}

/** The nations that qualify for an edition (hosts always), strongest first. */
export function qualifyNations(key, year) {
  const def = TOURNAMENTS[key];
  const hosts = hostsFor(key, year);
  const form = (n) => n.level + ((hashStr(`${key}|${year}|${n.name}`) % 700) / 100 - 3.5);
  const picked = new Map();
  hosts.forEach((h) => NATION_BY_NAME[h] && picked.set(h, nationEntrant(NATION_BY_NAME[h], { host: true })));
  const ranked = [...NATIONS].sort((a, b) => form(b) - form(a));
  for (const [confed, slots] of Object.entries(def.slots)) {
    if (confed === "PLAYOFF") continue;
    let have = [...picked.values()].filter((e) => e.confed === confed).length;
    for (const n of ranked) {
      if (have >= slots) break;
      if (n.confed !== confed || picked.has(n.name)) continue;
      picked.set(n.name, nationEntrant(n));
      have++;
    }
  }
  // Inter-confederation play-off places: the best of the rest outside Europe
  for (const n of ranked) {
    if (picked.size >= def.field) break;
    if (picked.has(n.name) || n.confed === "UEFA" || !def.slots[n.confed]) continue;
    picked.set(n.name, nationEntrant(n, { playoff: true }));
  }
  for (const n of ranked) {
    if (picked.size >= def.field) break;
    if (!picked.has(n.name)) picked.set(n.name, nationEntrant(n));
  }
  return [...picked.values()].slice(0, def.field).sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0) || b.rating - a.rating);
}

/** Country (and confederation) of every top-division club of the world. */
function worldClubs(state) {
  const world = state?.world;
  if (!world) return [];
  const out = [];
  for (const [key, lg] of Object.entries(world.leagues || {})) {
    const tier = TIER_BY_KEY[key];
    const meta = world.meta?.[key] || {};
    const level = tier?.level || meta.level || 1;
    if (level !== 1) continue;
    const country = tier?.country || meta.country || "";
    const confed = COUNTRY_CONFED[country];
    if (!confed) continue;
    for (const id of lg.teams || []) {
      const c = world.teams?.[id];
      if (!c) continue;
      const nation = COUNTRY_NATION[country] || country;
      out.push({ id: `cwc_${id}`, clubId: String(id), name: c.name, nation, country, confed, rating: Math.round((c.rating || 65) * 10) / 10, color: c.color || "#3A6EA5", logo: c.logo || "", dbId: c.dbId ?? null });
    }
  }
  return out;
}

/** 32 clubs of a Club World Cup (12 European, 6 South American, …, a host club). */
export function qualifyClubs(state, key, year) {
  const def = TOURNAMENTS[key];
  const rn = state?.realNames !== false;
  const me = str(state?.playerTeam);
  const all = worldClubs(state);
  const extras = CWC_EXTRA_CLUBS.map(([name, confed, nation, rating, color]) => ({
    id: `cwc_x_${name.replace(/[^A-Za-z]/g, "").toLowerCase()}`,
    name: rn ? name : fakeTeamName(name, color),
    nation,
    country: nation,
    confed,
    rating,
    color,
    logo: "",
    dbId: null,
    generated: true,
  }));
  // A European / continental title in the last four seasons books a place
  const mine = (state?.teams || []).find((t) => str(t.id) === me);
  const champ = (mine?.trophies || []).some((t) => (t.season || 0) >= (state.currentSeason || 1) - 4 && /champions|libertadores|continental/i.test(t.name || ""));
  // Once decided (two weeks before the season ends) the manager's club keeps its place, or stays out
  const frozen = state?.cwcQual?.year === year && state.cwcQual.key === key ? state.cwcQual : null;
  const bonus = (c) => (frozen ? (c.clubId === frozen.clubId ? (frozen.mine ? 1000 : -1000) : 0) : c.clubId === me && champ ? 50 : 0);
  const form = (c) => c.rating + ((hashStr(`${key}|${year}|${c.id}`) % 300) / 100 - 1.5) + bonus(c);
  // (a country with a league in this world sends its own clubs)
  const covered = new Set(all.map((c) => c.nation));
  const pool = [...all, ...extras.filter((c) => !covered.has(c.nation))].sort((a, b) => form(b) - form(a));
  const picked = [];
  const perCountry = {};
  const take = (confed, n, cap) => {
    let have = 0;
    for (const c of pool) {
      if (have >= n) break;
      if (c.confed !== confed || picked.includes(c)) continue;
      if ((perCountry[c.country] || 0) >= cap) continue;
      picked.push(c);
      perCountry[c.country] = (perCountry[c.country] || 0) + 1;
      have++;
    }
  };
  take("UEFA", def.slots.UEFA, 2);
  take("CONMEBOL", def.slots.CONMEBOL, 4);
  take("CONCACAF", def.slots.CONCACAF, 2);
  take("AFC", def.slots.AFC, 2);
  take("CAF", def.slots.CAF, 1);
  take("OFC", def.slots.OFC, 1);
  // Host club: the best club of the host country not already in
  const host = hostsFor(key, year)[0];
  const hostClub = pool.find((c) => !picked.includes(c) && (c.nation === host || c.country === host));
  if (hostClub) picked.push({ ...hostClub, host: true });
  for (const c of pool) {
    if (picked.length >= def.field) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return picked.slice(0, def.field).map((c) => ({ ...c, mine: c.clubId === me })).sort((a, b) => b.rating - a.rating);
}

// ── A new edition ────────────────────────────────────────────────────────────

/** Tournament mode for an entered edition: first job, pick the side. */
export function createTournament(state, key, year) {
  const def = TOURNAMENTS[key];
  if (!def) return null;
  const rn = state.realNames !== false;
  const entrants = def.kind === "clubs" ? qualifyClubs(state, key, year) : qualifyNations(key, year);
  return {
    v: 1,
    id: `${key}_${year}`,
    key,
    year,
    season: state.currentSeason,
    name: tournamentName(key, year, rn),
    short: tournamentName(key, year, rn, true),
    kind: def.kind,
    region: def.region,
    color: def.color,
    hosts: hostsFor(key, year),
    phase: "pick", // pick → squad → play → done
    entrants,
    userId: null,
    teams: [],
    matches: [],
    groups: [],
    draw: null,
    ko: [],
    round: 0,
    stats: {},
    dynamics: {},
    userOut: false,
    result: null,
  };
}

/** Did the manager's answer for the summer that just ended enter a tournament? Start it. */
export function startIfEntered(prev, next) {
  if (!next?.playerTeam || next.tournament || next.sacked) return next;
  const year = summerYear(prev.currentSeason);
  const entry = next.tournamentEntry?.year === year ? next.tournamentEntry : prev.tournamentEntry?.year === year ? prev.tournamentEntry : null;
  if (!entry?.key) return next;
  if ((next.tournamentHistory || []).some((h) => h.id === `${entry.key}_${year}` && h.managed)) return next;
  let t = createTournament(next, entry.key, year);
  if (!t) return next;
  if (entry.auto) {
    // Qualified with the club: no side to pick, and the whole squad travels
    const own = t.entrants.find((e) => e.mine);
    if (!own) return next;
    t = { ...t, phase: "squad", userId: own.id, auto: true };
    const mail = {
      id: `mail_tourn_${t.id}_start`,
      subject: `${t.name}: the squad travels`,
      body: `The season is over and the ${t.name} is about to begin${t.hosts.length ? ` in ${t.hosts.join(" & ")}` : ""}. ${own.name} are one of ${t.entrants.length} clubs there, and the whole squad goes — there are no 22 to name. Start the tournament from the Home screen.`,
      type: "cup",
      read: false,
      week: 1,
      season: next.currentSeason,
      timestamp: Date.now(),
    };
    return { ...next, tournament: t, mailbox: [mail, ...(next.mailbox || [])] };
  }
  const mail = {
    id: `mail_tourn_${t.id}_start`,
    subject: `${t.name}: choose your ${t.kind === "clubs" ? "club" : "nation"}`,
    body: `The season is over and the ${t.name} is about to begin. ${t.entrants.length} ${t.kind === "clubs" ? "clubs have" : "nations have"} qualified${t.hosts.length ? ` (hosts: ${t.hosts.join(", ")})` : ""}. Pick the ${t.kind === "clubs" ? "club" : "nation"} you will lead on the Home screen, then name your 22.`,
    type: "general",
    read: false,
    week: 1,
    season: next.currentSeason,
    timestamp: Date.now(),
  };
  return { ...next, tournament: t, mailbox: [mail, ...(next.mailbox || [])] };
}

// ── Squads ───────────────────────────────────────────────────────────────────

/** Every player of the career, by nationality (current versions, not the database's). */
export function statePlayersByNation(state) {
  const out = {};
  for (const t of state?.teams || []) {
    for (const p of t.players || []) {
      if (!p?.nationality) continue;
      (out[p.nationality] = out[p.nationality] || []).push({ p, team: t });
    }
  }
  return out;
}

/** A tournament copy of a player: fresh, unsuspended, his club noted. */
function tournamentPlayer(p, teamId, clubName) {
  return {
    ...p,
    teamId,
    club: clubName || p.club || p.teamName || "",
    fitness: 100,
    fatigue: 0,
    injured: 0,
    injury: null,
    suspended: 0,
    suspensionAge: 0,
    yellowCardAccumulation: 0,
    morale: Math.max(70, p.morale ?? 75),
    // His club seasons' totals stay (career stats and badges on his player
    // screen are his real ones); the per-match logs are left behind to keep
    // the save small. The tournament's own stats are laid over the current
    // season by tournamentView (utils/intlStats.js).
    statistics: Object.fromEntries(Object.entries(p.statistics || {}).map(([k, v]) => [k, v && v.matches ? { ...v, matches: [] } : v])),
    onLoan: undefined,
  };
}

/** Database-shaped filler rows for a side short of players (named for its nation). */
export function fillerRows(seedId, nationality, level, need = null) {
  const team = { team_id: seedId, team_name: "Home-based", display_name: "Home-based", avg_overall: level, nationality, league_id: null, league_name: "" };
  const rows = generatedSquadRows(team, nationality).map((r) => ({ ...r, nationality: nationality || r.nationality, team_name: "Home-based" }));
  if (!need) return rows;
  const out = [];
  for (const pos of POS) out.push(...rows.filter((r) => r.position === pos).slice(0, need[pos] || 0));
  return out;
}

/** Best 22 of a candidate list by position quota; short positions are filled with generated players. */
export function pickSquad(cands, { seedId, nationality, level, toPlayer }) {
  const byPos = Object.fromEntries(POS.map((p) => [p, []]));
  const seen = new Set();
  for (const c of [...cands].sort((a, b) => (b.overall || 0) - (a.overall || 0))) {
    const id = str(c.id);
    if (seen.has(id)) continue;
    seen.add(id);
    (byPos[c.position] || byPos.MID).push(c);
  }
  const chosen = [];
  const need = {};
  for (const pos of POS) {
    const got = byPos[pos].slice(0, SQUAD_QUOTA[pos]);
    chosen.push(...got);
    if (got.length < SQUAD_QUOTA[pos]) need[pos] = SQUAD_QUOTA[pos] - got.length;
  }
  if (Object.keys(need).length) {
    const lvl = Math.round((level || 68) - 3);
    let k = 0;
    while (Object.keys(need).length && k < 4) {
      const rows = fillerRows(`${seedId}_f${k}`, nationality, lvl, need);
      for (const r of rows) {
        if (!need[r.position]) continue;
        chosen.push(toPlayer(r));
        need[r.position]--;
        if (!need[r.position]) delete need[r.position];
      }
      k++;
    }
  }
  return chosen.slice(0, SQUAD_SIZE);
}

/**
 * Build every side: the manager's picked 22 and the others' best 22 from the
 * database rows (`rows`, already renamed for unlicensed careers) and the
 * career's own players. Then the draw and the group fixtures.
 */
export function startTournament(state, { squad = [], rows = [], seed } = {}, deps) {
  const T = state.tournament;
  if (!T || T.phase !== "squad" || !T.userId) return state;
  const { convertDbPlayerToGamePlayer, createTeam } = deps;
  const retired = new Set((state.retiredIds || []).map(str));
  const stateById = new Map();
  for (const t of state.teams || []) for (const p of t.players || []) stateById.set(str(p.id), { p, team: t });
  const toPlayer = (row) => {
    const live = stateById.get(str(row.player_id));
    if (live) return { ...live.p, club: live.team.name };
    return { ...convertDbPlayerToGamePlayer(row), club: row.team_name || "" };
  };
  const byNation = statePlayersByNation(state);
  const rowsByNation = {};
  const rowsByTeam = {};
  for (const r of rows || []) {
    if (!r || retired.has(str(r.player_id))) continue;
    (rowsByNation[r.nationality] = rowsByNation[r.nationality] || []).push(r);
    (rowsByTeam[str(r.team_id)] = rowsByTeam[str(r.team_id)] || []).push(r);
  }
  const teams = T.entrants.map((e) => {
    let players;
    if (e.id === T.userId) {
      players = (wholeSquad(T) ? squad || [] : (squad || []).slice(0, SQUAD_SIZE)).map((it) => (it.row ? toPlayer(it.row) : it.player ? { ...it.player, club: it.club || it.player.club || "" } : it));
    } else if (T.kind === "clubs") {
      const live = (state.teams || []).find((t) => str(t.id) === e.clubId && !t.guest);
      const cands = live ? live.players.map((p) => ({ ...p, club: live.name })) : (rowsByTeam[str(e.dbId)] || []).map(toPlayer);
      players = pickSquad(cands, { seedId: e.id, nationality: e.nation, level: e.rating, toPlayer: (r) => ({ ...convertDbPlayerToGamePlayer(r), club: e.name }) });
    } else {
      const cands = [
        ...(byNation[e.nation] || []).filter((x) => !retired.has(str(x.p.id))).map((x) => ({ ...x.p, club: x.team.name })),
        ...(rowsByNation[e.nation] || []).filter((r) => !stateById.has(str(r.player_id))).map(toPlayer),
      ];
      players = pickSquad(cands, { seedId: e.id, nationality: e.nation, level: e.rating, toPlayer: (r) => ({ ...convertDbPlayerToGamePlayer(r), club: "Home-based" }) });
    }
    players = players.map((p) => tournamentPlayer(p, e.id, p.club));
    return createTeam({
      id: e.id,
      name: e.name,
      displayName: e.name,
      shortName: e.code || e.name.slice(0, 3).toUpperCase(),
      teamColor: e.color || "#3A6EA5",
      teamAwayColor: "#FFFFFF",
      teamLogoUrl: e.logo || "",
      players,
      formation: "4-3-3",
      budget: 0,
      reputation: clamp(Math.round((e.rating || 70) * 1.1), 40, 99),
      isNational: T.kind !== "clubs",
      nation: e.nation,
      tournamentSide: true,
    });
  });
  // The manager's own club in the Club World Cup keeps his tactics
  const myClub = (state.teams || []).find((t) => t.id === state.playerTeam);
  const userEntrant = T.entrants.find((e) => e.id === T.userId);
  const teams2 = teams.map((t) =>
    t.id === T.userId && userEntrant?.clubId === str(state.playerTeam) && myClub
      ? { ...t, formation: myClub.formation || t.formation, mentality: myClub.mentality || t.mentality, tactics: myClub.tactics }
      : t,
  );
  const rng = seeded(seed ?? hashStr(`${T.id}|draw|${state.currentSeason}`));
  const draw = drawGroups(T, rng);
  const def = TOURNAMENTS[T.key];
  const matches = groupFixtures(T, draw.groups, state.currentSeason);
  // Per-match logs are kept for the players the career knows: the manager's
  // side and everyone in the career's squads (utils/intlStats.js)
  const known = new Set();
  for (const t of state.teams || []) for (const p of t.players || []) known.add(str(p.id));
  const trackIds = [];
  for (const t of teams2) for (const p of t.players) if (t.id === T.userId || known.has(str(p.id))) trackIds.push(str(p.id));
  let s = {
    ...state,
    tournament: { ...T, phase: "play", teams: teams2, draw, groups: draw.groups, matches, round: 1, rounds: roundList(def), startedAt: Date.now(), trackIds, plog: {} },
  };
  const g = draw.groups.findIndex((gr) => gr.includes(T.userId));
  const name = (id) => teams2.find((t) => t.id === id)?.name || id;
  s = tMail(s, `draw`, `${T.name}: the draw`, `We are in Group ${groupLetter(g)} with ${draw.groups[g].filter((id) => id !== T.userId).map(name).join(", ")}.\n\n` +
    draw.groups.map((gr, i) => `Group ${groupLetter(i)}: ${gr.map(name).join(", ")}`).join("\n") +
    `\n\nThe top two of each group${def.ko > def.groups * 2 ? ` and the ${def.ko - def.groups * 2} best third-placed sides` : ""} go through to the ${koRoundName(def.ko)}.`,
    // An invitation to the draw ceremony (utils/draws.js), as for the cup and European draws
    (mail) => attachDraw(s, mail, { source: "tournament", tid: T.id }, { title: `${T.name} group stage draw` }));
  return s;
}

/**
 * The group draw as a draw-ceremony spec (utils/draws.js): pots 1–4, one ball
 * at a time into Group A, B, … in the order drawGroups placed them. Replays
 * the stored draw; null once the tournament is over (it isn't kept).
 */
export function tournamentDrawSpec(state, ref = {}) {
  const T = state?.tournament;
  if (!T?.draw?.order?.length || (ref.tid && T.id !== ref.tid)) return null;
  const def = TOURNAMENTS[T.key] || {};
  const byId = Object.fromEntries((T.entrants || []).map((e) => [e.id, e]));
  const clubs = T.kind === "clubs";
  const team = (id) => {
    const e = byId[id] || {};
    const live = (T.teams || []).find((t) => t.id === id);
    const name = e.name || live?.name || String(id);
    return {
      id: String(id),
      name,
      short: live?.shortName || name.replace(/[^A-Za-z ]/g, "").slice(0, 3).toUpperCase(),
      color: e.color || live?.teamColor || "",
      logo: e.logo || "",
      ...(clubs ? {} : { flag: flagEmoji(e.nation || name) }),
      sub: [clubs ? e.country : "", e.confed, e.host ? "Hosts" : ""].filter(Boolean).join(" · "),
    };
  };
  const hosts = (T.entrants || []).filter((e) => e.host).map((e) => e.name);
  return {
    id: `tourn:${T.id}`,
    comp: T.name,
    title: "Group stage draw",
    subtitle: `${T.draw.groups.length} groups of four · ${T.draw.rule}`,
    kind: "groups",
    style: "pots",
    accent: def.color || "#E8C547",
    mine: String(T.userId),
    groups: T.draw.groups.map((_, i) => `Group ${groupLetter(i)}`),
    groupSize: 4,
    pots: T.draw.pots.map((ids, i) => ({ name: `Pot ${i + 1}`, teams: ids.map(team) })),
    steps: T.draw.order.map((o) => ({ team: String(o.team), pot: o.pot - 1, slot: { group: o.group.charCodeAt(0) - 65, pos: o.slot - 1 } })),
    notes: [
      hosts.length ? `${hosts.join(" and ")} ${hosts.length === 1 ? "is" : "are"} drawn first, into Group A${hosts.length > 1 ? " onwards" : ""}.` : "Pot 1 holds the strongest sides.",
      clubs ? "Clubs from the same country are kept apart where possible." : "Sides from the same confederation are kept apart where possible.",
    ],
  };
}
registerDrawSource("tournament", tournamentDrawSpec);

export const groupLetter = (i) => String.fromCharCode(65 + i);

// ── The draw ─────────────────────────────────────────────────────────────────

/**
 * Groups of four drawn from four pots (hosts and the strongest in pot 1), no
 * two sides of the same confederation — or country, for clubs — in a group
 * beyond their fair share. Returns a replayable record:
 *   { pots: [[id]], groups: [[id]], order: [{ pot, team, group, slot }], rule }
 */
export function drawGroups(T, rng) {
  const def = TOURNAMENTS[T.key];
  const G = def.groups;
  const sorted = [...T.entrants].sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0) || b.rating - a.rating);
  const pots = [0, 1, 2, 3].map((i) => sorted.slice(i * G, (i + 1) * G));
  const count = (key) => sorted.reduce((m, e) => ((m[e[key]] = (m[e[key]] || 0) + 1), m), {});
  const confedCap = Object.fromEntries(Object.entries(count("confed")).map(([k, n]) => [k, Math.max(1, Math.ceil(n / G))]));
  const countryCap = T.kind === "clubs" ? Object.fromEntries(Object.entries(count("country")).map(([k, n]) => [k, Math.max(1, Math.ceil(n / G))])) : null;
  const byId = Object.fromEntries(sorted.map((e) => [e.id, e]));
  const groups = Array.from({ length: G }, () => []);
  const fits = (e, gi) => {
    const gr = groups[gi].map((id) => byId[id]);
    if (gr.filter((x) => x.confed === e.confed).length >= confedCap[e.confed]) return false;
    if (countryCap && gr.filter((x) => x.country === e.country).length >= countryCap[e.country]) return false;
    return true;
  };
  const order = [];
  let relaxed = false;
  for (let p = 0; p < 4; p++) {
    const pot = p === 0 ? [...pots[0].filter((e) => e.host), ...seededShuffle(pots[0].filter((e) => !e.host), rng)] : seededShuffle(pots[p], rng);
    // Backtracking within the pot so no later ball is left with nowhere to go
    const place = (i) => {
      if (i >= pot.length) return true;
      const e = pot[i];
      for (let gi = 0; gi < G; gi++) {
        if (groups[gi].length !== p || !fits(e, gi)) continue;
        groups[gi].push(e.id);
        if (place(i + 1)) return true;
        groups[gi].pop();
      }
      return false;
    };
    if (!place(0)) {
      // Impossible under the rule (tiny fields): fill in order
      relaxed = true;
      for (const e of pot) {
        const gi = groups.findIndex((gr) => gr.length === p);
        groups[gi].push(e.id);
      }
    }
    for (const e of pot) {
      const gi = groups.findIndex((gr) => gr[p] === e.id);
      order.push({ pot: p + 1, team: e.id, group: groupLetter(gi), slot: p + 1 });
    }
  }
  return {
    pots: pots.map((pt) => pt.map((e) => e.id)),
    groups,
    order,
    rule: relaxed ? "drawn in order" : T.kind === "clubs" ? "one club per country per group where possible" : "confederations kept apart",
  };
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

// Matchday pairs of a group [a, b, c, d]: a-b c-d · a-c d-b · d-a b-c
const GROUP_MD = [
  [[0, 1], [2, 3]],
  [[0, 2], [3, 1]],
  [[3, 0], [1, 2]],
];

function venueFor(T, k) {
  const cities = (T.hosts || []).flatMap((h) => HOST_CITIES[h] || [h]);
  return cities.length ? cities[k % cities.length] : "";
}

function tMatch(T, season, tag, home, away, round, extra = {}) {
  const def = TOURNAMENTS[T.key];
  const k = hashStr(`${T.id}|${tag}`);
  const when = roundDate(def, T.year, round, k);
  // Extra time in the knockouts (some tournaments only have it in the final)
  const extraTime = extra.stage === "ko" && (def.extraTime !== "final" || !!extra.isFinal);
  return {
    id: `t${T.year}${T.key}_${tag}`,
    homeTeam: home,
    awayTeam: away,
    homeScore: 0,
    awayScore: 0,
    played: false,
    week: round,
    season,
    events: [],
    isCup: true,
    isTournament: true,
    tournamentId: T.id,
    competition: T.name,
    venue: venueFor(T, k),
    date: when.iso,
    dateLabel: when.label,
    ...(extraTime ? { extraTime } : {}),
    ...extra,
  };
}

export function groupFixtures(T, groups, season) {
  const out = [];
  groups.forEach((gr, gi) => {
    GROUP_MD.forEach((pairs, md) => {
      pairs.forEach(([h, a], k) => {
        if (gr[h] == null || gr[a] == null) return;
        out.push(tMatch(T, season, `g${gi}_${md}_${k}`, gr[h], gr[a], md + 1, { stage: "group", group: gi, round: `Group ${groupLetter(gi)} · Matchday ${md + 1}`, noShootout: true }));
      });
    });
  });
  return out;
}

// ── Tables ───────────────────────────────────────────────────────────────────

const emptyRow = (id) => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 });

/** Group tables: [[{ id, p, w, d, l, gf, ga, gd, pts }]] in order. */
export function groupTables(T) {
  const rating = (id) => T.entrants.find((e) => e.id === id)?.rating || 0;
  return (T.groups || []).map((gr, gi) => {
    const rows = Object.fromEntries(gr.map((id) => [id, emptyRow(id)]));
    for (const m of T.matches || []) {
      if (m.stage !== "group" || m.group !== gi || !m.played) continue;
      const h = rows[m.homeTeam];
      const a = rows[m.awayTeam];
      if (!h || !a) continue;
      h.p++; a.p++;
      h.gf += m.homeScore; h.ga += m.awayScore; a.gf += m.awayScore; a.ga += m.homeScore;
      if (m.homeScore > m.awayScore) { h.w++; a.l++; h.pts += 3; }
      else if (m.homeScore < m.awayScore) { a.w++; h.l++; a.pts += 3; }
      else { h.d++; a.d++; h.pts++; a.pts++; }
    }
    return Object.values(rows)
      .map((r) => ({ ...r, gd: r.gf - r.ga }))
      .sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || headToHead(T, x.id, y.id) || rating(y.id) - rating(x.id) || (x.id < y.id ? -1 : 1));
  });
}

function headToHead(T, a, b) {
  const m = (T.matches || []).find((x) => x.stage === "group" && x.played && ((x.homeTeam === a && x.awayTeam === b) || (x.homeTeam === b && x.awayTeam === a)));
  if (!m || m.homeScore === m.awayScore) return 0;
  const aWon = (m.homeTeam === a) === (m.homeScore > m.awayScore);
  return aWon ? -1 : 1;
}

/** Third-placed sides ranked; the first `n` go through. */
export function thirdPlaced(T, tables = groupTables(T)) {
  return tables
    .map((rows, gi) => ({ ...rows[2], group: gi }))
    .filter((r) => r.id)
    .sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.group - y.group);
}

/** Standard bracket order of seeds (1 and 2 can only meet in the final). */
export function bracketOrder(n) {
  let order = [1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size + 1 - s]);
  }
  return order;
}

/** First knockout round from the final group tables: [[homeId, awayId]]. */
export function firstKnockoutPairs(T) {
  const def = TOURNAMENTS[T.key];
  const tables = groupTables(T);
  const rank = (rows) => [...rows].sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf);
  const winners = rank(tables.map((t, gi) => ({ ...t[0], group: gi })));
  const runners = rank(tables.map((t, gi) => ({ ...t[1], group: gi })));
  const thirds = thirdPlaced(T, tables).slice(0, Math.max(0, def.ko - 2 * def.groups));
  const seeds = [...winners, ...runners, ...thirds].slice(0, def.ko);
  const order = bracketOrder(seeds.length);
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) pairs.push([seeds[order[i] - 1], seeds[order[i + 1] - 1]]);
  // No group rematch in the first knockout round: swap the lower seeds with a neighbour
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i][0].group !== pairs[i][1].group) continue;
    for (let j = 1; j < pairs.length; j++) {
      const k = (i + j) % pairs.length;
      const a = pairs[i];
      const b = pairs[k];
      if (a[0].group !== b[1].group && b[0].group !== a[1].group) {
        pairs[i] = [a[0], b[1]];
        pairs[k] = [b[0], a[1]];
        break;
      }
    }
  }
  return pairs.map(([a, b]) => [a.id, b.id]);
}

/** Winner of a played knockout match (penalties when level). */
export function tieWinner(m) {
  if (!m?.played) return null;
  if (m.homeScore !== m.awayScore) return m.homeScore > m.awayScore ? m.homeTeam : m.awayTeam;
  if (m.shootout) return m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam;
  return m.homeTeam;
}

/** Knockout rounds for BracketView: [{ name, ties: [{ top, bottom, note }] }]. */
export function bracketRounds(T) {
  const def = TOURNAMENTS[T.key];
  const out = [];
  for (let t = def.ko, i = 0; t >= 2; t /= 2, i++) {
    const ms = (T.matches || []).filter((m) => m.stage === "ko" && m.ko === i).sort((a, b) => a.tie - b.tie);
    const ties = ms.length
      ? ms.map((m) => {
          const w = tieWinner(m);
          return {
            top: { id: m.homeTeam, score: m.played ? m.homeScore : null, win: m.played && w === m.homeTeam },
            bottom: { id: m.awayTeam, score: m.played ? m.awayScore : null, win: m.played && w === m.awayTeam },
            note: decidedText(m) || (m.played ? "" : m.dateLabel || ""),
            matchId: m.id,
          };
        })
      : Array.from({ length: t / 2 }, () => ({ top: { id: null }, bottom: { id: null }, note: "" }));
    out.push({ name: koRoundName(t), ties });
  }
  return out;
}

// ── Stats & awards ───────────────────────────────────────────────────────────

/** Fold played matches' events into the tournament player stats. */
export function addStats(T, played) {
  const stats = { ...(T.stats || {}) };
  // Per-match lines for the tracked players (game logs, form, country stats)
  const fresh = matchLogEntries(T, played, new Set((T.trackIds || []).map(str)));
  const plog = { ...(T.plog || {}) };
  for (const [pid, list] of Object.entries(fresh)) plog[pid] = [...(plog[pid] || []).filter((x) => !list.some((y) => y.m === x.m)), ...list];
  const teamOf = (id) => T.teams.find((t) => t.id === id);
  const bump = (pid, teamId, patch) => {
    if (!pid) return;
    const k = str(pid);
    const team = teamOf(teamId);
    const p = team?.players.find((x) => str(x.id) === k);
    const cur = stats[k] || { n: p?.name || "", t: teamId, pos: p?.position || "", age: p?.age || 0, g: 0, a: 0, ap: 0, rs: 0, cs: 0, motm: 0, yc: 0, rc: 0 };
    stats[k] = Object.fromEntries(Object.entries({ ...cur }).map(([key, v]) => [key, patch[key] != null && typeof v === "number" ? v + patch[key] : v]));
  };
  for (const m of played) {
    for (const e of m.events || []) {
      if (e.type === "goal" && !e.ownGoal) {
        bump(e.playerId, e.teamId ?? e.team, { g: 1 });
        if (e.assistId) bump(e.assistId, e.teamId ?? e.team, { a: 1 });
      } else if (e.type === "match_rating") {
        bump(e.playerId, e.teamId ?? e.team, { ap: 1, rs: Number(e.rating) || 6, motm: e.motm ? 1 : 0 });
      } else if (e.type === "yellow_card") bump(e.playerId, e.teamId ?? e.team, { yc: 1 });
      else if (e.type === "red_card") bump(e.playerId, e.teamId ?? e.team, { rc: 1 });
    }
    // Clean sheets: the keeper who started
    for (const [side, conceded] of [[m.homeTeam, m.awayScore], [m.awayTeam, m.homeScore]]) {
      if (conceded !== 0) continue;
      const starters = m.lineups?.[side]?.starters || [];
      const team = teamOf(side);
      const gk = team?.players.find((p) => starters.map(str).includes(str(p.id)) && p.position === "GK") ||
        (m.events || []).filter((e) => e.type === "match_rating" && (e.teamId ?? e.team) === side).map((e) => team?.players.find((p) => str(p.id) === str(e.playerId))).find((p) => p?.position === "GK");
      if (gk) bump(gk.id, side, { cs: 1 });
    }
  }
  return { ...T, stats, plog };
}

const avgRating = (r) => (r.ap ? r.rs / r.ap : 0);

/** How far each side went: 0 groups … rounds+1 winner. */
function progressOf(T) {
  const out = {};
  for (const e of T.entrants) out[e.id] = 0;
  for (const m of T.matches || []) {
    if (m.stage !== "ko") continue;
    out[m.homeTeam] = Math.max(out[m.homeTeam] || 0, m.ko + 1);
    out[m.awayTeam] = Math.max(out[m.awayTeam] || 0, m.ko + 1);
    if (m.played && m.isFinal) out[tieWinner(m)] = m.ko + 2;
  }
  return out;
}

export const AWARD_KEYS = ["goldenBall", "goldenBoot", "goldenGlove", "youngPlayer"];
export const TOURNAMENT_AWARD_DEFS = {
  winner: { name: "Winner", icon: "trophy", color: "#FFD23F" },
  runnerUp: { name: "Runner-up", icon: "medal", color: "#C0C7D2" },
  goldenBall: { name: "Golden Ball", icon: "star", color: "#FFD23F" },
  goldenBoot: { name: "Golden Boot", icon: "football", color: "#F5B942" },
  goldenGlove: { name: "Golden Glove", icon: "hand-left", color: "#00C7BE" },
  youngPlayer: { name: "Best Young Player", icon: "sparkles", color: "#00E08A" },
};

/** The four individual awards of a finished edition. */
export function tournamentAwards(T) {
  const rows = Object.entries(T.stats || {}).map(([id, r]) => ({ id, ...r }));
  const prog = progressOf(T);
  const minAp = 2;
  const name = (id) => T.teams.find((t) => t.id === id)?.name || "";
  const pick = (key, list, value) => {
    const r = list[0];
    return r ? { key, playerId: r.id, name: r.n, teamId: r.t, teamName: name(r.t), value: value(r) } : null;
  };
  const ball = rows.filter((r) => r.ap >= minAp).sort((a, b) => avgRating(b) + 0.12 * b.g + 0.08 * b.a + 0.15 * (prog[b.t] || 0) - (avgRating(a) + 0.12 * a.g + 0.08 * a.a + 0.15 * (prog[a.t] || 0)));
  const boot = rows.filter((r) => r.g > 0).sort(bootOrder);
  const glove = rows.filter((r) => r.pos === "GK" && r.ap > 0).sort((a, b) => b.cs - a.cs || (prog[b.t] || 0) - (prog[a.t] || 0) || avgRating(b) - avgRating(a));
  const young = rows.filter((r) => r.age && r.age <= 21 && r.ap >= minAp).sort((a, b) => avgRating(b) - avgRating(a) || b.g - a.g);
  return [
    pick("goldenBall", ball, (r) => `${avgRating(r).toFixed(2)} avg · ${r.g}G ${r.a}A`),
    pick("goldenBoot", boot, (r) => `${r.g} goal${r.g === 1 ? "" : "s"}${r.a ? ` · ${r.a} assist${r.a === 1 ? "" : "s"}` : ""}`),
    pick("goldenGlove", glove, (r) => `${r.cs} clean sheet${r.cs === 1 ? "" : "s"}`),
    pick("youngPlayer", young, (r) => `${avgRating(r).toFixed(2)} avg · age ${r.age}`),
  ].filter(Boolean);
}

/** Top scorers: [{ id, n, t, g, a, ap }] */
// Golden Boot order (the race on the hub and the award agree): goals, assists,
// fewer appearances, then average rating
const bootOrder = (a, b) => b.g - a.g || b.a - a.a || a.ap - b.ap || avgRating(b) - avgRating(a);

export function topScorers(T, n = 10) {
  return Object.entries(T.stats || {})
    .map(([id, r]) => ({ id, ...r }))
    .filter((r) => r.g > 0)
    .sort(bootOrder)
    .slice(0, n);
}

// ── Playing a round ──────────────────────────────────────────────────────────

const roundMatches = (T, round = T.round) => (T.matches || []).filter((m) => m.week === round);
const mine = (T, m) => m.homeTeam === T.userId || m.awayTeam === T.userId;

/** The manager's match of the current round, if he has one still to play. */
export function userMatchNow(T) {
  if (!T || T.phase !== "play") return null;
  return roundMatches(T).find((m) => mine(T, m) && !m.played) || null;
}

/** Fitness back between rounds; bans and knocks run down. */
function recover(T, played) {
  const playedBy = new Set(played.flatMap((m) => [m.homeTeam, m.awayTeam]));
  return {
    ...T,
    teams: T.teams.map((t) =>
      !playedBy.has(t.id)
        ? t
        : {
            ...t,
            players: t.players.map((p) => ({
              ...p,
              fitness: Math.min(100, Math.round((p.fitness ?? 100) + 32)),
              fatigue: 0,
              injured: Math.max(0, (p.injured || 0) - 1),
              suspended: Math.max(0, (p.suspended || 0) - 1),
            })),
          },
    ),
  };
}

const KEEP_EVENTS = new Set(["goal", "yellow_card", "red_card", "substitution", "penalty_missed"]);

/** Simulate the round's other matches, then move the tournament on. */
function completeRound(state, extraPlayed = [], { force = false } = {}) {
  let T = state.tournament;
  const round = T.round;
  const open = roundMatches(T).filter((m) => !m.played);
  const skip = !force && open.some((m) => mine(T, m)) ? T.userId : null;
  const simmed = simulateWeekMatches(open, T.teams, round, skip).map((m) => ({ ...m, played: true }));
  let played = [...extraPlayed, ...simmed];
  if (played.length) {
    const { updatedMatches } = processAIMatchStats(played, T.teams, state.currentSeason, { creditScorers: true });
    const upd = new Map(updatedMatches.map((m) => [m.id, m]));
    played = played.map((m) => (upd.has(m.id) ? { ...m, events: upd.get(m.id).events, matchStats: upd.get(m.id).matchStats } : m));
    const byId = new Map(played.map((m) => [m.id, m]));
    T = { ...T, matches: T.matches.map((m) => byId.get(m.id) || m) };
    T = addStats(T, played);
    // Counted: the simulated matches keep only what their reports show (a much smaller save)
    T = { ...T, matches: T.matches.map((m) => (byId.has(m.id) && !m.liveSimulated ? { ...m, events: (m.events || []).filter((e) => KEEP_EVENTS.has(e.type)) } : m)) };
  }
  let s = { ...state, tournament: T };
  if (roundMatches(T).some((m) => !m.played)) return s; // the manager's own match is still to come
  s = { ...s, tournament: recover(s.tournament, roundMatches(T)) };
  return advance(s);
}

/** All matches of the round played: next matchday, the knockout draw, or the trophy. */
function advance(state) {
  const T = state.tournament;
  const def = TOURNAMENTS[T.key];
  const season = state.currentSeason;
  const name = (id) => T.teams.find((t) => t.id === id)?.name || id;
  if (T.round < 3) return { ...state, tournament: { ...T, round: T.round + 1 } };
  if (T.round === 3) {
    const pairs = firstKnockoutPairs(T);
    const ko = pairs.map(([h, a], i) => tMatch(T, season, `k0_${i}`, h, a, 4, { stage: "ko", ko: 0, tie: i, round: koRoundName(def.ko), isFinal: def.ko === 2 }));
    const through = new Set(pairs.flat());
    const tables = groupTables(T);
    const gi = T.groups.findIndex((g) => g.includes(T.userId));
    const pos = (tables[gi] || []).findIndex((r) => r.id === T.userId) + 1;
    const out = !through.has(T.userId);
    let s = { ...state, tournament: { ...T, matches: [...T.matches, ...ko], round: 4, userOut: out, userBest: out ? "Group stage" : koRoundName(def.ko) } };
    const row = (tables[gi] || [])[pos - 1] || {};
    const opp = pairs.find((p) => p.includes(T.userId));
    s = tMail(
      s,
      "groups",
      out ? `${T.name}: out in the group stage` : `${T.name}: through to the ${koRoundName(def.ko)}!`,
      `We finished ${pos}${["th", "st", "nd", "rd"][pos] || "th"} in Group ${groupLetter(gi)} (W${row.w} D${row.d} L${row.l}, ${row.pts} pts).` +
        (out ? " Our tournament is over — the rest of it will be simulated as you continue." : ` Next: ${name(opp[0] === T.userId ? opp[1] : opp[0])} in the ${koRoundName(def.ko)}.`),
    );
    // At the Club World Cup with the club: two weeks before its final, the national-team summer
    if (T.auto) s = inviteMail(s, T.year, { during: T.name });
    return s;
  }
  // A knockout round is over
  const ki = T.round - 4;
  const ties = T.matches.filter((m) => m.stage === "ko" && m.ko === ki).sort((a, b) => a.tie - b.tie);
  const winners = ties.map(tieWinner);
  const userTie = ties.find((m) => mine(T, m));
  let s = state;
  if (userTie && !T.userOut) {
    const won = tieWinner(userTie) === T.userId;
    const opp = userTie.homeTeam === T.userId ? userTie.awayTeam : userTie.homeTeam;
    const myG = userTie.homeTeam === T.userId ? userTie.homeScore : userTie.awayScore;
    const thG = userTie.homeTeam === T.userId ? userTie.awayScore : userTie.homeScore;
    const pens = userTie.shootout ? ` (${userTie.homeTeam === T.userId ? userTie.shootout.home : userTie.shootout.away}-${userTie.homeTeam === T.userId ? userTie.shootout.away : userTie.shootout.home} on penalties)` : "";
    if (!won) {
      s = { ...s, tournament: { ...s.tournament, userOut: true } };
      if (winners.length > 1) s = tMail(s, `out${ki}`, `${T.name}: knocked out`, `${name(opp)} beat us ${thG}-${myG}${pens} in the ${userTie.round}. The tournament goes on without us.`);
    } else if (winners.length > 1) {
      s = { ...s, tournament: { ...s.tournament, userBest: koRoundName(winners.length) } };
      s = tMail(s, `through${ki}`, `${T.name}: into the ${koRoundName(winners.length)}!`, `We beat ${name(opp)} ${myG}-${thG}${pens} in the ${userTie.round}.`);
    }
  }
  if (winners.length === 1) return finish(s, ties[0]);
  const next = [];
  for (let i = 0; i < winners.length; i += 2) {
    next.push(tMatch(T, season, `k${ki + 1}_${i / 2}`, winners[i], winners[i + 1], T.round + 1, { stage: "ko", ko: ki + 1, tie: i / 2, round: koRoundName(winners.length), isFinal: winners.length === 2 }));
  }
  return { ...s, tournament: { ...s.tournament, matches: [...s.tournament.matches, ...next], round: T.round + 1 } };
}

// ── The end ──────────────────────────────────────────────────────────────────

const RESULT_LABEL = (T, id, prog, rounds) => {
  const p = prog[id] || 0;
  if (p === rounds + 1) return "Winners";
  if (p === rounds) return "Runners-up";
  if (p === 0) return "Group stage";
  return koRoundName(TOURNAMENTS[T.key].ko / 2 ** (p - 1));
};

/**
 * Final whistle of the final: awards, honours, roll of honour, mails.
 * `unmanaged`: an edition played out without the manager (simulateEdition):
 * the same honours, awards, roll of honour and Country Stats, nothing else.
 */
function finish(state, final, { unmanaged = false } = {}) {
  let T = state.tournament;
  const def = TOURNAMENTS[T.key];
  const winner = tieWinner(final);
  const runnerUp = final.homeTeam === winner ? final.awayTeam : final.homeTeam;
  const awards = tournamentAwards(T);
  const prog = progressOf(T);
  const rounds = Math.log2(def.ko);
  const teamSnap = (id) => {
    const t = T.teams.find((x) => x.id === id);
    const e = T.entrants.find((x) => x.id === id);
    return { id, name: t?.name || e?.name || id, nation: e?.nation || t?.nation || "", color: t?.teamColor || e?.color || "", logo: t?.teamLogoUrl || "" };
  };
  const userResult = RESULT_LABEL(T, T.userId, prog, rounds);
  const score = `${final.homeScore}-${final.awayScore}${final.shootout ? ` (${final.shootout.home}-${final.shootout.away} pens)` : ""}`;
  const result = {
    winner: teamSnap(winner),
    runnerUp: teamSnap(runnerUp),
    final: { home: final.homeTeam, away: final.awayTeam, score, matchId: final.id },
    awards,
    userResult,
    topScorers: topScorers(T, 5).map((r) => ({ id: r.id, name: r.n, team: teamSnap(r.t).name, g: r.g })),
  };
  T = { ...T, phase: "done", result, userBest: userResult };
  let s = { ...state, tournament: T };

  // Honours for the players (shown on their player screens)
  const honours = { ...(s.tournamentHonours || {}) };
  const add = (pid, h) => {
    const k = str(pid);
    const list = honours[k] || [];
    if (list.some((x) => x.award === h.award && x.tid === h.tid)) return;
    honours[k] = [...list, h];
  };
  const base = (teamId) => {
    const t = teamSnap(teamId);
    return { tid: T.id, season: T.season, year: T.year, seasonLabel: `Season ${T.season}`, teamId, teamName: t.name, teamColor: t.color, teamLogo: t.logo, tournament: T.name };
  };
  for (const [teamId, key, rank] of [[winner, "winner", 1], [runnerUp, "runnerUp", 2]]) {
    const team = T.teams.find((t) => t.id === teamId);
    const d = TOURNAMENT_AWARD_DEFS[key];
    for (const p of team?.players || []) add(p.id, { ...base(teamId), award: `t_${T.key}_${key}`, name: `${T.name} ${d.name.toLowerCase()}`, short: d.name, icon: d.icon, color: d.color, rank });
  }
  for (const a of awards) {
    const d = TOURNAMENT_AWARD_DEFS[a.key];
    add(a.playerId, { ...base(a.teamId), award: `t_${T.key}_${a.key}`, name: `${d.name} · ${T.name}`, short: d.name, icon: d.icon, color: d.color, rank: 1, value: a.value });
  }
  s = { ...s, tournamentHonours: honours };

  // Country stats: every career player's tour and match log (player.intl)
  s = foldIntlIntoCareer(s, T, (teamId) => RESULT_LABEL(T, teamId, prog, rounds));

  // Roll of honour
  const entry = {
    id: T.id,
    key: T.key,
    year: T.year,
    season: T.season,
    name: T.name,
    kind: T.kind,
    managed: !unmanaged,
    winner: result.winner,
    runnerUp: result.runnerUp,
    // The winners' score first ("2-1", "1-1 (4-3 pens)")
    score:
      final.homeTeam === winner
        ? score
        : `${final.awayScore}-${final.homeScore}${final.shootout ? ` (${final.shootout.away}-${final.shootout.home} pens)` : ""}`,
    hosts: T.hosts,
    ...(unmanaged ? {} : { userTeam: teamSnap(T.userId), userResult }),
    awards,
    topScorers: result.topScorers,
    groups: T.groups.length,
    field: T.entrants.length,
    // The knockout rounds with their scores (the history screen's bracket)
    ko: koSummary(T),
  };
  s = { ...s, tournamentHistory: [...(s.tournamentHistory || []).filter((h) => h.id !== T.id), entry].slice(-40) };
  // Nobody's tournament to wrap up (the caller puts back whatever the manager has on)
  if (unmanaged) return s;

  // The board and the dressing room notice a trophy
  const won = winner === T.userId;
  const final2 = userResult === "Runners-up";
  if (won || final2) s = { ...s, managerTrust: Math.min(100, (s.managerTrust ?? 65) + (won ? 8 : 3)) };
  const champs = new Set((T.teams.find((t) => t.id === winner)?.players || []).map((p) => str(p.id)));
  s = {
    ...s,
    teams: (s.teams || []).map((t) =>
      t.id !== s.playerTeam || !t.players.some((p) => champs.has(str(p.id)))
        ? t
        : { ...t, players: t.players.map((p) => (champs.has(str(p.id)) ? { ...p, morale: Math.min(100, (p.morale ?? 75) + 8) } : p)) },
    ),
  };
  // The manager's own club won the Club World Cup: a trophy for the cabinet
  const userEntrant = T.entrants.find((e) => e.id === T.userId);
  if (won && T.kind === "clubs" && userEntrant?.clubId === str(s.playerTeam)) {
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, trophies: [...(t.trophies || []), { season: T.season, name: T.name, kind: "europe" }] } : t)) };
  }
  // Prize money for the club (tournamentPrizes.js): paid once, at the final whistle
  if (!T.paid) {
    const prizes = tournamentPrizeLines(s, T, prog, rounds, { prestige: def.prestige });
    for (const l of prizes) s = pay(s, l.amount, "prize", l.what, { tournament: T.key });
    s = { ...s, tournament: { ...s.tournament, paid: true } };
    const total = prizes.reduce((a, l) => a + l.amount, 0);
    if (total > 0) {
      const fmt = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `$${Math.round(n / 1000)}K`);
      s = tMail(
        s,
        "prizes",
        `${T.name}: ${fmt(total)} prize money`,
        `The ${T.name} has paid ${fmt(total)} into the club's budget:\n\n${prizes.map((l) => `• ${l.what.replace(`${T.name}: `, "")}: ${fmt(l.amount)}`).join("\n")}`,
      );
    }
  }
  const awardLines = awards.map((a) => `${TOURNAMENT_AWARD_DEFS[a.key].name}: ${a.name} (${a.teamName}) — ${a.value}`);
  s = tMail(
    s,
    "final",
    won ? `${T.name} winners!` : `${result.winner.name} win the ${T.name}`,
    (won
      ? `We are champions! ${teamSnap(final.homeTeam).name} ${score} ${teamSnap(final.awayTeam).name} in the final.`
      : `${result.winner.name} beat ${result.runnerUp.name} ${score} in the final. Our tournament: ${userResult.toLowerCase()}.`) +
      (awardLines.length ? `\n\n${awardLines.join("\n")}` : ""),
  );
  return s;
}

/** "Back to club": tournament mode ends and the club season carries on. */
export function closeTournament(state) {
  const T = state.tournament;
  if (!T) return state;
  if (T.phase === "play") {
    // Leaving early: the rest is simulated (the manager's side too) to a winner
    const s = simulateRound(state, { all: true, force: true });
    if (s.tournament?.phase === "done") return afterClubTournament({ ...s, tournament: null }, T);
  }
  if (T.phase !== "done") {
    // Leaving before the end (or never picking a side): the edition is decided without us
    return afterClubTournament(simulateSkippedEditions({ ...state, tournament: null }, T.year, null, T.auto ? T.key : null), T);
  }
  return afterClubTournament({ ...state, tournament: null }, T);
}

/**
 * After a Club World Cup the club played in: the national tournament the
 * manager said yes to starts (the others are played out); no answer is a no.
 */
function afterClubTournament(state, T) {
  if (!T?.auto) return state;
  let s = { ...state, mailbox: (state.mailbox || []).map((m) => (m.id === inviteMailId(T.year) && m.requiresReply && !m.answered ? { ...m, answered: "(lapsed)", read: true } : m)) };
  const entry = s.tournamentEntry?.year === T.year ? s.tournamentEntry : null;
  const next = entry?.next && TOURNAMENTS[entry.next] && !(s.tournamentHistory || []).some((h) => h.key === entry.next && h.year === T.year) ? entry.next : null;
  if (next) {
    const t = createTournament(s, next, T.year);
    if (t) {
      const mail = {
        id: `mail_tourn_${t.id}_start`,
        subject: `${t.name}: choose your nation`,
        body: `Back from the ${T.name}, and straight on to the ${t.name}. ${t.entrants.length} nations have qualified${t.hosts.length ? ` (hosts: ${t.hosts.join(", ")})` : ""}. Pick the nation you will lead on the Home screen, then name your 22.`,
        type: "general",
        read: false,
        week: 1,
        season: s.currentSeason,
        timestamp: Date.now(),
      };
      return simulateSkippedEditions({ ...s, tournament: t, mailbox: [mail, ...(s.mailbox || [])] }, T.year, next);
    }
  }
  return simulateSkippedEditions(s, T.year);
}

// ── The manager's match ──────────────────────────────────────────────────────

/** The match engine's result for the manager's tournament match (FINALIZE_MATCHDAY payload). */
export function applyUserResult(state, result) {
  const T = state.tournament;
  if (!T || T.phase !== "play" || !result) return state;
  const match = T.matches.find((m) => m.id === result.matchId);
  if (!match || match.played) return state;
  let fm = {
    ...match,
    played: true,
    homeScore: result.homeScore,
    awayScore: result.awayScore,
    events: result.events || [],
    matchStats: result.matchStats,
    lineups: result.lineups,
    commentary: (result.commentary || []).slice(-120),
    momentum: result.momentum || [],
    liveSimulated: true,
  };
  if (fm.stage === "ko") fm = resolveShootout(fm, T.teams);
  // Fitness after the match, red cards and knocks for the manager's side
  const sentOff = new Set((result.sentOff || []).map((x) => str(x.playerId)));
  const hurt = new Set((result.injured || []).map((x) => str(x.playerId)));
  const teams = T.teams.map((t) =>
    t.id !== match.homeTeam && t.id !== match.awayTeam
      ? t
      : {
          ...t,
          players: t.players.map((p) => {
            const f = result.fitness?.[p.id];
            let q = f != null ? { ...p, fitness: Math.round(f) } : p;
            if (sentOff.has(str(p.id))) q = { ...q, suspended: 2 };
            if (hurt.has(str(p.id))) q = { ...q, injured: 2 + (hashStr(`${p.id}|${match.id}`) % 2) };
            return q;
          }),
        },
  );
  const s = { ...state, tournament: { ...T, teams } };
  return completeRound(s, [fm]);
}

/** Simulate the current round (the manager has no match left in it), or everything that's left. */
export function simulateRound(state, { all = false, force = false } = {}) {
  let s = state;
  for (let guard = 0; guard < 16; guard++) {
    const T = s.tournament;
    if (!T || T.phase !== "play") return s;
    if (userMatchNow(T) && !force) return s;
    s = completeRound(s, [], { force });
    if (!all) return s;
  }
  return s;
}

// ── Reducer ──────────────────────────────────────────────────────────────────

const PRESS_FIELDS = ["pressDone", "pressBoost", "pressSummary"];

/**
 * Tournament actions. deps: { convertDbPlayerToGamePlayer, createTeam, reduce }
 * where reduce is the core reducer (used for the tournament side's lineup,
 * tactics and press conference on a tournament view of the state).
 */
export function tournamentReducer(state, action, deps) {
  const T = state?.tournament;
  const p = action.payload || {};
  switch (action.type) {
    case TOURNAMENT_ACTIONS.PICK: {
      if (!T || (T.phase !== "pick" && T.phase !== "squad") || T.auto) return state;
      if (!T.entrants.some((e) => e.id === p.id)) return state;
      return { ...state, tournament: { ...T, phase: "squad", userId: p.id } };
    }
    case TOURNAMENT_ACTIONS.UNPICK:
      // (a qualified club has no other side to choose)
      if (!T || T.phase !== "squad" || T.auto) return state;
      return { ...state, tournament: { ...T, phase: "pick" } };
    case TOURNAMENT_ACTIONS.START:
      if (!T || T.phase !== "squad") return state;
      // The Club World Cup: the club's whole squad, whatever was sent
      if (wholeSquad(T)) {
        const squad = clubTournamentSquad(state);
        if (squad.length < 11) return state;
        return startTournament(state, { ...p, squad }, deps);
      }
      if ((p.squad || []).length !== SQUAD_SIZE) return state;
      return startTournament(state, p, deps);
    case TOURNAMENT_ACTIONS.RESULT:
      return applyUserResult(state, p);
    case TOURNAMENT_ACTIONS.SIM:
      return simulateRound(state, { all: !!p.all, force: !!p.force });
    case TOURNAMENT_ACTIONS.CLOSE:
      return closeTournament(state);
    case TOURNAMENT_ACTIONS.PROXY: {
      if (!T || !T.userId || !p.action || !deps?.reduce) return state;
      const { tournamentView } = require("./tournamentMode");
      const view = tournamentView(state);
      const out = deps.reduce(view, p.action);
      if (!out || out === view) return state;
      const dyn = Object.fromEntries(PRESS_FIELDS.filter((k) => out.dynamics?.[k] !== undefined).map((k) => [k, out.dynamics[k]]));
      // The view lays tournament stats over each player's season: keep the
      // sides' own statistics when the lineup / tactics come back
      const orig = new Map(T.teams.map((t) => [t.id, new Map(t.players.map((x) => [str(x.id), x]))]));
      const teams = out.teams
        ? out.teams.map((t) => {
            const mine = orig.get(t.id);
            if (!mine) return t;
            return { ...t, players: t.players.map((x) => (mine.has(str(x.id)) ? { ...x, statistics: mine.get(str(x.id)).statistics } : x)) };
          })
        : T.teams;
      return { ...state, tournament: { ...T, teams, dynamics: { ...(T.dynamics || {}), ...dyn } } };
    }
    default:
      return state;
  }
}

/** After every action: the invitation, the manager's answer, the start of an entered tournament. */
export function tournamentHooks(prev, next, action) {
  if (!next?.playerTeam) return next;
  try {
    if (action.type === "ADVANCE_WEEK") return maybeSendInvite(next);
    if (action.type === "ANSWER_MAIL") return syncEntry(next);
    if (action.type === "ADVANCE_SEASON" && !action._closed) {
      // The summer that just began: the edition the manager entered starts,
      // the others are decided (so the roll of honour has every winner)
      const year = summerYear(prev.currentSeason);
      const entry = [next.tournamentEntry, prev.tournamentEntry].find((e) => e?.year === year);
      const started = startIfEntered(prev, next);
      // At the Club World Cup with the club: the national tournaments wait for its answer (sent during it)
      if (started.tournament?.auto && started.tournament.year === year) return started;
      return simulateSkippedEditions(started, year, entry?.key || null);
    }
    if (action.type === "LOAD_GAME") return migrateTournaments(next);
  } catch (e) {
    console.warn("Tournament update failed:", e);
  }
  return next;
}

/** Old saves: nothing to do but make sure a broken tournament can't block the career. */
export function migrateTournaments(state) {
  const T = state.tournament;
  if (!T) return state;
  if (!TOURNAMENTS[T.key] || !Array.isArray(T.entrants) || !T.entrants.length) return { ...state, tournament: null };
  if (T.phase === "play" && (!Array.isArray(T.teams) || !T.teams.length || !Array.isArray(T.matches))) return { ...state, tournament: { ...T, phase: "pick", teams: [], matches: [], userId: null } };
  return state;
}

// ── Mail ─────────────────────────────────────────────────────────────────────

function tMail(state, tag, subject, body, wrap = null) {
  const T = state.tournament;
  let m = { id: `mail_tourn_${T.id}_${tag}`, subject, body, type: "cup", read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now(), data: { kind: "tournament", tid: T.id } };
  if (wrap) m = wrap(m);
  if ((state.mailbox || []).some((x) => x.id === m.id)) return state;
  return { ...state, mailbox: [m, ...(state.mailbox || [])].slice(0, 200) };
}

// ── Roll of honour ───────────────────────────────────────────────────────────

/**
 * Every winner of a tournament, newest first: the career's editions (played
 * by the manager, or simulated when he wasn't there) then the real history.
 *   [{ year, winner: { name, nation, color }, runnerUp, managed, userResult, awards }]
 */
export function rollOfHonour(state, key) {
  const rn = state?.realNames !== false;
  const career = (state?.tournamentHistory || []).filter((h) => h.key === key);
  const years = new Set(career.map((h) => h.year));
  // Only what had been played when the career began (the 2025 AFCON ended in January 2026)
  const { baseYear } = editionInfo(editionOf(state));
  const real = (PAST_WINNERS[key] || [])
    .filter(([y]) => !years.has(y) && y < baseYear + (key === "AFCON" ? 0 : 1))
    .map(([year, w, r, club]) => ({
      year,
      key,
      real: true,
      winner: { name: club && !rn ? fakeTeamName(w) : w, nation: club ? "" : w },
      runnerUp: { name: club && !rn ? fakeTeamName(r) : r, nation: club ? "" : r },
    }));
  return [...career, ...real].sort((a, b) => b.year - a.year);
}

/** Knockout rounds as stored on a roll-of-honour entry: [{ name, ties: [[home, away, hs, as, pens?]] }]. */
function koSummary(T) {
  const def = TOURNAMENTS[T.key];
  const out = [];
  for (let t = def.ko, i = 0; t >= 2; t /= 2, i++) {
    const ms = (T.matches || []).filter((m) => m.stage === "ko" && m.ko === i && m.played).sort((a, b) => a.tie - b.tie);
    if (!ms.length) break;
    const nm = (id) => T.teams.find((x) => x.id === id)?.name || T.entrants.find((x) => x.id === id)?.name || id;
    out.push({ name: koRoundName(t), ties: ms.map((m) => [nm(m.homeTeam), nm(m.awayTeam), m.homeScore, m.awayScore, ...(m.shootout ? [[m.shootout.home, m.shootout.away]] : [])]) });
  }
  return out;
}

/**
 * The 22 a side would take to an edition nobody manages: the career's own
 * players of the nation (or the club's squad) and the world's (worldSim's
 * pool, as they are this season), the rest generated. Light objects — what
 * the match player-out and the stats need.
 */
function editionSquads(state, T) {
  const season = state.currentSeason;
  const realNames = state.realNames !== false;
  const retired = new Set((state.retiredIds || []).map(str));
  const pool = worldPoolReady() ? worldPool() : null;
  const light = (p, club) => ({ id: str(p.id), name: p.name, position: p.position || "MID", overall: p.overall || 60, shooting: p.shooting, passing: p.passing, age: p.age || 25, nationality: p.nationality || "", club: club || "" });
  const fromRow = (r, club) => {
    const real = r.short_name || r.long_name || "Player";
    return { id: str(r.player_id), name: realNames || Number(r.player_id) >= 9000000 ? real : fakePlayerName(real, r.nationality), position: r.position || "MID", overall: r.overall || 60, shooting: r.shooting, passing: r.passing, age: r.age || 25, nationality: r.nationality || "", club: club || r.team_name || "" };
  };
  const inCareer = new Map();
  for (const t of state.teams || []) if (!t.guest) for (const p of t.players || []) inCareer.set(str(p.id), { p, team: t });
  let byNation = null;
  if (T.kind !== "clubs" && pool) {
    byNation = {};
    const years = Math.max(0, season - 1);
    for (const raw of pool.rows) {
      const id = str(raw.player_id);
      if (inCareer.has(id) || retired.has(id)) continue;
      const r = ageDbRow(raw, years);
      if (r.retired_season != null && season > r.retired_season) continue;
      (byNation[r.nationality] = byNation[r.nationality] || []).push(r);
    }
  }
  const careerBy = statePlayersByNation(state);
  // (player career: he goes only when the coach has called him up)
  if (state.pc && !state.pc.cup) Object.values(careerBy).forEach((l) => l.splice(0, l.length, ...l.filter((x) => !x.p.isHero)));
  const out = new Map();
  for (const e of T.entrants) {
    let cands;
    if (T.kind === "clubs") {
      const live = (state.teams || []).find((t) => !t.guest && str(t.id) === e.clubId);
      if (live) cands = live.players.map((p) => light(p, live.name));
      else cands = pool && e.clubId ? squadAt(state, e.clubId, season).filter((x) => x.from <= 1).map((x) => fromRow(x.row, e.name)) : [];
    } else {
      cands = [...(careerBy[e.nation] || []).filter((x) => !retired.has(str(x.p.id))).map((x) => light(x.p, x.team.name)), ...((byNation && byNation[e.nation]) || []).map((r) => fromRow(r))];
    }
    const squad = pickSquad(cands, { seedId: e.id, nationality: e.nation, level: e.rating, toPlayer: (r) => fromRow(r, "Home-based") });
    out.set(e.id, squad);
  }
  return out;
}

/** One match of an unmanaged edition: a score from the sides' strength, then each side played out. */
function playEditionMatch(T, m, squads) {
  const rating = (id) => T.entrants.find((e) => e.id === id)?.rating || 65;
  const r = seeded(hashStr(`${m.id}|score`));
  let [hg, ag] = simulateScore(rating(m.homeTeam), rating(m.awayTeam), r, true);
  let aet = false;
  let shootout = null;
  if (m.stage === "ko" && hg === ag) {
    const { x, p } = settleLevel(rating(m.homeTeam), rating(m.awayTeam), r, { extra: m.extraTime, neutral: true });
    if (x) {
      hg += x[0];
      ag += x[1];
      aet = true;
    }
    if (p) shootout = { home: p[0], away: p[1] };
  }
  const events = [];
  const lineups = {};
  for (const [side, gf, ga] of [
    [m.homeTeam, hg, ag],
    [m.awayTeam, ag, hg],
  ]) {
    const players = squads.get(side) || [];
    if (players.length < 11) continue;
    const out = playSide({ players }, side, gf, ga, `${m.id}|${side}`, null);
    events.push(...out.events);
    lineups[side] = { starters: out.starters };
  }
  return { ...m, homeScore: hg, awayScore: ag, played: true, ...(aet ? { aet } : {}), ...(shootout ? { shootout } : {}), events, lineups };
}

/**
 * An edition the manager isn't at, played in full: the draw, every group
 * match, the knockouts (penalties when level) and each side's players over
 * the matches (worldSim's player-out) — then the same awards, honours, roll
 * of honour and Country Stats as a managed one (finish). Seeded: the same
 * edition always plays out the same. Null when it can't be held.
 */
export function simulateEdition(state, key, year) {
  const def = TOURNAMENTS[key];
  let T = createTournament(state, key, year);
  if (!T || T.entrants.length < Math.max(4, def.groups * 2)) return null;
  const season = state.currentSeason;
  const squads = editionSquads(state, T);
  const career = new Set((state.teams || []).filter((t) => !t.guest).flatMap((t) => (t.players || []).map((p) => str(p.id))));
  T = {
    ...T,
    phase: "play",
    teams: T.entrants.map((e) => ({ id: e.id, name: e.name, nation: e.nation || "", teamColor: e.color || "", teamLogoUrl: e.logo || "", players: squads.get(e.id) || [] })),
    // Match logs for the career's own players (their Country Stats game log)
    trackIds: [...squads.values()].flat().map((p) => p.id).filter((id) => career.has(id)),
  };
  const draw = drawGroups(T, seeded(hashStr(`${T.id}|draw`)));
  T = { ...T, groups: draw.groups, matches: groupFixtures(T, draw.groups, season) };
  const playRound = (round) => {
    const played = T.matches.filter((m) => m.week === round && !m.played).map((m) => playEditionMatch(T, m, squads));
    const byId = new Map(played.map((m) => [m.id, m]));
    T = addStats({ ...T, matches: T.matches.map((m) => byId.get(m.id) || m) }, played);
    // The events have been counted: keep the scores
    T = { ...T, matches: T.matches.map((m) => (byId.has(m.id) ? { ...m, events: [], lineups: undefined } : m)) };
  };
  for (let round = 1; round <= 3; round++) playRound(round);
  let pairs = firstKnockoutPairs(T);
  let ki = 0;
  let final = null;
  while (pairs.length) {
    const n = pairs.length * 2;
    const round = 4 + ki;
    const ties = pairs.map(([h, a], i) => tMatch(T, season, `k${ki}_${i}`, h, a, round, { stage: "ko", ko: ki, tie: i, round: koRoundName(n), isFinal: n === 2 }));
    T = { ...T, matches: [...T.matches, ...ties], round };
    playRound(round);
    const done = T.matches.filter((m) => m.stage === "ko" && m.ko === ki).sort((a, b) => a.tie - b.tie);
    const winners = done.map(tieWinner);
    if (winners.length === 1) {
      final = done[0];
      break;
    }
    pairs = [];
    for (let i = 0; i + 1 < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
    ki++;
  }
  return final ? { T, final } : null;
}

// ── An edition with one man in it (player career, playercareer/pcNation.js) ───
// The same play-out as simulateEdition, round by round: his own nation's
// matches are left for him to play, everything else is decided around them.
/** The draw is made and the first round waits: the edition without its squads (they are rebuilt each round). */
export function openEdition(state, key, year) {
  const T = createTournament(state, key, year);
  const def = TOURNAMENTS[key];
  if (!T || T.entrants.length < Math.max(4, def.groups * 2)) return null;
  const draw = drawGroups(T, seeded(hashStr(`${T.id}|draw`)));
  return { ...T, phase: "play", round: 1, groups: draw.groups, matches: groupFixtures(T, draw.groups, state.currentSeason) };
}
const editionTeams = (T, squads) => T.entrants.map((e) => ({ id: e.id, name: e.name, nation: e.nation || "", teamColor: e.color || "", teamLogoUrl: e.logo || "", players: squads.get(e.id) || [] }));
/**
 * Everybody a national coach can pick for one place in the squad (`position`:
 * GK / DEF / MID / FWD), best first, the hero of a player career left out:
 * [{ id, name, overall, age, club, roles, p }] — `p` is the full player for
 * the ones in the career's own squads.
 */
export function nationMen(state, nation, position) {
  const real = state.realNames !== false, retired = new Set((state.retiredIds || []).map(str)), have = new Set(), out = [], years = Math.max(0, state.currentSeason - 1);
  for (const t of state.teams || []) for (const p of t.players || []) {
    if (have.has(str(p.id))) continue;
    have.add(str(p.id));
    if (p.nationality === nation && p.position === position && !p.isHero && !t.guest && !retired.has(str(p.id))) out.push({ id: str(p.id), name: p.name, overall: p.overall || 60, age: p.age || 25, club: t.name, roles: String(p.originalPositions || ""), p });
  }
  for (const raw of (worldPoolReady() && worldPool()?.rows) || []) {
    if (raw.nationality !== nation || (raw.position || "MID") !== position || have.has(str(raw.player_id)) || retired.has(str(raw.player_id))) continue;
    const r = ageDbRow(raw, years), name = r.short_name || r.long_name || "Player";
    if (r.retired_season != null && state.currentSeason > r.retired_season) continue;
    out.push({ id: str(r.player_id), name: real || Number(r.player_id) >= 9000000 ? name : fakePlayerName(name, r.nationality), overall: r.overall || 60, age: r.age || 25, club: r.team_name || "", roles: String(r.original_positions || r.player_positions || r.positions || "") });
  }
  return out.sort((a, b) => b.overall - a.overall);
}
/** The two sides of a match of nations: full players where the career has them, light ones otherwise. */
export function nationSides(state, T, ids) {
  const squads = editionSquads(state, { ...T, entrants: T.entrants.filter((e) => ids.includes(e.id)) });
  const own = new Map((state.teams || []).filter((t) => !t.guest).flatMap((t) => (t.players || []).map((p) => [str(p.id), p])));
  return ids.map((id) => {
    const e = T.entrants.find((x) => x.id === id);
    const players = (squads.get(id) || []).map((p) => {
      const o = p.overall || 60;
      const lift = { GK: [-20, -40, -20, -25, -40, 0], DEF: [0, -22, -6, -8, 4, 4], MID: [0, -5, 3, 2, -8, -2], FWD: [5, 4, -5, 3, -32, 0] }[p.position] || [0, 0, 0, 0, 0, 0];
      const base = own.has(p.id) ? { ...own.get(p.id), club: p.club } : { ...p, pace: o + lift[0], shooting: p.shooting || o + lift[1], passing: p.passing || o + lift[2], dribbling: o + lift[3], defending: o + lift[4], physical: o + lift[5] };
      return { ...tournamentPlayer(base, id, p.club), potential: base.potential || o };
    });
    return { id, name: e?.name || id, teamColor: e?.color || "", teamLogoUrl: "", nation: e?.nation || "", reputation: Math.round(e?.rating || 65), formation: "4-3-3", players };
  });
}
/** The current round is played: `own` = his finished match ({ id, homeScore, … events, lineups }) if his nation is still in. */
export function playEditionRound(state, T0, own = null) {
  const squads = editionSquads(state, T0);
  const career = new Set((state.teams || []).filter((t) => !t.guest).flatMap((t) => (t.players || []).map((p) => str(p.id))));
  let T = { ...T0, teams: editionTeams(T0, squads), trackIds: [...squads.values()].flat().map((p) => p.id).filter((id) => career.has(id)) };
  const round = T.round;
  const played = T.matches.filter((m) => m.week === round && !m.played).map((m) => (own && own.id === m.id ? { ...m, ...own, played: true } : playEditionMatch(T, m, squads)));
  const byId = new Map(played.map((m) => [m.id, m]));
  T = addStats({ ...T, matches: T.matches.map((m) => byId.get(m.id) || m) }, played);
  T = { ...T, matches: T.matches.map((m) => (byId.has(m.id) ? { ...m, events: [], lineups: undefined } : m)) };
  let final = null;
  if (round >= 3) {
    let pairs;
    if (round === 3) pairs = firstKnockoutPairs(T);
    else {
      const done = T.matches.filter((m) => m.stage === "ko" && m.ko === round - 4).sort((a, b) => a.tie - b.tie);
      if (done.length === 1) final = done[0];
      const w = done.map(tieWinner);
      pairs = [];
      for (let i = 0; i + 1 < w.length; i += 2) pairs.push([w[i], w[i + 1]]);
    }
    if (!final && pairs.length) {
      const n = pairs.length * 2, ki = round - 3;
      T = { ...T, matches: [...T.matches, ...pairs.map(([h, a], i) => tMatch(T, T.season, `k${ki}_${i}`, h, a, round + 1, { stage: "ko", ko: ki, tie: i, round: koRoundName(n), isFinal: n === 2 }))] };
    }
  }
  return { T: final ? T : { ...T, teams: [], round: round + 1 }, final };
}
/** The winners, the awards, the honours and everybody's country stats go into the career. */
export function closeEdition(state, T, final) {
  const s = finish({ ...state, tournament: T }, final, { unmanaged: true });
  const out = { ...s, tournament: state.tournament };
  if (state.tournament === undefined) delete out.tournament;
  return out;
}

/**
 * Editions the manager skipped are played out too (simulateEdition), so the
 * roll of honour has no gaps and every tournament has its scores, awards and
 * player stats. Idempotent per year.
 */
export function simulateSkippedEditions(state, year, excludeKey = null, only = null) {
  const keys = tournamentsForYear(year).filter((k) => k !== excludeKey && (!only || k === only));
  let hist = state.tournamentHistory || [];
  let s = state;
  for (const key of keys) {
    if (hist.some((h) => h.key === key && h.year === year)) continue;
    let ed = null;
    try {
      ed = simulateEdition(s, key, year);
    } catch (e) {
      console.warn("Couldn't play out", key, year, e);
      ed = null;
    }
    if (ed) {
      const own = s.tournament;
      s = finish({ ...s, tournament: ed.T }, ed.final, { unmanaged: true });
      s = { ...s, tournament: own };
      if (own === undefined) delete s.tournament;
      hist = s.tournamentHistory || [];
      continue;
    }
    const def = TOURNAMENTS[key];
    const field = def.kind === "clubs" ? qualifyClubs(state, key, year) : qualifyNations(key, year);
    if (field.length < 2) continue;
    const r = seeded(hashStr(`${key}|${year}|sim`));
    // The group stage as a noisy cut of the field, then a random bracket
    const ranked = field.map((e) => ({ e, f: e.rating + r() * 8 })).sort((a, b) => b.f - a.f).map((x) => x.e);
    let alive = seededShuffle(ranked.slice(0, Math.min(def.ko, ranked.length)), r);
    let runner = null;
    while (alive.length > 1) {
      const next = [];
      for (let i = 0; i + 1 < alive.length; i += 2) {
        const a = alive[i];
        const b = alive[i + 1];
        const pa = 1 / (1 + Math.exp(-(a.rating - b.rating) / 4));
        const w = r() < pa ? a : b;
        if (alive.length === 2) runner = w === a ? b : a;
        next.push(w);
      }
      alive = next;
    }
    const w = alive[0];
    if (!w) continue;
    hist = [
      ...hist,
      {
        id: `${key}_${year}`,
        key,
        year,
        season: state.currentSeason,
        name: tournamentName(key, year, state.realNames !== false),
        kind: def.kind,
        managed: false,
        winner: { id: w.id, name: w.name, nation: w.nation || "", color: w.color || "" },
        runnerUp: runner ? { id: runner.id, name: runner.name, nation: runner.nation || "", color: runner.color || "" } : null,
        hosts: hostsFor(key, year),
      },
    ];
  }
  return hist === s.tournamentHistory ? s : { ...s, tournamentHistory: hist.slice(-40) };
}
