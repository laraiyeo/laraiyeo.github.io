// International (summer tournament) stats of a player.
//
// While a tournament runs (utils/tournaments.js), T.stats holds every player's
// tournament totals and T.plog a per-match log for the players the career
// knows (the manager's side and every player of state.teams). When the
// tournament ends, foldIntlIntoCareer writes both onto the career's own
// players as `player.intl`:
//
//   intl = {
//     nation, teamId, teamName,              // the side he last played for
//     tours: [{ tid, key, kind, name, short, year, season, teamId, teamName,
//               nation, ap, g, a, rs, cs, gc, mp, motm, yc, rc, finish, won }],
//     log:   [{ tid, comp, kind, season, year, m, rd, t, tn, opp, on, h, hs,
//               as, so, r, g, a, mins, motm, yc, rc }],   // newest last, capped
//   }
//
// The persisted tours count towards career totals (badgeSystem
// getPlayerCareerStats). During the tournament, tournamentView overlays each
// side's players with tournamentSeasonStats, so the squad, the field view,
// form and the game log read the tournament like a season.

export const INTL_LOG_CAP = 60;
import { careerSeasonRows } from "./careerStats";
const str = (v) => (v == null ? "" : String(v));

/** Minutes each player of `side` played in match `m` (null when the match kept no line-ups). */
export function minutesFor(m, side) {
  const lu = m?.lineups?.[side];
  if (!lu?.starters?.length) return null;
  const out = {};
  const off = {};
  for (const sub of lu.subs || []) {
    if (sub.outId != null) off[str(sub.outId)] = sub.minute ?? 90;
    out[str(sub.playerId)] = Math.max(1, 90 - (sub.minute ?? 90));
  }
  for (const id of lu.starters) out[str(id)] = off[str(id)] ?? 90;
  return out;
}

/**
 * Per-match log entries (one per rated player in `track`) for played
 * tournament matches. Run on the full event list, before the simulated
 * matches are trimmed.
 */
export function matchLogEntries(T, played, track) {
  const add = {};
  for (const m of played) {
    const ev = m.events || [];
    const rated = ev.filter((e) => e.type === "match_rating" && track.has(str(e.playerId)));
    if (!rated.length) continue;
    const count = (type, pid, key = "playerId") => ev.filter((e) => e.type === type && !e.ownGoal && str(e[key]) === pid).length;
    const mins = { [m.homeTeam]: minutesFor(m, m.homeTeam), [m.awayTeam]: minutesFor(m, m.awayTeam) };
    for (const e of rated) {
      const pid = str(e.playerId);
      const side = e.teamId ?? e.team;
      const home = str(side) === str(m.homeTeam);
      (add[pid] = add[pid] || []).push({
        m: m.id,
        rd: m.round || "",
        st: m.stage || "",
        t: side,
        opp: home ? m.awayTeam : m.homeTeam,
        h: home ? 1 : 0,
        hs: m.homeScore,
        as: m.awayScore,
        so: m.shootout ? [m.shootout.home, m.shootout.away] : null,
        r: Math.round((Number(e.rating) || 6) * 10) / 10,
        g: count("goal", pid),
        a: count("goal", pid, "assistId"),
        yc: count("yellow_card", pid),
        rc: count("red_card", pid),
        motm: e.motm ? 1 : 0,
        mins: mins[side]?.[pid] ?? e.mins ?? 90,
      });
    }
  }
  return add;
}

const sideOf = (T, id) => (T?.teams || []).find((t) => str(t.id) === str(id));
const entrantOf = (T, id) => (T?.entrants || []).find((e) => str(e.id) === str(id));

/** Goals conceded / minutes from a player's log entries. */
function fromLog(entries = []) {
  let gc = 0;
  let mp = 0;
  for (const x of entries) {
    gc += x.h ? x.as : x.hs;
    mp += x.mins || 0;
  }
  return { gc, mp };
}

