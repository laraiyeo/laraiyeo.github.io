// UI round 7:
//  1. Budgets: a department whose chair is empty can't have its budget set
//     (Club Office card locked with a "Hire a …" note, SET_BUDGET refused), it
//     runs on the lowest preset while empty, and a new hire starts from there.
//  2. Academy: lock / unlock a prospect (TOGGLE_ACADEMY_LOCK by id), and a
//     locked prospect survives an auto-release intake; the lock buttons are
//     reachable (card toggle, sheet footer outside the scroll).
//  3. Finances "A usual week": the explanation for a tapped segment sits under
//     its own bar (In or Out), under the segment, never past the card's edge.
//  4. Mail: a club wanting one of your staff shows that member's profile, not
//     the "Your staff" list (new letters carry a payload; old ones are matched
//     by name).
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

// react-native / icons / svg / UI stubs, plus in-memory GameContext and
// expo-linear-gradient, so components can be called in node
const stubDir = path.join(__dirname, "_stubs");
const fake = (name, exports) => {
  const file = path.join(stubDir, `__virtual_${name}.js`);
  require.cache[file] = { id: file, filename: file, loaded: true, exports, children: [], paths: [] };
  return file;
};
const FAKE_CTX = fake("gamecontext", { useGame: () => ({ state: {}, dispatch: () => {} }) });
const FAKE_GRADIENT = fake("lineargradient", { LinearGradient: "LinearGradient" });
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (req === "expo-linear-gradient") return FAKE_GRADIENT;
  if (/context[\\/]GameContext$/.test(req)) return FAKE_CTX;
  if (/components[\\/]UI$/.test(req) || req === "./UI") return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

// Expand an element tree (plain function components) and collect its text.
function texts(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el === "boolean") return out;
  if (Array.isArray(el)) {
    el.forEach((x) => texts(x, out, depth + 1));
    return out;
  }
  if (typeof el !== "object") {
    out.push(String(el));
    return out;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return texts(type(props || {}), out, depth + 1);
  if (props?.testID) out.push(`#${props.testID}`);
  texts(props?.children, out, depth + 1);
  texts(props?.right, out, depth + 1);
  texts(props?.extra, out, depth + 1);
  return out;
}
// Every host element (after expanding function components), for prop checks.
function hosts(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el !== "object") return out;
  if (Array.isArray(el)) {
    el.forEach((x) => hosts(x, out, depth + 1));
    return out;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return hosts(type(props || {}), out, depth + 1);
  out.push(el);
  hosts(props?.children, out, depth + 1);
  return out;
}
const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.flat(5).filter((x) => x && typeof x === "object")) : st || {});

