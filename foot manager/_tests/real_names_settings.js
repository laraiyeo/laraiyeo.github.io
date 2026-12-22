// Settings → "Real names & logos": the licence code turns an unlicensed save
// into a licensed one in place (realNames.js, APPLY_REAL_NAMES). Clubs,
// players, leagues and competitions take their database names and logos
// everywhere they're stored; the custom club, generated clubs and made-up
// players keep theirs; a wrong code changes nothing; the save round-trips.
const h = require("./h");
const gs = h.req("src/utils/gameState.js");
const F = h.req("src/utils/fictional.js");
const RN = h.req("src/utils/realNames.js");
const L = h.req("src/utils/loans.js");
const sv = h.req("src/utils/saveSystem.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "  ok  " : "  FAIL"} ${m}`);
  if (!c) fails++;
};
const J = JSON.stringify;
const A = gs.gameActions;
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

// What the Settings screen does: load the rows the save needs, then dispatch
async function convert(s, code = F.REAL_DATA_CODE) {
  const { playerIds } = RN.collectRealNameIds(s);
  const teams = await h.q("SELECT team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url FROM teams");
  const players = [];
  for (let i = 0; i < playerIds.length; i += 500) players.push(...(await h.q(`SELECT player_id, short_name, long_name, nationality, player_face_url, team_id FROM players WHERE player_id IN (${playerIds.slice(i, i + 500).join(",")})`)));
  return gs.gameReducer(s, { type: A.APPLY_REAL_NAMES, payload: { code, teams, players } });
}

/** Every string in the save, with its path (for leftover look-alike names). */
// (records of made-up players – generated squads, ids from 9,000,000 – are skipped)
function strings(v, path = "s", out = []) {
  if (v && typeof v === "object" && !Array.isArray(v) && /^\d+$/.test(String(v.playerId ?? "")) && Number(v.playerId) >= 9e6) return out;
  if (typeof v === "string") out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === "object") for (const k of Object.keys(v)) strings(v[k], `${path}.${k}`, out);
  return out;
}

async function dbMaps() {
  const teams = await h.q("SELECT team_id, team_name, display_name, short_name, team_logo_url FROM teams");
  const byTeam = new Map(teams.map((t) => [String(t.team_id), t]));
  return { byTeam };
}

async function checkConverted(label, before, after, { byTeam }) {
  console.log(`== ${label}`);
  ok(after.realNames === true && (!after.world || after.world.realNames === true), "save flagged as licensed");
  ok(RN.usesRealNames(after), "usesRealNames");
  const keep = new Set(before.teams.filter((t) => t.isCustom || t.formerNames?.length).map((t) => t.id));
  // Clubs in the save
  const bad = [];
  for (const t of after.teams) {
    const row = byTeam.get(t.id);
    if (!row || keep.has(t.id)) continue;
    const real = row.display_name || row.team_name;
    if (t.name !== real || t.displayName !== real) bad.push(`${t.id}:${t.name}≠${real}`);
    if ((row.team_logo_url || "") !== (t.teamLogoUrl || "")) bad.push(`${t.id} logo`);
    if ((row.short_name || "") !== (t.shortName || "")) bad.push(`${t.id} short ${t.shortName}≠${row.short_name}`);
  }
  ok(!bad.length, `league clubs: real names, short names and logos ${bad.slice(0, 4).join("; ")}`);
  ok(after.league.every((r) => r.name === after.teams.find((t) => t.id === r.teamId).name), "standings rows follow the clubs");
  // Players in the save
  const ids = after.teams.flatMap((t) => t.players.map((p) => p.id)).filter((id) => /^\d+$/.test(id) && Number(id) < 9e6);
  const rows = new Map((await h.q(`SELECT player_id, short_name, long_name, player_face_url FROM players WHERE player_id IN (${ids.join(",")})`)).map((r) => [String(r.player_id), r]));
  const badP = [];
  let realCount = 0;
  for (const t of after.teams)
    for (const p of t.players) {
      const r = rows.get(p.id);
      if (!r) continue;
      realCount++;
      if (p.name !== (r.short_name || r.long_name) || p.fullName !== (r.long_name || "") || (p.playerFaceUrl || "") !== (r.player_face_url || "")) badP.push(`${p.id}:${p.name}≠${r.short_name}`);
    }
  ok(realCount > 100 && !badP.length, `${realCount} database players: real names and faces ${badP.slice(0, 4).join("; ")}`);
  // No look-alike name of a converted club / player is left anywhere outside free text
  const fakeTeams = new Set();
  before.teams.forEach((t) => byTeam.has(t.id) && !keep.has(t.id) && fakeTeams.add(t.name));
  Object.values(before.world?.teams || {}).forEach((t) => !t.generated && byTeam.has(t.id) && !keep.has(t.id) && fakeTeams.add(t.name));
  // (a look-alike name two database players share can't be resolved without an id: not counted)
  const fakePlayers = new Set();
  const fakeOwner = new Map();
  before.teams.forEach((t) => t.players.forEach((p) => {
    if (!rows.has(p.id)) return;
    if (fakeOwner.has(p.name) && fakeOwner.get(p.name) !== p.id) fakeOwner.set(p.name, null);
    else if (!fakeOwner.has(p.name)) fakeOwner.set(p.name, p.id);
  }));
  fakeOwner.forEach((id, name) => id && fakePlayers.add(name));
  // (a look-alike name can also be some other player's real name: those are fine)
  const protectedNames = new Set();
  [...after.teams, ...(after.euroTeams || [])].forEach((t) => t.players.forEach((p) => protectedNames.add(p.name)));
  // (academy kids get random names from the country's pool: one can match a look-alike by chance)
  after.teams.forEach((t) => (t.academyPlayers || []).forEach((p) => protectedNames.add(p.name)));
  const left = strings(after).filter(([path, v]) => !/\.(body|subject|text|message|headline|title|desc|description)$/.test(path) && !protectedNames.has(v) && (fakeTeams.has(v) || fakePlayers.has(v)));
  ok(left.length === 0, `no look-alike names left (${left.length}) ${left.slice(0, 5).map(([p, v]) => `${p}=${v}`).join("; ")}`);
  const hist = after.teams.flatMap((t) => t.players.flatMap((p) => p.teamHistory || [])).filter((e) => byTeam.has(String(e.teamId)) && !keep.has(String(e.teamId)));
  ok(hist.length > 0 && hist.every((e) => e.teamName === (byTeam.get(String(e.teamId)).display_name || byTeam.get(String(e.teamId)).team_name)), "club history lines carry the real club names");
  ok(hist.every((e) => (e.teamLogoUrl || "") === (byTeam.get(String(e.teamId)).team_logo_url || "")), "club history lines carry the real logos");
  return { rows };
}

