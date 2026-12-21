// Tactics round 6.
// 1. A tired striker showed "84↓1" on the bench but "85" once dragged to ST:
//    the bench chip used overallToday (fitness-adjusted) while the pitch
//    badge used the raw role rating (positionRating). Both now go through the
//    same curve (formations.js roleRatingToday), and so does the XI pill.
// 2. A fitness bar under every marker on the pitch.
// 3. A taller pitch where no two markers overlap (keeper vs back line, back
//    fives, five-man midfields) at phone and web widths.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

const F = h.req("src/utils/formations.js");
const EO = h.req("src/utils/effectiveOverall.js");
const FIT = h.req("src/utils/fitness.js");
const P = h.req("src/utils/pitchLayout.js");
const E = h.req("src/engine/liveMatchEngine.js");

// Fitness at which an `ovr` player drops exactly `drop` points today
const fitnessFor = (ovr, drop) => {
  for (let f = 100; f >= 15; f--) if (ovr - EO.effectiveOverall({ overall: ovr, fitness: f }) === drop) return f;
  return null;
};

// ── 1. One rating for a player in a slot ──
(() => {
  console.log("== bench vs pitch rating");
  const fit = fitnessFor(85, 1);
  ok(fit != null, `an 85 drops to 84 at ${fit}% fitness`);
  const st = { id: "st", name: "Tired Striker", position: "FWD", originalPositions: "ST", overall: 85, fitness: fit };
  const bench = EO.overallToday(st);
  const pitch = F.roleRatingToday(st, "ST");
  ok(bench.eff === 84 && bench.drop === 1, `bench chip: ${bench.eff}↓${bench.drop}`);
  ok(pitch.eff === bench.eff && pitch.drop === bench.drop, `pitch badge at ST: ${pitch.eff}↓${pitch.drop} (was ${F.positionRating(st, "ST")})`);
  ok(F.roleRatingToday({ ...st, fitness: 100 }, "ST").drop === 0, "fresh: no ↓");
  ok(JSON.stringify(F.roleRatingToday(st)) === JSON.stringify(bench), "no role → same as overallToday");
  // Out of position: the role rating, then the same fitness curve; never above the role rating
  const asCB = F.roleRatingToday(st, "CB");
  ok(asCB.base === F.positionRating(st, "CB") && asCB.eff <= asCB.base && asCB.eff === Math.min(asCB.base, Math.round(EO.effectiveRating(asCB.base, fit))), `out of position (CB): ${asCB.base} → ${asCB.eff}`);
  // Every fitness: a natural striker's ST badge == his squad chip
  let same = true;
  for (let f = 15; f <= 100; f++) {
    const p = { ...st, fitness: f };
    const a = EO.overallToday(p);
    const b = F.roleRatingToday(p, "ST");
    if (a.eff !== b.eff || a.drop !== b.drop) same = false;
  }
  ok(same, "natural ST: pitch badge equals bench chip at every fitness 15–100%");
  // The live engine plays the same number (role rating − fatiguePenalty)
  const slot = F.getFormationSlots("4-2-3-1").find((s) => s.role === "ST");
  const clone = E.assignSlot(st, slot);
  const engine = clone.overall - FIT.fatiguePenalty(fit, clone.overall);
  ok(Math.round(engine) === pitch.eff, `match engine plays him at ${engine.toFixed(2)} ≈ ${pitch.eff}`);
  // MatchDay's slot clones (p.overall = role rating) give the same via overallToday
  ok(EO.overallToday(clone).eff === pitch.eff, "overallToday on an assignSlot clone matches (MatchDay can reuse it)");
  // XI rating at today's condition
  const entries = [{ slot, player: st }];
  ok(F.lineupRating(entries, { condition: true }) === Math.round(EO.effectiveRating(85, fit) / 11), "lineupRating({ condition }) uses the same curve");
})();

