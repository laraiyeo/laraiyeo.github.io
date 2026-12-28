/**
 * facade.js — the outside of the stands: brick with piers and arched windows,
 * concrete frames, ribbed cladding, glass, stone and fins; how the back leans;
 * a second skin over it; the way in and up; the club's name on the wall.
 */
import { M } from "./materials";
import { luma, mixC, tone } from "./geo";
import { band, strip } from "./bowl";
import { putText, putTextAlong, fitName, lineWidth } from "./glyphs";
import { alongRun, readable } from "./spec";

const lerp = (a, b, t) => a + (b - a) * t;

/** How far the wall stands out from the back of the stand at height y. */
export function wallOut(S, y) {
  const q = Math.max(0, Math.min(1, y / Math.max(4, S.eave)));
  if (S.back === "leaning") return 0.5 + 4.2 * q;
  if (S.back === "stepped") return q < 0.42 ? 5 : 0.3;
  if (S.back === "curved") return 0.4 + 3.4 * Math.sin(Math.PI * Math.min(1, q * 0.95 + 0.05));
  return 0.3;
}
/** Work in the plane of the wall: x rightwards as seen from outside, z out of it. */
export function onWall(g, run, s, y, out, fn) {
  const f = run.face(s), p = run.at(s, (Q) => [Q.dB + wallOut(Q, y) + out, y]);
  g.at(p[0], p[1], p[2], Math.atan2(-f[0], -f[1]), fn);
}
/** A window or doorway on the wall: w × h, standing on y = 0; arched tops if asked. */
function opening(q, w, h, o = {}) {
  const r = w / 2, n = 8;
  const face = (dw, z) => {
    const R = r + dw, H = h + dw * 0.6;
    q.quad([-R, -dw * 0.4, z], [R, -dw * 0.4, z], [R, o.arch ? H - r : H, z], [-R, o.arch ? H - r : H, z], { w: 1, h: 1 });
    if (o.arch)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI;
        q.tri([0, H - r, z], [Math.cos(a) * R, H - r + Math.sin(a) * R, z], [Math.cos(b) * R, H - r + Math.sin(b) * R, z], [0, 0, 1]);
      }
  };
  if (o.frame) {
    q.use(M.PAINT, o.frame, 0.95);
    face(0.2, 0.03);
  }
  q.use(o.mat ?? M.WINDOW, o.color || "#4C5A66", o.k ?? 1);
  face(0, 0.06);
  if (o.bars) {
    q.use(M.PAINT, o.frame || "#E8E6E0");
    q.box(-0.04, 0, 0.06, 0.04, h, 0.1);
    q.box(-r, h * 0.5 - 0.04, 0.06, r, h * 0.5 + 0.04, 0.1);
  }
}

