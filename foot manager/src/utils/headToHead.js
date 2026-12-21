/**
 * headToHead.js — the manager's career results archive, head-to-head records
 * and club records.
 *
 * Career results archive (`state.careerResults`)
 * ──────────────────────────────────────────────
 * `state.matches` only holds the current season (it is regenerated at every
 * rollover), so every finished fixture of the manager's club is copied into a
 * compact archive as soon as it is played (`syncCareerResults`, run after the
 * matchday / week / season hooks and before the season rolls over or the
 * manager changes clubs):
 *
 *   list:    [{ s, w, d, id, k, n, o, h, f, a, ps, t, g, bf }]
 *              s season · w week · d day offset in the week (0 Sat … 6 Fri)
 *              id match id · k competition kind (L league · C cup · E Europe ·
 *              P play-offs · F friendly) · n competition name · o opponent id
 *              h 1 at home · f/a goals for/against · ps shoot-out [for, against]
 *              t club the manager was in charge of · g our scorers [[name, n]]
 *              r round of a cup / European / play-off tie (when known)
 *              bf 1 when rebuilt from an old save (may be incomplete)
 *   names:   { id: name } for every club in the list (latest name seen)
 *   seasons: [{ s, t, lg, lv, pos, pts, p, w, d, l, gf, ga, bf }] final league
 *            line of each finished season (the manager's club)
 *   players: [{ s, t, id, n, ap, g, a }] every player who appeared for the
 *            manager's club in a finished season (competitive games only)
 *   bf:      true once old-save data has been backfilled
 *
 * Old saves are backfilled once from whatever survived: the home-gate records
 * (fans.attendance), match-report mails (both venues), the season history and
 * the players' per-competition lines (compStats).
 *
 * Friendlies are archived (kind F) and show in head-to-head, flagged, but
 * never count towards club records, rivals or streaks.
 */
import { clubAtSeason } from "./careerStats";
import { teamById } from "./teamLookup";
import { fixtureDay } from "./weekFlow";

export const RESULTS_CAP = 4000;
const PLAYER_CAP = 3000;
const SEASON_CAP = 200;

export const KIND_LABEL = { L: "League", C: "Cup", E: "Europe", P: "Play-offs", F: "Friendly" };

const str = (v) => (v == null ? "" : String(v));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function emptyArchive() {
  return { v: 1, list: [], names: {}, seasons: [], players: [], bf: false };
}

export const archiveOf = (state) => state?.careerResults || emptyArchive();


/** Competition kind of a fixture. */
export function kindOf(m) {
  if (!m) return "L";
  if (m.isFriendly) return "F";
  if (m.isEuro) return "E";
  if (m.isPlayoff) return "P";
  if (m.isCup) return "C";
  return "L";
}

/** Kind from a competition name only (old-save records). */
function kindFromName(isCup, name) {
  if (!isCup) return "L";
  if (/friendly/i.test(name || "")) return "F";
  if (/champions|europa|conference|uefa|european/i.test(name || "")) return "E";
  if (/play-?off/i.test(name || "")) return "P";
  return "C";
}

/** Club the manager was in charge of at (season, week), from the job history. */
export function clubForSeason(state, season, week = 999) {
  const hist = state?.managerHistory || [];
  for (const h of hist) {
    const u = h?.until || {};
    if (season < (u.season ?? 0) || (season === u.season && week <= (u.week ?? 0))) return str(h.teamId);
  }
  return str(state?.playerTeam);
}

/** Start of the current spell: matches before it belong to the previous manager. */
function spellStart(state) {
  const hist = state?.managerHistory || [];
  const last = hist[hist.length - 1];
  return last?.until ? { season: last.until.season ?? 0, week: last.until.week ?? 0 } : { season: 0, week: 0 };
}

const nameOf = (state, id) => {
  const t = teamById(state, id);
  return t?.name || t?.displayName || null;
};

