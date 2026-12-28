/**
 * seasonClose.js — everything that happens on the final whistle of a season,
 * before players age and fixtures regenerate: objective bonuses and the
 * awards gala. Runs inside ADVANCE_SEASON.
 */
import { evaluateAllObjectives, leagueWealth, formatBonus, mainTrust } from "./objectives";
import { scaleTrust } from "./difficulty";
import { applySeasonAwards, AWARD_DEFS } from "./awards";
import { awardsData, objectivesData } from "./mailReport";
import { simulateLeagueTo } from "./world";
import { worldTablesSnapshot } from "./careerStats";
import { compArchive, foldCompGames } from "./cupSim";
import { newYearOf, lastAgedYear, runYearlyAging, tickContracts } from "./aging";
import { rollRetirements, retireAtSeasonEnd } from "./retirement";
import { expireContracts } from "./contracts";

/** Seasons of world tables kept for the careers of players signed from other leagues. */
const WORLD_TABLE_SEASONS = 6;

/**
 * Archive the final table of every simulated world league (by club), so a
 * player signed later from one of those clubs gets his real past seasons
 * there (careerStats.worldCareerLines). Kept for the last few seasons.
 */
export function archiveWorldTables(state) {
  const world = state?.world;
  if (!world?.leagues) return state;
  const season = state.currentSeason;
  try {
    const leagues = {};
    for (const [key, lg] of Object.entries(world.leagues)) {
      leagues[key] = key === world.userLeague ? lg : simulateLeagueTo(lg, world.teams, Infinity, world.season);
    }
    const snap = worldTablesSnapshot({ ...world, leagues });
    // Each league's fixture order and season seed, so worldSim.js can replay
    // the season's matches (players' stats at those clubs)
    snap._lg = Object.fromEntries(Object.entries(leagues).filter(([k]) => k !== world.userLeague).map(([k, lg]) => [k, { t: lg.teams, rr: lg.rr || 1, ws: world.season, ...(lg.fx ? { fx: lg.fx, res: lg.res } : {}) }]));
    // The season's European draws and nations' cups with their results, so
    // cupSim.js can play a player's ties there out again
    const comps = compArchive(world);
    if (comps) snap._comps = comps;
    const kept = Object.entries(state.worldTables || {})
      .filter(([s]) => Number(s) !== Number(season))
      .sort((a, b) => Number(b[0]) - Number(a[0]))
      .slice(0, WORLD_TABLE_SEASONS - 1);
    return { ...state, worldTables: Object.fromEntries([...kept, [String(season), snap]]) };
  } catch (e) {
    console.warn("World table archive failed:", e);
    return state;
  }
}

const ORD = ["1st", "2nd", "3rd", "4th", "5th"];

/**
 * A fair weekly wage for a generated player of this level and age, on the same
 * curve as the world's generated squads (world.js: value = 1.2^(ovr−50) × 120k,
 * wage = value / 260): ~3K at 60 OVR, ~18K at 70, ~110K at 80.
 */
export const fairWeeklyWage = (overall = 60, age = 26) =>
  Math.max(1000, Math.round((Math.pow(1.2, (overall || 60) - 50) * 120000 * (age < 24 ? 1.4 : age > 30 ? 0.6 : 1)) / 260));

/**
 * Generated AI players used to be paid 10% of their value a week (a League One
 * squad filler on a Premier League wage), which inflated every league's money.
 * Saves that still carry them are repaired at the season's end: an AI player
 * paid more than 8% of his value a week (no real deal comes close) gets the
 * fair wage for his level. The manager's own squad is left alone.
 */
export function healFillerWages(state) {
  let changed = false;
  const teams = (state.teams || []).map((t) => {
    if (t.id === state.playerTeam || !t.players?.some((p) => p.wage > Math.max(20_000, (p.value || 0) * 0.08))) return t;
    changed = true;
    return { ...t, players: t.players.map((p) => (p.wage > Math.max(20_000, (p.value || 0) * 0.08) ? { ...p, wage: Math.min(p.wage, fairWeeklyWage(p.overall, p.age)) } : p)) };
  });
  return changed ? { ...state, teams } : state;
}