export function buildFacade(g, clear, run, o) {
  const S = run.S;
  if (S.type === "rail") return;
  const shell = S.cover && S.style === "shell";
  const Y = S.eave - (S.cover ? 0.25 : 0), top = (Q) => Q.eave - (Q.cover ? 0.25 : 0);
  const at = (y, dd = 0) => (Q) => [Q.dB + wallOut(Q, y * (Q.eave / S.eave)) + dd, y * (top(Q) / Y)];
  const L = run.len(S.dB);
  const floors = Math.max(1, Math.round(Y / 4.1)), fh = Y / floors;
  const nb = Math.max(2, Math.round(L / 6.6)), inB = (i) => (i + 0.5) / nb;
  const wall = S.wall, C = S.wallC;
  const lowWall = S.base && S.base !== wall ? S.base : null;
  const seg = Math.max(run.seg, 1);
  const lines = S.back === "straight" ? floors : floors * 2;

  // The skin of the wall, floor by floor
  const MAT = { brick: M.BRICK, concrete: M.CONCRETE, steel: M.SHEET, glass: M.GLAZE, stone: M.STONE, fins: M.GLAZE };
  const HEX = { brick: "#96543F", concrete: "#A3A6A8", steel: "#5B6B80", glass: "#5E8093", stone: "#C2B49A", fins: "#C9CED4" };
  for (let i = 0; i < lines; i++) {
    const y0 = (i / lines) * Y, y1 = ((i + 1) / lines) * Y;
    const m = lowWall && y1 <= fh * 1.05 ? lowWall : wall;
    const c = m === wall ? (m === "fins" ? "#5E8093" : C) : HEX[m];
    if (S.back === "stepped" && y0 < Y * 0.42 && y1 > Y * 0.42) {
      const ym = Y * 0.42 - 0.01;
      g.use(MAT[m], c);
      strip(g, run, at(y0), at(ym), 0, 1, seg, { v0: y0, d: S.dB });
      strip(g, run, at(ym + 0.05), at(y1), 0, 1, seg, { v0: ym, d: S.dB });
      g.use(M.PAVE, "#B9BABA");
      strip(g, run, at(ym), at(ym + 0.05), 0, 1, seg);
      clear.use(M.CLEAR, "#C9DCE6", 0.25);
      strip(clear, run, at(ym, -0.1), (Q) => { const p = at(ym, -0.1)(Q); return [p[0], p[1] + 1.1]; }, 0, 1, seg);
      continue;
    }
    g.use(MAT[m], c, m === "brick" || m === "stone" || m === "concrete" ? 0.96 : 1);
    const lines2 = [at(y0), at(y1)];
    strip(g, run, lines2[0], lines2[1], 0, 1, seg, { v0: y0, d: S.dB, k4: i === 0 && MAT[m] !== M.GLAZE ? [190, 190, 250, 250] : undefined });
  }
  const at2 = (s, y, dd) => run.at(s, at(y, dd));

  if (wall === "brick" || wall === "stone") {
    const trim = wall === "brick" ? "#D9CFBC" : "#E2D8C2";
    const c2 = wall === "brick" ? tone(C, 0.92) : tone(C, 0.97);
    // Piers between the bays, a plinth, a string course and a cornice
    for (let i = 0; i <= nb; i++) {
      if (run.corner && (i === 0 || i === nb)) continue;
      onWall(g, run, i / nb, 0, 0, (q) => {
        if (S.back === "leaning" || S.back === "curved") return;
        q.use(MAT[wall], c2);
        const h = S.back === "stepped" ? Y * 0.42 : Y;
        q.box(-0.45, 0, -0.2, 0.45, h - 0.3, 0.38, { top: true });
        q.use(M.STONE, trim);
        q.box(-0.55, h - 0.32, -0.2, 0.55, h, 0.5);
        q.box(-0.52, 0, -0.2, 0.52, 0.5, 0.48);
      });
    }
    g.use(M.STONE, trim);
    [[0, 0.4, 0.1], [fh, 0.22, 0.08], [Y - 0.45, 0.45, 0.3]].forEach(([y, h, out]) => (S.back === "straight" || y === 0) && band(g, run, at(y, out), (Q) => { const p = at(y, out)(Q); return [p[0], p[1] + h]; }, -out - 0.1, 0, 1, { d: S.dB, under: y > 0 }));
    for (let i = 0; i < nb; i++) {
      for (let f = 0; f < floors; f++) {
        const gate = f === 0 && i % 3 === 1;
        if (S.back === "stepped" && f * fh > Y * 0.42 - 3) if (f * fh < Y * 0.42 + 1) continue;
        onWall(g, run, inB(i), f * fh, 0, (q) => {
          if (f === 0)
            gate
              ? opening(q, 3.0, 3.1, { arch: wall === "stone", frame: trim, mat: M.PAINT, color: "#20262C", k: 0.7 })
              : [-1.4, 1.4].forEach((x) => q.at(x, 1.1, 0, 0, (w) => opening(w, 1.25, 1.7, { frame: trim, bars: true })));
          else [-1.5, 1.5].forEach((x) => q.at(x, 0.9, 0, 0, (w) => opening(w, 1.35, 2.3, { arch: true, frame: trim, bars: true })));
          if (gate) {
            // a lamp and sign over the turnstiles
            q.use(M.PAINT, S.seat);
            q.box(-1.6, 3.35, 0.04, 1.6, 3.85, 0.16);
            q.use(M.TEXT, readable(o.home[1] || "#FFFFFF", S.seat));
            putText(q, `GATE ${String.fromCharCode(65 + ((i + S.side.length * 3) % 20))}`, [0, 3.6, 0.18], [1, 0, 0], [0, 1, 0], 0.34, 2.8);
          }
        });
      }
    }
  } else if (wall === "concrete") {
    // A frame of columns and beams with dark glass set back between
    for (let i = 0; i < nb; i++)
      for (let f = 0; f < floors; f++) {
        if (S.back === "stepped" && Math.abs(f * fh - Y * 0.42) < fh) continue;
        const gate = f === 0 && i % 3 === 1, w = gate ? Math.min(4.2, L / nb - 1.1) : L / nb - 1.1, e = w / 2 / L;
        const a = f * fh + (gate ? 0 : f ? 0.9 : 0.4), b = gate ? 3 : (f + 1) * fh - 0.75;
        if (gate) g.use(M.PAINT, "#1D2227", 0.7);
        else g.use(M.GLAZE, f === 0 ? "#3E4B55" : "#4A5B66");
        g.quad(at2(inB(i) - e, a, 0.06), at2(inB(i) + e, a, 0.06), at2(inB(i) + e, b, 0.06), at2(inB(i) - e, b, 0.06), { v0: f * 3.6 + 0.6, h: 2.6, u0: i * 6.4, w });
      }
    g.use(M.CONCRETE, tone(C, 1.06));
    for (let f = 1; f <= floors; f++) band(g, run, at(f * fh - 0.7, 0.35), at(f * fh - 0.05, 0.35), -0.5, 0, 1, { d: S.dB, under: true });
    for (let i = 0; i <= nb; i++) {
      const s = i / nb;
      if (run.corner && (i === 0 || i === nb)) continue;
      for (let f = 0; f < floors; f++) {
        const a = at2(s, f * fh, 0.35), b = at2(s, (f + 1) * fh - 0.02, 0.35);
        g.use(M.CONCRETE, tone(C, 1.02));
        const fc = run.face(s), e = [-fc[1] * 0.42, 0, fc[0] * 0.42], z = [fc[0] * 0.5, 0, fc[1] * 0.5];
        const p = (v, k, w) => [v[0] + e[0] * k + z[0] * w, v[1], v[2] + e[2] * k + z[2] * w];
        g.quad(p(a, -1, -0.3), p(a, 1, -0.3), p(b, 1, -0.3), p(b, -1, -0.3));
        [-1, 1].forEach((k) => g.quad(p(a, k, -0.3), p(a, k, 1), p(b, k, 1), p(b, k, -0.3)));
      }
    }
  } else if (wall === "steel") {
    // Cladding over a solid base, a ribbon of windows and a stripe in the club's colour
    g.use(M.CONCRETE, "#9A9DA0");
    if (!lowWall) band(g, run, at(0, 0.14), at(Math.min(3.2, fh * 0.8), 0.14), -0.2, 0, 1, { d: S.dB });
    if (floors > 1) {
      g.use(M.GLAZE, "#3F4E5A");
      strip(g, run, at(fh * 1.2, 0.06), at(fh * 1.2 + 1.5, 0.06), 0, 1, seg, { v0: 1, d: S.dB });
    }
    g.use(M.PAINT, S.seat);
    strip(g, run, at(Y - 2.1, 0.07), at(Y - 1.0, 0.07), 0, 1, seg, { d: S.dB });
    for (let i = 0; i < nb; i++) {
      onWall(g, run, inB(i), 0, 0.14, (q) => {
        if (i % 3 === 1) opening(q, 3.2, 2.7, { mat: M.PAINT, color: "#1D2227", k: 0.7, frame: S.seat });
      });
      if (S.back !== "straight") continue;
      onWall(g, run, i / nb, 0, 0, (q) => {
        if (run.corner && i === 0) return;
        q.use(M.STEEL, tone(C, 1.25));
        q.box(-0.12, 0, 0, 0.12, Y, 0.3);
      });
    }
  } else {
    // Glass, with slim fins in front of it if asked
    const deep = wall === "fins" ? 0.85 : 0.22, every = wall === "fins" ? 1.5 : 3.2;
    const n = Math.max(3, Math.round(L / every));
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      if (run.corner && (i === 0 || i === n)) continue;
      g.use(wall === "fins" ? M.PAINT : M.STEEL, wall === "fins" ? (o.home[1] && i % 7 === 3 ? S.seat : C) : "#D9DEE2");
      const wave = wall === "fins" ? 0.45 * Math.sin(i * 0.35) : 0;
      for (let f = 0; f < lines; f++) {
        const y0 = (f / lines) * Y + (f === 0 && wall === "fins" ? 3 : 0), y1 = ((f + 1) / lines) * Y - 0.02;
        if (S.back === "stepped" && y0 < Y * 0.42 && y1 > Y * 0.42) continue;
        const a = at2(s, y0, 0), b = at2(s, y1, 0), c = at2(s, y0, deep + wave), d = at2(s, y1, deep + wave);
        const fc = run.face(s), e = [-fc[1] * 0.07, 0, fc[0] * 0.07], p = (v, k) => [v[0] + e[0] * k, v[1], v[2] + e[2] * k];
        [-1, 1].forEach((k) => g.quad(p(a, k), p(c, k), p(d, k), p(b, k)));
        g.quad(p(c, -1), p(c, 1), p(d, 1), p(d, -1));
      }
    }
    g.use(M.PAINT, "#E4E7E9");
    for (let f = 1; f < floors; f++) if (S.back !== "stepped" || Math.abs(f * fh - Y * 0.42) > 1.5) band(g, run, at(f * fh - 0.22, 0.12), at(f * fh, 0.12), -0.2, 0, 1, { d: S.dB, under: true });
    for (let i = 0; i < nb; i += 3) onWall(g, run, inB(i), 0, 0.03, (q) => opening(q, 3.4, 3, { mat: M.PAINT, color: "#151A1F", k: 0.6, frame: "#E4E7E9" }));
  }

  // The rail round the top of an open stand
  if (!S.cover) {
    g.use(M.CONCRETE, tone(C, 0.9));
    band(g, run, (Q) => [Q.dB + wallOut(Q, Q.eave) - 0.05, Q.eave - 1.2], (Q) => [Q.dB + wallOut(Q, Q.eave) - 0.05, Q.eave + 0.05], -0.35, 0, 1, {});
    g.use(M.STEP, "#9DA0A1");
    strip(g, run, (Q) => [Q.t[Q.t.length - 1].back, Q.top], (Q) => [Q.dB + wallOut(Q, Q.eave), Q.top], 0, 1, seg);
  } else if (!shell) {
    // Shut the gap between the top of the wall and the roof
    g.use(M.PAINT, "#3A424B");
    strip(g, run, (Q) => [Q.dB + wallOut(Q, Q.eave), Q.eave - 0.3], (Q) => [Q.dB + 0.6, Q.eave + (Q.style === "canopy" ? 0.7 : 0.1)], 0, 1, seg);
  }

  outerSkin(g, run, o, at, Y, L, seg);
  if (!run.corner) {
    accessWays(g, clear, run, o, Y);
    entrance(g, clear, run, o, Y);
    nameOnBack(g, run, o, Y);
  }
  if (S.strip) {
    g.use(M.GLOW, S.seat, 1);
    [0.34, 0.68, 0.985].forEach((k) => strip(g, run, at(Y * k - 0.14, 0.5), at(Y * k + 0.14, 0.5), 0, 1, seg));
  }
}