/** Compact record of a played fixture from the manager's side, or null. */
export function recordFromMatch(state, m, club = state?.playerTeam) {
  if (!m?.played || club == null) return null;
  const me = str(club);
  const home = str(m.homeTeam) === me;
  if (!home && str(m.awayTeam) !== me) return null;
  const hs = Number(m.homeScore);
  const as = Number(m.awayScore);
  if (!Number.isFinite(hs) || !Number.isFinite(as)) return null;
  const k = kindOf(m);
  const rec = {
    s: m.season ?? state.currentSeason,
    w: m.week || 0,
    d: fixtureDay(m),
    id: m.id,
    k,
    n: k === "L" ? state?.leagueData?.leagueShortName || state?.leagueData?.leagueName || "League" : m.competition || KIND_LABEL[k],
    o: str(home ? m.awayTeam : m.homeTeam),
    h: home ? 1 : 0,
    f: home ? hs : as,
    a: home ? as : hs,
    t: me,
  };
  if (m.shootout) rec.ps = home ? [m.shootout.home, m.shootout.away] : [m.shootout.away, m.shootout.home];
  // The round of a cup / European / play-off tie (career timeline: how far a run went)
  if (k !== "L" && k !== "F" && m.round) rec.r = String(m.round);
  const goals = {};
  (m.events || []).forEach((e) => {
    if (e?.type === "goal" && str(e.teamId ?? e.team) === me && e.player && !e.ownGoal) goals[e.player] = (goals[e.player] || 0) + 1;
  });
  const g = Object.entries(goals).sort((x, y) => y[1] - x[1]).slice(0, 4);
  if (g.length) rec.g = g;
  return rec;
}

const keyOf = (r) => `${r.s}|${r.id}`;
const chrono = (r) => num(r.s) * 1000 + num(r.w) * 8 + num(r.d);

/**
 * Copy every newly finished fixture of the manager's club into the archive.
 * Idempotent; returns the same state object when there is nothing new.
 */
export function syncCareerResults(state) {
  if (!state?.playerTeam || !Array.isArray(state.matches)) return state;
  const me = str(state.playerTeam);
  const since = spellStart(state);
  const arch = archiveOf(state);
  let seen = null;
  const fresh = [];
  for (const m of state.matches) {
    if (!m?.played || (str(m.homeTeam) !== me && str(m.awayTeam) !== me)) continue;
    const season = m.season ?? state.currentSeason;
    // Played before the manager arrived at this club
    if (season < since.season || (season === since.season && (m.week || 0) <= since.week)) continue;
    if (!seen) seen = new Set(arch.list.filter((r) => r.s >= season - 1).map(keyOf));
    const k = `${season}|${m.id}`;
    if (seen.has(k)) continue;
    const rec = recordFromMatch(state, m, me);
    if (!rec) continue;
    seen.add(k);
    fresh.push(rec);
  }
  if (!fresh.length) return state;
  const names = { ...arch.names };
  if (!names[me] || names[me] !== nameOf(state, me)) names[me] = nameOf(state, me) || names[me] || "My club";
  fresh.forEach((r) => {
    const n = nameOf(state, r.o);
    if (n) names[r.o] = n;
  });
  const list = [...arch.list, ...fresh].sort((a, b) => chrono(a) - chrono(b)).slice(-RESULTS_CAP);
  return { ...state, careerResults: { ...arch, list, names } };
}

/** Per-player competitive lines at a club in a season (live data: compStats, else season stats). */
function livePlayerLines(state, season, club) {
  const out = new Map();
  const pools = [...(state?.teams || []), ...(state?.euroTeams || [])];
  for (const t of pools) {
    for (const p of t.players || []) {
      if (out.has(str(p.id))) continue;
      const lines = (p.compStats?.[season] || []).filter((l) => str(l.t) === club && !l.est);
      let line = null;
      if (lines.length) {
        line = lines.reduce((acc, l) => ({ ap: acc.ap + num(l.ap), g: acc.g + num(l.g), a: acc.a + num(l.a) }), { ap: 0, g: 0, a: 0 });
      } else if (!p.compStats?.[season]) {
        const st = p.statistics?.[season];
        if (st && str(clubAtSeason(p, season)) === club) line = { ap: num(st.appearances), g: num(st.goals), a: num(st.assists) };
      }
      if (line && line.ap > 0) out.set(str(p.id), { s: Number(season), t: club, id: p.id, n: p.name, ...line });
    }
  }
  return [...out.values()];
}