/** SettingsScreen rendered to static markup with stubbed react-native (as ui_round5.js does). */
function renderSettings(state) {
  const path = require("path");
  const Module = require("module");
  const React = require("react");
  const stubDir = path.join(__dirname, "_stubs");
  const origResolve = Module._resolveFilename;
  const origLoad = Module._load;
  Module._resolveFilename = function (r, parent, ...rest) {
    if (r === "react-native") return path.join(stubDir, "react-native.js");
    if (r === "react-native-svg") return path.join(stubDir, "svg.js");
    if (r === "@expo/vector-icons") return path.join(stubDir, "icons.js");
    if (/components[\\/]UI$/.test(r)) return path.join(stubDir, "ui.js");
    if (r === "react-native-safe-area-context" || r === "@react-native-async-storage/async-storage" || /context[\\/]GameContext$/.test(r)) return r;
    return origResolve.call(this, r, parent, ...rest);
  };
  Module._load = function (r, parent, ...rest) {
    if (r === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }) };
    if (r === "@react-native-async-storage/async-storage") return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
    if (/utils[\\/]worldFlow$/.test(r)) return { startNextSeason: () => null };
    if (/context[\\/]GameContext$/.test(r)) return { useGame: () => ({ state, dispatch: () => {} }) };
    return origLoad.call(this, r, parent, ...rest);
  };
  const key = path.join(h.root, "src/screens/SettingsScreen.js");
  delete require.cache[key];
  const origErr = console.error;
  console.error = () => {};
  try {
    const { renderToStaticMarkup } = require("react-dom/server");
    const S = h.req("src/screens/SettingsScreen.js").default;
    return renderToStaticMarkup(React.createElement(S, { navigation: { canGoBack: () => true, goBack: () => {}, navigate: () => {}, reset: () => {} } }));
  } catch (e) {
    return `render error: ${e.message}`;
  } finally {
    console.error = origErr;
    Module._resolveFilename = origResolve;
    Module._load = origLoad;
  }
}

