/**
 * cupSim.js — player stats for cup and European ties nobody watched.
 *
 * The domestic cups of other nations, the European competitions and the ties
 * of the manager's own cup between clubs outside his league are settled on
 * club ratings (competitions.js, cup.js), so they carry a score but no
 * players. Here each side of each played tie is played out over the squad the
 * club had that week (worldSim.playMatch: starters, subs, scorers that fit the
 * score, cards and ratings), deterministically from the tie's own seed. The
 * result is a list of "virtual" matches in the shape of state.matches (goal
 * and match_rating events, lineups) that competitionPlayerStats reads like
 * real ones, plus the squads so names and positions resolve.
 *
 * Sides that already have player data (the manager's matches, league clubs in
 * full simulations) are left alone; a side with known scorers but no ratings
 * (a quick-simmed cup tie) keeps its scorers and gets the rest.
 */
import { onCareerSwitch } from "./careerSwitch";
import { playMatch, squadAt, seasonLengthOf, worldPoolReady, worldPoolVersion, leagueAt as worldLeagueAt, worldClubsThisSeason, worldGameLog } from "./worldSim";
import { leagueAt, EURO_KO, leaguePhaseRounds, cupAt } from "./competitions";
import { seeded, simulateScore } from "./sim";
import { isDomesticCupMatch } from "./cup";
import { hashStr, fakePlayerName } from "./fictional";

