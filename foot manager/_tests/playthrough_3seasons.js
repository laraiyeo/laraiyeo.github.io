// Playthrough: a scripted "good manager" plays 3 full seasons in three careers
// through the real reducer and checks invariants after every action / week.
//   (a) a mid-table real club in the Premier League (world career)
//   (b) a created custom club in the lowest English league
//   (c) a big club that plays in Europe
// Every week it picks a lineup/tactics, trains, answers mail, resolves events,
// handles loans, sponsors, staff, budgets, ticketing, building, scouting,
// friendlies, the academy and the transfer market (buy, sell, loan in/out).
// Anomalies are collected (not thrown) and printed; real invariant violations
// make the run exit non-zero. PLAYTHROUGH_FULL=1 adds a 4th career + more checks.
const path = require("path");
const Module = require("module");
const h = require("./h");
const { req, q } = h;

// ── Determinism: seeded Math.random for the whole run ──
const SEED = Number(process.env.PLAYTHROUGH_SEED || 20261218);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
Math.random = mulberry(SEED);
// Ids and a few hashes use Date.now(): a fake clock makes the run repeatable
const realNow = Date.now;
let fakeNow = Date.UTC(2026, 0, 1);
Date.now = () => (fakeNow += 7);
const FULL = !!process.env.PLAYTHROUGH_FULL;
// Extension points for other playthroughs (playthrough_wonderkid.js): per-career hooks and players never sold / loaned out
let HOOKS = {};
// The manager may hold money back (hooks.spendOk(state, amount, kind) → false: not now)
const spendOk = (s, amount, kind) => !HOOKS.spendOk || HOOKS.spendOk(s, amount, kind) !== false;
const PROTECT = new Set();

// ── The database module (worldFlow.js imports it) answers from sql.js ──
const TEAM_COLS = "team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count";
const dbStub = {
  getAllTeams: () => q(`SELECT ${TEAM_COLS} FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? q(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).filter(Number.isFinite).join(",") || -1})`) : []),
  getTransferMarketPlayers: () => [],
  getPlayersByIds: (ids) => (ids?.length ? q(`SELECT * FROM players WHERE player_id IN (${ids.map(Number).filter(Number.isFinite).join(",") || -1})`) : []),
  getPlayersByNationalities: (n, k) => {
    const sql = req("src/utils/tournamentSql.js").nationalityPlayersSql(n, k);
    return sql ? q(sql) : [];
  },
  initDatabase: async () => true,
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/utils[\\/]database$/.test(request) || request === "./database") return dbStub;
  return origLoad.call(this, request, ...rest);
};

// ── Quiet reducer logs; swallowed errors (console.warn/error in catch blocks) become anomalies ──
const realLog = console.log;
const out = (...a) => realLog(...a);
let ctx = { career: "-", season: 0, week: 0, action: "-" };
const anomalies = [];
const counts = new Map();
function anomaly(kind, msg, severe = false) {
  const key = `${ctx.career}|${kind}|${msg}`.slice(0, 220);
  const n = (counts.get(key) || 0) + 1;
  counts.set(key, n);
  if (n === 1) anomalies.push({ ...ctx, kind, msg, severe, key });
}
console.log = () => {};
console.info = () => {};
console.warn = (...a) => anomaly("warn", a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" | ") : x && typeof x === "object" ? JSON.stringify(x, (k, v) => (k === "events" || k === "commentary" ? undefined : v)).slice(0, 220) : String(x))).join(" ").slice(0, 300), true);
console.error = (...a) => anomaly("error", a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" | ") : x && typeof x === "object" ? JSON.stringify(x, (k, v) => (k === "events" || k === "commentary" ? undefined : v)).slice(0, 220) : String(x))).join(" ").slice(0, 300), true);

const gs = req("src/utils/gameState.js");
const A = gs.gameActions;
const E = req("src/engine/liveMatchEngine.js");
const WF = req("src/utils/weekFlow.js");
const F = req("src/utils/formations.js");
const SC = req("src/utils/scouting.js");
const L = req("src/utils/loans.js");
const SM = req("src/utils/scoutMissions.js");
const FR = req("src/utils/friendlies.js");
const DY = req("src/utils/dynamics.js");
const GB = req("src/utils/groundBuilder.js");
const BU = req("src/utils/budgets.js");
const AC = req("src/utils/academy.js");
const CON = req("src/utils/construction.js");
const WFL = req("src/utils/worldFlow.js");
const W = req("src/utils/world.js");
const D = req("src/data/worldLeagues.js");
const ST = req("src/utils/standings.js");
const { aiTransferWindowOpen } = (() => { try { return req("src/utils/aiTransfers.js"); } catch { return {}; } })();

const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const fmtM = (n) => (n == null || !Number.isFinite(n) ? String(n) : `${(n / 1e6).toFixed(1)}M`);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sid = (x) => String(x);

// ─────────────────────────────────────────────────────────────────────────────
// Dispatch with checks
// ─────────────────────────────────────────────────────────────────────────────
const actionStats = new Map(); // type → { n, changed, ms }
// Ledger: every money move on the manager's club must have a finance entry.
// Tracked across every dispatch; checked after each top-level step / UI action.
const ledger = { team: null, base: 0, sum: 0, seen: new Set(), drift: 0, recent: [], byType: {}, desc: {} };
const finKey = (f) => `${f.id}|${f.amount}|${f.description}`;
function trackLedger(s) {
  const me = mine(s);
  if (!me) return;
  if (ledger.team !== me.id) {
    ledger.team = me.id; ledger.base = me.budget; ledger.sum = 0; ledger.drift = 0;
    ledger.seen = new Set((s.finances || []).map(finKey));
    return;
  }
  for (const f of s.finances || []) {
    const k = finKey(f);
    if (ledger.seen.has(k)) continue;
    ledger.seen.add(k);
    if (!Number.isFinite(f.amount)) { anomaly("ledger", `non-finite ledger amount (${f.type} ${f.description})`, true); continue; }
    if (f.balance != null && !Number.isFinite(f.balance)) anomaly("ledger", `non-finite ledger balance (${f.type})`, true);
    ledger.sum += f.amount;
    const bucket = (ledger.byType[s.currentSeason] ||= {});
    bucket[f.type] = (bucket[f.type] || 0) + f.amount;
    if (process.env.PLAYTHROUGH_LEDGER) { const d = (ledger.desc[`${s.currentSeason}|${f.type}|${String(f.description || "").replace(/[\d.,$]+[MK]?/g, "#").slice(0, 60)}`] ||= { n: 0, sum: 0 }); d.n++; d.sum += f.amount; }
  }
}
function checkDrift(s, label) {
  const me = mine(s);
  if (!me || ledger.team !== me.id) return;
  const drift = me.budget - (ledger.base + ledger.sum);
  if (Math.abs(drift - ledger.drift) > 2) {
    anomaly("ledger", `${label}: budget moved ${fmtM(drift - ledger.drift)} with no ledger entry (after ${ledger.recent.slice(-4).join(", ")})`, true);
    ledger.drift = drift;
  }
  ledger.recent = [];
}
let uaDepth = 0;
function dispatch(s, action, { label, expectChange = false } = {}) {
  ctx.action = label || action.type;
  const t0 = performance.now();
  let next;
  try {
    next = gs.gameReducer(s, action);
  } catch (e) {
    anomaly("throw", `${action.type}: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true);
    return s;
  }
  const ms = performance.now() - t0;
  const st = actionStats.get(action.type) || { n: 0, changed: 0, ms: 0, max: 0 };
  st.n++; st.ms += ms; st.max = Math.max(st.max, ms);
  if (next !== s) st.changed++;
  actionStats.set(action.type, st);
  if (!next || !next.teams) { anomaly("state", `${action.type} returned no state`, true); return s; }
  if (expectChange && next === s) anomaly("noop", `${label || action.type} had no effect`);
  if (ms > 1500) anomaly("perf", `${action.type} took ${ms.toFixed(0)} ms`);
  ledger.recent.push(label || action.type);
  trackLedger(next);
  if (!uaDepth) checkDrift(next, label || action.type);
  return next;
}
// A UI-style "user action": several dispatches whose money must match the ledger
function userAction(s, label, fn) {
  let next;
  uaDepth++;
  try {
    next = fn(s);
  } catch (e) {
    anomaly("throw", `${label}: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true);
    next = s;
  } finally {
    uaDepth--;
  }
  if (!next) return s;
  if (!uaDepth) checkDrift(next, label);
  return next;
}
const checkLedger = () => {};

