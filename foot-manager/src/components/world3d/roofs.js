/**
 * roofs.js — what covers the stands. Every roof is one curved sheet, given as
 * a line from the back wall (t = 0) to the front edge (t = 1), swept along the
 * stand and round the corners, plus the steel that holds it up.
 */
import { M } from "./materials";
import { luma, tone } from "./geo";
import { strip } from "./bowl";
import { putTextAlong, fitName } from "./glyphs";
import { alongRun, readable } from "./spec";
import { wallOut } from "./facade";

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const STEEL = "#D5DADF";

/** The line of the roof's top, back to front, for each style. */
export function roofLine(S) {
  const D = S.dB - S.r0, y0 = S.eave;
  const d = (t) => lerp(S.dB + 0.6, S.r0, t);
  const shape = (t, s) => (S.shape === "arched" ? Math.sin(Math.PI * Math.min(1, t * 0.5 + 0.25)) * D * 0.10 - D * 0.07 : S.shape === "angled" ? t * D * 0.16 : 0) + (S.shape === "arched" && s != null ? Math.sin(Math.PI * s) * D * 0.06 * t : 0);
  switch (S.style) {
    case "barrel": return (t, s) => [d(t), y0 + Math.sin(Math.PI * (0.08 + 0.84 * t)) * D * 0.24 - D * 0.05 + shape(t, s) * 0.3];
    case "pitched": return (t, s) => [d(t), y0 + (1 - Math.abs(2 * t - 0.9) / 1.1) * D * 0.24 + shape(t, s) * 0.3];
    case "shell": {
      // Swells out of the façade, over the top and down to the front edge
      const low = S.shape === "domed" ? 0.28 : 0.5, out = S.shape === "domed" ? 5.5 : 3.8;
      return (t) => {
        if (t < 0.42) {
          const q = t / 0.42, a = q * Math.PI * 0.5;
          return [S.dB + 0.4 + out * Math.sin(Math.min(1, q * 1.35) * Math.PI * 0.5) * (1 - ease(Math.max(0, q - 0.55) / 0.45)) , lerp(S.eave * low, S.eave + D * 0.13, Math.sin(a))];
        }
        const q = (t - 0.42) / 0.58;
        return [lerp(S.dB + 0.4, S.r0, q), S.eave + D * 0.13 + Math.sin(q * Math.PI) * D * 0.05 - q * q * D * 0.11];
      };
    }
    case "columns": return (t, s) => [d(t), y0 + t * D * 0.09 + shape(t, s)];
    case "goalpost": return (t, s) => [d(t), y0 + t * D * 0.03 + shape(t, s)];
    case "girders": return (t, s) => [d(t), y0 + Math.sin(t * Math.PI * 0.62) * D * 0.10 + shape(t, s)];
    case "canopy": return (t, s) => [d(t), y0 + 0.6 + t * D * 0.05];
    default: return (t, s) => [d(t), y0 + t * D * 0.05 + shape(t, s)];
  }
}
const COVER = { sheet: M.SHEET, clear: M.CLEAR, clearfront: M.SHEET, fabric: M.FABRIC, bands: M.RIBS, panels: M.PEARL, cushions: M.CUSHION, lattice: M.LATTICE, leaves: M.FABRIC };

/** How many supports along the run, about `every` metres apart: where each one is (0..1). */
const bays = (run, every, ends = true) => {
  const n = Math.max(1, Math.round(run.len(8) / every));
  return Array.from({ length: n + (ends ? 1 : 0) }, (_, i) => (ends ? i / n : (i + 0.5) / n)).filter((s) => !run.corner || (s > 0.01 && s < 0.99));
};

