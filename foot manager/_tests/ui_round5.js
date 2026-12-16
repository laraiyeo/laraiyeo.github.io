// UI round 5: badge next-level selection, the Usual Week bars when costs
// outrun income, the Head to Head stat columns, back buttons in headers,
// the Club Look keeper kit size and the market card's SIGN button.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

// ── Badges: objectives are for the level above the one held ──
(() => {
  const B = h.req("src/utils/badgeSystem.js");
  ok(B.normalizeBadgeLevel("silver") === "silver" && B.normalizeBadgeLevel("Silver") === "silver" && B.normalizeBadgeLevel(" GOLD ") === "gold", "levels normalise from any case");
  ok(B.normalizeBadgeLevel(2) === "silver" && B.normalizeBadgeLevel("4") === "diamond" && B.normalizeBadgeLevel({ level: "bronze" }) === "bronze", "tier numbers and { level } normalise");
  ok(B.normalizeBadgeLevel(null) === null && B.normalizeBadgeLevel("") === null && B.normalizeBadgeLevel(9) === null && B.normalizeBadgeLevel("platinum") === null, "junk is no level");

  // A created player: silver held, no career stats behind it
  const created = { id: "c1", name: "Made Up", position: "ST", badges: { POWER: "silver" }, statistics: {} };
  const prog = B.calculateBadgeProgress(created, "POWER");
  ok(!prog.bronze.completed && !prog.silver.completed, "created player's stats meet no tier (the bug's trigger)");
  ok(B.nextBadgeTier(created.badges.POWER, prog) === "gold", "created silver badge → objectives for GOLD (was bronze)");
  ok(B.nextBadgeTier("Silver", prog) === "gold" && B.nextBadgeTier(2, prog) === "gold", "same whatever the stored spelling");
  ok(prog.gold.requirements.shotsOnTarget === 75 && prog.gold.detailedProgress.shotsOnTarget.current === 0, "gold progress counts from the player's real career totals");
  ok(B.nextBadgeTier("bronze", prog) === "silver", "bronze held → silver next");
  ok(B.nextBadgeTier(null, prog) === "bronze", "nothing held → bronze next");
  ok(B.nextBadgeTier("diamond", prog) === null, "diamond held → max level (nothing next)");
  ok(B.nextBadgeTier("gold", prog) === "diamond", "gold held → diamond next");
  // Tiers above the held one already met (awarded at the next matchday) are skipped
  const fake = { bronze: { completed: true }, silver: { completed: true }, gold: { completed: true }, diamond: { completed: false } };
  ok(B.nextBadgeTier("silver", fake) === "diamond", "silver held, gold already met → diamond next");
  ok(B.nextBadgeTier("bronze", { ...fake, diamond: { completed: true } }) === null, "every tier above met → max level");
  ok(B.nextBadgeTier(undefined, null) === "bronze", "no progress report → bronze");

  // Power/boosts read every spelling the same
  ok(B.getBadgePower({ badges: { POWER: "Silver", PACE: 3 } }) === 5, "badge power counts 'Silver' and 3 (gold)");
  ok(B.getStatBoosts({ badges: { POWER: "Gold" } }).shooting === 3, "stat boosts read 'Gold'");
  const p = { badges: { POWER: "Silver" } };
  ok(B.awardBadge(p, "POWER", "bronze") === false && p.badges.POWER === "Silver", "a lower award never replaces a held 'Silver'");
  ok(B.awardBadge(p, "POWER", "gold") === true && p.badges.POWER === "gold", "a higher award does");

  const ps = src("src/screens/PlayerScreen.js");
  ok(/const nextTier = getNextLevel\(level, progress\);/.test(ps) && !/getNextLevel\(progress\)/.test(ps), "PlayerScreen: tile and detail both pick the tier from the held level");
  ok(/normalizeBadgeLevel\(badges\[id\]\)/.test(ps), "PlayerScreen: the held level is normalised");
  ok(/Max level/.test(ps) && /if \(!nextTier\) \{/.test(ps), "PlayerScreen: diamond shows Max level (and never falls through with no tier)");
})();

// ── Usual Week bars: In always full; Out full + shortfall when it outruns In ──
(() => {
  const FB = h.req("src/utils/flowBar.js");
  const a = FB.flowScales(1_000_000, 2_200_000);
  ok(a.inFrac === 1 && a.outFrac === 1 && a.short === 1_200_000 && a.leftFrac === 0, "in < out: both bars full width, $1.2M short");
  const b = FB.flowScales(2_000_000, 500_000);
  ok(b.inFrac === 1 && b.outFrac === 0.25 && b.leftFrac === 0.75 && b.short === 0, "in > out: Out a quarter of the width, the rest left over");
  const inSegs = FB.layoutSegments([{ amount: 600_000 }, { amount: 400_000 }], { scale: a.inScale, barWidth: 320, variants: () => [] });
  ok(Math.abs(inSegs.reduce((t, x) => t + x.px, 0) - 320) < 1e-6, "in < out: the In segments still fill the whole bar");
  const fin = src("src/screens/FinancesScreen.js");
  ok(/fill=\{1\}/.test(fin) && !/flow\.outTotal > flow\.in && <View/.test(fin), "Finances: the In bar has no empty spacer after it");
  ok(/• short/.test(fin) && /testID="finances-usual-left"/.test(fin), "Finances: the shortfall is written above the Out bar like 'left over'");
})();

// ── Head to Head: header and rows share the stat column box ──
(() => {
  const C = h.req("src/utils/h2hColumns.js");
  ok(C.H2H_COLUMNS.map((c) => c.label).join(",") === "P,W,D,L,GD", "columns P, W, D, L, GD");
  ok(C.h2hStatsWidth() === 5 * C.H2H_COL_W + 4 * C.H2H_COL_GAP, "stat block width = 5 columns + 4 gaps");
  ok(C.h2hCell({ gf: 7, ga: 3 }, "gd") === "+4" && C.h2hCell({ gf: 1, ga: 4 }, "gd") === "-3" && C.h2hCell({ gf: 2, ga: 2 }, "gd") === "0", "GD formatting");
  ok(C.h2hCell({ p: 12 }, "p") === "12" && C.h2hCell({}, "w") === "0", "plain counts");
  const hh = src("src/screens/HeadToHeadScreen.js");
  const statColsUses = (hh.match(/<View style=\{styles\.statCols\}>/g) || []).length;
  ok(statColsUses === 2, `header and rows both use styles.statCols (${statColsUses})`);
  ok((hh.match(/styles\.statCell/g) || []).length >= 2 && /statCell: \{ width: H2H_COL_W, textAlign: "center", fontVariant: \["tabular-nums"\] \}/.test(hh), "one cell style: fixed width, centred, tabular figures");
  ok(/tableHead: \{[^}]*gap: 8[^}]*paddingHorizontal: 10[^}]*borderWidth: StyleSheet\.hairlineWidth/.test(hh) && /oppRow: \{[^}]*gap: 8[^}]*paddingHorizontal: 10[^}]*borderWidth: StyleSheet\.hairlineWidth/.test(hh), "header row matches the opponent row's gap, padding and border");
  ok(!/\["P", "W", "D", "L", "GD"\]/.test(hh), "no separate hard-coded header labels");
})();

