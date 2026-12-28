/**
 * playoffs.js — the manager's own play-offs, played through the normal match
 * flow: promotion play-offs in whatever shape the division has them
 * (data/leagueRules.js), title play-offs (MLS Cup, Liga Profesional), the
 * two-legged play-off against a club from the division above or below, and a
 * play-out against the drop.
 *
 * Once the league is over and the manager's club finished in one of those
 * places, the ties are added to `state.matches` as cup-style fixtures (`isCup`
 * so they never touch the table and level ties go to penalties; `isPlayoff`
 * to tell them apart). They sit in the current week, dated one after another
 * (Tue / Wed, Saturday, …), so the Continue button plays them before "End
 * Season" appears. The other clubs' ties of a stage are settled as soon as the
 * manager's is. Play-offs the manager isn't part of are simulated in
 * world.leaguePlayoff / planRollover.
 *
 * state.playoff = { season, league, kind: "promotion"|"title"|"challenger"|
 *   "survival"|"playout", name, week, seeds, stages: [{ name, legs, neutral,
 *   level, ties: [{ h, a, legs, ids, w }] }], relegation: tie|null (against the
 *   other division), winners, winner, done }
 *
 * Idempotent: safe to call after every hooked action.
 */
import { promotionPlaces, gradingFailedClub, barredFrom, userLeagueRows, tierDestinations, leagueRules, leaguePlayoff, finishedWorld, leagueOver, leagueTable, splitUserLeague } from "./world";
import { countryTiers, TIER_BY_KEY } from "../data/worldLeagues";
import { stagePairs, settle, stageExtra } from "./playoffTree";
import { simulateDetachedMatch, resolveShootout } from "./cup";
import { scheduleFixtures, matchWhen, KO } from "./schedule";
import { venueText } from "./venues";

const S = (v) => (v == null ? null : String(v));

/**
 * The zones stored on the career follow the division's current rules (older
 * saves stored "Promotion 1–3", and every division the same play-offs).
 */
export function migrateDestinations(state) {
  const key = state?.world?.userLeague;
  if (!key || !TIER_BY_KEY[key] || (state.world.meta?.[key]?.level || 1) < 2) return state;
  const dest = state.leagueData?.destinations || [];
  const next = tierDestinations(key, [], (state.league || []).length || 20, state.world);
  if (JSON.stringify(next) === JSON.stringify(dest)) return state;
  return { ...state, leagueData: { ...state.leagueData, destinations: next } };
}

/** The qualification sentence of the season-review mail. */
export function seasonQualificationText(state, { competition, finalPos, userMove, euro = null } = {}) {
  const key = state?.world?.userLeague;
  // Next season's European place when it isn't just the table zone: cup
  // winners (any division) and places passed down (competitions.euroEntryOf)
  const euroText = euro ? ` Qualification: ${euro.name}${euro.via !== "league" || /winners/.test(euro.note || "") ? ` (${euro.note})` : ""}.` : "";
  const po = state.playoff?.season === state.currentSeason && state.playoff.league === key ? state.playoff : null;
  if (key && (state.world.meta?.[key]?.level || 1) > 1) {
    const rules = leagueRules(state, key);
    const last = rules.po?.to || rules.challenger || 0;
    let line;
    if (userMove === "promoted") {
      const viaPlayoffs = po && (po.winners || []).map(S).includes(S(state.playerTeam));
      line = viaPlayoffs ? " Promoted through the play-offs!" : " Promoted!";
    } else if (userMove === "relegated") line = " Relegated.";
    else if (po?.kind === "survival" || po?.kind === "playout") line = " Safe — through the play-offs.";
    else if (finalPos > 0 && finalPos <= last && state.world.teams?.[S(state.playerTeam)]?.reserve && state.world.meta?.[key]?.level === 2) line = " A promotion spot, but reserve sides can't play in the top division.";
    else if (finalPos > 0 && finalPos <= (rules.auto || 0)) line = " A promotion place — but the ground failed its inspection, so the next club goes up.";
    else if (finalPos > 0 && finalPos <= last) line = " A play-off place, but no promotion this time.";
    else line = " No promotion this season.";
    return line + euroText;
  }
  const title = po?.kind === "title" && S(po.winner) === S(state.playerTeam) ? ` ${po.name} winners!` : "";
  const safe = po?.kind === "survival" && userMove !== "relegated" ? " Safe — through the relegation play-off." : "";
  if (euroText) return title + safe + euroText;
  return title + safe + (competition ? ` Qualification: ${competition.name}.` : safe || title ? "" : " No European qualification this season.");
}