/** This player's tour of tournament T (live or finished), or null. */
export function tourOf(T, pid) {
  const st = T?.stats?.[str(pid)];
  if (!st) return null;
  const team = sideOf(T, st.t);
  const ent = entrantOf(T, st.t);
  const log = (T.plog || {})[str(pid)] || [];
  const { gc, mp } = fromLog(log);
  return {
    tid: T.id,
    key: T.key,
    kind: T.kind,
    name: T.name,
    short: T.short || T.name,
    year: T.year,
    season: T.season,
    teamId: st.t,
    teamName: team?.name || ent?.name || "",
    nation: team?.nation || ent?.nation || "",
    color: team?.teamColor || ent?.color || "",
    logo: team?.teamLogoUrl || ent?.logo || "",
    ap: st.ap || 0,
    g: st.g || 0,
    a: st.a || 0,
    rs: Math.round((st.rs || 0) * 10) / 10,
    cs: st.cs || 0,
    gc: log.length ? gc : 0,
    mp: log.length ? mp : (st.ap || 0) * 90,
    motm: st.motm || 0,
    yc: st.yc || 0,
    rc: st.rc || 0,
    live: T.phase !== "done",
  };
}

/** Log entries of tournament T for a player, in the persisted shape (opponent names resolved). */
export function logOf(T, pid) {
  return ((T?.plog || {})[str(pid)] || []).map((x) => {
    const opp = sideOf(T, x.opp) || entrantOf(T, x.opp);
    const own = sideOf(T, x.t) || entrantOf(T, x.t);
    return {
      ...x,
      tid: T.id,
      comp: T.short || T.name,
      kind: T.kind,
      season: T.season,
      year: T.year,
      tn: own?.name || "",
      tc: own?.teamColor || own?.color || "",
      tl: own?.teamLogoUrl || own?.logo || "",
      on: opp?.name || "",
      oc: opp?.teamColor || opp?.color || "",
      ol: opp?.teamLogoUrl || opp?.logo || "",
    };
  });
}

/** Sum of tours. */
export function intlTotals(tours = []) {
  const t = { tours: 0, ap: 0, g: 0, a: 0, rs: 0, cs: 0, gc: 0, mp: 0, motm: 0, yc: 0, rc: 0 };
  for (const x of tours) {
    t.tours++;
    for (const k of ["ap", "g", "a", "rs", "cs", "gc", "mp", "motm", "yc", "rc"]) t[k] += x[k] || 0;
  }
  t.avg = t.ap ? t.rs / t.ap : null;
  return t;
}

/**
 * Everything international about a player: the persisted record plus the
 * tournament on now (state.tournament). `live` is the running tour (counted
 * in `tours` too) so a caller can tell it apart.
 */
export function intlOf(player, state) {
  const base = mergeIntl(player?.intl || null, bankIntl(state, player?.id));
  const T = state?.tournament;
  const liveTour = T && T.key && (T.phase === "play" || T.phase === "done") ? tourOf(T, player?.id) : null;
  const persisted = base?.tours || [];
  const live = liveTour && !persisted.some((x) => x.tid === liveTour.tid) ? liveTour : null;
  const tours = live ? [...persisted, live] : persisted;
  const log = live ? [...(base?.log || []), ...logOf(T, player?.id)] : base?.log || [];
  const lastNat = [...tours].reverse().find((x) => x.kind !== "clubs");
  if (!tours.length) return null;
  return {
    nation: lastNat?.nation || base?.nation || "",
    teamId: lastNat?.teamId || base?.teamId || null,
    teamName: lastNat?.teamName || base?.teamName || "",
    color: lastNat?.color || "",
    tours,
    national: tours.filter((x) => x.kind !== "clubs"),
    log,
    live,
    totals: intlTotals(tours),
  };
}

// ── The international bank: players outside the career's league ─────────────
//
// Only the career's own league lives in state.teams; everyone else (a Serie A
// player called up by the USA) is rebuilt from the database each time, so his
// record can't sit on his player object. foldIntlIntoCareer files it in
// state.intlBank instead, compactly:
//
//   intlBank = {
//     t:   { [tid]: { key, kind, name, short, year, season,
//                     sides: { [teamId]: { n, na, c, l, f } } } },   // name, nation, colour, logo, finish
//     p:   { [pid]: [[tid, teamId, ap, g, a, rs, cs, gc, mp, motm, yc, rc], ...] },
//     log: { [pid]: [...log entries] },    // only players with a match log (the manager's side)
//   }
//
// intlOf reads the bank and the player's own record together, so his Country
// Stats survive from one tournament to the next wherever he plays.

