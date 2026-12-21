// Stands camera (watch the match from a seat): seats only where the ground is
// built, a sane panoramic projection, the camera easing after the ball, the
// backdrop built from the ground's own layout, and the press-box crest drawn
// on both sides of the press box (builder scene, match view and stands view).
const h = require("./h.js");
const path = require("path");
const Module = require("module");
const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  return origResolve.call(this, req, parent, ...rest);
};
const SVG = require(path.join(stubDir, "svg.js"));
Object.assign(SVG, { Polygon: "Polygon", Polyline: "Polyline", Ellipse: "Ellipse", RadialGradient: "RadialGradient" });

const SC = h.req("src/components/stands/standsCamera.js");
const SM = h.req("src/components/match/stadiumModel.js");
const S = h.req("src/components/ground/scene.js");
const GB = h.req("src/utils/groundBuilder.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } else if (process.env.V) console.log("  ok", m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const plain = (over = {}) => GB.normalizeStand({ type: "seats", tiers: 1, rows: [18], roof: "full", roofStyle: "cantilever", wall: "steel", seatColor: "#C8102E", seatColor2: "#FFFFFF", pattern: "solid", extras: {}, ...over });
const userModel = (stands, corners = {}) => SM.userGroundModel({ floodlights: 4 }, { name: "Home Park", corners: { nw: false, ne: false, se: false, sw: false, ...corners }, stands }, { fill: 0.8 });
const ids = (seats) => seats.map((s) => s.id).join(",");

(async () => {
  // ── Seats: only where something is built ──
  {
    const m = userModel({ north: plain(), south: plain(), east: plain({ type: "terrace" }), west: null });
    const seats = SC.availableSeats(m);
    ok(ids(seats) === "south,east,north", `three stands, no corners → three seats (${ids(seats)})`);
    ok(seats.find((s) => s.id === "east").kind === "end" && seats.find((s) => s.id === "north").kind === "side", "ends are behind the goal, north/south are sides");
    const withCorners = userModel({ north: plain(), south: plain(), east: plain(), west: null }, { ne: true, sw: true });
    const cs = SC.availableSeats(withCorners);
    ok(cs.some((s) => s.id === "ne" && s.kind === "corner"), "a built corner (both neighbours standing) is a seat");
    ok(!cs.some((s) => s.id === "sw"), "a corner whose neighbour stand isn't there is not offered");
    ok(ids(SC.availableSeats(m, { north: "Acme Stand" }).filter((s) => s.id === "north").map((s) => ({ id: s.label }))) === "Acme Stand", "seat label uses the stand's (sponsored) name");
    ok(ids(SC.availableSeats({ stands: {}, corners: {} })) === "pitchside", "nothing built → you watch from the touchline");
    ok(SC.cycleSeat(seats, "north", 1) === "south" && SC.cycleSeat(seats, "south", -1) === "north" && SC.cycleSeat(seats, "south", 1) === "east", "arrows cycle round the seats and wrap");
    const big = SM.generatedGroundModel({ id: 9, name: "Big FC", reputation: 92, teamColor: "#C8102E", teamAwayColor: "#FFFFFF" }, { capacity: 70000 });
    const bigSeats = SC.availableSeats(big);
    const builtCorners = ["nw", "ne", "se", "sw"].filter((ck) => big.corners[ck]);
    ok(bigSeats.length === 4 + builtCorners.length, `generated ground: four sides + its ${builtCorners.length} corners`);
    const small = SM.generatedGroundModel({ id: 3, name: "Village", reputation: 30, teamColor: "#225522" }, { capacity: 2500 });
    ok(SC.availableSeats(small).every((s) => s.kind !== "corner"), "small generated ground has no corner seats");
    // deterministic per club
    ok(JSON.stringify(SC.availableSeats(SM.generatedGroundModel({ id: 9, name: "Big FC", reputation: 92, teamColor: "#C8102E", teamAwayColor: "#FFFFFF" }, { capacity: 70000 }))) === JSON.stringify(bigSeats), "same club → same seats");
  }

  // ── Projection ──
  const m = userModel({
    north: plain({ tiers: 2, rows: [18, 10], pattern: "crest", extras: { pressBox: true, execBoxes: true } }),
    south: plain({ roof: "partial", roofStyle: "columns", seatColor: "#1F4E8C" }),
    east: plain({ type: "terrace", rows: [20], roofStyle: "barrel", roofColor: "#B23A3A" }),
    west: null,
  });
  const W = 390, H = 240;
  {
    const cam = SC.buildSeatCamera(m, "south", W, H);
    const P = cam.P;
    ok(cam.eye[1] > 68 && cam.eye[2] > 2, "south seat sits behind the south touchline, above the pitch");
    const nearP = P(52.5, 60, 0), farP = P(52.5, 8, 0);
    ok(nearP && farP && nearP.s > farP.s * 2, `nearer things are bigger (${nearP.s.toFixed(1)} vs ${farP.s.toFixed(1)} px/m)`);
    ok(nearP.y > farP.y, "the near touchline is lower on screen than the far one");
    ok(P(10, 34, 0).x < P(95, 34, 0).x, "from the south, the west goal is on the left (not mirrored)");
    const camN = SC.buildSeatCamera(m, "north", W, H);
    ok(camN.P(10, 34, 0).x > camN.P(95, 34, 0).x, "from the north it's the other way round");
    ok(P(52.5, 200, 0) === null, "points behind the seat are not projected");
    const c = P(52.5, 34, 0);
    ok(near(c.x, cam.cw / 2, cam.cw * 0.1), "the centre spot is near the middle of the panorama");
    ok(cam.cw >= W && cam.ch >= H, "canvas always covers the viewport");
    const corners = [[0, 0], [105, 0], [105, 68], [0, 68]].map(([x, y]) => P(x, y, 0));
    ok(corners.every((q) => q && q.x >= 0 && q.x <= cam.cw && q.y >= 0 && q.y <= cam.ch), "the whole pitch fits the canvas");
    const tall = P(52.5, 8, 1.8);
    ok(near(farP.y - tall.y, 1.8 * farP.s, 0.01), "a 1.8 m player is 1.8 × (px per metre) tall");
    ["east", "north"].forEach((seat) => {
      const k = SC.buildSeatCamera(m, seat, W, H);
      const pts = [[0, 0], [105, 68], [52.5, 34]].map(([x, y]) => k.P(x, y, 0));
      ok(pts.every((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y)), `${seat}: pitch projects cleanly`);
    });
    const eE = SC.seatEye(m, "east").eye;
    ok(eE[0] > 105 && near(eE[1], 34), "east seat is behind the east goal");
  }

  // ── Follow: eases after the ball, ends with it centred, never shows past the canvas ──
  {
    const cam = SC.buildSeatCamera(m, "south", W, H);
    const st = { init: false };
    SC.stepFollow(st, SC.followTarget(cam, { x: 52.5, y: 34 }), 0);
    const ball = { x: 40, y: 30, z: 0 };
    const tgt = SC.followTarget(cam, ball);
    const before = { ...st };
    SC.stepFollow(st, tgt, 0.04);
    const moved = Math.hypot(st.x - before.x, st.y - before.y);
    const full = Math.hypot(tgt.x - before.x, tgt.y - before.y);
    ok(moved > 0 && moved < full * 0.25, `one frame moves only part way (no jump): ${moved.toFixed(1)} of ${full.toFixed(1)} px`);
    let last = full;
    let mono = true;
    for (let i = 0; i < 150; i++) {
      SC.stepFollow(st, tgt, 0.04);
      const d = Math.hypot(tgt.x - st.x, tgt.y - st.y);
      if (d > last + 1e-9) mono = false;
      last = d;
    }
    ok(mono, "easing converges without overshoot (no jitter)");
    const tf = SC.followTransform(cam, st, W, H);
    const scr = SC.toScreen(cam, tf, cam.P(ball.x, ball.y, 0));
    ok(near(scr.x, W / 2, 1.5) && near(scr.y, H * SC.AIM_Y, 1.5), `ball centred after follow (${scr.x.toFixed(1)}, ${scr.y.toFixed(1)})`);
    // Corner flag: clamped so the canvas still covers the viewport
    const st2 = { init: false };
    SC.stepFollow(st2, SC.followTarget(cam, { x: 0, y: 68 }), 0);
    const tf2 = SC.followTransform(cam, st2, W, H);
    const tl = SC.toScreen(cam, tf2, { x: 0, y: 0 });
    const br = SC.toScreen(cam, tf2, { x: cam.cw, y: cam.ch });
    ok(tl.x <= 1e-6 && tl.y <= 1e-6 && br.x >= W - 1e-6 && br.y >= H - 1e-6, "pan is clamped to the canvas (no empty edges)");
    const zNear = SC.followTarget(cam, { x: 52.5, y: 64 }).zoom;
    const zFar = SC.followTarget(cam, { x: 52.5, y: 3 }).zoom;
    ok(zFar > zNear && zNear >= 1, `zooms in on play at the far side (${zNear.toFixed(2)} → ${zFar.toFixed(2)})`);
    const fr = SC.projectFrame(cam, [{ id: 1, x: 52.5, y: 5 }, { id: 2, x: 52.5, y: 60 }], { x: 30, y: 30, z: 2 });
    ok(fr.figures[0].id === 1 && fr.figures[0].s < fr.figures[1].s, "players are painted far to near, scaled by depth");
    ok(fr.ball && fr.ball.y < fr.ball.gy, "a ball in the air is drawn above its shadow");
  }

  // ── Backdrop: built from the ground's own layout ──
  {
    const cam = SC.buildSeatCamera(m, "south", W, H);
    const bd = SC.buildBackdrop(m, cam, { homeColor: "#C8102E", awayColor: "#1F4E8C" });
    const all = [...bd.back, ...bd.fg];
    ok(all.length > 100 && all.every((o) => !/NaN|Infinity|undefined/.test(JSON.stringify(o))), `backdrop builds cleanly (${all.length} ops)`);
    const of = (stand, part) => bd.back.filter((o) => o.tag?.stand === stand && (!part || o.tag.part === part));
    ok(!of("west").length && !bd.stands.includes("west"), "no west stand built → none drawn (open end)");
    ok(!of("south").length && bd.fg.some((o) => o.tag?.stand === "south" && o.tag.part === "ownRows"), "your own stand is the rows in front of you, not the backdrop");
    ok(of("north", "deck").filter((o) => o.tag.tier === 0).every((o) => o.fill === m.stands.north.seatColor), "north deck in the stand's seat colour");
    ok(of("north", "deck").some((o) => o.tag.tier === 1), "both of the north stand's tiers are drawn");
    ok(of("east", "deck").every((o) => o.fill === "#6E737C"), "east terrace drawn as terracing");
    ok(of("east", "roof").length === 1 && of("east", "roofEdge").some((o) => o.stroke === "#B23A3A"), "east roof in its own colour");
    ok(of("north", "press").length === 1, "press box drawn on the north stand");
    const repainted = userModel({ ...{ north: plain({ seatColor: "#2E6B45" }), south: plain(), east: plain(), west: null } });
    const bd2 = SC.buildBackdrop(repainted, SC.buildSeatCamera(repainted, "south", W, H), {});
    ok(bd2.back.filter((o) => o.tag?.stand === "north" && o.tag.part === "deck").every((o) => o.fill === "#2E6B45"), "repainting the stand repaints the view");
    const roofless = userModel({ north: plain({ roof: "none" }), south: plain(), east: plain(), west: null });
    ok(!SC.buildBackdrop(roofless, SC.buildSeatCamera(roofless, "south", W, H), {}).back.some((o) => o.tag?.stand === "north" && o.tag.part === "roof"), "an open stand has no roof");
    const cm = userModel({ north: plain(), south: plain(), east: plain(), west: plain() }, { ne: true });
    const cbd = SC.buildBackdrop(cm, SC.buildSeatCamera(cm, "west", W, H), {});
    ok(cbd.stands.includes("ne") && !cbd.stands.includes("nw"), "corners drawn only where built");
    const fromCorner = SC.buildBackdrop(cm, SC.buildSeatCamera(cm, "ne", W, H), {});
    ok(!fromCorner.stands.includes("ne") && fromCorner.fg.length > 0, "sitting in a corner: that corner is in front of you, not the backdrop");
  }

  // ── Press box: the crest on both sides of it ──
  {
    // builder scene layout
    const prof = [{ d0: 0, d1: 2.7, z0: 0.25, z1: 1.95, rows: 20, t: 0 }];
    const L = 17.2;
    const hit = (a, b) => a.tier === b.tier && a.a0 < b.a1 - 1e-9 && b.a0 < a.a1 - 1e-9 && a.t0 < b.t1 - 1e-9 && b.t0 < a.t1 - 1e-9;
    const lay = S.standLayout(plain({ pattern: "crest", extras: { pressBox: true } }), prof, L, 8, "Hotspur United");
    ok(lay.crests.length === 2, "press box → two crests");
    const pc = (lay.press.a0 + lay.press.a1) / 2;
    const [cl, cr] = lay.crests;
    ok(near(pc - (cl.a0 + cl.a1) / 2, (cr.a0 + cr.a1) / 2 - pc, 1e-6), "the two crests are mirrored about the press box");
    ok(cl.a1 <= lay.press.a0 && cr.a0 >= lay.press.a1 && near(cl.t0, cr.t0) && near(cl.t1, cr.t1), "one either side, at the same height, clear of the box");
    ok(lay.crest === cl, "lay.crest (old field) still names the first");
    const solo = S.standLayout(plain({ pattern: "crest" }), prof, L, 8, "X");
    ok(solo.crests.length === 1 && near((solo.crest.a0 + solo.crest.a1) / 2, L / 2), "no press box → one crest, centred");
    const named = S.standLayout(plain({ pattern: "crest", extras: { pressBox: true, nameSign: true } }), prof, L, 8, "Hotspur United");
    const rs = [named.press, ...named.crests, named.name];
    ok(named.crests.length === 2 && rs.every((a, i) => rs.every((b, j) => i === j || !hit(a, b))), "with the name as well: crests either side, nothing overlaps");
    // the builder scene paints both as decals
    const stadium = { corners: { nw: false, ne: false, se: false, sw: false }, stands: { north: plain({ pattern: "crest", extras: { pressBox: true } }), south: plain(), east: plain(), west: plain() } };
    const sc = S.buildScene({ stadium, ground: null, onlyStadium: true, teamColor: "#C8102E", teamColors: ["#C8102E", "#FFFFFF"], lux: 800, clubName: "Hotspur United" });
    const dec = sc.polys.filter((p) => p.tag?.id === "north" && p.part === "crestDecal");
    ok(dec.length === 2, `builder scene: two crest decals beside the press box (${dec.length})`);
    const pb = sc.polys.filter((p) => p.tag?.id === "north" && p.part === "pressBox").flatMap((p) => p.pts.map((q) => q[0]));
    const pbx = (Math.min(...pb) + Math.max(...pb)) / 2;
    const dx = dec.map((p) => p.pts.reduce((s, q) => s + q[0], 0) / p.pts.length - pbx).sort((a, b) => a - b);
    ok(dx[0] < 0 && dx[1] > 0 && near(-dx[0], dx[1], 0.05), `builder scene: decals mirrored about the box (${dx.map((v) => v.toFixed(2)).join(", ")})`);
    // match view (stadiumModel)
    const cc = SM.crestCentres(true);
    ok(cc.length === 2 && near(cc[0] + cc[1], 1) && cc[0] + 0.06 < 0.44 && cc[1] - 0.06 > 0.56, "match view: shields either side of the press box (±0.06), mirrored");
    ok(SM.crestCentres(false).length === 1 && near(SM.crestCentres(false)[0], 0.5), "match view: no press box → one shield in the middle");
    const homeShields = (press) => {
      const mm = userModel({ north: plain({ pattern: "crest", extras: press ? { pressBox: true } : {} }), south: plain(), east: plain(), west: plain() });
      const Pm = (x, y, z = 0) => ({ x: 200 + x * 3, y: 100 + y * 2 - z * 3, s: 1 });
      Pm.ppm = 3;
      const ms = SM.buildStadiumScene(Pm, mm, { cw: 400, ch: 300, homeColor: "#ABCDEF" });
      return ms.back.filter((o) => o.t === "poly" && o.fill === "#ABCDEF").length;
    };
    ok(homeShields(true) === 2 && homeShields(false) === 1, "match view draws the crest twice with a press box, once without");
    // stands view
    const cam = SC.buildSeatCamera(m, "south", W, H);
    const us = SC.buildBackdrop(m, cam, {}).back.filter((o) => o.tag?.stand === "north" && o.tag.part === "crest").map((o) => o.tag.u).sort();
    ok(us.length === 2 && near(us[0] + us[1], 1), "stands view: crest on both sides of the press box, mirrored");
  }

  // ── Render smoke test (stubbed React Native) ──
  {
    const React = require("react");
    const hooks = { useState: React.useState, useMemo: React.useMemo, useCallback: React.useCallback, useRef: React.useRef };
    React.useState = (v) => [typeof v === "function" ? v() : v, () => {}];
    React.useMemo = (fn) => fn();
    React.useCallback = (fn) => fn;
    React.useRef = (v) => ({ current: v });
    const out = [];
    let bad = 0;
    const render = (el, depth = 0) => {
      if (depth > 200 || el == null || typeof el === "boolean") return;
      if (Array.isArray(el)) return el.forEach((x) => render(x, depth + 1));
      if (typeof el !== "object") return void out.push(String(el));
      const { type, props = {} } = el;
      if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, depth + 1);
      if (typeof type === "function") return render(type(props), depth + 1);
      if (props.testID) out.push(`#${props.testID}`);
      ["points", "x", "y", "cx", "cy", "r", "width", "height"].forEach((k) => { if (props[k] != null && /NaN|Infinity|undefined/.test(String(props[k]))) bad++; });
      if (props.style && /NaN|Infinity/.test(JSON.stringify(props.style))) bad++;
      render(props.children, depth + 1);
    };
    const SV = h.req("src/components/stands/StandsView.js");
    const sprites = [
      { p: { id: "a", position: "GK", name: "Al Keeper" }, side: "home", pos: { x: 3, y: 34 } },
      { p: { id: "b", position: "ST", name: "Bo Striker" }, side: "away", pos: { x: 60, y: 20 } },
      { p: { id: "c", position: "CM", name: "Cy Mid" }, side: "home", pos: { x: 50, y: 50, down: true } },
    ];
    const kits = { outfield: { primary: "#C8102E", secondary: "#FFFFFF", pattern: "stripes", shorts: { color: "#FFFFFF" }, socks: { color: "#C8102E" } }, keeper: { primary: "#FFD23F", shorts: { color: "#111" }, socks: { color: "#111" } } };
    SV.standsSession.seat = "east";
    render(React.createElement(SV.default, { width: 390, height: 240, look: { model: m, pitchQuality: 3 }, homeColor: "#C8102E", awayColor: "#1F4E8C", homeKit: kits, awayKit: null, sprites, ball: { x: 60, y: 21, z: 0.4 }, refPos: { x: 45, y: 40 }, carrier: "b", standNames: { east: "Acme Stand" } }));
    const txt = out.join(" ");
    ok(!bad, `stands view renders without bad geometry (${bad})`);
    ok(txt.includes("#stands-view") && txt.includes("#stands-prev") && txt.includes("#stands-next") && txt.includes("#stands-ball"), "view, ball and both seat arrows render");
    ok(txt.includes("Acme Stand") && txt.includes("Behind the goal"), "remembered seat (east) shown with its name");
    ok(txt.includes("Striker"), "the player on the ball is named");
    out.length = 0;
    render(React.createElement(SV.PitchStandsToggle, { value: true, onChange: () => {} }));
    ok(out.join(" ").includes("#view-pitch") && out.join(" ").includes("#view-stands"), "Pitch / Stands toggle renders");
    // legacy look (no model) still gives a ground
    out.length = 0;
    SV.standsSession.seat = null;
    render(React.createElement(SV.default, { width: 320, height: 200, look: { seatColor: "#123456", tiers: 2, roof: true }, homeColor: "#C8102E", awayColor: "#1F4E8C", sprites: [], ball: { x: 52, y: 34, z: 0 } }));
    ok(!bad && out.join(" ").includes("#stands-view"), "old look objects (no model) still render a ground");
    Object.assign(React, hooks);
  }

  console.log("== players read at phone size; corners keep the shorter stand's height");
  {
    const tall = plain({ tiers: 2, rows: [20, 16] });
    const low = plain({ rows: [12] });
    const m = userModel({ north: tall, south: tall, east: low, west: low }, { nw: true, ne: true, se: true, sw: true });
    const W = 400, Hh = 240;
    ["south", "east"].forEach((seat) => {
      const cam = SC.buildSeatCamera(m, seat, W, Hh);
      const look = { init: false };
      SC.stepFollow(look, SC.followTarget(cam, { x: 52.5, y: 34 }), 0);
      const tf = SC.followTransform(cam, look, W, Hh);
      const c = cam.P(52.5, 34, 0);
      const px = SC.FIGURE_H * c.s * tf.scale;
      ok(px >= 20, `${seat} seat: a player on the centre spot is ${px.toFixed(1)}px tall (>= 20)`);
    });
    // Corner polygons never rise above the shorter neighbour's top (plus its roof)
    const cam = SC.buildSeatCamera(m, "south", W, Hh);
    const sc = SC.buildBackdrop(m, cam, {});
    const lowTop = SM.standProfile(m.stands.east, 1).zTop;
    const tallTop = SM.standProfile(m.stands.north, 1).zTop;
    ok(tallTop > lowTop + 1, `test ground has a taller side (${tallTop.toFixed(1)}) than end (${lowTop.toFixed(1)})`);
    ok(sc.stands.includes("nw") && sc.stands.includes("ne"), "far corners drawn");
    // Seen from the east end, the taller north stand shows its side wall above the lower NE corner
    const camE = SC.buildSeatCamera(m, "east", W, Hh);
    const scE = SC.buildBackdrop(m, camE, {});
    ok(scE.back.some((o) => o.tag?.stand === "north" && o.tag?.part === "end"), "taller stand's side wall shows above a lower corner");
    // ...but not where the corner is as tall as the stand
    const even = userModel({ north: low, south: low, east: low, west: low }, { nw: true, ne: true, se: true, sw: true });
    const scEven = SC.buildBackdrop(even, SC.buildSeatCamera(even, "east", W, Hh), {});
    ok(!scEven.back.some((o) => o.tag?.part === "end"), "no side walls where corners match the stands");
  }

  console.log(fails ? `stands_view: ${fails} FAILED` : "stands_view: all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