const ORD = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

const mail = (state, id, subject, body) => ({
  id,
  subject,
  body,
  type: "cup",
  read: false,
  week: state.currentWeek,
  season: state.currentSeason,
  timestamp: Date.now(),
});

const nameIn = (state, id) => (state.teams || []).find((t) => S(t.id) === S(id))?.name || state.world?.teams?.[S(id)]?.name || "Unknown";
/** The id as the career's own teams spell it (numbers and strings are mixed in old saves). */
const ownId = (state, id) => (state.teams || []).find((t) => S(t.id) === S(id))?.id ?? S(id);
const ratingIn = (state, id) => state.world?.teams?.[S(id)]?.rating ?? 65;

/** Day (from the league's last Saturday) and kick-off of the n-th leg of the play-offs. */
function legDate(po, state, n, k, final) {
  // Tue / Wed, Saturday, Tue / Wed … ; a final always gets a Saturday
  const midweek = n % 2 === 0;
  const day = 7 * Math.floor(n / 2) + (midweek ? 3 + (k % 2) : 7);
  return { day: day - 7 * ((state.currentWeek || 1) - po.week), kickoff: final ? KO.PLAYOFF_FINAL : midweek ? KO.PLAYOFF : KO.SAT_LATE };
}

function addLeg(state, po, stage, tie, k, slot, { final }) {
  const leg = tie.ids.length;
  const two = stage.legs === 2;
  // Two legs: the higher seed at home in the second
  const [home, away] = two && leg === 0 ? [tie.a, tie.h] : [tie.h, tie.a];
  const id = `po${po.season}_${stage.tag}_${k}${two ? `_l${leg + 1}` : ""}`;
  const first = leg === 1 ? state.matches.find((m) => m.id === tie.ids[0]) : null;
  const match = {
    id,
    homeTeam: ownId(state, home),
    awayTeam: ownId(state, away),
    homeScore: 0,
    awayScore: 0,
    played: false,
    week: state.currentWeek,
    season: po.season,
    events: [],
    isCup: true,
    isPlayoff: true,
    competition: po.name,
    round: two ? `${stage.name} · ${leg ? "2nd" : "1st"} leg` : stage.name,
    simRatings: [ratingIn(state, home), ratingIn(state, away)],
    // A first leg is never decided on the night; nor is a tie the higher seed wins when level
    ...((two && leg === 0) || stage.level === "seed" ? { noShootout: true } : {}),
    ...(leg === stage.legs - 1 && stageExtra(stage) ? { extraTime: true } : {}),
    ...(stage.level === "seed" && leg === stage.legs - 1 ? { seedThrough: S(tie.h) } : {}),
    ...(first ? { firstLeg: { [S(first.homeTeam)]: first.homeScore, [S(first.awayTeam)]: first.awayScore } } : {}),
    ...(stage.neutral ? { neutral: true } : {}),
    ...legDate(po, state, slot, k, final),
  };
  return { match, tie: { ...tie, ids: [...tie.ids, id] } };
}

/** A tie's result once its legs are played (null before). */
function decide(state, tie, stage) {
  const ms = tie.ids.map((id) => state.matches.find((m) => m.id === id));
  if (ms.length !== stage.legs || ms.some((m) => !m?.played)) return null;
  const h = S(tie.h);
  const res = settle(h, S(tie.a), ms.map((m) => (S(m.homeTeam) === h ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore])), stage);
  if (res.w) return res.w;
  const so = ms[ms.length - 1].shootout;
  if (!so) return h;
  return S(so.home > so.away ? ms[ms.length - 1].homeTeam : ms[ms.length - 1].awayTeam);
}