/**
 * At the end of a season: the club's final league line and every player's
 * competitive season for the club. Idempotent per (season, club).
 */
export function snapshotSeason(state) {
  if (!state?.playerTeam) return state;
  const arch = archiveOf(state);
  const season = state.currentSeason;
  const me = str(state.playerTeam);
  if (arch.seasons.some((x) => x.s === season && x.t === me && !x.bf)) return state;
  const table = [...(state.league || [])].sort(
    (a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor,
  );
  const i = table.findIndex((e) => str(e.teamId) === me);
  const row = table[i];
  const line = {
    s: season,
    t: me,
    lg: state.leagueData?.leagueName || null,
    lv: state.world?.meta?.[state.world.userLeague]?.level || state.leagueData?.level || 1,
    pos: i >= 0 ? i + 1 : null,
    pts: row ? num(row.points) : null,
    p: row ? num(row.played) : 0,
    w: row ? num(row.won) : 0,
    d: row ? num(row.drawn) : 0,
    l: row ? num(row.lost) : 0,
    gf: row ? num(row.goalsFor) : 0,
    ga: row ? num(row.goalsAgainst) : 0,
  };
  const players = livePlayerLines(state, season, me).map(({ s, t, id, n, ap, g, a }) => ({ s, t, id, n, ap, g, a }));
  return {
    ...state,
    careerResults: {
      ...arch,
      names: { ...arch.names, [me]: nameOf(state, me) || arch.names[me] || "My club" },
      seasons: [...arch.seasons.filter((x) => !(x.s === season && x.t === me)), line].slice(-SEASON_CAP),
      players: [...arch.players.filter((x) => !(x.s === season && x.t === me)), ...players].slice(-PLAYER_CAP),
    },
  };
}

/**
 * Old saves: rebuild what can be rebuilt of past seasons, once. Sources:
 * home-gate records, match-report mails, season history. The current season
 * is then picked up by syncCareerResults.
 */
export function backfillCareerResults(state) {
  if (!state?.playerTeam) return state;
  const arch = archiveOf(state);
  if (arch.bf) return state;
  const keys = new Set(arch.list.map(keyOf));
  const names = { ...arch.names };
  const add = [];
  const cur = state.currentSeason;
  const push = (r) => {
    const k = keyOf(r);
    if (keys.has(k)) return;
    keys.add(k);
    add.push(r);
  };
  // Home matches the gate log remembers (the current club's ground)
  for (const g of state.fans?.attendance || []) {
    if (g?.season == null || g.season >= cur || !g.result) continue;
    const k = kindFromName(g.isCup, g.competition);
    const o = str(g.opponentId);
    if (!o) continue;
    if (g.opponent) names[o] = names[o] || g.opponent;
    push({ s: g.season, w: g.week || 0, d: k === "L" ? 0 : 4, id: g.matchId, k, n: g.isCup ? g.competition || "Cup" : state.leagueData?.leagueShortName || "League", o, h: 1, f: num(g.result.f), a: num(g.result.a), t: str(state.playerTeam), bf: 1 });
  }
  // Match-report mails (home and away)
  for (const m of state.mailbox || []) {
    if (m?.type !== "match" || !m.report || m.season == null || m.season >= cur || m.matchId == null) continue;
    const r = m.report;
    if (!Array.isArray(r.s) || r.opp == null) continue;
    const subj = String(m.subject || "");
    const cupName = (subj.match(/^([^:]+):/) || [])[1] || null;
    const k = kindFromName(!!cupName, cupName);
    const o = str(r.opp);
    const vs = (subj.match(/vs (.+)$/) || [])[1];
    if (vs) names[o] = names[o] || vs;
    push({ s: m.season, w: m.week || 0, d: k === "L" ? 0 : 4, id: m.matchId, k, n: cupName || state.leagueData?.leagueShortName || "League", o, h: r.h ? 1 : 0, f: num(r.s[0]), a: num(r.s[1]), t: clubForSeason(state, m.season, m.week || 0), bf: 1 });
  }
  // Season lines from the season history
  const seasons = [...arch.seasons];
  for (const h of state.seasonHistory || []) {
    if (h?.season == null || h.season >= cur) continue;
    const t = clubForSeason(state, h.season);
    if (seasons.some((x) => x.s === h.season && x.t === t)) continue;
    seasons.push({ s: h.season, t, lg: h.league || null, lv: h.level || 1, pos: h.position ?? null, pts: h.points ?? null, bf: 1 });
  }
  // Players' past seasons for the club(s) the manager had
  const players = [...arch.players];
  const have = new Set(players.map((p) => `${p.s}|${p.t}|${p.id}`));
  const pastSeasons = new Set(seasons.map((x) => `${x.s}|${x.t}`));
  for (const key of pastSeasons) {
    const [s, t] = key.split("|");
    livePlayerLines(state, s, t).forEach((p) => {
      const k = `${p.s}|${p.t}|${p.id}`;
      if (have.has(k)) return;
      have.add(k);
      players.push({ s: p.s, t: p.t, id: p.id, n: p.n, ap: p.ap, g: p.g, a: p.a });
    });
  }
  [...new Set(add.map((r) => r.t))].forEach((t) => (names[t] = names[t] || nameOf(state, t) || (state.managerHistory || []).find((h) => str(h.teamId) === t)?.name || "Club"));
  add.forEach((r) => (names[r.o] = nameOf(state, r.o) || names[r.o] || "Unknown"));
  const list = [...arch.list, ...add].sort((a, b) => chrono(a) - chrono(b)).slice(-RESULTS_CAP);
  return { ...state, careerResults: { ...arch, list, names, seasons: seasons.slice(-SEASON_CAP), players: players.slice(-PLAYER_CAP), bf: true } };
}

/** Load-time: make sure the archive exists, backfilled and up to date. */
export function ensureCareerResults(state) {
  if (!state?.playerTeam) return state;
  try {
    return syncCareerResults(backfillCareerResults(state));
  } catch (e) {
    console.warn("Career results backfill failed:", e);
    return state;
  }
}

// ── Reading the archive ─────────────────────────────────────────────────────

/** "W" / "D" / "L" for a record (shoot-outs count as draws, like the record books). */
export const resultOf = (r) => (r.f > r.a ? "W" : r.f < r.a ? "L" : "D");

const emptyRow = (id, name) => ({ id, name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, fr: 0, last: null, first: null, comps: {} });

/** Display name of an archived club id. */
export function archivedName(state, id) {
  return nameOf(state, id) || archiveOf(state).names[str(id)] || "Unknown";
}

/**
 * One row per opponent: { id, name, p, w, d, l, gf, ga, fr, last, first, comps, pts, winPct }.
 * filter: "all" | "competitive" | "friendly"; club: only games in charge of that club.
 */
export function opponentRecords(state, { filter = "all", club = null } = {}) {
  const rows = new Map();
  for (const r of archiveOf(state).list) {
    if (filter === "competitive" && r.k === "F") continue;
    if (filter === "friendly" && r.k !== "F") continue;
    if (club != null && r.t !== str(club)) continue;
    let row = rows.get(r.o);
    if (!row) {
      row = emptyRow(r.o, archivedName(state, r.o));
      rows.set(r.o, row);
    }
    row.p++;
    row.gf += r.f;
    row.ga += r.a;
    const res = resultOf(r);
    if (res === "W") row.w++;
    else if (res === "D") row.d++;
    else row.l++;
    if (r.k === "F") row.fr++;
    row.comps[r.k] = (row.comps[r.k] || 0) + 1;
    if (!row.last || chrono(r) >= chrono(row.last)) row.last = r;
    if (!row.first || chrono(r) < chrono(row.first)) row.first = r;
  }
  return [...rows.values()].map((r) => ({ ...r, pts: r.w * 3 + r.d, winPct: r.p ? Math.round((r.w / r.p) * 100) : 0 }));
}

/** Every meeting with one club, most recent first. */
export function meetingsWith(state, oppId) {
  const id = str(oppId);
  return archiveOf(state)
    .list.filter((r) => r.o === id)
    .sort((a, b) => chrono(b) - chrono(a));
}

/** Points a meeting adds to the rivalry score: tight games count more. */
export const rivalryWeight = (r) => {
  const m = Math.abs(r.f - r.a);
  return m === 0 ? 3 : m === 1 ? 2 : 1;
};

/**
 * Top rival: the club met most often in competitive games, weighted by how
 * close those games were (draw 3, one-goal game 2, anything else 1). At least
 * two competitive meetings. Ties: more meetings, then more defeats.
 * Also: bogey team (most defeats) and favourite opponent (most wins).
 */
export function rivals(state, { club = null } = {}) {
  const score = new Map();
  for (const r of archiveOf(state).list) {
    if (r.k === "F" || (club != null && r.t !== str(club))) continue;
    const e = score.get(r.o) || { id: r.o, score: 0, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    e.score += rivalryWeight(r);
    e.p++;
    e.gf += r.f;
    e.ga += r.a;
    const res = resultOf(r);
    if (res === "W") e.w++;
    else if (res === "D") e.d++;
    else e.l++;
    score.set(r.o, e);
  }
  const all = [...score.values()].map((e) => ({ ...e, name: archivedName(state, e.id) }));
  const pick = (cmp, ok = () => true) => all.filter(ok).sort(cmp)[0] || null;
  return {
    rival: pick((a, b) => b.score - a.score || b.p - a.p || b.l - a.l || a.name.localeCompare(b.name), (e) => e.p >= 2),
    bogey: pick((a, b) => b.l - a.l || a.w - b.w || b.p - a.p, (e) => e.l >= 2),
    favourite: pick((a, b) => b.w - a.w || a.l - b.l || b.p - a.p, (e) => e.w >= 2),
  };
}

/** Totals over the whole archive: { all, competitive, friendly } each { p, w, d, l, gf, ga }. */
export function careerTotals(state, { club = null } = {}) {
  const z = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
  const out = { all: z(), competitive: z(), friendly: z() };
  for (const r of archiveOf(state).list) {
    if (club != null && r.t !== str(club)) continue;
    for (const k of ["all", r.k === "F" ? "friendly" : "competitive"]) {
      const t = out[k];
      t.p++;
      t.gf += r.f;
      t.ga += r.a;
      const res = resultOf(r);
      if (res === "W") t.w++;
      else if (res === "D") t.d++;
      else t.l++;
    }
  }
  return out;
}

/** Clubs the manager has been in charge of (archive + history + current). */
export function managedClubs(state) {
  const arch = archiveOf(state);
  const ids = [];
  const add = (id) => {
    const s = str(id);
    if (s && !ids.includes(s)) ids.push(s);
  };
  (state?.managerHistory || []).forEach((h) => add(h.teamId));
  arch.list.forEach((r) => add(r.t));
  add(state?.playerTeam);
  return ids.map((id) => ({ id, name: archivedName(state, id), current: id === str(state?.playerTeam) }));
}

// ── Club records ────────────────────────────────────────────────────────────

const seasonTag = (s) => `Season ${s}`;
const scoreTag = (r, state) => `${r.f}-${r.a} ${r.h ? "vs" : "at"} ${archivedName(state, r.o)} · ${r.n} · ${seasonTag(r.s)}`;

/** Season lines (league) of a club: snapshots, the season history, and the live season. */
export function seasonLines(state, club) {
  const me = str(club);
  const arch = archiveOf(state);
  const out = new Map();
  arch.seasons.filter((x) => x.t === me).forEach((x) => out.set(x.s, { ...x }));
  // The season in progress
  if (me === str(state?.playerTeam) && !out.has(state.currentSeason)) {
    const table = [...(state.league || [])].sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst));
    const i = table.findIndex((e) => str(e.teamId) === me);
    const row = table[i];
    if (row && row.played > 0)
      out.set(state.currentSeason, { s: state.currentSeason, t: me, lg: state.leagueData?.leagueName, pos: i + 1, pts: num(row.points), p: num(row.played), w: num(row.won), d: num(row.drawn), l: num(row.lost), gf: num(row.goalsFor), ga: num(row.goalsAgainst), live: true });
  }
  return [...out.values()].sort((a, b) => a.s - b.s);
}

