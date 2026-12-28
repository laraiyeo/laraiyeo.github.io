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
import { isNeutral } from "./venues";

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
    ...(isNeutral(match) ? { n: 1 } : {}),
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

// ─────────────────────────────────────────────────────────────────────────────
// Structured mail payloads (`mail.data`)
//
//   Mail is created with a small `data` object describing what it is about,
//   so the mail sheet can show more than the text: prospects, draws, award
//   podiums, the Team of the Week, the player and clubs in a transfer… Every
//   payload has a `kind`; the builders below are what the creation sites call.
//   Old mail has no payload: `dataForMail` rebuilds one from the save where
//   it can (awards history, the current cup, the last Team of the Week, the
//   academy, the transfer history), otherwise the sheet shows the text alone.
// ─────────────────────────────────────────────────────────────────────────────

/** Compact club for a payload (survives the club leaving the league). */
export const teamSnap = (t) => (t ? { id: t.id, name: t.name || t.displayName || "Unknown", color: t.teamColor || t.color || "", logo: t.teamLogoUrl || t.logo || "" } : null);

/** Compact player for a payload. */
export const playerSnap = (p) =>
  p ? { id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, value: p.value, wage: p.wage } : null;

/** Compact staff member / candidate for a payload (enough to draw the card). */
export const staffSnap = (m) =>
  m
    ? {
        id: m.id,
        role: m.role,
        name: m.name,
        rating: m.rating,
        stars: m.stars,
        wage: m.wage,
        contract: m.contract,
        age: m.age,
        character: m.character,
        wants: m.wants,
        idealContract: m.idealContract,
        sub: m.sub,
        flavour: m.flavour,
        background: m.background,
        morale: m.morale,
      }
    : null;

/** Compact sponsor deal for a payload: who, which space, what it pays, how long. */
export const sponsorSnap = (d, slotName) =>
  d
    ? {
        id: d.id,
        name: d.name,
        color: d.color || "",
        slot: d.slot,
        slotName: slotName || d.slotName || d.slot || "",
        pay: d.pay,
        amount: d.amount || 0,
        upfront: !!d.upfront,
        upfrontTotal: d.upfrontTotal || 0,
        totalValue: d.totalValue || 0,
        seasons: d.seasons || d.seasonsLeft || 1,
        signingBonus: d.signingBonus || 0,
      }
    : null;

const findTeam = (state, id) => {
  if (id == null) return null;
  const t = (state?.teams || []).find((x) => String(x.id) === String(id));
  if (t) return t;
  const e = (state?.euroTeams || []).find((x) => String(x.id) === String(id));
  if (e) return e;
  const w = state?.world?.teams?.[String(id)];
  return w ? { id, name: w.name, teamColor: w.color, teamLogoUrl: w.logo } : null;
};
const snapId = (state, id) => teamSnap(findTeam(state, id)) || { id, name: "Unknown", color: "", logo: "" };

/** Youth intake: the three to watch (highest potential) and the whole list. */
export function academyIntakeData(players, season) {
  const list = (players || []).filter(Boolean);
  const pot = (p) => p.academyPotential ?? p.potential ?? p.overall ?? 0;
  const top = [...list].sort((a, b) => pot(b) - pot(a) || (b.talent || 0) - (a.talent || 0)).slice(0, 3);
  return {
    kind: "academyIntake",
    season,
    count: list.length,
    prospects: top.map((p) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, potential: pot(p), talent: p.talent ?? null, skills: p.skills ?? null, workEthic: p.workEthic ?? null })),
    all: list.map((p) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall })),
  };
}

/** A cup round draw (or the result that led to it) for the manager's club. */
export function cupDrawData(state, { cupName, roundName, week, matches = [], byes = [], tvMatchId = null, notes = [], result = null }) {
  const ties = matches.map((m) => ({
    home: snapId(state, m.homeTeam),
    away: snapId(state, m.awayTeam),
    mine: m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam,
    tv: tvMatchId != null && m.id === tvMatchId,
  }));
  // The manager's tie first, then the rest as drawn
  ties.sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
  return {
    kind: "cupDraw",
    cup: cupName,
    round: roundName,
    week: week ?? null,
    ties,
    byes: (byes || []).map((id) => snapId(state, id)),
    myBye: (byes || []).includes(state.playerTeam),
    notes: notes.filter(Boolean),
    result,
  };
}

