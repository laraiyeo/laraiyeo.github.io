/**
 * extraTime.js — the 30 minutes after a level cup tie, for matches nobody
 * watched (the live engine plays its own, engine/liveMatchEngine.js).
 *
 * A fixture has `extraTime: true` when its competition uses it (cupRules.js
 * `extra`, European knockouts, play-offs, tournaments); `aet: true` once the
 * extra time has been played.
 */
import { selectStartingEleven, getFormationPositions } from "./matchSimulation";
import { simulateExtra } from "./sim";

const same = (a, b) => a != null && b != null && String(a) === String(b);

/** The players of `team` still on the pitch after 90 minutes. */
function onPitch(match, team) {
  if (!team?.players?.length) return [];
  const evs = (match.events || []).filter((e) => same(e.teamId ?? e.team, team.id));
  const off = new Set(evs.filter((e) => e.type === "red_card" || e.type === "substitution").map((e) => String(e.type === "red_card" ? e.playerId : e.playerOutId)));
  const on = evs.filter((e) => e.type === "substitution").map((e) => String(e.playerInId));
  const starters = match.lineups?.[team.id]?.starters || selectStartingEleven(team.players, getFormationPositions(team.formation || "4-4-2")).map((p) => p.id);
  const ids = new Set([...starters.map(String), ...on].filter((id) => !off.has(id)));
  return team.players.filter((p) => ids.has(String(p.id)) && p.position !== "GK");
}

/** The match with extra time played: score, scorers and shots. */
export function playExtraTime(match, teams, [rh, ra], random = Math.random) {
  const goals = simulateExtra(rh, ra, random, !!match.neutral);
  const events = [...(match.events || [])];
  [match.homeTeam, match.awayTeam].forEach((id, side) => {
    const team = (teams || []).find((t) => same(t.id, id));
    const pool = onPitch(match, team);
    const weight = (p) => (p.position === "FWD" ? 5 : p.position === "MID" ? 2.5 : 0.8) * Math.max(1, (p.overall || 60) - 50);
    const pick = (list) => {
      let x = random() * list.reduce((n, p) => n + weight(p), 0);
      return list.find((p) => (x -= weight(p)) <= 0) || list[0] || null;
    };
    for (let i = 0; i < goals[side]; i++) {
      const scorer = pick(pool);
      const assist = scorer && random() < 0.7 ? pick(pool.filter((p) => p !== scorer)) : null;
      events.push({
        type: "goal",
        team: id,
        teamId: id,
        minute: 91 + Math.floor(random() * 30),
        ...(scorer ? { player: scorer.name, playerId: scorer.id } : {}),
        ...(assist ? { assist: assist.name, assistId: assist.id } : {}),
      });
    }
  });
  const add = (pair) => (Array.isArray(pair) ? [pair[0] + goals[0], pair[1] + goals[1]] : pair);
  const st = match.matchStats;
  return {
    ...match,
    homeScore: match.homeScore + goals[0],
    awayScore: match.awayScore + goals[1],
    aet: true,
    events,
    ...(st ? { matchStats: { ...st, shots: add(st.shots), shotsOnTarget: add(st.shotsOnTarget) } } : {}),
  };
}

/** "4-3 pens" / "a.e.t." / "" — how a level tie was decided. */
export const decidedText = (m) => (m?.shootout ? `${m.shootout.home}-${m.shootout.away} pens` : m?.aet ? "a.e.t." : "");

/** What happens when this knock-out match is level, for the pre-match card. */
export function levelRule(match, how = "If it's level after 90 minutes") {
  if (match?.extraTime) return `${how}, 30 minutes of extra time follow${match.noShootout ? "" : ", then penalties"}.`;
  return `${how} it goes straight to penalties.`;
}