/** Competitive totals per season from the archive: { [season]: { p, w, d, l, gf, ga, bf } }. */
function archiveSeasons(state, club) {
  const out = {};
  for (const r of archiveOf(state).list) {
    if (r.k === "F" || r.t !== club) continue;
    const e = (out[r.s] = out[r.s] || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, bf: false });
    e.p++;
    e.gf += r.f;
    e.ga += r.a;
    const res = resultOf(r);
    if (res === "W") e.w++;
    else if (res === "D") e.d++;
    else e.l++;
    if (r.bf) e.bf = true;
  }
  return out;
}

/** Players' competitive seasons at a club: archived snapshots, else live lines. */
export function playerSeasons(state, club) {
  const me = str(club);
  const arch = archiveOf(state);
  const out = new Map();
  arch.players.filter((p) => p.t === me).forEach((p) => out.set(`${p.s}|${p.id}`, p));
  const seasons = new Set([...arch.seasons.filter((x) => x.t === me).map((x) => x.s), ...arch.list.filter((r) => r.t === me).map((r) => r.s)]);
  if (me === str(state?.playerTeam)) seasons.add(state.currentSeason);
  for (const s of seasons) {
    if (arch.players.some((p) => p.t === me && p.s === s)) continue;
    livePlayerLines(state, s, me).forEach((p) => {
      const k = `${p.s}|${p.id}`;
      if (!out.has(k)) out.set(k, { ...p, live: s === state.currentSeason });
    });
  }
  return [...out.values()];
}