/** A second skin hung in front of the wall, from first-floor height to the eaves. */
function outerSkin(g, run, o, at, Y, L, seg) {
  const S = run.S;
  if (S.outer === "none" || !S.outer) return;
  const y0 = Math.min(4.2, Y * 0.3), out = 2.2;
  const bulge = (t) => Math.sin(Math.PI * t) * 1.8 + 0.4 * t;
  const face = (s, t) => run.at(s, (Q) => {
    const y = lerp(y0, Y + 0.9, t), p = at(Math.min(Y, y))(Q);
    return [p[0] + out + bulge(t), p[1] + Math.max(0, y - Y)];
  });
  const n = Math.max(seg, Math.round(L / 8));
  const per = S.outer === "pearl" ? 2.2 : S.outer === "cushions" ? 6 : 5.4 / 0.9, UL = Math.max(1, Math.round(L / per)) * per; // whole cushions, so runs join
  if (S.outer === "colonnade") {
    const m = Math.max(4, Math.round(L / 4.6));
    for (let i = 0; i <= m; i++) {
      if (run.corner && (i === 0 || i === m)) continue;
      g.use(M.STONE, S.outerC);
      const a = run.at(i / m, (Q) => [at(0)(Q)[0] + 3, 0]), b = run.at(i / m, (Q) => [at(0)(Q)[0] + 3, Y * 0.92]);
      const f = run.face(i / m), e = [-f[1], f[0]];
      const w0 = 0.75, w1 = 0.45, dp = 1.0;
      const p = (v, k, z, w) => [v[0] + e[0] * k * w - f[0] * z, v[1], v[2] + e[1] * k * w - f[1] * z];
      [[-1, 0], [1, 0]].forEach(([k]) => g.quad(p(a, k, 0, w0), p(a, k, dp * 1.4, w0), p(b, k, dp, w1), p(b, k, 0, w1)));
      g.quad(p(a, -1, dp * 1.4, w0), p(a, 1, dp * 1.4, w0), p(b, 1, dp, w1), p(b, -1, dp, w1));
      g.quad(p(a, -1, 0, w0), p(a, 1, 0, w0), p(b, 1, 0, w1), p(b, -1, 0, w1));
    }
    g.use(M.STONE, S.outerC);
    band(g, run, (Q) => [at(0)(Q)[0] + 4.3, Y * 0.92], (Q) => [at(0)(Q)[0] + 4.3, Y * 0.92 + 1.6], -3.6, 0, 1, { under: true });
    return;
  }
  g.use({ cushions: M.CUSHION, lattice: M.LATTICE, pearl: M.PEARL }[S.outer] ?? M.CUSHION, S.outerC, 1);
  g.sheet(n, 10, face, { uv: (s, t) => [s * UL, t * (Y + 1.5 - y0)] });
  // Its lower and upper edges, and the arms that hold it off
  g.use(M.STEEL, "#E3E7EA");
  for (let i = 0; i < n; i++) {
    g.bar(face(i / n, 0), face((i + 1) / n, 0), 0.14, 5);
    g.bar(face(i / n, 1), face((i + 1) / n, 1), 0.14, 5);
  }
  const m = Math.max(2, Math.round(L / 9));
  for (let i = 0; i <= m; i++) [0.05, 0.6].forEach((t) => g.bar(run.at(i / m, at(lerp(y0, Y, t))), face(i / m, t), 0.09, 4));
}

