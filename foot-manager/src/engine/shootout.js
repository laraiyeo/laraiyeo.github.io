/**
 * shootout.js — a penalty shootout, kick by kick.
 *
 * playShootout() decides one from real takers and keepers: the order (the
 * designated penalty taker first, then by overall, the keeper last), five each with the early finish when one side can no longer catch
 * up, then sudden death a round at a time. Each kick's chance comes from the
 * taker against the keeper (matchEvents.penaltyConversion), a little lower in
 * sudden death. The live engine (liveMatchEngine) stores the result on the
 * match as `shootout = { home, away, first, kicks }`, the live view
 * (choreographer shootout_* moments) plays those very kicks, and the
 * finalizers keep it (cup.resolveShootout never rolls a second one).
 */
import { byOverall, penaltyConversion } from "./matchEvents";

export const SHOOTOUT_ROUNDS = 5;
const MAX_ROUNDS = 40;

const otherSide = (s) => (s === "home" ? "away" : "home");

/**
 * The order a side's players step up: the designated taker, then by overall
 * (as everywhere set pieces are handed out); the keeper last. Injured men go to the back (they still take one if
 * it comes round to them).
 */
export function shootoutOrder(players, { designatedId = null, gkId = null, injured = [] } = {}) {
  const hurt = new Set((injured || []).map(String));
  const list = (players || []).filter(Boolean);
  const gk = list.find((p) => String(p.id) === String(gkId)) || list.find((p) => p.position === "GK") || null;
  const outfield = list.filter((p) => p !== gk);
  const want = designatedId && typeof designatedId === "object" ? designatedId.id : designatedId;
  outfield.sort((a, b) => {
    const ha = hurt.has(String(a.id)) ? 1 : 0;
    const hb = hurt.has(String(b.id)) ? 1 : 0;
    if (ha !== hb) return ha - hb;
    if (want != null) {
      if (String(a.id) === String(want)) return -1;
      if (String(b.id) === String(want)) return 1;
    }
    return byOverall(a, b);
  });
  return gk ? [...outfield, gk] : outfield;
}

/** Is the shootout over after these kicks? (Five each with the early finish, then whole rounds.) */
export function shootoutDecided(h, a, takenH, takenA) {
  if (takenH <= SHOOTOUT_ROUNDS && takenA <= SHOOTOUT_ROUNDS) {
    const leftH = SHOOTOUT_ROUNDS - takenH;
    const leftA = SHOOTOUT_ROUNDS - takenA;
    if (h > a + leftA || a > h + leftH) return true;
    if (takenH === SHOOTOUT_ROUNDS && takenA === SHOOTOUT_ROUNDS) return h !== a;
    return false;
  }
  // Sudden death: only after both have kicked in the round
  return takenH === takenA && h !== a;
}

/**
 * @param sides { home: { teamId, name, order: [player], gk: player }, away: {...} }
 * @param rng   () => [0,1)
 * @param first "home" | "away" (else a coin toss)
 * @param given what the first kicks came to, when they have been taken already: [{ scored, saved, dive }]
 * @returns { home, away, first, winner: "home"|"away", kicks: [...] }
 *   kick = { side, teamId, playerId, name, gkId, gkName, scored, saved, dive, round, sd, score: {home, away} }
 */
export function playShootout(sides, rng = Math.random, first = null, given = []) {
  const start = first === "home" || first === "away" ? first : rng() < 0.5 ? "home" : "away";
  const sec = otherSide(start);
  const score = { home: 0, away: 0 };
  const taken = { home: 0, away: 0 };
  const kicks = [];
  const kick = (side, round) => {
    const s = sides[side] || {};
    const opp = sides[otherSide(side)] || {};
    const order = s.order && s.order.length ? s.order : [{ id: `${side}_taker`, name: "Taker", shooting: 65 }];
    const taker = order[taken[side] % order.length];
    const gk = opp.gk || null;
    const sd = round > SHOOTOUT_ROUNDS;
    const p = Math.max(0.5, penaltyConversion(taker, gk) - (sd ? 0.03 : 0) - (taker?.position === "GK" ? 0.12 : 0));
    const was = given[kicks.length];
    const scored = was ? !!was.scored : rng() < p;
    const saved = was ? !!was.saved : !scored && rng() < 0.62;
    const dive = was ? was.dive || 1 : rng() < 0.5 ? -1 : 1;
    taken[side]++;
    if (scored) score[side]++;
    kicks.push({
      side,
      teamId: s.teamId ?? null,
      playerId: taker?.id ?? null,
      name: taker?.name || "Taker",
      gkId: gk?.id ?? null,
      gkName: gk?.name || "",
      scored,
      saved,
      dive,
      round,
      sd,
      score: { ...score },
    });
  };
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    kick(start, round);
    if (shootoutDecided(score.home, score.away, taken.home, taken.away)) break;
    kick(sec, round);
    if (shootoutDecided(score.home, score.away, taken.home, taken.away)) break;
  }
  // Never a draw (still level after MAX_ROUNDS is all but impossible): one more
  // round, the first side scoring and the second missing
  if (score.home === score.away) {
    const forced = (r) => () => r;
    const keep = rng;
    rng = forced(0); // eslint-disable-line no-param-reassign
    kick(start, MAX_ROUNDS + 1);
    rng = forced(0.999); // eslint-disable-line no-param-reassign
    kick(sec, MAX_ROUNDS + 1);
    rng = keep; // eslint-disable-line no-param-reassign
  }
  return { home: score.home, away: score.away, first: start, winner: score.home > score.away ? "home" : "away", kicks };
}

/** "Pulisic scores" / "saved by Pickford" lines for commentary and reports. */
export function kickLine(k) {
  if (k.scored) return `${k.name} scores! ${k.score.home}-${k.score.away}`;
  if (k.saved) return `SAVED! ${k.gkName || "The keeper"} keeps out ${k.name}'s penalty. ${k.score.home}-${k.score.away}`;
  return `MISSED! ${k.name} puts it wide. ${k.score.home}-${k.score.away}`;
}