// ── Back buttons live in the header, not over it ──
(() => {
  const app = src("App.js");
  ok(!/withBackButton\(/.test(app), "App: no floating back overlay on Player / Settings");
  const ps = src("src/screens/PlayerScreen.js");
  ok(/<HeaderBackButton navigation=\{navigation\} testID="player-back" \/>/.test(ps) && /testID="player-sticky-back"/.test(ps), "Player: back in the header and the sticky mini header");
  ok(/styles\.header, \{ paddingTop: insets\.top \+ 8 \}/.test(ps) && !/paddingTop: 50,/.test(ps), "Player: header padded by the safe-area inset");
  const st = src("src/screens/SettingsScreen.js");
  ok(/<HeaderBackButton navigation=\{navigation\} testID="settings-back" \/>/.test(st) && /paddingTop: insets\.top \+ 12/.test(st), "Settings: back in the header row, safe-area inset");
  const sd = src("src/screens/StandingsScreen.js");
  const back = (sd.match(/ {2}backBtn: \{[^}]*\}/) || [""])[0];
  ok(back && !/absolute/.test(back) && /headerTitleRow/.test(sd), "Standings: back button in the title row, not absolute");
  const bb = src("src/components/BackButton.js");
  const inline = (bb.match(/ {2}inline: \{[^}]*\}/) || [""])[0];
  ok(inline && !/absolute/.test(inline), "HeaderBackButton is a plain flex child");
})();

// ── Club Look: keeper kit the same size as home / away ──
(() => {
  const cl = src("src/screens/ClubLookScreen.js");
  ok(/<KitView kit=\{kits\[slot\]\} size=\{76\}/.test(cl) && !/"keeper" \? 58/.test(cl), "keeper kit drawn at 76 like the others");
})();

// ── Market card: SIGN stays inside the card ──
(() => {
  const tr = src("src/screens/TransferScreen.js");
  ok(/expandedFooterInfo: \{ flex: 1, minWidth: 0,/.test(tr) && /<View style=\{styles\.expandedFooterInfo\}>/.test(tr), "facts beside SIGN take the leftover width");
  ok(/signButton: \{\s*marginLeft: "auto",\s*flexShrink: 0,/.test(tr), "SIGN never shrinks");
  ok(/numberOfLines=\{1\}>\s*\{priceLabel\(player\)\}/.test(tr), "the price + wage line truncates instead of overflowing");
  ok(/playerInfo: \{ flex: 1, minWidth: 0 \}/.test(tr), "name / meta column can shrink (OVR badge stays on the card)");
})();

// ── Settings renders with its back button (stubbed react-native) ──
(() => {
  const stubDir = path.join(__dirname, "_stubs");
  const React = require("react");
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
    if (req === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }) };
    if (/utils[\\/]worldFlow$/.test(req)) return { startNextSeason: () => null };
    if (/context[\\/]GameContext$/.test(req)) return { useGame: () => ({ state: { teams: [], matches: [], playerTeam: null, currentSeason: 1, currentWeek: 1, mailSettings: {} }, dispatch: () => {} }) };
    return origLoad.call(this, req, parent, ...rest);
  };
  const { renderToStaticMarkup } = require("react-dom/server");
  const origErr = console.error;
  console.error = () => {};
  let html = "";
  let err = null;
  try {
    const S = h.req("src/screens/SettingsScreen.js").default;
    html = renderToStaticMarkup(React.createElement(S, { navigation: { canGoBack: () => true, goBack: () => {}, navigate: () => {}, reset: () => {} } }));
  } catch (e) {
    err = e;
  }
  console.error = origErr;
  ok(!err && html.includes("settings-back") && html.indexOf("settings-back") < html.indexOf("Manage your game"), `Settings renders its back button in the header${err ? ` (${err.message})` : ""}`);
})();

console.log(fails ? `ui_round5: ${fails} failure(s)` : "ui_round5: all passed");
process.exitCode = fails ? 1 : 0;