/** How people get up to the top: stair towers or ramps at the ends, or open flights down the back. */
function accessWays(g, clear, run, o, Y) {
  const S = run.S;
  const up = S.t.length > 1 ? S.t[S.t.length - 1].y0 + 1 : S.top * 0.7;
  if (S.access === "ramps") {
    [0.04, 0.96].forEach((s) =>
      onWall(g, run, s, 0, 6.6, (q) => {
        const H = Math.max(8, Math.min(Y, up + 3)), R = 5.4, turns = Math.max(2, Math.round(H / 3.6));
        q.use(M.CONCRETE, "#B4B7B8");
        q.cyl(0, 0, 0, H + 1.5, 1.5, 1.5, 16);
        const n = turns * 18;
        const p = (i, r, dy) => {
          const a = (i / 18) * Math.PI * 2;
          return [Math.cos(a) * r, (i / n) * H + dy, Math.sin(a) * r];
        };
        for (let i = 0; i < n; i++) {
          q.use(M.STEP, "#BDBFBF");
          q.quad(p(i, 1.5, 0), p(i, R, 0), p(i + 1, R, 0), p(i + 1, 1.5, 0));
          q.use(M.CONCRETE, "#CFD2D2");
          q.quad(p(i, R, -0.5), p(i + 1, R, -0.5), p(i + 1, R, 1.1), p(i, R, 1.1));
          q.quad(p(i, 1.5, -0.4), p(i, R, -0.5), p(i + 1, R, -0.5), p(i + 1, 1.5, -0.4));
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          q.use(M.CONCRETE, "#C4C7C7");
          q.cyl(Math.cos(a) * (R + 0.35), Math.sin(a) * (R + 0.35), 0, H + 1.2, 0.4, 0.4, 8);
        }
        q.use(M.PAINT, S.seat);
        q.cyl(0, 0, H + 1.2, H + 2.0, R + 0.8, R + 0.8, 28);
      })
    );
  } else if (S.access === "stairs") {
    [0.03, 0.97].forEach((s) =>
      onWall(g, run, s, 0, 3.1, (q) => {
        const H = Y + 2.2;
        q.use(S.wall === "brick" ? M.BRICK : S.wall === "stone" ? M.STONE : M.CONCRETE, S.wall === "brick" || S.wall === "stone" ? S.wallC : "#A8ABAD");
        q.box(-3.4, 0, -3.2, 3.4, H, 2.8);
        q.use(M.GLAZE, "#6E8796");
        q.quad([-1.6, 3.4, 2.86], [1.6, 3.4, 2.86], [1.6, H - 1.2, 2.86], [-1.6, H - 1.2, 2.86]);
        q.use(M.PAINT, S.seat);
        q.box(-3.6, H, -3.3, 3.6, H + 0.6, 3.0);
        q.use(M.PAINT, "#1D2227", 0.7);
        q.quad([-1.4, 0, 2.86], [1.4, 0, 2.86], [1.4, 2.8, 2.86], [-1.4, 2.8, 2.86]);
      })
    );
  } else if (S.access === "steps") {
    const n = Math.max(2, Math.round(S.L / 26));
    for (let i = 0; i < n; i++)
      onWall(g, run, (i + 0.5) / n + 0.02, 0, 0.4, (q) => {
        const h = Math.min(up, Y * 0.55), run2 = h * 1.6;
        const m = Math.round(h / 0.34);
        q.use(M.STEP, "#C2C4C3");
        for (let k = 0; k < m; k++) {
          const x = -run2 / 2 + (k / m) * run2;
          q.box(x, k ? (k / m) * h - 0.35 : 0, 0.1, x + run2 / m + 0.02, ((k + 1) / m) * h, 2.6);
        }
        q.box(run2 / 2, h - 0.35, 0.1, run2 / 2 + 3, h, 2.6);
        q.use(M.STEEL, S.seat);
        [2.6, 0.12].forEach((z) => {
          q.bar([-run2 / 2, 1, z], [run2 / 2, h + 1, z], 0.05, 5);
          for (let k = 0; k <= 8; k++) q.bar([lerp(-run2 / 2, run2 / 2, k / 8), (k / 8) * h, z], [lerp(-run2 / 2, run2 / 2, k / 8), (k / 8) * h + 1, z], 0.035, 4);
        });
        [0.4, 0.98].forEach((k) => q.box(-run2 / 2 + k * run2 - 0.2, 0, 1.1, -run2 / 2 + k * run2 + 0.2, k * h - 0.3, 1.6));
      });
  }
}