// ─────────────────────────────────────────────────────────────────────────────
// Invariants
// ─────────────────────────────────────────────────────────────────────────────
const NUM_FIELDS = ["overall", "age", "value", "wage", "fitness", "morale", "potential", "contract"];
const traceGk = new Map();
function checkState(s, where) {
  ctx.action = where;
  if (process.env.PLAYTHROUGH_TRACE) for (const t of s.teams.filter((x) => x.name.includes(process.env.PLAYTHROUGH_TRACE))) {
    const g = t.players.filter((p) => p.position === "GK").map((p) => `${p.name}(${p.age},${p.overall}${p.retiring ? ",ret" : ""})`).join(" ");
    if (traceGk.get(t.id) !== g) { out(`  trace ${ctx.career} ${where} ${t.name} ${t.players.length}p GKs: ${g}`); traceGk.set(t.id, g); }
  }
  const me = mine(s);
  if (!me) { anomaly("state", "manager's club missing", true); return; }
  if (!Number.isFinite(me.budget)) anomaly("money", `club budget not finite: ${me.budget}`, true);
  if (s.managerTrust != null && !(s.managerTrust >= 0 && s.managerTrust <= 100)) anomaly("trust", `managerTrust out of range: ${s.managerTrust}`, true);
  // Players: numbers, ids unique across clubs
  const seen = new Map();
  for (const t of s.teams) {
    if (!Array.isArray(t.players)) { anomaly("squad", `${t.name} has no players array`, true); continue; }
    if (t.budget != null && !Number.isFinite(t.budget)) anomaly("money", `${t.name} budget not finite`, true);
    for (const p of t.players) {
      if (p.id == null) { anomaly("player", `${t.name}: player without id (${p.name})`, true); continue; }
      const k = sid(p.id);
      if (seen.has(k) && !t.guest && !seen.get(k).guest) anomaly("dup", `player ${p.name} (${k}) in ${seen.get(k).name} and ${t.name}`, true);
      if (!seen.has(k)) seen.set(k, t);
      for (const f of NUM_FIELDS) {
        const v = p[f];
        if (v === undefined && (f === "overall" || f === "age")) anomaly("player", `${t.name}: ${p.name} ${f} undefined`, true);
        else if (v != null && typeof v === "number" && !Number.isFinite(v)) anomaly("player", `${t.name}: ${p.name} ${f}=${v}`, true);
      }
      if (p.overall > 99 || p.overall < 20) anomaly("player", `${t.name}: ${p.name} overall ${p.overall}`, true);
      if (p.age > 45 || p.age < 14) anomaly("player", `${t.name}: ${p.name} age ${p.age}`);
      if (p.potential != null && p.potential < p.overall - 0) anomaly("player", `${t.name}: ${p.name} potential ${p.potential} < overall ${p.overall}`);
      if (t.id === s.playerTeam && sid(p.teamId) !== sid(s.playerTeam) && !p.isLoan) anomaly("player", `own player ${p.name} teamId ${p.teamId}`);
    }
    if (!t.guest) {
      const n = t.players.length;
      const gks = t.players.filter((p) => p.position === "GK" && !p.loanedOut).length;
      if (n < 16) anomaly("squad", `${t.name} squad of ${n}`, t.id === s.playerTeam ? false : n < 13);
      if (n > 40) anomaly("squad", `${t.name} squad of ${n}`);
      if (gks < 1) anomaly("squad", `${t.name} has no goalkeeper`, true);
      else if (gks < 2 && t.id !== s.playerTeam) anomaly("squad", `${t.name} has only ${gks} goalkeeper`);
    }
  }
  // Standings vs results
  const league = s.league || [];
  for (const r of league) {
    for (const f of ["played", "won", "drawn", "lost", "goalsFor", "goalsAgainst", "points"]) if (!Number.isFinite(r[f])) anomaly("table", `${r.name} ${f}=${r[f]}`, true);
    if (r.won + r.drawn + r.lost !== r.played) anomaly("table", `${r.name}: W+D+L != P (${r.won}+${r.drawn}+${r.lost} vs ${r.played})`, true);
    if (r.won * 3 + r.drawn !== r.points - (r.deduction || 0) && r.won * 3 + r.drawn !== r.points) anomaly("table", `${r.name}: points ${r.points} != 3W+D (${r.won * 3 + r.drawn})`, true);
  }
  const lg = s.matches.filter((m) => !m.isCup && !m.isFriendly && !m.isEuro && !m.isPlayoff && m.played && (m.season == null || m.season === s.currentSeason));
  const agg = new Map();
  const add = (id, gf, ga) => { const a = agg.get(id) || { p: 0, gf: 0, ga: 0, pts: 0 }; a.p++; a.gf += gf; a.ga += ga; a.pts += gf > ga ? 3 : gf === ga ? 1 : 0; agg.set(id, a); };
  for (const m of lg) { add(m.homeTeam, m.homeScore, m.awayScore); add(m.awayTeam, m.awayScore, m.homeScore); }
  for (const r of league) {
    const a = agg.get(r.teamId) || { p: 0, gf: 0, ga: 0, pts: 0 };
    if (a.p !== r.played || a.gf !== r.goalsFor || a.ga !== r.goalsAgainst) anomaly("table", `${r.name}: table P${r.played} ${r.goalsFor}-${r.goalsAgainst} vs results P${a.p} ${a.gf}-${a.ga}`, true);
  }
  // Mailbox sanity
  for (const m of (s.mailbox || []).slice(0, 30)) {
    if (!m.subject || /undefined|NaN|\[object Object\]/.test(`${m.subject} ${m.body || ""}`)) anomaly("mail", `bad mail text: "${m.subject}" ${String(m.body || "").match(/.{0,40}(undefined|NaN|\[object Object\]).{0,40}/)?.[0] || ""}`, true);
  }
  // Attendance ≤ capacity
  const cap = s.stadium?.capacity;
  for (const a of (s.fans?.attendance || []).slice(-3)) {
    if (!Number.isFinite(a.attendance)) anomaly("attendance", `attendance not finite: ${a.attendance}`, true);
    else if (cap && a.attendance > (a.capacity || cap) + 1) anomaly("attendance", `attendance ${a.attendance} > capacity ${a.capacity || cap}`, true);
  }
  // Finances
  for (const f of (s.finances || []).slice(0, 20)) if (!Number.isFinite(f.amount)) anomaly("ledger", `finance entry not finite: ${f.type} ${f.description}`, true);
}

// ─────────────────────────────────────────────────────────────────────────────
// Manager behaviour
// ─────────────────────────────────────────────────────────────────────────────
const strength = (t) => avg([...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 14).map((p) => p.overall));

let SABOTAGE = false;
function pickTeam(s, match) {
  const me = mine(s);
  const avail = me.players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  // A hopeless manager (career D, before the sack): the worst XI in the wrong places
  const best = SABOTAGE && !s.sackedHistory?.length && !s._sackedOnce
    ? { formation: "3-3-4", xi: F.autoPickXI(avail, "3-3-4", { score: (p, slot) => -F.positionRating(p, slot.role) }) }
    : F.autoPickFormation(avail, me.tacticFamiliarity || {});
  if (!best) return s;
  const xiIds = best.xi.map((e) => e.player?.id).filter(Boolean);
  const bench = F.pickBench(avail, xiIds, 9).map((p) => p.id);
  const lineup = { formation: best.formation, slots: best.xi.map((e) => ({ playerId: e.player?.id ?? null })), substitutes: bench };
  s = dispatch(s, { type: A.UPDATE_LINEUP, payload: { teamId: s.playerTeam, lineup, formation: best.formation } });
  // Tactics by the opponent's strength
  const oppId = match.homeTeam === s.playerTeam ? match.awayTeam : match.homeTeam;
  const opp = s.teams.find((t) => t.id === oppId);
  const gap = strength(me) - strength(opp);
  const mentality = gap > 4 ? "attacking" : gap < -4 ? "defensive" : "balanced";
  const captain = [...avail].sort((a, b) => b.overall - a.overall)[0]?.id;
  s = dispatch(s, { type: A.UPDATE_TACTICS, payload: { teamId: s.playerTeam, mentality, captain, penaltyTaker: captain, autoSub: true } });
  // Press conference when one is due
  try {
    if (DY.pressDue(s, match)) {
      const qs = DY.buildPressConference(s, match);
      s = dispatch(s, { type: A.PRESS_CONFERENCE, payload: { matchId: match.id, answers: qs.map((x) => ({ id: x.id, i: 0 })), underdog: gap < 0 } });
    }
  } catch (e) { anomaly("throw", `press conference: ${e.message}`, true); }
  return s;
}

function setTraining(s) {
  const me = mine(s);
  const fit = avg(me.players.map((p) => p.fitness ?? 100));
  const intensity = fit < 75 ? "light" : fit > 90 ? "intense" : "normal";
  const foci = ["balanced", "attacking", "defending", "fitness", "tactical"];
  const focus = foci[(s.currentWeek + s.currentSeason) % foci.length];
  return dispatch(s, { type: A.SET_TRAINING, payload: { focus, intensity } });
}

