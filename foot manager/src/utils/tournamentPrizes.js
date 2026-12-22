/**
 * tournamentPrizes.js — what a summer tournament (tournaments.js) is worth to
 * the manager's club, settled at the final whistle of the final.
 *
 *  • The Club World Cup with his own club: prize money like a European
 *    campaign — a participation fee, each group win / draw, every knockout
 *    round reached and a winners' bonus.
 *  • Leading a nation (or another club) at a tournament: the association's
 *    bonus for its manager, by the furthest stage reached (and a winners'
 *    bonus), scaled by the tournament's prestige, paid into his club.
 *  • Club benefits: at a nations' tournament the club is paid for each of its
 *    players called up, more for every match his nation plays (the way UEFA
 *    and FIFA pay clubs for releasing players).
 *
 * Pure: tournamentPrizeLines(state, T, prog, rounds) → [{ amount, what }].
 */

const str = (v) => (v == null ? "" : String(v));

/** Club World Cup with the manager's own club. */
export const CLUB_TOURNAMENT_PRIZES = {
  entry: 15000000,
  win: 2000000,
  draw: 1000000,
  // Reaching a knockout round, counted back from the final: final, semi-finals, quarter-finals, last 16, last 32
  stages: [30000000, 21000000, 13000000, 7500000, 4000000],
  winner: 40000000,
};

/** The association's bonus for leading a side (× the tournament's prestige). */
export const MANAGER_TOURNAMENT_BONUS = {
  entry: 500000,
  // The furthest stage only: group stage, then counted back from the final as above
  group: 0,
  stages: [6000000, 4000000, 2500000, 1500000, 1000000],
  winner: 10000000,
};

/** Club benefits per player called up (× prestige): a base, and per match his side plays. */
export const CLUB_BENEFITS = { base: 100000, perMatch: 40000 };

const STAGE_NAMES = ["the final", "the semi-finals", "the quarter-finals", "the last 16", "the last 32"];

/**
 * The prize lines for a managed edition. `prog` = progressOf(T) (0 groups …
 * rounds = runners-up, rounds + 1 = winners), `rounds` = knockout rounds.
 */
export function tournamentPrizeLines(state, T, prog, rounds, { prestige = 1 } = {}) {
  if (!T || !state?.playerTeam) return [];
  const lines = [];
  const me = T.userId;
  const p = prog?.[me] || 0;
  const won = p === rounds + 1;
  // Knockout rounds reached: p = 1 is the first knockout round
  const reached = [];
  for (let k = 1; k <= Math.min(p, rounds); k++) reached.push(rounds - k); // index from the final
  const entrant = (T.entrants || []).find((e) => e.id === me);
  const ownClub = T.kind === "clubs" && str(entrant?.clubId) === str(state.playerTeam);
  const name = T.name || "Tournament";

  if (ownClub) {
    const P = CLUB_TOURNAMENT_PRIZES;
    lines.push({ amount: P.entry, what: `${name}: participation fee` });
    for (const m of T.matches || []) {
      if (!m.played || m.stage !== "group" || (m.homeTeam !== me && m.awayTeam !== me)) continue;
      const home = m.homeTeam === me;
      const gf = home ? m.homeScore : m.awayScore;
      const ga = home ? m.awayScore : m.homeScore;
      if (gf > ga) lines.push({ amount: P.win, what: `${name}: group win (${gf}-${ga})` });
      else if (gf === ga) lines.push({ amount: P.draw, what: `${name}: group draw (${gf}-${ga})` });
    }
    for (const i of reached) if (P.stages[i]) lines.push({ amount: P.stages[i], what: `${name}: reached ${STAGE_NAMES[i]}` });
    if (won) lines.push({ amount: P.winner, what: `${name}: winners' bonus` });
  } else {
    const B = MANAGER_TOURNAMENT_BONUS;
    const k = Math.max(0.3, prestige || 1);
    const furthest = reached.length ? reached[reached.length - 1] : null;
    const stageAmt = furthest == null ? B.group : B.stages[furthest] || 0;
    const side = entrant?.name || "our side";
    lines.push({ amount: Math.round((B.entry + stageAmt) * k), what: `${name}: the association's bonus for leading ${side} (${furthest == null ? "group stage" : `reached ${STAGE_NAMES[furthest]}`})` });
    if (won) lines.push({ amount: Math.round(B.winner * k), what: `${name}: winners' bonus for leading ${side}` });
  }

  // Club benefits: the club's own players at a nations' tournament
  if (T.kind === "nations") {
    const mine = (state.teams || []).find((t) => str(t.id) === str(state.playerTeam));
    const ids = new Set((mine?.players || []).map((x) => str(x.id)));
    if (ids.size) {
      const played = {};
      for (const m of T.matches || []) {
        if (!m.played) continue;
        played[m.homeTeam] = (played[m.homeTeam] || 0) + 1;
        played[m.awayTeam] = (played[m.awayTeam] || 0) + 1;
      }
      const k = Math.max(0.3, prestige || 1);
      let total = 0;
      let n = 0;
      for (const t of T.teams || []) {
        const count = (t.players || []).filter((x) => ids.has(str(x.id))).length;
        if (!count) continue;
        n += count;
        total += count * (CLUB_BENEFITS.base + CLUB_BENEFITS.perMatch * (played[t.id] || 0)) * k;
      }
      if (total > 0) lines.push({ amount: Math.round(total), what: `${name}: club benefits for ${n} player${n === 1 ? "" : "s"} called up` });
    }
  }
  return lines.filter((l) => l.amount > 0);
}
