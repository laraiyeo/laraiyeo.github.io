/**
 * schedule.js — a real date and kick-off time for every fixture.
 *
 * The game counts weeks (`match.week`); inside a week every fixture carries
 * `day` (days from the week's Saturday: -1 Friday, 0 Saturday, 1 Sunday,
 * 2 Monday … 6 Friday, 7 the next Saturday) and `kickoff` (minutes after
 * midnight). Both are stored on the match when it is created (one pass after
 * every reducer action that adds fixtures, see ensureSchedule), so the order
 * never changes under the manager's feet; `scheduleOf` derives the same kind
 * of values for a match that has none (old saves before LOAD_GAME, tests).
 *
 * Rules
 *  • League: a round is spread over Friday–Monday — mostly Saturday (12:30,
 *    15:00, 17:30), a Friday night game (20:00), Sunday (14:00 / 16:30) and
 *    Monday night (20:00). The last round of the season kicks off together on
 *    Sunday at 16:00.
 *  • European games: Tuesday or Wednesday evening (17:45 / 20:00), the final
 *    included.
 *  • Domestic cup ties: a free midweek evening (Tue / Wed / Thu) — never on
 *    or next to a day either club already plays when that can be avoided.
 *  • Cup finals: always Saturday (17:30). A finalist's league game (or a
 *    friendly) on the days around it is moved to the next free date that
 *    week (Monday night, else midweek) and the manager gets a mail about it.
 *  • Play-offs: semi-finals Tue / Wed after the final round, final the
 *    Saturday after (15:00).
 *  • Friendlies: the day the manager picked; 15:00 at the weekend, 19:30 in
 *    the week.
 * Everything that orders fixtures (the next match to play, which games are
 * "early kick-offs", the Fixtures list, the calendar) sorts by matchOrder:
 * date first, then kick-off time.
 */

import { editionInfo, onEdition } from "./edition";

/** The year season 1 starts in: 2025 on the FC 26 database, 2026 on FC 27 (edition.js). */
export let BASE_YEAR = editionInfo().baseYear;
onEdition((e) => {
  BASE_YEAR = e.baseYear;
});
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Short / long weekday names by schedule day (0 Saturday … 6 Friday). */
export const DAY_SHORT = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
export const DAY_LONG = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const JS_DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const str = (v) => (v == null ? "" : String(v));
export const dayIdx = (d) => ((((d || 0) % 7) + 7) % 7);
export const dayShort = (d) => DAY_SHORT[dayIdx(d)];
export const dayLong = (d) => DAY_LONG[dayIdx(d)];

/** Absolute day of the season (0 = the first league Saturday). */
export const absDay = (week, day) => (Math.max(1, week || 1) - 1) * 7 + (day || 0);

/** Saturday of the first league weekend of `season`: the first Saturday on or after 13 August. */
export function seasonStart(season = 1) {
  const y = BASE_YEAR + Math.max(0, (season || 1) - 1);
  const from = new Date(y, 7, 13, 12);
  const toSat = (6 - from.getDay() + 7) % 7;
  return new Date(y, 7, 13 + toSat, 12);
}

