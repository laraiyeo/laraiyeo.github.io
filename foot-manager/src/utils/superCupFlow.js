/**
 * superCupFlow.js — the manager's super cup (superCups.js), played through
 * the normal match flow.
 *
 * When the manager's club is one of a super cup's entrants (its country's or
 * the UEFA Super Cup) its ties go into `state.matches` as cup-style fixtures
 * (`isCup` — a draw goes to penalties — plus `isSuperCup` / `superKey`,
 * labelled with the competition and round):
 *  • one-off curtain-raisers on their pre-season date in week 1 (before the
 *    first league game), or a free midweek in mid-season (France);
 *  • four-club cups: the manager's semi-final (pre-season, or Wed/Thu of a
 *    mid-season week without a domestic cup or European game in it or the
 *    week after), the other semi simulated alongside, then the final on the
 *    Sunday (mid-season: the finalists' league games that weekend move,
 *    schedule.js) or the pre-season Sunday.
 * Prize money goes through the ledger (appearance fee, reaching the final,
 * winners' bonus), a mail for the fixture and every result, and the trophy is
 * added to the club's honours (team.trophies). A save that reaches a super
 * cup after its date leaves it simulated, and so are a new career's first
 * super cups (seeded from club strength — there are no last-season winners).
 *
 * Idempotent — runs after every hooked reducer action.
 */
import { pay } from "./clubReducer";
import { getSeasonLength } from "./weekFlow";
import { teamSnap } from "./mailReport";
import { scheduleFixtures, matchWhen } from "./schedule";
import { venueText } from "./venues";
import { attachDraw } from "./draws";
import { leagueWealth, formatBonus } from "./objectives";
import { euroWeeks } from "./europeFlow";
import { cupWeeksOf } from "./cup";
import { buildSuperCups, superCupDef, simulateTie, finalFromSemis, withResult, tieScore, PRE_SEMI_DAYS, PRE_SEMI_KICKOFF, MID_AT } from "./superCups";

const round10k = (x) => Math.round((x || 0) / 10000) * 10000;

/** Prize money for the manager's super cup: appearance fee, reaching the final (four-club cups), winners. */
export function superCupPrizes(state, cup) {
  if (cup?.key === "UEFA") return { entry: 4000000, final: 0, winner: 1000000 };
  const wealth = leagueWealth((state?.teams || []).filter((t) => !t.guest));
  if (cup?.format === "four") return { entry: round10k(wealth * 1.2), final: round10k(wealth), winner: round10k(wealth * 1.5) };
  return { entry: round10k(wealth * 0.6), final: 0, winner: round10k(wealth * 1.2) };
}

export const superCupMatchId = (season, key, tag) => `sc${season}_${String(key).replace(/[^A-Za-z]/g, "")}_${tag}`;

const nameOf = (s, id) => s.teams.find((t) => String(t.id) === String(id))?.name || (s.euroTeams || []).find((t) => String(t.id) === String(id))?.name || s.world?.teams?.[String(id)]?.name || "Opponent";
const snap = (s, id) => {
  const t = (s.teams || []).find((x) => String(x.id) === String(id)) || (s.euroTeams || []).find((x) => String(x.id) === String(id));
  if (t) return teamSnap(t);
  const w = s.world?.teams?.[String(id)];
  return { id, name: w?.name || nameOf(s, id), color: w?.color || "", logo: w?.logo || "" };
};
/** State id for a world club id (the manager's league keeps its own id type). */
const stateId = (s, id) => (String(id) === String(s.playerTeam) ? s.playerTeam : (s.teams.find((t) => !t.guest && String(t.id) === String(id))?.id ?? String(id)));
const mail = (s, id, subject, body, data) => ({ id, subject, body, type: "cup", read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now(), ...(data ? { data } : {}) });
const addMail = (s, m) => ((s.mailbox || []).some((x) => x.id === m.id) ? s : { ...s, mailbox: [m, ...(s.mailbox || [])].slice(0, 200) });
const winnerOf = (m) => {
  if (!m?.played) return null;
  if (m.homeScore !== m.awayScore) return m.homeScore > m.awayScore ? m.homeTeam : m.awayTeam;
  if (m.shootout) return m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam;
  return m.homeTeam;
};

function withCup(s, cup) {
  const sc = s.world.superCups;
  return { ...s, world: { ...s.world, superCups: { ...sc, list: { ...sc.list, [cup.key]: cup } } } };
}

function prize(s, cup, amount, what) {
  if (!amount) return s;
  return pay(s, amount, "prize", `${cup.name}: ${what}`, { superCup: cup.key });
}