(async () => {
  const React = require("react");
  React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
  const gs = h.req("src/utils/gameState.js");
  const B = h.req("src/utils/budgets.js");
  const SS = h.req("src/utils/staffSystem.js");
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
  const base = await h.career("Premier League", "Tottenham");

  // ── 1. Budgets need someone in the chair ──
  {
    let s = base;
    ok(!s.staff.mediaOfficer && !!s.staff.youthCoach, "start: no media officer, a head of youth");
    ok(B.budgetChairEmpty(s, "media") && !B.budgetChairEmpty(s, "youth") && !B.budgetChairEmpty(s, "winBonus"), "budgetChairEmpty: media empty, youth filled, win bonus has no chair");
    // An empty chair runs on the lowest preset, whatever was stored
    const stored = { ...s, budgets: { ...s.budgets, media: "big" } };
    ok(B.budgetIndex(stored, "media") === 0 && B.budgetAmount(stored, "media") === 0, "empty media chair: counts as the lowest preset (nothing spent)");
    ok(!B.weeklyBudgetLines(stored).some((l) => l.key === "media"), "empty media chair: no weekly media spend");
    // The reducer refuses to set it
    const tried = gs.gameReducer(s, { type: "SET_BUDGET", payload: { key: "media", preset: "big" } });
    ok(tried.budgets?.media === s.budgets?.media, `SET_BUDGET refused for an empty chair (media stays ${s.budgets?.media})`);
    // …but a filled chair can be set
    const youth = gs.gameReducer(s, { type: "SET_BUDGET", payload: { key: "youth", preset: "big" } });
    ok(youth.budgets.youth === "big" && B.budgetIndex(youth, "youth") === 3, "SET_BUDGET works with someone in the chair");
    // Win bonus is the squad's: always settable
    const wb = gs.gameReducer(s, { type: "SET_BUDGET", payload: { key: "winBonus", preset: "big" } });
    ok(wb.budgets.winBonus === "big", "win bonus can always be set");

    // Release the head of youth: the youth budget drops to the minimum and locks
    let fired = gs.gameReducer(youth, { type: "FIRE_STAFF", payload: { role: "youthCoach" } });
    ok(!fired.staff.youthCoach, "head of youth released");
    ok(B.budgetIndex(fired, "youth") === 0 && !B.weeklyBudgetLines(fired).some((l) => l.key === "youth"), "released: youth budget runs on the minimum (no spend)");
    const again = gs.gameReducer(fired, { type: "SET_BUDGET", payload: { key: "youth", preset: "decent" } });
    ok(B.budgetIndex(again, "youth") === 0 && again.budgets.youth === fired.budgets.youth, "released: can't set the youth budget");

    // Hire a new head of youth: the department starts from the lowest preset (not the old "Big")
    const cand = SS.enrichCandidate({ ...SS.candidateFor("youthCoach", 70), role: "youthCoach" });
    fired = { ...fired, teams: fired.teams.map((t) => (t.id === fired.playerTeam ? { ...t, budget: 1e9 } : t)) };
    const hired = gs.gameReducer(fired, { type: "HIRE_STAFF", payload: { candidate: cand } });
    ok(!!hired.staff.youthCoach, "new head of youth hired");
    ok(hired.budgets.youth === B.BUDGETS.youth.presets[0].id && B.budgetIndex(hired, "youth") === 0, `new hire starts from the lowest preset (${hired.budgets.youth})`);
    const set = gs.gameReducer(hired, { type: "SET_BUDGET", payload: { key: "youth", preset: "decent" } });
    ok(set.budgets.youth === "decent", "…and the budget can be set again");
    // Replacing someone (chair never empty) keeps the budget
    const cand2 = SS.enrichCandidate({ ...SS.candidateFor("youthCoach", 70), role: "youthCoach" });
    const replaced = gs.gameReducer(set, { type: "HIRE_STAFF", payload: { candidate: cand2 } });
    ok(replaced.budgets.youth === "decent", "replacing a head of youth keeps the budget");
    ok(B.budgetsForNewChair(set, "youthCoach") === set, "budgetsForNewChair: no change while the chair is filled");

    // Club Office card: locked options, a "Hire a …" note and a button to find one
    const CO = h.req("src/screens/ClubOfficeScreen.js");
    const card = React.createElement(CO.BudgetCard, { k: "media", state: s, dispatch: () => {}, budget: 1e9, onFind: () => {} });
    const view = texts(card).join(" ");
    ok(view.includes("#office-budget-media-vacant") && /Hire a media officer to set this budget/i.test(view), "office card: vacant note \"Hire a media officer to set this budget\"");
    ok(view.includes("#office-budget-media-find"), "office card: a button to find one");
    const segBtns = hosts(card).filter((e) => /^office-budget-media-preset-\d$/.test(e.props?.testID || ""));
    ok(segBtns.length === 4 && segBtns.every((e) => e.props.disabled === true), "office card: all four presets disabled");
    let sent = 0;
    const card2 = React.createElement(CO.BudgetCard, { k: "media", state: s, dispatch: () => sent++, budget: 1e9 });
    hosts(card2).filter((e) => /^office-budget-media-preset-\d$/.test(e.props?.testID || "")).forEach((e) => e.props.onPress?.());
    ok(sent === 0, "office card: pressing a preset dispatches nothing while the chair is empty");
    const filled = texts(React.createElement(CO.BudgetCard, { k: "youth", state: s, dispatch: () => {}, budget: 1e9 })).join(" ");
    ok(!filled.includes("#office-budget-youth-vacant"), "office card: no vacant note when the chair is filled");
    const youthBtns = hosts(React.createElement(CO.BudgetCard, { k: "youth", state: s, dispatch: () => {}, budget: 1e9 })).filter((e) => /^office-budget-youth-preset-\d$/.test(e.props?.testID || ""));
    ok(youthBtns.length === 4 && youthBtns.every((e) => !e.props.disabled), "office card: presets enabled with someone in the chair");
  }

  // ── 2. Academy lock / unlock ──
  {
    let s = base;
    const acad = mine(s).academyPlayers || [];
    ok(acad.length >= 2, `academy has prospects (${acad.length})`);
    const [a, b] = acad;
    s = gs.gameReducer(s, { type: gs.gameActions.TOGGLE_ACADEMY_LOCK, payload: { playerId: a.id } });
    const lockedA = mine(s).academyPlayers.find((p) => p.id === a.id);
    ok(lockedA.locked === true, "TOGGLE_ACADEMY_LOCK locks a prospect");
    ok(mine(s).academyPlayers.filter((p) => p.locked).length === 1, "…and only that one");
    const s2 = gs.gameReducer(s, { type: gs.gameActions.TOGGLE_ACADEMY_LOCK, payload: { playerId: a.id } });
    ok(!mine(s2).academyPlayers.find((p) => p.id === a.id).locked, "pressing again unlocks him");
    const s3 = gs.gameReducer(s, { type: gs.gameActions.TOGGLE_ACADEMY_LOCK, payload: { playerId: a.id, locked: true } });
    ok(s3 === s, "explicit locked:true on a locked prospect changes nothing");
    const s4 = gs.gameReducer(s, { type: gs.gameActions.TOGGLE_ACADEMY_LOCK, payload: { playerId: "nobody" } });
    ok(s4 === s, "unknown prospect: no change");
    // Survives other actions and a week
    let w = gs.gameReducer(s, { type: gs.gameActions.MARK_MAIL_READ, payload: s.mailbox?.[0]?.id });
    w = h.playWeek(w).s;
    ok(mine(w).academyPlayers.find((p) => p.id === a.id)?.locked === true, "the lock survives a week");

    // What a lock protects against: an auto-release intake lets every unlocked prospect go
    const A = h.req("src/utils/academy.js");
    const young = mine(s).academyPlayers.map((p) => ({ ...p, age: 15 }));
    const intake = A.runAcademyIntake(young, { mode: "release", ctx: { level: 3 }, rng: () => 0.5 });
    ok(intake.academyPlayers.some((p) => p.id === a.id), "auto-release intake: the locked prospect stays");
    ok(intake.released.some((p) => p.id === b.id) && !intake.released.some((p) => p.id === a.id), "auto-release intake: unlocked ones are released, the locked one isn't");

    // The screen: lock by id, a toggle on each card, the sheet's buttons outside its scroll
    const ac = src("src/screens/AcademyScreen.js");
    ok(/type: gameActions\.TOGGLE_ACADEMY_LOCK/.test(ac), "Academy screen dispatches TOGGLE_ACADEMY_LOCK (not a whole-list copy)");
    ok(/testID=\{`prospect-lock-\$\{p\.id\}`\}/.test(ac) && /onToggleLock=\{handleToggleLock\}/.test(ac), "prospect cards have a one-tap lock toggle");
    const sheet = ac.slice(ac.indexOf("{/* Detail Modal */}"));
    const scrollEnd = sheet.indexOf("</ScrollView>");
    const lockBtn = sheet.indexOf('testID="academy-detail-lock"');
    ok(scrollEnd > 0 && lockBtn > scrollEnd, "detail sheet: Lock button sits below the scroll (always on screen)");
    ok(!/onPress=\{\(e\) => e\.stopPropagation\(\)\}/.test(sheet), "detail sheet: no Pressable wrapped round the sheet's scroll");
  }

  // ── 3. Finances: the explanation sits under its own bar and segment ──
  {
    const CH = h.req("src/components/Charts.js");
    const FB = h.req("src/utils/flowBar.js");
    const L = (o) => CH.calloutLayout(o);
    let r = L({ start: 210, width: 90, barWidth: 300, boxWidth: 230 });
    ok(r.boxLeft === 70 && r.boxLeft + r.boxWidth <= 300, `right-end segment: box slid left to stay on the card (left ${r.boxLeft}, width ${r.boxWidth})`);
    ok(r.caretLeft >= r.boxLeft && r.caretLeft + 12 <= r.boxLeft + r.boxWidth && Math.abs(r.caretLeft + 6 - 255) < 1, `…caret points at the segment's middle (${r.caretLeft + 6})`);
    r = L({ start: 0, width: 40, barWidth: 300, boxWidth: 230 });
    ok(r.boxLeft === 0 && r.caretLeft >= 0, "left-end segment: box starts at the bar's left edge");
    r = L({ start: 120, width: 60, barWidth: 400, boxWidth: 230 });
    ok(r.boxLeft === 35, `middle segment: box centred under it (left ${r.boxLeft})`);
    r = L({ start: 100, width: 50, barWidth: 150, boxWidth: 230 });
    ok(r.boxWidth === 150 && r.boxLeft === 0, "bar narrower than the box: the box shrinks to the bar");
    ok(JSON.stringify(CH.segmentStarts([{ px: 10 }, { px: 30 }, { px: 5 }])) === "[0,10,40]", "segmentStarts: running left edges");

    const F = h.req("src/screens/FinancesScreen.js");
    const flow = { in: 1000, outTotal: 600, income: [{ key: "tv", label: "TV", amount: 700 }, { key: "merch", label: "Merch", amount: 300 }], out: [{ key: "wages", label: "Wages", amount: 600 }] };
    const lay = (list, scale) => FB.layoutSegments(list.map((x) => ({ ...x, shade: { bg: "#000", ink: "#fff" } })), { scale, barWidth: 300, variants: (x) => [x.label] });
    const inSegs = lay(flow.income, 1000);
    const el = F.PickCallout({ side: "in", segs: inSegs, pickKey: "merch", barW: 300, flow, color: "#0f0" });
    const all = hosts(el);
    const box = all.find((e) => /finances-in-pick-text/.test(e.props?.testID || ""));
    const boxView = all.find((e) => flat(e.props?.style).paddingHorizontal === 9);
    ok(!!box && texts(el).join(" ").includes("Merch brings in") && texts(el).join(" ").includes("30% of income"), "In callout: what the segment is and its share of income");
    ok(flat(boxView?.props?.style).marginLeft === 70 && flat(boxView?.props?.style).width === 230, `In callout under the Merch segment, inside the card (left ${flat(boxView?.props?.style).marginLeft})`);
    const outEl = F.PickCallout({ side: "out", segs: lay(flow.out, 1000), pickKey: "wages", barW: 300, flow, color: "#f00" });
    ok(texts(outEl).join(" ").includes("#finances-out-pick") && texts(outEl).join(" ").includes("100% of spending"), "Out callout: its own testID and share of spending");
    ok(F.PickCallout({ side: "in", segs: inSegs, pickKey: "nope", barW: 300, flow, color: "#0f0" }) === null, "unknown segment: no callout");

    const fs_ = src("src/screens/FinancesScreen.js");
    const inBar = fs_.indexOf('<FlowBar segs={inSegs} side="in"');
    const inCall = fs_.indexOf('<PickCallout side="in"');
    const outHead = fs_.indexOf("{/* Out:");
    const outBar = fs_.indexOf("segs={outSegs}");
    const outCall = fs_.indexOf('<PickCallout side="out"');
    ok(inBar > 0 && inCall > inBar && inCall < outHead, "In explanation renders right under the In bar");
    ok(outBar > 0 && outCall > outBar, "Out explanation renders right under the Out bar");
    ok(!/\{sel && \(/.test(fs_), "no shared explanation line under both bars any more");
  }

  // ── 4. Mail: a club wants one of your staff ──
  {
    const MD = h.req("src/components/MailDetail.js");
    const LT = h.req("src/utils/letters.js");
    const s = base;
    const role = "youthCoach";
    const m = s.staff[role];
    const poach = { role, id: m.id, name: m.name, club: "Arsenal", current: m.wage, wage: m.wage * 1.35, promiseTime: false, member: { ...m, role } };
    const pick = LT.pickLetter(s, { poach });
    ok(pick.letter?.deckId === "poach" && pick.letter.data?.kind === "staffPoach" && pick.letter.data.role === role && pick.letter.data.staffId === m.id, "poach letter carries a staffPoach payload (role, id)");
    ok(MD.MAIL_DATA_KINDS.has("staffPoach"), "staffPoach has a mail view");
    const mail = { id: `mail_letter_poach_${s.currentSeason}_${s.currentWeek}`, type: "staff", subject: pick.letter.subject, body: pick.letter.body, data: pick.letter.data, requiresReply: true, choices: pick.letter.choices };
    const view = texts(React.createElement(MD.MailDataView, { data: mail.data, state: s, dispatch: () => {}, nav: () => {}, mail })).join(" ");
    ok(view.includes("#mail-ctx-staffpoach") && view.includes(m.name), `poach mail shows ${m.name}`);
    ok(view.includes("#mail-poach-detail") && /Character/.test(view) && /Contract/.test(view) && /Mood/.test(view), "poach mail shows the member's profile (character, contract, mood…)");
    ok(view.includes("#mail-poach-member") && /Head of Youth|Youth/i.test(view), "poach mail: role and stars bubble");
    ok(/Arsenal offer/.test(view) && /You pay/.test(view), "poach mail: their offer next to what you pay");
    ok(!/YOUR STAFF/.test(view), "poach mail: not the generic \"Your staff\" list");
    // Answered "Wish them well": he's gone, the snapshot still shows who it was
    const gone = { ...s, staff: Object.fromEntries(Object.entries(s.staff).filter(([k]) => k !== role)) };
    const goneView = texts(React.createElement(MD.MailDataView, { data: mail.data, state: gone, dispatch: () => {}, nav: () => {}, mail: { ...mail, answered: "Wish them well" } })).join(" ");
    ok(goneView.includes("#mail-poach-gone") && goneView.includes(m.name) && goneView.includes("#mail-poach-detail"), "after he leaves: \"Left the club\" with his profile kept");
    // Matched: on the new wage
    const matched = { ...s, staff: { ...s.staff, [role]: { ...m, wage: poach.wage } } };
    ok(texts(React.createElement(MD.MailDataView, { data: mail.data, state: matched, dispatch: () => {}, nav: () => {}, mail })).join(" ").includes("#mail-poach-matched"), "after matching: \"You matched it\"");
    // An old poach mail saved without a payload: found by name, profile shown
    const old = { id: "mail_letter_poach_1_7", type: "staff", subject: `Arsenal want ${m.name}`, body: "…" };
    const oldView = texts(React.createElement(MD.MailTypeContext, { mail: old, state: s, nav: () => {} })).join(" ");
    ok(oldView.includes("#mail-ctx-staffpoach") && oldView.includes("#mail-poach-detail") && !/YOUR STAFF/.test(oldView), "old poach mail (no payload): the member's profile, not the staff list");
    // Other staff mail still gets the staff list
    const other = texts(React.createElement(MD.MailTypeContext, { mail: { id: "mail_x", type: "staff", subject: "Staff news", body: "" }, state: s, nav: () => {} })).join(" ");
    ok(/YOUR STAFF/.test(other) && !other.includes("#mail-ctx-staffpoach"), "other staff mail: still the staff list");
    // The weekly tick puts the member in the poach trigger
    ok(/poach = \{ role, id: m\.id \?\? null,[^}]*member: staffSnap\(/.test(src("src/utils/clubReducer.js")), "weekly poach trigger records the member's id and a snapshot");
    // Player bids/sales already show the player (Deal view)
    const sale = texts(React.createElement(MD.MailDataView, { data: { kind: "transfer", direction: "out", player: { id: 1, name: "Test Player", position: "ST", overall: 70, age: 24 }, fee: 1e6, from: { name: "A" }, to: { name: "B" } }, state: s, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(sale.includes("Test Player"), "player sale mail shows the player (consistent with staff)");
  }

  console.log(fails ? `ui_round7: ${fails} failure(s)` : "ui_round7: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => {
  console.log(err.stack);
  process.exitCode = 2;
});
