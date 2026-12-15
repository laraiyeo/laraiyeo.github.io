// Floodlights: roof floodlights along the full roof edge (as bright as Elite
// LED), corner stands taking down their corner's pylon in every renderer, and
// the grading rules (lost pylons count against, roof lights count as Elite LED).
const h = require("./h.js");
const GB = h.req("src/utils/groundBuilder.js");
const GR = h.req("src/utils/grading.js");
const S = h.req("src/components/ground/scene.js");
const SM = h.req("src/components/match/stadiumModel.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } else if (process.env.V) console.log("  ok", m); };

const CORNERS_OFF = { nw: false, ne: false, se: false, sw: false };
const withRoof = (st, lights = true) => ({ ...st, type: st.type === "rail" ? "seats" : st.type, roof: "full", extras: { ...(st.extras || {}), roofLights: lights } });
function ground(base, { floodlights = "elite", corners = {}, lit = [], roofless = [] } = {}) {
  const stands = {};
  GB.STAND_KEYS.forEach((k) => {
    let st = { ...base.stands[k], extras: { ...(base.stands[k].extras || {}) } };
    if (lit.includes(k)) st = withRoof(st);
    if (roofless.includes(k)) st = { ...st, roof: "none", extras: { ...st.extras, roofLights: true } };
    stands[k] = st;
  });
  return GB.recomputeStadium({ ...base, floodlights, corners: { ...CORNERS_OFF, ...corners }, stands });
}

// Tiny pin-hole stand-in for MatchPitch's projector
const P = (x, y, z = 0) => ({ x: 40 + x * 4, y: 120 + y * 2.2 - z * 3, s: 1 });
P.ppm = 4;
const CW = 480, CH = 300;
const matchOps = (model) => {
  const sc = SM.buildStadiumScene(P, model, { cw: CW, ch: CH });
  return [...sc.back, ...sc.front];
};
const mastCount = (ops) => ops.filter((o) => o.t === "rect" && o.fill === "#FFF7D6").length;

function inPoly(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const parsePts = (d) => d.split(" ").map((p) => p.split(",").map(Number));

(async () => {
  const s = await h.career();
  const base = s.stadium;

  // ── Pylons and grading ──
  console.log("== grading: pylons and roof lights");
  {
    const elite = ground(base);
    const st = GR.groundStats(elite, s.ground);
    ok(st.lux === 3500 && GR.luxName(st.lux) === "Elite LED" && st.pylons === 4 && st.pylonsTotal === 4, "Elite LED, no corners: 3,500 lux from 4 pylons");
    ok(GR.gradingChecks(st, 1).find((c) => c.key === "floodlights").note == null, "no note when nothing changes the lights");

    const ne = ground(base, { corners: { ne: true } });
    const st2 = GR.groundStats(ne, s.ground);
    ok(st2.pylons === 3 && st2.pylonsRemoved.join() === "ne", "a north-east corner stand takes down the north-east pylon");
    ok(st2.lux === 2625 && GR.luxName(st2.lux) === "Broadcast", `losing a pylon counts against the grading (${st2.lux} lux)`);
    const chk = GR.gradingChecks(st2, 1).find((c) => c.key === "floodlights");
    ok(chk.ok && /north-east pylon/.test(chk.note) && /roof floodlights/.test(chk.note), "check explains the missing pylon and the fix");

    const neLit = ground(base, { corners: { ne: true }, lit: ["north"] });
    ok(GR.groundStats(neLit, s.ground).lux === 3500, "one lit roof makes up a lost Elite pylon: nothing lost");
    const allCorners = ground(base, { corners: { nw: true, ne: true, se: true, sw: true } });
    ok(GR.groundStats(allCorners, s.ground).lux === 0 && GR.luxName(0) === "Patchy", "every corner built, no roof lights: no pylons left");
    const bowl = ground(base, { floodlights: "standard", corners: { nw: true, ne: true, se: true, sw: true }, lit: ["north", "south", "east", "west"] });
    const bs = GR.groundStats(bowl, s.ground);
    ok(bs.lux === 3500 && GR.gradingChecks(bs, 1).find((c) => c.key === "floodlights").ok, "four lit roofs grade as Elite LED (top-flight lights met)");
    const half = ground(base, { floodlights: "standard", lit: ["north", "south"] });
    ok(GR.groundStats(half, s.ground).lux === 800 + 1750, "each lit roof adds a quarter of Elite LED");
    const capped = ground(base, { floodlights: "elite", lit: ["north", "south", "east", "west"] });
    ok(GR.groundStats(capped, s.ground).lux === 3500, "lights never grade above Elite LED");
    const noRoof = ground(base, { floodlights: "standard", roofless: ["north"] });
    ok(GR.groundStats(noRoof, s.ground).lux === 800, "roof lights on a stand with no roof don't count");

    // Standard lights: two diagonal pylons (nw, se) — other corners are free
    const std = ground(base, { floodlights: "standard" });
    ok(GB.floodlightPylons(std).all.join() === "nw,se", "standard lights stand in the north-west and south-east corners");
    ok(GR.groundStats(ground(base, { floodlights: "standard", corners: { sw: true, ne: true } }), s.ground).lux === 800, "corners without a pylon cost no light");
    const stdNw = GR.groundStats(ground(base, { floodlights: "standard", corners: { nw: true } }), s.ground);
    ok(stdNw.lux === 400 && !GR.gradingChecks(stdNw, 3).find((c) => c.key === "floodlights").ok, "half the standard pylons fails even the third tier");

    // Old saves: no corners object, legacy roof lights flag on an open stand
    const legacy = { ...base, corners: undefined, floodlights: "broadcast" };
    ok(GR.groundStats(legacy, s.ground).lux === 2400, "old saves without corners keep their lights");
    ok(GR.groundStats({ stands: {} }, null).lux === 800, "empty stadium falls back to standard lights");
  }

  console.log("== corner build quote note");
  {
    const elite = ground(base);
    const n1 = GR.cornerFloodlightNote(elite, "ne", true);
    ok(/north-east floodlight pylon/.test(n1) && /Elite LED/.test(n1) && /Broadcast/.test(n1) && /Fit roof floodlights to the North Stand or East Stand/.test(n1), `filling a pylon corner warns and suggests roof lights: "${n1}"`);
    const n2 = GR.cornerFloodlightNote(ground(base, { lit: ["east"] }), "ne", true);
    ok(/roof floodlights keep the lighting at Elite LED/.test(n2), `roof lights cover the loss: "${n2}"`);
    ok(GR.cornerFloodlightNote(ground(base, { floodlights: "standard" }), "sw", true) === null, "no note for a corner without a pylon");
    const n3 = GR.cornerFloodlightNote(ground(base, { corners: { ne: true } }), "ne", false);
    ok(/back up/.test(n3), "clearing a corner puts its pylon back");
  }

  // ── Builder scene ──
  console.log("== builder scene");
  {
    const masts = (sc) => sc.polys.filter((p) => p.mast).length / 5;
    const build = (stadium, lux) => S.buildScene({ stadium, ground: s.ground, lux, teamColors: ["#C8102E", "#FFF"] });
    ok(masts(build(ground(base), 3500)) === 4, "Elite: four pylons");
    ok(masts(build(ground(base, { corners: { ne: true, sw: true } }), 3500)) === 2, "corner stands remove their pylons in the builder");
    ok(masts(build(ground(base, { floodlights: "standard", corners: { sw: true } }), 800)) === 2, "a corner with no pylon leaves the standard pair");
    ok(masts(build(ground(base, { floodlights: "standard", corners: { nw: true } }), 800)) === 1, "standard: the north-west pylon goes with its corner");
    const neSc = build(ground(base, { corners: { ne: true } }), 3500);
    const spots = neSc.polys.filter((p) => p.mast).map((p) => p.pts[0]);
    ok(!spots.some((q) => q[0] > S.PX1 && q[1] < S.PY0), "no mast left standing in the north-east corner");

    // Roof lights: an unbroken strip the full length of the roof, Elite-bright
    const lit = ground(base, { floodlights: "standard", lit: ["north", "west"] });
    const sc = build(lit, 800);
    const strip = sc.polys.filter((p) => p.lamp && p.tag?.kind === "stand" && p.tag.id === "north");
    const xs = strip.flatMap((p) => p.pts.map((q) => q[0]));
    ok(strip.length >= 3, `north roof strip in segments (${strip.length})`);
    ok(Math.abs(Math.min(...xs) - S.PX0) < 1e-6 && Math.abs(Math.max(...xs) - S.PX1) < 1e-6, "strip runs the full length of the roof");
    const roofGlows = sc.lights.filter((l) => l.roof);
    ok(roofGlows.length >= 6 && roofGlows.every((l) => l.r >= S.lampRadius(3500) * 0.8 - 1e-9), "roof lights glow like Elite LED pylons");
    ok(sc.polys.filter((p) => p.lamp && p.tag?.kind === "stand").every((p) => p.fill === "#E9F4FF"), "roof lamps are Elite LED white");

    // Painter: every strip segment stays visible (not buried under its own roof)
    const v = S.viewBounds(6, true);
    [0, 1, 2, 3].forEach((rot) => {
      const p = S.paint(sc, { k: 6, ox: v.ox, oy: v.oy, rot, night: true });
      ["north", "west"].forEach((k) => {
        const idx = p.solids.map((o, i) => ({ o, i })).filter(({ o }) => o.tag?.kind === "stand" && o.tag.id === k && o.fill === "#E9F4FF");
        idx.forEach(({ o, i }) => {
          const pts = parsePts(o.d);
          const c = [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
          const hidden = p.solids.slice(i + 1).some((x) => x.tag?.kind === "stand" && x.tag.id === k && inPoly(c, parsePts(x.d)));
          ok(!hidden, `rot ${rot}: ${k} roof strip segment not hidden by its own roof`);
        });
      });
    });

    // Corner roofs carry the strip round when a neighbour is lit
    const bowl = ground(base, { lit: ["north", "east"], corners: { ne: true } });
    const bs = build(bowl, 3500);
    ok(bs.polys.some((p) => p.lamp && p.tag?.kind === "corner" && p.tag.id === "ne"), "lit roofs carry on round the corner");
  }

  // ── Match-day stadium ──
  console.log("== match-day stadium");
  {
    const model = (stadium) => SM.userGroundModel(GB.getMatchLook(stadium), stadium, {});
    ok(mastCount(matchOps(model(ground(base)))) === 4, "match view: four Elite pylons");
    const m1 = model(ground(base, { corners: { ne: true } }));
    ok(m1.pylons.join() === "nw,se,sw" && mastCount(matchOps(m1)) === 3, "match view: corner stand removes its pylon");
    ok(mastCount(matchOps(model(ground(base, { floodlights: "standard", corners: { nw: true } })))) === 1, "match view: standard pair loses the north-west pylon");
    const litModel = model(ground(base, { lit: ["north", "east", "west"] }));
    const ops = matchOps(litModel);
    ok(mastCount(ops) === 4, "roof lights don't take the user's pylons away");
    ok(!ops.some((o) => o.dash === "1.5,4"), "roof lights are no longer a dotted line");
    ok(ops.filter((o) => o.t === "pl" && o.stroke === "#FFFFFF" && !o.dash && o.glow).length === 3, "one unbroken lamp strip along each lit roof");
    const g = ops.filter((o) => o.roofLight);
    ok(g.length >= 15 && g.every((o) => o.r === CW * 0.05 && o.fill === "url(#glow)"), "roof glows as big as an Elite pylon's");
    // Other clubs: modern grounds still trade masts for roof lights; corners take masts down
    const gen = { stands: litModel.stands, corners: { ne: true }, floodlights: 4, roofLights: false, seed: 3 };
    ok(mastCount(matchOps(gen)) === 3, "generated ground: corner removes its mast");
    ok(mastCount(matchOps({ ...gen, roofLights: true })) === 0, "generated ground with roof lights: no masts");
    ok(mastCount(matchOps({ ...gen, floodlights: 2, corners: {} })) === 2, "generated old ground keeps its two masts");
  }

  console.log(fails ? `floodlights: ${fails} FAILED` : "floodlights: all passed");
  process.exit(fails ? 1 : 0);
})();
