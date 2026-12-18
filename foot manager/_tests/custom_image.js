// Custom team with its own image as the logo: the badge designer is skipped
// for a Club Colours step, the kits come from those colours, the created club
// carries the image (no designed crest), and picking an image first asks how
// much of the photo library to share (select photos / all photos / cancel).
const fs = require("fs");
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (/components[\\/]UI$/.test(req)) return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  if (/utils[\\/]database$/.test(request)) return { getTeamsInLeague: async () => [], getAllTeams: async () => [], getPlayersForTeams: async () => [] };
  return origLoad.call(this, request, ...rest);
};
const RN = require(path.join(stubDir, "react-native.js"));
RN.PanResponder = { create: () => ({ panHandlers: {} }) };
RN.useWindowDimensions = () => ({ width: 390, height: 844 });
const SVG = require(path.join(stubDir, "svg.js"));
Object.assign(SVG, { ClipPath: "ClipPath", TextPath: "TextPath", Polygon: "Polygon", Polyline: "Polyline", Ellipse: "Ellipse" });

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

// CustomTeamScreen's own useState calls, in order (forced by index per render)
const IDX = { step: 0, teamName: 1, crest: 5, kits: 7, kitsEdited: 8, customLogoUri: 9, colours: 10, photoAsk: 11 };