const str = (v) => (v == null ? "" : String(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Who a club could field in `week` of `season`:
 * { players: [{ id, name, position, overall, shooting, passing }], real }
 * or null. League clubs use their live squads; everyone else the world pool.
 */
function sideSquad(state, clubId, season, week, sl, memo) {
  const k = `${clubId}|${week}`;
  if (memo.has(k)) return memo.get(k);
  const id = str(clubId);
  let out = null;
  const live = (state.teams || []).find((t) => !t.guest && str(t.id) === id);
  if (live?.players?.length) {
    // (a tie of weeks ago: without those who only came to the club since. A player career's hero is in none: all his matches are real)
    const came = (p) => {
      const e = p.teamHistory?.[p.teamHistory.length - 1];
      return !!e && str(e.teamId) === id && e.startSeason === season && e.startWeek > week;
    };
    const fit = live.players.filter((p) => !p.injured && !p.retired && !(state.pc && str(p.id) === str(state.pc.heroId))), then = fit.filter((p) => !came(p));
    const players = (then.length >= 11 ? then : fit)
      .map((p) => ({ id: str(p.id), name: p.name, position: p.position || "MID", overall: p.overall || 60, shooting: p.shooting ?? p.attributes?.shooting, passing: p.passing ?? p.attributes?.passing }));
    out = { players, real: true };
  } else if (worldPoolReady()) {
    const realNames = state.world?.realNames !== false && state.realNames !== false;
    let rows = memo.get(`rows|${id}`);
    if (!rows) {
      rows = squadAt(state, id, season, sl);
      memo.set(`rows|${id}`, rows);
    }
    const players = rows
      .filter((x) => x.from <= week && x.to >= week)
      .map(({ row }) => {
        const real = row.short_name || row.long_name || "Player";
        return { id: str(row.player_id), name: realNames ? real : fakePlayerName(real, row.nationality), position: row.position || "MID", overall: row.overall || 60, shooting: row.shooting, passing: row.passing };
      });
    out = { players, real: false };
  }
  // A guest squad (European / lower-division opponents met this season) when the pool can't help
  if (!out || out.players.length < 11) {
    const g = (state.euroTeams || []).find((t) => str(t.id) === id) || (state.teams || []).find((t) => t.guest && str(t.id) === id);
    if (g?.players?.length >= 11) out = { players: g.players.map((p) => ({ id: str(p.id), name: p.name, position: p.position || "MID", overall: p.overall || 60 })), real: false };
  }
  if (out && out.players.length < 11) out = null;
  memo.set(k, out);
  return out;
}

/** Goal / assist / rating events and starters for one side of a tie. */
export function playSide(squad, side, gf, ga, seed, fixed) {
  const avg = squad.players.reduce((s, p) => s + p.overall, 0) / squad.players.length;
  const entries = playMatch(squad.players, { gf, ga }, seed, avg, fixed);
  const events = [];
  const starters = [];
  const scorers = [];
  const assisters = [];
  for (const e of entries.values()) {
    if (e.on === 0) starters.push(e.p.id);
    for (let i = 0; i < e.g; i++) scorers.push(e);
    for (let i = 0; i < e.a; i++) assisters.push(e);
    events.push({ type: "match_rating", playerId: e.p.id, player: e.p.name, team: side, rating: e.r, mins: Math.max(1, (e.off ?? 90) - (e.on || 0)), ...(e.motm ? { motm: 1 } : {}), sim: true });
    if (e.yc) events.push({ type: "yellow_card", playerId: e.p.id, player: e.p.name, team: side, minute: Math.max(e.on + 1, 30), sim: true });
    if (e.rc) events.push({ type: "red_card", playerId: e.p.id, player: e.p.name, team: side, minute: Math.max(e.on + 1, 60), sim: true });
  }
  if (!fixed) {
    // Each assist sits on a goal (there are never more assists than goals)
    scorers.forEach((sc, i) => {
      const as = assisters[i];
      events.push({ type: "goal", playerId: sc.p.id, player: sc.p.name, team: side, ...(as ? { assistId: as.p.id, assist: as.p.name } : {}), sim: true });
    });
  }
  return { events, starters };
}

/** A tie played out: a match object competitionPlayerStats reads. */
function virtualMatch(state, memo, { id, home, away, hg, ag, season, week, seed, base = null, round = null }) {
  const sl = memo.get("sl");
  const events = [...(base?.events || [])];
  const lineups = { ...(base?.lineups || {}) };
  let any = !!base && events.some((e) => e.type === "match_rating");
  for (const [side, gf, ga] of [
    [home, hg, ag],
    [away, ag, hg],
  ]) {
    const sid = str(side);
    const mine = (e) => str(e.team ?? e.teamId) === sid;
    // Already rated (a match played in full): nothing to add
    if (events.some((e) => e.type === "match_rating" && mine(e))) continue;
    const squad = sideSquad(state, side, season, week, sl, memo);
    if (!squad) continue;
    const known = events.filter((e) => e.type === "goal" && !e.ownGoal && mine(e) && e.playerId != null);
    const fixed = known.length ? { scorers: known.map((e) => e.playerId), assists: known.filter((e) => e.assistId != null).map((e) => e.assistId) } : null;
    const out = playSide(squad, side, gf, ga, `${seed}|${sid}`, fixed);
    events.push(...out.events);
    lineups[sid] = { starters: out.starters };
    memo.set(`team|${sid}`, squad.players);
    any = true;
  }
  if (!any) return null;
  return { id, homeTeam: home, awayTeam: away, homeScore: hg, awayScore: ag, played: true, season, week, events, lineups, simulated: !base, round: round || base?.round || "" };
}

const weekAt = (frac, sl) => clamp(Math.round(frac * sl), 1, sl);

// ── The sources ─────────────────────────────────────────────────────────────

/** One of the manager's own domestic cups: every played tie, sides without players filled in. */
function domesticCup(state, memo, club = null, slot = "cup") {
  const season = state[slot]?.season ?? state.currentSeason;
  const out = [];
  for (const m of state.matches || []) {
    if (!m.played || m.season !== season || !isDomesticCupMatch(m, slot)) continue;
    if (club && str(m.homeTeam) !== club && str(m.awayTeam) !== club) continue;
    const v = virtualMatch(state, memo, { id: m.id, home: m.homeTeam, away: m.awayTeam, hg: m.homeScore, ag: m.awayScore, season, week: m.week || 1, seed: `dc|${m.id}`, base: m });
    out.push(v || m);
  }
  return out;
}

/** Another nation's cup (world.cups): every tie decided so far. */
function nationsCup(state, country, memo, club = null) {
  const cup = state.world?.cups?.list?.[country];
  if (!cup) return [];
  const sl = memo.get("sl");
  const R = cup.rounds.length;
  const out = [];
  cup.rounds.forEach((round, ri) => {
    const week = weekAt(cupAt(ri, R), sl);
    round.ties.forEach((t, k) => {
      if (!t.w || t.hg == null) return;
      if (club && str(t.h) !== club && str(t.a) !== club) return;
      if (t.g) {
        // Two legs: h at home in the first
        t.g.forEach(([hg, ag], li) => {
          const [home, away, x, y] = li ? [t.a, t.h, ag, hg] : [t.h, t.a, hg, ag];
          const v = virtualMatch(state, memo, { id: `nc${cup.season}|${country}|${ri}|${k}|${li}`, home, away, hg: x, ag: y, season: cup.season, week: Math.min(sl, week + li), seed: `${cup.season}|${country}|r${ri}|${k}|${li}`, round: `${round.name} · ${li ? "2nd" : "1st"} leg` });
          if (v) out.push(v);
        });
        return;
      }
      const v = virtualMatch(state, memo, { id: `nc${cup.season}|${country}|${ri}|${k}`, home: t.h, away: t.a, hg: t.hg, ag: t.ag, season: cup.season, week, seed: `${cup.season}|${country}|r${ri}|${k}`, round: round.name });
      if (v) out.push(v);
    });
  });
  return out;
}

/** A European competition: league-phase matchdays and knockout legs played so far. */
function europeComp(state, key, memo, club = null) {
  const comp = state.world?.europe?.comps?.[key];
  if (!comp) return [];
  const sl = memo.get("sl");
  const teams = state.world.teams || {};
  const me = str(state.playerTeam);
  // The manager's own ties are real matches (with every player in them)
  const real = (state.matches || []).filter((m) => m.played && m.isEuro && m.euroKey === key && m.season === comp.season);
  const realMd = new Set(real.filter((m) => m.euroStage === "md").map((m) => m.euroLeg));
  const realKo = new Set(real.filter((m) => m.euroStage !== "md").map((m) => `${m.euroStage}|${m.euroLeg}`));
  const out = club ? real.filter((m) => str(m.homeTeam) === club || str(m.awayTeam) === club) : [...real];
  const rounds = leaguePhaseRounds(comp.order.length, comp.md);
  for (let i = 0; i < comp.played; i++) {
    const week = weekAt(leagueAt(comp, i), sl);
    // Stored results; saves from before they were kept replay the seed
    const results =
      comp.results?.[i] ||
      (rounds[i] || []).map(([hi, ai], j) => {
        const h = comp.order[hi];
        const a = comp.order[ai];
        const r = seeded(hashStr(`${comp.season}|${comp.key}|md${i}|${j}`));
        return [h, a, ...simulateScore(teams[h]?.rating, teams[a]?.rating, r)];
      });
    results.forEach(([h, a, hg, ag], j) => {
      if (club && str(h) !== club && str(a) !== club) return;
      if ((str(h) === me || str(a) === me) && realMd.has(i)) return;
      const v = virtualMatch(state, memo, { id: `eu${comp.season}|${key}|md${i}|${j}`, home: h, away: a, hg, ag, season: comp.season, week, seed: `${comp.season}|${key}|md${i}|${j}`, round: `Matchday ${i + 1}` });
      if (v) out.push(v);
    });
  }
  (comp.ko || []).forEach((stage, si) => {
    stage.ties.forEach((t, ti) => {
      (t.g || []).forEach(([ga, gb], li) => {
        if (club && str(t.a) !== club && str(t.b) !== club) return;
        if ((str(t.a) === me || str(t.b) === me) && realKo.has(`${si}|${li}`)) return;
        const legs = stage.legs?.length || EURO_KO[si]?.legs.length || 2;
        // Leg one at the lower-placed club; a one-off final is "hosted" by a
        const [home, away, hg, ag] = legs === 1 || li === 1 ? [t.a, t.b, ga, gb] : [t.b, t.a, gb, ga];
        const week = weekAt((stage.legs || EURO_KO[si]?.legs || [0.6])[li] ?? 0.6, sl);
        const v = virtualMatch(state, memo, { id: `eu${comp.season}|${key}|ko${si}|${li}|${ti}`, home, away, hg, ag, season: comp.season, week, seed: `${comp.season}|${key}|ko${si}|${li}|${ti}`, round: `${stage.name || EURO_KO[si]?.name || "Knockout"}${legs > 1 ? ` · leg ${li + 1}` : ""}` });
        if (v) out.push(v);
      });
    });
  });
  return out;
}

const CACHE = new Map();
onCareerSwitch(() => CACHE.clear());

/** What a source's played ties depend on (so the same board isn't rebuilt). */
function sourceSig(state, source) {
  const w = state.world || {};
  // (the league squads change with a transfer, a loan or a new week; nothing else here)
  const base = `${state.currentSeason}|${state.currentWeek}|${worldPoolVersion()}|${(w.moves || []).length}|${(state.transferHistory || []).length}|${state.realNames !== false}`;
  if (source.kind === "domestic") return `${base}|${(state.matches || []).filter((m) => m.played && m.isCup && !m.isEuro).length}`;
  if (source.kind === "nations") {
    const cup = w.cups?.list?.[source.country];
    return `${base}|${cup?.season}|${(cup?.rounds || []).map((r) => r.ties.filter((t) => t.w).length).join(",")}`;
  }
  const comp = w.europe?.comps?.[source.key];
  return `${base}|${comp?.season}|${comp?.played}|${(comp?.ko || []).map((s) => s.ties.reduce((n, t) => n + (t.g?.length || 0), 0)).join(",")}`;
}

/**
 * Every played tie of a competition with player data:
 * { matches, squads: Map(clubId → players) }.
 * @param source  { kind: "domestic", slot? ("leagueCup": the second cup) } | { kind: "nations", country } | { kind: "euro", key }
 */
export function competitionMatches(state, source) {
  if (!state || !source) return { matches: [], squads: new Map() };
  const club = source.club != null ? str(source.club) : null;
  const ck = `${source.kind}|${source.country || source.key || source.slot || ""}|${club || ""}|${sourceSig(state, source)}`;
  const hit = CACHE.get(ck);
  if (hit) return hit.out;
  const memo = new Map([["sl", seasonLengthOf(state)]]);
  const matches = source.kind === "domestic" ? domesticCup(state, memo, club, source.slot || "cup") : source.kind === "nations" ? nationsCup(state, source.country, memo, club) : europeComp(state, source.key, memo, club);
  const squads = new Map();
  for (const [k, v] of memo) if (typeof k === "string" && k.startsWith("team|")) squads.set(k.slice(5), v);
  const out = { matches, squads };
  if (CACHE.size >= 80) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(ck, { out });
  return out;
}

/**
 * teamOf for competitionPlayerStats over competitionMatches: the club as the
 * state knows it, with the simulated squad's players added (names, positions).
 */
export function simTeamOf(state, squads, lookup) {
  return (id) => {
    const t = lookup(id);
    const v = squads.get(str(id));
    if (!v) return t;
    if (!t) return { id, players: v };
    const have = new Set((t.players || []).map((p) => str(p.id)));
    return { ...t, players: [...(t.players || []), ...v.filter((p) => !have.has(str(p.id)))] };
  };
}

/**
 * The competitions a club plays this season besides its league: its nation's
 * cup (the manager's own when it is his country) and every European
 * competition it entered. [{ kind: "domestic" } | { kind: "nations", country } | { kind: "euro", key }]
 */
export function clubCompSources(state, clubId) {
  const w = state?.world;
  if (!w) return [];
  const c = str(clubId);
  const season = state.currentSeason;
  const out = [];
  const career = (state.teams || []).some((t) => !t.guest && str(t.id) === c);
  const key = career ? w.userLeague : worldLeagueAt(state, c, season)?.key;
  const country = w.meta?.[key]?.country;
  const myCountry = w.meta?.[w.userLeague]?.country;
  if (country && country === myCountry) {
    out.push({ kind: "domestic" });
    if (state.leagueCup?.season === season) out.push({ kind: "domestic", slot: "leagueCup" });
  }
  else if (country && w.cups?.list?.[country]) out.push({ kind: "nations", country });
  if (w.europe?.season === season) {
    for (const [k, comp] of Object.entries(w.europe.comps || {})) {
      const inIt = (comp.order || []).some((x) => str(x) === c) || (comp.ko || []).some((st) => (st.ties || []).some((t) => str(t.a) === c || str(t.b) === c));
      if (inIt) out.push({ kind: "euro", key: k });
    }
  }
  return out;
}

/**
 * A player's cup and European games this season that only the simulation
 * played (nobody's season statistics count them): the ties of his clubs in
 * the competitions above, with his own rating, goals, assists and cards.
 *   [{ k: "C"|"E", comp, src, m, club, h, opp, gf, ga, r, g, a, yc, rc, motm, mins, cs, gc, wk, rd }] (oldest first)
 */
export function playerCompGames(state, player, clubIds) {
  const pid = str(player?.id);
  const out = [];
  if (!pid || !state?.world || !worldPoolReady()) return out;
  const w = state.world;
  const keeper = player.position === "GK";
  for (const c of new Set((clubIds || []).map(str).filter(Boolean))) {
    for (const src of clubCompSources(state, c)) {
      let res;
      try {
        // (only this club's ties are played out: a few matches, not the whole competition)
        res = competitionMatches(state, { ...src, club: c });
      } catch (e) {
        continue;
      }
      const comp = src.kind === "euro" ? w.europe.comps[src.key] : src.kind === "nations" ? w.cups.list[src.country] : state[src.slot || "cup"];
      const name = comp?.name || (src.kind === "euro" ? src.key : "Cup");
      for (const m of res.matches) {
        if (str(m.homeTeam) !== c && str(m.awayTeam) !== c) continue;
        let r = null;
        let mins = 0;
        let motm = 0;
        let g = 0;
        let a = 0;
        let yc = 0;
        let rc = 0;
        for (const e of m.events || []) {
          if (!e.sim || str(e.team ?? e.teamId) !== c) continue;
          if (e.type === "goal" && e.assistId != null && str(e.assistId) === pid) a++;
          if (str(e.playerId) !== pid) continue;
          if (e.type === "match_rating") {
            r = e.rating;
            mins = e.mins || 90;
            motm = e.motm ? 1 : 0;
          } else if (e.type === "goal" && !e.ownGoal) g++;
          else if (e.type === "yellow_card") yc++;
          else if (e.type === "red_card") rc++;
        }
        if (r == null) continue;
        const h = str(m.homeTeam) === c;
        const gf = h ? m.homeScore : m.awayScore;
        const ga = h ? m.awayScore : m.homeScore;
        out.push({
          k: src.kind === "euro" ? "E" : "C",
          comp: name,
          src: src.key || src.country || "cup",
          m,
          club: c,
          h,
          opp: h ? m.awayTeam : m.homeTeam,
          gf,
          ga,
          r,
          g,
          a,
          yc,
          rc,
          motm,
          mins,
          cs: keeper && ga === 0 && mins >= 60 ? 1 : 0,
          gc: keeper ? ga : 0,
          wk: m.week || 1,
          rd: m.round || "",
        });
      }
    }
  }
  return out.sort((x, y) => x.wk - y.wk);
}

/** Those games as Season Stats lines (one per competition and club): compStats shape, flagged sim. */
export function playerCompLines(games) {
  const by = new Map();
  for (const x of games || []) {
    const key = `${x.club}|${x.k}|${x.comp}`;
    if (!by.has(key)) by.set(key, { t: x.club, k: x.k, n: x.comp, sim: 1, cup: 1, ap: 0, g: 0, a: 0, rs: 0, rc: 0, cs: 0, gc: 0, mp: 0, motm: 0 });
    const l = by.get(key);
    l.ap++;
    l.g += x.g;
    l.a += x.a;
    l.rs += Math.round((x.r || 6) * 10);
    l.rc++;
    l.cs += x.cs;
    l.gc += x.gc;
    l.mp += x.mins;
    l.motm += x.motm;
  }
  return [...by.values()];
}

/**
 * A player with his simulated cup and European games laid in: a Season Stats
 * line per competition and the season card's totals (once; a career player's
 * own matches stay as they are).
 *   { player, games }
 */
export function withCompGames(state, player, clubIds) {
  const games = playerCompGames(state, player, clubIds);
  if (!games.length || !player) return { player, games };
  const s = state.currentSeason;
  const have = player.compStats?.[s] || [];
  const keyOf = (l) => `${l.t}|${l.k}|${l.n}`;
  const exist = new Set(have.filter((l) => l.cup && l.sim).map(keyOf));
  const fresh = playerCompLines(games).filter((l) => !exist.has(keyOf(l)));
  if (!fresh.length) return { player, games };
  const tot = { ap: 0, g: 0, a: 0, rs: 0, rc: 0, cs: 0, gc: 0, mp: 0, motm: 0 };
  for (const l of fresh) for (const k of Object.keys(tot)) tot[k] += l[k] || 0;
  const counted = new Set(fresh.map((l) => `${l.t}|${l.k}|${l.n}`));
  const cards = games.filter((x) => counted.has(`${x.club}|${x.k}|${x.comp}`));
  const agg = player.statistics?.[s];
  const base = agg || { worldSim: true, appearances: 0, goals: 0, assists: 0, matchRating: 0, matchRatingCount: 0, cleanSheets: 0, goalsAgainst: 0, minutesPlayed: 0, motm: 0, yellowCards: 0, redCards: 0, matches: [] };
  const next = {
    ...base,
    appearances: (base.appearances || 0) + tot.ap,
    goals: (base.goals || 0) + tot.g,
    assists: (base.assists || 0) + tot.a,
    matchRating: (base.matchRating || 0) + tot.rs / 10,
    matchRatingCount: (base.matchRatingCount || 0) + tot.rc,
    cleanSheets: (base.cleanSheets || 0) + tot.cs,
    goalsAgainst: (base.goalsAgainst || 0) + tot.gc,
    minutesPlayed: (base.minutesPlayed || 0) + tot.mp,
    motm: (base.motm || 0) + tot.motm,
    yellowCards: (base.yellowCards || 0) + cards.reduce((n, x) => n + x.yc, 0),
    redCards: (base.redCards || 0) + cards.reduce((n, x) => n + x.rc, 0),
  };
  return {
    player: { ...player, compStats: { ...(player.compStats || {}), [s]: [...have, ...fresh] }, statistics: { ...(player.statistics || {}), [s]: next } },
    games,
  };
}

/** Those games as game-log entries (the player screen's country / world card), newest last. */
export function compGameLog(state, games) {
  const w = state?.world || {};
  const teamOf = (id) => {
    const t = (state.teams || []).find((x) => str(x.id) === str(id));
    if (t) return { name: t.displayName || t.name, color: t.teamColor || t.color || "", logo: t.teamLogoUrl || t.logo || "" };
    const c = w.teams?.[str(id)] || {};
    return { name: c.name || "", color: c.color || "", logo: c.logo || "" };
  };
  return (games || []).map((x) => {
    const own = teamOf(x.club);
    const opp = teamOf(x.opp);
    return {
      m: `c_${x.m.id}`,
      rd: x.rd || (x.k === "E" ? "Europe" : "Cup"),
      st: "ko",
      t: x.club,
      opp: x.opp,
      h: x.h ? 1 : 0,
      hs: x.m.homeScore,
      as: x.m.awayScore,
      r: x.r,
      g: x.g,
      a: x.a,
      yc: x.yc,
      rc: x.rc,
      motm: x.motm,
      mins: x.mins,
      comp: x.comp,
      season: state.currentSeason,
      wk: x.wk,
      tn: own.name,
      tc: own.color,
      tl: own.logo,
      on: opp.name,
      oc: opp.color,
      ol: opp.logo,
    };
  });
}

// ── Past seasons ────────────────────────────────────────────────────────────

/**
 * What a season's European competitions and nations' cups need to be played
 * out again (kept with the world tables, seasonClose.js): the draws and the
 * results, not the tables.
 */
export function compArchive(world) {
  if (!world) return null;
  const eu = world.europe;
  const cups = world.cups;
  const out = {};
  if (eu?.comps) {
    out.europe = { season: eu.season, comps: {} };
    for (const [k, c] of Object.entries(eu.comps)) {
      out.europe.comps[k] = { key: c.key, name: c.name, season: c.season, md: c.md, order: c.order, played: c.played, results: c.results, ko: (c.ko || []).map((st) => ({ name: st.name, legs: st.legs, ties: (st.ties || []).map((t) => ({ a: t.a, b: t.b, g: t.g })) })) };
    }
  }
  if (cups?.list) {
    out.cups = { season: cups.season, list: {} };
    for (const [country, c] of Object.entries(cups.list)) {
      out.cups.list[country] = { country, name: c.name, season: c.season, rounds: (c.rounds || []).map((r) => ({ name: r.name, ties: (r.ties || []).map((t) => ({ h: t.h, a: t.a, hg: t.hg, ag: t.ag, w: t.w })) })) };
    }
  }
  return out;
}

/** The career as it stood in a past season, for its competitions (null when it wasn't kept). */
function pastView(state, season) {
  const arch = state?.worldTables?.[season]?._comps;
  if (!arch || !state.world) return null;
  return { ...state, currentSeason: Number(season), currentWeek: seasonLengthOf(state), matches: [], cup: null, world: { ...state.world, europe: arch.europe || null, cups: arch.cups || null } };
}

/**
 * A player of another league with his cup and European games of the kept
 * past seasons laid into compStats (seasons that have such lines already are
 * left alone). The manager's own country cup isn't kept (its ties were
 * matches of the career's, long gone).
 */
export function withPastCompGames(state, player) {
  if (!player || !state?.worldTables || !worldPoolReady()) return player;
  let compStats = player.compStats || {};
  let changed = false;
  for (const season of Object.keys(state.worldTables).map(Number)) {
    if (season >= state.currentSeason) continue;
    const have = compStats[season] || [];
    if (have.some((l) => l.cup && l.sim)) continue;
    const view = pastView(state, season);
    if (!view) continue;
    const clubs = worldClubsThisSeason(state, player, season);
    if (!clubs.length) continue;
    let games = [];
    try {
      games = playerCompGames(view, player, clubs).filter((g) => g.k === "E" || g.src !== "cup");
    } catch (e) {
      games = [];
    }
    if (!games.length) continue;
    compStats = { ...compStats, [season]: [...have, ...playerCompLines(games)] };
    changed = true;
  }
  return changed ? { ...player, compStats } : player;
}

/**
 * A player signed from a club of another league (or from a European / cup
 * guest squad standing in for one) keeps what the player screen showed of him
 * there: his cup and European games of the kept past seasons and of this one
 * as estimated Season Stats lines (est: never part of his own aggregate; yc /
 * red carry the cards for the season card), and this season's games at his
 * old club (league and ties) as formerLog for the game log.
 */
export function withFormerClubGames(state, player) {
  if (!player || !state?.world || !worldPoolReady()) return player;
  const s = state.currentSeason || 1;
  const keyOf = (l) => `${l.t}|${l.k}|${l.n}`;
  let compStats = { ...(player.compStats || {}) };
  let changed = false;
  // Past seasons (the lines withPastCompGames lays in, estimated)
  const past = withPastCompGames(state, player);
  if (past !== player) {
    for (const [season, lines] of Object.entries(past.compStats || {})) {
      const had = new Set(player.compStats?.[season] || []);
      if (lines.every((l) => had.has(l))) continue;
      compStats[season] = lines.map((l) => (had.has(l) ? l : { ...l, est: 1 }));
      changed = true;
    }
  }
  // This season at his old club(s)
  const clubs = worldClubsThisSeason(state, player);
  let games = [];
  try {
    games = clubs.length ? playerCompGames(state, player, clubs) : [];
  } catch (e) {
    games = [];
  }
  if (games.length) {
    const have = compStats[s] || [];
    const exist = new Set(have.filter((l) => l.cup).map(keyOf));
    const fresh = playerCompLines(games)
      .filter((l) => !exist.has(keyOf(l)))
      .map((l) => {
        const mine = games.filter((x) => keyOf({ t: x.club, k: x.k, n: x.comp }) === keyOf(l));
        return { ...l, est: 1, yc: mine.reduce((n, x) => n + (x.yc || 0), 0), red: mine.reduce((n, x) => n + (x.rc || 0), 0) };
      });
    if (fresh.length) {
      compStats[s] = [...have, ...fresh];
      changed = true;
    }
  }
  // Cards of his league games this season (the league line has none)
  const league = worldGameLog(state, player);
  if (league.length) {
    const lines = compStats[s] || [];
    compStats[s] = lines.map((l) => {
      if (!(l.est && l.k === "L" && l.yc == null)) return l;
      const mine = league.filter((e) => str(e.t) === str(l.t));
      changed = true;
      return { ...l, yc: mine.reduce((n, e) => n + (e.yc || 0), 0), red: mine.reduce((n, e) => n + (e.rc || 0), 0) };
    });
  }
  const log = [...league, ...compGameLog(state, games)];
  if (!changed && !log.length) return player;
  const kept = player.formerLog?.season === s ? player.formerLog.games || [] : [];
  const seen = new Set(kept.map((e) => e.m));
  return {
    ...player,
    compStats,
    ...(log.length || kept.length ? { formerLog: { season: s, games: [...kept, ...log.filter((e) => !seen.has(e.m))] } } : {}),
  };
}

/**
 * At the season's end: the career's league players (not the manager's own,
 * whose matches are all real) keep the cup and European games only the
 * simulation played, so their past seasons stay as they were shown.
 */
export function foldCompGames(state) {
  if (!state?.world || !worldPoolReady()) return state;
  const me = str(state.playerTeam);
  let touched = false;
  const teams = (state.teams || []).map((t) => {
    if (t.guest || str(t.id) === me || !(t.players || []).length) return t;
    if (!clubCompSources(state, t.id).length) return t;
    let any = false;
    const players = t.players.map((p) => {
      const out = withCompGames(state, p, [t.id]);
      if (out.player !== p) any = true;
      return out.player;
    });
    if (!any) return t;
    touched = true;
    return { ...t, players };
  });
  return touched ? { ...state, teams } : state;
}