/** "2-1" / "3-2 on aggregate" / "1-1 (4-3 pens)" from the winner's side. */
function tieText(state, tie) {
  const w = S(tie.w);
  const ms = tie.ids.map((id) => state.matches.find((m) => m.id === id)).filter(Boolean);
  let f = 0;
  let a = 0;
  ms.forEach((m) => {
    f += S(m.homeTeam) === w ? m.homeScore : m.awayScore;
    a += S(m.homeTeam) === w ? m.awayScore : m.homeScore;
  });
  const so = ms[ms.length - 1]?.shootout;
  const pens = so ? ` (${Math.max(so.home, so.away)}-${Math.min(so.home, so.away)} pens)` : ms[ms.length - 1]?.aet ? " a.e.t." : "";
  return `${f}-${a}${ms.length === 2 ? " on aggregate" : ""}${pens}`;
}

/** Which play-offs the manager's club goes into now that the league is over (null: none). */
function entryFor(state) {
  const world = state.world;
  const key = world.userLeague;
  const me = S(state.playerTeam);
  const rules = leagueRules(state, key);
  const rows = userLeagueRows(state);
  const pos = rows.findIndex((r) => S(r.id) === me) + 1;
  const league = state.leagueData?.leagueName || world.meta?.[key]?.name || "League";
  const base = { season: state.currentSeason, league: key, week: state.currentWeek, pos, stages: [], relegation: null, winners: [], winner: null, done: false };
  if (rules.title) {
    const { seeds } = promotionPlaces(rows, null, { po: rules.title });
    return seeds.includes(me) ? { ...base, kind: "title", name: rules.title.name, seeds } : null;
  }
  const { seeds, challenger } = promotionPlaces(rows, barredFrom(state, key), rules);
  if (seeds.includes(me)) return { ...base, kind: "promotion", name: `${league} Play-offs`, seeds };
  const below = world.meta?.[key]?.lowest === false;
  if (below && rules.playout?.includes(pos)) return { ...base, kind: "playout", name: `${league} Play-out`, seeds: rules.playout.map((p) => S(rows[p - 1].id)) };
  if (challenger === me && upperRules(state, key)?.relPo) return { ...base, kind: "challenger", name: "Promotion play-off", seeds: [me] };
  if (below && rules.relPo === pos) return { ...base, kind: "survival", name: "Relegation play-off", seeds: [me] };
  return null;
}

const neighbour = (key, d) => {
  const t = TIER_BY_KEY[key];
  return t ? countryTiers(t.country)[t.level - 1 + d]?.key || null : null;
};
function upperRules(state, key) {
  const up = neighbour(key, -1);
  return up && state.world.leagues?.[up]?.teams.length ? leagueRules(state, up) : null;
}

/** The play-off between two divisions the manager's club is in: { h: the upper club, a: the lower one } */
function relegationTie(state, po) {
  const me = S(state.playerTeam);
  const key = po.league;
  const world = finishedWorld(state);
  const fin = { ...state, world };
  if (po.kind === "survival") {
    const low = neighbour(key, 1);
    if (!low || !world.leagues[low]) return null;
    const rl = leagueRules(fin, low);
    const from = rl.po ? leaguePlayoff(fin, low)?.winner : rl.challenger ? S(leagueTable(fin, low)[rl.challenger - 1]?.id) : null;
    return from ? { h: me, a: S(from) } : null;
  }
  const up = neighbour(key, -1);
  const ru = upperRules(state, key);
  if (!up || !ru?.relPo) return null;
  const club = S(leagueTable(fin, up)[ru.relPo - 1]?.id);
  return club ? { h: club, a: po.kind === "challenger" ? me : S(po.winners[0]) } : null;
}

/**
 * The split of a league that has one (Scotland after 33 games): each half's
 * last fixtures drawn into the calendar.
 */
