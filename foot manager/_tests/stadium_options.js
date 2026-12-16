// Stand options show on the stand: every extra (name, safe standing, banners,
// TV gantry, away end, press box, family section, pitchside boards) changes
// the builder scene; the crest seat pattern lays the real crest over the
// seats; goalpost / truss roofs span the whole roof (truss = upright girders);
// disabled options say why.
const h = require("./h.js");
const S = h.req("src/components/ground/scene.js");
const GB = h.req("src/utils/groundBuilder.js");
const SM = h.req("src/components/match/stadiumModel.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } else if (process.env.V) console.log("  ok", m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const parsePts = (d) => d.split(" ").map((p) => p.split(",").map(Number));
const inPoly = ([x, y], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const centre = (pts) => [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];

(async () => {
  const s = await h.career();
  const plain = (over = {}) => GB.normalizeStand({ type: "seats", tiers: 1, rows: [20], roof: "partial", roofStyle: "columns", wall: "brick", seatColor: "#C8102E", seatColor2: "#FFFFFF", pattern: "solid", extras: {}, ...over });
  const ground = (north, rest = {}) => ({ ...s.stadium, corners: { nw: false, ne: false, se: false, sw: false }, stands: { north: plain(), south: plain(), east: plain(), west: plain(), ...rest, north } });
  const build = (stadium, o = {}) => S.buildScene({ stadium, ground: null, onlyStadium: true, teamColor: "#C8102E", teamColors: ["#C8102E", "#FFFFFF"], lux: 800, clubName: "Hotspur United", ...o });
  const parts = (sc, pred = () => true) => {
    const out = {};
    sc.polys.filter(pred).forEach((p) => { if (p.part) out[p.part] = (out[p.part] || 0) + 1; });
    return out;
  };
  const north = (p) => p.tag?.kind === "stand" && p.tag.id === "north";
  const sig = (sc, pred) => sc.polys.filter(pred).map((p) => `${p.fill}|${p.pts.map((q) => q.map((v) => v.toFixed(2)).join(":")).join(";")}`).join("\n");
  const v = S.viewBounds(6, true);
  const view = (rot) => ({ k: 6, ox: v.ox, oy: v.oy, rot });

  // ── Every extra changes the north stand ──
  const base = build(ground(plain()));
  const baseSig = sig(base, north);
  const expect = {
    safeStanding: "safeRail", banners: "banner", tvGantry: "gantry", awayEnd: "awayNet", pressBox: "pressBox", nameSign: "nameDecal",
  };
  Object.entries(expect).forEach(([id, part]) => {
    const sc = build(ground(plain({ extras: { [id]: true } })));
    ok(sig(sc, north) !== baseSig, `${id}: the north stand looks different`);
    ok((parts(sc, north)[part] || 0) > 0, `${id}: draws ${part} (${parts(sc, north)[part] || 0})`);
    ok(!parts(base, north)[part], `${id}: nothing of it without the extra`);
  });
  // Family section: a coloured block of seats at one end of the lower tier
  {
    const sc = build(ground(plain({ extras: { familySection: true } })));
    ok(sig(sc, north) !== baseSig, "familySection: the north stand looks different");
    const fam = sc.polys.filter((p) => north(p) && ["#F4C430", "#FFE08A"].includes(p.fill));
    ok(fam.length >= 2, `familySection: family-coloured seats (${fam.length})`);
    ok(fam.every((p) => Math.max(...p.pts.map((q) => q[0])) <= S.PX0 + (S.PX1 - S.PX0) * 0.35), "familySection: block sits at the left end");
  }
  // Away end: tinted block at the other end plus netting
  {
    const sc = build(ground(plain({ extras: { awayEnd: true } })));
    const seats = (x) => x.polys.filter((p) => north(p) && !p.part && p.n && p.n[2] > 0.3 && p.pts.every((q) => q[2] < 3));
    const tinted = seats(sc).filter((p) => p.fill !== "#C8102E");
    ok(tinted.length >= 3 && tinted.every((p) => Math.min(...p.pts.map((q) => q[0])) >= S.PX0 + (S.PX1 - S.PX0) * 0.5), `awayEnd: tinted seats at the right end (${tinted.length})`);
    ok(sc.polys.some((p) => north(p) && p.part === "awayNet" && p.opacity < 1), "awayEnd: see-through segregation net");
  }
  // Safe standing: rails on every row band of the lower tier, rail seats only on seats
  {
    const sc = build(ground(plain({ extras: { safeStanding: true } })));
    const rails = sc.polys.filter((p) => north(p) && p.part === "safeRail");
    ok(new Set(rails.map((p) => p.pts[0][1].toFixed(2))).size >= 6, "safeStanding: rails along several rows");
    const xs = rails.flatMap((p) => p.pts.map((q) => q[0]));
    ok(Math.min(...xs) < S.PX0 + 0.2 && Math.max(...xs) > S.PX1 - 0.2, "safeStanding: rails run the whole stand");
  }
  // TV gantry: under the roof's front edge with cameras; on the back of an open stand
  {
    const sc = build(ground(plain({ roof: "full", extras: { tvGantry: true } })));
    ok(parts(sc, north).camera >= 2, "tvGantry: cameras on the gantry");
    const open = build(ground(plain({ roof: "none", extras: { tvGantry: true } })));
    ok(parts(open, north).gantry > 0, "tvGantry: drawn on an open stand too");
  }
  // Press box glass and desks
  {
    const sc = build(ground(plain({ extras: { pressBox: true } })));
    const pb = sc.polys.filter((p) => north(p) && p.part === "pressBox");
    ok(pb.some((p) => p.window) && pb.some((p) => p.fill === "#6B4A2B"), "pressBox: glass front with desks");
    const xs = pb.flatMap((p) => p.pts.map((q) => q[0]));
    const mid = (S.PX0 + S.PX1) / 2;
    ok(Math.min(...xs) < mid && Math.max(...xs) > mid, "pressBox: on the halfway line");
  }

  // ── Pitchside boards, per side, per style ──
  {
    const bp = (sc, side, style) => sc.polys.filter((p) => p.board && p.side === side && (!style || p.part === `board-${style}`) && !p.back);
    ok(bp(base, "north", "basic").length > 0 && bp(base, "south", "basic").length > 0, "basic boards on both touchlines by default");
    ok(bp(base, "east").length === 0 && bp(base, "west").length === 0, "no boards in front of the ends by default");
    const pr = build(ground(plain(), { east: plain({ extras: { boards: true } }) }));
    ok(bp(pr, "east", "printed").length >= 4, "printed boards appear in front of the east stand");
    ok(bp(pr, "east", "printed").every((p) => !p.glow), "printed boards don't glow");
    const led = build(ground(plain({ extras: { ledBoards: true } })));
    ok(bp(led, "north", "led").length >= 4 && bp(led, "north", "led").filter((p) => p.n[2] === 0).every((p) => p.glow), "LED boards along the north touchline, lit");
    ok(bp(led, "north", "basic").length === 0, "LED replaces the basic boards on that side");
    const runX = (list) => list.flatMap((p) => p.pts.map((q) => q[0]));
    ok(Math.max(...runX(bp(led, "north"))) - Math.min(...runX(bp(led, "north"))) > Math.max(...runX(bp(base, "north"))) - Math.min(...runX(bp(base, "north"))) - 1e-6, "LED run covers the touchline");
    ok(sig(led, (p) => p.board && p.side === "north") !== sig(base, (p) => p.board && p.side === "north"), "LED boards change the north side");
    ok(sig(pr, (p) => p.board && p.side === "north") !== sig(led, (p) => p.board && p.side === "north"), "printed and LED look different");
    const st = S.boardStyles({ stands: { north: { extras: { boards: true } }, south: {}, east: { extras: { ledBoards: true } }, west: {} } });
    ok(st.north === "printed" && st.south === "basic" && st.east === "led" && st.west === null, "boardStyles per side");
  }

  // ── Crest pattern: the real crest, laid over the seats ──
  {
    const sc = build(ground(plain({ pattern: "crest", roof: "full" })));
    const dec = sc.polys.filter((p) => north(p) && p.decal);
    ok(dec.length === 1 && dec[0].decal.kind === "crest", "crest pattern adds one crest decal");
    ok(near(dec[0].decal.w, dec[0].decal.h, 1e-6), "crest decal is square (no squashed badge)");
    const cells = sc.polys.filter((p) => north(p) && !p.part && p.n && p.n[2] > 0.3 && p.pts.every((q) => q[2] < 3));
    ok(cells.every((p) => p.fill === "#C8102E"), "no white blob painted into the seats any more");
    const pt = S.paint(sc, view(0));
    const i = pt.solids.findIndex((o) => o.decal?.kind === "crest");
    ok(i >= 0, "crest decal painted when the stand faces the camera");
    const m = pt.solids[i].decal.m;
    ok(m[0] * m[3] - m[1] * m[2] > 0.001, "crest maps to a real (not mirrored) parallelogram");
    const grp = pt.solids.filter((o, j) => j !== i && o.depth === pt.solids[i].depth);
    ok(grp.length >= 2 && grp.every((o) => pt.solids.indexOf(o) < i), `the seats under the crest are painted just before it (${grp.length})`);
    // The decal is culled exactly when the seats it lies on are
    const under = new Set(sc.polys.map((p, j) => (north(p) && p.sortMin && !p.decal ? j : -1)).filter((j) => j >= 0));
    [0, 1, 2, 3].forEach((rot) => {
      const ps = S.paint(sc, view(rot)).solids;
      ok(ps.some((o) => o.decal) === ps.some((o) => under.has(o.idx)), `rot ${rot}: crest shows exactly when its seats do`);
    });
  }
  // Name lettering: club's name, readable (left to right, not mirrored) for every stand in its preview view
  for (const k of GB.STAND_KEYS) {
    const st = ground(plain(), { [k]: plain({ extras: { nameSign: true }, pattern: "crest" }) });
    if (k === "north") st.stands.north = plain({ extras: { nameSign: true }, pattern: "crest" });
    const sc = build(st);
    const own = (p) => p.tag?.kind === "stand" && p.tag.id === k;
    const txt = sc.polys.filter((p) => own(p) && p.decal?.kind === "text");
    ok(txt.length === 1 && txt[0].decal.text === "HOTSPUR UNITED", `${k}: club name lettered on the stand`);
    const pt = S.paint(sc, view(S.PREVIEW_ROT[k]));
    const dcs = pt.solids.filter((o) => o.tag?.id === k && o.decal);
    ok(dcs.length === 2, `${k}: crest and name both visible in the editor's view (${dcs.length})`);
    dcs.forEach((o) => {
      const m = o.decal.m;
      ok(m[0] > 0 && m[0] * m[3] - m[1] * m[2] > 0, `${k}: ${o.decal.kind} reads left to right, not mirrored`);
    });
    // and the seats of the stand face the camera there
    ok(pt.solids.filter((o) => o.tag?.id === k && !o.part).length > 20, `${k}: stand's seats in view at PREVIEW_ROT`);
    const fc = S.standFocus(k);
    const [x0, y0, x1, y1] = S.standArea(k);
    ok(fc.x > x0 && fc.x < x1 && fc.y > y0 && fc.y < y1, `${k}: preview focus is on the stand`);
  }
  // Layout: press box, crest and name don't sit on each other
  {
    const st = plain({ pattern: "crest", extras: { pressBox: true, nameSign: true } });
    const prof = [{ d0: 0, d1: 2.7, z0: 0.25, z1: 1.95, rows: 20, t: 0 }];
    const lay = S.standLayout(st, prof, 17.2, 8, "Hotspur United");
    const rs = [lay.press, lay.crest, lay.name];
    ok(rs.every(Boolean), "layout places press box, crest and name");
    const hit = (a, b) => a.tier === b.tier && a.a0 < b.a1 && b.a0 < a.a1 && a.t0 < b.t1 && b.t0 < a.t1;
    ok(!hit(rs[0], rs[1]) && !hit(rs[0], rs[2]) && !hit(rs[1], rs[2]), "no overlaps between them");
    const two = S.standLayout({ ...st, tiers: 2, rows: [16, 10] }, [...prof, { d0: 2, d1: 4, z0: 2.9, z1: 4, rows: 10, t: 1 }], 17.2, 8, "X");
    ok(two.name.tier === 1 && two.crest.tier === 0, "two tiers: crest on the lower, name on the upper");
  }

  // ── Roof supports span the whole roof ──
  for (const roof of ["full", "partial"]) {
    const gp = build(ground(plain({ roof, roofStyle: "goalpost" })));
    const beam = gp.polys.filter((p) => north(p) && p.part === "goalBeam");
    const bx = beam.flatMap((p) => p.pts.map((q) => q[0]));
    ok(beam.length >= 3, `goalpost (${roof}): beam cut per roof segment (${beam.length})`);
    ok(near(Math.min(...bx), S.PX0 - 0.3, 1e-6) && near(Math.max(...bx), S.PX1 + 0.3, 1e-6), `goalpost (${roof}): beam spans the whole roof`);
    ok(gp.polys.filter((p) => north(p) && p.part === "goalLeg").length === 2, `goalpost (${roof}): a leg at each end`);
    const tr = build(ground(plain({ roof, roofStyle: "truss" })));
    const gir = tr.polys.filter((p) => north(p) && p.part === "girder");
    const gx = [...new Set(gir.map((p) => p.pts[0][0].toFixed(3)))].map(Number);
    ok(gx.length >= 5, `truss (${roof}): a girder over every roof segment (${gx.length})`);
    ok(Math.min(...gx) < S.PX0 + 1.5 && Math.max(...gx) > S.PX1 - 1.5, `truss (${roof}): girders from one end of the roof to the other`);
    ok(gir.every((p) => p.pts.every((q) => near(q[0], p.pts[0][0], 1e-9))), `truss (${roof}): girders run front to back (upright frames, no long horizontal bar)`);
    ok(gir.some((p) => near(p.pts[0][1], p.pts[1][1], 0.11) && Math.abs(p.pts[0][2] - p.pts[1][2]) > 0.3), `truss (${roof}): vertical posts in the lattice`);
    // Painter: nothing of the stand's own roof is painted over any beam piece or girder
    [0, 3].forEach((rot) => {
      [[gp, "goalBeam"], [tr, "girder"]].forEach(([sc, part]) => {
        const pt = S.paint(sc, view(rot));
        const items = pt.solids.map((o, i) => ({ o, i })).filter(({ o }) => o.tag?.id === "north" && o.part === part);
        const hidden = items.filter(({ o, i }) => {
          const c = centre(parsePts(o.d));
          return pt.solids.slice(i + 1).some((x) => x.tag?.id === "north" && !x.part && inPoly(c, parsePts(x.d)));
        });
        ok(items.length > 0 && hidden.length === 0, `rot ${rot}: no ${part} piece buried under its own roof (${hidden.length}/${items.length})`);
      });
    });
  }

  // ── Disabled options say why ──
  {
    const d = plain({ roof: "partial" });
    const why = GB.roofStyleBlock(d, "shell");
    ok(typeof why === "string" && /full roof/i.test(why), `shell on a half roof says why: "${why}"`);
    ok(GB.roofStyleBlock(plain({ roof: "full" }), "shell") === null, "shell is selectable on a full roof");
    ok(GB.ROOF_STYLES.filter((r) => !r.needsFull).every((r) => GB.roofStyleBlock(d, r.id) === null), "other supports selectable on a half roof");
    ok(typeof GB.roofStyleBlock(plain({ roof: "none" }), "truss") === "string", "no roof: supports say pick a cover first");
    ok(typeof GB.roofStyleBlock(plain({ type: "rail", roof: "none" }), "columns") === "string", "rail: supports say why");
    ok(/roof/i.test(GB.extraBlock(plain({ roof: "none" }), "roofLights") || ""), "roof floodlights on an open stand say why");
    ok(/seated/i.test(GB.extraBlock(plain({ type: "terrace" }), "safeStanding") || ""), "safe standing on a terrace says why");
    ok(/seated/i.test(GB.extraBlock(plain({ type: "terrace" }), "execBoxes") || ""), "exec boxes on a terrace say why");
    ok(GB.extraBlock(plain(), "safeStanding") === null && GB.extraBlock(plain({ type: "terrace", extras: { safeStanding: true } }), "safeStanding") === null, "allowed / already-on extras aren't blocked");
    Object.keys(GB.STAND_EXTRAS).forEach((id) => ok(GB.extraBlock(plain({ roof: "full" }), id) === null, `${id} can go on a roofed seated stand`));
  }

  // ── Old saves: stands without new fields still draw ──
  {
    const old = { ...s.stadium, stands: { north: { tiers: 1, rows: [10], roof: "none", seatColor: "#888888", extras: { nameSign: true } }, south: { tiers: 1, rows: [8] }, east: { tiers: 1, rows: [6] }, west: { tiers: 1, rows: [6] } } };
    let sc = null;
    try { sc = S.buildScene({ stadium: old, ground: null, onlyStadium: true, lux: 800 }); } catch (e) { console.log(e); }
    ok(sc && sc.polys.length > 100, "an old-save stadium (no types, no colours, no club name) still builds");
    ok(sc && !sc.polys.some((p) => p.decal?.kind === "text"), "no lettering without a name to write");
  }

  // ── Match-day model carries the extras too ──
  {
    const st = ground(plain({ extras: { safeStanding: true, familySection: true, tvGantry: true, pressBox: true, banners: true }, roof: "full" }));
    const look = GB.getMatchLook(GB.recomputeStadium(st));
    const model = SM.userGroundModel(look, st, {});
    const n = model.stands.north;
    ok(n.safeStanding && n.family && n.gantry && n.press && n.banners > 0, "match model: north stand knows its extras");
    const P = (x, y, z) => ({ x: 200 + x * 3 - y * 0.2, y: 300 + y * 2 - z * 3, s: 1 });
    P.ppm = 3;
    const plainModel = SM.userGroundModel(GB.getMatchLook(GB.recomputeStadium(ground(plain({ roof: "full" })))), ground(plain({ roof: "full" })), {});
    const a = SM.buildStadiumScene(P, model, { cw: 400, ch: 300 });
    const b = SM.buildStadiumScene(P, plainModel, { cw: 400, ch: 300 });
    ok(a.back.length > b.back.length, `match view draws more for the extras (${a.back.length} vs ${b.back.length})`);
  }

  console.log(fails ? `stadium_options: ${fails} FAILED` : "stadium_options: all passed");
  process.exit(fails ? 1 : 0);
})();
