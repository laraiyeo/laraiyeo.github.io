// Draw ceremonies (utils/draws.js, components/draw/*): specs replay the
// draws the game already made (domestic cup rounds, European league phase and
// knockout stages) exactly, the manager's club is flagged, draw mails offer
// "Attend the draw" / "Just send me the results" without blocking Continue,
// the draw setting, old saves, generic specs (groups), and a stubbed render
// of every ceremony phase, the Draw screen, the invitation and Settings card.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (/(^|\/)UI$/.test(req) && /components/.test(parent?.filename || "")) return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};
let gameValue = null;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  if (/context[\\/]GameContext$/.test(request)) return { useGame: () => gameValue };
  return origLoad.call(this, request, ...rest);
};
const RN = require(path.join(stubDir, "react-native.js"));
class AnimValue {
  constructor(v) { this.v = v; }
  setValue(v) { this.v = v; }
  interpolate(c) { return { interpolated: c.outputRange?.length }; }
  stopAnimation(cb) { cb && cb(this.v); }
}
RN.Animated = { View: "Animated.View", Text: "Animated.Text", Value: AnimValue, timing: () => ({ start() {}, stop() {} }) };
RN.Easing = { inOut: () => (t) => t, quad: (t) => t, linear: (t) => t };
RN.useWindowDimensions = () => ({ width: 390, height: 844 });
const SVG = require(path.join(stubDir, "svg.js"));
Object.assign(SVG, { ClipPath: "ClipPath", TextPath: "TextPath", Polygon: "Polygon", Polyline: "Polyline", Ellipse: "Ellipse" });

// Hooks stubbed before any component loads (babel's interop copies React's exports at require time)
const React = require("react");
React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
React.useMemo = (fn) => fn();
React.useCallback = (fn) => fn;
React.useEffect = () => {};
React.useRef = (v) => ({ current: v });
React.useId = () => ":r1:";
React.useSyncExternalStore = (sub, get) => get();

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const S = (x) => String(x);

