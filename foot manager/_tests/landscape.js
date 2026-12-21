// Landscape (horizontal) screen support: the app turns with the device
// (app.json), the root pads the side safe-area insets, every <Modal> allows
// landscape (iOS), nothing mounted reads the window size once at load, the
// tab bar folds into one row on a phone on its side, and the live match puts
// the pitch beside the scoreboard / commentary so it fits the height.
// (The whole UI in landscape: SWEEP_LANDSCAPE=1 node _tests/crash_sweep.js)
const fs = require("fs");
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const ROOT = path.join(__dirname, "..");
const src = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// Stubbed react-native for the tab bar render (see identity.js)
const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  return origResolve.call(this, req, parent, ...rest);
};
let WIN = { width: 390, height: 844 };
let INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
let gameValue = null;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => INSETS };
  if (/context[\\/]GameContext$/.test(request)) return { useGame: () => gameValue };
  if (/utils[\\/]database$/.test(request)) return { getTeamsInLeague: async () => [], getAllTeams: async () => [], getPlayersForTeams: async () => [] };
  return origLoad.call(this, request, ...rest);
};
const RN = require(path.join(stubDir, "react-native.js"));
RN.useWindowDimensions = () => WIN;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.js$/.test(e.name)) out.push(p);
  }
  return out;
}