export function progressSplit(state) {
  const fmt = state?.leagueFormat;
  if (!fmt?.splitAt || fmt.splitDone || fmt.season !== state.currentSeason) return state;
  const league = (state.matches || []).filter((m) => !m.isCup && !m.isFriendly);
  if (!league.length || league.some((m) => !m.played)) return state;
  const { rows, rounds } = splitUserLeague(state);
  const last = league.reduce((n, m) => Math.max(n, m.week || 0), 0);
  let id = (state.matches || []).reduce((mx, m) => (typeof m.id === "number" ? Math.max(mx, m.id) : mx), 0) + 1;
  const fixtures = rounds.flatMap((round, r) =>
    round.map(([home, away]) => ({ id: id++, homeTeam: ownId(state, home), awayTeam: ownId(state, away), homeScore: 0, awayScore: 0, played: false, week: last + 1 + r, season: state.currentSeason, events: [] })),
  );
  const half = new Map(rows.map((r, i) => [S(r.id), i < rows.length / 2 ? 0 : 1]));
  const next = scheduleFixtures({
    ...state,
    matches: [...state.matches, ...fixtures],
    league: state.league.map((e) => ({ ...e, split: half.get(S(e.teamId)) ?? 1 })),
    leagueFormat: { ...fmt, splitDone: true },
  });
  const top = half.get(S(state.playerTeam)) === 0;
  const k = rows.length / 2;
  return {
    ...next,
    mailbox: [
      mail(
        state,
        `mail_split_${state.currentSeason}`,
        `The table splits: ${top ? "top" : "bottom"} ${k}`,
        `After ${fmt.splitAt} games the league splits in two. We're in the ${top ? "top" : "bottom"} half, so our last ${rounds.length} games are against the other ${k - 1} clubs there` +
          (top ? ` and ${ORD(k)} is the lowest we can finish.` : `. The best we can still finish is ${ORD(k + 1)}, and the drop is decided here.`),
      ),
      ...(next.mailbox || []),
    ],
  };
}