/** A finished cup tie of the manager's, for draw/result mail. */
export function cupResultData(state, m, winnerId, score) {
  if (!m) return null;
  const opp = m.homeTeam === state.playerTeam ? m.awayTeam : m.homeTeam;
  return { opp: snapId(state, opp), won: winnerId === state.playerTeam, score: score || "", round: m.round || "" };
}

/** Cup final. */
export function cupFinalData(state, { cupName, winnerId, runnerUpId, score, notes = [] }) {
  return { kind: "cupFinal", cup: cupName, winner: snapId(state, winnerId), runnerUp: runnerUpId != null ? snapId(state, runnerUpId) : null, score: score || "", mine: winnerId === state.playerTeam, notes: notes.filter(Boolean) };
}

const awardEntry = (e) => ({ playerId: e.playerId, name: e.name, position: e.position, age: e.age, teamId: e.teamId, teamName: e.teamName, teamColor: e.teamColor, teamLogoUrl: e.teamLogoUrl, display: e.display, league: e.league });

/** End-of-season awards: top three of every award, and the manager's nominees. */
export function awardsData(record, lines = [], bonus = 0, playerTeam = null) {
  const awards = {};
  Object.entries(record?.awards || {}).forEach(([k, list]) => (awards[k] = (list || []).slice(0, 3).map(awardEntry)));
  return { kind: "awards", season: record?.season, league: record?.leagueName, awards, mine: (lines || []).map((l) => ({ key: l.key, rank: l.rank, name: l.name, amount: l.amount })), bonus, playerTeam };
}

/** Objectives review. */
export function objectivesData(season, evaluated = [], paid = 0) {
  return {
    kind: "objectives",
    season,
    paid,
    items: evaluated.map((o) => ({ label: o.label, main: !!o.main, achieved: !!o.progress?.achieved, display: o.progress?.display || "", payout: o.progress?.achieved ? o.progress.payout || 0 : 0 })),
  };
}

/**
 * Team of the Week: all eleven, with each player's match line (opponent,
 * score, goals, assists, clean sheet) read from the round's matches.
 */
export function totwData(totw, matches = [], state) {
  if (!totw?.entries?.length) return null;
  const byId = new Map((matches || []).map((m) => [String(m.id), m]));
  const entries = totw.entries.map((e) => {
    const m = byId.get(String(e.matchId));
    let line = null;
    if (m) {
      const home = m.homeTeam === e.teamId;
      const oppId = home ? m.awayTeam : m.homeTeam;
      const ev = m.events || [];
      const forMe = (x) => String(x.playerId) === String(e.playerId);
      const goals = ev.filter((x) => x.type === "goal" && forMe(x)).length;
      const assists = ev.filter((x) => (x.type === "goal" && String(x.assistId) === String(e.playerId)) || (x.type === "assist" && forMe(x))).length;
      const conceded = home ? m.awayScore : m.homeScore;
      line = {
        opp: snapId(state, oppId),
        home,
        gf: home ? m.homeScore : m.awayScore,
        ga: conceded,
        goals,
        assists,
        cleanSheet: conceded === 0 && (e.position === "GK" || e.position === "DEF"),
        cup: !!m.isCup,
      };
    }
    return {
      playerId: e.playerId,
      name: e.playerName,
      position: e.position,
      rating: Math.round(Number(e.rating) * 10) / 10,
      team: snapId(state, e.teamId),
      mine: e.teamId === state?.playerTeam,
      line,
    };
  });
  return { kind: "totw", week: totw.week, formation: totw.formation, entries };
}

/** Training report. */
export function trainingData(report, team) {
  const pos = (name) => (team?.players || []).find((p) => p.name === name);
  return {
    kind: "training",
    improved: (report?.improved || []).map((x) => ({ id: pos(x.name)?.id, name: x.name, position: pos(x.name)?.position, overall: x.overall, attr: x.attr, amount: x.amount })),
    injured: (report?.injured || []).map((x) => ({ id: pos(x.name)?.id, name: x.name, position: pos(x.name)?.position, weeks: x.weeks })),
  };
}

/** Season review. */
export function seasonReviewData(record, entry, extra = {}) {
  return {
    kind: "seasonReview",
    season: record?.season,
    position: record?.position,
    points: record?.points,
    league: record?.league,
    competition: record?.competition,
    prize: record?.prize || 0,
    move: record?.move || null,
    played: entry?.played,
    won: entry?.won,
    drawn: entry?.drawn,
    lost: entry?.lost,
    gf: entry?.goalsFor,
    ga: entry?.goalsAgainst,
    ...extra,
  };
}