function hash(s) {
  let h = 2166136261;
  const t = String(s);
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** league | euro | cup | cupFinal | playoff | playoffFinal | superCup | friendly */
export function fixtureKind(m) {
  if (!m) return "league";
  if (m.isFriendly) return "friendly";
  if (m.isEuro) return "euro";
  // Super cups (superCupFlow.js) carry their own date; a mid-season final clears the weekend like a cup final
  if (m.isSuperCup) return "superCup";
  if (m.isPlayoff) return m.round === "Final" ? "playoffFinal" : "playoff";
  if (m.isCup) return m.round === "Final" ? "cupFinal" : "cup";
  return "league";
}

// Kick-off times (minutes after midnight)
export const KO = {
  FRIDAY: 1200, // 20:00
  SAT_EARLY: 750, // 12:30
  SAT: 900, // 15:00
  SAT_LATE: 1050, // 17:30
  SUN_EARLY: 720, // 12:00
  SUN: 840, // 14:00
  SUN_LATE: 990, // 16:30
  MONDAY: 1200, // 20:00
  FINAL_DAY: 960, // 16:00, the last round all at once
  MOVED: 1185, // 19:45, a league game moved midweek
  EURO_EARLY: 1065, // 17:45
  EURO: 1200, // 20:00
  CUP: [1170, 1185, 1200], // 19:30 / 19:45 / 20:00
  CUP_FINAL: 1050, // 17:30
  PLAYOFF: 1185, // 19:45
  PLAYOFF_FINAL: 900, // 15:00
  FRIENDLY_WEEKEND: 900, // 15:00
  FRIENDLY_MIDWEEK: 1170, // 19:30
};

/** Kick-off for a league game on `day` (h varies the slot). */
export function leagueKickoff(day, h = 0) {
  if (day === -1 || day === 6) return KO.FRIDAY;
  if (day === 0) return [KO.SAT_EARLY, KO.SAT, KO.SAT, KO.SAT, KO.SAT, KO.SAT_LATE][h % 6];
  if (day === 1) return [KO.SUN, KO.SUN_LATE][h % 2];
  if (day === 2) return KO.MONDAY;
  return KO.MOVED;
}
export const friendlyKickoff = (day) => (dayIdx(day) <= 1 ? KO.FRIENDLY_WEEKEND : KO.FRIENDLY_MIDWEEK);

/** League day from a hash: ~10% Friday, 65% Saturday, 15% Sunday, 10% Monday. */
const leagueDayOf = (h) => {
  const r = h % 20;
  return r < 2 ? -1 : r < 15 ? 0 : r < 18 ? 1 : 2;
};

/** Day a club outside the manager's league plays its own league game in `week` (Fri–Mon). */
export const worldLeagueDay = (clubId, season, week) => leagueDayOf(hash(`wl|${str(clubId)}|${season}|${week}`));
/** Tuesday or Wednesday: a club's European night in `week` (when we don't hold the fixture). */
export const euroDayFor = (clubId, season, week) => (hash(`eu|${str(clubId)}|${season}|${week}`) % 2 ? 3 : 4);

const matchHash = (m) => hash(`${str(m?.id)}|${m?.season ?? ""}|${m?.week ?? ""}`);

/** Kick-off for a fixture of kind `k` played on `day`. */
function kickoffFor(m, k, day, h) {
  switch (k) {
    case "friendly":
      return friendlyKickoff(day);
    case "euro":
      return m.round === "Final" || h % 3 ? KO.EURO : KO.EURO_EARLY;
    case "cupFinal":
      return KO.CUP_FINAL;
    case "playoffFinal":
      return KO.PLAYOFF_FINAL;
    case "playoff":
      return KO.PLAYOFF;
    case "cup":
      return KO.CUP[(h >>> 3) % 3];
    case "superCup":
      return m.round === "Final" ? KO.CUP_FINAL : KO.EURO;
    default:
      return leagueKickoff(day, h >>> 5);
  }
}

/** The day a fixture would get with nothing else to fit around. */
function defaultDay(m, k, h) {
  if (m.day != null) return m.day;
  switch (k) {
    case "friendly":
      return 0;
    case "euro":
      return h % 2 ? 3 : 4;
    case "cupFinal":
      return 0;
    case "playoffFinal":
      return 7;
    case "playoff":
      return /sf1$/.test(str(m.id)) ? 3 : 4;
    case "cup":
      return [3, 4, 5][h % 3];
    case "superCup":
      return m.round === "Final" ? 0 : 4;
    default:
      return leagueDayOf(h);
  }
}

/** { day, kickoff } of a fixture: stored values, else the derived default. */
export function scheduleOf(m) {
  if (!m) return { day: 0, kickoff: KO.SAT };
  if (m.day != null && m.kickoff != null) return { day: m.day, kickoff: m.kickoff };
  const k = fixtureKind(m);
  const h = matchHash(m);
  const day = defaultDay(m, k, h);
  return { day, kickoff: m.kickoff != null ? m.kickoff : kickoffFor(m, k, day, h) };
}
export const matchDay = (m) => scheduleOf(m).day;
export const matchKickoff = (m) => scheduleOf(m).kickoff;
/** Absolute day of a fixture in its season. */
export const matchAbsDay = (m) => absDay(m?.week, scheduleOf(m).day);
/** Sort key: date, then kick-off. */
export function matchOrder(m) {
  const { day, kickoff } = scheduleOf(m);
  return absDay(m?.week, day) * 1440 + kickoff;
}
export const byMatchOrder = (a, b) => matchOrder(a) - matchOrder(b) || (str(a?.id) < str(b?.id) ? -1 : str(a?.id) > str(b?.id) ? 1 : 0);

/** "15:00" */
export function kickoffText(min) {
  const h = Math.floor((min || 0) / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String((min || 0) % 60).padStart(2, "0")}`;
}
/** { time: "3:00", ampm: "PM" } */
export function kickoff12(min) {
  const h24 = Math.floor((min || 0) / 60) % 24;
  const h12 = h24 % 12 || 12;
  return { time: `${h12}:${String((min || 0) % 60).padStart(2, "0")}`, ampm: h24 >= 12 ? "PM" : "AM" };
}
export const kickoffLabel = (min) => {
  const k = kickoff12(min);
  return `${k.time} ${k.ampm}`;
};

/** Calendar date of a fixture (noon, built from y/m/d so DST never shifts the day). */
export function matchDateOf(m, season) {
  const start = seasonStart(m?.season || season || 1);
  const offset = absDay(m?.week, scheduleOf(m).day);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, 12);
}
/** "Saturday 16 August" (short: "Sat 16 Aug") */
export function dateLabel(date, short = false) {
  if (!date) return "";
  const dow = JS_DAY_LONG[date.getDay()];
  const mon = MONTHS[date.getMonth()];
  return short ? `${dow.slice(0, 3)} ${date.getDate()} ${mon.slice(0, 3)}` : `${dow} ${date.getDate()} ${mon}`;
}
/** "Sat 16 Aug · 3:00 PM" */
export const matchWhen = (m, season) => `${dateLabel(matchDateOf(m, season), true)} · ${kickoffLabel(scheduleOf(m).kickoff)}`;

/**
 * Fixtures view: a week's matches in date sections, every section in
 * kick-off order. [{ key, abs, date, label, short, mine, matches, visible,
 * hidden }] — `visible` is what the collapsed section shows: the manager's
 * own games always, filled up to `collapsed` with the first others in time
 * order.
 */
export function fixtureSections(matches, { playerTeam = null, season = 1, collapsed = 2, expanded = null } = {}) {
  const me = str(playerTeam);
  const out = [];
  let cur = null;
  [...(matches || [])].sort(byMatchOrder).forEach((m) => {
    const abs = matchAbsDay(m);
    if (!cur || cur.abs !== abs) {
      const date = matchDateOf(m, season);
      cur = { key: `${m.season ?? season}-${abs}`, abs, date, label: dateLabel(date), short: dateLabel(date, true), mine: false, matches: [] };
      out.push(cur);
    }
    cur.matches.push(m);
    if (me && (str(m.homeTeam) === me || str(m.awayTeam) === me)) cur.mine = true;
  });
  const isMe = (m) => me && (str(m.homeTeam) === me || str(m.awayTeam) === me);
  return out.map((s) => {
    const open = !!(expanded && (expanded instanceof Set ? expanded.has(s.key) : expanded[s.key]));
    // Collapsed: the manager's own games always show, the rest fill up to `collapsed` (time order kept)
    let visible = s.matches;
    if (!open) {
      const room = Math.max(0, collapsed - s.matches.filter(isMe).length);
      let n = 0;
      visible = s.matches.filter((m) => isMe(m) || (n < room && ++n));
    }
    return { ...s, open, visible, hidden: s.matches.length - visible.length };
  });
}

// ── Assigning dates ──────────────────────────────────────────────────────────

const isSet = (m) => !!m && m.day != null && m.kickoff != null;

/** Slots for a league round of `n` games, in time order. */
function leagueSlots(n, lastRound, h) {
  if (lastRound) return Array.from({ length: n }, () => ({ day: 1, kickoff: KO.FINAL_DAY }));
  const fri = n >= 6 && h % 4 !== 0 ? 1 : 0;
  const mon = n >= 8 && (h >>> 2) % 3 !== 0 ? 1 : 0;
  const sun = n >= 10 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0;
  const sat = Math.max(0, n - fri - mon - sun);
  const out = [];
  if (fri) out.push({ day: -1, kickoff: KO.FRIDAY });
  for (let i = 0; i < sat; i++) {
    const early = sat >= 3 && i === 0;
    const late = sat >= 2 && i === sat - 1;
    out.push({ day: 0, kickoff: early ? KO.SAT_EARLY : late ? KO.SAT_LATE : KO.SAT });
  }
  const sunKo = sun >= 3 ? [KO.SUN_EARLY, KO.SUN, KO.SUN_LATE] : sun === 2 ? [KO.SUN, KO.SUN_LATE] : [KO.SUN_LATE];
  for (let i = 0; i < sun; i++) out.push({ day: 1, kickoff: sunKo[i] });
  if (mon) out.push({ day: 2, kickoff: KO.MONDAY });
  return out;
}

function seededOrder(list, seed) {
  const a = [...list];
  let x = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = x % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function teamName(state, id) {
  const sid = str(id);
  return (
    (state.teams || []).find((t) => str(t.id) === sid)?.name ||
    (state.euroTeams || []).find((t) => str(t.id) === sid)?.name ||
    state.world?.teams?.[sid]?.name ||
    "Opponent"
  );
}

/**
 * Give every fixture without a date one (see the rules at the top), moving
 * lower-priority games out of a cup final's way. Returns a new state (with
 * a mail for each of the manager's games that had to move), or the same one.
 */
export function scheduleFixtures(state) {
  if (!state || !Array.isArray(state.matches)) return state;
  const matches = state.matches.slice();
  const todo = [];
  matches.forEach((m, i) => {
    if (!isSet(m)) todo.push(i);
  });
  if (!todo.length) return state;

  const me = str(state.playerTeam);
  const season = state.currentSeason || 1;
  const cw = state.currentWeek || 1;
  // club -> Map(match index -> absolute day) of the fixtures with a day
  const busy = new Map();
  const clubsOf = (m) => [str(m.homeTeam), str(m.awayTeam)];
  const put = (i) => {
    const m = matches[i];
    const a = absDay(m.week, m.day);
    clubsOf(m).forEach((c) => {
      if (!busy.has(c)) busy.set(c, new Map());
      busy.get(c).set(i, a);
    });
  };
  matches.forEach((m, i) => {
    if (m.day != null) put(i);
  });
  const minGap = (i, a) => {
    let g = Infinity;
    clubsOf(matches[i]).forEach((c) => {
      const b = busy.get(c);
      if (b) b.forEach((x, j) => {
        if (j !== i) g = Math.min(g, Math.abs(x - a));
      });
    });
    return g;
  };
  // An unplayed game this week can't go before a game its clubs have already played this week
  const floorOf = (i) => {
    const m = matches[i];
    let f = -Infinity;
    clubsOf(m).forEach((c) => {
      const b = busy.get(c);
      if (b) b.forEach((x, j) => {
        if (j !== i && matches[j].played && matches[j].week === m.week) f = Math.max(f, x);
      });
    });
    return f;
  };
  const pickDay = (i, cands) => {
    const m = matches[i];
    const floor = m.played ? -Infinity : floorOf(i);
    let best = null;
    for (const d of cands) {
      const a = absDay(m.week, d);
      const g = minGap(i, a);
      const okFloor = a > floor;
      const score = (okFloor ? 1000 : 0) + Math.min(g, 2) * 10 + (g >= 2 ? 1 : 0);
      if (okFloor && g >= 2) return d;
      if (!best || score > best.score) best = { d, score };
    }
    return best ? best.d : cands[0];
  };

  // ── League rounds ──
  const sL = matches.reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0);
  const leagueKey = str(state.leagueData?.leagueId ?? state.world?.userLeague ?? "");
  const rounds = new Map();
  todo.forEach((i) => {
    const m = matches[i];
    if (fixtureKind(m) !== "league" || m.day != null) return;
    const k = `${m.season ?? season}|${m.week}`;
    if (!rounds.has(k)) rounds.set(k, []);
    rounds.get(k).push(i);
  });
  rounds.forEach((list, k) => {
    const h = hash(`round|${k}|${leagueKey}`);
    const order = seededOrder([...list].sort((a, b) => (str(matches[a].id) < str(matches[b].id) ? -1 : 1)), h);
    const week = matches[list[0]].week;
    const slots = leagueSlots(order.length, week === sL && sL > 1, h);
    order.forEach((i, n) => {
      matches[i] = { ...matches[i], ...slots[n] };
      put(i);
    });
    // A club with another fixture (a friendly booked earlier, a tie) right next to its slot
    order.forEach((i) => {
      const m = matches[i];
      if (m.played || minGap(i, absDay(m.week, m.day)) >= 2) return;
      const d = pickDay(i, [0, 1, -1, 2].filter((x) => x !== m.day).concat([m.day]));
      if (d !== m.day) {
        matches[i] = { ...m, day: d, kickoff: leagueKickoff(d, hash(str(m.id))) };
        put(i);
      }
    });
  });

  // ── Everything else, most important first ──
  const PRIORITY = { euro: 0, cupFinal: 1, superCup: 1, playoffFinal: 2, playoff: 3, cup: 4, friendly: 5, league: 6 };
  const rest = todo.filter((i) => !isSet(matches[i])).sort((a, b) => PRIORITY[fixtureKind(matches[a])] - PRIORITY[fixtureKind(matches[b])] || a - b);
  const moved = [];
  for (const i of rest) {
    const m = matches[i];
    const k = fixtureKind(m);
    const h = matchHash(m);
    let day = defaultDay(m, k, h);
    if (m.day == null && !m.played) {
      if (k === "euro") day = pickDay(i, day === 3 ? [3, 4] : [4, 3]);
      else if (k === "cup") day = pickDay(i, [day, ...[3, 4, 5].filter((x) => x !== day)]);
    }
    matches[i] = { ...m, day, kickoff: m.kickoff != null ? m.kickoff : kickoffFor(m, k, day, h) };
    put(i);
    if (!(k === "cupFinal" || (k === "superCup" && m.round === "Final")) || m.played) continue;
    // The final has the Saturday: the finalists' other games around it move
    const fa = absDay(matches[i].week, day);
    clubsOf(m).forEach((c) => {
      const b = busy.get(c);
      if (!b) return;
      [...b.entries()].forEach(([j, a]) => {
        const o = matches[j];
        if (j === i || o.played || Math.abs(a - fa) >= 2) return;
        const ok = fixtureKind(o);
        if (ok !== "league" && ok !== "friendly") return;
        const nd = pickDay(j, [2, 4, 3, 5].filter((x) => Math.abs(absDay(o.week, x) - fa) >= 2));
        if (nd == null || nd === o.day) return;
        const before = o;
        matches[j] = { ...o, day: nd, kickoff: ok === "friendly" ? friendlyKickoff(nd) : nd === 2 ? KO.MONDAY : KO.MOVED, rescheduled: { day: o.day, kickoff: o.kickoff, reason: m.competition || "Cup final" } };
        put(j);
        moved.push({ before, after: matches[j], final: matches[i] });
      });
    });
  }

  let s = { ...state, matches };
  // Mail for each of the manager's games that moved
  const mails = moved
    .filter(({ after }) => me && (str(after.homeTeam) === me || str(after.awayTeam) === me) && (after.week || 0) >= cw)
    .map(({ before, after, final }, n) => {
      const home = str(after.homeTeam) === me;
      const opp = teamName(state, home ? after.awayTeam : after.homeTeam);
      const inFinal = str(final.homeTeam) === me || str(final.awayTeam) === me;
      const finalist = inFinal ? null : teamName(state, str(final.homeTeam) === str(home ? after.awayTeam : after.homeTeam) ? final.homeTeam : final.awayTeam);
      const what = after.isFriendly ? `our friendly against ${opp}` : `our league match ${home ? "at home to" : "away at"} ${opp}`;
      const fromTxt = `${dateLabel(matchDateOf(before, season))} (${kickoffText(before.kickoff ?? scheduleOf(before).kickoff)})`;
      const toTxt = `${dateLabel(matchDateOf(after, season))} at ${kickoffText(after.kickoff)}`;
      const finalTxt = `the ${final.competition || "cup"} final on ${dateLabel(matchDateOf(final, season))}`;
      return {
        id: `mail_resched_${season}_${str(after.id)}`,
        subject: `Fixture moved: ${home ? "vs" : "@"} ${opp}`,
        body:
          `${inFinal ? `We're in ${finalTxt}` : `${finalist} are in ${finalTxt}`}, so ${what} has been moved from ${fromTxt} to ${toTxt}.` +
          `\n\nThe rest of the schedule is unchanged — the full list is on the Schedule screen.`,
        type: "cup",
        read: false,
        week: state.currentWeek,
        season,
        timestamp: Date.now() + n,
        matchId: after.id,
        link: { screen: "Schedule" },
      };
    });
  if (mails.length) {
    const have = new Set((state.mailbox || []).map((x) => x.id));
    const fresh = mails.filter((x) => !have.has(x.id));
    if (fresh.length) s = { ...s, mailbox: [...fresh, ...(state.mailbox || [])].slice(0, 200) };
  }
  return s;
}

/**
 * Reducer hook: after an action that changed the fixtures, date the new
 * ones. Cheap when nothing is missing (one scan of the matches).
 */
export function ensureSchedule(next, prev) {
  if (!next || !Array.isArray(next.matches) || !next.matches.length) return next;
  if (prev && prev.matches === next.matches) return next;
  if (next.matches.every(isSet)) return next;
  try {
    return scheduleFixtures(next);
  } catch (e) {
    console.warn("Scheduling failed:", e);
    return next;
  }
}

// ── The manager's fixtures ───────────────────────────────────────────────────

const isMine = (m, me) => str(m.homeTeam) === me || str(m.awayTeam) === me;

/** The manager's season, in date order: [{ match, date, kickoff, home, oppId }]. */
export function teamSchedule(state, teamId = state?.playerTeam) {
  const me = str(teamId);
  if (!me) return [];
  return (state.matches || [])
    .filter((m) => isMine(m, me) && (m.season ?? state.currentSeason) === state.currentSeason)
    .sort(byMatchOrder)
    .map((m) => {
      const home = str(m.homeTeam) === me;
      return { match: m, date: matchDateOf(m, state.currentSeason), kickoff: scheduleOf(m).kickoff, home, oppId: home ? m.awayTeam : m.homeTeam };
    });
}
