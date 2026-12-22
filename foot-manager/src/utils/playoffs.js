/**
 * playoffs.js — the manager's own promotion play-off, played through the
 * normal match flow.
 *
 * Below the top flight the top two go up automatically and 3rd–6th play off
 * for the last place (semi-finals 3v6 and 4v5 at the higher seed's ground,
 * then a final). When the manager's club finishes in those places the ties
 * are added to `state.matches` as cup-style fixtures (`isCup` so they never
 * touch the league table and draws go to penalties; `isPlayoff` to tell them
 * apart). They are scheduled in the current week once the league is over, so
 * the Continue button plays them before "End Season" appears; the AI semi is
 * settled with the rest of the week. Play-offs the manager isn't part of are
 * simulated in world.leaguePlayoff / planRollover.
 *
 * Idempotent: safe to call after every hooked action.
 */
import { hasPlayoffs, promotionPlaces, gradingFailedClub, userLeagueRows, tierDestinations, AUTO_UP, PLAYOFF_SIZE } from "./world";
import { scheduleFixtures, matchWhen } from "./schedule";

/**
 * Saves from before the play-off rule stored "Promotion 1–3" for the
 * manager's division; swap in the current zones (Promotion 1–2, Play-offs 3–6).
 */
export function migrateDestinations(state) {
  const key = state?.world?.userLeague;
  if (!key || !hasPlayoffs(key)) return state;
  const dest = state.leagueData?.destinations || [];
  const promo = dest.find((d) => /promot/i.test(d.destination || d.destination_name || ""));
  if (promo && promo.position_end <= AUTO_UP && dest.some((d) => /play-off/i.test(d.destination || d.destination_name || ""))) return state;
  const next = tierDestinations(key, [], (state.league || []).length || 20);
  if (JSON.stringify(next) === JSON.stringify(dest)) return state;
  return { ...state, leagueData: { ...state.leagueData, destinations: next } };
}

