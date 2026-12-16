// Squad builder screens: the player pools (squadPool.js, against the real
// database through a sql.js-backed stand-in for utils/database) and a smoke
// render of SquadBuilder (every tab) and PlayerCreator with stubbed
// react-native and hooks: 25% off, bottom bars clear of the safe area, adding
// a created player returns to the Market, secondary-position chips.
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
const TEAM_COLS = "team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count";
const dbStub = {
  getAllTeams: () => h.q(`SELECT ${TEAM_COLS} FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? h.q(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).join(",")}) ORDER BY overall DESC`) : []),
  getTransferMarketPlayers: ({ count = 50, minOverall = 50, maxOverall = 90 } = {}) => h.q(`SELECT * FROM players WHERE overall BETWEEN ${minOverall} AND ${maxOverall} LIMIT ${count}`),
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/utils[\\/]database$/.test(request)) return dbStub;
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
  return origLoad.call(this, request, ...rest);
};
require(path.join(stubDir, "react-native.js")).PanResponder = { create: () => ({ panHandlers: {} }) };

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

// Hooks outside a renderer: state = its initial value (loading → done, budget → a real one)
const React = require("react");
let budgetState = { budget: 400e6, clubBudget: 15e6, clubs: 20 };
const setCalls = []; // [initial value, value set] for every state setter call
React.useState = (init) => {
  let v = typeof init === "function" ? init() : init;
  if (v === true) v = false; // SquadBuilder's `loading`
  if (v && typeof v === "object" && "clubBudget" in v) v = budgetState;
  const v0 = v;
  return [v, (next) => setCalls.push([v0, typeof next === "function" ? next(v0) : next])];
};
React.useMemo = (fn) => fn();
React.useCallback = (fn) => fn;
React.useEffect = () => {};
React.useDeferredValue = (v) => v;
React.useRef = (v) => ({ current: v });

// Expand an element tree, collecting text
function render(el, out, depth = 0) {
  if (depth > 80 || el == null || typeof el === "boolean") return;
  if (Array.isArray(el)) return el.forEach((x) => render(x, out, depth + 1));
  if (typeof el !== "object") return void out.push(String(el));
  const { type, props = {} } = el;
  if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, out, depth + 1); // memo
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return render(type(props), out, depth + 1);
  if (type === "FlatList") {
    render(props.ListHeaderComponent, out, depth + 1);
    (props.data || []).forEach((item, index) => render(props.renderItem({ item, index }), out, depth + 1));
    if (!(props.data || []).length) render(props.ListEmptyComponent, out, depth + 1);
    return;
  }
  render(props.children, out, depth + 1);
}
const text = (el) => { const out = []; render(el, out); return out.join(" "); };
// Expand until an element of `target` type; → its props
function findProps(el, target, depth = 0) {
  if (depth > 80 || el == null || typeof el !== "object") return null;
  if (Array.isArray(el)) { for (const x of el) { const r = findProps(x, target, depth + 1); if (r) return r; } return null; }
  const { type, props = {} } = el;
  if (type === target) return props;
  if (type && typeof type === "object" && type.type) return findProps({ type: type.type, props }, target, depth + 1);
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return findProps(type(props), target, depth + 1);
  return findProps(props.children, target, depth + 1) || (props.footer ? findProps(props.footer, target, depth + 1) : null);
}
// Every style object in the tree (flattened)
function styles(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el !== "object") return out;
  if (Array.isArray(el)) { el.forEach((x) => styles(x, out, depth + 1)); return out; }
  const { type, props = {} } = el;
  if (type && typeof type === "object" && type.type) return styles({ type: type.type, props }, out, depth + 1);
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return styles(type(props), out, depth + 1);
  const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.map(flat).filter(Boolean)) : st || {});
  if (props.style) out.push(flat(props.style));
  if (props.contentContainerStyle) out.push(flat(props.contentContainerStyle));
  styles(props.children, out, depth + 1);
  if (type === "FlatList") styles(props.ListHeaderComponent, out, depth + 1);
  return out;
}

