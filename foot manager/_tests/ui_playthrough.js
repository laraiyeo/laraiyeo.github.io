// UI playthrough: a world career played through the real screens (the
// Continue dock, Match Day, must-read mail, the season-end alert, job offers)
// season after season, stopping at checkpoints (pre-season, mid-season, the
// first European night, after the cup final, the season end, after the
// rollover) to visit every screen, press its controls and audit what a player
// would read. Reuses crash_sweep.js's harness (real GameProvider, fake DOM,
// fake clock).
//   hard (exit 1): everything crash_sweep calls a crash, plus NaN / undefined /
//                  [object Object] / Invalid Date / Infinity in rendered text
//   soft (listed): null, -0, £-5, "1 matches", 3.33333, empty () or · ·,
//                  console.warn, controls that do nothing, destructive presses
//                  without a confirmation, empty screens, stale data after the
//                  rollover
//   node _tests/ui_playthrough.js            quick: Arsenal season 1 + the rollover,
//                                            then Leicester (ENG2) season 1 with light
//                                            checkpoints (~2-3 min)
//   UI_FULL=1 node _tests/ui_playthrough.js  Arsenal 3 seasons + Leicester 2, full tours (~10 min)
//   UI_SEASONS=2   seasons for the first career
//   UI_TEAM=Arsenal / UI_TIER=ENG1   play just that one career
//   UI_DUMP=<dir>   each screen's text at each checkpoint (to read it as a player)
//   UI_VERBOSE=1    every step
const fs = require("fs");
const path = require("path");
const S = require("./crash_sweep.js");
const { h, gs, A, ctx, quiet } = S;

const FULL = !!process.env.UI_FULL;
const SEASONS = +process.env.UI_SEASONS || (FULL ? 3 : 1);
const VERBOSE = !!process.env.UI_VERBOSE;
const DUMP = process.env.UI_DUMP || "";
const T0 = S.wall();
const log = (...a) => quiet.log(...a);
S.silent = true; // (everything is printed, grouped, at the end)

// ─────────────────────────────────────────────────────────────────────────────
// Findings of this test (crash kinds stay in S.findings)
const notes = new Map(); // key → { kind, screen, rule, where, example, count, at:Set }
const SOFT = new Set(["text-soft", "plural", "precision", "console.warn", "inert", "no-confirm", "told-no", "empty", "stale", "flow"]);
function note(kind, rule, example, where = "") {
  const key = `${kind}|${ctx.screen}|${rule}|${where}`;
  let n = notes.get(key);
  if (!n) notes.set(key, (n = { kind, screen: ctx.screen, rule, where, example: String(example).slice(0, 220), count: 0, at: new Set() }));
  n.count++;
  n.at.add(ctx.scenario);
  if (VERBOSE) log(`  ~ [${kind}] ${ctx.scenario} / ${ctx.screen} / ${ctx.action}: ${rule}: ${String(example).slice(0, 160)}`);
}
console.warn = (...a) => {
  const m = S.sprintf(a);
  if (/^\[(reducer|render|global|fatal)\]/.test(m)) return; // (errorLog: crash kinds)
  if (!S.collectConsole || S.IGNORE_CONSOLE.test(m)) return;
  note("console.warn", m.replace(/\s+/g, " ").slice(0, 140), `${ctx.action}`);
};