// ── Old mail: rebuild a payload from the save where possible ─────────────────

function awardsFromHistory(mail, state) {
  const season = Number((String(mail.id).match(/^mail_awards_(\d+)_/) || [])[1]) || (mail.season || 1) - 1;
  const rec = (state?.awardsHistory || []).find((r) => r.season === season);
  if (!rec) return null;
  const mine = [];
  Object.entries(rec.awards || {}).forEach(([k, list]) => (list || []).forEach((e, i) => e.teamId === state.playerTeam && mine.push({ key: k, rank: i + 1, name: e.name })));
  return awardsData(rec, mine, 0, state.playerTeam);
}

function cupDrawFromState(mail, state) {
  const mm = String(mail.id).match(/^mail_(l?)cupdraw_(\d+)_(\d+)/);
  const cup = mm && (mm[1] ? state?.leagueCup : state?.cup);
  if (!cup || Number(mm[2]) !== cup.season) return null;
  const r = (cup.rounds || [])[Number(mm[3])];
  if (!r?.drawn) return null;
  const ms = (r.matchIds || []).map((id) => (state.matches || []).find((m) => m.id === id)).filter(Boolean);
  if (!ms.length) return null;
  return cupDrawData(state, { cupName: cup.name, roundName: r.name, week: r.week, matches: ms, byes: r.byes || [], tvMatchId: r.tvMatchId });
}

function totwFromState(mail, state) {
  const wk = Number((String(mail.subject || "").match(/Week (\d+)/) || [])[1]);
  if (!state?.totw || !wk || state.totw.week !== wk || mail.season !== state.currentSeason) return null;
  return totwData(state.totw, state.matches, state);
}

function academyFromState(mail, state) {
  if (!/academy/i.test(mail.subject || "") || /Graduation/i.test(mail.subject || "")) return null;
  const team = (state?.teams || []).find((t) => t.id === state.playerTeam);
  const body = String(mail.body || "");
  const named = (team?.academyPlayers || []).filter((p) => p.name && body.includes(p.name));
  return named.length ? academyIntakeData(named, mail.season) : null;
}

function transferFromHistory(mail, state) {
  if (mail.playerId == null) return null;
  const h = [...(state?.transferHistory || [])]
    .reverse()
    .find((x) => String(x.playerId) === String(mail.playerId) && (x.season == null || x.season === mail.season) && x.type !== "AI");
  if (!h) return null;
  const from = h.fromTeamId != null ? snapId(state, h.fromTeamId) : { name: h.fromTeam || "Unknown" };
  const to = h.toTeamId != null ? snapId(state, h.toTeamId) : { name: h.toTeam || "Free agent" };
  if (h.fromTeam && from.name === "Unknown") from.name = h.fromTeam;
  if (h.toTeam && to.name === "Unknown") to.name = h.toTeam;
  return {
    kind: h.loan ? "loanIn" : "transfer",
    direction: String(h.toTeamId) === String(state.playerTeam) ? "in" : "out",
    playerId: h.playerId,
    player: { id: h.playerId, name: h.playerName, position: h.position, age: h.age, overall: h.overall },
    fee: h.amount || 0,
    from,
    to,
    ...(h.loan ? { until: null } : {}),
  };
}

// "Name (Label), Name (Label) ..." at the start of an old staff/sponsor mail
function namedList(body) {
  const head = String(body || "").split(/ (?:left the club|ended|reached the end)/)[0];
  const out = [];
  for (const m of head.matchAll(/([^,()]+?) \(([^)]+)\)/g)) out.push({ name: m[1].trim(), label: m[2].trim() });
  return out;
}

/** Old "staff contracts ended" mail: the names and roles, no decisions to make. */
function staffExpiredFromText(mail, state) {
  const list = namedList(mail.body);
  if (!list.length) return null;
  return {
    kind: "staffExpired",
    legacy: true,
    decisions: {},
    staff: list.map((x, i) => ({ id: `legacy_${i}`, name: x.name, roleName: x.label })),
  };
}

/** Old "sponsorship deals expired" mail: the firms and the spaces they had. */
function sponsorExpiredFromText(mail) {
  const list = namedList(mail.body);
  return list.length ? { kind: "sponsorExpired", sponsors: list.map((x, i) => ({ id: `legacy_${i}`, name: x.name, slotName: x.label })) } : null;
}

