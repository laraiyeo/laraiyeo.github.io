// Smoke render of the Team Management and Youth Academy screens (every tab)
// on a real career with stubbed react-native, so a crash in the new insight
// sections shows up in node.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const React = require("react");
let currentState = null;
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (req === "expo-linear-gradient") return "expo-linear-gradient-stub";
  if (/components[\\/]UI$/.test(req)) return path.join(stubDir, "ui.js");
  if (/context[\\/]GameContext$/.test(req)) return "game-context-stub";
  return origResolve.call(this, req, parent, ...rest);
};
// Virtual modules for the two stubs that have no file
const origLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  if (req === "expo-linear-gradient" || req === "expo-linear-gradient-stub") return { LinearGradient: "LinearGradient" };
  if (/context[\\/]GameContext$/.test(req) || req === "game-context-stub") return { useGame: () => ({ state: currentState, dispatch: () => {} }) };
  return origLoad.call(this, req, parent, ...rest);
};
// FlatList: render the header, the items and the empty view
const RN = require(path.join(stubDir, "react-native.js"));
RN.FlatList = function FlatList(props) {
  const items = (props.data || []).map((item, index) =>
    React.createElement(React.Fragment, { key: props.keyExtractor ? props.keyExtractor(item, index) : index }, props.renderItem({ item, index })),
  );
  return React.createElement("FlatList", null, props.ListHeaderComponent || null, items.length ? items : props.ListEmptyComponent || null);
};

const { renderToStaticMarkup } = require("react-dom/server");
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  let s = await h.career();
  for (let i = 0; i < 3; i++) s = h.playWeek(s).s;
  // A kid with a season history, one leaving next summer, and a graduate
  const I = h.req("src/utils/academyInsights.js");
  s = {
    ...s,
    teams: s.teams.map((t) => {
      if (t.id !== s.playerTeam) return t;
      const ac = t.academyPlayers.map((p, i) => (i === 0 ? { ...p, ovrHistory: [{ season: 0, overall: p.overall - 3 }] } : i === 1 ? { ...p, age: 18 } : p));
      const grad = { ...ac[2], isAcademy: false, academyGraduate: I.graduateTag(t, 1, 2, ac[2].overall - 2), teamHistory: [{ teamId: t.id, startSeason: 1 }] };
      return { ...t, academyPlayers: ac.filter((_, i) => i !== 2), players: [...t.players, grad] };
    }),
  };
  currentState = s;

  const TM = h.req("src/screens/TeamManagementScreen.js").default;
  const AC = h.req("src/screens/AcademyScreen.js").default;
  const nav = { navigate: () => {}, goBack: () => {} };
  const errs = [];
  const origErr = console.error;
  console.error = (...a) => { const m = String(a[0]); if (!/is using incorrect casing|unrecognized in this browser|React does not recognize|Invalid DOM property|non-boolean attribute|for a non-boolean|Unknown event handler|The tag <|cannot appear as a child|Received `(true|false)`|for the `\w+` prop/.test(m)) errs.push(a.join(" ").slice(0, 300)); };
  const render = (C, tab) => {
    try {
      return renderToStaticMarkup(React.createElement(C, { navigation: nav, route: { params: { tab } } }));
    } catch (e) {
      errs.push(`${tab}: ${e.stack.split("\n").slice(0, 4).join(" | ")}`);
      return "";
    }
  };
  const tm = {};
  for (const tab of ["overview", "depth", "contracts", "market"]) tm[tab] = render(TM, tab);
  const ac = {};
  for (const tab of ["prospects", "academy", "graduates"]) ac[tab] = render(AC, tab);
  console.error = origErr;
  errs.forEach((e) => console.log("  ", e));

  const team = s.teams.find((t) => t.id === s.playerTeam);
  ok(tm.overview.includes("best XI in the league") && tm.overview.includes("Age profile") && tm.overview.includes("Dressing room") && tm.overview.includes("Squad registration"), "Team Management overview renders its sections");
  ok(tm.depth.includes("Positional depth") && tm.depth.includes("depth-CB"), "depth chart renders every slot");
  ok(tm.contracts.includes("Contract expiry") && tm.contracts.includes("Wage structure"), "contracts tab renders timeline and wages");
  ok(team.players.every((p) => tm.market.includes(p.name.replace(/&/g, "&amp;").replace(/'/g, "&#x27;"))), "Sell & Loan lists every player");
  ok(ac.prospects.includes("academy-leaving") && ac.prospects.includes("Leaves at the next intake"), "prospects: the 18-year-old is flagged");
  ok(team.academyPlayers.every((p) => ac.prospects.includes(`prospect-${p.id}`)), "prospects list every academy player");
  ok(ac.academy.includes("academy-facility-card") && ac.academy.includes("Next intake") && ac.academy.includes("intake-mode-release") && ac.academy.includes("Shape of the academy"), "academy tab: facility, intake, settings, shape");
  ok(ac.graduates.includes("In your squad") && ac.graduates.includes("1 promoted"), "graduates tab shows the promoted kid");
  ok(errs.length === 0, `no render errors (${errs.length})`);

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