(async () => {
  const O = h.req("src/utils/orientation.js");

  console.log("== the app turns with the device");
  const app = JSON.parse(src("app.json"));
  ok(app.expo.orientation === "default", `app.json orientation is "default" (was locked to portrait): ${app.expo.orientation}`);

  console.log("== orientation helpers");
  ok(O.isLandscape({ width: 844, height: 390 }) && !O.isLandscape({ width: 390, height: 844 }), "landscape = wider than tall");
  ok(O.isShortLandscape({ width: 844, height: 390 }) && !O.isShortLandscape({ width: 1194, height: 834 }) && !O.isShortLandscape({ width: 390, height: 844 }), "a phone on its side is 'short'; a tablet in landscape keeps the portrait layouts");
  ok(O.contentWidth({ width: 844, height: 390 }, { left: 47, right: 47, top: 0, bottom: 21 }) === 750 && O.contentWidth({ width: 390, height: 844 }, { top: 47, bottom: 34 }) === 390, "content width is the window less the side insets (750 of 844 on a notched phone)");
  ok(!/^import /m.test(src("src/utils/orientation.js")) && /react-native-safe-area-context/.test(src("src/utils/useScreenSize.js")), "orientation.js has no imports (modals only need the constant); the hook lives in useScreenSize.js");
  ok(O.MODAL_ORIENTATIONS.includes("landscape") && O.MODAL_ORIENTATIONS.includes("portrait"), "modals allow both orientations");

  console.log("== live match: the pitch fits beside the panel");
  const devices = [
    ["iPhone SE", 667, 375, { left: 0, right: 0, top: 0, bottom: 0 }],
    ["iPhone 15", 852, 393, { left: 59, right: 59, top: 0, bottom: 21 }],
    ["iPhone 15 Pro Max", 932, 430, { left: 59, right: 59, top: 0, bottom: 21 }],
    ["Pixel 8", 915, 412, { left: 24, right: 0, top: 0, bottom: 0 }],
    ["small Android", 640, 360, { left: 0, right: 0, top: 0, bottom: 0 }],
  ];
  for (const [name, w, hgt, ins] of devices) {
    const cw = O.contentWidth({ width: w, height: hgt }, ins);
    const avail = hgt - ins.top - ins.bottom;
    const L = O.landscapeMatchLayout(cw, avail);
    const fits = L.pitchH + 34 <= avail + 1 && L.pitchW + L.sideW === cw && L.sideW >= 300 && Math.abs(L.pitchH / L.pitchW - 0.6) < 0.01;
    ok(fits, `${name} (${w}×${hgt}): pitch ${L.pitchW}×${L.pitchH} fits the ${avail}px height, panel ${L.sideW}px`);
  }
  const big = O.landscapeMatchLayout(2000, 1400);
  ok(big.pitchW === 820, "the pitch never grows past 820 wide");

  console.log("== the root pads the side insets once");
  const appJs = src("App.js");
  ok(/function RootStack/.test(appJs) && /<NavigationContainer[\s\S]*<RootStack \/>[\s\S]*<\/NavigationContainer>/.test(appJs) && /<Stack\.Navigator screenOptions=\{options\}>/.test(appJs), "the side insets are padded inside every stack card (RootStack cardStyle)");
  ok(!/paddingLeft: side\.left[^\n]*\}\}>\{children\}/.test(appJs), "…not on a View around the navigator (the screens came out as wide as the window there and ran off the far edge)");
  ok(/cardStyle: \{ paddingLeft: side\.left, paddingRight: side\.right \}/.test(appJs), "…padding by the left and right insets");

  console.log("== every modal allows landscape (iOS)");
  const files = walk(path.join(ROOT, "src"));
  const noOrient = [];
  for (const f of files.filter((x) => !/utils[\\/]orientation\.js$/.test(x))) {
    const s = fs.readFileSync(f, "utf8");
    for (const m of s.matchAll(/<Modal(?=[\s>])([^>]*)/g)) if (!/supportedOrientations/.test(m[1])) noOrient.push(path.relative(ROOT, f));
  }
  ok(noOrient.length === 0, `every <Modal> passes supportedOrientations${noOrient.length ? `: missing in ${[...new Set(noOrient)].join(", ")}` : ""}`);

  console.log("== no screen reads the window size once at load");
  // HomeScreen.js / TeamScreen.js are old screens nothing mounts
  const unused = ["src/screens/HomeScreen.js", "src/screens/TeamScreen.js"];
  const imported = files.concat(path.join(ROOT, "App.js")).some((f) => {
    const s = fs.readFileSync(f, "utf8");
    return /from ["'][./]+(screens\/)?(HomeScreen|TeamScreen)["']/.test(s);
  });
  ok(!imported, "(HomeScreen.js and TeamScreen.js aren't mounted anywhere)");
  const atLoad = files
    .filter((f) => !unused.includes(path.relative(ROOT, f).replace(/\\/g, "/")))
    .filter((f) => /^(const|let|var) [^\n]*Dimensions\.get\(/m.test(fs.readFileSync(f, "utf8")));
  ok(atLoad.length === 0, `module-level Dimensions.get: ${atLoad.map((f) => path.relative(ROOT, f)).join(", ") || "none"}`);
  const rawWin = files
    .filter((f) => !/utils[\\/](orientation|useScreenSize)\.js$/.test(f))
    .filter((f) => /useWindowDimensions\(\)/.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
  // Only full-screen modals/overlays (outside the root's side padding) measure the raw window
  const modalOnly = ["src/components/FixtureCalendar.js", "src/ultimate/PackOpening.js", "src/ultimate/Walkout.js"];
  ok(rawWin.every((f) => modalOnly.includes(f)), `in-app screens size from useScreenSize (inside the side insets); raw window only in ${rawWin.join(", ")}`);

  console.log("== live match layouts");
  const md = src("src/screens/MatchDayScreen.js");
  ok(/compact \? landscapeMatchLayout\(/.test(md) && /testID=\{side \? "live-landscape" : "live-portrait"\}/.test(md), "the live match switches to pitch-beside-panel on a phone on its side");
  ok(/testID="live-pitch-slot">\{pitchEl\}/.test(md) && (md.match(/\{pitchEl\}/g) || []).length === 1, "…in ONE tree: turning the phone mid-match keeps the same pitch (players and the running match aren't remounted)");
  ok(/const padX = side \? 0 : Math\.max\(0, \(winW - width\) \/ 2\);/.test(md) && !/\(winW - width\) \/ 2\) \+ 8/.test(md), "the pitch overlays (shoot-out, Pitch/Stands, key mode) line up with the pitch in both layouts");
  ok(/maxHeight: "100%"/.test(md) && /Scrolls when the screen is short/.test(md), "the half-time team talk scrolls on a short screen");
  const ut = src("src/ultimate/UTMatchScreen.js");
  ok(/compact \? landscapeMatchLayout\(/.test(ut) && /testID=\{side \? "utm-landscape" : "utm-portrait"\}/.test(ut), "the Ultimate Team match does the same (one tree for both orientations)");
  const se = src("src/components/ground/StandEditor.js");
  ok(/compact \? styles\.sideBySide/.test(se), "the stand editor puts its preview beside the options in landscape");

  console.log("== one side for the notch, split screens, slim headers");
  ok(O.sideInsets({ left: 59, right: 59 }, "left", "ios").right === 0 && O.sideInsets({ left: 59, right: 59 }, "right", "ios").left === 0 && O.sideInsets({ left: 59, right: 59 }, "right", "ios").right === 59, "iOS: only the notch side is padded; the content runs to the other edge");
  ok(O.sideInsets({ left: 59, right: 59 }, null, "ios").left === 59 && O.sideInsets({ left: 24, right: 0 }, "right", "android").left === 24 && O.sideInsets({ left: 24, right: 0 }, "right", "android").right === 0, "notch side unknown → both; Android keeps its (one-sided) insets");
  ok(O.contentWidth({ width: 852, height: 393 }, { left: 59, right: 59 }, "left", "ios") === 793, "iPhone 15 on its side: 793 wide instead of 734 (the content reaches the far edge)");
  const e1 = O.edgeInset({ left: 59, right: 59 }, "left", "ios"), e2 = O.edgeInset({ left: 24, right: 0 }, "left", "android"), e0 = O.edgeInset({ left: 0, right: 0, top: 47 }, null, "ios");
  ok(e1.right === 30 && e1.left === 0 && e2.right === 30 && e2.left === 0 && !e0.left && !e0.right, "header / footer buttons keep 30px from the edge away from the notch (none in portrait)");
  ok(O.edgeBorders({ left: 0, right: 30 }).borderRightWidth === 30 && O.edgeBorders({ left: 0, right: 30 }).borderLeftWidth === undefined && O.edgeBorders({ left: 0, right: 0 }) === null, "…as a transparent border on that side only (the bar's background still reaches the edge)");
  ok(O.sideInsets({ left: 0, right: 0, top: 47 }, null, "ios").left === 0 && O.sideInsets({ left: 0, right: 0 }, null, "android").right === 0, "portrait: no side padding");
  const NS = h.req("src/utils/notchSide.js");
  ok(NS.notchSideFor(3) === "right" && NS.notchSideFor(4) === "left" && NS.notchSideFor(1) === null, "LANDSCAPE_LEFT (home button right) → notch right; LANDSCAPE_RIGHT → notch left");
  ok(O.isSplit(793, true) && O.isSplit(750, true) && !O.isSplit(667, true) && !O.isSplit(390, false) && O.isSplit(1024, false) && !O.isSplit(820, false), "split from 720 wide in landscape (not a small phone on its side), 900+ in portrait");
  ok(O.headerTop(47, false) === 59 && O.headerTop(0, true) === 6, "header top: inset + 12, or 6 in landscape");
  for (const [f, id] of [["src/screens/SquadScreen.js", "squad-split"], ["src/screens/StadiumScreen.js", "stadium-split"], ["src/screens/MailboxScreen.js", "mail-split"]])
    ok(new RegExp(`testID="${id}"`).test(src(f)) && /split/.test(src(f)), `${f.split("/").pop()}: split screen (${id})`);
  ok(/visible=\{!split && !!selectedMail\}/.test(src("src/screens/MailboxScreen.js")), "the mailbox opens a message beside the list (no sheet) when split");
  const fixedTop = files.filter((f) => !unused.includes(path.relative(ROOT, f).replace(/\\/g, "/"))).filter((f) => /styles\.header\b/.test(fs.readFileSync(f, "utf8")) && /\bheader: \{[^}]*paddingTop: (5\d|6\d)\b/.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f));
  ok(fixedTop.length === 0, `no sticky header keeps a fixed portrait top padding (50-69): ${fixedTop.join(", ") || "none"}`);

  console.log("== no vertical scroll bars; pop-ups keep the side margins");
  const noBar = [];
  const unwrapped = [];
  // Full-screen pop-ups that size themselves to the window (and the stand editor, which pads its own sides)
  const ownSides = ["src/components/FixtureCalendar.js", "src/components/ground/StandEditor.js", "src/ultimate/PackOpening.js", "src/screens/TeamScreen.js"];
  for (const f of files) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    const s = fs.readFileSync(f, "utf8");
    for (const m of s.matchAll(/<(Animated\.ScrollView|ScrollView|FlatList|SectionList)(?=[\s/>])/g)) {
      // the opening tag up to its closing ">" (skipping arrow functions inside braces)
      let d = 0, k = m.index + m[0].length;
      for (; k < s.length; k++) { const c = s[k]; if (c === "{") d++; else if (c === "}") d--; else if (c === ">" && d === 0) break; }
      if (!/showsVerticalScrollIndicator=\{false\}/.test(s.slice(m.index, k))) noBar.push(`${rel}:${s.slice(0, m.index).split("\n").length}`);
    }
    if (!ownSides.includes(rel) && !/utils[\\/]orientation\.js$/.test(f)) {
      const opens = (s.match(/<Modal(?=[\s>])/g) || []).length;
      const wrapped = (s.match(/<Modal(?=[\s>])[^]*?>\s*<ModalSides/g) || []).length;
      if (opens !== wrapped) unwrapped.push(rel);
    }
  }
  ok(noBar.length === 0, `every ScrollView / FlatList / SectionList hides its vertical scroll bar${noBar.length ? `: missing at ${noBar.slice(0, 8).join(", ")}` : ""}`);
  ok(unwrapped.length === 0, `every pop-up sits inside the side margins (ModalSides)${unwrapped.length ? `: not in ${unwrapped.join(", ")}` : ""}`);

  console.log("== bars keep their buttons off the far corner; dashboard columns at exact widths");
  const bare = [];
  for (const f of files) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (unused.includes(rel)) continue;
    const s = fs.readFileSync(f, "utf8");
    for (const m of s.matchAll(/style=\{\[styles\.(header|sticky|stickyTop|preHeader|postHero)\b[^\n]*/g)) {
      if (/paddingTop/.test(m[0]) && !/headerEdge/.test(m[0]) && !/styles\.stickyTop/.test(s.slice(Math.max(0, m.index - 200), m.index))) bare.push(`${rel}:${s.slice(0, m.index).split("\n").length}`);
    }
  }
  ok(bare.length === 0, `every sticky header with a top padding keeps the edge space (useHeaderEdge)${bare.length ? `: missing at ${bare.join(", ")}` : ""}`);
  ok(/edgeBorders\(edge\)/.test(src("src/components/FMTabBar.js")) && /edgeInset/.test(src("src/components/ModalSides.js")), "the tab bar / Continue dock and pop-ups keep it too");
  const portal = src("src/screens/PortalScreen.js");
  ok(/\[styles\.col, \{ width: colW \}\]/.test(portal) && !/col: \{ flex: 1/.test(portal), "Home's two columns have exact widths (flex columns in a ScrollView grew to their content and ran off the screen)");
  ok(/<Columns /.test(src("src/screens/AwardsScreen.js")) && /<Columns /.test(src("src/screens/ClubOfficeScreen.js")), "Awards / Club Office columns too (SplitPanes Columns)");

  console.log("== tab bar: one row on a phone on its side");
  const React = require("react");
  React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
  React.useMemo = (fn) => fn();
  React.useCallback = (fn) => fn;
  React.useEffect = () => {};
  React.useRef = (v) => ({ current: v });
  function render(el, out, depth = 0) {
    if (depth > 120 || el == null || typeof el === "boolean") return;
    if (Array.isArray(el)) return el.forEach((x) => render(x, out, depth + 1));
    if (typeof el !== "object") return void out.push({ text: String(el) });
    const { type, props = {} } = el;
    if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, out, depth + 1);
    if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return render(type(props), out, depth + 1);
    if (type === React.Fragment || type === undefined) return render(props.children, out, depth + 1);
    out.push({ type, testID: props.testID, style: props.style, depth });
    render(props.children, out, depth + 1);
  }
  const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.flat(5).filter(Boolean).map(flat)) : st || {});
  const FMTabBar = h.req("src/components/FMTabBar.js").default;
  let s = await h.worldCareer("ENG1");
  gameValue = { state: s, dispatch: () => {} };
  const routes = ["Home", "Squad", "Fixtures", "Transfers", "Club"].map((name) => ({ key: `${name}-k`, name }));
  const props = {
    state: { index: 0, routes },
    descriptors: Object.fromEntries(routes.map((r) => [r.key, { options: {} }])),
    navigation: { navigate() {}, emit: () => ({ defaultPrevented: false }) },
  };
  const tree = (w, ins) => {
    WIN = w;
    INSETS = ins;
    const out = [];
    render(React.createElement(FMTabBar, props), out);
    return out;
  };
  const port = tree({ width: 390, height: 844 }, { top: 47, bottom: 34, left: 0, right: 0 });
  const land = tree({ width: 844, height: 390 }, { top: 0, bottom: 21, left: 47, right: 47 });
  const ids = (t) => t.filter((n) => n.testID).map((n) => n.testID);
  ok(!ids(port).includes("tabbar-landscape") && ids(port).includes("continue-btn") && routes.every((r) => ids(port).includes(`tab-${r.name}`)), "portrait: the dock above the tab row, as before");
  ok(ids(land).includes("tabbar-landscape") && ids(land).includes("continue-btn") && ids(land).includes("dock-inbox") && routes.every((r) => ids(land).includes(`tab-${r.name}`)), "landscape: inbox, date, all five tabs and Continue in one row");
  const rootL = land.find((n) => n.testID === "tabbar-landscape");
  ok(flat(rootL.style).flexDirection === "row", "…laid out as a row");
  const tabL = land.find((n) => n.testID === "tab-Home");
  ok(flat(tabL.style).width === 66, "…with compact tabs (66 wide)");
  // Width budget on the smallest landscape phone (667): inbox 38 + 5 tabs + Continue ~110 + gaps/padding
  const budget = 24 + 38 + 5 * 66 + 110 + 3 * 10;
  ok(667 - budget >= 120, `on a 667-wide phone ${667 - budget}px stay for the date line`);
  const tabP = port.find((n) => n.testID === "tab-Home");
  ok(flat(tabP.style).flex === 1 && flat(tabP.style).width == null, "portrait tabs still share the width");

  console.log("== tactics lineup: pitch beside subs/reserves when split");
  const TB = h.req("src/screens/TacticsBoardScreen.js");
  const slots = Array.from({ length: 11 }, (_, i) => ({ x: 0.1 + (i % 4) * 0.25, y: 0.1 + Math.floor(i / 4) * 0.3 }));
  const one = TB.computeLayout(390, slots, 7, 10, false), two = TB.computeLayout(793, slots, 7, 10, true);
  ok(two.pitchW < 793 && two.gridX >= two.pitchW && two.height < one.height, `tactics lineup split: pitch ${two.pitchW} wide, subs/reserves beside it at x=${two.gridX}; ${two.height}px tall (stacked ${one.height})`);

  console.log("== fixtures: three tiles a row on a phone on its side");
  const MS = h.req("src/screens/MatchScreen.js");
  ok(MS.gridColumns(390, false) === 2 && MS.gridColumns(793, true) === 3 && MS.gridColumns(1194, true) === 3 && MS.gridColumns(744, false) === 3, "fixtures: 2 a row upright, always 3 in landscape (even a wide tablet), 3 on a wide portrait tablet");

  console.log("== transfers: split market, scout report docked on the right");
  const ts = src("src/screens/TransferScreen.js");
  ok(/const effViewMode = marketSplit \? "grid" : viewMode;/.test(ts) && !/[^f]viewMode === "list" \? \(/.test(ts.replace(/effViewMode/g, "")), "transfers split forces the grid (the lists read effViewMode)");
  ok(/<SplitPanes\s+testID="transfer-split"[\s\S]{0,200}left=\{<View style=\{\{ flex: 1 \}\}>\{marketBody\}<\/View>\}/.test(ts) && /renderInspect\(inspectPlayer, true\)/.test(ts) && /testID="inspect-pane-empty"/.test(ts), "players on the left, the tapped player's scout report (or a hint) on the right");
  ok(/\{marketSplit \? null : renderPagination\(\)\}/.test(ts) && /testID="transfer-page-inline"/.test(ts), "split: no bottom bar (no view switch / Recent button); page controls sit in the budget line");
  ok(/visible=\{!marketSplit && !!inspectPlayer\}/.test(ts), "split: the scout report is docked, not a pop-up");
  const gridItem = ts.slice(ts.indexOf("const renderGridItem"), ts.indexOf("const renderGridItem") + 1500);
  ok(/onPress=\{\(\) => setInspectPlayer\(player\)\}/.test(gridItem) && !/onPress=\{\(\) => buyPlayer\(player\)\}/.test(gridItem), "grid tap opens the player first (offer button inside), not the offer straight away");
  ok(/onPress=\{\(\) => \{ if \(!docked\) setInspectPlayer\(null\); buyPlayer\(p\); \}\}/.test(ts), "the offer button: closes the pop-up, keeps the docked report");

  console.log("== pre-match: a slim header on a phone on its side");
  const mdPre = src("src/screens/MatchDayScreen.js");
  ok(/\{compact \? \([\s\S]{0,600}testID="pre-header-slim"/.test(mdPre) && /size=\{34\}/.test(mdPre), "compact landscape: one row (back, small badges, competition + odds)");
  ok(/testID="pre-notes"[\s\S]{0,300}\{preNotes\}/.test(mdPre) && (mdPre.match(/\{preNotes\}/g) || []).length === 2, "the venue, assistant line and home advantage move into the scroll area");

  console.log(fails ? `\n${fails} landscape check(s) FAILED` : "\nall landscape checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