const BANK_FIELDS = ["ap", "g", "a", "rs", "cs", "gc", "mp", "motm", "yc", "rc"];

/** A player's banked record in player.intl's shape, or null. */
export function bankIntl(state, pid) {
  const bank = state?.intlBank;
  const rows = bank?.p?.[str(pid)];
  if (!rows?.length) return null;
  const tours = [];
  for (const r of rows) {
    const [tid, teamId] = r;
    const meta = bank.t?.[tid];
    if (!meta) continue;
    const side = meta.sides?.[str(teamId)] || {};
    const tour = { tid, key: meta.key, kind: meta.kind, name: meta.name, short: meta.short || meta.name, year: meta.year, season: meta.season, teamId, teamName: side.n || "", nation: side.na || "", color: side.c || "", logo: side.l || "" };
    BANK_FIELDS.forEach((k, i) => (tour[k] = Number(r[2 + i]) || 0));
    tour.finish = side.f || "";
    tour.won = side.f === "Winners";
    tours.push(tour);
  }
  if (!tours.length) return null;
  const lastNat = [...tours].reverse().find((x) => x.kind !== "clubs");
  return { nation: lastNat?.nation || "", teamId: lastNat?.teamId || null, teamName: lastNat?.teamName || "", tours, log: bank.log?.[str(pid)] || [] };
}

/** Two records of one player together (his own and the bank's), each tour and match once. */
export function mergeIntl(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const seen = new Set((a.tours || []).map((x) => x.tid));
  const tours = [...(a.tours || []), ...(b.tours || []).filter((x) => !seen.has(x.tid))].sort((x, y) => (x.season ?? 0) - (y.season ?? 0) || (x.year ?? 0) - (y.year ?? 0));
  const logKey = (x) => `${x.tid}|${x.m}`;
  const seenLog = new Set((a.log || []).map(logKey));
  const log = [...(b.log || []).filter((x) => !seenLog.has(logKey(x))), ...(a.log || [])].sort((x, y) => (x.season ?? 0) - (y.season ?? 0) || (x.year ?? 0) - (y.year ?? 0)).slice(-INTL_LOG_CAP);
  const lastNat = [...tours].reverse().find((x) => x.kind !== "clubs");
  return { nation: lastNat?.nation || a.nation || b.nation || "", teamId: lastNat?.teamId || a.teamId || b.teamId || null, teamName: lastNat?.teamName || a.teamName || b.teamName || "", tours, log };
}

/** Totals of the persisted tours only (what career totals add on top of statistics). */
export const persistedIntlTotals = (player) => intlTotals(player?.intl?.tours || []);

/**
 * The tournament as a season-stats object (the shape of statistics[season]),
 * with a match log rebuilt from T.plog so game logs and form work. `intl`
 * marks it so the career's season rows don't credit it to a club.
 */
export function tournamentSeasonStats(T, pid) {
  const st = T?.stats?.[str(pid)];
  if (!st) return null;
  const log = (T.plog || {})[str(pid)] || [];
  const matches = [];
  for (const x of log) {
    matches.push({ matchId: x.m, statType: "appearance" });
    matches.push({ matchId: x.m, statType: "match_rating", rating: x.r });
    matches.push({ matchId: x.m, statType: "minutes_played", minutes: x.mins });
    for (let i = 0; i < x.g; i++) matches.push({ matchId: x.m, statType: "goal" });
    for (let i = 0; i < x.a; i++) matches.push({ matchId: x.m, statType: "assist" });
    for (let i = 0; i < x.yc; i++) matches.push({ matchId: x.m, statType: "yellow_card" });
    for (let i = 0; i < x.rc; i++) matches.push({ matchId: x.m, statType: "red_card" });
  }
  const { gc, mp } = fromLog(log);
  return {
    intl: true,
    goals: st.g || 0,
    assists: st.a || 0,
    appearances: st.ap || 0,
    matchRating: st.rs || 0,
    matchRatingCount: st.ap || 0,
    cleanSheets: st.cs || 0,
    goalsAgainst: gc,
    minutesPlayed: log.length ? mp : (st.ap || 0) * 90,
    motm: st.motm || 0,
    yellowCards: st.yc || 0,
    redCards: st.rc || 0,
    matches,
  };
}