/** The front door. */
function entrance(g, clear, run, o, Y) {
  const S = run.S;
  if (S.entrance === "hall")
    onWall(g, run, 0.5, 0, 0, (q) => {
      const w = 11, h = Math.min(Y * 0.8, 11), d = 5;
      q.use(M.STONE, "#D8CCB4");
      q.box(-w, 0, -1.8, w, h, d - 2.2); // (into the wall: a curved one falls away at the sides)
      q.use(M.STEP, "#CFC8BA");
      for (let i = 0; i < 4; i++) q.box(-w * 0.8 - (3 - i) * 0.5, i * 0.18, 0, w * 0.8 + (3 - i) * 0.5, (i + 1) * 0.18, d + 2.2 - i * 0.5);
      q.use(M.STONE, "#E6DCC6");
      for (let i = 0; i < 6; i++) {
        const x = lerp(-w * 0.72, w * 0.72, i / 5);
        q.cyl(x, d, 0.72, h - 0.8, 0.55, 0.46, 14, { top: false });
        q.box(x - 0.75, h - 0.8, d - 0.75, x + 0.75, h - 0.4, d + 0.75);
        q.box(x - 0.75, 0.7, d - 0.75, x + 0.75, 1.0, d + 0.75);
      }
      q.box(-w * 0.82, h - 0.4, 2.4, w * 0.82, h + 1.1, d + 0.9, { bottom: true });
      q.slab([[-w * 0.88, h + 1.1, d + 1.0], [w * 0.88, h + 1.1, d + 1.0], [0, h + 4.2, d + 1.0]], [0, 0, -d + 1.5], { convex: true });
      q.use(M.PAINT, "#2A3036", 0.7);
      [-1, 0, 1].forEach((k) => q.quad([k * 4.2 - 1.2, 0.72, d - 2.15], [k * 4.2 + 1.2, 0.72, d - 2.15], [k * 4.2 + 1.2, 4.4, d - 2.15], [k * 4.2 - 1.2, 4.4, d - 2.15]));
      q.use(M.TEXT, "#4A4032");
      putText(q, fitName(o.name, w * 1.4, 0.85), [0, h + 0.35, d + 0.93], [1, 0, 0], [0, 1, 0], 0.85, w * 1.5);
      shield(q, 0, h + 2.4, d + 1.04, 1.1, o);
    });
  if (S.entrance === "atrium") {
    onWall(g, run, 0.5, 0, 0, (q) => {
      const w = 13, h = Math.min(Y * 0.92, 17), d = 6.5;
      const p = (s) => {
        const a = lerp(-1, 1, s);
        return [a * w, (1 - a * a) * d * 0.55 + d * 0.45];
      };
      q.use(M.GLAZE, "#6A8CA0");
      q.sheet(18, 1, (s, t) => [p(s)[0], t * h, p(s)[1]], { uv: (s, t) => [s * w * 2.15, t * h] });
      [0, 1].forEach((s) => q.quad([p(s)[0], 0, -1.8], [p(s)[0], 0, p(s)[1]], [p(s)[0], h, p(s)[1]], [p(s)[0], h, -1.8]));
      // A thin canopy oversailing it, on a sweep of slim columns
      q.use(M.PAINT, "#EDF0F2");
      const lid = (s, k) => [lerp(-1, 1, s) * (w + 2.4 * k), (1 - lerp(-1, 1, s) ** 2) * (d * 0.55 + 2.4 * k) + d * 0.45 + k * 1.2];
      for (let i = 0; i < 18; i++) {
        const a = lid(i / 18, 1), b = lid((i + 1) / 18, 1);
        [h + 0.02, h + 0.7].forEach((y) => q.quad([a[0], y, -1.8], [b[0], y, -1.8], [b[0], y, b[1]], [a[0], y, a[1]]));
        q.quad([a[0], h, a[1]], [b[0], h, b[1]], [b[0], h + 0.7, b[1]], [a[0], h + 0.7, a[1]]);
        const c = lid(i / 18, 0.35), e = lid((i + 1) / 18, 0.35);
        q.quad([c[0], 3.3, c[1]], [e[0], 3.3, e[1]], [e[0], 3.6, e[1]], [c[0], 3.6, c[1]]);
      }
      for (let i = 1; i < 6; i++) {
        const c = lid(i / 6, 0.7);
        q.use(M.STEEL, "#E3E7EA");
        q.bar([c[0], 0, c[1]], [c[0], h, c[1]], 0.16, 8);
      }
      q.use(M.PAINT, "#14181C", 0.6);
      q.quad([-2.6, 0, d + 0.06], [2.6, 0, d + 0.06], [2.6, 3.1, d + 0.06], [-2.6, 3.1, d + 0.06]);
      shield(q, 0, h * 0.66, d + 0.2, Math.min(2.6, h * 0.17), o);
    });
  }
}