export function progressPlayoffs(state0) {
  let state = migrateDestinations(state0);
  const world = state?.world;
  if (!world || !state.playerTeam || !TIER_BY_KEY[world.userLeague]) return state;
  state = progressSplit(state);
  const season = state.currentSeason;
  const me = S(state.playerTeam);
  const rules = leagueRules(state, world.userLeague);
  let po = state.playoff?.season === season && state.playoff.league === world.userLeague ? state.playoff : null;
  // (a save from before the staged play-offs, part-way through its old ones: they are decided at the rollover)
  if (po && !Array.isArray(po.stages)) return state;
  if (po?.done) return state;
  const mails = [];

  if (!po) {
    if (!leagueOver(state)) return state;
    po = entryFor(state);
    if (!po) return state;
  }

  const spec = po.kind === "title" ? rules.title : po.kind === "promotion" ? rules.po : null;
  const plan = spec
    ? spec.stages.map((x, i) => ({ ...x, tag: `s${i}` }))
    : po.kind === "playout"
      ? [{ name: "Relegation play-out", legs: 2, level: "seed", tag: "s0" }]
      : [];
  const inTie = (t) => S(t.h) === me || S(t.a) === me;

  /** Play a stage as far as it goes; null while the manager still has a game in it. */
  const runStage = (stage, ties, slot, final) => {
    let list = ties;
    for (let leg = 0; leg < stage.legs; leg++) {
      // This leg's fixtures
      list = list.map((t, k) => {
        if (t.ids.length > leg) return t;
        const made = addLeg(state, po, stage, t, k, slot + leg, { final });
        state = { ...state, matches: [...state.matches, made.match] };
        return made.tie;
      });
      const mine = list.find(inTie);
      const waiting = mine && !state.matches.find((m) => m.id === mine.ids[leg])?.played;
      // The other games are settled with the manager's
      if (waiting) return { ties: list, waiting: true };
      const ids = new Set(list.map((t) => t.ids[leg]));
      if (state.matches.some((m) => ids.has(m.id) && !m.played))
        state = {
          ...state,
          matches: state.matches.map((m) => {
            if (!ids.has(m.id) || m.played) return m;
            const res = simulateDetachedMatch(m, state.teams);
            return resolveShootout({ ...m, ...res, played: true }, state.teams);
          }),
        };
    }
    return { ties: list.map((t) => ({ ...t, w: decide(state, t, stage) })), waiting: false };
  };
  // Legs played before stage n; a one-match final waits for the Saturday (odd slots)
  const slotOf = (n) => {
    const before = plan.slice(0, n).reduce((sum, x) => sum + x.legs, 0);
    return n > 0 && n === plan.length - 1 && plan[n].legs === 1 && before % 2 === 0 ? before + 1 : before;
  };
  const legsInAll = plan.reduce((sum, x) => sum + x.legs, 0);
  const whenOf = (t) => {
    const m = state.matches.find((x) => x.id === t.ids[t.ids.length - 1]);
    return m ? matchWhen(m, season) : "";
  };
  const drawText = (stage, t) => {
    const home = S(state.matches.find((m) => m.id === t.ids[0])?.homeTeam) === me;
    const opp = nameIn(state, S(t.h) === me ? t.a : t.h);
    return stage.legs === 2
      ? `${stage.name}, over two legs: ${opp}, ${home ? "at home" : "away"} first (${whenOf(t)}).`
      : `${stage.name} (${whenOf(t)}): ${stage.neutral ? `${opp}${venueText(state, state.matches.find((m) => m.id === t.ids[0])) || " on neutral ground"}` : home ? `at home to ${opp}` : `away at ${opp}`}.`;
  };
  const PRIZE = { promotion: "the last promotion place", title: "the title", challenger: "a place in the division above", survival: "our place in this division", playout: "our place in this division" }[po.kind];

  // ── The division's own stages ──
  let out = false;
  for (let si = 0; si < plan.length && !po.winners.length; si++) {
    const stage = plan[si];
    let cur = po.stages[si];
    if (cur?.ties.every((t) => t.w)) continue;
    const through = si ? po.stages[si - 1].ties.map((t) => t.w) : [];
    const fresh = !cur;
    if (fresh) {
      const pairs = spec ? stagePairs(spec, po.seeds, si, through) : [po.seeds];
      cur = { name: stage.name, legs: stage.legs, neutral: !!stage.neutral, level: stage.level || null, ties: pairs.map(([h, a]) => ({ h, a, legs: stage.legs, ids: [], w: null })) };
    }
    const res = runStage(stage, cur.ties, slotOf(si), si === plan.length - 1 && stage.legs === 1);
    cur = { ...cur, ties: res.ties };
    const stages = [...po.stages];
    stages[si] = cur;
    po = { ...po, stages };
    const mine = cur.ties.find(inTie);
    if (fresh && mine) {
      const others = cur.ties.filter((t) => t !== mine).map((t) => `${nameIn(state, t.h)} v ${nameIn(state, t.a)}`);
      mails.push(
        mail(
          state,
          `mail_playoff_${season}_${si === 0 ? "draw" : si === plan.length - 1 ? "final" : `s${si}`}`,
          si === 0 ? (po.kind === "title" ? `${po.name}: we're in!` : po.kind === "playout" ? "A play-out to stay up" : "Promotion play-offs!") : si === plan.length - 1 ? "Play-off final!" : `Through to the ${stage.name.toLowerCase()}`,
          `${si === 0 ? `We finished ${ORD(po.pos)}, so we're in the ${po.name} for ${PRIZE}. ` : `We beat ${nameIn(state, rival(po.stages[si - 1], me))} ${tieText(state, po.stages[si - 1].ties.find(inTie) || po.stages[si - 1].ties[0])}. `}` +
            drawText(stage, mine) +
            (others.length ? ` Also: ${others.slice(0, 7).join(", ")}.` : ""),
        ),
      );
    } else if (fresh && si === 0 && !mine) {
      mails.push(mail(state, `mail_playoff_${season}_draw`, `${po.name}: a bye`, `We finished ${ORD(po.pos)}, so we go straight into the ${plan.find((x, i) => i > 0)?.name.toLowerCase()} of the ${po.name}. The clubs below us play off first.`));
    }
    if (res.waiting) return commit(state, po, mails);
    const lost = cur.ties.find((t) => inTie(t) && S(t.w) !== me);
    if (lost && po.kind !== "playout") {
      out = true;
      mails.push(
        mail(
          state,
          `mail_playoff_${season}_out`,
          "Play-off heartbreak",
          `Our season is over: ${nameIn(state, lost.w)} beat us ${tieText(state, lost)} in the ${stage.name.toLowerCase()} of the ${po.name}.`,
        ),
      );
    }
    if (si === plan.length - 1) po = { ...po, winners: cur.ties.map((t) => S(t.w)) };
  }
  if (plan.length && !po.winners.length) return commit(state, po, mails);
  if (plan.length) po = { ...po, winner: po.winners.includes(me) ? me : po.winners[0] };

  // ── Against a club from the division above / below ──
  const needsTie = po.kind === "survival" || po.kind === "challenger" || (po.kind === "promotion" && upperRules(state, po.league)?.relPo && po.winners.includes(me));
  if (needsTie) {
    const stage = { name: "Relegation play-off", legs: 2, tag: "rel" };
    let tie = po.relegation;
    const fresh = !tie;
    if (fresh) {
      const pair = relegationTie(state, po);
      if (!pair) return commit(state, { ...po, done: true }, mails);
      tie = { ...pair, legs: 2, ids: [], w: null };
    }
    const res = runStage(stage, [tie], legsInAll + (legsInAll % 2), false);
    tie = res.ties[0];
    po = { ...po, relegation: tie };
    if (fresh)
      mails.push(
        mail(
          state,
          `mail_playoff_${season}_relegation`,
          po.kind === "survival" ? "One tie to stay up" : "One tie from promotion",
          `${po.kind === "promotion" ? `We won the ${po.name}! ` : `We finished ${ORD(po.pos)}. `}` +
            (po.kind === "survival" ? "To keep our place we have to beat a club from the division below. " : "The last step is a club trying to stay in the division above. ") +
            drawText(stage, tie),
        ),
      );
    if (res.waiting) return commit(state, po, mails);
    const won = S(tie.w) === me;
    const opp = nameIn(state, S(tie.h) === me ? tie.a : tie.h);
    po = { ...po, winners: po.kind === "survival" ? [] : won ? [me] : [], winner: S(tie.w), done: true };
    mails.push(
      mail(
        state,
        `mail_playoff_${season}_result`,
        won ? (po.kind === "survival" ? "We stay up!" : "Promoted!") : po.kind === "survival" ? "Relegated" : "So close",
        won
          ? `We beat ${opp} ${tieText(state, tie)}. ${po.kind === "survival" ? "We keep our place in the division." : "We go up — the promotion is confirmed when the season ends."}`
          : `${opp} beat us ${tieText(state, tie)}. ${po.kind === "survival" ? "We go down with the clubs below us." : "We stay where we are for another season."}`,
      ),
    );
    return commit(state, po, mails);
  }

  // ── All decided ──
  po = { ...po, done: true };
  const last = po.stages[po.stages.length - 1];
  if (po.kind === "playout") {
    const t = last.ties[0];
    const won = S(t.w) === me;
    mails.push(
      mail(state, `mail_playoff_${season}_result`, won ? "We stay up!" : "Relegated", won ? `We came through the play-out against ${nameIn(state, rival(last, me))} (${tieText(state, t)}) and keep our place.` : `${nameIn(state, t.w)} came through the play-out ${tieText(state, t)}. We go down.`),
    );
  } else if (po.winners.includes(me)) {
    const t = last.ties.find(inTie);
    mails.push(
      mail(
        state,
        `mail_playoff_${season}_result`,
        po.kind === "title" ? `${po.name} winners!` : "Promoted through the play-offs!",
        `We beat ${nameIn(state, rival(last, me))} ${tieText(state, t)} in the final. ${po.kind === "title" ? "We are the champions!" : "We go up — the promotion is confirmed when the season ends."}`,
      ),
    );
  } else if (!out || last.ties.length)
    mails.push(mail(state, `mail_playoff_${season}_result`, `${po.winners.map((w) => nameIn(state, w)).join(" and ")} win the ${po.name}`, `${last.ties.map((t) => `${nameIn(state, t.w)} beat ${nameIn(state, S(t.w) === S(t.h) ? t.a : t.h)} ${tieText(state, t)}`).join(". ")}.${po.kind === "title" ? " They are the champions." : ""}`));
  // A title won in the play-offs goes in the cabinet
  if (po.kind === "title" && po.winners.includes(me))
    state = { ...state, managerTrust: Math.min(100, (state.managerTrust ?? 65) + 12), teams: state.teams.map((t) => (S(t.id) === me ? { ...t, trophies: [...(t.trophies || []), { season, name: po.name }] } : t)) };
  return commit(state, po, mails);
}

/** The other club of the manager's tie in a stage. */
const rival = (stage, me) => {
  const t = (stage?.ties || []).find((x) => S(x.h) === me || S(x.a) === me) || stage?.ties?.[0];
  return t ? (S(t.h) === me ? t.a : t.h) : null;
};

const commit = (state, po, mails) => ({ ...state, playoff: po, mailbox: mails.length ? [...[...mails].reverse(), ...(state.mailbox || [])] : state.mailbox });