/** Longest run of results matching `ok` in chronological order (complete records only). */
function longestRun(list, ok) {
  let best = { n: 0, from: null, to: null };
  let cur = { n: 0, from: null, to: null };
  for (const r of list) {
    if (ok(r)) {
      cur = { n: cur.n + 1, from: cur.n ? cur.from : r, to: r };
      if (cur.n > best.n) best = cur;
    } else cur = { n: 0, from: null, to: null };
  }
  return best;
}

/**
 * Club records for one club (the manager's time there) or the whole career
 * (club = null). Friendlies never count. Returns
 * [{ key, group: "team"|"player", label, value, sub, icon }].
 */
export function clubRecords(state, { club = state?.playerTeam } = {}) {
  const clubs = club == null ? managedClubs(state).map((c) => c.id) : [str(club)];
  const comp = archiveOf(state)
    .list.filter((r) => r.k !== "F" && clubs.includes(r.t))
    .sort((a, b) => chrono(a) - chrono(b));
  const out = [];
  const many = clubs.length > 1;
  const clubTag = (t) => (many ? ` · ${archivedName(state, t)}` : "");

  // ── Team: seasons ──
  const lines = clubs.flatMap((c) => seasonLines(state, c));
  const byArchive = Object.fromEntries(clubs.map((c) => [c, archiveSeasons(state, c)]));
  const liveTag = (x) => (x.live ? " (so far)" : "");
  const best = (arr, val, cmp = (a, b) => b - a) => arr.filter((x) => val(x) != null).sort((a, b) => cmp(val(a), val(b)) || a.s - b.s)[0];

  const pts = best(lines, (x) => (x.pts == null ? null : x.pts));
  if (pts) out.push({ key: "points", group: "team", label: "Most league points", value: `${pts.pts} pts`, sub: `${seasonTag(pts.s)}${pts.lg ? ` · ${pts.lg}` : ""}${pts.pos ? ` · ${ordinalN(pts.pos)}` : ""}${liveTag(pts)}${clubTag(pts.t)}`, icon: "podium" });

  const finish = lines.filter((x) => x.pos && !x.live).sort((a, b) => (a.lv || 1) - (b.lv || 1) || a.pos - b.pos || (b.pts || 0) - (a.pts || 0))[0];
  if (finish) out.push({ key: "finish", group: "team", label: "Best league finish", value: ordinalN(finish.pos), sub: `${finish.lg || "League"} · ${seasonTag(finish.s)}${clubTag(finish.t)}`, icon: "trophy" });

  // Per-season totals over every competition (archive), topped up by the league line
  const seasonTotals = [];
  for (const c of clubs) {
    const arch = byArchive[c];
    const seasons = new Set([...Object.keys(arch).map(Number), ...lines.filter((x) => x.t === c).map((x) => x.s)]);
    for (const s of seasons) {
      const a = arch[s] || { p: 0, w: 0, gf: 0, ga: 0 };
      const l = lines.find((x) => x.t === c && x.s === s) || {};
      seasonTotals.push({ s, t: c, gf: Math.max(a.gf || 0, l.gf || 0), w: Math.max(a.w || 0, l.w || 0), live: !!l.live || s === state.currentSeason });
    }
  }
  const goals = best(seasonTotals, (x) => (x.gf > 0 ? x.gf : null));
  if (goals) out.push({ key: "goals", group: "team", label: "Most goals in a season", value: `${goals.gf}`, sub: `All competitions · ${seasonTag(goals.s)}${liveTag(goals)}${clubTag(goals.t)}`, icon: "football" });
  const wins = best(seasonTotals, (x) => (x.w > 0 ? x.w : null));
  if (wins) out.push({ key: "wins", group: "team", label: "Most wins in a season", value: `${wins.w}`, sub: `All competitions · ${seasonTag(wins.s)}${liveTag(wins)}${clubTag(wins.t)}`, icon: "checkmark-circle" });

  const defence = best(lines.filter((x) => !x.live && x.p > 0 && x.ga != null), (x) => x.ga, (a, b) => a - b);
  if (defence) out.push({ key: "defence", group: "team", label: "Fewest league goals conceded", value: `${defence.ga}`, sub: `${defence.p} games · ${seasonTag(defence.s)}${clubTag(defence.t)}`, icon: "shield" });

  // ── Team: matches ──
  const margin = (r) => r.f - r.a;
  const bigWin = comp.filter((r) => margin(r) > 0).sort((a, b) => margin(b) - margin(a) || b.f - a.f || chrono(a) - chrono(b))[0];
  if (bigWin) out.push({ key: "bigWin", group: "team", label: "Biggest win", value: `${bigWin.f}-${bigWin.a}`, sub: scoreTag(bigWin, state) + clubTag(bigWin.t), icon: "flash", opp: bigWin.o });
  const bigLoss = comp.filter((r) => margin(r) < 0).sort((a, b) => margin(a) - margin(b) || b.a - a.a || chrono(a) - chrono(b))[0];
  if (bigLoss) out.push({ key: "bigLoss", group: "team", label: "Heaviest defeat", value: `${bigLoss.f}-${bigLoss.a}`, sub: scoreTag(bigLoss, state) + clubTag(bigLoss.t), icon: "sad", opp: bigLoss.o });
  const goalFest = comp.filter((r) => r.f + r.a > 0).sort((a, b) => b.f + b.a - (a.f + a.a) || chrono(a) - chrono(b))[0];
  if (goalFest) out.push({ key: "goalFest", group: "team", label: "Highest-scoring game", value: `${goalFest.f + goalFest.a} goals`, sub: scoreTag(goalFest, state) + clubTag(goalFest.t), icon: "flame", opp: goalFest.o });

  // Runs: only over complete records (backfilled seasons have gaps), per club
  const runOf = (ok) => {
    let top = { n: 0 };
    for (const c of clubs) {
      const run = longestRun(comp.filter((r) => r.t === c && !r.bf), ok);
      if (run.n > top.n) top = { ...run, t: c };
    }
    return top;
  };
  const runSub = (run) => `${seasonTag(run.from.s)} wk ${run.from.w} – ${run.to.s !== run.from.s ? `${seasonTag(run.to.s)} ` : ""}wk ${run.to.w}${clubTag(run.t)}`;
  const winRun = runOf((r) => resultOf(r) === "W");
  if (winRun.n >= 2) out.push({ key: "winRun", group: "team", label: "Longest winning run", value: `${winRun.n} games`, sub: runSub(winRun), icon: "trending-up" });
  const unbeaten = runOf((r) => resultOf(r) !== "L");
  if (unbeaten.n >= 2) out.push({ key: "unbeaten", group: "team", label: "Longest unbeaten run", value: `${unbeaten.n} games`, sub: runSub(unbeaten), icon: "ribbon" });
  const cleanRun = runOf((r) => r.a === 0);
  if (cleanRun.n >= 2) out.push({ key: "cleanRun", group: "team", label: "Most clean sheets in a row", value: `${cleanRun.n} games`, sub: runSub(cleanRun), icon: "lock-closed" });

  // ── Players ──
  const ps = clubs.flatMap((c) => playerSeasons(state, c).map((p) => ({ ...p, t: c })));
  const pSub = (p) => `${seasonTag(p.s)}${p.live ? " (so far)" : ""}${clubTag(p.t)}`;
  const pBest = (val, label, unit, key, icon) => {
    const p = ps.filter((x) => val(x) > 0).sort((a, b) => val(b) - val(a) || a.s - b.s || String(a.n).localeCompare(String(b.n)))[0];
    if (p) out.push({ key, group: "player", label, value: `${val(p)} ${unit}`, sub: `${p.n} · ${pSub(p)}`, icon, playerId: p.id });
  };
  pBest((p) => num(p.g), "Most goals in a season", "goals", "pGoals", "football");
  pBest((p) => num(p.a), "Most assists in a season", "assists", "pAssists", "git-branch");
  pBest((p) => num(p.g) + num(p.a), "Most goals + assists in a season", "G+A", "pGA", "star");
  pBest((p) => num(p.ap), "Most appearances in a season", "apps", "pApps", "person");

  // All-time (seasons under this manager)
  const total = new Map();
  ps.forEach((p) => {
    const k = `${p.t}|${p.id}`;
    const e = total.get(k) || { id: p.id, n: p.n, t: p.t, ap: 0, g: 0, a: 0, seasons: 0 };
    e.ap += num(p.ap);
    e.g += num(p.g);
    e.a += num(p.a);
    e.seasons++;
    e.n = p.n || e.n;
    total.set(k, e);
  });
  const tot = [...total.values()];
  const tBest = (val, label, unit, key, icon) => {
    const p = tot.filter((x) => val(x) > 0).sort((a, b) => val(b) - val(a) || b.ap - a.ap)[0];
    if (p) out.push({ key, group: "player", label, value: `${val(p)} ${unit}`, sub: `${p.n} · ${p.seasons} season${p.seasons === 1 ? "" : "s"}${clubTag(p.t)}`, icon, playerId: p.id });
  };
  tBest((p) => p.g, "All-time top scorer", "goals", "tGoals", "medal");
  tBest((p) => p.g + p.a, "All-time goals + assists", "G+A", "tGA", "sparkles");
  tBest((p) => p.ap, "Most appearances", "apps", "tApps", "people");
  return out;
}

function ordinalN(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