// Real data: natural strikers with FIFA position ratings
(async () => {
  console.log("== real squad (position ratings)");
  const s = await h.career("Premier League", "Tottenham");
  const me = s.teams.find((t) => t.id === s.playerTeam);
  let checked = 0;
  let bad = 0;
  for (const p of me.players) {
    for (const f of [100, 88, 80, 70, 60, 45]) {
      const q = { ...p, fitness: f };
      const natural = F.naturalRating(q) === F.positionRating(q, "ST") || F.positionRating(q, "ST") === q.overall;
      if (!natural || p.position !== "FWD") continue;
      checked++;
      const a = EO.overallToday(q);
      const b = F.roleRatingToday(q, "ST");
      if (a.eff !== b.eff || a.drop !== b.drop) bad++;
    }
  }
  ok(checked > 0 && bad === 0, `natural strikers: chip == ST badge (${checked} checks, ${bad} mismatches)`);

  // ── Rendered screen (stubbed react-native) ──
  console.log("== Tactics screen render");
  renderChecks();

  // ── 3. Pitch layout ──
  console.log("== pitch layout: no overlapping markers");
  const widths = { "320 phone": 292, "360 phone": 332, "390 phone": 362, "428 phone": 400, "web / tablet": 740 };
  let worst = Infinity;
  let worstAt = "";
  let overlaps = 0;
  let outside = 0;
  let gkClear = true;
  for (const [label, W] of Object.entries(widths)) {
    let wMin = Infinity;
    for (const f of F.FORMATION_LIST) {
      const slots = F.getFormationSlots(f);
      const L = P.pitchSlotLayout(W, slots);
      const R = L.rects;
      if (R.length !== 11) overlaps++;
      for (let i = 0; i < R.length; i++) {
        const a = R[i];
        if (a.x < 0 || a.y < 0 || a.x + a.w > W + 0.5 || a.y + a.h > L.pitchH + 0.5) outside++;
        for (let j = i + 1; j < R.length; j++) {
          const b = R[j];
          // Gap between the two marker boxes (negative = overlap)
          const gx = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
          const gy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
          const gap = Math.max(gx, gy);
          if (gap < 0) overlaps++;
          if (gap < wMin) wMin = gap;
          if (gap < worst) {
            worst = gap;
            worstAt = `${label} ${f} ${slots[i].id}/${slots[j].id}`;
          }
        }
      }
      // Keeper vs the back line: a full marker height apart
      const gk = R[slots.findIndex((s) => s.group === "GK")];
      const defs = slots.map((s, i) => (s.group === "DEF" ? R[i] : null)).filter(Boolean);
      if (!defs.every((d) => gk.y - (d.y + d.h) >= 0)) gkClear = false;
    }
    console.log(`  ${label} (board ${W}px): pitch ${P.pitchHeight(W)}px, marker ${P.pitchTokenSize(W).tokenW}×${P.pitchTokenSize(W).tokenH}px, min gap ${wMin.toFixed(1)}px`);
  }
  ok(overlaps === 0, `no two markers overlap in any formation at any width (min gap ${worst.toFixed(1)}px at ${worstAt})`);
  ok(worst >= 2, "at least 2px between any two markers");
  ok(outside === 0, "every marker stays on the pitch");
  ok(gkClear, "the keeper sits clear below every defender");
  // Taller than before (W × 1.08) on phones, same height for every shape
  ok(P.pitchHeight(332) > Math.round(332 * 1.08) * 1.25, `pitch stretched: ${P.pitchHeight(332)}px vs ${Math.round(332 * 1.08)}px before`);
  ok(P.pitchHeight(292) <= 460, "small phone pitch stays reasonable (the screen scrolls)");
  // Markers must contain their text stack: circle + name + role + fitness bar
  const src = fs.readFileSync(path.join(h.root, "src/screens/TacticsBoardScreen.js"), "utf8");
  ok(/pitchSlotLayout\((W|pitchW), slots\)/.test(src), "screen renders and hit-tests with pitchSlotLayout (pitchW: narrower beside the subs when split)");
  ok(P.TOKEN_TEXT_H === 3 + 12 + 10 + 2 + 3 && /tokenName: \{ marginTop: 3, height: 12/.test(src) && /tokenRole: \{ height: 10/.test(src) && /tokenFitTrack: \{ marginTop: 2, [^}]*height: 3/.test(src), "marker text stack matches TOKEN_TEXT_H");
  ok(!/positionRating\(/.test(src), "screen shows no raw (unadjusted) role rating any more");

  console.log(fails ? `tactics_round6: ${fails} failure(s)` : "tactics_round6: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

function renderChecks() {
  const stubDir = path.join(__dirname, "_stubs");
  const React = require("react");
  const RN = require(path.join(stubDir, "react-native.js"));
  // Host View/Text with flattened styles, so the markup carries "width:85%" etc.
  const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.flat(Infinity).filter((x) => x && typeof x === "object").map((x) => flat(x))) : st && typeof st === "object" ? st : undefined);
  const host = (name) => (props) => React.createElement(name, { ...props, style: flat(props.style) });
  const rn = { ...RN, View: host("View"), Text: host("Text"), PanResponder: { create: () => ({ panHandlers: {} }) } };
  let state = null;
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    if (req === "react-native") return path.join(stubDir, "react-native.js");
    if (req === "react-native-svg") return path.join(stubDir, "svg.js");
    if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
    if (/components[\\/]UI$/.test(req)) return path.join(stubDir, "ui.js");
    if (req === "react-native-safe-area-context" || req === "expo-linear-gradient" || /context[\\/]GameContext$/.test(req)) return req;
    return origResolve.call(this, req, parent, ...rest);
  };
  const origLoad = Module._load;
  Module._load = function (req, parent, ...rest) {
    if (req === "react-native") return rn;
    if (req === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }) };
    if (req === "expo-linear-gradient") return { LinearGradient: "LinearGradient" };
    if (/context[\\/]GameContext$/.test(req)) return { useGame: () => ({ state, dispatch: () => {} }) };
    return origLoad.call(this, req, parent, ...rest);
  };
  const { renderToStaticMarkup } = require("react-dom/server");

  const fit = fitnessFor(85, 1);
  const mk = (id, position, overall, fitness = 100, extra = {}) => ({ id, name: `P ${id}`, position, overall, fitness, ...extra });
  const players = [
    mk("gk", "GK", 80), mk("d1", "DEF", 80), mk("d2", "DEF", 80), mk("d3", "DEF", 80), mk("d4", "DEF", 80),
    mk("m1", "MID", 80), mk("m2", "MID", 80), mk("m3", "MID", 80), mk("m4", "MID", 80), mk("m5", "MID", 80),
    mk("st2", "FWD", 78), mk("st", "FWD", 85, fit, { name: "Tired Striker", originalPositions: "ST" }), mk("gk2", "GK", 70, 55),
  ];
  const slots = F.getFormationSlots("4-2-3-1");
  const stIdx = slots.findIndex((s) => s.role === "ST");
  const render = (starId) => {
    const order = ["gk", "d1", "d2", "d3", "d4", "m1", "m2", "m3", "m4", "m5"];
    const xi = slots.map((s, i) => (i === stIdx ? starId : order.shift()));
    const subs = players.map((p) => p.id).filter((id) => !xi.includes(id));
    const team = {
      id: 1, name: "Test FC", players, formation: "4-2-3-1", tacticFamiliarity: {},
      savedLineup: { formation: "4-2-3-1", slots: slots.map((s, i) => ({ slotId: s.id, role: s.role, playerId: xi[i] })), substitutes: subs },
    };
    state = { teams: [team], playerTeam: 1, matches: [], currentSeason: 1, currentWeek: 1 };
    const S = h.req("src/screens/TacticsBoardScreen.js").default;
    const origErr = console.error;
    console.error = () => {};
    try {
      return renderToStaticMarkup(React.createElement(S, { navigation: { goBack: () => {}, navigate: () => {} } }));
    } finally {
      console.error = origErr;
    }
  };
  const text = (html) => html.replace(/<[^>]+>/g, "");
  // The element with testID `id`, up to the next marker's testID
  const block = (html, id, next) => {
    let a = html.indexOf(`"${id}"`);
    if (a < 0) return "";
    a = html.indexOf(">", a) + 1;
    const b = next ? html.indexOf(next, a + id.length + 2) : -1;
    return html.slice(a, b > a ? b : a + 1500);
  };
  let onBench;
  let onPitch;
  try {
    onBench = render("st2");
    onPitch = render("st");
  } catch (e) {
    ok(false, `Tactics screen renders (${e.message})`);
    return;
  } finally {
    Module._resolveFilename = origResolve;
    Module._load = origLoad;
  }
  const chipAt = onBench.indexOf("Tired");
  const chipFrom = onBench.lastIndexOf("bench-chip-", chipAt);
  const chip = text(onBench.slice(onBench.indexOf(">", chipFrom) + 1, chipAt));
  ok(/84↓1/.test(chip), `bench chip shows 84↓1 (got "${chip.replace(/<.*$/s, "").trim()}")`);
  const badgeHtml = block(onPitch, `xi-rating-${stIdx}`, "xi-fitness-");
  const badge = text(badgeHtml.slice(0, badgeHtml.indexOf("</View>")));
  ok(/^84↓1$/.test(badge.trim()), `pitch badge at ST shows 84↓1 (got "${badge.trim().slice(0, 12)}")`);
  ok(!/>85</.test(block(onPitch, `xi-slot-${stIdx}`, `xi-slot-${stIdx + 1}`)), "no 85 on his marker");
  // Fitness bars: one per filled marker, width = fitness, coloured like the rest of the app
  const bars = (onPitch.match(/xi-fitness-\d+/g) || []).length;
  ok(bars === 11, `a fitness bar under each of the 11 markers (${bars})`);
  const stBar = block(onPitch, `xi-fitness-${stIdx}`, "xi-slot-");
  ok(stBar.includes(`width:${fit}%`) && stBar.toLowerCase().includes(FIT.fitnessColor(fit).toLowerCase()), `ST bar: ${fit}% in ${FIT.fitnessColor(fit)}`);
  const gkAt = onPitch.indexOf("P gk2");
  const gkFrom = onPitch.lastIndexOf("bench-chip-", gkAt);
  const gkChip = text(onPitch.slice(onPitch.indexOf(">", gkFrom) + 1, gkAt));
  const gkToday = EO.overallToday(players.find((p) => p.id === "gk2"));
  ok(gkChip.includes(`${gkToday.eff}↓${gkToday.drop}`), `tired bench keeper chip: ${gkChip.replace(/<.*$/s, "").trim()}`);
  ok(FIT.fitnessColor(90) === "#22C55E" && FIT.fitnessColor(65) === "#F5B942" && FIT.fitnessColor(40) === "#F0526B", "green / amber / red like the squad & match-day bars");
  // XI pill = average of today's role ratings
  const pill = text(onPitch.slice(onPitch.indexOf("Tactics"), onPitch.indexOf("tactics-tab-")));
  const xiToday = F.lineupRating(slots.map((s, i) => ({ slot: s, player: players.find((p) => p.id === (i === stIdx ? "st" : ["gk", "d1", "d2", "d3", "d4", "m1", "m2", "m3", "m4", "m5"][i > stIdx ? i - 1 : i])) })), { condition: true });
  ok(pill.includes(String(xiToday)), `XI pill shows today's XI rating ${xiToday}`);
}