export function closeSeason(state) {
  const wealth = leagueWealth(state.teams);
  const season = state.currentSeason;
  const now = Date.now();
  const mails = [];
  const finances = [];
  let budgetDelta = 0;
  let trustDelta = 0;

  // ── Objectives ──
  const evaluated = evaluateAllObjectives(state);
  if (evaluated.length) {
    let paid = 0;
    let nMain = 0;
    const lines = evaluated.map((o) => {
      const amt = o.progress.achieved ? o.progress.payout : 0;
      paid += amt;
      if (o.main) trustDelta += scaleTrust(state, mainTrust(nMain++)[o.progress.achieved ? "met" : "missed"]);
      return `${o.progress.achieved ? "✅" : "❌"} ${o.label}${o.main ? " (main)" : ""} — ${o.progress.display}${amt ? ` · +${formatBonus(amt)}` : ""}`;
    });
    budgetDelta += paid;
    if (paid > 0) {
      finances.push({
        id: `fin_obj_s${season}_${now}`,
        type: "bonus",
        description: `Season ${season} objective bonuses`,
        amount: paid,
        balance: 0,
        week: 1,
        season: season + 1,
        timestamp: now,
      });
    }
    mails.push({
      id: `mail_obj_${season}_${now}`,
      subject: `Season ${season} Objectives: ${evaluated.filter((o) => o.progress.achieved).length}/${evaluated.length} met`,
      body: `${lines.join("\n")}\n\nTotal bonus: ${formatBonus(paid)}.${trustDelta > 0 ? " The board are delighted." : trustDelta < 0 ? ` The board are disappointed you missed ${nMain > 1 ? "main objectives" : "the main objective"}.` : ""}`,
      type: "objective",
      data: objectivesData(season, evaluated, paid),
    });
  }

  // ── Awards gala ──
  const gala = applySeasonAwards(state, wealth);
  // Remember the club each award was won at, so the honours list can show it
  // after the player moves on
  let s = {
    ...gala.state,
    teams: (gala.state.teams || []).map((t) =>
      (t.players || []).some((p) => (p.awards || []).some((a) => a.season === season && a.teamId == null))
        ? {
            ...t,
            players: t.players.map((p) =>
              (p.awards || []).some((a) => a.season === season && a.teamId == null)
                ? { ...p, awards: p.awards.map((a) => (a.season === season && a.teamId == null ? { ...a, teamId: t.id } : a)) }
                : p,
            ),
          }
        : t,
    ),
  };
  budgetDelta += gala.bonus;
  if (gala.bonus > 0) {
    finances.push({
      id: `fin_awards_s${season}_${now}`,
      type: "bonus",
      description: `Season ${season} awards prize money`,
      amount: gala.bonus,
      balance: 0,
      week: 1,
      season: season + 1,
      timestamp: now + 1,
    });
  }
  const winners = Object.entries(gala.record.awards)
    .map(([k, list]) => (list[0] ? `${AWARD_DEFS[k].name}: ${list[0].name} (${list[0].teamName}) — ${list[0].display}` : null))
    .filter(Boolean);
  const mine = gala.lines.map((l) => `${AWARD_DEFS[l.key].name}: ${l.name} finished ${ORD[l.rank - 1]} (+${formatBonus(l.amount)})`);
  mails.push({
    id: `mail_awards_${season}_${now}`,
    subject: `Season ${season} Awards${gala.lines.some((l) => l.rank === 1) ? " — your players won!" : ""}`,
    body: `${winners.join("\n")}${mine.length ? `\n\nYour nominees:\n${mine.join("\n")}\nTotal: ${formatBonus(gala.bonus)}` : "\n\nNone of your players made the top three this year."}`,
    type: "award",
    data: awardsData(gala.record, gala.lines, gala.bonus, state.playerTeam),
  });

  // League rivals keep their simulated cup / European games (cupSim.js)
  try {
    s = foldCompGames(s);
  } catch (e) {
    console.warn("Folding cup games failed:", e);
  }
  s = archiveWorldTables(s);
  s = {
    ...s,
    teams: s.teams.map((t) => (t.id === state.playerTeam ? { ...t, budget: t.budget + budgetDelta } : t)),
    managerTrust: Math.max(0, Math.min(100, (state.managerTrust ?? 65) + trustDelta)),
    mailbox: [
      ...mails.map((m, i) => ({ read: false, week: 1, season: season + 1, timestamp: now + 10 + i, ...m })),
      ...(state.mailbox || []),
    ],
    finances: [...finances, ...(state.finances || [])].slice(0, 400),
    lastSeasonReview: {
      season,
      objectives: evaluated.map((o) => ({ label: o.label, main: o.main, achieved: o.progress.achieved, payout: o.progress.achieved ? o.progress.payout : 0, display: o.progress.display })),
      awardLines: gala.lines,
      bonus: budgetDelta,
    },
  };
  return s;
}

// ── Players at the rollover: birthdays that didn't happen, retirements, contracts ──
/**
 * Runs in ADVANCE_SEASON once the awards are done and the loans are back,
 * before promotion/relegation and the new fixtures:
 *   • a season that ended before January (short calendars) does the yearly
 *     aging now, so nobody misses a birthday (aging.js — once per year);
 *   • every player who announced his retirement retires (retirement.js);
 *   • expiring deals: the manager's unrenewed players leave on a free, AI
 *     clubs renew (contracts.js); then contracts run down a year.
 * @param opts.makePlayer generator for AI clubs' replacements of retirees
 */
export function seasonEndPlayers(state, { makePlayer, rng = Math.random } = {}) {
  let s = healFillerWages(state);
  const year = newYearOf(state.currentSeason);
  if (lastAgedYear(state) < year) {
    s = runYearlyAging(s, { year, at: { season: state.currentSeason + 1, week: 1 }, rng, rollRetirements });
  } else if (state.lastAgedYear == null) {
    s = { ...s, lastAgedYear: lastAgedYear(state) };
  }
  s = retireAtSeasonEnd(s, { rng, makePlayer });
  // Deals that end now: free transfers for the manager's unrenewed players,
  // automatic renewals at AI clubs (contracts.js)
  s = expireContracts(s);
  return { ...s, teams: tickContracts(s.teams) };
}