/**
 * The tournament's sides with each player's current-season stats replaced by
 * his tournament stats (the club season hasn't started while a summer
 * tournament is on). The club seasons before stay, so career totals and
 * badges are his real ones.
 */
export function overlayTournamentStats(T, season) {
  return (T?.teams || []).map((team) => ({
    ...team,
    players: (team.players || []).map((p) => {
      const ts = tournamentSeasonStats(T, p.id);
      if (!ts) return p;
      return { ...p, statistics: { ...(p.statistics || {}), [season]: ts } };
    }),
  }));
}

/**
 * Write tournament T's tours and logs onto the career's players (state.teams).
 * `finishOf(teamId)` → how far his side went ("Winners", "Quarter-finals"…).
 */
export function foldIntlIntoCareer(state, T, finishOf = null) {
  if (!T?.stats) return state;
  const ids = new Set(Object.keys(T.stats));
  const inCareer = new Set();
  let touched = false;
  const bank0 = state.intlBank || null;
  const teams = (state.teams || []).map((team) => {
    if (!(team.players || []).some((p) => ids.has(str(p.id)))) return team;
    return {
      ...team,
      players: team.players.map((p) => {
        const tour = ids.has(str(p.id)) ? tourOf({ ...T, phase: "done" }, p.id) : null;
        if (!tour || !tour.ap) return p;
        touched = true;
        inCareer.add(str(p.id));
        // His earlier tours may be in the bank (from before he joined the league)
        const prev = mergeIntl(p.intl || null, bankIntl({ intlBank: bank0 }, p.id)) || { tours: [], log: [] };
        const finish = finishOf ? finishOf(tour.teamId) : "";
        const tours = [...(prev.tours || []).filter((x) => x.tid !== tour.tid), { ...tour, live: undefined, finish, won: finish === "Winners" }];
        const log = [...(prev.log || []).filter((x) => x.tid !== T.id), ...logOf(T, p.id)].slice(-INTL_LOG_CAP);
        const nat = T.kind !== "clubs";
        return {
          ...p,
          intl: {
            nation: nat ? tour.nation : prev.nation || "",
            teamId: nat ? tour.teamId : prev.teamId || null,
            teamName: nat ? tour.teamName : prev.teamName || "",
            tours,
            log,
          },
        };
      }),
    };
  });
  // Everyone else who played files his tour in the bank (state.intlBank)
  const done = { ...T, phase: "done" };
  const bp = { ...(bank0?.p || {}) };
  const log = { ...(bank0?.log || {}) };
  const sides = {};
  let banked = 0;
  for (const pid of ids) {
    const tour = tourOf(done, pid);
    if (!tour || !tour.ap) continue;
    if (inCareer.has(pid)) {
      // Moved to the career's own record: the bank keeps no second copy
      delete bp[pid];
      delete log[pid];
      continue;
    }
    banked++;
    const tk = str(tour.teamId);
    if (!sides[tk]) sides[tk] = { n: tour.teamName || "", na: tour.nation || "", c: tour.color || "", l: tour.logo || "", f: finishOf ? finishOf(tour.teamId) || "" : "" };
    const row = [T.id, tour.teamId, ...BANK_FIELDS.map((k) => (k === "rs" ? Math.round((tour[k] || 0) * 10) / 10 : tour[k] || 0))];
    bp[pid] = [...(bp[pid] || []).filter((r) => r[0] !== T.id), row];
    const entries = logOf(T, pid);
    if (entries.length) log[pid] = [...(log[pid] || []).filter((x) => x.tid !== T.id), ...entries].slice(-INTL_LOG_CAP);
  }
  if (!banked && !touched) return state;
  const t = { ...(bank0?.t || {}) };
  if (banked) t[T.id] = { key: T.key, kind: T.kind, name: T.name, short: T.short || T.name, year: T.year, season: T.season, sides };
  return { ...state, ...(touched ? { teams } : {}), intlBank: { t, p: bp, log } };
}

