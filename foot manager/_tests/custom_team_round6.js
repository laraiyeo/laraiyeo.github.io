// Custom team, round 6: the replaced club is the one the team list shows
// lowest (OVR = Math.round(avg_overall)), the created-player nationality list
// is alphabetical with a flag on every nation (and on the chosen one), the
// squad builder's position chips aren't clipped, and a new club starts at the
// bottom of its league: reputation and fans at or under the weakest real
// club's, board asking for survival in the first season.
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

// Hooks outside a renderer
const React = require("react");
React.useState = (init) => {
  let v = typeof init === "function" ? init() : init;
  if (v === true) v = false; // SquadBuilder's `loading`
  if (v && typeof v === "object" && "clubBudget" in v) v = { budget: 400e6, clubBudget: 15e6, clubs: 20 };
  return [v, () => {}];
};
React.useMemo = (fn) => fn();
React.useCallback = (fn) => fn;
React.useEffect = () => {};
React.useDeferredValue = (v) => v;
React.useRef = (v) => ({ current: v });

// Host elements in an expanded tree
function hosts(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el !== "object") return out;
  if (Array.isArray(el)) { el.forEach((x) => hosts(x, out, depth + 1)); return out; }
  const { type, props = {} } = el;
  if (type && typeof type === "object" && type.type) return hosts({ type: type.type, props }, out, depth + 1);
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return hosts(type(props), out, depth + 1);
  out.push(el);
  hosts(props.children, out, depth + 1);
  if (type === "FlatList") hosts(props.ListHeaderComponent, out, depth + 1);
  return out;
}
const textOf = (el) => hosts(el).filter((e) => e.type === "Text").map((e) => [].concat(e.props.children).filter((c) => typeof c === "string" || typeof c === "number").join("")).join(" ");
const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.map(flat).filter(Boolean)) : st || {});
const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

