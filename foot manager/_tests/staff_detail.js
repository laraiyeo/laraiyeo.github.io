// Hired staff in depth (Club Office / Staff screen) and the Scout screen:
// memberView's data (with old-save fallbacks), and the views rendering with
// a member, an old-save member, a trip under way and a report.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
let fakeState = null;
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (/components[\\/]UI$/.test(req) || req === "./UI") return path.join(stubDir, "ui.js");
  if (req === "expo-linear-gradient") return "expo-linear-gradient";
  if (/context[\\/]GameContext$/.test(req)) return "game-context-stub";
  if (/utils[\\/]database$/.test(req)) return "database-stub";
  return origResolve.call(this, req, parent, ...rest);
};
require.cache["expo-linear-gradient"] = { id: "expo-linear-gradient", filename: "expo-linear-gradient", loaded: true, exports: { LinearGradient: "LinearGradient" } };
require.cache["game-context-stub"] = { id: "game-context-stub", filename: "game-context-stub", loaded: true, exports: { useGame: () => ({ state: fakeState, dispatch: () => {} }) } };
require.cache["database-stub"] = { id: "database-stub", filename: "database-stub", loaded: true, exports: { initDatabase: async () => true, getTransferMarketPlayers: async () => [] } };

const React = require("react");
React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
React.useMemo = (fn) => fn();
React.useRef = (v) => ({ current: v });
React.useEffect = () => {};

const SS = h.req("src/utils/staffSystem.js");
const SM = h.req("src/utils/scoutMissions.js");
const SD = h.req("src/components/StaffDetail.js");
const Scout = h.req("src/screens/ScoutScreen.js").default;
const gs = h.req("src/utils/gameState.js");
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
const texts = [];
function render(el, depth = 0) {
  if (depth > 80 || el == null || typeof el === "boolean") return 0;
  if (Array.isArray(el)) return el.reduce((n, x) => n + render(x, depth + 1), 0);
  if (typeof el !== "object") {
    texts.push(String(el));
    return 1;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return 1 + render(type(props || {}), depth + 1);
  return 1 + render(props?.children, depth + 1);
}
const renders = (el, label) => {
  texts.length = 0;
  try {
    const n = render(el);
    ok(n > 5, `${label}: rendered (${n} nodes)`);
  } catch (e) {
    ok(false, `${label}: render threw ${e.stack.split("\n").slice(0, 4).join(" | ")}`);
  }
  return texts.join(" ");
};

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 300_000_000 } : t)) };

  console.log("== memberView");
  const role = Object.keys(s.staff).find((r) => s.staff[r] && SS.SUBSTATS[r]);
  const m = s.staff[role];
  const v = SS.memberView(m, role, s);
  ok(v && v.name === m.name && v.stars === SS.halfStars(m.rating), "name and stars");
  ok(v.subs.length === SS.SUBSTATS[role].length && v.subs.every((x) => x.value === m.sub[x.key]), "sub-skills are the truth (not ranges)");
  ok(v.character === m.character && v.characterDesc, "character and what it means");
  ok(v.seasons === 0 && v.inherited, "inherited staff, this season");
  ok(v.wage === m.wage && v.contract === m.contract, "deal");
  const old = { name: "Old Timer", rating: 75, wage: 9000, contract: 1 };
  const ov = SS.memberView(old, "scout", { currentSeason: 4 });
  ok(ov.subs.length === 2 && ov.subs.every((x) => x.value === SS.halfStars(75)), "old save: sub-skills fall back to stars");
  ok(ov.character === null && ov.morale === 65 && ov.seasons === null, "old save: no character, default mood, unknown tenure");
  const sad = SS.memberView({ ...m, morale: 30 }, role, s);
  ok(sad.unsettled && sad.effStars === Math.max(0, SS.staffStars(m.rating) - 1), "unsettled works a star lower");
  const promised = SS.memberView({ ...m, promise: { type: "time" }, hiredSeason: (s.currentSeason || 1) - 2 }, role, s);
  ok(promised.promise?.label === SS.WANTS.time.label && promised.seasons === 2, "promise and tenure");
  ok(SS.memberView(null, role, s) === null, "nobody, nothing");

  console.log("== StaffMemberDetail renders");
  const t1 = renders(React.createElement(SD.StaffMemberDetail, { member: m, role, state: s }), "hired member");
  ok(t1.includes(m.name) || t1.includes(SS.SUBSTATS[role][0][1]), "shows their skills");
  renders(React.createElement(SD.StaffMemberDetail, { member: old, role: "scout", state: s }), "old-save member");

  console.log("== Club Office / Staff screen render with tappable staff");
  fakeState = s;
  const Office = h.req("src/screens/ClubOfficeScreen.js").default;
  const Staff = h.req("src/screens/StaffScreen.js").default;
  const officeText = renders(React.createElement(Office, { navigation: { navigate: () => {}, goBack: () => {} }, route: { params: { tab: "Staff" } } }), "office staff tab");
  ok(officeText.includes(m.name), "office lists the member");
  renders(React.createElement(Staff, { navigation: { navigate: () => {}, goBack: () => {} } }), "staff screen");

  console.log("== ScoutScreen renders");
  const nav = { navigate: () => {}, goBack: () => {} };
  fakeState = { ...s, staff: { ...s.staff, scout: undefined } };
  const noScout = renders(React.createElement(Scout, { navigation: nav }), "no scout");
  ok(/Find a scout/.test(noScout), "no scout: points to hiring");
  fakeState = { ...s, staff: { ...s.staff, scout: { ...(s.staff.scout || {}), name: "Ida Eyes", rating: 80, role: "scout" } } };
  const idle = renders(React.createElement(Scout, { navigation: nav }), "scout at home");
  ok(/Country/.test(idle) && /World/.test(idle) && /No report yet/.test(idle), "scopes and empty report");
  const pool = SM.buildPool(fakeState, await h.q("SELECT * FROM players WHERE overall > 60 LIMIT 4000"));
  let away = R(fakeState, { type: "START_SCOUT_MISSION", payload: { scope: "world", filters: { maxAge: 23 }, pool } });
  ok(SM.activeMission(away), "trip started");
  fakeState = away;
  const awayText = renders(React.createElement(Scout, { navigation: nav }), "trip under way");
  ok(/Away scouting/.test(awayText), "trip card");
  let back = away;
  for (let i = 0; i < 8 && SM.activeMission(back); i++) back = h.playWeek(back).s;
  ok(SM.lastReport(back)?.players.length > 0, "report in");
  fakeState = back;
  const repText = renders(React.createElement(Scout, { navigation: nav }), "report");
  const first = SM.lastReport(back).players[0];
  ok(repText.includes(first.name), "report lists the players");
  ok(repText.includes("OVR") && repText.includes("POT"), "bands shown");

  console.log(fails ? `\n${fails} STAFF DETAIL / SCOUT UI CHECK(S) FAILED` : "\nALL STAFF DETAIL / SCOUT UI CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