// ── Tournament player stats boards (screens/tournament/TournamentStatsScreen) ──

const avg = (r) => (r.ap ? r.rs / r.ap : 0);

/** A rating needs enough games to count: a third of the most anyone has played (at least 1). */
export const minRatedApps = (rows) => Math.max(1, Math.ceil(Math.max(0, ...rows.map((r) => r.ap || 0)) / 3));

export const STAT_BOARDS = [
  { key: "g", label: "Goals", value: (r) => r.g, show: (r) => String(r.g), sub: (r) => `${r.a} ast · ${r.ap} app`, keep: (r) => r.g > 0, order: (a, b) => b.g - a.g || b.a - a.a || a.ap - b.ap },
  { key: "a", label: "Assists", value: (r) => r.a, show: (r) => String(r.a), sub: (r) => `${r.g} gls · ${r.ap} app`, keep: (r) => r.a > 0, order: (a, b) => b.a - a.a || b.g - a.g || a.ap - b.ap },
  { key: "rtg", label: "Rating", value: avg, show: (r) => avg(r).toFixed(2), sub: (r) => `${r.ap} app · ${r.g} gls`, keep: (r, rows) => r.ap >= minRatedApps(rows), order: (a, b) => avg(b) - avg(a) || b.ap - a.ap },
  { key: "cs", label: "Clean sheets", value: (r) => r.cs, show: (r) => String(r.cs), sub: (r) => `${r.ap} app`, keep: (r) => r.cs > 0 && r.pos === "GK", order: (a, b) => b.cs - a.cs || a.ap - b.ap },
  { key: "motm", label: "Player of the match", value: (r) => r.motm, show: (r) => String(r.motm), sub: (r) => `${r.ap} app · ${avg(r).toFixed(1)} avg`, keep: (r) => r.motm > 0, order: (a, b) => b.motm - a.motm || avg(b) - avg(a) },
  { key: "cards", label: "Cards", value: (r) => r.yc + r.rc * 2, show: (r) => `${r.yc}/${r.rc}`, sub: (r) => `${r.ap} app`, keep: (r) => r.yc + r.rc > 0, order: (a, b) => b.rc - a.rc || b.yc - a.yc },
];

/** Rows of one board: [{ id, n, t, pos, g, a, ap, rs, cs, motm, yc, rc }] */
export function boardRows(T, key, { mine = false, limit = 25 } = {}) {
  const board = STAT_BOARDS.find((b) => b.key === key) || STAT_BOARDS[0];
  const all = Object.entries(T?.stats || {}).map(([id, r]) => ({ id, g: 0, a: 0, ap: 0, rs: 0, cs: 0, motm: 0, yc: 0, rc: 0, ...r }));
  const rows = mine ? all.filter((r) => r.t === T.userId) : all;
  return rows
    .filter((r) => r.ap > 0 || r.g > 0)
    .filter((r) => board.keep(r, rows))
    .sort(board.order)
    .slice(0, limit);
}

// ── The player screen's Career tab ──────────────────────────────────────────

/**
 * A Club World Cup side's id is "cwc_<club id>" (tournaments.worldClubs): the
 * club's own id, so its games and medals go with that club's season. The
 * invented extra clubs ("cwc_x_…") and national sides ("nat_…") stay as they are.
 */
export const tourClubId = (id) => {
  const s = str(id);
  return /^cwc_(?!x_)/.test(s) ? s.slice(4) : s;
};

/**
 * Season Stats rows (careerSeasonRows, plus Club World Cup tours under the
 * club's season), Country Stats rows (one per season for his nation), and
 * the Career Stats totals: exactly the sum of those two tables.
 * `intl` is intlOf(player, state).
 */