// Answers mail with choices: the option that's best for the club (board trust first)
function bestChoice(choices) {
  const score = (c) => { const e = c.effect || {}; return (e.trust || 0) * 3 + (e.morale || 0) + (e.fans || 0) + (e.money || 0) / 1e6 + (e.academy || 0); };
  return [...choices].sort((a, b) => score(b) - score(a))[0];
}
// The choices the manager can actually pick: nothing that costs money the club doesn't have (money.js)
function openChoices(s, choices, kind) {
  const list = choices || [];
  const blocks = kind === "event"
    ? h.req("src/utils/randomEvents.js").eventChoiceBlocks(s, { choices: list })
    : h.req("src/utils/money.js").choiceBlocks(s, list, (c) => h.req("src/utils/letters.js").choiceCost(s, c));
  const open = list.filter((c, i) => !blocks[i]);
  return open.length ? open : list;
}
const mailStats = { subjects: new Map(), trustFromMail: {}, all: new Map() };
function answerMail(s, m) {
  const choice = (HOOKS.chooseMail && HOOKS.chooseMail(s, m)) || (m.choices?.length ? bestChoice(openChoices(s, m.choices, "mail")) : null);
  const key = String(m.subject || "").replace(/\d+/g, "#");
  mailStats.subjects.set(key, (mailStats.subjects.get(key) || 0) + 1);
  const t0 = s.managerTrust ?? 0;
  const res = userAction(s, `answer "${m.subject}"`, (x) => {
    let n = dispatch(x, { type: A.ANSWER_MAIL, payload: { id: m.id, answer: choice?.label || "OK" } }, { label: `ANSWER_MAIL ${m.subject}` });
    if (choice?.dispatch) n = dispatch(n, choice.dispatch, { label: `mail choice dispatch ${choice.dispatch.type}` });
    return n;
  });
  mailStats.trustFromMail[s.currentSeason] = (mailStats.trustFromMail[s.currentSeason] || 0) + ((res.managerTrust ?? 0) - t0);
  return res;
}

function respondLoanOffers(s) {
  const me = mine(s);
  for (const l of s.loansOut?.listings || s.loanListings || []) void l;
  // Offers live on the listings (loans.js); accept the best one for fringe players
  const listings = (s.loanList || s.loanListings || []).concat(s.loansOutListings || []);
  void listings; void me;
  return s;
}

// The weekly club admin: sponsors, staff, budgets, ticketing, building, scouting, friendlies
function clubAdmin(s, st) {
  const me = mine(s);
  // Sponsors: sign the best open offer in every empty slot
  for (const o of [...(s.sponsorOffers || [])].sort((a, b) => (b.amount || 0) - (a.amount || 0))) {
    if ((s.sponsors || []).some((x) => x.slot === o.slot)) continue;
    s = userAction(s, `sign sponsor ${o.slot}`, (x) => dispatch(x, { type: "SIGN_SPONSOR_OFFER", payload: { offerId: o.id } }));
    st.sponsors++;
  }
  // Staff: fill empty chairs with the best affordable candidate
  const roles = Object.keys(req("src/utils/clubSystems.js").STAFF_ROLES);
  if (s.currentWeek % 4 === 1) {
    for (const role of roles) {
      if (s.staff?.[role]) continue;
      const c = (s.staffMarket || []).filter((x) => x.role === role).sort((a, b) => b.rating - a.rating)[0];
      if (c && mine(s).budget > (c.wage || 0) * 60) {
        const before = s;
        s = userAction(s, `hire ${role}`, (x) => dispatch(x, { type: A.HIRE_STAFF, payload: { candidate: c } }));
        if (s !== before) st.hires++;
      }
    }
  }
  // Fire and replace the weakest staff member once a season when a much better one is on the market
  if (s.currentWeek === 3) {
    const weakest = roles.filter((r) => s.staff?.[r]).sort((a, b) => s.staff[a].rating - s.staff[b].rating)[0];
    const better = weakest && (s.staffMarket || []).filter((x) => x.role === weakest && x.rating > s.staff[weakest].rating + 10).sort((a, b) => b.rating - a.rating)[0];
    if (better) {
      s = userAction(s, `replace ${weakest}`, (x) => dispatch(dispatch(x, { type: A.FIRE_STAFF, payload: { role: weakest } }), { type: A.HIRE_STAFF, payload: { candidate: better } }));
      st.fires++;
    }
  }
  // Staff courses for the best member when rich
  if (s.currentWeek === 5 && me.budget > 20e6) {
    const role = roles.filter((r) => s.staff?.[r]).sort((a, b) => s.staff[b].rating - s.staff[a].rating)[0];
    if (role) s = userAction(s, "staff course", (x) => dispatch(x, { type: "STAFF_COURSE", payload: { role } }));
  }
  // Budgets: decent win bonus, generous youth when rich
  if (s.currentWeek === 2) {
    s = userAction(s, "budgets", (x) => {
      const preset = (k, i) => BU.BUDGETS[k].presets[Math.min(i, BU.BUDGETS[k].presets.length - 1)].id;
      let n = dispatch(x, { type: "SET_BUDGET", payload: { key: "winBonus", preset: preset("winBonus", 1) } });
      for (const k of BU.BUDGET_KEYS) if (k !== "winBonus") n = dispatch(n, { type: "SET_BUDGET", payload: { key: k, preset: preset(k, mine(n).budget > 30e6 ? 2 : 1) } });
      return n;
    });
  }
  // Ticketing: try a manual price for a few weeks, then back to auto
  if (s.currentWeek === 6) s = dispatch(s, { type: A.SET_TICKETING, payload: { mode: "manual", price: Math.max(5, Math.round((s.ticketing?.price || 40) * 1.1)) } });
  if (s.currentWeek === 12) s = dispatch(s, { type: A.SET_TICKETING, payload: { mode: "auto", price: null } });
  // Building: one new building or upgrade per few weeks when funds allow
  if (s.currentWeek % 5 === 0 && s.ground?.plots) {
    const budget = mine(s).budget;
    const owned = s.ground.plots.filter((p) => p.owned && !p.building);
    const order = ["foodStand", "bar", "fanShop", "trainingGround", "youthAcademy", "medicalCentre", "hospitality", "scoutingNetwork", "commercialDept", "toilets"];
    let done = false;
    for (const type of order) {
      if (done || !GB.BUILDINGS[type]) continue;
      const plot = owned.find((p) => !GB.canBuild(s.ground, p.id, type));
      const cost = GB.buildCost(type);
      if (plot && budget > cost * 4 && spendOk(s, cost, "build")) {
        const before = s;
        s = userAction(s, `build ${type}`, (x) => dispatch(x, { type: "BUILD_ON_PLOT", payload: { plotId: plot.id, type } }));
        if (s !== before) { st.builds++; done = true; }
      }
    }
    if (!done) {
      const b = GB.groundBuildings(s.ground).find((x) => !x.building && !x.underConstruction && (x.level || 1) < (GB.BUILDINGS[x.type]?.maxLevel || 1) && budget > GB.upgradeCost(x.type, x.level || 1) * 4 && spendOk(s, GB.upgradeCost(x.type, x.level || 1), "upgrade"));
      if (b) { const before = s; s = userAction(s, `upgrade ${b.type}`, (x) => dispatch(x, { type: "UPGRADE_BUILDING", payload: { plotId: b.plotId } })); if (s !== before) st.upgrades++; }
    }
  }
  // Stadium: sold out → add rows to the smallest stand (builders, weeks of works)
  const lastGate = (s.fans?.attendance || []).slice(-1)[0];
  if (lastGate && s.currentWeek % 4 === 2 && lastGate.attendance >= lastGate.capacity * 0.97 && s.stadium?.stands) {
    const key = GB.STAND_KEYS.filter((k) => s.stadium.stands[k]).sort((a, b) => GB.standSeats(a, s.stadium.stands[a]) - GB.standSeats(b, s.stadium.stands[b]))[0];
    const cur = s.stadium.stands[key];
    if (cur) {
      const rows = [...(cur.rows || [10])];
      rows[0] = Math.min(GB.MAX_ROWS, (rows[0] || 10) + 4);
      const draft = { ...cur, rows };
      const qt = GB.quoteStand(s.stadium, key, draft);
      if (!qt.errors.length && qt.changes.length && qt.cost * 3 < mine(s).budget && spendOk(s, qt.cost, "stand")) {
        const before = s;
        s = userAction(s, `expand ${key} stand`, (x) => dispatch(x, { type: "START_STAND_JOB", payload: { stand: key, draft, builder: CON.BUILDERS[1].id } }));
        if (s !== before) st.stands++;
      }
    }
  }
  // Scouting: always a trip out
  if (!SM.activeMission(s) && mine(s).budget > 2e6) {
    const scope = SM.SCOPE_KEYS[(s.currentWeek + s.currentSeason) % 3];
    const pool = st.scoutPool ? SM.buildPool(s, st.scoutPool) : [];
    const before = s;
    s = userAction(s, `scout ${scope}`, (x) => dispatch(x, { type: "START_SCOUT_MISSION", payload: { scope, filters: { position: "ALL", maxAge: 23 }, pool } }));
    if (s !== before) st.scoutTrips++;
  }
  // Friendlies: book one with a free date in the next weeks (early in the season)
  if (s.currentWeek % 6 === 1 && s.currentWeek < 30) {
    try {
      const opps = FR.friendlyOpponents(s).slice(0, 8);
      for (const o of opps) {
        const d = FR.friendlyDates(s, o.id).find((x) => !x.full && x.week > s.currentWeek && x.week < s.currentWeek + 4);
        if (!d) continue;
        const before = s;
        s = userAction(s, "book friendly", (x) => dispatch(x, { type: A.SCHEDULE_FRIENDLY, payload: { oppId: o.id, week: d.week, day: d.day } }));
        if (s !== before) { st.friendlies++; break; }
      }
    } catch (e) { anomaly("throw", `friendlies: ${e.message}`, true); }
  }
  // Player talk with the unhappiest regular
  if (s.currentWeek % 3 === 0) {
    const sad = [...mine(s).players].filter((p) => (p.morale ?? 75) < 55 && DY.canTalk(s, p.id)).sort((a, b) => (a.morale ?? 75) - (b.morale ?? 75))[0];
    if (sad) { s = dispatch(s, { type: A.PLAYER_TALK, payload: { playerId: sad.id, talkId: "reassure" } }); s = dispatch(s, { type: A.DISMISS_TALK }); st.talks++; }
  }
  return s;
}