/** The qualification sentence of the season-review mail. */
export function seasonQualificationText(state, { competition, finalPos, userMove, euro = null } = {}) {
  const key = state?.world?.userLeague;
  // Next season's European place when it isn't just the table zone: cup
  // winners (any division) and places passed down (competitions.euroEntryOf)
  const euroText = euro ? ` Qualification: ${euro.name}${euro.via !== "league" || /winners/.test(euro.note || "") ? ` (${euro.note})` : ""}.` : "";
  if (key && hasPlayoffs(key)) {
    let line;
    if (userMove === "promoted") {
      const viaPlayoffs = state.playoff?.season === state.currentSeason && String(state.playoff?.winner) === String(state.playerTeam);
      line = viaPlayoffs ? " Promoted through the play-offs!" : " Promoted!";
    } else if (userMove === "relegated") line = " Relegated.";
    else if (finalPos > 0 && finalPos <= AUTO_UP) line = " A promotion place — but the ground failed its inspection, so the next club goes up.";
    else if (finalPos > 0 && finalPos <= AUTO_UP + PLAYOFF_SIZE) line = " A play-off place, but no promotion this time.";
    else line = " No promotion this season.";
    return line + euroText;
  }
  if (euroText) return euroText;
  return competition ? ` Qualification: ${competition.name}.` : " No European qualification this season.";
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

const tie = (state, po, id, home, away, round) => ({
  id,
  homeTeam: home,
  awayTeam: away,
  homeScore: 0,
  awayScore: 0,
  played: false,
  week: state.currentWeek,
  season: state.currentSeason,
  events: [],
  isCup: true,
  isPlayoff: true,
  competition: po.name,
  round,
});

const winnerOf = (m) => {
  if (!m?.played) return null;
  if (m.homeScore !== m.awayScore) return m.homeScore > m.awayScore ? m.homeTeam : m.awayTeam;
  if (m.shootout) return m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam;
  return m.homeTeam;
};

export function progressPlayoffs(state0) {
  const state = migrateDestinations(state0);
  const world = state?.world;
  if (!world || !state.playerTeam) return state;
  const key = world.userLeague;
  if (!hasPlayoffs(key)) return state;
  const season = state.currentSeason;
  const teamOf = (id) => (state.teams || []).find((t) => String(t.id) === String(id));
  const name = (id) => teamOf(id)?.name || "Unknown";
  const me = String(state.playerTeam);
  let po = state.playoff?.season === season && state.playoff?.league === key ? state.playoff : null;

  if (!po) {
    const league = (state.matches || []).filter((m) => !m.isCup);
    if (!league.length || league.some((m) => !m.played)) return state;
    const rows = userLeagueRows(state);
    const { seeds } = promotionPlaces(rows, gradingFailedClub(state, key));
    if (seeds.length < 4 || !seeds.includes(me)) return state;
    const ids = seeds.map((s) => teamOf(s)?.id ?? s);
    po = {
      season,
      league: key,
      name: `${state.leagueData?.leagueName || world.meta?.[key]?.name || "League"} Play-offs`,
      seeds: ids,
      semis: [`po${season}_sf1`, `po${season}_sf2`],
      final: null,
      winner: null,
    };
    const semis = [tie(state, po, po.semis[0], ids[0], ids[3], "Semi-final"), tie(state, po, po.semis[1], ids[1], ids[2], "Semi-final")];
    // Dated now (schedule.js: semis Tue / Wed), so the mail names the day
    const dated = scheduleFixtures({ ...state, matches: [...state.matches, ...semis] });
    const mine0 = semis.find((m) => String(m.homeTeam) === me || String(m.awayTeam) === me);
    const mine = dated.matches.find((m) => m.id === mine0.id) || mine0;
    const pos = rows.findIndex((r) => String(r.id) === me) + 1;
    const home = String(mine.homeTeam) === me;
    return {
      ...dated,
      playoff: po,
      mailbox: [
        mail(
          state,
          `mail_playoff_${season}_draw`,
          "Promotion play-offs!",
          `We finished ${ORD(pos)}, so we're in the ${po.name} for the last promotion place. Semi-final (${matchWhen(mine, season)}): ${home ? "at home to" : "away at"} ${name(home ? mine.awayTeam : mine.homeTeam)}. ` +
            `The other semi is ${name(semis.find((m) => m !== mine).homeTeam)} v ${name(semis.find((m) => m !== mine).awayTeam)}. Win it and the final decides who goes up.`,
        ),
        ...(dated.mailbox || []),
      ],
    };
  }

  if (po.winner) return state;
  const byId = (id) => state.matches.find((m) => m.id === id);
  if (!po.final) {
    const sf = po.semis.map(byId);
    if (sf.some((m) => !m || !m.played)) return state;
    const [w1, w2] = sf.map(winnerOf);
    // Better league finish hosts the final (seed order)
    const seedIdx = (id) => po.seeds.findIndex((s) => String(s) === String(id));
    const [h, a] = seedIdx(w1) <= seedIdx(w2) ? [w1, w2] : [w2, w1];
    // The Saturday after the semis — also when the later semi was only
    // played as the week advanced (week + 1, day 0 is the same Saturday)
    const sfWeek = Math.max(...sf.map((m) => m.week || state.currentWeek));
    const fin0 = tie(state, po, `po${season}_final`, h, a, "Final");
    const late = state.currentWeek - sfWeek;
    const fin = late === 1 ? { ...fin0, day: 0 } : fin0;
    const datedF = scheduleFixtures({ ...state, matches: [...state.matches, fin] });
    const finD = datedF.matches.find((m) => m.id === fin.id) || fin;
    const inFinal = String(h) === me || String(a) === me;
    const mySemi = sf.find((m) => String(m.homeTeam) === me || String(m.awayTeam) === me);
    const score = (m) => `${m.homeScore}-${m.awayScore}${m.shootout ? ` (${m.shootout.home}-${m.shootout.away} pens)` : ""}`;
    return {
      ...datedF,
      playoff: { ...po, final: fin.id },
      mailbox: [
        mail(
          state,
          `mail_playoff_${season}_final`,
          inFinal ? "Play-off final!" : "Play-off heartbreak",
          inFinal
            ? `We're through to the ${po.name} final after ${name(mySemi.homeTeam)} ${score(mySemi)} ${name(mySemi.awayTeam)}. ${name(String(h) === me ? a : h)} stand between us and promotion on ${matchWhen(finD, season)}.`
            : `Our season is over: ${name(mySemi.homeTeam)} ${score(mySemi)} ${name(mySemi.awayTeam)} in the semi-final. ${name(h)} meet ${name(a)} in the final.`,
        ),
        ...(datedF.mailbox || []),
      ],
    };
  }

  const fm = byId(po.final);
  if (!fm?.played) return state;
  const w = winnerOf(fm);
  const won = String(w) === me;
  return {
    ...state,
    playoff: { ...po, winner: w },
    mailbox: [
      mail(
        state,
        `mail_playoff_${season}_result`,
        won ? "Promoted through the play-offs!" : `${name(w)} win the play-off final`,
        `${name(fm.homeTeam)} ${fm.homeScore}-${fm.awayScore}${fm.shootout ? ` (${fm.shootout.home}-${fm.shootout.away} pens)` : ""} ${name(fm.awayTeam)}. ` +
          (won ? "We go up with the top two — the promotion is confirmed when the season ends." : `${name(w)} take the last promotion place.`),
      ),
      ...(state.mailbox || []),
    ],
  };
}