(async () => {
  const maps = await dbMaps();

  // ── Unlicensed world career, a few weeks in, with a signing and a loan ──
  let s = await h.worldCareer("ENG1", "Tottenham", false);
  for (let i = 0; i < 3; i++) s = h.playWeek(s).s;
  const seller = s.teams.find((t) => t.id !== s.playerTeam && t.players.some((p) => p.overall >= 72));
  const buy = seller.players.find((p) => p.overall >= 72);
  s = gs.gameReducer(s, { type: "BUY_PLAYER", payload: { playerId: buy.id, player: { ...buy, teamId: seller.id, teamName: seller.name }, fee: 9e6 } });
  const lender = s.teams.find((t) => t.id !== s.playerTeam && t.id !== seller.id && t.players.some((p) => p.overall >= 70 && p.wage > 0));
  const loanee = lender.players.find((p) => p.overall >= 70 && p.wage > 0);
  s = gs.gameReducer(s, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: { ...loanee, teamId: lender.id, teamName: lender.name }, fee: 1e6, wageShare: 0.5, length: "season" } });
  for (let i = 0; i < 2; i++) s = h.playWeek(s).s;
  const before = s;
  ok(before.realNames === false && /London White/.test(mine(before).name), `unlicensed save to start with (${mine(before).name})`);
  ok(mine(before).players.some((p) => p.id === buy.id) && mine(before).players.some((p) => p.id === loanee.id), "signing and loanee in the squad");

  // A wrong code changes nothing
  const wrong = await convert(before, "NOT-THE-CODE");
  ok(wrong === before, "wrong code: save untouched");

  const after = await convert(before);
  ok(after !== before, "licence code converts the save");
  await checkConverted("world career", before, after, maps);
  const me = mine(after);
  ok(/Tottenham/.test(me.name) && !!me.teamLogoUrl, `own club: ${me.name}`);
  ok(after.world.meta.ENG1.name === "Premier League" && after.world.meta.ESP1.name !== "Spanish First Division", `divisions: ${after.world.meta.ENG1.name}, ${after.world.meta.ESP1.name}`);
  ok(after.world.europe.comps.UCL.full === "UEFA Champions League" && after.world.europe.comps.UEL.name === "Europa League", "European competitions");
  ok(Object.values(after.world.cups.list).every((c) => !/National Cup$/.test(c.name)), "other nations' cups");
  ok(!after.cup || !/National Cup$/.test(after.cup.name), `own cup: ${after.cup?.name}`);
  const wBad = Object.values(after.world.teams).filter((t) => !t.generated && maps.byTeam.has(t.id) && t.name !== (maps.byTeam.get(t.id).display_name || maps.byTeam.get(t.id).team_name));
  ok(wBad.length === 0, `world clubs real (${wBad.slice(0, 3).map((t) => t.name).join(", ")})`);
  ok(Object.values(after.world.teams).filter((t) => !t.generated).every((t) => (t.logo || "") === (maps.byTeam.get(t.id)?.team_logo_url || "")), "world clubs carry real logos");
  const genBefore = Object.values(before.world.teams).filter((t) => t.generated);
  ok(genBefore.length > 0 && genBefore.every((t) => J(after.world.teams[t.id]) === J(t)), `${genBefore.length} generated clubs untouched`);
  const th = after.transferHistory.filter((t) => maps.byTeam.has(String(t.fromTeamId)));
  ok(th.length > 0 && th.every((t) => t.fromTeam === (maps.byTeam.get(String(t.fromTeamId)).display_name || maps.byTeam.get(String(t.fromTeamId)).team_name)), "transfer history uses real club names");
  const evs = after.matches.flatMap((m) => m.events || []).filter((e) => e.playerId && /^\d+$/.test(e.playerId) && Number(e.playerId) < 9e6);
  const pRow = new Map((await h.q(`SELECT player_id, short_name, long_name FROM players WHERE player_id IN (${[...new Set(evs.map((e) => e.playerId))].join(",")})`)).map((r) => [String(r.player_id), r.short_name || r.long_name]));
  ok(evs.length > 50 && evs.every((e) => !pRow.has(e.playerId) || e.player === pRow.get(e.playerId)), `match events name the real players (${evs.length})`);
  const acad = (mine(before).academyPlayers || []).map((p) => p.name);
  ok(J((mine(after).academyPlayers || []).map((p) => p.name)) === J(acad), "academy players keep their names");
  ok(J(after.staff) === J(before.staff) && J(after.staffMarket) === J(before.staffMarket), "staff untouched");
  ok(after.currentWeek === before.currentWeek && after.matches.length === before.matches.length && mine(after).budget === mine(before).budget, "no progress lost");
  ok((await convert(after)) === after, "already licensed: nothing to do");

  // Save → load keeps it
  const loaded = gs.gameReducer(gs.initialGameState, { type: A.LOAD_GAME, payload: sv.deserializeState(sv.serializeState(after)) });
  ok(loaded.realNames === true && loaded.world.realNames === true && mine(loaded).name === me.name && mine(loaded).teamLogoUrl === me.teamLogoUrl, "save/load round-trip keeps real names");
  // The save goes on: a week later, still real
  const later = h.playWeek(loaded).s;
  ok(later.realNames === true && later.league.every((r) => !before.league.some((b) => b.name === r.name && b.teamId === r.teamId && maps.byTeam.has(r.teamId))), "plays on with real names");

  // ── Unlicensed database-league career with a custom club ──
  const Lg = (await h.q("SELECT * FROM leagues WHERE league_name='Premier League' ORDER BY team_count DESC"))[0];
  const lt = (await h.q(`SELECT * FROM teams WHERE league_id=${Lg.league_id} ORDER BY avg_overall DESC`)).slice(0, Lg.team_count);
  const pl = await h.q(`SELECT * FROM players WHERE team_id IN (${lt.map((t) => t.team_id).join(",")})`);
  const low = lt[lt.length - 1];
  const crest = { shape: "shield", primary: "#123456", secondary: "#FFFFFF" };
  const row = { team_id: low.team_id, team_name: "Harbour Town", display_name: "Harbour Town", short_name: "HAR", team_color: "#123456", team_away_color: "#FFFFFF", team_logo_url: "", isCustom: true, crest, avg_overall: 70 };
  const pickedRows = pl.filter((p) => String(p.team_id) === String(lt[0].team_id)).slice(0, 16);
  // The squad builder hands over look-alike rows in an unlicensed save
  const picked = pickedRows.map((p) => F.fictionalizePlayerRow(p, {}));
  const made = { player_id: "made_1", short_name: "Z. Maker", long_name: "Zed Maker", position: "MID", overall: 60, age: 20, nationality: "England" };
  let c = gs.gameReducer(gs.initialGameState, { type: A.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: Lg, selectedTeam: row, realNames: false,
    dbTeams: lt.map((t) => (t.team_id === low.team_id ? { ...t, ...row } : t)),
    dbPlayers: pl.filter((p) => !pickedRows.includes(p)), customTeamOverride: { teamId: low.team_id, team: row, players: [...picked, made] } } });
  for (let i = 0; i < 2; i++) c = h.playWeek(c).s;
  const cBefore = c;
  const cAfter = await convert(cBefore);
  const { rows } = await checkConverted("database league with a custom club", cBefore, cAfter, maps);
  const ct0 = mine(cBefore);
  const ct = mine(cAfter);
  ok(ct.name === "Harbour Town" && ct.shortName === ct0.shortName && J(ct.crest) === J(ct0.crest) && ct.teamLogoUrl === ct0.teamLogoUrl, "custom club keeps its name, short name and crest");
  ok(ct.players.find((p) => p.id === "made_1")?.name === "Z. Maker", "created player keeps his name");
  const pick = ct.players.find((p) => p.id === String(pickedRows[0].player_id));
  ok(pick && pick.name === (rows.get(pick.id)?.short_name || pickedRows[0].short_name), `database player in the custom squad gets his real name (${pick && pick.name})`);
  ok(pick.teamHistory.some((e) => e.teamId === ct.id && e.teamName === "Harbour Town"), "his spell at the custom club keeps the club's name");

  // ── A club renamed in Club Look keeps the new name ──
  const renamed = { ...before, teams: before.teams.map((t) => (t.id === before.playerTeam ? { ...t, name: "Spurs Town", displayName: "Spurs Town", formerNames: [{ name: t.name, until: 1 }] } : t)) };
  renamed.world = { ...renamed.world, teams: { ...renamed.world.teams, [before.playerTeam]: { ...renamed.world.teams[before.playerTeam], name: "Spurs Town" } } };
  const rAfter = await convert(renamed);
  ok(mine(rAfter).name === "Spurs Town" && rAfter.world.teams[before.playerTeam].name === "Spurs Town", "rebranded club keeps its name");
  ok(!!mine(rAfter).originalLogoUrl, "its real logo is kept to restore in Club Look");
  ok(rAfter.teams.find((t) => t.id === seller.id).name === maps.byTeam.get(seller.id).display_name || rAfter.teams.find((t) => t.id === seller.id).name === maps.byTeam.get(seller.id).team_name, "other clubs still converted");

  // ── Settings screen: code box on an unlicensed save, a note on a licensed one ──
  console.log("== Settings screen");
  const html = renderSettings(before);
  ok(html.includes("settings-realnames-code") && html.includes("settings-realnames-unlock") && !html.includes(F.REAL_DATA_CODE), "unlicensed save: code box and Unlock button (code never shown)");
  const html2 = renderSettings(after);
  ok(html2.includes("settings-realnames") && /already uses real names/.test(html2) && !html2.includes("settings-realnames-code"), "licensed save: 'already uses real names'");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.log(e.stack);
  process.exit(1);
});