// ─────────────────────────────────────────────────────────────────────────────
// Reading the rendered text
const TEXT_HOSTS = new Set(["Text", "Animated.Text", "SvgText", "TSpan", "TextPath"]);
const nameOf = (t) => (typeof t === "function" ? t.displayName || t.name : t?.displayName || t?.render?.name || t?.type?.name || "");
function strOf(f) {
  let s = "";
  for (const x of S.fibers(f.child)) {
    if (x.tag === 6) s += String(x.memoizedProps);
    else if (x.tag === 5 && (typeof x.memoizedProps?.children === "string" || typeof x.memoizedProps?.children === "number")) s += String(x.memoizedProps.children);
  }
  return s;
}
function ownerChain(f) {
  const names = [];
  for (let o = f._debugOwner; o && names.length < 2; o = o._debugOwner) {
    const n = nameOf(o.type);
    if (n && !o.type?.__rnHost && n !== "Host") names.push(n);
  }
  return names.join(" < ");
}
/** Every outermost <Text> on screen: { text, where } */
function textLines() {
  const rf = S.rootFiber();
  const out = [];
  if (!rf) return out;
  for (const f of S.fibers(rf)) {
    const hn = f.type?.__rnHost;
    if (!hn || !TEXT_HOSTS.has(hn)) continue;
    let nested = false;
    for (let p = f.return; p; p = p.return)
      if (p.type?.__rnHost) {
        if (TEXT_HOSTS.has(p.type.__rnHost)) nested = true;
        if (nested || !/^(Text|Animated)/.test(p.type.__rnHost)) break;
      }
    if (nested) continue;
    out.push({ text: strOf(f), where: ownerChain(f) });
  }
  return out;
}
const around = (s, i, n = 40) => `${i > n ? "…" : ""}${s.slice(Math.max(0, i - n), i + n)}${i + n < s.length ? "…" : ""}`.replace(/\s+/g, " ");
// Rules on one line of text
const PLURAL_NOUNS = "matches|games|goals|assists|weeks|days|months|years|seasons|players|points|apps|appearances|wins|draws|losses|defeats|clean sheets|bookings|times|trophies|titles|offers|bids|messages|injuries|starts|sessions|places|teams|clubs|rounds|signings|sales|loans|scouts|stars|minutes|caps|fixtures|results|staff|coaches";
const RULES = [
  { kind: "text", rule: "NaN", re: /\bNaN\b/ },
  { kind: "text", rule: "undefined", re: /\bundefined\b/ },
  { kind: "text", rule: "[object Object]", re: /\[object \w+\]/ },
  { kind: "text", rule: "Invalid Date", re: /Invalid Date/ },
  { kind: "text", rule: "Infinity", re: /\bInfinity\b/ },
  { kind: "text-soft", rule: "null", re: /\bnull\b/ },
  { kind: "text-soft", rule: "-0", re: /(?<![\w.])-0(?:\.0+)?(?![\d.])/ },
  { kind: "text-soft", rule: "currency sign before minus (£-5)", re: /[£€$]-\d/ },
  { kind: "text-soft", rule: "double sign (+-3 / --3)", re: /\+-\d|-\+\d|(?<!-)--\d/ },
  { kind: "text-soft", rule: "empty () / [] / ,,", re: /\(\s*\)|\[\s*\]|,\s*,/ },
  { kind: "text-soft", rule: "empty separator (· ·)", re: /·\s+·|^·(?!·)|(?<!·)·\s*$|\|\s*\|/ }, // ("···" is an ellipsis row; " · Round 1" continues a sibling Text),
  { kind: "text-soft", rule: "negative count", re: new RegExp(`(?<![\\w£€$+.\\-])-\\d+ (${PLURAL_NOUNS})\\b`, "i") },
  { kind: "plural", rule: "singular with plural noun (1 matches)", re: new RegExp(`(?<![\\d.,/:-])1 (${PLURAL_NOUNS})\\b`, "i") },
  { kind: "plural", rule: "plural with singular noun (3 match)", re: /(?<![\d.,/:-])(?:[02-9]|\d{2,}) (match|goal|week|day|month|year|season|player|point|win|draw|loss|trophy|title|offer|bid|injury|round|signing|game)\b(?![-'’])/i },
  { kind: "precision", rule: "absurd precision (3.33333)", re: /\d\.\d{4,}/ },
  { kind: "text-soft", rule: "placeholder name (vs opponent / Unknown)", re: /\bvs opponent\b|\bUnknown (team|player|club|opponent)\b/ },
  { kind: "plural", rule: "a/an (a attacking coach)", re: /(?<![^\s("'“])[aA] (?!one\b|once\b|eu|ewe)[aeio][a-z]+/ },
  { kind: "text-soft", rule: "percent over 100", skip: /Slider|TrainingScreen/, re: /(?<![+\-±\d.])(?:[2-9]\d\d|1\d[1-9]|1[1-9]\d|\d{4,})(?:\.\d+)?%/ },
];
// Not defects: names, commentary keywords, "1 matches" in a label like "Last 1 matches"? no — kept
const RULE_EXCEPT = [
  { rule: "plural with singular noun (3 match)", re: /\bof \d+ \w+|\b\d+ (match|game) (ban|fee|bonus|winning|streak|day|days|week|unbeaten)|\b\d+[- ]year[- ]|\b\d+ (point|goal|day|week|month|season|year|round|game|match)[- ](deal|gap|swing|lead|deficit|contract|loan|run|plan|cushion|margin|window|ban|haul|average|old|olds|spell|cap)|\b\d+ (point|goal|win)s?\b behind/i },
];
let lastLines = [];
function auditScreen(where = ctx.action) {
  const lines = textLines();
  lastLines = lines;
  for (const { text, where: owner } of lines) {
    if (!text) continue;
    for (const r of RULES) {
      const m = r.re.exec(text);
      if (!m) continue;
      if (r.skip && r.skip.test(owner)) continue;
      if (RULE_EXCEPT.some((x) => x.rule === r.rule && x.re.test(text))) continue;
      note(r.kind, r.rule, `"${around(text, m.index)}" (${where})`, owner);
    }
  }
  return lines;
}
const screenText = (lines = lastLines) => lines.map((l) => l.text).join("\n");

// ─────────────────────────────────────────────────────────────────────────────
// What each screen must show (empty / stale checks)
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const surname = (n) => String(n || "").trim().split(/\s+/).pop();
const share = (names, text) => (names.length ? names.filter((n) => n && text.includes(n)).length / names.length : 1);
function semanticChecks(name) {
  const s = S.game?.state;
  if (!s?.playerTeam) return;
  const text = screenText();
  const me = mine(s);
  if (text.replace(/\s+/g, "").length < 40) note("empty", "screen shows (almost) no text", text.slice(0, 80));
  if (name === "Squad") {
    const names = (me.players || []).filter((p) => !p.loanOut).map((p) => surname(p.name));
    const sh = share(names, text);
    if (sh < 0.5) note("empty", "squad list missing most players", `${Math.round(sh * 100)}% of ${names.length} surnames on screen`);
  }
  if (name === "LeagueTable") {
    const league = s.teams.filter((t) => !t.guest && !t.isEuroGuest && (t.league == null || t.league === me.league));
    const sh = share(league.map((t) => t.name), text) || share(league.map((t) => t.shortName || t.short), text);
    if (sh < 0.6) note("empty", "league table missing most clubs", `${Math.round(sh * 100)}% of ${league.length} clubs on screen`);
  }
  if (name === "Home" && !text.includes(me.name)) note("empty", "Home doesn't name the club", me.name);
  if (name === "Fixtures") {
    const next = s.matches.filter((m) => !m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam)).sort((a, b) => a.week - b.week)[0];
    const opp = next && s.teams.find((t) => t.id === (next.homeTeam === s.playerTeam ? next.awayTeam : next.homeTeam));
    if (opp && next.week === s.currentWeek && !text.includes(opp.name) && !text.includes(opp.shortName || "\u0000")) note("empty", "Fixtures doesn't show the next opponent", opp.name);
  }
  // A season that hasn't kicked off yet shows no "current season" numbers from the last one
  if (stalePhase) {
    const prev = s.currentSeason - 1;
    if (/^(Home|Squad|Fixtures|LeagueTable|Objectives|Club)$/.test(name)) {
      const re = new RegExp(`\\bSeason ${prev}\\b(?![^\\n]{0,30}(review|summary|recap|history|last|previous|ended|finished|final|record|honours|was))`, "gi");
      const m = [...text.matchAll(re)].find((x) => !/(last|previous|prior)[^\n]{0,25}$/i.test(text.slice(Math.max(0, x.index - 30), x.index)));
      if (m) note("stale", `"Season ${prev}" shown as current after the rollover`, around(text, m.index));
    }
    if (name === "LeagueTable") {
      // Before the first league match every club is on 0 points: no last-season totals
      const pts = [...text.matchAll(/\b(\d{2,3})\s*(?:pts|points)\b/gi)].map((m) => +m[1]).filter((x) => x > 0);
      if (pts.length > 3) note("stale", "league table shows points before the season's first match", pts.slice(0, 6).join(", "));
    }
  }
}
let stalePhase = false;
// State-level rollover checks (what the screens read)
function stateStaleChecks(s, label) {
  const prevCtx = { ...ctx };
  ctx.screen = "(state)";
  ctx.action = label;
  const me = mine(s);
  const played = s.matches.filter((m) => m.played && m.season === s.currentSeason && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam) && !m.isFriendly).length;
  if (!played) {
    const withApps = (me.players || []).filter((p) => (p.statistics?.[s.currentSeason]?.appearances || 0) > 0);
    if (withApps.length) note("stale", "players have appearances in a season with no matches played yet", withApps.slice(0, 3).map((p) => `${p.name} ${p.statistics[s.currentSeason].appearances}`).join(", "));
    const st = (s.standings || s.leagueTable || []).filter?.((r) => (r.points || r.pts || 0) > 0) || [];
    if (st.length) note("stale", "standings carry points into the new season", `${st.length} rows`);
  }
  Object.assign(ctx, prevCtx);
}

// ─────────────────────────────────────────────────────────────────────────────
// Visiting a screen: mount, audit, press its controls (with an audit after each)
const START = ["Home", "Squad", "Fixtures", "Transfers", "Club", "Tactics", "Settings", "Mailbox", "Finances", "Academy", "TeamManagement", "Facilities", "Stadium", "Staff", "Sponsors", "Clubhouse", "Office", "Scout", "LeagueTable", "Training", "ClubOverview", "Objectives", "Awards", "Cup", "HeadToHead", "Friendlies", "Dynamics", "ClubLook"];
const LATE = /delete|reset|wipe|retire|resign|quit|sack|terminate|release|new career|new game|clear all|start over|abandon|sell|cancel contract|demolish|fire\b/i;
const storeSig = () => [...S.storage.entries()].map(([k, v]) => `${k}:${String(v).length}`).join("|");
// (the look of every control too: a pressed tab or toggle that only changes colour isn't inert)
function styleSig() {
  const rf = S.rootFiber();
  let out = "";
  if (rf)
    for (const f of S.fibers(rf))
      if (f.type?.__rnHost && f.memoizedProps?.style) {
        try {
          out += JSON.stringify(f.memoizedProps.style).slice(0, 300) + ";";
        } catch {
          // (cyclic: an animated value)
        }
      }
  return out;
}
const snap = () => ({ st: S.game?.state, print: textLines().map((l) => l.text).join("\n"), nav: S.navLog.length, store: storeSig(), look: styleSig() });
const same = (a, b) => a.st === b.st && a.print === b.print && a.nav === b.nav && a.store === b.store && a.look === b.look;
const NOT_INERT_OK = /^tab-|^(icon:)?close|^back|^(icon:)?(chevron-back|arrow-back)/i;
const NEWS_TOAST = /\bhave joined\b|\bmatchday report\b|contracts? (?:ended|expired)|\bnew youth\b/i;
const TOLD_NO = /not enough|can't|cannot|unable|insufficient|no room|too many|not available|unavailable|already|limit|full|locked|closed|need to|must /i;
/**
 * Presses that rightly do nothing: the sheet inside a modal swallowing a tap
 * (stopPropagation), the chip / tab that is already selected (the one control
 * at its site that looks different from its siblings).
 */
function expectedInert(a) {
  const cut = a.site.lastIndexOf("|");
  const site = a.site.slice(0, cut);
  const prop = a.site.slice(cut + 1);
  const at = [...S.fibers(S.rootFiber())].filter((f) => f.type?.__rnHost && typeof f.memoizedProps?.[prop] === "function" && S.siteOf(f) === site);
  if (at.some((f) => /stopPropagation/.test(String(f.memoizedProps[prop])))) return true;
  if (at.length < 2) return false;
  const sty = at.map((f) => { const p = f.memoizedProps; try { return JSON.stringify([p.style, p.fill, p.stroke, p.r, p.color]); } catch { return "?"; } });
  const lbl = (f) => f.memoizedProps.testID || f.memoizedProps.accessibilityLabel || S.textOf(f) || "";
  const odd = at.filter((f, i) => sty.filter((x) => x === sty[i]).length === 1);
  return odd.length === 1 && screenLabel(a) === lbl(odd[0]);
}
function screenLabel(a) {
  const m = /"(.*)"$/.exec(a.label);
  return m ? m[1] : a.label;
}
async function tour(name, params, { maxActions = 40, key = 1, perSite = 3 } = {}) {
  ctx.screen = name;
  ctx.action = params ? `mount ${JSON.stringify(params, (k, v) => (v && typeof v === "object" && !Array.isArray(v) && k && (v.id != null || v.team_id != null) ? `#${v.id ?? v.team_id}` : v)).slice(0, 80)}` : "mount";
  if (!S.screenFor(name)) return;
  S.stats.screens++;
  await S.loadBase();
  await S.showScreen(name, params, key);
  S.readErrorLog();
  S.checkTree();
  auditScreen("mount");
  semanticChecks(name);
  dump(name, params);
  const pressed = new Set();
  const siteCount = new Map();
  const firstSeen = new Map();
  const inertOnce = new Map(); // sig → label (inert the first time)
  let done = 0;
  let remounts = 0;
  while (done < maxActions) {
    if (S.host.api.crashed) {
      if (++remounts > 3) break;
      await S.loadBase();
      await S.showScreen(name, params, key + 100 * remounts);
    }
    const acts = S.collectActions().filter((a) => !/\|(onPressIn|onPressOut|onScroll|onMomentumScrollEnd|onScrollEndDrag|onScrollBeginDrag|onContentSizeChange|onSelectionChange|onFocus|onBlur|onShow|onDismiss)$/.test(a.site));
    acts.forEach((a) => !firstSeen.has(a.sig) && firstSeen.set(a.sig, done));
    const open = (a) => !pressed.has(a.sig) && (siteCount.get(a.site) || 0) < perSite;
    let next = null;
    for (const a of acts) {
      const late = LATE.test(screenLabel(a));
      if (!open(a)) continue;
      const nl = next && LATE.test(screenLabel(next));
      if (!next || (nl && !late) || (nl === late && firstSeen.get(a.sig) >= firstSeen.get(next.sig))) next = a;
    }
    if (!next) break;
    pressed.add(next.sig);
    siteCount.set(next.site, (siteCount.get(next.site) || 0) + 1);
    done++;
    S.stats.actions++;
    S.touchProgress();
    ctx.action = next.label;
    if (VERBOSE) log(`   · ${name}: ${next.label}`);
    const before = snap();
    S.alerts.length = 0;
    await S.fire(next.run);
    await S.advance(40);
    const raised = S.alerts.map((a) => ({ title: a.title, message: a.message, buttons: (a.buttons || []).length }));
    await S.answerAlerts();
    S.fireLayouts();
    await S.advance(10);
    S.readErrorLog();
    S.checkTree();
    const after = snap();
    const lbl = screenLabel(next);
    const isPress = /\|onPress$/.test(next.site);
    if (isPress && !raised.length && same(before, after) && !NOT_INERT_OK.test(lbl) && !/^Modal\./.test(next.label))
      if (!expectedInert(next)) inertOnce.set(next.sig, { label: next.label, site: next.site });
    // A destructive press that went through with no confirmation
    if (isPress && LATE.test(lbl) && !raised.length && after.st !== before.st && after.print === before.print) note("no-confirm", `"${lbl}" changed the game with no confirmation`, next.label, next.site.split("/")[0]);
    for (const r of raised) if (TOLD_NO.test(`${r.title} ${r.message}`) && r.buttons <= 1) note("told-no", `press only to be told no: "${r.title}"`, `${lbl} → ${String(r.message || "").slice(0, 120)}`, next.site.split("/")[0]);
    // (or by a toast)
    if (isPress && after.st === before.st) {
      const was = new Set(before.print.split("\n"));
      // (news toasts queued by the week — "5 new youth players have joined…" — are not an answer to the press)
      const toast = textLines().find((l) => /Toast/.test(l.where) && !was.has(l.text) && TOLD_NO.test(l.text) && !NEWS_TOAST.test(l.text));
      if (toast) note("told-no", `press only to be told no (toast)`, `${lbl} → ${toast.text.slice(0, 120)}`, next.site.split("/")[0]);
    }
    auditScreen(next.label);
    if (!S.game?.state?.playerTeam) {
      await S.loadBase();
      await S.showScreen(name, params, key + 1000 + done);
    }
  }
  // Inert presses get one more go (a Save before anything changed is fine)
  for (const [sig, x] of inertOnce) {
    const a = S.collectActions().find((y) => y.sig === sig);
    if (!a) continue;
    const before = snap();
    S.alerts.length = 0;
    ctx.action = `${x.label} (again)`;
    await S.fire(a.run);
    await S.advance(800); // (sheets and toasts animate out)
    const raised = S.alerts.length;
    await S.answerAlerts();
    const after = snap();
    if (!raised && same(before, after)) note("inert", `pressing "${screenLabel(x)}" does nothing`, x.site.replace(/\|onPress$/, ""), x.site.split("/")[0]);
  }
  ctx.action = "-";
}
function dump(name, params) {
  if (!DUMP) return;
  fs.mkdirSync(DUMP, { recursive: true });
  const f = path.join(DUMP, `${ctx.scenario.replace(/[^\w]+/g, "_")}__${name}${params ? "_" + JSON.stringify(params).replace(/[^\w]+/g, "_").slice(0, 40) : ""}.txt`);
  fs.writeFileSync(f, lastLines.map((l) => `${l.text}    ⟨${l.where}⟩`).join("\n"));
}

// ─────────────────────────────────────────────────────────────────────────────
// A checkpoint: every screen (or a few), from a snapshot of the career
const followed = new Set();
async function checkpoint(label, { screens = START, maxActions = FULL ? 45 : 22, follow = FULL ? 10 : 4, extra = [] } = {}) {
  const t0 = S.wall();
  const prevScenario = ctx.scenario;
  ctx.scenario = label;
  const s = S.game.state;
  S.base = s;
  {
    // Screens that read state.league in array order need it sorted
    const ST = h.req("src/utils/standings.js");
    const order = (s.league || []).map((e) => e.teamId).join();
    if (order !== ST.sortStandings(s.league).map((e) => e.teamId).join()) {
      ctx.screen = "(state)";
      note("flow", "state.league is not in table order (array-index positions are wrong)", `you: index ${s.league.findIndex((e) => e.teamId === s.playerTeam) + 1}, table ${ST.standingPosition(s.league, s.playerTeam)}`);
    }
  }
  const queue = [];
  const seen = new Set();
  S.queueTarget = (target, params) => {
    const k = `${target}|${JSON.stringify(params || {}, (kk, v) => (v && typeof v === "object" && !Array.isArray(v) && kk && (v.id != null || v.team_id != null) ? `#${v.id ?? v.team_id}` : v)).slice(0, 120)}`;
    if (seen.has(k) || followed.has(k) || queue.length >= follow) return;
    seen.add(k);
    followed.add(k);
    queue.push({ name: target, params });
  };
  let n = 0;
  for (const name of screens) await tour(name, undefined, { maxActions, key: ++n * 10 });
  for (const x of extra) await tour(x.name, x.params, { maxActions: Math.round(maxActions * 0.8), key: ++n * 10 });
  while (queue.length) {
    const x = queue.shift();
    await tour(x.name, x.params, { maxActions: Math.round(maxActions * 0.6), key: ++n * 10 });
  }
  S.queueTarget = null;
  // Back to the career where it was
  S.base = s;
  await S.loadBase();
  await S.showScreen("Home", undefined, 9000 + n);
  ctx.scenario = prevScenario;
  log(`   checkpoint "${label}": ${n} screen visits in ${((S.wall() - t0) / 1000).toFixed(1)} s`);
}
const lastPlayed = (s) => [...s.matches].reverse().find((m) => m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam));
function people(s) {
  const t = mine(s);
  const other = s.teams.find((x) => x.id !== s.playerTeam && x.players?.length);
  const star = [...t.players].sort((a, b) => b.overall - a.overall)[0];
  const lp = lastPlayed(s);
  const next = s.matches.filter((m) => !m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam)).sort((a, b) => a.week - b.week)[0];
  return [
    { name: "PlayerDetail", params: { player: star, team: t } },
    { name: "PlayerDetail", params: { player: other.players[0], team: other } },
    ...(lp ? [{ name: "MatchDetail", params: { matchId: lp.id } }] : []),
    ...(next ? [{ name: "HeadToHead", params: { oppId: next.homeTeam === s.playerTeam ? next.awayTeam : next.homeTeam } }] : []),
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Playing: Continue, Match Day, mail, the season end
const find = (pred) => [...S.fibers(S.rootFiber())].find((x) => x.type?.__rnHost && typeof x.memoizedProps?.onPress === "function" && !x.memoizedProps.disabled && pred(x.memoizedProps, x));
const byId = (id) => find((p) => p.testID === id);
const fromComp = (name) => (p, fib) => {
  for (let x = fib; x; x = x.return) if (nameOf(x.type) === name) return true;
  return false;
};
async function tap(fib, what, wait = 400) {
  if (!fib) return false;
  ctx.action = what || fib.memoizedProps.testID || S.textOf(fib, 40);
  S.stats.actions++;
  S.touchProgress();
  await S.fire(() => fib.memoizedProps.onPress(S.evt()));
  await S.advance(wait);
  await S.answerAlerts();
  S.fireLayouts();
  await S.advance(50);
  S.checkTree();
  S.readErrorLog();
  return true;
}
async function show(name, params) {
  await S.showScreen(name, params, ++S.stats.mounts);
  S.readErrorLog();
  S.checkTree();
  auditScreen("mount");
}
/** A whole match on the live screen (kick-off, top speed, half-time, full time). */
async function liveMatch(go) {
  ctx.screen = "MatchDay";
  if (!(await tap(byId("kick-off"), "kick-off"))) return false;
  const last = [...S.fibers(S.rootFiber())].filter((x) => /^speed-/.test(x.memoizedProps?.testID || "")).pop();
  if (last) await tap(last, last.memoizedProps.testID);
  for (let i = 0; i < 80; i++) {
    await S.advance(1500);
    if (i % 10 === 0) auditScreen(`live ${i}`);
    if (await tap(byId("second-half"), "second-half")) {
      auditScreen("half-time");
      const talk = find((p) => /^talk-/.test(p.testID || ""));
      if (talk) await tap(talk, "team talk");
    }
    if (byId("post-continue")) break;
  }
  if (!byId("post-continue")) {
    await tap(byId("skip-btn"), "skip");
    await S.advance(2000);
    await S.answerAlerts();
    await tap(byId("instant-result"), "instant-result");
  }
  return !!byId("post-continue");
}
const progress = { matches: 0, live: 0, mails: 0, events: 0, seasons: 0, sacked: 0, continues: 0 };
async function play(SEASONS, light = false) {
  ctx.scenario = "play";
  await show("Home");
  let stuck = 0;
  let lastKey = "";
  const done = new Set(); // checkpoints taken
  const WF = h.req("src/utils/weekFlow.js");
  const startSeason = S.game.state.currentSeason;
  const lastSeason = startSeason + SEASONS - 1;
  const midWeeks = light ? [] : FULL ? [12, 24] : [16];
  for (let i = 0; i < 400 * SEASONS; i++) {
    const st = S.game.state;
    if (!st?.playerTeam) {
      note("flow", "career lost its team mid-play", `season ${st?.currentSeason}`);
      break;
    }
    const act = WF.getContinueAction(st);
    const key = `${st.currentSeason}/${st.currentWeek}/${st.matches.filter((m) => m.played).length}/${JSON.stringify(act)}`;
    stuck = key === lastKey ? stuck + 1 : 0;
    lastKey = key;
    if (stuck > 4) {
      S.report("sweep", `play-through stuck at season ${st.currentSeason} week ${st.currentWeek} (${JSON.stringify(act)})`);
      break;
    }
    const tag = `S${st.currentSeason}`;
    const playedThisSeason = st.matches.some((m) => m.played && m.season === st.currentSeason && !m.isFriendly && (m.homeTeam === st.playerTeam || m.awayTeam === st.playerTeam));
    // ── checkpoints
    const cp = async (id, label, opts) => {
      if (done.has(id)) return;
      done.add(id);
      await checkpoint(label, opts);
      await show("Home");
    };
    if (!playedThisSeason && act.type === "match") {
      stalePhase = st.currentSeason > startSeason;
      if (stalePhase) stateStaleChecks(st, `${tag} pre-season`);
      const full = !light && (st.currentSeason === startSeason || FULL || st.currentSeason === startSeason + 1);
      await cp(`${tag}-pre`, `${tag} pre-season (week ${st.currentWeek})`, full ? { extra: people(st) } : { screens: ["Home", "Squad", "Fixtures", "LeagueTable", "Club", "Objectives", "Finances", "Transfers"], maxActions: 10 });
      stalePhase = false;
    }
    for (const w of midWeeks)
      if (st.currentWeek >= w && act.type === "match" && st.currentSeason <= lastSeason)
        await cp(`${tag}-mid${w}`, `${tag} mid-season (week ${st.currentWeek})`, FULL ? { extra: people(st) } : { screens: ["Home", "Squad", "Fixtures", "LeagueTable", "Transfers", "Finances", "Cup", "Mailbox", "Awards", "Club", "Staff", "Academy", "Sponsors"], maxActions: 12, extra: people(st) });
    const euro = act.type === "match" && st.matches.find((m) => m.id === act.matchId)?.isEuro;
    if (euro) await cp(`${tag}-euro`, `${tag} European night (week ${st.currentWeek})`, { screens: ["Home", "Fixtures", "Cup", "LeagueTable", "Mailbox"], maxActions: FULL ? 30 : 12 });
    if (st.cup?.winner && st.cup.season === st.currentSeason) await cp(`${tag}-cupfinal`, `${tag} after the cup final (week ${st.currentWeek})`, { screens: ["Home", "Cup", "Fixtures", "Mailbox", "Awards", "Club", "Finances"], maxActions: FULL ? 30 : 12 });
    if (act.type === "season_end") {
      await cp(`${tag}-end`, `${tag} season end (week ${st.currentWeek})`, { screens: ["Home", "Awards", "ClubOverview", "LeagueTable", "Objectives", "Cup", "Squad", "Fixtures", "Finances", "Mailbox", "Club"], maxActions: FULL ? 35 : light ? 8 : 15, extra: people(st).slice(0, light ? 1 : 2) });
      if (st.currentSeason >= lastSeason && !FULL && SEASONS === 1) {
        // (quick mode: the rollover itself, then the new season's first screens)
      } else if (st.currentSeason >= lastSeason) break;
    }
    if (st.currentSeason > lastSeason) break;
    // ── modals first
    ctx.scenario = `play ${tag} w${st.currentWeek}`;
    if (st.pendingEvent) {
      ctx.screen = "RandomEventModal";
      if (await tap(find(fromComp("RandomEventModal")), "event choice")) {
        progress.events++;
        continue;
      }
    }
    // In the red at the season's end (InsolvencyModal): quick sales, or move on
    if (st.insolvency) {
      ctx.screen = "InsolvencyModal";
      await S.fire(() => h.req("src/components/InsolvencyModal.js").openInsolvency());
      await S.advance(60);
      if (await tap(find((p) => /^insolvency-sell-/.test(p.testID || "")), "quick sale")) continue;
      if (await tap(byId("insolvency-leave"), "move on")) await tap(byId("insolvency-leave-confirm"), "move on: confirm");
      continue;
    }
    if (st.sacked) {
      progress.sacked++;
      ctx.screen = "SackedModal";
      auditScreen("sacked");
      if (await tap(find((p) => /^job-\d|^job-[^ac]/.test(p.testID || "") && p.testID !== "job-cancel"), "job offer")) await tap(byId("job-accept"), "job-accept");
      continue;
    }
    S.navLog.length = 0;
    ctx.screen = "Home";
    const cont = byId("continue-btn");
    if (!cont) {
      await show("Home");
      if (!byId("continue-btn")) {
        S.report("sweep", "no Continue button on Home");
        break;
      }
      continue;
    }
    progress.continues++;
    const prevSeason = st.currentSeason;
    await tap(cont, `continue (${act.type})`, act.type === "season_end" ? 1500 : 400);
    if (act.type === "season_end") {
      // the rollover loads squads from the database: let it settle
      for (let k = 0; k < 20 && S.game.state.currentSeason === prevSeason; k++) await S.advance(500);
      if (S.game.state.currentSeason === prevSeason) note("flow", "End Season didn't start the next season", `season ${prevSeason}`);
      else progress.seasons++;
      if (process.env.UI_DEBUG) log("   rollover: europe before", !!st.world?.europe, "ledger:", (S.game.state.finances || []).slice(0, 6).map((f) => `${f.description} ${f.amount}`).join(" | "));
      await show("Home");
      if (S.game.state.currentSeason > lastSeason) {
        // quick mode ends with a look at the new season
        stalePhase = true;
        stateStaleChecks(S.game.state, `S${S.game.state.currentSeason} after rollover`);
        await checkpoint(`S${S.game.state.currentSeason} after the rollover`, { screens: light ? ["Home", "Squad", "Fixtures", "LeagueTable", "Club", "Objectives", "Finances", "Cup"] : ["Home", "Squad", "Fixtures", "LeagueTable", "Club", "Objectives", "Transfers", "Finances", "Awards", "ClubOverview", "Mailbox", "Staff", "Academy", "Sponsors", "Cup"], maxActions: FULL ? 30 : light ? 8 : 15, extra: people(S.game.state).slice(0, 1) });
        stalePhase = false;
        break;
      }
      continue;
    }
    const go = S.navLog.find((n) => n.to);
    if (go?.to === "MatchDay") {
      progress.matches++;
      await show("MatchDay", go.params);
      const m = S.game.state.matches.find((x) => x.id === go.params?.matchId);
      const big = m && (m.isEuro || (m.isCup && /final/i.test(m.round || m.roundName || "")) || progress.matches % (FULL ? 9 : 15) === 1);
      let ok = false;
      if (big) {
        progress.live++;
        ok = await liveMatch(go);
      }
      if (!ok) {
        await tap(byId("instant-result"), "instant-result");
        await S.advance(300);
      }
      ctx.screen = "MatchDay";
      auditScreen("post-match");
      if (big) dump("MatchDay-post", { m: go.params?.matchId });
      if (!byId("post-continue")) note("flow", "match day never reached full time", go.params?.matchId);
      await tap(byId("post-continue"), "post-continue");
      await show("Home");
    } else if (go?.to === "Mailbox") {
      progress.mails++;
      await show("Mailbox", go.params);
      const reply = find((p) => /^mail-reply-0$/.test(p.testID || ""));
      if (!reply) note("flow", "must-answer mail has no reply button", JSON.stringify(go.params));
      await tap(reply, "mail-reply-0");
      await show("Home");
    } else if (go && go.to !== "Home") {
      await show(go.to, go.params);
      await show("Home");
    } else if (act.type === "advance") {
      ctx.screen = "Home";
      auditScreen(`after advance to week ${S.game.state.currentWeek}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  // Careers: a title contender (Europe, domestic cup, big budget) and a second-tier side
  // (promotion race, play-offs, ground grading). UI_TIER/UI_TEAM pick a single career.
  const one = process.env.UI_TIER || process.env.UI_TEAM;
  const plan = one
    ? [{ tier: process.env.UI_TIER || "ENG1", team: process.env.UI_TEAM || "Arsenal", seasons: SEASONS }]
    : [
        { tier: "ENG1", team: "Arsenal", seasons: SEASONS },
        { tier: "ENG2", team: "Leicester", seasons: FULL ? 2 : 1, light: !FULL },
      ];
  const careers = [];
  for (const c of plan) careers.push({ ...c, start: await h.worldCareer(c.tier, c.team, true) });
  await S.SQLITE.openDatabaseAsync();
  S.realTimers.setInterval(() => {
    if (S.wall() - S.lastProgress > 90000) {
      quiet.log(`\nSTUCK for 90 s at ${ctx.scenario} / ${ctx.screen} / ${ctx.action}`);
      process.exit(3);
    }
  }, 5000);
  S.installFakeClock();
  await S.mountApp();
  let end;
  for (const [i, c] of careers.entries()) {
    log(`ui playthrough: ${mine(c.start).name} (${c.tier}), ${c.seasons} season(s)${FULL ? ", full tours" : c.light ? ", light checkpoints" : ""}`);
    S.base = S.throughSave(c.start);
    followed.clear();
    S.collectConsole = true;
    await S.loadBase();
    if (i === 0) await S.selfTest();
    S.collectConsole = true;
    await play(c.seasons, c.light);
    S.collectConsole = false;
    end = S.game?.state;
    log(`   ended season ${end?.currentSeason} week ${end?.currentWeek}`);
  }
  await S.unmountApp();

  // ── Report
  Object.assign(console, quiet);
  const crashes = S.findings.filter((f) => f.kind !== "key" && f.kind !== "color");
  const keyWarn = S.findings.filter((f) => f.kind === "key" || f.kind === "color");
  const all = [...notes.values()];
  const hard = all.filter((n) => !SOFT.has(n.kind));
  const soft = all.filter((n) => SOFT.has(n.kind));
  console.log(`\nplayed: ${progress.continues} continues, ${progress.matches} matches (${progress.live} live), ${progress.mails} must-read mails, ${progress.events} events, ${progress.seasons} rollovers, ${progress.sacked} sackings; ended season ${end?.currentSeason} week ${end?.currentWeek}`);
  console.log(`${S.stats.screens} screen visits, ${S.stats.actions} actions in ${((S.wall() - T0) / 1000).toFixed(1)} s`);
  const byScreen = (list) => {
    const g = new Map();
    for (const n of list) (g.get(n.screen) || g.set(n.screen, []).get(n.screen)).push(n);
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };
  if (soft.length || keyWarn.length) {
    console.log(`\nWARNINGS (${soft.length + keyWarn.length}) — for review:`);
    for (const [scr, list] of byScreen(soft)) {
      console.log(`  ${scr}`);
      list.sort((a, b) => a.kind.localeCompare(b.kind)).forEach((n) => console.log(`    [${n.kind}] ${n.rule}${n.count > 1 ? ` ×${n.count}` : ""}: ${n.example}${n.where ? `  @ ${n.where}` : ""}  (${[...n.at].slice(0, 2).join("; ")})`));
    }
    keyWarn.forEach((f) => console.log(`  [${f.kind}] ${f.screen}: ${f.message}${f.where ? `  @ ${f.where}` : ""}`));
  }
  if (hard.length || crashes.length) {
    console.log(`\nFAILURES (${hard.length + crashes.length}):`);
    for (const [scr, list] of byScreen(hard)) {
      console.log(`  ${scr}`);
      list.forEach((n) => console.log(`    [${n.kind}] ${n.rule}${n.count > 1 ? ` ×${n.count}` : ""}: ${n.example}${n.where ? `  @ ${n.where}` : ""}  (${[...n.at].slice(0, 2).join("; ")})`));
    }
    crashes.forEach((f) => console.log(`  [${f.kind}] ${f.scenario} / ${f.screen} / ${f.action}\n      ${f.message}${f.where ? `\n      at ${f.where}` : ""}`));
    process.exit(1);
  }
  console.log("\nno crashes, no broken text");
  process.exit(0);
})().catch((e) => {
  Object.assign(console, quiet);
  console.error(e);
  process.exit(1);
});