export function buildRoof(g, clear, run, o) {
  const S = run.S;
  if (!S.cover) return;
  const rl = new Map();
  const line = (Q) => {
    if (!rl.has(Q)) rl.set(Q, roofLine(Q));
    return rl.get(Q);
  };
  const top = (t, lift = 0) => (Q, s) => {
    const p = line(Q)(t, run.corner ? null : s);
    return [p[0], p[1] + lift];
  };
  const style = S.style, D = S.dB - S.r0;
  const curved = ["barrel", "shell", "girders"].includes(style) || S.shape === "arched";
  const thick = style === "shell" ? 1.1 : style === "canopy" ? 0.05 : style === "barrel" ? 0.35 : 0.5;
  const nu = Math.max(run.seg, S.shape === "arched" && !run.corner ? 14 : 1), nv = style === "shell" ? 18 : curved ? 12 : style === "pitched" ? 20 : 4;
  const cov = style === "canopy" ? "fabric" : style === "shell" && S.covering === "sheet" ? "bands" : S.covering;
  const mat = COVER[cov] ?? M.SHEET;
  const see = cov === "clearfront" ? 0.62 : cov === "clear" ? 0 : 1; // from here to the front it's see-through
  const at = (s, t, lift) => run.at(s, top(t, lift));
  const L = run.len(S.dB * 0.5);

  if (style === "canopy") {
    // Stretched membranes, a peak to each bay, on raking masts
    const n = Math.max(1, Math.round(L / 13)), peak = Math.min(6, D * 0.3);
    const up = (s, t) => {
      const q = Math.abs(((s * n) % 1) - 0.5) * 2, r = Math.hypot(q, (t - 0.45) * 1.9);
      return peak * Math.max(0, 1 - r) ** 1.6 - 0.9 * Math.sin(Math.PI * Math.min(1, Math.abs(t - 0.5) * 2)) * 0 - (1 - q) * 0.0;
    };
    g.use(M.FABRIC, S.roofC);
    g.sheet(n * 8, 12, (s, t) => at(s, t, up(s, t)), {});
    g.use(M.STEEL, STEEL);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n, p = at(s, 0.45, peak + 1.2), b = run.at(s, (Q) => [Q.dB + 1.5, 0]);
      const f = run.at(s, (Q) => [Q.dB - 0.4, Q.top + 1]);
      g.bar(b, p, 0.32, 8, 0.2);
      [0.05, 0.95].forEach((t) => [i / n, (i + 1) / n].forEach((e) => g.bar(p, at(e, t, 0), 0.04, 4)));
      g.bar(f, p, 0.12, 6);
    }
    strip(g, run, top(1, -0.35), top(1, 0.05), 0, 1, nu);
  } else {
    // The sheet itself, its underside, and the edges
    const part = (G, m, t0, t1, colour, k) => {
      G.use(m, colour, k);
      G.sheet(nu, Math.max(1, Math.ceil(nv * (t1 - t0))), (s, t) => at(s, lerp(t0, t1, t), 0), { v0: t0 * D });
    };
    if (see > 0) {
      part(g, mat, 0, see, S.roofC, mat === M.CUSHION || mat === M.FABRIC ? 1 : 0.95);
      if (mat !== M.LATTICE) {
        g.use(mat === M.FABRIC || mat === M.CUSHION ? M.FABRIC : M.SHEET, mat === M.FABRIC || mat === M.CUSHION ? S.roofC : luma(S.roofC) > 0.5 ? tone(S.roofC, 0.8) : "#8A929B", 0.62);
        g.sheet(nu, Math.max(1, Math.ceil(nv * see)), (s, t) => at(s, (style === "shell" ? 0.36 : 0) + t * (see - (style === "shell" ? 0.36 : 0)), -thick), { v0: 0 });
      }
    }
    if (see < 1) part(clear, M.CLEAR, see, 1, "#C9DCE6", 0.32);
    const deep = style === "columns" || style === "pitched" ? 1.15 : style === "barrel" ? 0.8 : style === "shell" ? 1.0 : style === "goalpost" ? 1.7 : 1.0;
    // Front fascia, in its own colour
    const fr = (dy, dd) => (Q, s) => {
      const p = top(1)(Q, s);
      return [p[0] - dd, p[1] + dy];
    };
    g.use(M.PAINT, S.fasC);
    strip(g, run, fr(-deep, 0.05), fr(0.18, 0.05), 0, 1, nu);
    strip(g, run, fr(0.18, 0.05), fr(0.18, -0.3), 0, 1, nu);
    strip(g, run, fr(-deep, 0.05), fr(-deep, -0.3), 0, 1, nu);
    strip(g, run, fr(-deep, -0.3), fr(0.0, -0.3), 0, 1, nu);
    // Gutter along the back
    if (style !== "shell") {
      g.use(M.PAINT, S.fasC);
      strip(g, run, (Q, s) => { const p = top(0)(Q, s); return [p[0] + 0.05, p[1] - 0.8]; }, (Q, s) => { const p = top(0)(Q, s); return [p[0] + 0.05, p[1] + 0.12]; }, 0, 1, nu);
    }
    // Ends: the thickness of the roof, or a filled gable
    if (!run.corner)
      [0, 1].filter((s) => !(o.joined?.[s])).forEach((s) => {
        g.use(M.PAINT, S.fasC);
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = i / n, b = (i + 1) / n, dp = style === "shell" ? 1.1 : 0.75;
          g.quad(at(s, a, -dp), at(s, b, -dp), at(s, b, 0.1), at(s, a, 0.1));
        }
        if (style === "barrel" || style === "pitched") {
          g.use(M.SHEET, tone(S.roofC, 0.92));
          const base = Math.min(line(S)(0, s)[1], line(S)(1, s)[1]) - 0.6;
          for (let i = 0; i < n; i++) {
            const a = line(S)(i / n, s), b = line(S)((i + 1) / n, s);
            g.quad(run.at(s, () => [a[0], base]), run.at(s, () => [b[0], base]), run.at(s, () => b), run.at(s, () => a));
          }
        } else if (style !== "shell" && S.type !== "terrace" && !o.joined?.[s]) {
          // Glass screens keep the wind out
          const T = S.t[S.t.length - 1];
          clear.use(M.CLEAR, "#C4D6DF", 0.22);
          const a = Math.max(S.r0 + 1, T.d0), ya = (d) => T.y0 + ((d - T.d0) / T.rowD) * T.rise + 0.95;
          const q = (d) => line(S)((S.dB + 0.6 - d) / (S.dB + 0.6 - S.r0), s)[1] - 0.5;
          clear.quad(run.at(s, () => [a, ya(a)]), run.at(s, () => [S.dB, ya(T.dE)]), run.at(s, () => [S.dB, q(S.dB)]), run.at(s, () => [a, q(a)]));
        }
      });
  }

  const steel = () => g.use(M.STEEL, luma(S.fasC) > 0.75 ? "#EEF1F3" : S.fasC);
  const lowest = (Q, d) => {
    // the height of whatever's under the roof at depth d
    let y = 0;
    Q.t.forEach((T) => {
      if (d >= T.d0 - 0.3) y = Math.max(y, d > T.dE ? T.yE : T.y0 + Math.floor(Math.max(0, d - T.d0) / T.rowD) * T.rise);
    });
    return y;
  };
  /** A lattice girder between two lines a(i) and b(i) of points. */
  const lattice = (n, a, b, r, web = 0.06) => {
    for (let i = 0; i < n; i++) {
      g.bar(a(i), a(i + 1), r, 6);
      g.bar(b(i), b(i + 1), r, 6);
      g.bar(i % 2 ? a(i) : b(i), i % 2 ? b(i + 1) : a(i + 1), web, 4);
      g.bar(a(i), b(i), web, 4);
    }
    g.bar(a(n), b(n), web, 4);
  };

  if (style === "columns" || style === "pitched" || style === "barrel") {
    const d1 = S.r0 + (S.roof === "full" ? Math.max(3.4, D * 0.2) : 0.9);
    const tf = (S.dB + 0.6 - d1) / (S.dB + 0.6 - S.r0);
    g.use(M.STEEL, luma(S.seat) > 0.8 || luma(S.seat) < 0.12 ? "#E8EBED" : S.seat);
    const col = bays(run, style === "barrel" ? 11 : 9, false);
    col.forEach((s) => {
      const y = lowest(S, d1);
      const a = run.at(s, (Q) => [d1 + (Q.r0 - S.r0), y]), b = run.at(s, (Q, ss) => [d1 + (Q.r0 - S.r0), line(Q)(tf, run.corner ? null : ss)[1] - 0.5]);
      g.bar(a, b, 0.17, 8);
      // Brackets spreading under the roof
      [-1, 1].forEach((k) => {
        const e = 1.7 / run.len(d1);
        g.bar([lerp(a[0], b[0], 0.72), lerp(a[1], b[1], 0.72), lerp(a[2], b[2], 0.72)], run.at(Math.max(0, Math.min(1, s + k * e)), (Q, ss) => [d1, line(Q)(tf, null)[1] - 0.45]), 0.07, 5);
      });
    });
    // Rafters under the sheet
    g.use(M.STEEL, "#B9C0C7", 0.8);
    bays(run, 9, false).forEach((s) => {
      for (let i = 0; i < 6; i++) g.bar(at(s, i / 6, -0.62), at(s, (i + 1) / 6, -0.62), 0.1, 4);
    });
  }
  if (style === "cantilever") {
    // Tapered beams over the roof, anchored behind the back row
    bays(run, 9.5).forEach((s) => {
      steel();
      const w = 0.16, h = Math.max(1.0, D * 0.055);
      const n = 6, sideways = run.face(s), e = [-sideways[1] * w, 0, sideways[0] * w];
      const add = (p, k) => [p[0] + e[0] * k, p[1], p[2] + e[2] * k];
      for (let i = 0; i < n; i++) {
        const a = i / n, b = (i + 1) / n, ha = h * (1 - a) + 0.25, hb = h * (1 - b) + 0.25;
        const p = at(s, a, 0.05), q = at(s, b, 0.05), p2 = at(s, a, ha), q2 = at(s, b, hb);
        [-1, 1].forEach((k) => g.quad(add(p, k), add(q, k), add(q2, k), add(p2, k)));
        g.quad(add(p2, -1.8), add(q2, -1.8), add(q2, 1.8), add(p2, 1.8));
      }
      // the leg down the back of the stand
      const leg = (y) => run.at(s, (Q) => [Q.dB + wallOut(Q, y) + 0.45, y]), m = S.back === "straight" ? 1 : 5, pts = [];
      for (let i = 0; i <= m; i++) pts.push(leg((i / m) * (S.eave - 0.6)));
      g.pipe([...pts, at(s, 0, h + 0.25)], 0.28, 6);
    });
  }
  if (style === "truss" || style === "goalpost") {
    const h = style === "goalpost" ? Math.max(3.2, Math.min(6.5, L * 0.055)) : 2.3;
    const n = Math.max(3, Math.round(L / (style === "goalpost" ? 4.4 : 3.4)));
    steel();
    const tf = style === "goalpost" ? 0.88 : 0.96;
    const w = style === "goalpost" ? 0.10 : 0.05;
    const a = (i) => at(i / n, tf, 0.25), b = (i) => at(i / n, tf - w / 2, h), c = (i) => at(i / n, tf - w, 0.25);
    lattice(n, a, b, style === "goalpost" ? 0.2 : 0.13, 0.08);
    lattice(n, c, b, style === "goalpost" ? 0.2 : 0.13, 0.08);
    if (style === "goalpost") {
      if (!run.corner)
        [0, 1].forEach((s) => {
          // The two legs, square and latticed, standing outside the ends
          const out = (s ? 1 : -1) * (1.5 / S.L);
          [tf, tf - w].forEach((t) => g.bar(run.at(s + out, (Q) => [line(Q)(t, s)[0], 0]), at(s + out, t, h + 0.3), 0.34, 8));
          for (let k = 0; k < 7; k++) {
            const y0 = (k / 7) * S.eave, y1 = ((k + 1) / 7) * S.eave;
            g.bar(run.at(s + out, (Q) => [line(Q)(k % 2 ? tf : tf - w, s)[0], y0]), run.at(s + out, (Q) => [line(Q)(k % 2 ? tf - w : tf, s)[0], y1]), 0.1, 4);
          }
          g.bar(at(s + out, tf - w / 2, h), at(s, tf - w / 2, h), 0.2, 6);
        });
    } else
      bays(run, 9.5).forEach((s) => {
        const m = 5;
        lattice(m, (i) => at(s, (i / m) * tf, 0.2), (i) => at(s, (i / m) * (tf - w / 2), lerp(1.2, h, i / m)), 0.09, 0.05);
      });
    if (style === "truss" && !run.corner) bays(run, 21, false).forEach((s) => {
      const d1 = line(S)(0.8, s)[0];
      g.bar(run.at(s, () => [d1, lowest(S, d1)]), at(s, 0.8, -0.4), 0.2, 8);
    });
  }
  if (style === "pylons" && !run.corner) {
    const n = Math.max(2, Math.round(L / 34));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n;
      g.use(M.STEEL, "#F2F4F5");
      const H = S.eave + Math.max(11, D * 0.6);
      const foot = [-1, 1].map((k) => run.at(s + (k * 1.4) / S.L, (Q) => [Q.dB + 3.2, 0])), head = run.at(s, (Q) => [Q.dB + 1.2, H]);
      foot.forEach((f) => g.bar(f, head, 0.42, 8, 0.28));
      for (let k = 1; k < 6; k++) {
        const t = k / 6, p = foot.map((f) => [lerp(f[0], head[0], t), lerp(f[1], head[1], t), lerp(f[2], head[2], t)]);
        g.bar(p[0], p[1], 0.12, 5);
      }
      g.use(M.STEEL, "#DDE2E6");
      const w = 0.42 / n;
      [[-w, 0.94], [-w * 0.35, 0.97], [w * 0.35, 0.97], [w, 0.94], [-w * 0.6, 0.5], [w * 0.6, 0.5]].forEach(([ds, t]) => g.bar(head, at(s + ds, t, 0.2), 0.055, 5));
      [-1, 1].forEach((k) => g.bar(head, run.at(s + (k * 5) / S.L, (Q) => [Q.dB + 13, 0]), 0.07, 5));
      g.use(M.GLOW, "#FF5A48", 0.8);
      g.ball(head[0], head[1] + 0.3, head[2], 0.28, 0.28, 0.28, 6, 4);
    }
    // a stiffening beam along the front
    steel();
    const m = Math.round(L / 4);
    lattice(m, (i) => at(i / m, 0.98, 0.2), (i) => at(i / m, 0.94, 1.25), 0.1, 0.05);
  }
  if (style === "girders") {
    // Great crossing tubes, up from the ground and over the top
    steel();
    const arc = (s, t) => {
      if (t < 0.5) {
        const q = t / 0.5;
        return run.at(s, (Q) => [Q.dB + 4.6 - ease(q) * 1.6, q * (Q.eave + 2.6)]);
      }
      const q = (t - 0.5) / 0.5;
      return run.at(s, (Q, ss) => {
        const p = line(Q)(q, run.corner ? null : ss);
        return [q < 0.12 ? lerp(Q.dB + 3, p[0], q / 0.12) : p[0], p[1] + 0.5 + 2.2 * (1 - q)];
      });
    };
    const n = Math.max(2, Math.round(L / 10.5));
    for (let i = 0; i < n; i++)
      [0, 1].forEach((k) => {
        const a = (i + k) / n, b = (i + 1 - k) / n, pts = [];
        for (let j = 0; j <= 14; j++) pts.push(arc(lerp(a, b, j / 14), j / 14));
        g.pipe(pts, 0.3, 7);
      });
    for (let j = 7; j <= 14; j += 3.5) for (let i = 0; i < n * 2; i++) g.bar(arc(i / n / 2, j / 14), arc((i + 1) / n / 2, j / 14), 0.13, 5);
  }
  if (style === "shell") {
    // Slim ribs showing under the edge
    g.use(M.STEEL, "#C5CCD2", 0.8);
    bays(run, 9).forEach((s) => {
      for (let i = 0; i < 7; i++) g.bar(at(s, 0.44 + (i / 7) * 0.56, -1.35 + 0.3 * (i / 7)), at(s, 0.44 + ((i + 1) / 7) * 0.56, -1.35 + 0.3 * ((i + 1) / 7)), 0.13, 5);
    });
  }

  // Lights and lettering along the front
  const fr = (t, dy, dd = 0) => (Q, s) => {
    const p = line(Q)(t, run.corner ? null : s);
    return [p[0] + dd, p[1] + dy];
  };
  if (S.roofLights) {
    const n = Math.max(4, Math.round(L / 3.2));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n, h = 0.95 / L;
      g.use(M.STEEL, "#30363D");
      const q = (ds, dy, dd) => run.at(s + ds, fr(1, dy, dd));
      g.quad(q(-h * 1.1, 0.2, -0.1), q(h * 1.1, 0.2, -0.1), q(h * 1.1, 1.35, 0.25), q(-h * 1.1, 1.35, 0.25));
      g.use(M.GLOW, "#F4F8FF", 1);
      g.quad(q(-h, 0.28, -0.18), q(h, 0.28, -0.18), q(h, 1.25, 0.16), q(-h, 1.25, 0.16));
      if (i % 3 === 1) o.lamp(q(0, 0.8, -0.3), 5.5);
    }
  }
  if (S.litRoof) {
    g.use(M.GLOW, S.fasC && luma(S.fasC) > 0.15 ? S.fasC : "#FFFFFF", 0.8);
    strip(g, run, fr(1, -0.42, -0.12), fr(1, 0.05, -0.12), 0, 1, nu);
  }
  if (S.flags || o.flagsOn) {
    const n = Math.max(3, Math.round(L / 9));
    for (let i = 0; i <= n; i++) if (!run.corner || (i > 0 && i < n)) o.flag(run.at(i / n, fr(style === "shell" ? 0.5 : 0.02, 0.2)), i % 2 ? o.home[1] || "#FFFFFF" : o.home[0], 5.2);
  }
  if (!run.corner && S.sign && S.type !== "rail") {
    // The club's name along the fascia, bending with it
    const h = style === "goalpost" ? 1.25 : 0.85;
    g.use(M.TEXT, readable(o.home[0], S.fasC));
    putTextAlong(g, fitName(o.name, S.L * 0.5, h), alongRun(run, fr(1, style === "goalpost" ? -0.75 : -0.48, -0.1)), h, S.L * 0.6);
  }
}
