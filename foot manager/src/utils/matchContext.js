/**
 * matchContext.js — what a fixture means for the clubs in it, for the UI.
 *
 *  • competitionStanding: a club's record in the competition a match belongs
 *    to (league table, European league phase, or its run in a knock-out cup),
 *    so the home screen and the pre-match view show the right numbers on a
 *    cup or European night instead of the domestic league table.
 *  • matchDate / seasonCalendar: the game counts weeks; the calendar view
 *    needs real dates. League games are on the weekend (Saturday), cup and
 *    European games midweek (Wednesday), starting mid-August.
 *  • groupGoals: "D. Solanke 44', 85'" style goal lists.
 */
import { euroTable } from "./competitions";

export const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const rec = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
const add = (r, gf, ga) => {
  r.p++;
  r.gf += gf;
  r.ga += ga;
  if (gf > ga) r.w++;
  else if (gf === ga) r.d++;
  else r.l++;
};
export const recordText = (r) => `W${r.w} D${r.d} L${r.l}`;

/** Played matches of one competition (same name and season) involving `teamId`. */
function compMatches(state, match, teamId) {
  const id = String(teamId);
  return (state.matches || []).filter(
    (m) =>
      m.played &&
      m.isCup &&
      m.competition === match.competition &&
      !!m.isEuro === !!match.isEuro &&
      !!m.isPlayoff === !!match.isPlayoff &&
      (m.season ?? match.season) === (match.season ?? m.season) &&
      (String(m.homeTeam) === id || String(m.awayTeam) === id),
  );
}

function recordFromMatches(list, teamId) {
  const r = rec();
  const id = String(teamId);
  list.forEach((m) => {
    const home = String(m.homeTeam) === id;
    add(r, home ? m.homeScore : m.awayScore, home ? m.awayScore : m.homeScore);
  });
  return r;
}

/** Short tag for a competition: league name, UCL / UEL / UECL, PLAY-OFF or the cup's name. */
export function competitionTag(match, state) {
  if (!match) return "";
  if (!match.isCup) return state?.leagueData?.leagueName || "League";
  if (match.isEuro) return /conference/i.test(match.competition || "") ? "UECL" : /europa/i.test(match.competition || "") ? "UEL" : "UCL";
  if (match.isPlayoff) return "Play-offs";
  return match.competition || "Cup";
}

/**
 * A club's standing in the competition `match` belongs to.
 * Returns { kind, title, pos, pts, record, primary, secondary } where
 * `primary` is the one-liner to show under the club ("4th · 30 pts",
 * "12th · 7 pts", "W2 D1 L0") and `secondary` the supporting detail.
 */
export function competitionStanding(state, match, teamId) {
  if (!state || !match || teamId == null) return null;
  const id = String(teamId);

  // ── Domestic league ──
  if (!match.isCup) {
    const league = state.league || [];
    const i = league.findIndex((e) => String(e.teamId) === id);
    if (i < 0) return { kind: "league", title: competitionTag(match, state), pos: null, pts: null, record: null, primary: "—", secondary: "" };
    const e = league[i];
    const r = { p: e.played || 0, w: e.won || 0, d: e.drawn || 0, l: e.lost || 0, gf: e.goalsFor || 0, ga: e.goalsAgainst || 0 };
    return {
      kind: "league",
      title: competitionTag(match, state),
      pos: i + 1,
      pts: e.points || 0,
      record: r,
      primary: `${ordinal(i + 1)} · ${e.points || 0} pts`,
      secondary: recordText(r),
    };
  }

  // ── European competition ──
  if (match.isEuro) {
    const comp = state.world?.europe?.comps?.[match.euroKey];
    const usable = comp && comp.season === (state.world?.europe?.season ?? comp.season) && (comp.order || []).includes(id);
    if (match.euroStage === "md") {
      if (usable) {
        const table = euroTable(comp, state.world?.teams || {});
        const pos = table.findIndex((r) => r.id === id) + 1;
        const row = table[pos - 1] || {};
        const r = { p: row.p || 0, w: row.w || 0, d: row.d || 0, l: row.l || 0, gf: row.gf || 0, ga: row.ga || 0 };
        return {
          kind: "euroLeague",
          title: comp.name || match.competition,
          pos: r.p ? pos : null,
          pts: row.pts || 0,
          record: r,
          primary: r.p ? `${ordinal(pos)} · ${row.pts || 0} pts` : "0 pts",
          secondary: r.p ? recordText(r) : "League phase",
        };
      }
      const r = recordFromMatches(compMatches(state, match, teamId), teamId);
      return { kind: "euroLeague", title: match.competition, pos: null, pts: r.w * 3 + r.d, record: r, primary: `${r.w * 3 + r.d} pts`, secondary: recordText(r) };
    }
    // Knock-outs: the whole European run (league phase + knock-out legs)
    let r = rec();
    let phasePos = null;
    if (usable) {
      const table = euroTable(comp, state.world?.teams || {});
      phasePos = table.findIndex((x) => x.id === id) + 1 || null;
      const row = table[phasePos - 1] || {};
      r = { p: row.p || 0, w: row.w || 0, d: row.d || 0, l: row.l || 0, gf: row.gf || 0, ga: row.ga || 0 };
      (comp.ko || []).forEach((stage) =>
        (stage.ties || []).forEach((t) => {
          if (t.a !== id && t.b !== id) return;
          (t.g || []).forEach(([ga, gb]) => add(r, t.a === id ? ga : gb, t.a === id ? gb : ga));
        }),
      );
    } else r = recordFromMatches(compMatches(state, match, teamId), teamId);
    return {
      kind: "euroKO",
      title: comp?.name || match.competition,
      pos: null,
      pts: null,
      record: r,
      primary: r.p ? recordText(r) : "No games yet",
      secondary: phasePos ? `League phase ${ordinal(phasePos)}` : match.round || "",
    };
  }

  // ── Domestic cup / play-offs: the run so far ──
  const r = recordFromMatches(compMatches(state, match, teamId), teamId);
  let secondary = match.round || "";
  if (match.isPlayoff) {
    const i = (state.league || []).findIndex((e) => String(e.teamId) === id);
    if (i >= 0) secondary = `Finished ${ordinal(i + 1)}`;
  }
  return {
    kind: match.isPlayoff ? "playoff" : "cup",
    title: match.competition || "Cup",
    pos: null,
    pts: null,
    record: r,
    primary: r.p ? recordText(r) : "First match",
    secondary,
  };
}

