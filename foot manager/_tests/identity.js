// Club identity: badge specs (crest.js), kits (kits.js), keeper clash rule,
// match kit resolution, Club Look rebrand cost / once-a-season rule, custom
// team creation storing crest & kits, the name-step badge staying put while
// the name is typed (crestForClub), plus a smoke render of the badge / kit
// designers, Club Look and team creation with stubbed react-native.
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
let gameValue = null;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  if (/context[\\/]GameContext$/.test(request)) return { useGame: () => gameValue };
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
const J = (x) => JSON.stringify(x);
const noNaN = (s) => typeof s === "string" && s.length > 0 && !/NaN|undefined|Infinity/.test(s);

(async () => {
  const C = h.req("src/utils/crest.js");
  const K = h.req("src/utils/kits.js");
  const gs = h.req("src/utils/gameState.js");
  const A = gs.gameActions;

  console.log("== badge building blocks");
  ok(C.CREST_PRESETS.length >= 12, `${C.CREST_PRESETS.length} presets (12+)`);
  ok(C.EMBLEMS.length >= 15, `${C.EMBLEMS.length} emblems (15+)`);
  const needShapes = ["shield", "peaked", "rounded", "pointed", "round", "oval", "square"];
  ok(needShapes.every((id) => C.SHAPE_BY_ID[id]), `shapes include ${needShapes.join(", ")} (${C.CREST_SHAPES.length} total)`);
  const needPatterns = ["plain", "stripes", "thinStripes", "hoops", "halves", "quarters", "sash", "chevron"];
  ok(needPatterns.every((p) => C.PATTERN_IDS.includes(p)), `patterns include ${needPatterns.join(", ")} (${C.PATTERNS.length} total)`);
  const needEmblems = ["ship", "bridge", "lamp", "wheel", "anchor", "castle", "lion", "eagle", "ball", "star", "crown", "tree", "key", "tower"];
  ok(needEmblems.every((id) => C.EMBLEM_BY_ID[id]), "emblems include ship, bridge, lamp, wheel, anchor, castle, lion, eagle, ball, star, crown, tree, key, tower");
  ok(C.CREST_SHAPES.every((s) => noNaN(s.d)) && C.EMBLEMS.every((e) => e.parts.length && e.parts.every((p) => noNaN(p.d))), "all shape and emblem path data is well-formed");
  ok(C.PATTERN_IDS.every((p) => C.patternPaths(p, { x: 30, y: 8, w: 60, h: 88 }).every(noNaN)) && C.patternPaths("plain").length === 0, "pattern geometry is well-formed for badges and shirts");
  ok(new Set(C.EMBLEMS.map((e) => e.id)).size === C.EMBLEMS.length && new Set(C.CREST_SHAPES.map((s) => s.id)).size === C.CREST_SHAPES.length, "ids are unique");

  console.log("== presets & validation");
  const club = { name: "Harbour Town", short: "HT" };
  const presetSpecs = C.CREST_PRESETS.map((p) => C.applyPreset(p, club));
  ok(presetSpecs.every((s) => s && J(C.normalizeCrest(s)) === J(s)), "every preset is already a valid normalised spec");
  ok(presetSpecs.every((s) => s.emblems.length >= 1 && s.emblems.length <= C.MAX_EMBLEMS && s.texts.length <= C.MAX_TEXTS), "presets: 1-3 emblems, at most 3 texts");
  ok(presetSpecs.every((s) => s.texts.every((t) => !t.content.includes("$"))), "preset text placeholders are filled with the club's name / initials");
  ok(presetSpecs.some((s) => s.texts.some((t) => t.content === "HT")) && presetSpecs.some((s) => s.texts.some((t) => t.content === "HARBOUR TOWN")), "short name and full name both used by presets");
  ok(presetSpecs.some((s) => s.texts.some((t) => t.arc !== 0)), "some presets bend text along an arc");
  ok(C.normalizeCrest(null) === null && C.normalizeCrest("x") === null, "missing spec → null (old behaviour kept)");
  const junk = C.normalizeCrest({
    shape: "blob", bg: { pattern: "zigzag", c1: "red", c2: "#abc" },
    emblems: [{ id: "ship", x: 500, y: -4, scale: 9, rot: 725, color: "nope" }, { id: "unicorn" }, { id: "star" }, { id: "ball" }, { id: "key" }],
    texts: [{ content: "A VERY LONG CLUB NAME INDEED", size: 99, arc: 400, font: "comic", spacing: 40 }],
    border: { width: 50, style: "wavy" },
  });
  ok(junk.shape === "shield" && junk.bg.pattern === "plain" && junk.bg.c1 === C.DEFAULT_CREST.bg.c1 && junk.bg.c2 === "#AABBCC", "bad shape/pattern/colour fall back; short hex expands");
  ok(junk.emblems.length === 3 && junk.emblems[0].x === 100 && junk.emblems[0].y === 0 && junk.emblems[0].scale === 2.2 && junk.emblems[0].rot === 5 && junk.emblems[0].color === "#FFFFFF", "max 3 emblems, unknown ones dropped, values clamped");
  const tx = junk.texts[0];
  ok(tx.content.length === C.MAX_TEXT_LEN && tx.size === 30 && tx.arc === 100 && tx.font === "heavy" && tx.spacing === 8, "text: length, size, bend, spacing and font clamped");
  ok(junk.border.width === 10 && junk.border.style === "solid", "border clamped");
  console.log("== name step: the badge doesn't change while typing");
  const design = (sp) => J({ ...sp, texts: sp.texts.map(({ content, ...t }) => t) }); // everything but the words
  const typed = "Harbour Town Rovers".split("").map((_, i, a) => a.slice(0, i + 1).join(""));
  ok(C.startPresetIndex(() => 0) === 0 && C.startPresetIndex(() => 0.9999) === C.CREST_PRESETS.length - 1, "starting preset is picked once from a random draw (not from the name)");
  for (const p of C.CREST_PRESETS) {
    const frames = typed.map((nm) => C.crestForClub({ presetId: p.id }, { name: nm, short: C.initialsOf(nm) }));
    if (!frames.every((fr) => design(fr) === design(frames[0]))) { ok(false, `preset ${p.id}: design changed while typing`); break; }
  }
  ok(true, `every preset keeps its shape, colours, emblems and text style for all ${typed.length} keystrokes`);
  const withShort = C.CREST_PRESETS.find((p) => p.spec.texts.some((t) => t.content === "$SHORT"));
  const withName = C.CREST_PRESETS.find((p) => p.spec.texts.some((t) => t.content === "$NAME"));
  ok(C.crestForClub({ presetId: withShort.id }, { name: "Harbour Town", short: "HT" }).texts.some((t) => t.content === "HT") && C.crestForClub({ presetId: withShort.id }, { name: "Harbour Town Rovers", short: "HTR" }).texts.some((t) => t.content === "HTR"), "…only the initials on the badge follow the name");
  ok(C.crestForClub({ presetId: withName.id }, { name: "Harbour", short: "" }).texts.some((t) => t.content === "HARBOUR"), "…and the full name, on presets that show it");
  ok(J(C.crestForClub({ presetId: withName.id }, { name: "A" })) === J(C.crestForClub({ presetId: withName.id }, { name: "A" })), "the preview is a pure function of preset + name");
  // A customised badge: only text still showing the old name / initials follows the name
  const base0 = C.crestForClub({ presetId: withShort.id }, { name: "Harbour Town", short: "HT" });
  const custom = { ...base0, bg: { ...base0.bg, c1: "#00B36E" }, texts: [...base0.texts, C.normalizeText({ ...C.defaultText("EST 1901"), y: 90 })] };
  const renamed = C.crestForClub({ presetId: withShort.id, crest: custom, filledFor: { name: "Harbour Town", short: "HT" } }, { name: "Harbour Town Rovers", short: "HTR" });
  ok(design(renamed) === design(custom) && renamed.bg.c1 === "#00B36E", "a designed badge keeps its design when the club is renamed");
  ok(renamed.texts.some((t) => t.content === "HTR") && renamed.texts.some((t) => t.content === "EST 1901") && !renamed.texts.some((t) => t.content === "HT"), "initials text follows the new name; the user's own text stays");
  const ownIni = { ...custom, texts: custom.texts.map((t) => (t.content === "HT" ? { ...t, content: "XYZ" } : t)) };
  const r2 = C.crestForClub({ presetId: withShort.id, crest: ownIni, filledFor: { name: "Harbour Town", short: "HT" } }, { name: "Other Club", short: "OC" });
  ok(r2 === ownIni, "text the user rewrote isn't touched (same object back)");
  ok(C.crestForClub({ presetId: withShort.id, crest: custom, filledFor: { name: "Harbour Town", short: "HT" } }, { name: "Harbour Town", short: "HT" }) === custom, "same name → the very same badge object (no re-render churn)");

  const gen = C.generatedCrestSpec("London White", "#FFFFFF");
  ok(gen && J(C.generatedCrestSpec("London White", "#FFFFFF")) === J(gen) && gen.texts[0].content.length >= 2, "generated-crest look-alike spec is deterministic");

  console.log("== colours");
  ok(C.deltaE("#C8102E", "#E63946") < K.CLASH_DE && C.deltaE("#C8102E", "#FFFFFF") > 60, "ΔE: red vs scarlet close, red vs white far");
  ok(C.normHex("abc") === "#AABBCC" && C.normHex("#00b36e") === "#00B36E" && C.normHex("zz") === null, "hex normalisation");

  console.log("== kits: defaults, migration, determinism");
  let s = await h.career();
  const teams = s.teams;
  ok(teams.every((t) => !t.crest && !t.kits), "an existing save has no crest/kits fields (old-save shape)");
  const all = teams.map((t) => K.teamKits(t));
  ok(all.every((k) => K.KIT_SLOTS.every((slot) => C.isHex(k[slot].primary) && C.PATTERN_IDS.includes(k[slot].pattern))), "every club gets a complete home/away/keeper set");
  ok(teams.every((t, i) => J(K.teamKits({ ...t })) === J(all[i])), "teamKits is deterministic (same club → same kits, any object copy)");
  ok(teams.every((t, i) => C.deltaE(all[i].home.primary, t.teamColor) < 1), "home shirt uses the club's real colour");
  ok(all.every((k) => !K.keeperClash(k).clash), "derived keeper kits never clash with their own outfield kits");
  ok(all.every((k) => K.kitDistance(k.home, k.away) >= 25), "derived away kits differ from home kits");
  const patterned = all.filter((k) => k.home.pattern !== "plain").length;
  const distinct = new Set(all.map((k) => J(k.home))).size;
  console.log(`  ${patterned}/${all.length} home shirts patterned, ${distinct} distinct home kits`);
  ok(distinct === all.length, "no two clubs in the league share the same home kit");
  const fict = await h.worldCareer("ENG1", "", false);
  const fk = fict.teams.map((t) => K.teamKits(t));
  ok(fk.every((k) => !K.keeperClash(k).clash) && new Set(fk.map((k) => J(k.home))).size === fk.length, "unlicensed (generated-crest) clubs get unique, valid kits too");
  ok(K.teamKits(null).home && K.teamKits({}).keeper, "teamKits survives missing teams");
  const partial = K.teamKits({ name: "X", teamColor: "#112233", kits: { home: { primary: "#FF0000" } } });
  ok(partial.home.primary === "#FF0000" && partial.away && partial.keeper && partial.home.socks.color, "partial stored kits are filled in");

  console.log("== keeper clash rule");
  const base = K.deriveKits({ name: "Reds", primary: "#C8102E", secondary: "#FFFFFF" });
  const bad = { ...base, keeper: { ...base.keeper, primary: "#D0152F", secondary: "#D0152F", pattern: "plain" } };
  const c1 = K.keeperClash(bad);
  ok(c1.clash && c1.with === "home", `keeper nearly the home red → clash with home (ΔE ${c1.distance})`);
  const bad2 = { ...base, keeper: { ...base.keeper, primary: base.away.primary, secondary: base.away.primary, pattern: "plain" } };
  ok(K.keeperClash(bad2).clash && K.keeperClash(bad2).with === "away", "keeper same as the away shirt → clash with away");
  const good = { ...base, keeper: K.keeperKitFor("#C6FF00") };
  ok(!K.keeperClash(good).clash, "lime keeper vs red/white → allowed");
  ok(K.keeperClash(K.kitsFromCrest(presetSpecs[0], "Mariners")).clash === false, "kits made from a badge start clash-free");

  console.log("== match kits");
  const red1 = { name: "Red A", teamColor: "#C8102E", teamAwayColor: "#FFFFFF", teamLogoUrl: "x" };
  const red2 = { name: "Red B", teamColor: "#E63946", teamAwayColor: "#14213D", teamLogoUrl: "x" };
  const blue = { name: "Blue C", teamColor: "#1D4F9C", teamAwayColor: "#FFFFFF", teamLogoUrl: "x" };
  let m = K.resolveMatchKits(red1, red2);
  ok(m.away.which === "away" && !K.kitsClash(m.home.outfield, m.away.outfield), "red vs red: away side changes to its away kit");
  m = K.resolveMatchKits(red1, blue);
  ok(m.away.which === "home", "red vs blue: both wear home kits");
  const twin = { name: "Twin", teamColor: "#C8102E", teamAwayColor: "#C8102E", teamLogoUrl: "x", kits: { home: { primary: "#C8102E" }, away: { primary: "#C40F2C" } } };
  m = K.resolveMatchKits(red1, twin);
  ok(m.away.which === "alt" && !K.kitsClash(m.home.outfield, m.away.outfield), "both kits clash → plain change kit that doesn't");
  let worstOut = 999;
  let worstGk = 999;
  for (const ht of teams) for (const at of teams) {
    if (ht === at) continue;
    const r = K.resolveMatchKits(ht, at);
    worstOut = Math.min(worstOut, K.kitDistance(r.home.outfield, r.away.outfield));
    const outs = [r.home.outfield, r.away.outfield];
    worstGk = Math.min(worstGk, ...outs.map((o) => K.keeperDistance(r.home.keeper, o)), ...outs.map((o) => K.keeperDistance(r.away.keeper, o)), K.keeperDistance(r.away.keeper, r.home.keeper));
  }
  console.log(`  all ${teams.length * (teams.length - 1)} fixtures: closest outfield ΔE ${worstOut.toFixed(1)}, closest keeper ΔE ${worstGk.toFixed(1)}`);
  ok(worstOut >= K.CLASH_DE, "no fixture in the league has clashing outfield kits");
  ok(worstGk >= K.KEEPER_MIN_DE, "keepers always stand out from both outfield kits and each other");
  ok(J(K.resolveMatchKits(teams[0], teams[1])) === J(K.resolveMatchKits(teams[0], teams[1])), "match kits deterministic");

  console.log("== Club Look: cost & once-per-season");
  const me = () => s.teams.find((t) => t.id === s.playerTeam);
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 200e6 } : t)) };
  const fee = K.rebrandFee(s);
  ok(fee >= 1e6, `rebrand fee scales with the club: ${fee}`);
  const poor = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 0 } : t)) };
  ok(K.rebrandFee(poor) < fee, "a poorer club pays less");
  const oldName = me().name;
  const logo = me().teamLogoUrl;
  let q = K.quoteClubLook(s, { name: "Tottenham Rovers" });
  ok(q.nameChanged && !q.coloursChanged && q.fee === fee && !q.blocked, "name change quoted at the rebrand fee");
  const budget0 = me().budget;
  s = gs.gameReducer(s, { type: A.UPDATE_CLUB_LOOK, payload: { name: "Tottenham Rovers", shortName: "TRV" } });
  ok(me().name === "Tottenham Rovers" && me().shortName === "TRV" && me().budget === budget0 - fee, "rename applied and fee paid");
  ok(s.league.find((r) => r.teamId === s.playerTeam).name === "Tottenham Rovers" && me().players.every((p) => p.teamName === "Tottenham Rovers"), "league table and squad follow the new name");
  ok(s.finances[0].type === "rebrand" && s.finances[0].amount === -fee, "fee logged in finances");
  ok(me().lastRebrandSeason === s.currentSeason && me().formerNames?.[0]?.name === oldName, "season of the rebrand and the former name are recorded");
  q = K.quoteClubLook(s, { name: "Another Name" });
  ok(q.blocked && /once per season/.test(q.reason), "second rename in the same season is blocked");
  const before = s;
  s = gs.gameReducer(s, { type: A.UPDATE_CLUB_LOOK, payload: { name: "Another Name" } });
  ok(s === before, "…and the reducer refuses it");
  const kitsNow = K.teamKits(me());
  q = K.quoteClubLook(s, { kits: { ...kitsNow, home: { ...kitsNow.home, primary: "#00B36E" } } });
  ok(q.coloursChanged && q.blocked, "colour change in the same season is blocked too");
  const crest = presetSpecs[2];
  const styled = { ...kitsNow, home: { ...kitsNow.home, pattern: "hoops", collar: { style: "polo", color: "#FFFFFF" } } };
  q = K.quoteClubLook(s, { crest, kits: styled });
  ok(q.crestChanged && q.kitsChanged && !q.coloursChanged && q.fee === 0 && !q.blocked, "badge + kit-style changes are free, any time");
  const b1 = me().budget;
  s = gs.gameReducer(s, { type: A.UPDATE_CLUB_LOOK, payload: { crest, kits: styled } });
  ok(J(me().crest) === J(crest) && me().budget === b1 && K.teamKits(me()).home.pattern === "hoops", "badge and kits saved for free");
  ok(me().teamLogoUrl === "" && me().originalLogoUrl === logo, "designed badge replaces the real logo (kept to restore)");
  ok(C.syncCrestRegistry(s.teams) && C.crestForName("Tottenham Rovers") === me().crest, "badge registry finds the club's crest by name");
  s = gs.gameReducer(s, { type: A.UPDATE_CLUB_LOOK, payload: { useOriginalLogo: true } });
  ok(!me().crest && me().teamLogoUrl === logo, "original logo can be restored");
  const nextSeason = { ...s, currentSeason: s.currentSeason + 1 };
  const k2 = K.teamKits(nextSeason.teams.find((t) => t.id === s.playerTeam));
  q = K.quoteClubLook(nextSeason, { name: "Spurs Town", kits: { ...k2, home: { ...k2.home, primary: "#00B36E" } } });
  ok(!q.blocked && q.nameChanged && q.coloursChanged && q.fee === Math.round(K.rebrandFee(nextSeason) * 1.5 / 50000) * 50000, "next season: name + colours allowed, costs 1.5×");
  const ns = gs.gameReducer(nextSeason, { type: A.UPDATE_CLUB_LOOK, payload: { kits: { ...k2, home: { ...k2.home, primary: "#00B36E" } } } });
  const nt = ns.teams.find((t) => t.id === s.playerTeam);
  ok(nt.teamColor === "#00B36E" && (ns.world ? ns.world.teams[s.playerTeam]?.color === "#00B36E" : true), "colour change updates the club colour (and the world entry)");
  const broke = { ...nextSeason, teams: nextSeason.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 1000 } : t)) };
  q = K.quoteClubLook(broke, { name: "Skint FC" });
  ok(q.blocked && /afford/.test(q.reason), "can't rebrand without the money");
  ok(J(JSON.parse(J(ns)).teams.find((t) => t.id === s.playerTeam).kits) === J(nt.kits), "kits survive a save round-trip (plain JSON)");

  console.log("== custom team creation stores crest & kits");
  const L = (await h.q("SELECT * FROM leagues WHERE league_name='Premier League' ORDER BY team_count DESC"))[0];
  let lt = await h.q(`SELECT * FROM teams WHERE league_id=${L.league_id} ORDER BY avg_overall DESC`);
  lt = lt.slice(0, L.team_count);
  const pl = await h.q(`SELECT * FROM players WHERE team_id IN (${lt.map((t) => t.team_id).join(",")})`);
  const low = lt[lt.length - 1];
  const myCrest = presetSpecs[0];
  const myKits = K.kitsFromCrest(myCrest, "Harbour Town");
  const row = { team_id: low.team_id, team_name: "Harbour Town", display_name: "Harbour Town", short_name: "HT", team_color: myKits.home.primary, team_away_color: myKits.away.primary, team_logo_url: "", isCustom: true, crest: myCrest, kits: myKits, avg_overall: 70 };
  const picked = pl.filter((p) => String(p.team_id) === String(lt[0].team_id)).slice(0, 18);
  const cs = gs.gameReducer(gs.initialGameState, { type: A.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: L, selectedTeam: row, dbTeams: lt.map((t) => (t.team_id === low.team_id ? { ...t, ...row } : t)),
    dbPlayers: pl.filter((p) => !picked.includes(p)), customTeamOverride: { teamId: low.team_id, team: row, players: picked } } });
  const ct = cs.teams.find((t) => t.id === String(low.team_id));
  ok(ct && ct.name === "Harbour Town" && J(ct.crest) === J(myCrest), "custom club carries its designed crest");
  ok(J(K.teamKits(ct)) === J(K.normalizeKits(myKits)) && ct.teamColor === myKits.home.primary && ct.teamAwayColor === myKits.away.primary, "custom club carries its kits and club colours");

  console.log("== smoke render (stubbed react-native)");
  const React = require("react");
  let forcedTab = null;
  let forcedName = null; // the first "" state (CustomTeamScreen's club name) reads this
  React.useState = (init) => {
    let v = typeof init === "function" ? init() : init;
    if (forcedTab && (v === "presets" || v === "style" || v === "overview")) v = forcedTab;
    if (forcedName != null && v === "") {
      v = forcedName;
      forcedName = null;
    }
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
    if (type === "FlatList") {
      render(props.ListHeaderComponent, out, depth + 1);
      (props.data || []).slice(0, 5).forEach((item, index) => render(props.renderItem({ item, index }), out, depth + 1));
      return;
    }
    if (typeof type === "string" && props.d != null && !noNaN(String(props.d))) out.push("!!BAD_PATH");
    if (typeof type === "string" && props.transform != null && /NaN/.test(String(props.transform))) out.push("!!BAD_TRANSFORM");
    render(props.children, out, depth + 1);
    if (props.footer) render(props.footer, out, depth + 1);
  }
  const txt = (el) => { const o = []; render(el, o); return o.join(" "); };
  const CrestBadge = h.req("src/components/crest/CrestBadge.js").default;
  const KitView = h.req("src/components/kit/KitView.js").default;
  const GeneratedCrest = h.req("src/components/GeneratedCrest.js").default;
  const BadgeEditor = h.req("src/components/crest/BadgeEditor.js").default;
  const KitEditor = h.req("src/components/kit/KitEditor.js").default;
  const ClubLookScreen = h.req("src/screens/ClubLookScreen.js").default;
  const CustomTeamScreen = h.req("src/screens/CustomTeamScreen.js").default;
  const E = React.createElement;
  let t = presetSpecs.map((sp) => txt(E(CrestBadge, { spec: sp, size: 60 }))).join(" ");
  ok(!t.includes("!!BAD"), "every preset renders without bad geometry");
  ok(txt(E(CrestBadge, { spec: { ...C.DEFAULT_CREST, texts: [{ content: "ARC", arc: 50 }], emblems: C.EMBLEMS.slice(0, 3).map((e) => C.defaultEmblem(e.id)) } })).includes("ARC"), "bent text renders through a text path");
  t = K.KIT_SLOTS.map((sl) => txt(E(KitView, { kit: all[0][sl], number: 9 }))).join(" ");
  ok(!t.includes("!!BAD") && t.includes("9"), "kits render (with number)");
  C.syncCrestRegistry([{ name: "Registry FC", crest: presetSpecs[3] }]);
  ok(txt(E(GeneratedCrest, { name: "Registry FC", size: 30 })) === txt(E(CrestBadge, { spec: presetSpecs[3], size: 30 })), "GeneratedCrest draws a club's designed crest found by name");
  ok(txt(E(GeneratedCrest, { name: "Nobody Utd", color: "#123456" })).includes("NU"), "GeneratedCrest unchanged for clubs without a designed crest");
  for (const tab of ["presets", "shape", "background", "emblems", "text", "border"]) {
    forcedTab = tab;
    const spec = { ...presetSpecs[1], texts: [C.defaultText("FC")] };
    const out = txt(E(BadgeEditor, { value: spec, onChange: () => {}, clubName: "Harbour Town", shortName: "HT" }));
    ok(!out.includes("!!BAD") && out.length > 50, `badge designer renders the ${tab} tab`);
  }
  for (const tab of ["style", "sleeves", "collar", "shorts", "socks", "number"]) {
    forcedTab = tab;
    const out = txt(E(KitEditor, { kits: bad, onChange: () => {}, crest: presetSpecs[0], clubName: "Harbour Town" }));
    ok(!out.includes("!!BAD") && /Keeper kit is too close/.test(out), `kit designer renders the ${tab} tab (with the keeper clash warning)`);
  }
  forcedTab = null;
  gameValue = { state: s, dispatch: () => {} };
  const look = txt(E(ClubLookScreen, { navigation: { goBack: () => {}, navigate: () => {} } }));
  ok(/Club Look/.test(look) && /Already rebranded/.test(look) && /Edit badge/.test(look), "Club Look renders (badge, kits, rebrand locked this season)");
  gameValue = { state: nextSeason, dispatch: () => {} };
  const look2 = txt(E(ClubLookScreen, { navigation: { goBack: () => {} } }));
  ok(/Rebrand fee/.test(look2) && /Home colour/.test(look2), "Club Look next season shows the fee and colour pickers");
  forcedTab = "badge";
  ok(/Club Badge/.test(txt(E(ClubLookScreen, { navigation: { goBack: () => {} } }))), "Club Look badge editor renders");
  forcedTab = "kits";
  ok(/Club Kits/.test(txt(E(ClubLookScreen, { navigation: { goBack: () => {} } }))), "Club Look kit editor renders");
  forcedTab = null;
  const ctOut = txt(E(CustomTeamScreen, { navigation: { goBack: () => {}, navigate: () => {} }, route: { params: { leagueId: L.league_id, leagueName: "Premier League", dbTeams: lt, dbPlayers: [] } } }));
  ok(/Create Your Club/.test(ctOut) && /Badge/.test(ctOut) && /Kits/.test(ctOut) && /Squad/.test(ctOut), "team creation renders its first step with the 4-step bar");
  // Render the name step as the name is typed: the badge design must not move
  function findProps(el, target, depth = 0) {
    if (depth > 120 || el == null || typeof el !== "object") return null;
    if (Array.isArray(el)) { for (const x of el) { const r = findProps(x, target, depth + 1); if (r) return r; } return null; }
    const { type, props = {} } = el;
    if (type === target) return props;
    if (type && typeof type === "object" && type.type) return findProps({ type: type.type, props }, target, depth + 1);
    if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return findProps(type(props), target, depth + 1);
    return findProps(props.children, target, depth + 1);
  }
  const realRandom = Math.random;
  Math.random = () => 0.37; // useState's initialiser re-runs on every stub render: keep the draw fixed, as one mount would
  const shots = ["H", "Ha", "Harb", "Harbour", "Harbour T", "Harbour Town"].map((nm) => {
    forcedName = nm;
    return findProps(E(CustomTeamScreen, { navigation: { goBack: () => {}, navigate: () => {} }, route: { params: { leagueId: L.league_id, leagueName: "Premier League", dbTeams: lt, dbPlayers: pl } } }), CrestBadge)?.spec;
  });
  Math.random = realRandom;
  ok(shots.every(Boolean) && shots.every((sp) => design(sp) === design(shots[0])), "name step: the badge preview keeps one design while the club name is typed");
  const lowRow = h.req("src/utils/customSquad.js").lowestRatedTeam(lt, pl);
  forcedName = "Harbour Town";
  const ct2 = txt(E(CustomTeamScreen, { navigation: { goBack: () => {}, navigate: () => {} }, route: { params: { leagueId: L.league_id, leagueName: "Premier League", dbTeams: lt, dbPlayers: pl } } }));
  forcedName = null;
  ok(ct2.includes(lowRow.display_name || lowRow.team_name) && /lowest-rated/.test(ct2), `name step says which club is replaced (${lowRow.display_name || lowRow.team_name})`);

  console.log(fails ? `\n${fails} FAILED` : "\nall identity checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