function superMatch(s, cup, tag, h, a, week, round, when = {}) {
  const rating = (id) => s.world?.teams?.[String(id)]?.rating ?? 60;
  return {
    id: superCupMatchId(s.currentSeason, cup.key, tag),
    homeTeam: stateId(s, h),
    awayTeam: stateId(s, a),
    homeScore: 0,
    awayScore: 0,
    played: false,
    week,
    season: s.currentSeason,
    events: [],
    isCup: true,
    isSuperCup: true,
    superKey: cup.key,
    neutral: true,
    competition: cup.name,
    round,
    simRatings: [rating(h), rating(a)],
    ...when,
  };
}

/** The manager's European weeks this season (planned, or about to be). */
function euroBusyWeeks(s) {
  const out = new Set();
  const me = String(s.playerTeam);
  if (s.euro?.season === s.currentSeason && s.euro.weeks) {
    [...(s.euro.weeks.md || []), ...(s.euro.weeks.ko || []).flat()].forEach((w) => out.add(w));
    return out;
  }
  const comp = s.world?.europe?.season === s.currentSeason ? Object.values(s.world.europe.comps || {}).find((c) => (c.order || []).includes(me)) : null;
  if (comp) {
    try {
      const w = euroWeeks(s, comp);
      [...w.md, ...w.ko.flat()].forEach((x) => out.add(x));
    } catch (e) {
      /* no European weeks */
    }
  }
  return out;
}

/** Mid-season week(s) for the manager's super cup: free of his cup / European games. */
function midWeeks(s, cup) {
  const sL = getSeasonLength(s);
  const busy = euroBusyWeeks(s);
  cupWeeksOf(s, s.playerTeam).forEach((w) => busy.add(w));
  const me = String(s.playerTeam);
  (s.matches || []).forEach((m) => {
    if (m.season === s.currentSeason && m.isCup && !m.isFriendly && !m.isSuperCup && (String(m.homeTeam) === me || String(m.awayTeam) === me)) busy.add(m.week);
  });
  const four = cup.format === "four";
  const target = Math.round(MID_AT.semis * sL);
  const lo = Math.max(2, (s.currentWeek || 1) + 1);
  const hi = sL - (four ? 2 : 1);
  const cands = [];
  for (let w = lo; w <= hi; w++) cands.push(w);
  // A final four's final is the Sunday after its semi-finals: a midweek game later that week
  // still fits, but a clear week is worth a few weeks' difference
  const cost = (w) => Math.abs(w - target) + (four && busy.has(w + 1) ? 3 : 0);
  cands.sort((a, b) => cost(a) - cost(b) || a - b);
  const W = cands.find((w) => !busy.has(w));
  if (W == null) return null;
  return four ? { semis: W, final: W + 1 } : { final: W };
}