/** Old interview report: the candidate, if still on the shortlist. */
function interviewFromState(mail, state) {
  const id = mail.link?.params?.candidateId;
  const c = id != null ? (state?.staffMarket || []).find((x) => x.id === id) : null;
  return c ? { kind: "staffInterview", candidateId: c.id, candidate: staffSnap(c) } : null;
}

/**
 * The payload for a mail: the stored one, else one rebuilt from the save.
 * Returns null when the mail is text only.
 */
export function dataForMail(mail, state) {
  if (!mail) return null;
  if (mail.data?.kind) return mail.data;
  try {
    const id = String(mail.id || "");
    if (mail.type === "award" || /^mail_awards_/.test(id)) return awardsFromHistory(mail, state);
    if (/^mail_l?cupdraw_/.test(id)) return cupDrawFromState(mail, state);
    if (mail.type === "totw" && /Team of the Week/i.test(mail.subject || "")) return totwFromState(mail, state);
    if (mail.type === "academy") return academyFromState(mail, state);
    if (mail.type === "transfer" && /^(Transfer Complete|Player Sold)/.test(mail.subject || "")) return transferFromHistory(mail, state);
    if (/^mail_staff_left_/.test(id)) return staffExpiredFromText(mail, state);
    if (/^mail_sponsor_expired_/.test(id)) return sponsorExpiredFromText(mail);
    if (/^mail_interview_/.test(id)) return interviewFromState(mail, state);
    if (/^mail_season_/.test(id)) {
      const season = Number((id.match(/^mail_season_(\d+)_/) || [])[1]);
      const rec = (state?.seasonHistory || []).find((r) => r.season === season);
      return rec ? seasonReviewData(rec, null) : null;
    }
    if (mail.type === "objective" && state?.lastSeasonReview && state.lastSeasonReview.season === (mail.season || 0) - 1) {
      const r = state.lastSeasonReview;
      return { kind: "objectives", season: r.season, paid: (r.objectives || []).reduce((s, o) => s + (o.payout || 0), 0), items: r.objectives || [] };
    }
  } catch (e) {
    return null;
  }
  return null;
}

/**
 * Players and clubs a text-only mail talks about, for a "mentioned" strip:
 * names of the manager's players and of league clubs found in the text.
 */
export function mentionsForMail(mail, state, max = 4) {
  if (!mail || !state) return { players: [], teams: [] };
  const text = `${mail.subject || ""}\n${mail.body || ""}`;
  const me = (state.teams || []).find((t) => t.id === state.playerTeam);
  const players = [];
  for (const p of me?.players || []) {
    if (p.name && p.name.length > 3 && text.includes(p.name)) players.push(p);
    if (players.length >= max) break;
  }
  const teams = [];
  for (const t of state.teams || []) {
    if (t.id === state.playerTeam || !t.name || t.name.length < 4) continue;
    if (text.includes(t.name)) teams.push(t);
    if (teams.length >= max) break;
  }
  return { players, teams };
}

/**
 * One short line for the inbox list. Mail with a rich view gets a summary of
 * what it holds instead of the first lines of prose.
 */
export function mailPreview(mail) {
  const d = mail?.data;
  const body = String(mail?.body || "").replace(/\s+/g, " ").trim();
  if (!d?.kind) return body;
  const names = (xs, n = 3) => {
    const list = (xs || []).map((x) => x?.name).filter(Boolean);
    return list.slice(0, n).join(", ") + (list.length > n ? ` +${list.length - n}` : "");
  };
  switch (d.kind) {
    case "staffExpired": {
      const left = (d.staff || []).filter((m) => !d.decisions?.[String(m?.id ?? m?.name ?? "")]).length;
      return `${names(d.staff)}${left && !d.legacy ? ` · ${left} to decide` : ""}`;
    }
    case "sponsorExpired":
      return `Ended: ${names(d.sponsors)}`;
    case "sponsorSigned": {
      const x = (d.sponsors || [])[0] || {};
      return [x.name, x.slotName, d.auto && d.by ? `via ${d.by}` : null].filter(Boolean).join(" · ");
    }
    case "staffInterview": {
      const c = d.candidate || {};
      return [c.name, c.stars != null ? `${c.stars}★` : null, "interviewed"].filter(Boolean).join(" · ");
    }
    case "staffJoined":
      return d.member?.name ? `${d.member.name} joins the staff` : body;
    default:
      return body;
  }
}