(async () => {
  const CS = h.req("src/utils/customSquad.js");
  const gs = h.req("src/utils/gameState.js");
  const W = h.req("src/utils/world.js");
  const D = h.req("src/data/worldLeagues.js");
  const F = h.req("src/utils/fictional.js");
  const GB = h.req("src/utils/groundBuilder.js");
  const WF = h.req("src/utils/weekFlow.js");
  const LS = h.req("src/screens/customTeam/lookSeed.js");

  const all = await h.q(`SELECT ${TEAM_COLS} FROM teams`);
  // The rows/players CustomTeamScreen gets (LeagueSelectScreen.openCustomTeam)
  const tierData = async (key, realNames = false) => {
    const rows = W.resolveTierRows(D.TIER_BY_KEY[key], all);
    const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
    const players = ids.length ? await h.q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`) : [];
    rows.filter((t) => t.generated).forEach((t) => players.push(...W.generatedSquadRows(t, t.nationality)));
    return { rows: realNames ? rows : F.fictionalizeTeamRows(rows), realRows: rows, players };
  };

  console.log("== the replaced club is the one the team list shows lowest");
  const shown = (r) => Math.round(r.avg_overall); // LeagueSelectScreen's team badge / "OVR n"
  for (const key of ["ENG1", "ENG2", "ENG3", "ESP1", "GER1", "ITA1", "FRA1", "NED1", "SCO1", "USA1"]) {
    const { rows, realRows, players } = await tierData(key);
    const low = CS.lowestRatedTeam(rows, players);
    const minShown = Math.min(...rows.map(shown));
    const minRaw = Math.min(...rows.filter((r) => shown(r) === minShown).map((r) => r.avg_overall));
    const real = realRows.find((r) => String(r.team_id) === String(low.team_id));
    ok(low && shown(low) === minShown && low.avg_overall === minRaw && CS.shownTeamOvr(low) === minShown,
      `${key}: replaces ${real.team_name} (OVR ${shown(low)}); lowest shown OVR ${minShown}`);
  }
  const eng1 = await tierData("ENG1", true);
  const pl = CS.lowestRatedTeam(eng1.rows, eng1.players);
  ok(/Sunderland/.test(pl.team_name) && shown(pl) === 71, `Premier League: Sunderland (71) is replaced, not Burnley (got ${pl.team_name} ${shown(pl)})`);
  const tieA = [{ team_id: "b", avg_overall: 70.2 }, { team_id: "a", avg_overall: 70.2 }, { team_id: "c", avg_overall: 70.4 }];
  ok(CS.lowestRatedTeam(tieA, []).team_id === "a" && CS.lowestRatedTeam([...tieA].reverse(), []).team_id === "a", "ties are broken the same way whatever the row order");
  ok(CS.lowestRatedTeam([{ team_id: "x", avg_overall: 70.4 }, { team_id: "y", avg_overall: 69.6 }], []).team_id === "y", "same shown OVR (70): the lower raw average goes");

  console.log("== nationality list");
  const N = CS.NATIONS;
  ok(N.length >= 30 && N.every((n, i) => i === 0 || fold(N[i - 1]) <= fold(n)), `alphabetical (${N[0]} … ${N[N.length - 1]})`);
  ok(N.join() === [...N].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })).join(), "same order as a locale-aware sort");
  const isFlag = (f) => /^(\u{1F3F4}[\u{E0061}-\u{E007A}]+\u{E007F}|[\u{1F1E6}-\u{1F1FF}]{2})$/u.test(f);
  ok(N.every((n) => isFlag(CS.nationFlag(n))), "every nation has a flag");
  ok(CS.nationFlag("Brazil") === "\u{1F1E7}\u{1F1F7}" && CS.nationFlag("England") === "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}" && CS.nationFlag("Korea Republic") === "\u{1F1F0}\u{1F1F7}", "flags are the right ones (Brazil, England, Korea)");
  ok(N.includes(CS.DEFAULT_SPEC.nationality), "default nationality is in the list");
  const PC = h.req("src/screens/customTeam/PlayerCreator.js").default;
  const pcEl = React.createElement(PC, { budgetLeft: 1e9, onSave: () => {} });
  const chips = hosts(pcEl).filter((e) => /^pc-nation-/.test(e.props.testID || ""));
  ok(chips.length === N.length && chips.every((c, i) => c.props.testID === `pc-nation-${N[i]}`), "creator lists the nations in that order");
  ok(chips.every((c) => textOf(c).includes(CS.nationFlag(c.props.testID.slice(10)))), "each nation chip shows its flag");
  const pcText = textOf(pcEl);
  ok(pcText.includes(`${CS.nationFlag("England")} England`), "the chosen nationality shows its flag");

  console.log("== position chips aren't clipped");
  const SB = h.req("src/screens/customTeam/SquadBuilder.js").default;
  const sbEl = React.createElement(SB, { leagueId: "ENG1", dbTeams: eng1.rows, dbPlayers: eng1.players, onBack: () => {}, onComplete: () => {}, initialTab: "market" });
  const row = hosts(sbEl).find((e) => e.props.testID === "sb-pos-chips");
  const rowStyle = flat(row?.props.style);
  const cc = flat(row?.props.contentContainerStyle);
  ok(row && row.type === "ScrollView" && row.props.horizontal, "position chips are a horizontal row");
  ok(rowStyle.flexShrink === 0 && rowStyle.flexGrow === 0, "the row is never squeezed by the list under it");
  ok(cc.paddingBottom >= 4 && cc.paddingTop >= 1 && cc.alignItems === "center", `room under the chips (padding ${cc.paddingTop}/${cc.paddingBottom})`);
  const pcRows = hosts(pcEl).filter((e) => e.type === "ScrollView" && e.props.horizontal);
  ok(pcRows.length > 0 && pcRows.every((e) => flat(e.props.style).flexShrink === 0 && flat(e.props.contentContainerStyle).paddingBottom >= 4), "creator's chip rows have the same room");

  console.log("== a new club starts at the bottom");
  for (const key of ["ENG1", "ENG3", "ESP1"]) {
    const t = await tierData(key, true);
    const rows = t.realRows;
    const low = CS.lowestRatedTeam(rows, t.players);
    const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
    const dbPlayers = ids.length ? await h.q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`) : [];
    // A strong squad: the best players the league has, so it'd otherwise rank near the top
    const best = [...dbPlayers].filter((p) => String(p.team_id) !== String(low.team_id)).sort((a, b) => b.overall - a.overall);
    const pickRows = ["GK", "GK"].map((pos) => best.find((p) => p.position === pos)).concat(best.filter((p) => p.position !== "GK").slice(0, 14)).filter(Boolean);
    const picks = pickRows.map((p) => CS.marketPick(gs.convertDbPlayerToGamePlayer(p)));
    const made = CS.createCustomPlayer({ name: "New Lad", role: "CM", overall: 70 }, { id: LS.lookSeed({ skin: 2 }, CS.newCreateSalt()) });
    const squad = CS.finalizeSquad([...picks, made], 2e9, 20e6);
    const customTeam = { ...low, team_name: "Fresh FC", display_name: "Fresh FC", short_name: "FFC", isCustom: true, avg_overall: CS.squadAverageOverall(squad.players), starting_budget: squad.startingBudget };
    const s = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
      selectedLeague: { league_id: key, league_name: D.TIER_BY_KEY[key].name, league_level: D.TIER_BY_KEY[key].level, country: D.TIER_BY_KEY[key].country, destinations: W.tierDestinations(key, [], rows.length) },
      selectedTeam: customTeam,
      dbTeams: rows.map((r) => (String(r.team_id) === String(low.team_id) ? { ...r, ...customTeam, generated: false } : r)),
      dbPlayers: dbPlayers.filter((p) => String(p.team_id) !== String(low.team_id) && !squad.players.some((q) => q.id === String(p.player_id))),
      worldTeams: all,
      realNames: true,
      customTeamOverride: { teamId: low.team_id, team: customTeam, players: squad.players },
    } });
    const mine = s.teams.find((x) => x.id === String(low.team_id));
    const others = s.teams.filter((x) => x.id !== mine.id);
    const minRep = Math.min(...others.map((x) => x.reputation));
    ok(mine.isCustom && mine.reputation <= minRep && mine.reputation >= 30, `${key}: reputation ${mine.reputation} ≤ the league's lowest ${minRep} (squad avg ${customTeam.avg_overall})`);
    // The fan base the least-followed real club would start with in this division; a new club starts with a share of its own
    const level = D.TIER_BY_KEY[key].level;
    const minFans = GB.fanBaseFor(minRep, level);
    const newFans = Math.round(GB.fanBaseFor(mine.reputation, level) * GB.NEW_CLUB_FAN_SHARE);
    ok(s.fans && s.fans.base <= minFans * 0.7 && s.fans.base === newFans, `${key}: fan base ${s.fans?.base} (new club) well under the weakest club's ${minFans}`);
    const repRank = [...s.teams].sort((a, b) => b.reputation - a.reputation).findIndex((x) => x.id === mine.id) + 1;
    ok(repRank === s.teams.length, `${key}: last in the league by reputation (${repRank}/${s.teams.length})`);
    const board = WF.getBoardObjective(s);
    // (the bottom division has no drop: there the ask is to stay out of the bottom three)
    ok(board.target === s.teams.length - 3 && (D.TIER_BY_KEY[key]?.lowest ? /bottom three/i : /relegation/i).test(board.label), `${key}: board asks for survival (${board.label}, squad rank ${board.rank})`);
    ok(s.seasonObjectives?.list?.[0]?.target === s.teams.length - 3, `${key}: season objective is ${s.seasonObjectives?.list?.[0]?.label}`);
    if (key === "ENG1") {
      const later = WF.getBoardObjective({ ...s, currentSeason: 2 });
      ok(later.rank === board.rank && (later.rank > Math.ceil(s.teams.length * 0.6) || later.target < s.teams.length - 3), "from season 2 the board goes back to squad strength");
      // A normal (non-custom) career keeps the old formula
      const plain = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
        selectedLeague: { league_id: key, league_name: "Premier League", league_level: 1, country: "England", destinations: [] }, selectedTeam: rows[0], dbTeams: rows, dbPlayers, realNames: true } });
      const top = plain.teams.find((x) => x.id === String(rows[0].team_id));
      ok(top.reputation === Math.min(99, Math.max(30, Math.round(rows[0].avg_overall * 1.1))), "real clubs keep their reputation");
    }
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall custom team round 6 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