// Everything else a manager touches once a season, each checked against the ledger
const SS = req("src/utils/saveSystem.js");
const EV = req("src/utils/events.js");
const PI = req("src/utils/pitch.js");
function miscActions(s, st) {
  const wk = s.currentWeek;
  const tryIt = (label, action, { expect = false } = {}) => {
    const before = s;
    s = userAction(s, label, (x) => dispatch(x, action, { label }));
    st.misc[label] = (st.misc[label] || 0) + (s !== before ? 1 : 0);
    if (expect && s === before) anomaly("noop", `${label} had no effect`);
  };
  if (wk === 4) tryIt("TAKE_LOAN small", { type: "TAKE_LOAN", payload: { product: "small" } });
  if (wk === 30) { const l = (s.loans || [])[0]; if (l) tryIt("REPAY_LOAN", { type: "REPAY_LOAN", payload: { id: l.id } }); }
  if (wk === 7) {
    const ev = EV.EVENTS.find((e) => e.id === "boardLunch");
    for (let w = wk; w < wk + 4; w++) if (!EV.cantBook(s, ev.id, w)) { tryIt("BOOK_EVENT boardLunch", { type: "BOOK_EVENT", payload: { eventId: ev.id, week: w } }); break; }
  }
  if (wk === 8) {
    const kit = PI.PITCH_KIT.find((k) => !s.pitch?.kit?.[k.id]);
    if (kit && mine(s).budget > PI.kitPrice(s, kit.id) * 5) tryIt("BUY_PITCH_KIT", { type: "BUY_PITCH_KIT", payload: { kit: kit.id } });
  }
  if (wk === 9 && s.currentSeason === 1) tryIt("SET_STADIUM_NAME", { type: "SET_STADIUM_NAME", payload: { name: "The Playthrough Arena" } }, { expect: true });
  if (wk === 10) {
    const fr = s.matches.find((m) => m.isFriendly && !m.played && m.week > wk);
    if (fr) tryIt("CANCEL_FRIENDLY", { type: A.CANCEL_FRIENDLY, payload: { matchId: fr.id } }, { expect: true });
  }
  if (wk === 11 && SM.activeMission(s)) tryIt("CANCEL_SCOUT_MISSION", { type: "CANCEL_SCOUT_MISSION" }, { expect: true });
  if (wk === 12) {
    const p = [...mine(s).players].filter((x) => !x.isLoan && !x.loanedOut && x.age <= 23 && !L.loanListing(s, x.id) && !PROTECT.has(sid(x.id))).sort((a, b) => a.overall - b.overall)[0];
    if (p && L.canListForLoan(s, p).ok) {
      tryIt("LIST_FOR_LOAN", { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } }, { expect: true });
      tryIt("CANCEL_LOAN_LISTING", { type: L.loanActions.CANCEL_LOAN_LISTING, payload: { playerId: p.id } }, { expect: true });
    }
  }
  if (wk === 13 && (s.sponsors || []).length) {
    const worst = [...s.sponsors].sort((a, b) => (a.amount || 0) - (b.amount || 0))[0];
    if (mine(s).budget > 10e6) tryIt("END_SPONSOR", { type: "END_SPONSOR", payload: { slot: worst.slot } }, { expect: true });
  }
  if (wk === 14) {
    const role = Object.keys(s.staff || {}).find((r) => (s.staff[r]?.contract ?? 9) <= 1);
    if (role) tryIt("STAFF_RENEW", { type: "STAFF_RENEW", payload: { role, years: 2 } });
  }
  if (wk === 16) {
    // A new deal for the best player with two years or less left (contracts.js)
    const p = [...mine(s).players].filter((x) => !x.isLoan && (x.contract ?? 3) <= 2 && !x.retiring).sort((a, b) => b.overall - a.overall)[0];
    if (p) {
      const before = s;
      tryIt("RENEW_CONTRACT", { type: "RENEW_CONTRACT", payload: { playerId: p.id } });
      const after = mine(s).players.find((x) => x.id === p.id);
      if (s !== before && !(after.contract > p.contract && after.wage >= p.wage)) anomaly("contract", `renewal of ${p.name}: contract ${p.contract}→${after.contract}, wage ${p.wage}→${after.wage}`, true);
    }
  }
  if (wk === 17 && s.currentSeason === 2) tryIt("SWAP_OBJECTIVE", { type: A.SWAP_OBJECTIVE, payload: { index: 1, altIndex: 0 } });
  return s;
}

// Save → load round trip: nothing the game needs may be lost
function saveRoundTrip(s, where) {
  ctx.action = `save/load ${where}`;
  let back;
  try {
    back = SS.deserializeState(SS.serializeState(s));
  } catch (e) { anomaly("save", `serialize failed: ${e.message}`, true); return s; }
  if (!back) { anomaly("save", "deserialize returned nothing", true); return s; }
  const loaded = dispatch(s, { type: A.LOAD_GAME, payload: back }, { label: "LOAD_GAME" });
  const sig = (x) => JSON.stringify({ week: x.currentWeek, season: x.currentSeason, team: x.playerTeam, budget: mine(x)?.budget, squad: mine(x)?.players.map((p) => [p.id, p.overall, p.contract, p.wage]), table: x.league.map((r) => [r.teamId, r.points]), matches: x.matches.length, trust: x.managerTrust, staff: Object.keys(x.staff || {}).sort(), sponsors: (x.sponsors || []).length, free: (x.freeAgents || []).length });
  const a = sig(s), b = sig(loaded);
  if (a !== b) anomaly("save", `state differs after save/load at ${where}: ${a.slice(0, 80)} vs ${b.slice(0, 80)}`, true);
  const kb = SS.serializeState(s).reduce((t, x) => t + x.length, 0) / 512;
  return { s: loaded, kb };
}

// Academy: promote standouts, release no-hopers, lock the best
function academy(s, st) {
  const me = mine(s);
  const ac = me.academyPlayers || [];
  if (!ac.length) return s;
  const sorted = [...ac].sort((a, b) => (b.potential || 0) - (a.potential || 0));
  // Lock the top 3
  const lockIds = new Set(sorted.slice(0, 3).map((p) => p.id));
  if (ac.some((p) => !!p.locked !== lockIds.has(p.id))) {
    s = dispatch(s, { type: "UPDATE_ACADEMY", payload: { teamId: s.playerTeam, academyPlayers: ac.map((p) => ({ ...p, locked: lockIds.has(p.id) })) } });
  }
  // Promote anyone 17+ who's already as good as the squad's 18th man
  const depth = [...me.players].sort((a, b) => b.overall - a.overall)[17]?.overall ?? 0;
  const cand = sorted.find((p) => p.age >= 17 && p.overall >= depth && me.players.length < 28);
  if (cand) {
    s = userAction(s, "promote youth", (x) => {
      const t = mine(x);
      let n = dispatch(x, { type: "UPDATE_TEAM_PLAYERS", payload: { teamId: x.playerTeam, players: [...t.players, { ...cand, isAcademy: false, locked: false, teamId: x.playerTeam, teamName: t.name, teamHistory: [{ teamId: x.playerTeam, teamName: t.name, startSeason: x.currentSeason, startWeek: x.currentWeek }] }] } });
      n = dispatch(n, { type: "UPDATE_ACADEMY", payload: { teamId: x.playerTeam, academyPlayers: (mine(n).academyPlayers || []).filter((p) => p.id !== cand.id) } });
      return n;
    });
    st.promoted++;
  }
  // Release the worst prospects once a season
  if (s.currentWeek === 20) {
    const keep = (mine(s).academyPlayers || []).filter((p) => p.locked || (p.potential || 0) >= 62);
    if (keep.length < (mine(s).academyPlayers || []).length) {
      st.released += (mine(s).academyPlayers || []).length - keep.length;
      s = dispatch(s, { type: "UPDATE_ACADEMY", payload: { teamId: s.playerTeam, academyPlayers: keep } });
    }
  }
  return s;
}

