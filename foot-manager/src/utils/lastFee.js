/**
 * lastFee.js — a player is worth what he was last sold for.
 *
 * Every paid transfer (state.transferHistory: the manager's own deals, quick
 * sales and the league's AI deals) sets his value to the fee, wherever he is
 * now: at a league club, at the manager's, or abroad (knownPlayers.js, the
 * market's figures for players who left). From there his value moves as it
 * always did: training, birthdays, awards.
 *
 *   player.lastFee = { s, w }   when that deal was (season, week)
 *
 * While the deal is fresh nobody makes money on it by itself: the club that
 * paid won't sell for less (scouting.valuationRange) and nobody bids more than
 * he cost (sales.saleWorth, makeSaleOffer). Over SETTLE_WEEKS both go back to
 * how any other player is priced.
 *
 * Not counted: loans, releases, and a free agent's signing-on fee. A club may
 * overpay another club's player only so far (AI_OVER), so values don't climb
 * for ever as the league trades with itself.
 */
import { playerValue } from "./customSquad";

export const SETTLE_WEEKS = 40;

const AI_OVER = 1.5;
const str = (v) => (v == null ? "" : String(v));
const SKIP = new Set(["INITIALIZE_GAME", "INITIALIZE_GAME_WITH_DATA", "INIT_WORLD"]);
const paid = (e) => e && e.playerId != null && Number(e.amount) > 0 && !e.loan && !e.released && !e.free && !e.loanReturn && !(e.type === "IN" && (e.fromTeamId == null || e.fromTeamId === ""));

/** 1 on the day of his last paid transfer, falling to 0 over SETTLE_WEEKS (0: never sold). */
export function feeFreshness(player, state) {
  const f = player?.lastFee;
  if (!f) return 0;
  const weeks = ((state?.currentSeason || f.s) - f.s) * SETTLE_WEEKS + ((state?.currentWeek || f.w) - f.w);
  return Math.max(0, Math.min(1, 1 - Math.max(0, weeks) / SETTLE_WEEKS));
}

/** After an action: the players who have just been sold are worth their fee. */
export function feeHooks(prev, next, action) {
  const hist = next?.transferHistory;
  if (next === prev || !next?.playerTeam || !Array.isArray(hist) || SKIP.has(action?.type)) return next;
  let fresh;
  if (!next.feesNoted) {
    // A save from before fees were kept: this season's deals, once
    fresh = hist.filter((e) => e?.season === next.currentSeason);
  } else {
    if (prev?.transferHistory === hist) return next;
    const had = new Set(prev?.transferHistory || []);
    fresh = hist.filter((e) => !had.has(e));
  }
  const s = next.feesNoted ? next : { ...next, feesNoted: true };
  const deals = new Map();
  fresh.filter(paid).forEach((e) => {
    const id = str(e.playerId), was = deals.get(id);
    if (!was || (e.season || 0) > was.s || ((e.season || 0) === was.s && (e.week || 0) >= was.w)) deals.set(id, { ai: e.type === "AI", fee: Math.round(e.amount), s: e.season || next.currentSeason || 1, w: e.week || next.currentWeek || 1 });
  });
  if (!deals.size) return s;
  const sold = (p) => {
    const d = deals.get(str(p?.id));
    if (!d || p.isLoan) return p;
    const most = d.ai ? Math.max(p.value || 0, playerValue({ overall: p.overall, age: p.age, position: p.position, potential: p.potential }) * AI_OVER) : Infinity;
    return { ...p, value: Math.round(Math.min(d.fee, most)), lastFee: { s: d.s, w: d.w } };
  };
  const teams = s.teams.map((t) => ((t.players || []).some((p) => deals.has(str(p?.id))) ? { ...t, players: t.players.map(sold) } : t));
  let known = s.knownPlayers;
  for (const [id, d] of deals) if (known?.[id]) known = { ...known, [id]: { ...known[id], value: d.fee, lastFee: { s: d.s, w: d.w } } };
  return { ...s, teams, ...(known !== s.knownPlayers ? { knownPlayers: known } : {}) };
}
