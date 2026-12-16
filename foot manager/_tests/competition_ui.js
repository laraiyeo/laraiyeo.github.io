// Smoke render of the Head to Head and Friendlies screens (stubbed
// react-native) on a real career with a friendly played, so a crash in either
// screen shows up in node. Also: the Club tab lists both tiles and the routes exist.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const React = require("react");
let currentState = null;
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (/components[\\/]UI$/.test(req)) return path.join(stubDir, "ui.js");
  if (req === "react-native-safe-area-context" || /context[\\/]GameContext$/.test(req)) return req;
  return origResolve.call(this, req, parent, ...rest);
};
const origLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  if (req === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  if (/context[\\/]GameContext$/.test(req)) return { useGame: () => ({ state: currentState, dispatch: () => {} }) };
  return origLoad.call(this, req, parent, ...rest);
};
const RN = require(path.join(stubDir, "react-native.js"));
RN.FlatList = function FlatList(props) {
  const items = (props.data || []).map((item, index) =>
    React.createElement(React.Fragment, { key: props.keyExtractor ? props.keyExtractor(item, index) : index }, props.renderItem({ item, index })),
  );
  return React.createElement("FlatList", null, props.ListHeaderComponent || null, items.length ? items : props.ListEmptyComponent || null);
};
const { renderToStaticMarkup } = require("react-dom/server");

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const F = h.req("src/utils/friendlies.js");
  const W = h.req("src/utils/weekFlow.js");
  let s = await h.career("Premier League", "Tottenham");
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 5e8 } : t)) };
  const opp = F.friendlyOpponents(s).find((o) => o.id !== s.playerTeam);
  const d = F.friendlyDates(s, opp.id).find((x) => x.week === s.currentWeek);
  s = gs.gameReducer(s, { type: gs.gameActions.SCHEDULE_FRIENDLY, payload: { oppId: opp.id, week: d.week, day: d.day } });
  const later = F.friendlyDates(s, opp.id).find((x) => x.week > s.currentWeek + 3);
  s = gs.gameReducer(s, { type: gs.gameActions.SCHEDULE_FRIENDLY, payload: { oppId: opp.id, week: later.week, day: later.day } });
  for (let i = 0; i < 3; i++) s = h.playWeek(s).s;
  ok(s.matches.filter((m) => m.isFriendly && m.played).length === 1, "one friendly played, one to come");
  currentState = s;

  const nav = { navigate: () => {}, goBack: () => {}, canGoBack: () => true };
  const errs = [];
  const origErr = console.error;
  console.error = (...a) => {
    const m = String(a[0]);
    if (!/is using incorrect casing|unrecognized in this browser|React does not recognize|Invalid DOM property|non-boolean attribute|for a non-boolean|Unknown event handler|The tag <|cannot appear as a child|Received `(true|false)`|for the `\w+` prop/.test(m)) errs.push(a.join(" ").slice(0, 300));
  };
  const render = (C, params, label) => {
    try {
      return renderToStaticMarkup(React.createElement(C, { navigation: nav, route: { params } }));
    } catch (e) {
      errs.push(`${label}: ${e.stack.split("\n").slice(0, 4).join(" | ")}`);
      return "";
    }
  };
  const HH = h.req("src/screens/HeadToHeadScreen.js").default;
  const FR = h.req("src/screens/FriendliesScreen.js").default;
  const opps = render(HH, {}, "h2h opponents");
  const recs = render(HH, { tab: "records" }, "h2h records");
  const sheet = render(HH, { oppId: opp.id }, "h2h meetings");
  const fr = render(FR, {}, "friendlies");
  const frPick = render(FR, { oppId: opp.id }, "friendlies booking");
  console.error = origErr;
  errs.forEach((e) => console.log("  ", e));
  ok(errs.length === 0, `no render errors (${errs.length})`);

  const played = s.careerResults.list.filter((r) => r.k !== "F");
  ok(opps.includes("Top rival") && opps.includes("Bogey team") && opps.includes(`${played.length} games`), "career summary and rival cards");
  ok(s.careerResults.list.every((r) => opps.includes(`h2h-opp-${r.o}`)), "every opponent listed");
  ok(recs.includes("Biggest win") || recs.includes("Heaviest defeat") || recs.includes("Most league points"), "club records render");
  ok(sheet.includes("Friendly · Home") && sheet.includes("h2h-arrange-friendly"), "meetings sheet shows the friendly, flagged");
  ok(fr.includes("Friendly matches") && fr.includes(`friendly-opp-${F.friendlyOpponents(s)[1].id}`), "friendlies: invite list");
  ok(s.matches.filter((m) => m.isFriendly).every((m) => fr.includes(`friendly-${m.id}`)) && fr.includes("friendly-cancel-"), "friendlies: booked list with cancel for the one to come");
  ok(frPick.includes("Dates that suit both clubs") && /friendly-date-\d+-\d/.test(frPick), "booking sheet lists dates");
  ok(W.getContinueAction(s).type !== "none", "career still flows");

  // Club tab tiles and routes
  const club = fs.readFileSync(path.join(h.root, "src/screens/ClubScreen.js"), "utf8");
  const app = fs.readFileSync(path.join(h.root, "App.js"), "utf8");
  ok(/title: "Competition"[\s\S]*id: "HeadToHead"[\s\S]*id: "Friendlies"[\s\S]*title: "Manager"/.test(club), "both tiles in the Competition section");
  ok(/name="HeadToHead"\s*component=\{guard\(HeadToHeadScreen\)\}/.test(app) && /name="Friendlies"\s*component=\{guard\(FriendliesScreen\)\}/.test(app), "routes registered with guard()");

  console.log(fails ? `\n${fails} FAILED` : "\nall competition UI checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