// ── Calendar ─────────────────────────────────────────────────────────────────
/** Base year of season 1 (the database is 2025/26). */
export const BASE_YEAR = 2025;

/** Saturday of the first league weekend of `season`: the first Saturday on or after 13 August. */
export function seasonStart(season = 1) {
  const y = BASE_YEAR + Math.max(0, (season || 1) - 1);
  const from = new Date(y, 7, 13, 12);
  const toSat = (6 - from.getDay() + 7) % 7;
  return new Date(y, 7, 13 + toSat, 12);
}

/** Calendar date of a fixture: league games on Saturday, cup/European games the Wednesday after. */
export function matchDate(match, season) {
  const start = seasonStart(match?.season || season || 1);
  const wk = Math.max(1, match?.week || 1);
  // Friendlies carry their own day of the week (0 Sat … 6 Fri)
  const offset = (wk - 1) * 7 + (match?.day != null ? match.day : match?.isCup ? 4 : 0);
  // Built from y/m/d (not ms) so daylight-saving changes never shift the day
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, 12);
}

export const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * The user's fixtures this season grouped by day:
 * { byDay: { dateKey: [entry] }, months: [{ y, m }], entries }.
 * Each entry: { match, date, opp, home, result: "W"|"D"|"L"|null, my, th, tag }.
 */
export function seasonCalendar(state, teamLookup) {
  const me = state?.playerTeam;
  const byDay = {};
  const entries = (state?.matches || [])
    .filter((m) => m.homeTeam === me || m.awayTeam === me)
    .map((m) => {
      const home = m.homeTeam === me;
      const date = matchDate(m, state.currentSeason);
      const my = home ? m.homeScore : m.awayScore;
      const th = home ? m.awayScore : m.homeScore;
      let result = null;
      if (m.played) {
        result = my > th ? "W" : my < th ? "L" : "D";
        if (m.shootout && my === th) {
          const won = home ? m.shootout.home > m.shootout.away : m.shootout.away > m.shootout.home;
          result = won ? "W" : "L";
        }
      }
      return {
        match: m,
        date,
        home,
        opp: teamLookup ? teamLookup(state, home ? m.awayTeam : m.homeTeam) : null,
        result,
        my,
        th,
        tag: competitionTag(m, state),
      };
    })
    .sort((a, b) => a.date - b.date);
  entries.forEach((e) => {
    (byDay[dateKey(e.date)] = byDay[dateKey(e.date)] || []).push(e);
  });
  const months = [];
  if (entries.length) {
    let y = entries[0].date.getFullYear();
    let m = entries[0].date.getMonth();
    const last = entries[entries.length - 1].date;
    while (y < last.getFullYear() || (y === last.getFullYear() && m <= last.getMonth())) {
      months.push({ y, m });
      m++;
      if (m > 11) {
        m = 0;
        y++;
      }
    }
  }
  return { byDay, months, entries };
}

/** Weeks (Mon-first) of a month: arrays of 7 Date|null. */
export function monthGrid(y, m) {
  const first = new Date(y, m, 1, 12);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  const days = new Date(y, m + 1, 0, 12).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(y, m, d, 12));
  while (cells.length % 7) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

// ── Goal lists ───────────────────────────────────────────────────────────────
/** "Dominic Solanke" → "D. Solanke" (single names and initials stay as they are). */
export function shortPlayerName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || "";
  if (/\.$/.test(parts[0])) return parts.join(" ");
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

const minuteText = (g) => `${g.minute}${g.added ? `+${g.added}` : ""}'`;

/**
 * Group goals by scorer in the order they first scored:
 * [{ key, name, minutes: "44', 85' (P.)", count }].
 */
export function groupGoals(goals, { short = true } = {}) {
  const out = [];
  const idx = {};
  (goals || []).forEach((g) => {
    const key = g.playerId != null ? `id:${g.playerId}${g.ownGoal ? ":og" : ""}` : `n:${g.player}${g.ownGoal ? ":og" : ""}`;
    let row = idx[key];
    if (!row) {
      row = { key, name: short ? shortPlayerName(g.player) : g.player || "", ownGoal: !!g.ownGoal, mins: [], count: 0 };
      idx[key] = row;
      out.push(row);
    }
    const tag = g.ownGoal ? " (OG)" : g.penalty || g.isPenalty || g.how === "penalty" ? " (P.)" : "";
    row.mins.push(`${minuteText(g)}${tag}`);
    row.count++;
  });
  return out.map((r) => ({ key: r.key, name: r.name, count: r.count, ownGoal: r.ownGoal, minutes: r.mins.join(", ") }));
}
