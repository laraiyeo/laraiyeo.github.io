/**
 * loanGameLog.js — the games a player plays on loan at a club of another
 * league (state.loansAbroad, loans.abroadWeek), as entries of his game log.
 *
 * A loan to a club of the career's own league needs nothing here: he is in
 * that club's squad and its matches carry his events like anyone's. Abroad,
 * his week is simulated (loans.abroadMatchWeek); this file finds the loan
 * club's real league fixture that week in the world (same seed as the
 * world's table), keeps his line consistent with it (no more goals than his
 * side scored, a keeper concedes what the side conceded) and records the
 * game on the player (player.loanLog) in the shape of the international /
 * world game log the player screen already draws.
 */
import { leagueAt, clubMatches, roundWeek, seasonLengthOf } from "./worldSim";
import { totalRounds } from "./world";

const str = (v) => (v == null ? "" : String(v));
export const LOAN_LOG_CAP = 80;

/**
 * The loan club's league match in `week` of `season`:
 *   { opp, h, gf, ga, round, oppTeam: { name, color, logo }, comp }
 *   { none: true }  — its league is known but it has no game that week
 *   null            — not a club of the world's leagues (no fixture known)
 */
export function abroadFixture(state, club, season, week) {
  if (!club || !state?.world) return null;
  let lg = null;
  try {
    lg = leagueAt(state, club.id, season);
  } catch (e) {
    lg = null;
  }
  if (!lg?.teams?.length) return null;
  const n = lg.teams.length;
  const sl = seasonLengthOf(state);
  // Rounds land in weeks as the world plays them (world.advanceWorld)
  let round = -1;
  const total = totalRounds(n);
  for (let r = 0; r < total; r++) {
    const wk = roundWeek(r, n, sl);
    if (wk === week) {
      round = r;
      break;
    }
    if (wk > week) break;
  }
  if (round < 0) return { none: true };
  // The round replayed whether or not the world has reached it yet (same seed)
  const m = clubMatches({ ...lg, played: round + 1 }, club.id, round)[0];
  if (!m) return { none: true };
  const ot = state.world.teams?.[str(m.opp)] || {};
  const meta = state.world.meta?.[lg.key] || {};
  return {
    opp: str(m.opp),
    h: m.home ? 1 : 0,
    gf: m.gf,
    ga: m.ga,
    round: round + 1,
    oppTeam: { name: ot.name || "", color: ot.color || "", logo: ot.logo || "" },
    comp: meta.short || meta.name || club.leagueName || "League",
  };
}

/**
 * His simulated week fitted to the fixture: no game when the club has none;
 * goals and assists within what his side scored; a keeper who started
 * concedes the side's goals (clean sheet when none).
 */
export function fitLoanWeek(w, fx) {
  if (!w) return null;
  if (fx?.none) return null;
  if (!fx || fx.gf == null) return w;
  const goals = Math.min(w.goals || 0, fx.gf);
  const assists = Math.min(w.assists || 0, Math.max(0, fx.gf - goals));
  const out = { ...w, goals, assists };
  if (w.gc != null) {
    out.gc = w.start ? fx.ga : Math.min(w.gc, fx.ga);
    out.cs = !!w.start && fx.ga === 0;
  }
  return out;
}

/** One loan game as a game-log entry (the international log's shape, flagged `loan`). */
export function loanLogEntry(club, w, fx, { season, week }) {
  const hasFx = fx && !fx.none && fx.gf != null;
  return {
    m: `loan${season}_${str(club?.id)}_${week}`,
    rd: hasFx ? `Matchday ${fx.round}` : `Week ${week}`,
    st: "league",
    loan: 1,
    t: str(club?.id),
    opp: hasFx ? fx.opp : "",
    h: hasFx ? fx.h : 1,
    hs: hasFx ? (fx.h ? fx.gf : fx.ga) : null,
    as: hasFx ? (fx.h ? fx.ga : fx.gf) : null,
    r: w.rating,
    g: w.goals || 0,
    a: w.assists || 0,
    yc: 0,
    rc: 0,
    mins: w.mins,
    sub: w.start ? 0 : 1,
    comp: (hasFx && fx.comp) || club?.leagueName || "League",
    season,
    wk: week,
    tn: club?.name || "",
    tc: club?.teamColor || "",
    tl: club?.teamLogoUrl || "",
    on: hasFx ? fx.oppTeam.name : "League opponent",
    oc: hasFx ? fx.oppTeam.color : "",
    ol: hasFx ? fx.oppTeam.logo : "",
  };
}

/** Add one loan game to the player's log (once per week; this season and last kept). */
export function recordLoanGame(p, club, w, fx, { season, week }) {
  if (!p || !w) return p;
  const e = loanLogEntry(club, w, fx, { season, week });
  const kept = (p.loanLog || []).filter((x) => x.m !== e.m && (x.season || 0) >= season - 1);
  return { ...p, loanLog: [...kept, e].slice(-LOAN_LOG_CAP) };
}

/** His loan games of a season (newest last), for the game log. */
export const loanGamesIn = (player, season) => (player?.loanLog || []).filter((x) => (x.season || 0) === season);