(async () => {
  const React = require("react");
  let forced = {};
  let n = 0;
  React.useState = (init) => {
    const i = n++;
    let v = typeof init === "function" ? init() : init;
    if (i in forced) v = forced[i];
    return [v, () => {}];
  };
  React.useMemo = (fn) => fn();
  React.useCallback = (fn) => fn;
  React.useEffect = () => {};
  React.useRef = (v) => ({ current: v });
  React.useId = () => ":r1:";
  React.useSyncExternalStore = (sub, get) => get();
  React.useDeferredValue = (v) => v;

  function render(el, out, depth = 0) {
    if (depth > 120 || el == null || typeof el === "boolean") return;
    if (Array.isArray(el)) return el.forEach((x) => render(x, out, depth + 1));
    if (typeof el !== "object") return void out.push(String(el));
    const { type, props = {} } = el;
    if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, out, depth + 1);
    if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return render(type(props), out, depth + 1);
    if (type === "FlatList") return;
    render(props.children, out, depth + 1);
    if (props.footer) render(props.footer, out, depth + 1);
  }
  function findProps(el, target, depth = 0) {
    if (depth > 120 || el == null || typeof el !== "object") return null;
    if (Array.isArray(el)) { for (const x of el) { const r = findProps(x, target, depth + 1); if (r) return r; } return null; }
    const { type, props = {} } = el;
    if (type === target) return props;
    if (type && typeof type === "object" && type.type) return findProps({ type: type.type, props }, target, depth + 1);
    if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return findProps(type(props), target, depth + 1);
    return findProps(props.children, target, depth + 1) || (props.footer ? findProps(props.footer, target, depth + 1) : null);
  }

  const C = h.req("src/utils/crest.js");
  const K = h.req("src/utils/kits.js");
  const mod = h.req("src/screens/CustomTeamScreen.js");
  const Screen = mod.default;
  const CrestBadge = h.req("src/components/crest/CrestBadge.js").default;
  const BadgeEditor = h.req("src/components/crest/BadgeEditor.js").default;
  const KitEditor = h.req("src/components/kit/KitEditor.js").default;
  const SquadBuilder = h.req("src/screens/customTeam/SquadBuilder.js").default;
  const E = React.createElement;
  // Each render of the screen counts its useState calls from 0
  const Fresh = (p) => { n = 0; return Screen(p); };

  const L = (await h.q("SELECT * FROM leagues WHERE league_name='Premier League' ORDER BY team_count DESC"))[0];
  let lt = await h.q(`SELECT * FROM teams WHERE league_id=${L.league_id} ORDER BY avg_overall DESC`);
  lt = lt.slice(0, L.team_count);
  let navigated = null;
  const nav = { goBack: () => {}, navigate: (_r, p) => (navigated = p) };
  const params = { leagueId: L.league_id, leagueName: "Premier League", dbTeams: lt, dbPlayers: [] };
  const LOGO = "file:///photos/my_logo.png";
  const screen = (f) => {
    forced = {};
    for (const [k, v] of Object.entries(f)) forced[IDX[k]] = v;
    return E(Fresh, { navigation: nav, route: { params } });
  };
  const txt = (el) => { const o = []; render(el, o); return o.join(" "); };

  console.log("== steps & kits");
  const labels = (img) => mod.creationSteps(img).map((s) => s.label).join(",");
  ok(labels(false) === "Club,Badge,Kits,Squad", "designed badge: Club → Badge → Kits → Squad");
  ok(labels(true) === "Club,Colours,Kits,Squad", "own image: Club → Colours → Kits → Squad (no badge step)");
  const cols = { primary: "#7A1F3D", secondary: "#9AD3F5" };
  const kk = mod.kitsForClub({ usingImage: true, colours: cols, name: "Harbour Town" });
  ok(kk.home.primary === C.normHex(cols.primary), "image club: home shirt is the primary colour");
  ok(kk.away.primary === C.normHex(cols.secondary), "image club: away shirt is the secondary colour");
  ok(!K.keeperClash(K.normalizeKits(kk)).clash, "image club: derived keeper kit doesn't clash");
  const crest = C.CREST_PRESETS[0] && C.crestForClub({ presetId: C.CREST_PRESETS[0].id }, { name: "Harbour Town", short: "HT" });
  ok(JSON.stringify(mod.kitsForClub({ usingImage: false, crest, colours: cols, name: "Harbour Town" })) === JSON.stringify(K.kitsFromCrest(crest, "Harbour Town")), "designed badge: kits still come from the badge");
  ok(mod.coloursTooClose({ primary: "#FFFFFF", secondary: "#FEFEFE" }) && !mod.coloursTooClose(cols), "near-identical club colours are flagged");

  console.log("== screen");
  let el = screen({ teamName: "Harbour Town" });
  let t = txt(el);
  ok(/Design badge/.test(t) && /Badge/.test(t) && !/Colours/.test(t) && findProps(el, CrestBadge), "no image: step 1 is the badge designer, the crest previews");
  el = screen({ teamName: "Harbour Town", customLogoUri: LOGO });
  t = txt(el);
  ok(/Pick club colours/.test(t) && !/Design badge/.test(t), "with an image: Next leads to club colours");
  ok(/Colours/.test(t) && /no badge to design/.test(t), "with an image: step bar shows Colours and the help says no badge");
  ok(!findProps(el, CrestBadge) && findProps(el, "Image")?.source?.uri === LOGO, "with an image: the image previews, not a designed crest");
  el = screen({ step: 1, teamName: "Harbour Town", customLogoUri: LOGO, colours: cols });
  t = txt(el);
  ok(/Club Colours/.test(t) && /Primary colour/.test(t) && /Secondary colour/.test(t), "colours step: primary & secondary pickers");
  ok(!findProps(el, BadgeEditor), "colours step: no badge designer");
  el = screen({ step: 1, teamName: "Harbour Town" });
  ok(findProps(el, BadgeEditor) && /Design Your Badge/.test(txt(el)), "no image: step 1 still opens the badge designer");
  el = screen({ step: 2, teamName: "Harbour Town", customLogoUri: LOGO, colours: cols });
  const kp = findProps(el, KitEditor);
  ok(kp && kp.crest === null && kp.kits.home.primary === C.normHex(cols.primary), "kits step: kits follow the club colours (no badge colours)");
  ok(kp?.matchKits?.away?.primary === C.normHex(cols.secondary) && /Match club colours/.test(txt(el)), "kits step: 'Match club colours' resets to the colour kits");

  console.log("== photo access question");
  t = txt(screen({ teamName: "Harbour Town" }));
  ok(!/Allow Access to All Photos/.test(t), "no question until an image is asked for");
  t = txt(screen({ teamName: "Harbour Town", photoAsk: true }));
  ok(/Select Photos…/.test(t) && /Allow Access to All Photos/.test(t) && /Cancel/.test(t), "asks: select photos / all photos / cancel");

  console.log("== creating the club");
  el = screen({ step: 3, teamName: "Harbour Town", customLogoUri: LOGO, colours: cols });
  const sb = findProps(el, SquadBuilder);
  const players = Array.from({ length: 16 }, (_, i) => ({ player_id: i + 1, overall: 70, position: i ? "CM" : "GK" }));
  await sb.onComplete({ players, startingBudget: 10e6 });
  const ct = navigated?.customTeam;
  ok(ct && ct.team_logo_url === LOGO && ct.customLogoUri === LOGO, "created club uses the image as its logo");
  ok(ct && ct.crest === null, "created club has no designed crest (the image shows everywhere)");
  ok(ct && ct.team_color === C.normHex(cols.primary) && ct.kits.home.primary === C.normHex(cols.primary), "created club's colour & kits are the chosen colours");
  navigated = null;
  el = screen({ step: 3, teamName: "Harbour Town" });
  await findProps(el, SquadBuilder).onComplete({ players, startingBudget: 10e6 });
  ok(navigated?.customTeam?.crest && !navigated.customTeam.team_logo_url, "badge club still stores its designed crest");

  console.log("== the image shows on the first badge drawn (Home tab)");
  const IC = h.req("src/utils/imageCache.js");
  // A picked logo lives on the device: it is shown as-is, never "downloaded"
  // into the face cache (that copy reported failure, so the first badge drawn
  // (the Home tab) kept the generated crest).
  ok(IC.getCachedFaceUriSync("file:///data/custom_logos/logo_1.png", "team_Harbour_Town") === "file:///data/custom_logos/logo_1.png", "device logo is used on first render (sync)");
  ok(IC.getCachedFaceUri("file:///data/custom_logos/logo_1.png", "team_Harbour_Town") === "file:///data/custom_logos/logo_1.png", "device logo is used straight away (async path)");
  ok(["content://x/1", "data:image/png;base64,AA", "blob:x", "ph://1"].every((u) => IC.isLocalUri(u)) && !IC.isLocalUri("https://cdn.example/x.png"), "local vs remote logo URIs told apart");
  const UIsrc = fs.readFileSync(path.join(__dirname, "..", "src", "components", "UI.js"), "utf8");
  ok(/if \(!logoUrl\) \{[\s\S]{0,120}setLocalUri\(null\)/.test(UIsrc), "removing the image drops it from the badge");

  console.log(fails ? `\n${fails} FAILED` : "\nall custom image checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