// Transfers: sell surplus, buy the best affordable upgrade, loan in/out
function transfers(s, st) {
  const me = mine(s);
  const wk = s.currentWeek;
  const windowOpen = wk <= 6 || (wk >= 20 && wk <= 24);
  if (!windowOpen) return s;
  // ── Sell the worst surplus senior (UI flow: buyer gets him, we get the money) ──
  if (me.players.length > 26 && wk % 2 === 0) {
    const surplus = [...me.players].filter((p) => !p.isLoan && !p.loanedOut && p.position !== "GK" && !PROTECT.has(sid(p.id))).sort((a, b) => a.overall - b.overall)[0];
    if (surplus) {
      const buyers = s.teams.filter((t) => t.id !== s.playerTeam && !t.guest && t.players.length < 30);
      const buyer = buyers[Math.floor(Math.random() * buyers.length)];
      if (buyer) {
        const amount = Math.round(surplus.value * (0.6 + Math.random() * 0.4));
        s = userAction(s, `sell ${surplus.name}`, (x) => {
          const t = mine(x);
          let n = dispatch(x, { type: "UPDATE_TEAM_PLAYERS", payload: { teamId: x.playerTeam, players: t.players.filter((p) => p.id !== surplus.id) } });
          const b = n.teams.find((y) => y.id === buyer.id);
          n = dispatch(n, { type: "UPDATE_TEAM_PLAYERS", payload: { teamId: buyer.id, players: [...b.players.filter((p) => p.id !== surplus.id), { ...surplus, teamId: buyer.id, teamName: buyer.name, lastTransferSeason: x.currentSeason }] } });
          n = dispatch(n, { type: "UPDATE_TEAM_BUDGET", payload: { teamId: x.playerTeam, amount } });
          n = dispatch(n, { type: "ADD_FINANCE", payload: { id: `fin_sell_${surplus.id}_${Date.now()}`, type: "transfer_out", description: `Sold ${surplus.name}`, amount, balance: t.budget + amount, week: x.currentWeek, season: x.currentSeason, timestamp: Date.now() } });
          n = dispatch(n, { type: "ADD_TRANSFER_HISTORY", payload: { type: "OUT", playerName: surplus.name, playerId: surplus.id, fromTeam: t.name, fromTeamId: x.playerTeam, toTeam: buyer.name, toTeamId: buyer.id, amount, season: x.currentSeason, week: x.currentWeek } });
          return n;
        });
        st.sold++; st.soldFees += amount;
      }
    }
  }
  // ── Loan out a young fringe player ──
  if (wk === 3 || wk === 21) {
    const young = [...mine(s).players].filter((p) => p.age <= 21 && !p.isLoan && !p.loanedOut && !PROTECT.has(sid(p.id))).sort((a, b) => a.overall - b.overall)[0];
    if (young) {
      const chk = L.canListForLoan(s, young);
      if (chk.ok) { s = dispatch(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: young.id } }, { label: "LIST_FOR_LOAN", expectChange: true }); st.listed++; }
    }
  }
  // ── Buy: the best upgrade on the weakest line we can afford (from the league's clubs) ──
  if (wk % 2 === 1 && mine(s).players.length < 28) {
    const t = mine(s);
    const xi = F.autoPickFormation(t.players.filter((p) => !p.loanedOut), t.tacticFamiliarity || {}).xi.map((e) => e.player).filter(Boolean);
    const weakest = [...xi].sort((a, b) => a.overall - b.overall)[0];
    const budget = t.budget;
    const spend = budget * 0.45;
    const pool = s.teams.filter((x) => x.id !== s.playerTeam && !x.guest).flatMap((x) => x.players.map((p) => ({ ...p, teamId: x.id, teamName: x.name, teamColor: x.teamColor })));
    const target = pool
      .filter((p) => p.position === weakest?.position && p.overall >= (weakest?.overall || 0) + 3 && p.age <= 30 && !p.isLoan)
      .map((p) => ({ p, price: SC.askingPrice(p, s) }))
      .filter((x) => x.price <= spend && spendOk(s, x.price, "transfer"))
      .sort((a, b) => b.p.overall - a.p.overall || a.price - b.price)[0];
    if (target) {
      const { p, price } = target;
      s = userAction(s, `buy ${p.name}`, (x) => {
        let n = dispatch(x, { type: "BUY_PLAYER", payload: { playerId: p.id, player: p, fee: price } }, { label: "BUY_PLAYER", expectChange: true });
        n = dispatch(n, { type: "ADD_FINANCE", payload: { id: `fin_${p.id}_${Date.now()}`, type: "transfer_in", description: `Signed ${p.name}`, amount: -price, balance: mine(x).budget - price, week: x.currentWeek, season: x.currentSeason, timestamp: Date.now() } });
        return n;
      });
      st.bought++; st.boughtFees += price;
    }
    if (budget > 1e6 && L.loanedIn(s).length < L.MAX_LOANS_IN && wk === 5 && spendOk(s, 0, "loan")) {
      // ── Loan in instead ──
      const lp = pool.filter((p) => p.position === weakest?.position && p.overall >= (weakest?.overall || 0) + 2 && p.age <= 24).sort((a, b) => b.overall - a.overall)[0];
      if (lp) {
        const ask = L.loanAsk(lp, s, { length: "season", wageShare: 1 });
        if (ask.safeFee <= budget * 0.2) {
          const before = s;
          s = userAction(s, `loan in ${lp.name}`, (x) => dispatch(x, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: lp, fee: Math.round(ask.safeFee), wageShare: ask.wageShare, length: "season" } }));
          if (s !== before) st.loanedIn++;
        }
      }
    }
  }
  return s;
}

