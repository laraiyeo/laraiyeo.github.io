// Stadium builder view: curved corner bowls, continuous camera rotation,
// view direction/compass, level-of-detail scenes, sandbox designs, rename.
const h = require("./h.js");
const S = h.req("src/components/ground/scene.js");
const gs = h.req("src/utils/gameState.js");
const CR = h.req("src/utils/clubReducer.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } else if (process.env.V) console.log("  ok", m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const samePt = (p, q, e = 1e-6) => near(p[0], q[0], e) && near(p[1], q[1], e) && near(p[2], q[2], e);

(async () => {
  let s = await h.career();
  const stadium = { ...s.stadium, corners: { nw: true, ne: true, se: true, sw: true } };

  // ── Corners are quarter-arcs centred on the pitch corner ──
  const arcs = S.CORNER_ARCS;
  for (const ck of ["nw", "ne", "se", "sw"]) {
    const c = arcs[ck].c;
    const r0 = Math.hypot(S.cornerPoint(ck, 0, 0, 0)[0] - c[0], S.cornerPoint(ck, 0, 0, 0)[1] - c[1]);
    [0.25, 0.5, 0.75, 1].forEach((t) => {
      const p = S.cornerPoint(ck, t, 0, 0);
      ok(near(Math.hypot(p[0] - c[0], p[1] - c[1]), r0), `${ck}: front edge stays on the arc at t=${t}`);
    });
    const mid = S.cornerPoint(ck, 0.5, 2, 0);
    ok(mid[0] >= S.SX0 && mid[0] <= S.SX1 && mid[1] >= S.SY0 && mid[1] <= S.SY1, `${ck}: bowl sits inside the stadium footprint`);
  }
  // Ends line up with the neighbouring stands' fronts
  ok(near(S.cornerPoint("nw", 0, 1, 0)[1], S.PY0) && S.cornerPoint("nw", 0, 1, 0)[0] < S.PX0, "nw starts at the west stand's north end");
  ok(near(S.cornerPoint("nw", 1, 1, 0)[0], S.PX0) && S.cornerPoint("nw", 1, 1, 0)[1] < S.PY0, "nw ends at the north stand's west end");
  ok(near(S.cornerPoint("se", 0, 1, 0)[1], S.PY1) && S.cornerPoint("se", 0, 1, 0)[0] > S.PX1, "se starts at the east stand's south end");
  ok(near(S.cornerPoint("se", 1, 1, 0)[0], S.PX1) && S.cornerPoint("se", 1, 1, 0)[1] > S.PY1, "se ends at the south stand's east end");

  // Profile blends from one neighbour to the other
  const pa = [{ d0: 0, d1: 4, z0: 0.25, z1: 2, rows: 20, t: 0 }, { d0: 3, d1: 6, z0: 3, z1: 5, rows: 15, t: 1 }];
  const pb = [{ d0: 0, d1: 6, z0: 0.25, z1: 3, rows: 30, t: 0 }];
  const p0 = S.cornerProfileAt(pa, pb, 0), p1 = S.cornerProfileAt(pa, pb, 1), ph = S.cornerProfileAt(pa, pb, 0.5);
  ok(p0.length === 1 && p1.length === 1, "only tiers both neighbours have are carried round");
  ok(near(p0[0].d1, 4) && near(p0[0].z1, 2) && near(p1[0].d1, 6) && near(p1[0].z1, 3), "ends match each neighbour exactly");
  ok(near(ph[0].d1, 5) && near(ph[0].z1, 2.5), "middle of the bowl is the blend");

  // In the real scene the bowl's first seat row meets the stand's end profile
  const sc = S.buildScene({ stadium, ground: s.ground, teamColor: "#C8102E", teamColors: ["#C8102E", "#FFF"], lux: 800, pitchCondition: 70 });
  const standPts = sc.polys.filter((p) => p.tag?.kind === "stand").flatMap((p) => p.pts);
  for (const ck of ["nw", "ne", "se", "sw"]) {
    const polys = sc.polys.filter((p) => p.tag?.kind === "corner" && p.tag.id === ck);
    ok(polys.length > 20, `${ck}: corner drawn (${polys.length} faces)`);
    const pts = polys.flatMap((p) => p.pts);
    // vertices at both arc ends that touch a stand vertex
    const touching = pts.filter((q) => standPts.some((r) => samePt(q, r, 1e-4)));
    ok(touching.length >= 4, `${ck}: corner shares vertices with the neighbouring stands (${touching.length})`);
    // curved: back-wall corners use several different angles
    const c = arcs[ck].c;
    const angles = new Set(pts.map((q) => Math.round(Math.atan2(q[1] - c[1], q[0] - c[0]) * 100)));
    ok(angles.size >= 5, `${ck}: corner is curved (${angles.size} distinct angles)`);
  }
  // Old one-tier corners with a stand missing still draw
  const lone = { ...stadium, stands: { ...stadium.stands, west: null } };
  ok(S.buildScene({ stadium: lone, onlyStadium: true }).polys.some((p) => p.tag?.kind === "corner" && p.tag.id === "nw"), "corner with one neighbour still draws");

  // Match view: curved corners blend between the drawn neighbours
  const SM = h.req("src/components/match/stadiumModel.js");
  const bl = SM.cornerBlend({ dBack: 10, zTop: 8 }, { dBack: 10, zTop: 8 }, { dBack: 15, zTop: 12 });
  ok(bl && near(bl.d0, 1) && near(bl.z0, 1) && near(bl.d1, 1.5) && near(bl.z1, 1.5), "match-view corner scales from one stand to the other");
  ok(SM.cornerBlend(null, {}, {}) === null, "no blend without profiles");
  const look = { model: null };
  const model = SM.userGroundModel(look, stadium, { fill: 0.8 });
  const Pm = (x, y, z = 0) => ({ x: 200 + x * 3, y: 100 + y * 2 - z * 3, s: 1 });
  Pm.ppm = 3;
  const ms = SM.buildStadiumScene(Pm, model, { cw: 400, ch: 300 });
  const allPts = ms.back.concat(ms.front).filter((o) => o.pts).flatMap((o) => o.pts.split(/[ ,]/).map(Number));
  ok(model.corners?.nw && allPts.length > 100 && allPts.every(Number.isFinite), "match-view stadium with all corners builds cleanly");

  // ── Continuous rotation ──
  const P = [12, 70, 3];
  [0, 1, 2, 3].forEach((r) => {
    const a = S.rotatePt(P, r), b = S.rotatePt(P, r + 1e-9);
    ok(samePt(a, b, 1e-6), `fractional rotation agrees with quarter turn ${r}`);
  });
  ok(samePt(S.rotatePt(S.rotatePt(P, 0.5), 0.5), S.rotatePt(P, 1), 1e-9), "two half-steps make a quarter turn");
  const v = S.viewBounds(6, false);
  const proxy = S.buildProxyScene({ stadium, ground: s.ground, teamColors: ["#C8102E", "#FFF"], lux: 800 });
  for (const a of [0.2, 0.5, 1.7, 3.4]) {
    const p = S.paint(proxy, { k: 6, ox: v.ox, oy: v.oy, rot: a });
    const finite = p.solids.concat(p.ground).every((x) => x.d.split(/[ ,]/).every((n) => Number.isFinite(+n)));
    ok(finite && p.solids.length > 50, `proxy paints at angle ${a} (${p.solids.length} faces)`);
  }
  // Painter order: at any angle, nearer faces (larger rotated x+y) paint later
  const pp = S.paint(proxy, { k: 6, ox: v.ox, oy: v.oy, rot: 0.5 });
  ok(pp.solids.every((x, i) => i === 0 || pp.solids[i - 1].depth <= x.depth), "depth-sorted at in-between angles");

  // ── Where the camera is ──
  ok(S.viewDirection(0).from === "South-east" && S.viewDirection(0).near.join() === "south,east", "rot 0 looks from the south-east");
  ok(S.viewDirection(1).from === "North-east" && S.viewDirection(2).from === "North-west" && S.viewDirection(3).from === "South-west", "each quarter turn names its corner");
  ok(S.viewDirection(5).rot === 1 && S.viewDirection(-1).rot === 3, "direction wraps");
  ok(near(S.northAngle(0), -30, 1e-6), "north points up-right at rot 0");
  ok(near(S.northAngle(2), 150, 1e-6), "north points down-left at rot 2");
  // camera really is nearest the named stands: their fronts have the largest depth
  [0, 1, 2, 3].forEach((r) => {
    const d = S.viewDirection(r);
    const depth = (k) => { const pts = sc.polys.filter((p) => p.tag?.kind === "stand" && p.tag.id === k).flatMap((p) => p.pts).map((q) => S.rotatePt(q, r)); return pts.reduce((m, q) => m + q[0] + q[1], 0) / pts.length; };
    const nearMin = Math.min(...d.near.map(depth)), farMax = Math.max(...d.far.map(depth));
    ok(nearMin > farMax, `rot ${r}: ${d.near.join("+")} are nearer the camera than ${d.far.join("+")}`);
  });

  // ── Level of detail ──
  const count = (lod) => { const x = S.buildScene({ stadium, ground: s.ground, lux: 800, lod }); const p = S.paint(x, { k: 6, ox: v.ox, oy: v.oy, rot: 0 }); return p.solids.length + p.ground.length; };
  const c0 = count(0), c1 = count(1), c2 = count(2);
  ok(c1 < c0 * 0.65, `preview detail is much lighter (${c1} vs ${c0})`);
  ok(c2 < 450, `rotation proxy is a few hundred faces (${c2})`);

  // ── Sandbox designs ──
  ok(CR.sandboxDesigns({}).length === 0 && CR.sandboxDesigns({ sandboxDesigns: null }).length === 0, "old saves: no designs");
  let t = gs.gameReducer(s, { type: A.SAVE_SANDBOX_DESIGN, payload: { id: "d1", name: "  Big bowl  ", stadium, ground: s.ground } });
  ok(t.sandboxDesigns?.length === 1 && t.sandboxDesigns[0].name === "Big bowl" && t.sandboxDesigns[0].stadium === stadium, "design saved with a trimmed name");
  ok(t.stadium === s.stadium || JSON.stringify(t.stadium) === JSON.stringify(s.stadium), "saving a design leaves the real stadium alone");
  const st2 = { ...stadium, name: "Changed" };
  t = gs.gameReducer(t, { type: A.SAVE_SANDBOX_DESIGN, payload: { id: "d1", name: "", stadium: st2, ground: s.ground } });
  ok(t.sandboxDesigns.length === 1 && t.sandboxDesigns[0].stadium.name === "Changed" && t.sandboxDesigns[0].name === "Big bowl", "saving again overwrites and keeps the name");
  t = gs.gameReducer(t, { type: A.SAVE_SANDBOX_DESIGN, payload: { name: "", stadium, ground: s.ground } });
  ok(t.sandboxDesigns.length === 2 && t.sandboxDesigns[0].name === "Design 2", "new design gets a default name");
  for (let i = 0; i < 12; i++) t = gs.gameReducer(t, { type: A.SAVE_SANDBOX_DESIGN, payload: { name: `x${i}`, stadium, ground: s.ground } });
  ok(t.sandboxDesigns.length === CR.MAX_SANDBOX_DESIGNS, "designs are capped");
  t = gs.gameReducer(t, { type: A.DELETE_SANDBOX_DESIGN, payload: { id: "d1" } });
  ok(!t.sandboxDesigns.some((d) => d.id === "d1") && t.sandboxDesigns.length === CR.MAX_SANDBOX_DESIGNS - 1, "design deleted");
  ok(gs.gameReducer(t, { type: A.SAVE_SANDBOX_DESIGN, payload: { name: "x" } }) === t || gs.gameReducer(t, { type: A.SAVE_SANDBOX_DESIGN, payload: { name: "x" } }).sandboxDesigns.length === t.sandboxDesigns.length, "nothing saved without a layout");
  // survives a save/load round trip
  const rt = JSON.parse(JSON.stringify(t));
  ok(rt.sandboxDesigns.length === t.sandboxDesigns.length && rt.sandboxDesigns[0].ground.plots.length === s.ground.plots.length, "designs survive serialisation");

  // ── Rename ──
  const named = gs.gameReducer(s, { type: A.SET_STADIUM_NAME, payload: { name: "  The Lane  " } });
  ok(named.stadium.name === "The Lane", "stadium name trimmed");

  console.log(fails ? `stadium_view: ${fails} FAILED` : "stadium_view: all passed");
  process.exit(fails ? 1 : 0);
})();