export function careerTables(player, intl) {
  const ZERO = () => ({ ap: 0, g: 0, a: 0, rs: 0, rc: 0, cs: 0, gc: 0, mp: 0 });

  // ── Season Stats: one row per club per season (every competition, the
  // estimated spells before he joined included). The Club World Cup is a
  // club competition: it is listed under that club's season.
  const clubTours = (intl?.tours || []).filter((x) => x.kind === "clubs");
  const seasonRows = careerSeasonRows(player).map((r) => ({ ...r, comps: [...r.comps], totals: { ...r.totals } }));
  for (const x of clubTours) {
    const clubId = tourClubId(x.teamId);
    // (rs: rating sum ×10 and rc: rated games, as the club lines keep them)
    const line = { t: clubId, k: "C", n: x.name, ap: x.ap || 0, g: x.g || 0, a: x.a || 0, rs: Math.round((x.rs || 0) * 10), rc: x.ap || 0, cs: x.cs || 0, gc: x.gc || 0, mp: x.mp || 0 };
    let row = seasonRows.find((r) => r.season === x.season && String(r.teamId) === clubId);
    if (!row) {
      row = { key: `${x.season}_${clubId}_cwc`, season: x.season, teamId: clubId, totals: ZERO(), comps: [] };
      seasonRows.push(row);
    }
    row.comps.push(line);
    for (const f of Object.keys(row.totals)) row.totals[f] += line[f] || 0;
  }
  seasonRows.sort((a, b) => b.season - a.season);

  // ── Country Stats: one row per season for his nation (a summer's tournaments)
  const natTours = (intl?.national || []).slice().reverse();
  const natSeasons = [];
  for (const x of natTours) {
    let row = natSeasons.find((r) => r.season === x.season);
    if (!row) {
      row = { season: x.season, name: x.teamName || x.nation || intl.teamName || intl.nation, nation: x.nation || intl.nation, color: x.color || intl.color, tours: [], totals: { ap: 0, g: 0, a: 0, rs: 0, cs: 0, gc: 0, mp: 0 } };
      natSeasons.push(row);
    }
    row.tours.push(x);
    for (const k of Object.keys(row.totals)) row.totals[k] += x[k] || 0;
  }
  natSeasons.sort((a, b) => (b.season || 0) - (a.season || 0));
  const natFirstSeason = natSeasons.length ? Math.min(...natSeasons.map((r) => r.season || 1)) : null;

  // ── Career Stats = Season Stats + Country Stats (the rows below add up to it)
  const club = seasonRows.reduce((t, r) => {
    for (const f of Object.keys(t)) t[f] += r.totals[f] || 0;
    return t;
  }, ZERO());
  const nat = natSeasons.reduce((t, r) => {
    for (const f of Object.keys(t)) t[f] += r.totals[f] || 0;
    return t;
  }, { ap: 0, g: 0, a: 0, rs: 0, cs: 0, gc: 0, mp: 0 });
  const totalApps = club.ap + nat.ap;
  const totalGoals = club.g + nat.g;
  const totalAssists = club.a + nat.a;
  const totalGoalsAgainst = club.gc + nat.gc;
  const totalCleanSheets = club.cs + nat.cs;
  const totalMins = club.mp + nat.mp;
  const ratedGames = club.rc + nat.ap;
  const avgRating = ratedGames > 0 ? (club.rs / 10 + nat.rs) / ratedGames : null;
  // Player of the match: club seasons (not a tournament laid over the
  // season in the tournament view) + every tournament he played
  const totalMotm =
    Object.values(player?.statistics || {}).reduce((n, st) => n + (st && !st.intl ? st.motm || 0 : 0), 0) +
    (intl?.tours || []).reduce((n, x) => n + (x.motm || 0), 0);
  return {
    seasonRows,
    natSeasons,
    natFirstSeason,
    totals: { ap: totalApps, g: totalGoals, a: totalAssists, gc: totalGoalsAgainst, cs: totalCleanSheets, mp: totalMins, rating: avgRating, motm: totalMotm, club, nat },
  };
}