// Mail: answer every must-reply mail; take loan offers for listed players
function handleMail(s, st) {
  for (const m of WF.pendingReplies(s)) { s = answerMail(s, m); st.replies++; }
  // Loan-out offers arrive on the listing (loans.js); accept the first decent one
  const me = mine(s);
  for (const p of me.players) {
    const l = L.loanListing(s, p.id);
    const offer = l?.offers?.find((o) => !o.declined && !o.expired);
    if (offer) {
      const before = s;
      s = userAction(s, `accept loan offer ${p.name}`, (x) => dispatch(x, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: offer.id, accept: true } }));
      if (s !== before) st.loanedOut++;
    }
  }
  // Staff contracts that ran out: renew the good ones
  for (const m of (s.mailbox || []).filter((x) => x.data?.kind === "staffExpired" && !x.answered && x.season === s.currentSeason).slice(0, 3)) {
    for (const d of m.data.staff || m.data.members || []) {
      s = userAction(s, "staff expired decision", (x) => dispatch(x, { type: "STAFF_EXPIRED_DECISION", payload: { mailId: m.id, staffId: d.id || d.key, decision: (d.rating || 0) >= 50 ? "renew" : "release", raise: 0.05, years: 2 } }));
    }
  }
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// A week
// ─────────────────────────────────────────────────────────────────────────────
async function playWeek(s, st) {
  for (let guard = 0; guard < 80; guard++) {
    const a = WF.getContinueAction(s);
    ctx.week = s.currentWeek; ctx.season = s.currentSeason;
    // A summer tournament's steps and match days (tournamentMode.js), when the career plays them
    if (HOOKS.tournament && (a.type === "tournament" || a.tournament)) {
      const before = s;
      s = (await HOOKS.tournament(s, a, st)) || s;
      if (s === before) { anomaly("flow", `tournament step did nothing: ${JSON.stringify(a).slice(0, 160)}`, true); return { s, ended: false, stuck: true }; }
      continue;
    }
    // In the red at the season's end (insolvency.js): a good manager sells his
    // most valuable players that can go until it's clear, or moves on
    if (a.type === "insolvency") {
      const I = h.req("src/utils/insolvency.js");
      for (let i = 0; i < 40 && s.insolvency; i++) {
        const nx = I.quickSaleList(s).find((x) => !I.quickSaleBlock(s, x.player.id));
        if (!nx) break;
        s = dispatch(s, { type: "QUICK_SELL", payload: { playerId: nx.player.id } }, { label: "QUICK_SELL" });
      }
      if (s.insolvency) s = dispatch(s, { type: "LEAVE_INSOLVENT" }, { label: "LEAVE_INSOLVENT", expectChange: true });
      continue;
    }
    if (a.type === "sacked") {
      st.sacked.push(`S${s.currentSeason}W${s.currentWeek}`);
      const oldClub = mine(s)?.name;
      const offer = s.sacked?.offers?.[0];
      if (!offer) { anomaly("job", "sacked without offers", true); return { s, ended: true }; }
      s = dispatch(s, { type: A.TAKE_JOB, payload: { teamId: offer.teamId ?? offer.id } }, { label: "TAKE_JOB", expectChange: true });
      if (s.sacked) { anomaly("job", "TAKE_JOB left the manager sacked", true); return { s, ended: true }; }
      s = { ...s, _sackedOnce: true };
      st.jobs.push(`${oldClub} → ${mine(s)?.name} (${s.world?.userLeague || ""})`);
      if (s.jobReview) anomaly("job", "new job starts under board review", true);
      if ((s.managerTrust ?? 0) < 45) anomaly("job", `new job starts with trust ${s.managerTrust}`, true);
      continue;
    }
    if (a.type === "event") {
      const ev = s.pendingEvent;
      const idx = Math.max(0, (ev.choices || []).indexOf(bestChoice(ev.choices?.length ? openChoices(s, ev.choices, "event") : [{}])));
      s = userAction(s, `event ${ev.title || ev.id}`, (x) => dispatch(x, { type: A.RESOLVE_EVENT, payload: { event: ev, choiceIndex: idx } }));
      st.events++;
      continue;
    }
    if (a.type === "mail") {
      const m = (s.mailbox || []).find((x) => x.id === a.mailId);
      const before = s;
      s = answerMail(s, m);
      st.replies++;
      if (s === before || WF.getContinueAction(s).mailId === a.mailId) { anomaly("mail", `must-reply mail "${m?.subject}" can't be answered`, true); return { s, ended: false, stuck: true }; }
      continue;
    }
    if (a.type === "match") {
      let m = s.matches.find((x) => x.id === a.matchId);
      // European opponents' squads come from the database (GameContext does this)
      try { await WFL.ensureEuroSquads(s, (act) => { s = dispatch(s, act); }); } catch (e) { anomaly("throw", `ensureEuroSquads: ${e.message}`, true); }
      s = HOOKS.pick ? HOOKS.pick(s, m, st) : pickTeam(s, m);
      m = s.matches.find((x) => x.id === a.matchId);
      const home = s.teams.find((t) => t.id === m.homeTeam);
      const away = s.teams.find((t) => t.id === m.awayTeam);
      // PLAYTHROUGH_DUMP=<file>: the state at a missing team, for a probe
      if ((!home || !away) && process.env.PLAYTHROUGH_DUMP) require("fs").writeFileSync(process.env.PLAYTHROUGH_DUMP, JSON.stringify({ s, matchId: a.matchId }));
      if (!home || !away) { anomaly("match", `${m.competition || "league"} ${m.round || ""} ${m.id}: team missing (${!home ? m.homeTeam : m.awayTeam})`, true); return { s, ended: false, stuck: true }; }
      const unavailable = new Set(mine(s).players.filter((p) => p.injured || p.suspended || p.loanedOut).map((p) => sid(p.id)));
      const t0 = performance.now();
      let res;
      try {
        const live = E.createLiveMatch({ match: m, homeTeam: home, awayTeam: away, playerTeamId: s.playerTeam, seed: s.currentSeason * 1000 + s.currentWeek * 31 + 7, tactics: s.tactics });
        E.simulateToEnd(live);
        res = E.buildMatchResult(live);
      } catch (e) {
        anomaly("throw", `live engine: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true);
        return { s, ended: false, stuck: true };
      }
      const used = [...(res.lineups?.[s.playerTeam]?.starters || []), ...(res.lineups?.[s.playerTeam]?.subs || []).map((x) => x.playerId)];
      for (const id of used) if (unavailable.has(sid(id))) anomaly("lineup", `unavailable player ${id} played (${m.isFriendly ? "friendly" : m.competition || "league"})`, true);
      if ((res.lineups?.[s.playerTeam]?.starters || []).length < 11) anomaly("lineup", `only ${(res.lineups?.[s.playerTeam]?.starters || []).length} starters`, true);
      const fin = new Set((s.finances || []).map((f) => f.id));
      const fc = (s.finances || []).length;
      const b0 = mine(s).budget;
      const before = s;
      s = dispatch(s, { type: A.FINALIZE_MATCHDAY, payload: res });
      st.matchMs.push(performance.now() - t0);
      checkLedger(before, s, `FINALIZE_MATCHDAY ${m.isFriendly ? "friendly" : m.competition || "league"}`, fin, fc, b0);
      if (HOOKS.afterMatch) s = HOOKS.afterMatch(s, m, res, st) || s;
      const after = s.matches.find((x) => x.id === m.id);
      if (!after?.played) { anomaly("match", `match ${m.id} not marked played after FINALIZE_MATCHDAY`, true); return { s, ended: false, stuck: true }; }
      if (process.env.PLAYTHROUGH_TRUST) { const me=s.playerTeam, hs=after.homeTeam===me; const pos=(req("src/utils/standings.js").standingPosition||(()=>0))(s.league, me); out(`  S${s.currentSeason}W${s.currentWeek} ${m.isFriendly?"F":m.isCup?"C":"L"} ${hs?after.homeScore:after.awayScore}-${hs?after.awayScore:after.homeScore} pos ${pos} trust ${s.managerTrust} review ${JSON.stringify(s.jobReview||null)}`); }
      if (m.isFriendly) st.friendliesPlayed++; else if (m.isEuro) st.euroPlayed++; else if (m.isCup) st.cupPlayed++; else st.leaguePlayed++;
      continue;
    }
    if (a.type === "advance") {
      if (SABOTAGE && !s._sackedOnce && s.currentWeek === 9 && (s.managerTrust ?? 65) > 40) s = { ...s, managerTrust: 40 };
      s = handleMail(s, st);
      s = clubAdmin(s, st);
      s = academy(s, st);
      s = transfers(s, st);
      s = miscActions(s, st);
      s = setTraining(s);
      if (HOOKS.week) s = HOOKS.week(s, st) || s;
      const fin = new Set((s.finances || []).map((f) => f.id));
      const fc = (s.finances || []).length;
      const b0 = mine(s).budget;
      const before = s;
      const t0 = performance.now();
      s = dispatch(s, { type: A.ADVANCE_WEEK });
      st.weekMs.push(performance.now() - t0);
      checkLedger(before, s, "ADVANCE_WEEK", fin, fc, b0);
      if (s.currentWeek === before.currentWeek && s.currentSeason === before.currentSeason) { anomaly("flow", "ADVANCE_WEEK did not move the week", true); return { s, ended: false, stuck: true }; }
      return { s, ended: false };
    }
    if (a.type === "season_end") return { s, ended: true };
    anomaly("flow", `no action available: ${JSON.stringify(a)}`, true);
    return { s, ended: false, stuck: true };
  }
  anomaly("flow", `guard exhausted: ${JSON.stringify(WF.getContinueAction(s))}`, true);
  return { s, ended: false, stuck: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Season close checks
// ─────────────────────────────────────────────────────────────────────────────
function seasonEndChecks(s) {
  ctx.action = "season end";
  const n = s.league.length;
  const lgPerTeam = (n - 1) * 2;
  for (const r of s.league) if (r.played !== lgPerTeam) anomaly("season", `${r.name} played ${r.played} league games, expected ${lgPerTeam}`, true);
  const unplayed = s.matches.filter((m) => !m.played && (m.season == null || m.season === s.currentSeason) && !m.isFriendly);
  if (unplayed.length) anomaly("season", `${unplayed.length} competitive matches unplayed at season end (${unplayed.slice(0, 3).map((m) => `${m.competition || "league"} ${m.round || ""} w${m.week}`).join(", ")})`, true);
  if (s.cup && !s.cup.winner) anomaly("cup", `${s.cup.name || "cup"} has no winner at season end`, true);
  const comps = s.world?.europe?.comps || {};
  for (const c of Object.values(comps)) if (!c.winner && c.userId) anomaly("europe", `${c.full} has no winner at season end`, true);
  const stillReplies = WF.pendingReplies(s);
  if (stillReplies.length) anomaly("mail", `${stillReplies.length} mails still need replies at season end`, true);
}

function summary(s) {
  const me = mine(s);
  const sorted = ST.sortStandings ? ST.sortStandings(s.league) : [...s.league].sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference);
  const pos = sorted.findIndex((r) => r.teamId === s.playerTeam) + 1;
  const row = s.league.find((r) => r.teamId === s.playerTeam) || {};
  const wageBill = me.players.reduce((a, p) => a + (p.wage || 0), 0);
  const leagueAvg = avg(s.teams.filter((t) => !t.guest).map((t) => avg(t.players.map((p) => p.overall))));
  const leagueTop = avg(s.teams.filter((t) => !t.guest).map((t) => strength(t)));
  const trophies = [s.cup?.winner === s.playerTeam ? s.cup.name || "Cup" : null, ...Object.values(s.world?.europe?.comps || {}).filter((c) => c.winner === s.playerTeam).map((c) => c.key)].filter(Boolean);
  return {
    season: s.currentSeason, club: me.name, league: s.world?.userLeague || s.leagueData?.tierKey || "", pos, of: s.league.length, pts: row.points, gd: row.goalDifference,
    balance: me.budget, wageBillWk: wageBill, squad: me.players.length, avgOvr: avg(me.players.map((p) => p.overall)), top14: strength(me), leagueAvgOvr: leagueAvg, leagueTop14: leagueTop,
    trophies: trophies.join("+") || "-", trust: s.managerTrust, cup: s.cup ? (s.cup.winner === s.playerTeam ? "W" : s.cup.winner ? "out" : "?") : "-",
    academy: (me.academyPlayers || []).length, fans: s.fans?.attendance?.length ? Math.round(avg(s.fans.attendance.slice(-19).map((a) => a.attendance))) : null, cap: s.fans?.attendance?.length ? s.fans.attendance[s.fans.attendance.length - 1].capacity : null,
    staff: Object.keys(s.staff || {}).length, sponsors: (s.sponsors || []).length,
    weekIncome: ((s.finances || []).find((f) => f.type === "income" && f.breakdown)?.breakdown || []).map((l) => `${l.label} ${fmtM(l.amount)}`).join(", "),
    rep: me.reputation,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Careers
// ─────────────────────────────────────────────────────────────────────────────
async function customCareer(key) {
  const CS = req("src/utils/customSquad.js");
  const CR = req("src/utils/crest.js");
  const K = req("src/utils/kits.js");
  const all = await q(`SELECT ${TEAM_COLS} FROM teams`);
  const tier = D.TIER_BY_KEY[key];
  const rows = W.resolveTierRows(tier, all);
  const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
  const dbPlayers = ids.length ? await q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`) : [];
  const low = CS.lowestRatedTeam(rows, dbPlayers);
  const pool = dbPlayers.filter((p) => String(p.team_id) !== String(low.team_id)).sort((a, b) => a.overall - b.overall);
  const gks = pool.filter((p) => p.position === "GK").slice(-2);
  const outfield = pool.filter((p) => p.position !== "GK");
  const pickRows = [...gks, ...outfield.slice(Math.floor(outfield.length * 0.4), Math.floor(outfield.length * 0.4) + 18)];
  const picks = pickRows.map((p) => CS.marketPick(gs.convertDbPlayerToGamePlayer(p)));
  const made = CS.createCustomPlayer({ name: "Play Through", role: "ST", overall: 64 }, { id: `${CS.newCreateSalt()}_7` });
  const squad = CS.finalizeSquad([...picks, made], 2e9, 5e6);
  const crest = CR.crestForClub({ presetId: CR.CREST_PRESETS[1]?.id, crest: null, filledFor: null }, { name: "Playthrough Town", short: "PTT" });
  const kits = K.normalizeKits(K.kitsFromCrest(crest, "Playthrough Town"));
  const customTeam = {
    team_id: low.team_id, team_name: "Playthrough Town", display_name: "Playthrough Town", short_name: "PTT", symbolic_name: "PTT",
    team_color: kits.home.primary, team_away_color: kits.away.primary, team_logo_url: "", league_id: key, league_name: tier.name,
    avg_overall: CS.squadAverageOverall(squad.players), player_count: squad.players.length, isCustom: true, customIcon: null, customLogoUri: "", crest, kits, starting_budget: squad.startingBudget,
  };
  return gs.gameReducer(gs.initialGameState, { type: A.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: key, league_name: tier.name, league_short_name: tier.short, league_level: tier.level || 3, country: "England", team_count: rows.length, destinations: W.tierDestinations(key, [], rows.length) },
    selectedTeam: customTeam,
    dbTeams: rows.map((r) => (String(r.team_id) === String(low.team_id) ? { ...r, ...customTeam, generated: false } : r)),
    dbPlayers: dbPlayers.filter((p) => String(p.team_id) !== String(low.team_id) && !squad.players.some((x) => x.id === String(p.player_id))),
    worldTeams: all, realNames: true,
    customTeamOverride: { teamId: low.team_id, team: customTeam, players: squad.players },
  } });
}
async function midTableCareer(key = "ENG1") {
  const all = await q(`SELECT ${TEAM_COLS} FROM teams`);
  const rows = W.resolveTierRows(D.TIER_BY_KEY[key], all).sort((a, b) => b.avg_overall - a.avg_overall);
  const pick = rows[Math.floor(rows.length / 2)];
  return h.worldCareer(key, pick.display_name || pick.team_name, false);
}

const SEASONS = Number(process.env.PLAYTHROUGH_SEASONS || 3);
async function runCareer(name, make, { seasons = SEASONS, sabotage = false, hooks = {} } = {}) {
  SABOTAGE = sabotage;
  HOOKS = hooks;
  PROTECT.clear();
  ctx = { career: name, season: 1, week: 1, action: "init" };
  const t0 = Date.now();
  let s;
  try { s = await make(); } catch (e) { anomaly("throw", `career init: ${e.message} ${e.stack?.split("\n")[1]}`, true); return null; }
  if (!s?.playerTeam) { anomaly("state", "career did not start", true); return null; }
  checkState(s, "init");
  const scoutPool = await q("SELECT * FROM players WHERE overall BETWEEN 55 AND 90 ORDER BY player_id LIMIT 3000");
  const st = { scoutPool, sponsors: 0, hires: 0, fires: 0, builds: 0, upgrades: 0, stands: 0, misc: {}, saveKb: [], scoutTrips: 0, friendlies: 0, talks: 0, promoted: 0, released: 0, sold: 0, soldFees: 0, bought: 0, boughtFees: 0, listed: 0, loanedIn: 0, loanedOut: 0, replies: 0, events: 0, sacked: [], jobs: [], friendliesPlayed: 0, euroPlayed: 0, cupPlayed: 0, leaguePlayed: 0, weekMs: [], matchMs: [] };
  const rows = [summary(s)];
  rows[0].season = "start";
  // Swap a season objective, as a manager would on day one
  s = dispatch(s, { type: A.SWAP_OBJECTIVE, payload: { index: 2, altIndex: 0 } });
  let stuck = false;
  for (let season = 1; season <= seasons && !stuck; season++) {
    let ended = false;
    let weeks = 0;
    while (!ended && weeks++ < 70) {
      const r = await playWeek(s, st);
      s = r.s; ended = r.ended;
      if (r.stuck) { stuck = true; break; }
      checkState(s, `S${s.currentSeason}W${s.currentWeek}`);
    }
    if (stuck) break;
    if (!ended) { anomaly("flow", `season ${season} never ended`, true); break; }
    seasonEndChecks(s);
    const rt = saveRoundTrip(s, `S${s.currentSeason} end`);
    if (rt?.s) { s = rt.s; st.saveKb.push(Math.round(rt.kb)); }
    const sum = summary(s);
    rows.push(sum);
    if (HOOKS.seasonEnd) s = (await HOOKS.seasonEnd(s, st, sum)) || s;
    // A goal reached (hooks.stopAfter): the career ends with this season
    if (HOOKS.stopAfter && HOOKS.stopAfter(s, sum)) break;
    // Rollover the way the app does it (award stars, incoming squads, then ADVANCE_SEASON)
    if (season < seasons || FULL) {
      ctx.action = "ADVANCE_SEASON";
      const t1 = performance.now();
      const prevSeason = s.currentSeason;
      const prevIds = new Set(mine(s).players.map((p) => sid(p.id)));
      try { await WFL.startNextSeason(s, (act) => { s = dispatch(s, act, { label: act.type }); }); } catch (e) { anomaly("throw", `startNextSeason: ${e.message}`, true); break; }
      const ms = performance.now() - t1;
      if (ms > 8000) anomaly("perf", `season rollover took ${ms.toFixed(0)} ms`);
      if (s.currentSeason !== prevSeason + 1) { anomaly("season", "ADVANCE_SEASON did not move the season", true); break; }
      if (s.currentWeek !== 1) anomaly("season", `new season starts at week ${s.currentWeek}`);
      // New fixtures valid: every club 2*(n-1) league fixtures, no club twice in a week
      const lg = s.matches.filter((m) => !m.isCup && !m.isFriendly && !m.isEuro && m.season === s.currentSeason);
      const per = new Map();
      const wkSeen = new Set();
      for (const m of lg) {
        for (const id of [m.homeTeam, m.awayTeam]) {
          per.set(id, (per.get(id) || 0) + 1);
          const k = `${id}@${m.week}`;
          if (wkSeen.has(k)) anomaly("fixtures", `${s.teams.find((t) => t.id === id)?.name} twice in week ${m.week}`, true);
          wkSeen.add(k);
        }
        if (m.played) anomaly("fixtures", "a new-season fixture is already played", true);
      }
      for (const t of s.league) if ((per.get(t.teamId) || 0) !== (s.league.length - 1) * 2) anomaly("fixtures", `${t.name}: ${per.get(t.teamId) || 0} league fixtures`, true);
      for (const r of s.league) if (r.played || r.points) anomaly("fixtures", `${r.name} starts the season with P${r.played} ${r.points}pts`, true);
      // Contracts: every player has a positive contract after the rollover
      const expired = mine(s).players.filter((p) => !p.isLoan && (p.contract ?? 1) <= 0);
      if (expired.length) anomaly("contract", `${expired.length} own players on 0-year contracts after rollover (e.g. ${expired.slice(0, 3).map((p) => `${p.name} ${p.age}y`).join(", ")})`);
      const aiExpired = s.teams.filter((t) => t.id !== s.playerTeam).reduce((a, t) => a + t.players.filter((p) => (p.contract ?? 1) <= 0).length, 0);
      if (aiExpired) anomaly("contract", `${aiExpired} AI players on 0-year contracts after rollover`);
      const kept = mine(s).players.filter((p) => prevIds.has(sid(p.id))).length;
      sum.review = (s.mailbox || []).find((m) => /^Season \d+ Review/.test(m.subject || ""))?.body?.slice(0, 160) || "";
      sum.inspection = (s.mailbox || []).filter((m) => /inspection/i.test(m.subject || "") && m.season === prevSeason).map((m) => m.subject).join("; ");
      sum.kept = kept;
      checkState(s, `S${s.currentSeason} start`);
      if (HOOKS.afterRollover) s = (await HOOKS.afterRollover(s, st)) || s;
    }
  }
  const secs = (Date.now() - t0) / 1000;
  // Every mail the career received (stale / repeated subjects)
  for (const m of s.mailbox || []) { const k = String(m.subject || "").replace(/[\d,.$]+[MK]?/g, "#"); mailStats.all.set(k, (mailStats.all.get(k) || 0) + 1); }
  const mailCopy = { replies: [...mailStats.subjects.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8), trust: { ...mailStats.trustFromMail } };
  mailStats.subjects = new Map(); mailStats.trustFromMail = {}; mailStats.all = new Map();
  const ledgerCopy = ledger.byType; ledger.byType = {}; ledger.team = null;
  if (process.env.PLAYTHROUGH_LEDGER) { for (const [k, v] of Object.entries(ledger.desc).sort((a, b) => Math.abs(b[1].sum) - Math.abs(a[1].sum)).slice(0, 40)) out(`    ${k}: ×${v.n} ${fmtM(v.sum)}`); ledger.desc = {}; }
  return { name, rows, st, secs, s, ledger: ledgerCopy, mail: mailCopy };
}

function printTable(rows) {
  const cols = ["season", "league", "pos", "pts", "gd", "balance", "wageBillWk", "squad", "avgOvr", "top14", "leagueTop14", "trophies", "cup", "trust", "academy", "fans", "cap", "staff", "sponsors"];
  const fmt = (k, v) => (v == null ? "-" : k === "balance" || k === "wageBillWk" ? fmtM(v) : typeof v === "number" && !Number.isInteger(v) ? v.toFixed(1) : k === "pos" ? String(v) : String(v));
  out("  " + cols.map((c) => c.padStart(Math.max(6, c.length))).join(" "));
  for (const r of rows) out("  " + cols.map((c) => fmt(c, r[c]).padStart(Math.max(6, c.length))).join(" "));
}

module.exports = { runCareer, printTable, summary, pickTeam, setTraining, dispatch, userAction, anomaly, anomalies, counts, out, mine, checkState, saveRoundTrip, actionStats, PROTECT, TEAM_COLS, dbStub, fmtM, getCtx: () => ctx, playWeek, seasonEndChecks };

if (require.main === module) (async () => {
  const T0 = Date.now();
  const careers = [
    ["A mid-table EPL", () => midTableCareer("ENG1")],
    ["B custom club ENG3", () => customCareer("ENG3")],
    ["C big club + Europe", () => h.worldCareer("ENG1", "Liverpool", true)],
  ];
  careers.push(["D sacked, new job", () => h.worldCareer("ENG1", "Chelsea", false), { seasons: 2, sabotage: true }]);
  if (FULL) careers.push(["E Championship", () => midTableCareer("ENG2")]);
  const results = [];
  for (const [name, make, opts] of careers) {
    if (process.env.PLAYTHROUGH_ONLY && !process.env.PLAYTHROUGH_ONLY.includes(name[0])) continue;
    const r = await runCareer(name, make, opts);
    if (!r) continue;
    results.push(r);
    out(`\n== ${name}: ${r.rows[1]?.club || ""} (${r.secs.toFixed(1)}s, ${r.st.leaguePlayed} league / ${r.st.cupPlayed} cup / ${r.st.euroPlayed} euro / ${r.st.friendliesPlayed} friendly matches)`);
    printTable(r.rows);
    const st = r.st;
    out(`  actions: bought ${st.bought} (${fmtM(st.boughtFees)}), sold ${st.sold} (${fmtM(st.soldFees)}), loaned in ${st.loanedIn}, listed ${st.listed}/loaned out ${st.loanedOut}, promoted ${st.promoted}, released ${st.released}, scout trips ${st.scoutTrips}, friendlies ${st.friendlies}, builds ${st.builds}+${st.upgrades}, stand jobs ${st.stands}, hires ${st.hires}, fires ${st.fires}, sponsors ${st.sponsors}, replies ${st.replies}, events ${st.events}, talks ${st.talks}, sacked ${st.sacked.join(",") || "never"}${st.jobs.length ? ` (${st.jobs.join("; ")})` : ""}`);
    out(`  misc: ${Object.entries(r.st.misc).map(([k, v]) => `${k} ${v}`).join(", ")}; save size per season end: ${r.st.saveKb.join(", ")} KB`);
    out(`  replies by subject: ${r.mail.replies.map(([k, v]) => `${k} ×${v}`).join(" | ")}`);
    out(`  board trust gained from mail answers per season: ${JSON.stringify(r.mail.trust)}`);
    for (const row of r.rows) if (row.review) out(`  S${row.season} review: ${row.review}${row.inspection ? ` [${row.inspection}]` : ""}`);
    for (const row of r.rows) out(`  S${row.season} rep ${row.rep} weekly income: ${row.weekIncome}`);
    for (const [season, b] of Object.entries(r.ledger)) out(`  ledger S${season}: ${Object.entries(b).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).map(([k, v]) => `${k} ${fmtM(v)}`).join(", ")}`);
    const p = (xs, q) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0; };
    out(`  perf: ADVANCE_WEEK median ${p(st.weekMs, 0.5).toFixed(0)} ms, p95 ${p(st.weekMs, 0.95).toFixed(0)} ms, max ${Math.max(0, ...st.weekMs).toFixed(0)} ms; match median ${p(st.matchMs, 0.5).toFixed(0)} ms, max ${Math.max(0, ...st.matchMs).toFixed(0)} ms`);
    if (p(st.weekMs, 0.95) > 600) anomaly("perf", `${name}: ADVANCE_WEEK p95 ${p(st.weekMs, 0.95).toFixed(0)} ms`);
  }
  // Balance observations across careers
  for (const r of results) {
    ctx = { career: r.name, season: "-", week: "-", action: "balance" };
    const rows = r.rows.filter((x) => x.season !== "start");
    const b0 = r.rows[0].balance;
    const bN = rows[rows.length - 1]?.balance;
    if (bN > b0 * 6 && bN - b0 > 150e6) anomaly("balance", `money explodes: ${fmtM(b0)} → ${fmtM(bN)} in ${rows.length} seasons`);
    if (bN < 0) anomaly("balance", `club ends in debt: ${fmtM(bN)}`);
    const o0 = r.rows[0].leagueAvgOvr;
    const oN = rows[rows.length - 1]?.leagueAvgOvr;
    if (Math.abs(oN - o0) > 3) anomaly("balance", `league average OVR drifts ${o0.toFixed(1)} → ${oN.toFixed(1)}`);
  }
  // Slowest actions
  const slow = [...actionStats.entries()].sort((a, b) => b[1].max - a[1].max).slice(0, 6);
  out(`\n== slowest actions: ${slow.map(([k, v]) => `${k} max ${v.max.toFixed(0)}ms avg ${(v.ms / v.n).toFixed(1)}ms ×${v.n}`).join("; ")}`);
  const noops = [...actionStats.entries()].filter(([, v]) => v.changed === 0 && v.n > 2).map(([k, v]) => `${k}×${v.n}`);
  if (noops.length) out(`== actions that never changed state: ${noops.join(", ")}`);
  // Anomalies
  out(`\n== anomalies (${anomalies.length} distinct)`);
  for (const a of anomalies) out(`  ${a.severe ? "FAIL" : "note"} [${a.career} S${a.season}W${a.week} ${a.action}] ${a.kind}: ${a.msg}${counts.get(a.key) > 1 ? ` (×${counts.get(a.key)})` : ""}`);
  const severe = anomalies.filter((a) => a.severe).length;
  out(`\n${severe ? "FAIL" : "ok  "} playthrough: ${results.length} careers × ${SEASONS} seasons, ${severe} invariant violations, ${anomalies.length - severe} notes, ${((Date.now() - T0) / 1000).toFixed(1)}s`);
  process.exit(severe ? 1 : 0);
})().catch((e) => { realLog(e.stack); process.exit(1); });