/** The club's shield, made of its colours. */
export function shield(q, x, y, z, r, o) {
  const out = [], n = 10;
  out.push([-0.8, 0.95], [0.8, 0.95]);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    out.push([Math.cos(a) * 0.8, 0.05 - Math.sin(a) * 1.05]);
  }
  const face = (k, zz, c) => {
    q.use(M.PAINT, c);
    for (let i = 1; i < out.length - 1; i++) q.tri([out[0][0] * k * r + x, out[0][1] * k * r + y, zz], [out[i][0] * k * r + x, out[i][1] * k * r + y, zz], [out[i + 1][0] * k * r + x, out[i + 1][1] * k * r + y, zz], [0, 0, 1]);
  };
  const b = o.home[1] || "#FFFFFF";
  face(1.12, z, b);
  face(0.94, z + 0.04, o.home[0]);
  q.use(M.PAINT, mixC(o.home[0], "#000000", 0.25));
  q.quad([x - 0.72 * r, y + 0.02 * r, z + 0.07], [x + 0.72 * r, y + 0.02 * r, z + 0.07], [x + 0.72 * r, y + 0.34 * r, z + 0.07], [x - 0.72 * r, y + 0.34 * r, z + 0.07]);
  q.use(M.TEXT, readable(b, o.home[0]));
  const ini = String(o.name || "FC").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 3).toUpperCase() || "FC";
  putText(q, ini, [x, y - 0.32 * r, z + 0.08], [1, 0, 0], [0, 1, 0], r * 0.55, r * 1.1);
}