(async () => {
  const SP = h.req("src/screens/customTeam/squadPool.js");
  const CS = h.req("src/utils/customSquad.js");
  const LS = h.req("src/screens/customTeam/lookSeed.js");
  const SB = h.req("src/screens/customTeam/SquadBuilder.js").default;
  const PC = h.req("src/screens/customTeam/PlayerCreator.js").default;

  console.log("== pools");
  ok(SP.inferRealNames([{ team_id: 1, real_name: "Arsenal" }]) === false && SP.inferRealNames([{ team_id: 1 }]) === true, "licence inferred from the rows the Custom Team screen passes");
  ok(SP.inferRealNames(null) === false && SP.inferRealNames(null, true) === true, "no rows → unlicensed unless told");
  const fake = await SP.loadLeague("ENG1", { realNames: false });
  const real = await SP.loadLeague("ENG1", { realNames: true });
  ok(fake.rows.length === 20 && fake.players.length > 400, `ENG1 from the database: ${fake.rows.length} clubs, ${fake.players.length} players`);
  ok(fake.rows.every((r) => r.real_name !== undefined) && real.rows.every((r) => r.real_name === undefined), "unlicensed rows get look-alike names");
  const samePlayer = (a, b) => a.player_id === b.player_id;
  const i = real.players.findIndex((p) => p.overall >= 85);
  ok(i >= 0 && samePlayer(real.players[i], fake.players[i]) && real.players[i].short_name !== fake.players[i].short_name, `unlicensed player names (${fake.players[i].short_name})`);
  const passed = await SP.loadLeague("ENG1", { dbTeams: fake.rows, dbPlayers: fake.players.slice(0, 30) });
  ok(passed.players.length === 30, "rows passed in by the Custom Team screen are used as they are");
  const country = await SP.loadCountry("ENG1", true);
  const leagueIds = new Set(real.players.map((p) => String(p.player_id)));
  ok(country.length > 300 && !country.some((p) => leagueIds.has(String(p.player_id))), `country pool: ${country.length} players from England's other divisions`);
  const world = await SP.loadWorld(false);
  ok(world.length > 10000, `world pool: ${world.length} players`);
  const items = real.players.map(SP.poolItem);
  const it = items.find((x) => x.overall >= 85);
  ok(CS.SQUAD_DISCOUNT === 0.25 && it.price === Math.round(it.value * 0.75) && it.id === String(it.row.player_id), "pool item: 75% price (25% off), DB id");
  const merged = SP.mergePools(items, country.map(SP.poolItem), world.map(SP.poolItem));
  ok(new Set(merged.map((x) => x.id)).size === merged.length, `merged pools have no duplicates (${merged.length})`);
  const pick = SP.toMarketPick(it);
  ok(pick.id === it.id && pick.squadPrice === it.price && pick.squadFrom.teamName === it.teamName && pick.overall === it.overall && pick.detailedAttrs, "picked item becomes a full game player");
  const auto = CS.autoFill(items, [], CS.leagueBudget(real.rows, real.players).budget, 18, SP.toMarketPick);
  ok(auto.length === 18 && auto.every((p) => p.squadSource === "market" && p.detailedAttrs), "auto-fill over pool items builds full players");

  console.log("== smoke render");
  const squad = [
    ...auto.slice(0, 14),
    CS.createCustomPlayer({ name: "Zed Made", role: "GK", overall: 77, badges: { SHOT_STOPPER: "gold" } }, { id: LS.lookSeed({ skin: 1 }, CS.newCreateSalt()) }),
  ];
  const base = { leagueId: "ENG1", dbTeams: real.rows, dbPlayers: real.players, onBack: () => {}, onComplete: () => {} };
  let t;
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "market" })); } catch (e) { t = ""; console.log(e); }
  ok(/Build your squad/.test(t) && /Market/.test(t) && /Confirm squad \(15\)/.test(t), "market tab renders (header, tabs, confirm enabled at 15)");
  ok(/Budget/.test(t) && /Spent/.test(t) && /Left/.test(t) && /\$400\.0M/.test(t), "budget / spent / left shown");
  ok(/25%offtransfervalue/.test(t.replace(/\s+/g, "")) && !/10%off/.test(t.replace(/\s+/g, "")), "market says 25% off");
  const sbEl = React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "market", replacing: { name: "Bottom Town", level: 74.6 } });
  const sbStyles = styles(sbEl);
  ok(sbStyles.some((st) => st.position === "absolute" && st.bottom === 0 && st.paddingBottom >= 34 + 8), "confirm bar sits above the bottom safe area (inset 34)");
  ok(sbStyles.some((st) => st.paddingBottom >= 90 + 34), "market list scrolls clear of the confirm bar and safe area");
  t = text(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "squad", replacing: { name: "Bottom Town", level: 74.6 } }));
  ok(/takestheplaceofBottomTown/.test(t.replace(/\s+/g, "")) && /lowest-rated/.test(t), "my-squad tab says which club is replaced");
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "squad" })); } catch (e) { t = ""; console.log(e); }
  ok(/Zed Made|Z\. Made/.test(t) && /CREATED/.test(t) && /GK/.test(t), "my-squad tab lists players and marks created ones");
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad.slice(0, 5), initialTab: "squad" })); } catch (e) { t = ""; console.log(e); }
  ok(/Pick at least 15 players \(10 more\)/.test(t), "confirm explains why it's disabled under 15");
  budgetState = { budget: 1e6, clubBudget: 15e6, clubs: 20 };
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "squad" })); } catch (e) { t = ""; console.log(e); }
  ok(/Over budget/.test(t), "over budget shown on the confirm button");
  budgetState = { budget: 400e6, clubBudget: 15e6, clubs: 20 };
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad.filter((p) => p.position !== "GK"), initialTab: "squad" })); } catch (e) { t = ""; console.log(e); }
  ok(/No goalkeeper/.test(t), "warns with no goalkeeper");
  try { t = text(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "create" })); } catch (e) { t = ""; console.log(e); }
  ok(/Add to squad/.test(t) && /Badges/.test(t) && /Cost\(75%ofvalue\)/.test(t.replace(/\s+/g, "")), "create tab renders the creator (cost = 75% of value)");
  // Adding a created player goes back to the Market (editing one goes to My Squad)
  setCalls.length = 0;
  const pcProps = findProps(React.createElement(SB, { ...base, initialPlayers: squad, initialTab: "create" }), PC);
  ok(pcProps && pcProps.bottomInset >= 34 + 8, "creator is told to keep clear of the bottom safe area");
  pcProps.onSave(CS.createCustomPlayer({ name: "New Guy", role: "ST", overall: 70 }, { id: "cp_ui_new" }));
  ok(setCalls.some(([v0, v]) => v0 === "create" && v === "market"), "after Add to squad the builder switches to the Market tab");
  const pcStyles = styles(React.createElement(PC, { budgetLeft: 1e9, onSave: () => {}, bottomInset: 42 }));
  ok(pcStyles.some((st) => st.position === "absolute" && st.bottom === 0 && st.paddingBottom >= 42), "creator's cost / Add bar is padded by the bottom inset");
  t = text(React.createElement(PC, { budgetLeft: 1e9, onSave: () => {} }));
  ok(/Also plays/.test(t) && /CAM/.test(t) && /Diamond \+/.test(t), "creator offers secondary positions and shows badge premiums");
  try { t = text(React.createElement(PC, { budgetLeft: 1e9, initial: squad[squad.length - 1], onSave: () => {}, onCancel: () => {} })); } catch (e) { t = ""; console.log(e); }
  ok(/Save/.test(t) && /Cancel/.test(t) && /Zed Made/.test(t) && /Gold/.test(t), "creator in edit mode shows the player, his badge and Save/Cancel");
  try { t = text(React.createElement(PC, { budgetLeft: 100, onSave: () => {} })); } catch (e) { t = ""; console.log(e); }
  ok(/Not enough budget/.test(t), "creator blocks a player you can't afford");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