function setup(s0, cup0) {
  let s = s0;
  const season = s.currentSeason;
  const me = String(s.playerTeam);
  const def = superCupDef(cup0.key) || {};
  const sL = getSeasonLength(s);
  const four = cup0.format === "four";
  // A new career's first season has no real winners yet: its (seeded) super
  // cups are simulated, and the club plays them from next season
  if (cup0.seeded) return withCup(s, { ...cup0, user: { id: me, skipped: true, seeded: true } });
  let weeks;
  if (cup0.timing === "pre") {
    // Pre-season: only while week 1's league game hasn't been played
    const started = (s.currentWeek || 1) > 1 || (s.matches || []).some((m) => m.season === season && m.played && !m.isFriendly && (String(m.homeTeam) === me || String(m.awayTeam) === me));
    weeks = started ? null : { semis: 1, final: 1 };
  } else weeks = midWeeks(s, cup0);
  if (!weeks) return withCup(s, { ...cup0, user: { id: me, skipped: true } });

  const at = cup0.timing === "pre" ? cup0.at : { semis: weeks.semis != null ? weeks.semis / sL : cup0.at.semis, final: weeks.final / sL };
  let cup = { ...cup0, at, user: { id: me, weeks, matchIds: {}, semi: null, out: false, done: false } };
  const P = superCupPrizes(s, cup);
  let fixture;
  if (four) {
    const i = cup.semis.findIndex((t) => t.h === me || t.a === me);
    const t = cup.semis[i];
    const when =
      cup.timing === "pre" ? { day: PRE_SEMI_DAYS[i], kickoff: PRE_SEMI_KICKOFF } : { day: i === 0 ? 4 : 5, kickoff: 1200 };
    fixture = superMatch(s, cup, `sf${i}`, t.h, t.a, weeks.semis, "Semi-final", when);
    cup = { ...cup, user: { ...cup.user, semi: i, matchIds: { sf: fixture.id } } };
  } else {
    const when = cup.timing === "pre" ? { day: def.day ?? -6, kickoff: def.kickoff ?? 900 } : { day: 4, kickoff: 1200 };
    fixture = superMatch(s, cup, "final", cup.final.h, cup.final.a, weeks.final, "Final", when);
    cup = { ...cup, user: { ...cup.user, matchIds: { f: fixture.id } } };
  }
  s = scheduleFixtures({ ...withCup(s, cup), matches: [...s.matches.filter((m) => m.id !== fixture.id), fixture] });
  const dated = s.matches.find((m) => m.id === fixture.id) || fixture;
  s = prize(s, cup, P.entry, "appearance fee");
  const myTie = four ? cup.semis[cup.user.semi] : cup.final;
  const opp = myTie.h === me ? myTie.a : myTie.h;
  const why = (id) => cup.reasons?.[id] || "";
  const when = matchWhen(dated, season);
  let body;
  if (four) {
    const other = cup.semis[1 - cup.user.semi];
    body =
      `We're in the ${cup.name} as ${why(me) || "one of the four qualifiers"}. Semi-final on ${when}${venueText(s, dated)}: ${nameOf(s, opp)} (${why(opp)}). ` +
      `The other semi-final is ${nameOf(s, other.h)} v ${nameOf(s, other.a)}; the final follows ${cup.timing === "pre" ? "on the Sunday" : "the weekend after"}.` +
      `\n\nAppearance fee: ${formatBonus(P.entry)} (paid). Reaching the final: ${formatBonus(P.final)}; winners: ${formatBonus(P.winner)}.`;
  } else {
    body =
      `As ${why(me) || "qualifiers"}, we meet ${nameOf(s, opp)} (${why(opp)}) in the ${cup.name} on ${when}${venueText(s, dated) || " on neutral ground"}. A draw goes straight to penalties.` +
      `\n\nAppearance fee: ${formatBonus(P.entry)} (paid). Winners' bonus: ${formatBonus(P.winner)}.`;
  }
  // Final fours: an invitation to the semi-final draw (draws.js), the fixture inside
  const invite = (m) =>
    four && cup.draw
      ? attachDraw(s, m, { source: "superCup", season: s.world?.superCups?.season ?? season, key: cup.key }, {
          preface: `We're in the ${cup.name} as ${why(me) || "one of the four qualifiers"}. Appearance fee: ${formatBonus(P.entry)} (paid).`,
          title: `${cup.name} semi-final draw`,
          subject: `${cup.name}: semi-final draw`,
        })
      : m;
  return addMail(
    s,
    invite(mail(s, `mail_sc_${season}_${cup.key}_fixture`, `${cup.name}: ${four ? "semi-final" : "the curtain-raiser"} v ${nameOf(s, opp)}`, body, {
      kind: "fixtureList",
      comp: cup.name,
      superKey: cup.key,
      title: four ? "SEMI-FINAL" : "FINAL",
      rows: [{ label: four ? "Semi" : "Final", week: dated.week, when, matchId: dated.id, home: String(dated.homeTeam) === me, neutral: true, opp: snap(s, opp) }],
      draw: cup.draw || null,
    })),
  );
}

const tieFromMatch = (t, m) => {
  const w = winnerOf(m);
  return { ...t, hg: m.homeScore, ag: m.awayScore, p: m.shootout ? [m.shootout.home, m.shootout.away] : null, w: w != null ? String(w) : null };
};