(async () => {
  const D = h.req("src/utils/draws.js");
  const C = h.req("src/utils/competitions.js");
  const gs = h.req("src/utils/gameState.js");
  const W = h.req("src/utils/weekFlow.js");
  const A = gs.gameActions;
  const dispatchState = (s, a) => gs.gameReducer(s, a);
  const noDrawBlocks = (s) => {
    const a = W.getContinueAction(s);
    return !W.pendingReplies(s).some((m) => m.draw) && !(a.type === "mail" && (s.mailbox || []).find((m) => m.id === a.mailId)?.draw);
  };

  console.log("== European league phase: the spec replays the stored draw");
  let s = await h.worldCareer("ENG1", "Liverpool", true);
  // (the board keeps faith: a sacking mid-season would stop the draws being tested)
  const trusted = (x) => (x.sacked ? x : { ...x, managerTrust: Math.max(80, x.managerTrust ?? 80), jobReview: null });
  const me = S(s.playerTeam);
  const season = s.currentSeason;
  const lpMail = s.mailbox.find((m) => m.id === `mail_euro_${season}_draw`);
  ok(lpMail && lpMail.draw?.status === "pending" && lpMail.draw.ref?.source === "euroLP", "league-phase mail is a draw invitation");
  const comp = s.world.europe.comps[s.euro.key];
  const myFixtures = s.matches.filter((m) => m.isEuro && m.euroStage === "md");
  const oppNames = myFixtures.map((m) => s.world.teams[S(S(m.homeTeam) === me ? m.awayTeam : m.homeTeam)]?.name).filter(Boolean);
  ok(lpMail && oppNames.every((n) => !lpMail.body.includes(n)) && oppNames.every((n) => lpMail.draw.resultBody.includes(n)), "invitation text doesn't give the opponents away; the results text is kept");
  ok(lpMail && lpMail.data?.kind === "fixtureList" && lpMail.data.compKey === comp.key, "results payload kept (with the competition key)");
  ok(noDrawBlocks(s), "the invitation doesn't block Continue");
  const lp = D.buildDrawSpec(s, D.resolveDrawRef(s, D.drawRefForMail(lpMail)));
  ok(lp && lp.kind === "leaguePhase" && lp.pots.length === 4 && lp.pots.every((p) => p.teams.length === comp.order.length / 4), `4 pots of ${comp.order.length / 4}`);
  ok(lp && lp.steps.length === comp.order.length && new Set(lp.steps.map((x) => x.team)).size === comp.order.length, "every club drawn exactly once");
  ok(lp && lp.steps.every((x, i) => i === 0 || lp.steps[i - 1].pot <= x.pot) && lp.steps.every((x) => lp.pots[x.pot].teams.includes(x.team)), "pot by pot, each ball from its own pot");
  const truth = {};
  comp.order.forEach((id) => (truth[S(id)] = []));
  C.leaguePhaseRounds(comp.order.length, comp.md).forEach((pairs) => pairs.forEach(([hi, ai]) => {
    truth[S(comp.order[hi])].push(`${comp.order[ai]}|H`);
    truth[S(comp.order[ai])].push(`${comp.order[hi]}|A`);
  }));
  const specOpp = (id) => (lp.result.opponents[id] || []).map((o) => `${o.id}|${o.home ? "H" : "A"}`).sort().join(",");
  ok(lp && comp.order.every((id) => specOpp(S(id)) === truth[S(id)].sort().join(",")), "every club's opponents and home/away match the competition's fixtures");
  const mine = myFixtures.map((m) => `${S(m.homeTeam) === me ? S(m.awayTeam) : S(m.homeTeam)}|${S(m.homeTeam) === me ? "H" : "A"}`).sort().join(",");
  ok(lp && specOpp(me) === mine && lp.mine === me, `manager's ${comp.md} opponents = his fixtures, club flagged`);
  ok(lp && D.myDraw(lp)?.opponents?.length === comp.md && D.myStepIndex(lp) === lp.steps.findIndex((x) => x.team === me), "myDraw / myStepIndex point at the manager's ball");
  ok(lp && lp.steps.every((x) => x.opponents.every((o) => o.pot === comp.order.map(String).indexOf(o.id) % 4)), "opponent pot labels follow the draw's pots");
  const before = JSON.stringify(comp);
  D.buildDrawSpec(s, { source: "euroLP", season, key: comp.key });
  ok(JSON.stringify(s.world.europe.comps[comp.key]) === before, "building a spec never changes the draw");

  console.log("== skip: just send me the results");
  let s2 = dispatchState(s, { type: D.drawActions.RESOLVE_DRAW_MAIL, payload: { id: lpMail.id, how: "skipped" } });
  let m2 = s2.mailbox.find((m) => m.id === lpMail.id);
  ok(m2.draw.status === "skipped" && m2.read && m2.body === lpMail.draw.resultBody && !("resultBody" in m2.draw), "skipping reveals the results text and marks it read");
  ok(JSON.stringify(s2.matches) === JSON.stringify(s.matches) && JSON.stringify(s2.world.europe) === JSON.stringify(s.world.europe), "resolving a mail doesn't touch fixtures or the competition");
  s2 = dispatchState(s, { type: D.drawActions.RESOLVE_DRAW_MAIL, payload: { id: lpMail.id, how: "attended" } });
  ok(s2.mailbox.find((m) => m.id === lpMail.id).draw.status === "attended", "attending records it too");
  ok(dispatchState(s2, { type: D.drawActions.RESOLVE_DRAW_MAIL, payload: { id: "nope" } }) === s2, "unknown mail id: no change");

  console.log("== domestic cup: play on (ignoring invitations) until we're in a draw");
  let cupMail = null;
  let blocked = false;
  for (let w = 0; w < 30 && !cupMail; w++) {
    s = h.playWeek(trusted(s)).s;
    if (!noDrawBlocks(s)) blocked = true;
    cupMail = s.mailbox.find((m) => /^mail_cupdraw_/.test(m.id) && m.draw?.status === "pending");
  }
  ok(!blocked, "draw invitations never block the week");
  ok(!!cupMail, `cup draw invitation arrived (${cupMail?.subject})`);
  if (cupMail) {
    const ref = D.drawRefForMail(cupMail);
    const spec = D.buildDrawSpec(s, ref);
    const r = s.cup.rounds[ref.round];
    const ms = r.matchIds.map((id) => s.matches.find((m) => m.id === id));
    ok(spec && spec.kind === "pairs" && spec.result.ties.length === ms.length, `${spec?.title}: ${ms.length} ties`);
    ok(spec && ms.every((m, k) => spec.result.ties[k].home === S(m.homeTeam) && spec.result.ties[k].away === S(m.awayTeam)), "every tie and home/away = the stored fixtures, in draw order");
    ok(spec && JSON.stringify(spec.result.byes) === JSON.stringify((r.byes || []).map(S)), "byes match");
    ok(spec && spec.pots.length === 1 && spec.pots[0].teams.every((id) => spec.teams[id].ball >= 1) && new Set(spec.pots[0].teams.map((id) => spec.teams[id].ball)).size === spec.pots[0].teams.length, "one bowl of uniquely numbered balls");
    const myMatch = ms.find((m) => S(m.homeTeam) === me || S(m.awayTeam) === me);
    const md = D.myDraw(spec);
    ok(md?.tie && md.tie.home === S(myMatch.homeTeam) && md.tie.away === S(myMatch.awayTeam) && md.home === (S(myMatch.homeTeam) === me), "manager's tie flagged with home/away");
    ok(spec && spec.steps[D.myStepIndex(spec)].slot.side === "home" && spec.steps[D.myStepIndex(spec)].slot.tie === md.index, "'My tie' starts at the tie's first ball");
    ok(spec.tvTie == null || ms[spec.tvTie].id === r.tvMatchId, "live-TV tie marked");
    const opp = s.world.teams[S(S(myMatch.homeTeam) === me ? myMatch.awayTeam : myMatch.homeTeam)]?.name || s.teams.find((t) => S(t.id) === S(S(myMatch.homeTeam) === me ? myMatch.awayTeam : myMatch.homeTeam))?.name;
    ok(!cupMail.body.includes(opp) && cupMail.draw.resultBody.includes(opp), "cup invitation hides the opponent; results text names it");
    const att = dispatchState(s, { type: D.drawActions.RESOLVE_DRAW_MAIL, payload: { id: cupMail.id, how: "attended" } });
    ok(att.mailbox.find((m) => m.id === cupMail.id).draw.status === "attended" && att.mailbox.find((m) => m.id === cupMail.id).body === cupMail.draw.resultBody, "attended: the mail shows the results");
  }

  console.log("== the season runs on; European knockout draws");
  let ended = false;
  const koSpecsChecked = new Set();
  const checkKO = (st) => {
    const ec = st.world.europe.comps;
    for (const c of Object.values(ec)) {
      (c.ko || []).forEach((stage, si) => {
        const k = `${c.key}${si}`;
        if (koSpecsChecked.has(k)) return;
        const spec = D.buildDrawSpec(st, { source: "euroKO", season: st.world.europe.season, key: c.key, stage: si });
        const final = stage.legs.length === 1;
        const good = spec && spec.result.ties.length === stage.ties.length && stage.ties.every((t, i) => spec.result.ties[i].home === S(final ? t.a : t.b) && spec.result.ties[i].away === S(final ? t.b : t.a));
        if (!good) { ok(false, `${c.key} ${stage.name}: spec ties = stored ties`); }
        koSpecsChecked.add(k);
      });
    }
  };
  let koMail = null;
  for (let w = 0; w < 60 && !ended; w++) {
    const r = h.playWeek(trusted(s));
    s = r.s;
    ended = r.ended;
    if (!noDrawBlocks(s)) blocked = true;
    checkKO(s);
    koMail = koMail || s.mailbox.find((m) => /^mail_euro_\d+_draw\d+$/.test(m.id) && m.draw?.ref?.source === "euroKO");
  }
  ok(ended && !blocked, "season reached its end with draw mails never blocking Continue");
  ok(koSpecsChecked.size >= 10, `knockout specs match the stored ties for every stage of every competition (${koSpecsChecked.size} stages)`);
  if (koMail) {
    const ref = koMail.draw.ref;
    const spec = D.buildDrawSpec(s, ref);
    const stage = s.world.europe.comps[ref.key].ko[ref.stage];
    const t = stage.ties.find((x) => S(x.a) === me || S(x.b) === me);
    const leg1 = s.matches.find((m) => m.id === `eu${ref.season}_ko${ref.stage}_l0`);
    const md = D.myDraw(spec);
    ok(md?.tie && md.tie.home === S(leg1.homeTeam) && md.tie.away === S(leg1.awayTeam) && S(leg1.homeTeam) === S(t.b), `${stage.name}: manager's tie = his first leg (home ${md?.home})`);
    ok(spec.legs === 2 && (ref.stage > 1 ? spec.pots.length === 1 : spec.pots.length === 2), "seeded / unseeded pots for the play-offs and Round of 16, one bowl after");
    ok(spec.steps.every((x) => spec.pots[x.pot].teams.includes(x.team)), "each ball comes from the right pot");
  } else console.log("  (manager went out before the knockouts: knockout mail not exercised)");

  console.log("== settings: always / never");
  let s3 = dispatchState(s, { type: D.drawActions.UPDATE_DRAW_SETTINGS, payload: { mode: "always" } });
  ok(D.getDrawMode(s3) === "always" && s3.settings?.draws?.mode === "always", "always attend saved");
  const fake = { id: "mail_cupdraw_99_1", subject: "x", body: "Results: v Someone", type: "cup", read: false, week: s.currentWeek, season: s.currentSeason };
  const inv = D.attachDraw(s3, fake, { source: "cup", season: 99, round: 1 }, { title: "Cup Round 2 draw" });
  ok(inv.draw.status === "pending" && inv.body !== fake.body && inv.draw.resultBody === fake.body, "always: still an invitation (opening it goes straight to the ceremony)");
  s3 = { ...s3, mailbox: [inv, ...s3.mailbox] };
  s3 = dispatchState(s3, { type: D.drawActions.UPDATE_DRAW_SETTINGS, payload: { mode: "never" } });
  ok(!s3.mailbox.some(D.isDrawInvite) && s3.mailbox.find((m) => m.id === inv.id).body === fake.body, "results only: waiting invitations are resolved");
  const inv2 = D.attachDraw(s3, fake, { source: "cup", season: 99, round: 1 });
  ok(inv2.draw.status === "skipped" && inv2.body === fake.body, "results only: new draw mails arrive with the results");
  ok(D.getDrawMode({}) === "ask" && D.getDrawMode({ settings: { draws: { mode: "bogus" } } }) === "ask", "old saves / junk: ask");
  ok(dispatchState(s3, { type: A.MARK_ALL_MAIL_READ }).settings.draws.mode === "never", "setting survives other actions");

  console.log("== old saves");
  const oldCup = { id: `mail_cupdraw_${s.currentSeason}_1`, type: "cup", body: "x", season: s.currentSeason };
  ok(JSON.stringify(D.drawRefForMail(oldCup)) === JSON.stringify({ source: "cup", season: s.currentSeason, round: 1 }), "old cup draw mail: draw inferred from its id");
  const oldEuro = D.resolveDrawRef({ euro: { season: 3, key: "UEL" } }, D.drawRefForMail({ id: "mail_euro_3_draw1" }));
  ok(oldEuro?.source === "euroKO" && oldEuro.key === "UEL" && oldEuro.stage === 1, "old European draw mail: competition from the save");
  ok(D.drawRefForMail({ id: "mail_match_1" }) === null && D.drawRefForMail(null) === null, "other mail: no draw");
  ok(D.buildDrawSpec(s, { source: "cup", season: 1234, round: 0 }) === null && D.buildDrawSpec(s, { source: "nope" }) === null && D.buildDrawSpec({}, { source: "euroLP", season: 1, key: "UCL" }) === null, "gone / unknown draws: null, no crash");
  ok(D.resolveDrawMail({ id: "a", body: "b" }) .body === "b", "resolving a mail without a draw: unchanged");

  console.log("== generic specs (fed in by other features)");
  const T = (i) => ({ id: `t${i}`, name: `Team ${i}`, color: "#123456" });
  const groupSpec = D.normalizeDrawSpec({
    id: "wc:groups", comp: "World Cup", title: "Group stage draw", kind: "groups", mine: "t5", groups: ["Group A", "Group B"],
    pots: [{ name: "Pot 1", teams: [T(1), T(2)] }, { name: "Pot 2", teams: [T(3), T(4)] }, { name: "Pot 3", teams: [T(5), T(6)] }],
    steps: [1, 2, 3, 4, 5, 6].map((i) => ({ team: `t${i}`, pot: Math.floor((i - 1) / 2), slot: { group: (i + 1) % 2, pos: Math.floor((i - 1) / 2) } })),
  });
  ok(groupSpec && JSON.stringify(groupSpec.result.groups.map((g) => g.teams)) === JSON.stringify([["t1", "t3", "t5"], ["t2", "t4", "t6"]]), "groups spec: result built from the steps");
  ok(D.myDraw(groupSpec)?.group?.name === "Group A", "groups spec: the manager's group");
  const sfSpec = D.normalizeDrawSpec({ id: "sc:sf", comp: "Super Cup", title: "Semi-final draw", kind: "pairs", steps: [{ team: T(1), slot: { tie: 0, side: "home" } }, { team: T(2), slot: { tie: 0, side: "away" } }, { team: { id: 7, name: "Seven" }, slot: { tie: 1, side: "home" } }, { team: T(4), slot: { tie: 1, side: "away" } }] });
  ok(sfSpec && sfSpec.pots.length === 1 && sfSpec.pots[0].teams.length === 4 && sfSpec.result.ties[1].home === "7" && sfSpec.teams["7"].name === "Seven", "pairs spec without pots: one bowl, inline teams, ids as strings");
  ok(D.normalizeDrawSpec({ kind: "pairs", steps: [] }) === null && D.normalizeDrawSpec({ kind: "weird", steps: [{ team: 1 }] }) === null && D.normalizeDrawSpec(null) === null, "invalid specs rejected");
  ok(D.buildDrawSpec(s, { spec: { kind: "pairs", steps: [{ team: T(1), slot: { tie: 0, side: "home" } }] } })?.steps.length === 1, "inline { spec } refs");
  D.registerDrawSource("testSrc", (st, ref) => ({ kind: "pairs", comp: "X", title: "Y", steps: [{ team: T(ref.n), slot: { tie: 0, side: "home" } }, { team: T(9), slot: { tie: 0, side: "away" } }] }));
  ok(D.buildDrawSpec(s, { source: "testSrc", n: 3 })?.result.ties[0].home === "t3", "registerDrawSource plugs a builder in");
  const ce = h.req("src/components/draw/DrawCeremony.js");
  let pos = { step: 0, phase: "intro" };
  const seen = [];
  for (let i = 0; i < 50 && pos.phase !== "done"; i++) { pos = ce.nextPosition(lp, pos.step, pos.phase); seen.push(pos.phase); }
  ok(seen.slice(0, 6).join(",") === "pick,open,reveal,assign,place,pick", `league-phase ball sequence: ${seen.slice(0, 6).join(" → ")}`);
  pos = { step: 0, phase: "intro" };
  const seq2 = [];
  for (let i = 0; i < 40 && pos.phase !== "done"; i++) { pos = ce.nextPosition(sfSpec, pos.step, pos.phase); seq2.push(pos.phase); }
  ok(seq2.filter((p) => p === "pick").length === 4 && seq2[seq2.length - 1] === "done" && !seq2.includes("assign"), "pairs: 4 balls, no assign phase, ends done");
  ok(/Team 1 v Team 2/.test(ce.captionFor(sfSpec, 1, "reveal").text) && /will play/.test(ce.captionFor(sfSpec, 1, "pick").text), "announcer: 'Team 1 will play…' then 'Team 1 v Team 2'");

  console.log("== final-four super cup (Supercopa): semi-final draw invitation");
  let scSpec = null;
  {
    let x0 = await h.worldCareer("ESP1", "Barcelona", true);
    const meE = S(x0.playerTeam);
    const order = [x0.playerTeam, ...(x0.league || []).map((e) => e.teamId).filter((id) => S(id) !== meE)];
    const league = order.map((id, i) => ({ ...x0.league.find((e) => e.teamId === id), played: 38, won: 30 - i, drawn: 0, lost: 8 + i, points: 3 * (30 - i), goalsFor: 60 - i, goalsAgainst: 30, goalDifference: 30 - i }));
    const x = await h.nextSeason({ ...x0, league, cup: { ...x0.cup, season: x0.currentSeason, winner: order[5], runnerUp: order[9] }, currentWeek: 38 });
    const cup = x.world.superCups?.list?.Spain;
    const scMail = x.mailbox.find((m) => m.id === `mail_sc_${x.currentSeason}_Spain_fixture`);
    ok(cup?.format === "four" && scMail?.draw?.status === "pending" && scMail.draw.ref?.source === "superCup", "Supercopa fixture mail is a draw invitation");
    const sf = x.matches.find((m) => m.id === cup?.user?.matchIds?.sf);
    const oppId = sf && (S(sf.homeTeam) === meE ? S(sf.awayTeam) : S(sf.homeTeam));
    const oppName = oppId && (x.teams.find((t) => S(t.id) === oppId)?.name || x.world.teams[oppId]?.name);
    ok(scMail && oppName && !scMail.subject.includes(oppName) && !scMail.body.includes(oppName) && scMail.draw.resultSubject.includes(oppName), "subject and text keep the opponent back until the draw");
    scSpec = D.buildDrawSpec(x, D.drawRefForMail(scMail));
    ok(scSpec && scSpec.result.ties.length === 2 && cup.semis.every((t, k) => scSpec.result.ties[k].home === S(t.h) && scSpec.result.ties[k].away === S(t.a)), "spec ties = stored semi-finals (1 v 4, 2 v 3)");
    const md = D.myDraw(scSpec);
    ok(md?.tie && md.tie.home === S(sf.homeTeam) && md.tie.away === S(sf.awayTeam), "manager's semi-final flagged");
    const back = D.resolveDrawMail(scMail, "skipped");
    ok(back.subject === scMail.draw.resultSubject && back.body === scMail.draw.resultBody, "results: original subject and text back");
    const old = { ...back, draw: undefined };
    ok(D.drawRefForMail(old)?.source === "superCup" && D.buildDrawSpec(x, D.drawRefForMail(old)), "old super cup fixture mail: draw inferred");
    ok(D.availableDraws(x).some((d) => d.ref.source === "superCup"), "listed in the draw room");
  }

  console.log("== smoke render (stubbed react-native)");
  const noNaN = (x) => typeof x === "string" && x.length > 0 && !/NaN|undefined|Infinity/.test(x);
  function render(el, out, depth = 0) {
    if (depth > 160 || el == null || typeof el === "boolean") return;
    if (Array.isArray(el)) return el.forEach((x) => render(x, out, depth + 1));
    if (typeof el !== "object") return void out.push(String(el));
    const { type, props = {} } = el;
    if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, out, depth + 1);
    if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return render(type(props), out, depth + 1);
    if (type === "FlatList") return (props.data || []).slice(0, 5).forEach((item, index) => render(props.renderItem({ item, index }), out, depth + 1));
    if (typeof type === "string" && props.d != null && !noNaN(String(props.d))) out.push("!!BAD_PATH");
    if (typeof type === "string" && props.style && /NaN/.test(JSON.stringify(props.style))) out.push("!!BAD_STYLE");
    if (props.testID) out.push(`#${props.testID}`);
    render(props.children, out, depth + 1);
  }
  const txt = (el) => { const o = []; render(el, o); return o.join(" "); };
  const E = React.createElement;
  gameValue = { state: s, dispatch: () => {} };
  const cupSpec = cupMail ? D.buildDrawSpec(s, D.drawRefForMail(cupMail)) : null;
  const koSpec = D.buildDrawSpec(s, { source: "euroKO", season: s.world.europe.season, key: s.euro.key, stage: 0 });
  const specs = [["league phase", lp], ["cup", cupSpec], ["knockout", koSpec], ["groups", groupSpec], ["pairs (inline)", sfSpec], ["super cup", scSpec]].filter(([, x]) => x);
  for (const [name, spec] of specs) {
    const phases = ["intro", "pick", "open", "reveal", ...(spec.kind === "leaguePhase" ? ["assign"] : []), "place", "done"];
    const mid = Math.floor(spec.steps.length / 2);
    const outs = phases.map((ph) => {
      // initialStep/initialPhase feed useState's initialiser
      const out = txt(E(ce.default, { spec, autoPlay: false, initialStep: ph === "done" ? spec.steps.length : mid, initialPhase: ph, initialAnim: 0.5, onDone() {}, onClose() {} }));
      return out;
    });
    const bad = outs.findIndex((o) => o.includes("!!BAD"));
    ok(bad < 0, `${name}: every phase renders cleanly (${phases.join(", ")})${bad >= 0 ? ` — bad in ${phases[bad]}` : ""}`);
    const midTeam = spec.teams[spec.steps[mid].team].name;
    ok(outs[phases.indexOf("reveal")].includes(midTeam) && outs[phases.indexOf("reveal")].includes("#draw-stage"), `${name}: the revealed slip names ${midTeam}`);
    const doneOut = outs[outs.length - 1];
    ok(/THE DRAW IS COMPLETE/.test(doneOut) && doneOut.includes("#draw-done") && (!spec.mine || !D.myDraw(spec) || doneOut.includes("#draw-my-card")), `${name}: summary with ${spec.mine && D.myDraw(spec) ? "the manager's draw card" : "the result"}`);
    if (spec.kind === "leaguePhase") ok(outs[phases.indexOf("assign")].includes("#draw-fan"), "league phase: the opponents fan out during 'assign'");
    if (spec.kind === "pairs" && D.myStepIndex(spec) > 0) {
      const early = txt(E(ce.default, { spec, autoPlay: false, initialStep: 0, initialPhase: "pick" }));
      ok(early.includes("#draw-skip-mine") && early.includes("#draw-pause") && early.includes("#draw-speed-4") && early.includes("#draw-skip"), `${name}: controls (pause, 1×/2×/4×, my tie, skip)`);
    }
  }

  const DrawScreen = h.req("src/screens/DrawScreen.js").default;
  const nav = { navigate() {}, goBack() {}, setParams() {}, canGoBack: () => true };
  ok(txt(E(DrawScreen, { navigation: nav, route: { params: { ref: { source: "euroLP", season: s.world.europe.season, key: s.euro.key } } } })).includes("#draw-ceremony"), "Draw screen opens a ceremony from a ref");
  ok(txt(E(DrawScreen, { navigation: nav, route: { params: { spec: sfSpec } } })).includes("#draw-ceremony"), "Draw screen opens an inline spec");
  const listOut = txt(E(DrawScreen, { navigation: nav, route: { params: {} } }));
  ok(/Draws/.test(listOut) && /League phase/.test(listOut), "Draw screen without a draw lists this season's draws");
  ok(/no longer available/.test(txt(E(DrawScreen, { navigation: nav, route: { params: { ref: { source: "cup", season: 999, round: 0 } } } }))), "a draw that's gone: a note, no crash");

  const MD = h.req("src/components/MailDetail.js");
  const DI = h.req("src/components/draw/DrawInvite.js");
  const navCalls = [];
  const mnav = (scr, p) => navCalls.push([scr, p]);
  const pendingMail = cupMail || lpMail;
  const pendingState = { ...s, mailbox: [pendingMail, ...s.mailbox.filter((m) => m.id !== pendingMail.id)], cup: s.cup };
  const pOut = txt(E(MD.MailDataView, { data: pendingMail.data, state: pendingState, dispatch() {}, nav: mnav, mail: pendingMail }));
  ok(pOut.includes("#draw-invite") && /Attend the draw/.test(pOut) && /Just send me the results/.test(pOut) && !pOut.includes("#mail-ctx-cupdraw"), "pending draw mail: invitation with attend / results, results hidden");
  const resolved = D.resolveDrawMail(pendingMail, "skipped");
  const rOut = txt(E(MD.MailDataView, { data: resolved.data, state: s, dispatch() {}, nav: mnav, mail: resolved }));
  ok(!rOut.includes("#draw-invite") && (pendingMail.data.kind !== "cupDraw" || rOut.includes("#mail-ctx-cupdraw")), "resolved: the results card shows");
  ok(rOut.includes("#draw-watch") === !!D.buildDrawSpec(s, D.resolveDrawRef(s, D.drawRefForMail(resolved))), "resolved: 'Watch the draw' while the draw can still be rebuilt");
  const oldMail = { id: "mail_cupdraw_1_0", type: "cup", subject: "Cup draw", body: "You've been drawn…", season: 1, week: 1, data: { kind: "cupDraw", cup: "FA Cup", round: "First Round", ties: [], byes: [] } };
  ok(!txt(E(MD.MailDataView, { data: oldMail.data, state: s, dispatch() {}, nav: mnav, mail: oldMail })).includes("!!BAD"), "old-save draw mail (no draw field) renders");
  const goneInvite = D.attachDraw(s, { ...oldMail, id: "mail_x" }, { source: "cup", season: 777, round: 0 });
  const gOut = txt(E(MD.MailDataView, { data: goneInvite.data, state: s, dispatch() {}, nav: mnav, mail: goneInvite }));
  ok(gOut.includes("#draw-invite") && !gOut.includes("#draw-attend") && gOut.includes("#draw-skip-results"), "invitation whose draw is gone: only 'send me the results'");
  ok(txt(E(MD.MailTypeContext, { mail: { ...goneInvite, data: undefined }, state: s, nav: mnav })).includes("#draw-invite"), "draw mail without a payload view: invitation via the type context");
  ok(txt(E(DI.DrawSettingsCard, {})).includes("#settings-draws-always"), "Settings card renders the three draw modes");

  console.log(fails ? `\n${fails} draw test(s) FAILED` : "\nall draw tests passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
