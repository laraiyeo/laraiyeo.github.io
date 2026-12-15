/**
 * mailReport.js — the extra context shown when a mail is opened.
 *
 *   Match reports carry a compact `report` payload (built when the mail is
 *   sent): the score, the top few and bottom couple of player ratings, the
 *   average rating per line and the main team stats as [mine, theirs] pairs.
 *   Older mail without a payload is rebuilt from the stored match if it is
 *   still in `state.matches`.
 *
 *   Everything here is pure so it can be tested without React.
 */

const LINES = ["GK", "DEF", "MID", "FWD"];
export const LINE_LABEL = { GK: "Goalkeeping", DEF: "Defence", MID: "Midfield", FWD: "Attack" };
const STAT_KEYS = [
  ["possession", "pos"],
  ["shots", "sh"],
  ["shotsOnTarget", "sot"],
  ["xg", "xg"],
  ["passes", "pa"],
  ["tackles", "tk"],
];

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Compact report for the manager's side of a played match (about 400 bytes).
 * `topN` best ratings and the 2 lowest are kept; nothing else per player.
 */
export function buildMatchReport(match, teamId, teams = [], topN = 3) {
  if (!match || !match.played || teamId == null) return null;
  const home = match.homeTeam === teamId;
  if (!home && match.awayTeam !== teamId) return null;
  const team = teams.find((t) => t.id === teamId);
  const posOf = (id) => team?.players?.find((p) => p.id === id)?.position;
  const seen = new Set();
  const rated = (match.events || [])
    .filter((e) => e.type === "match_rating" && (e.teamId ?? e.team) === teamId && Number.isFinite(Number(e.rating)))
    .filter((e) => (seen.has(e.playerId) ? false : seen.add(e.playerId)))
    .map((e) => ({ id: e.playerId, n: e.player || "Player", p: posOf(e.playerId) || "MID", r: r1(Number(e.rating)) }))
    .sort((a, b) => b.r - a.r);

  const lines = {};
  LINES.forEach((l) => {
    const xs = rated.filter((x) => x.p === l);
    if (xs.length) lines[l] = r1(xs.reduce((s, x) => s + x.r, 0) / xs.length);
  });

  const i = home ? 0 : 1;
  const st = {};
  STAT_KEYS.forEach(([k, short]) => {
    const v = match.matchStats?.[k];
    if (Array.isArray(v) && v.length === 2 && (v[0] || v[1])) st[short] = [r1(Number(v[i]) || 0), r1(Number(v[1 - i]) || 0)];
  });

  const goals = (match.events || []).filter((e) => e.type === "goal" && (e.teamId ?? e.team) === teamId);
  const scorers = {};
  goals.forEach((g) => { if (g.player) scorers[g.player] = (scorers[g.player] || 0) + 1; });

  return {
    v: 1,
    s: [home ? match.homeScore : match.awayScore, home ? match.awayScore : match.homeScore],
    h: home ? 1 : 0,
    opp: home ? match.awayTeam : match.homeTeam,
    top: rated.slice(0, topN),
    low: rated.length > topN + 2 ? rated.slice(-2).reverse() : [],
    lines,
    st,
    g: Object.entries(scorers).sort((a, b) => b[1] - a[1]).slice(0, 4),
  };
}

/** The report for a match mail: the stored payload, or rebuilt from the match. */
export function reportForMail(mail, state) {
  if (!mail || mail.type !== "match") return null;
  if (mail.report) return mail.report;
  const mid = mail.matchId ?? (String(mail.id || "").match(/^mail_md_(.+)_\d+_\d+$/) || [])[1];
  if (mid == null) return null;
  const match = (state?.matches || []).find((m) => String(m.id) === String(mid));
  return buildMatchReport(match, state?.playerTeam, state?.teams || []);
}

const TIPS = {
  GK: "Your goalkeeper had a rough day. Work on goalkeeping in training, or look at the keeper market if it keeps happening.",
  DEF: "The back line struggled. Try a deeper defensive line, a holding midfielder, or fresher legs at the back.",
  MID: "The midfield got overrun. An extra body in the middle or a more possession-based approach should help.",
  FWD: "The forwards didn't do enough. Work on finishing in training or rotate in a sharper striker.",
};

/**
 * What went well and what to work on, from a compact report.
 * @returns {{ weakLine: string|null, notes: string[], tip: string }}
 */
export function analyseReport(rep) {
  if (!rep) return { weakLine: null, notes: [], tip: "" };
  const [mine, theirs] = rep.s || [0, 0];
  const notes = [];
  const st = rep.st || {};
  if (st.pos && st.pos[0] < 45) notes.push(`Only ${Math.round(st.pos[0])}% of the ball`);
  if (st.sot && st.sot[0] < st.sot[1]) notes.push(`Fewer shots on target (${st.sot[0]} v ${st.sot[1]})`);
  if (st.xg && st.xg[0] + 0.5 < st.xg[1]) notes.push(`Out-created on xG (${st.xg[0]} v ${st.xg[1]})`);
  if (st.xg && mine + 1 <= st.xg[0] - 0.5) notes.push(`Wasteful: ${mine} goal${mine === 1 ? "" : "s"} from ${st.xg[0]} xG`);
  if (theirs >= 2) notes.push(`Conceded ${theirs}`);
  if (mine === 0) notes.push("Failed to score");

  const lineEntries = Object.entries(rep.lines || {});
  const weakest = lineEntries.sort((a, b) => a[1] - b[1])[0];
  let weakLine = weakest ? weakest[0] : null;
  // The result points at a line more clearly than the ratings sometimes do
  if (theirs >= 3 && rep.lines?.DEF != null) weakLine = "DEF";
  else if (mine === 0 && rep.lines?.FWD != null && (!weakest || rep.lines.FWD - weakest[1] < 0.4)) weakLine = "FWD";
  else if (st.pos && st.pos[0] < 40 && rep.lines?.MID != null) weakLine = "MID";

  const worst = (rep.low || [])[0];
  let tip = weakLine ? TIPS[weakLine] : "";
  if (worst && worst.r < 6) tip = `${tip}${tip ? " " : ""}${worst.n} (${worst.r}) could do with a rest or a word.`;
  if (mine > theirs && !notes.length) tip = "A complete performance. Keep the same shape and manage the squad's fitness.";
  return { weakLine, notes: notes.slice(0, 4), tip };
}

/** Player a transfer/loan/injury mail is about: by id, else by the name in the subject. */
export function playerForMail(mail, state) {
  if (!mail) return null;
  const teams = state?.teams || [];
  const find = (pred) => {
    for (const t of teams) {
      const p = (t.players || []).find(pred);
      if (p) return { player: p, team: t };
    }
    return null;
  };
  if (mail.playerId != null) {
    const hit = find((p) => p.id === mail.playerId);
    if (hit) return hit;
  }
  const name = (String(mail.subject || "").split(": ")[1] || "").trim();
  if (!name) return null;
  return find((p) => p.name === name);
}