function feed(s0, cup0) {
  let s = s0;
  let cup = cup0;
  const season = s.currentSeason;
  const me = String(s.playerTeam);
  const u = cup.user;
  const byId = (id) => (id ? s.matches.find((m) => m.id === id) : null);
  const P = superCupPrizes(s, cup);

  // ── Semi-final ──
  if (cup.semis && !cup.final) {
    const m = byId(u.matchIds.sf);
    if (!m?.played) return s;
    const i = u.semi;
    const semis = cup.semis.map((t, k) => (k === i ? tieFromMatch(t, m) : simulateTie(t, s.world.teams, `${cup.season}|${cup.key}|sc|sf${k}`)));
    cup = { ...cup, semis };
    const final = finalFromSemis(cup);
    const mine = semis[i];
    const won = String(mine.w) === me;
    const opp = mine.h === me ? mine.a : mine.h;
    const other = semis[1 - i];
    const score = tieScore(mine, false);
    const myScore = mine.h === me ? score : `${mine.ag}-${mine.hg}${mine.p ? ` (${mine.p[1]}-${mine.p[0]} pens)` : ""}`;
    if (!won) {
      cup = { ...cup, final, user: { ...u, out: true, done: true } };
      s = withCup(s, cup);
      return addMail(
        s,
        mail(s, `mail_sc_${season}_${cup.key}_out`, `${cup.name}: out in the semi-final`, `${nameOf(s, opp)} beat us ${myScore} in the semi-final. ${nameOf(s, other.w)} (${tieScore(other)} v ${nameOf(s, other.w === other.h ? other.a : other.h)}) meet them in the final.`, {
          kind: "cupResult",
          cup: cup.name,
          round: "Semi-final",
          won: false,
          score: myScore,
          opp: snap(s, opp),
        }),
      );
    }
    // Into the final: pre-season on the Sunday, mid-season the weekend after (Sunday; schedule.js moves the league game)
    const when = cup.timing === "pre" ? { day: -6, kickoff: PRE_SEMI_KICKOFF } : { day: 1 };
    const fx = superMatch(s, cup, "final", final.h, final.a, u.weeks.final, "Final", when);
    cup = { ...cup, final, user: { ...u, matchIds: { ...u.matchIds, f: fx.id } } };
    s = scheduleFixtures({ ...withCup(s, cup), matches: [...s.matches.filter((x) => x.id !== fx.id), fx] });
    const dated = s.matches.find((x) => x.id === fx.id) || fx;
    s = prize(s, cup, P.final, "reached the final");
    const fOpp = final.h === me ? final.a : final.h;
    return addMail(
      s,
      mail(
        s,
        `mail_sc_${season}_${cup.key}_final`,
        `${cup.name}: into the final!`,
        `We beat ${nameOf(s, opp)} ${myScore} in the semi-final. ${nameOf(s, fOpp)} won the other semi (${tieScore(other)}), so the final is against them on ${matchWhen(dated, season)}.` +
          `${P.final ? ` Reaching the final earned ${formatBonus(P.final)};` : ""} winning it adds ${formatBonus(P.winner)}.`,
        { kind: "cupResult", cup: cup.name, round: "Semi-final", won: true, score: myScore, opp: snap(s, opp) },
      ),
    );
  }

  // ── Final ──
  if (cup.final && u.matchIds.f && !cup.winner) {
    const m = byId(u.matchIds.f);
    if (!m?.played) return s;
    cup = withResult({ ...cup, final: tieFromMatch(cup.final, m) });
    const won = String(cup.winner) === me;
    const opp = cup.final.h === me ? cup.final.a : cup.final.h;
    const score = tieScore(cup.final);
    cup = { ...cup, user: { ...u, done: true } };
    s = withCup(s, cup);
    const notes = [];
    if (won) {
      s = prize(s, cup, P.winner, "winners' bonus");
      notes.push(`Winners' bonus: +${formatBonus(P.winner)}.`);
      s = {
        ...s,
        managerTrust: Math.min(100, (s.managerTrust ?? 65) + (cup.key === "UEFA" ? 5 : 3)),
        teams: s.teams.map((t) => (String(t.id) === me ? { ...t, trophies: [...(t.trophies || []).filter((x) => !(x.season === season && x.name === cup.name)), { season, name: cup.name }] } : t)),
      };
    }
    const champ = nameOf(s, cup.winner);
    return addMail(
      s,
      mail(
        s,
        `mail_sc_${season}_${cup.key}_result`,
        won ? `${cup.name} winners!` : `${champ} win the ${cup.name}`,
        won ? `We beat ${nameOf(s, opp)} ${score} to lift the ${cup.name}. ${notes.join(" ")}` : `${champ} beat us ${score} in the ${cup.name}.`,
        { kind: "cupFinal", cup: cup.name, winner: snap(s, cup.winner), runnerUp: snap(s, cup.runnerUp), score, mine: won, notes },
      ),
    );
  }
  return s;
}

/**
 * Make sure this season's super cups exist; set up and follow the manager's.
 * Runs after every hooked action (gameState.js), before progressEurope (which
 * brings in the guest squads of opponents from other leagues).
 */
export function progressSuperCups(state) {
  const world = state?.world;
  if (!world || !state.playerTeam || !(state.teams || []).length) return state;
  if (Number(world.season) !== Number(state.currentSeason)) return state;
  let s = state;
  if (!world.superCups || world.superCups.season !== world.season) s = { ...s, world: { ...world, superCups: buildSuperCups(world) } };
  const me = String(s.playerTeam);
  for (const key of Object.keys(s.world.superCups.list || {})) {
    const cup = s.world.superCups.list[key];
    // The manager left the club that was playing it (new job): the world simulates it
    if (cup.user && String(cup.user.id) !== me && !cup.user.skipped && !cup.winner) {
      s = withCup(s, { ...cup, user: { ...cup.user, skipped: true } });
      continue;
    }
    if (!(cup.seeds || []).some((id) => String(id) === me) || cup.winner) continue;
    if (!cup.user) s = setup(s, cup);
    else if (String(cup.user.id) === me && !cup.user.skipped && !cup.user.done) s = feed(s, cup);
  }
  return s;
}