function nameOnBack(g, run, o, Y) {
  const S = run.S;
  if (!S.backName && !S.backCrest) return;
  const y = S.entrance !== "none" ? Y * 0.94 : Y * 0.78;
  const skin = S.outer !== "none" && S.outer !== "colonnade";
  const out = skin ? 4.6 : S.wall === "fins" ? 1.45 : 0.7;
  const bg = skin ? S.outerC : S.wall === "glass" || S.wall === "fins" ? "#33414C" : S.wallC;
  if (S.backName && S.bow) {
    // On a curved wall the plate and its letters go round with it
    const h = Math.min(3.4, Math.max(1.3, Y * 0.15)), max = S.L * 0.62, t = fitName(o.name, max, h), plate = !skin && S.wall !== "glass";
    const dark = luma(S.seat) > 0.8 ? "#1B2230" : S.seat, half = (Math.min(max, lineWidth(t) * h) + 2) / 2 / S.L;
    const f = (dy, dd) => (Q) => [Q.dB + wallOut(Q, y) + out + dd, y + dy];
    if (plate) {
      g.use(M.PAINT, dark);
      band(g, run, f(-h * 0.8, -0.06), f(h * 0.8, -0.06), 0.1 - out, 0.5 - half, 0.5 + half, { under: true });
    }
    g.use(M.TEXT, plate ? readable(o.home[1] || "#FFFFFF", dark) : readable(o.home[0], bg));
    putTextAlong(g, t, alongRun(run, f(0, 0), 0.5, -1), h, max);
  } else if (S.backName)
    onWall(g, run, 0.5, y, out, (q) => {
      const h = Math.min(3.4, Math.max(1.3, Y * 0.15)), t = fitName(o.name, S.L * 0.62, h);
      if (!skin && S.wall !== "glass") {
        const w = Math.min(S.L * 0.62, lineWidth(t) * h) + 2;
        q.use(M.PAINT, luma(S.seat) > 0.8 ? "#1B2230" : S.seat);
        q.box(-w / 2, -h * 0.8, -out + 0.1, w / 2, h * 0.8, -0.06);
        q.use(M.TEXT, readable(o.home[1] || "#FFFFFF", luma(S.seat) > 0.8 ? "#1B2230" : S.seat));
      } else q.use(M.TEXT, readable(o.home[0], bg));
      putText(q, t, [0, 0, 0], [1, 0, 0], [0, 1, 0], h, S.L * 0.62);
    });
  if (S.backCrest) [0.16, 0.84].forEach((s) => onWall(g, run, s, S.back === "curved" ? Y * 0.58 : y - 0.5, out + (S.back === "leaning" || S.back === "curved" ? 0.9 : 0), (q) => shield(q, 0, 0, 0, Math.min(4, Y * 0.17), o)));
}
