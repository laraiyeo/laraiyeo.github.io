/**
 * glyphs.js — the lettering on stands, signs, boards and shirts.
 *
 * Every letter is a few pen strokes (drawn for this game, no font file). At
 * start-up they become one small texture of distances to the strokes, which
 * stays sharp at any size and any weight.
 */
const H = 10; // cap height in pen units
const R = 2.4; // rounding of a bent stroke
// [width, …strokes]; a stroke is [rounding, x, y, x, y, …]; "o" closes it
const G = {
  A: [6.6, [0, 0, 0, 3.3, 10, 6.6, 0], [0, 1.15, 3.2, 5.45, 3.2]],
  B: [6, [R, 0, 5.2, 5.6, 5.2, 5.6, 10, 0, 10], [0, 0, 10, 0, 0], [R, 0, 0, 6, 0, 6, 5.2, 0, 5.2]],
  C: [5.8, [R + 0.4, 5.8, 7.2, 5.8, 10, 0, 10, 0, 0, 5.8, 0, 5.8, 2.8]],
  D: [6, [3, 0, 0, 6, 0, 6, 10, 0, 10], [0, 0, 0, 0, 10]],
  E: [5.2, [0, 5.2, 10, 0, 10, 0, 0, 5.2, 0], [0, 0, 5.2, 4.5, 5.2]],
  F: [5, [0, 5, 10, 0, 10, 0, 0], [0, 0, 5, 4.3, 5]],
  G: [6, [R + 0.4, 5.9, 7.4, 5.9, 10, 0, 10, 0, 0, 6, 0, 6, 4.6], [0, 6, 4.6, 3.4, 4.6]],
  H: [6, [0, 0, 0, 0, 10], [0, 6, 0, 6, 10], [0, 0, 5.1, 6, 5.1]],
  I: [0.01, [0, 0, 0, 0, 10]],
  J: [4.6, [R, 0, 2.6, 0, 0, 4.6, 0, 4.6, 10]],
  K: [5.8, [0, 0, 0, 0, 10], [0, 5.6, 10, 0.3, 4.4], [0, 2.2, 6.1, 5.8, 0]],
  L: [4.8, [0, 0, 10, 0, 0, 4.8, 0]],
  M: [7.6, [0, 0, 0, 0, 10, 3.8, 3.4, 7.6, 10, 7.6, 0]],
  N: [6.2, [0, 0, 0, 0, 10, 6.2, 0, 6.2, 10]],
  O: [6, "o", [2.9, 0, 0, 6, 0, 6, 10, 0, 10]],
  P: [5.8, [0, 0, 0, 0, 10], [R, 0, 10, 5.8, 10, 5.8, 4.4, 0, 4.4]],
  Q: [6, "o", [2.9, 0, 0, 6, 0, 6, 10, 0, 10], [0, 3.6, 2.6, 6.4, -0.6]],
  R: [6, [0, 0, 0, 0, 10], [R, 0, 10, 5.8, 10, 5.8, 4.7, 0, 4.7], [0, 3.2, 4.7, 6, 0]],
  S: [5.8, [2.3, 5.6, 7.6, 5.6, 10, 0.1, 10, 0.1, 5.2, 5.8, 5.2, 5.8, 0, 0, 0, 0, 2.4]],
  T: [6.2, [0, 0, 10, 6.2, 10], [0, 3.1, 10, 3.1, 0]],
  U: [6, [2.9, 0, 10, 0, 0, 6, 0, 6, 10]],
  V: [6.6, [0, 0, 10, 3.3, 0, 6.6, 10]],
  W: [9.2, [0, 0, 10, 2.4, 0, 4.6, 8.4, 6.8, 0, 9.2, 10]],
  X: [6.2, [0, 0, 0, 6.2, 10], [0, 0, 10, 6.2, 0]],
  Y: [6.4, [0, 0, 10, 3.2, 4.6, 6.4, 10], [0, 3.2, 4.6, 3.2, 0]],
  Z: [5.8, [0, 0, 10, 5.8, 10, 0, 0, 5.8, 0]],
  0: [5.6, "o", [2.7, 0, 0, 5.6, 0, 5.6, 10, 0, 10]],
  1: [2.4, [0, 0, 7.9, 2.4, 10, 2.4, 0]],
  2: [5.6, [2.4, 0, 7.4, 0, 10, 5.6, 10, 5.6, 5.4, 0, 0.2], [0, 0, 0, 5.6, 0]],
  3: [5.6, [R, 0, 8, 0, 10, 5.4, 10, 5.4, 5.3, 1.8, 5.3], [R, 1.8, 5.3, 5.6, 5.3, 5.6, 0, 0, 0, 0, 2]],
  4: [6, [0, 4.4, 0, 4.4, 10, 0, 2.6, 6, 2.6]],
  5: [5.6, [0, 5.2, 10, 0.5, 10, 0.2, 5.4], [R, 0.2, 5.8, 5.6, 5.8, 5.6, 0, 0, 0, 0, 1.8]],
  6: [5.6, "o", [2.5, 0, 0, 5.6, 0, 5.6, 5.8, 0, 5.8], [2.6, 0, 3, 0, 10, 5.2, 10, 5.2, 8.2]],
  7: [5.4, [0, 0, 10, 5.4, 10, 1.6, 0]],
  8: [5.6, "o", [2.3, 0, 0, 5.6, 0, 5.6, 5.4, 0, 5.4], "o", [2.1, 0.3, 5.4, 5.3, 5.4, 5.3, 10, 0.3, 10]],
  9: [5.6, "o", [2.5, 0, 4.2, 5.6, 4.2, 5.6, 10, 0, 10], [2.6, 5.6, 7, 5.6, 0, 0.4, 0, 0.4, 1.8]],
  "&": [6.6, [1.8, 6.6, 0, 1, 7.2, 1, 10, 4.4, 10, 4.4, 6.6, 0, 3.6, 0, 0, 4.6, 0, 6.4, 4]],
  ".": [0.01, [0, 0, 0, 0, 0.15]],
  "-": [3.4, [0, 0, 4.6, 3.4, 4.6]],
  "'": [0.01, [0, 0, 8, 0, 10]],
  "/": [4, [0, 0, 0, 4, 10]],
  ":": [0.01, [0, 0, 2, 0, 2.1], [0, 0, 7, 0, 7.1]],
  "!": [0.01, [0, 0, 3.4, 0, 10], [0, 0, 0, 0, 0.1]],
  "+": [4.6, [0, 0, 4.6, 4.6, 4.6], [0, 2.3, 2.3, 2.3, 6.9]],
  "%": [7, [0, 0.6, 0, 6.4, 10], "o", [1, 0, 7, 2.2, 7, 2.2, 10, 0, 10], "o", [1, 4.8, 0, 7, 0, 7, 3, 4.8, 3]],
  $: [5.8, [2.1, 5.6, 7.2, 5.6, 9, 0.1, 9, 0.1, 5.1, 5.8, 5.1, 5.8, 1, 0, 1, 0, 2.8], [0, 2.9, -0.8, 2.9, 10.8]],
  "*": [4.4, [0, 2.2, 5, 2.2, 9.6], [0, 0.3, 6.2, 4.1, 8.4], [0, 0.3, 8.4, 4.1, 6.2]],
};
const CHARS = Object.keys(G);
export const COLS = 8, ROWS = 6, CELL_W = 32, CELL_H = 42, ATLAS = 256;
const PX = CELL_W / 13; // texels per pen unit
export const REACH = 2.6; // how far from the pen the texture still knows the distance

/** Straight pieces of a stroke with its corners rounded. */
function pieces([r, ...xy], closed) {
  let p = [];
  for (let i = 0; i < xy.length; i += 2) p.push([xy[i], xy[i + 1]]);
  if (r > 0) {
    const out = [], n = p.length;
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        out.push(p[i]);
        continue;
      }
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const k = Math.min(r, la / 2, lc / 2);
      const s = [b[0] + ((a[0] - b[0]) / la) * k, b[1] + ((a[1] - b[1]) / la) * k], e = [b[0] + ((c[0] - b[0]) / lc) * k, b[1] + ((c[1] - b[1]) / lc) * k];
      for (let q = 0; q <= 5; q++) {
        const t = q / 5, u = 1 - t, w = 1.41; // close to a true quarter circle
        const d = u * u + w * u * t + t * t;
        out.push([(u * u * s[0] + w * u * t * b[0] + t * t * e[0]) / d, (u * u * s[1] + w * u * t * b[1] + t * t * e[1]) / d]);
      }
    }
    p = out;
  }
  if (closed) p = [...p, p[0]];
  return p.slice(1).map((q, i) => [p[i][0], p[i][1], q[0], q[1]]);
}

let atlas = null;
/** The lettering texture: ATLAS × ATLAS bytes, 255 on the pen line falling to 0 at REACH. */
export function glyphAtlas() {
  if (atlas) return atlas;
  const out = new Uint8Array(ATLAS * ATLAS);
  CHARS.forEach((ch, n) => {
    const [w, ...rest] = G[ch];
    const segs = [];
    let closed = false;
    rest.forEach((s) => {
      if (s === "o") closed = true;
      else {
        segs.push(...pieces(s, closed));
        closed = false;
      }
    });
    const cx = (n % COLS) * CELL_W, cy = Math.floor(n / COLS) * CELL_H;
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        const px = (x + 0.5 - CELL_W / 2) / PX + w / 2, py = (y + 0.5 - CELL_H / 2) / PX + H / 2;
        let best = REACH * REACH;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i], dx = s[2] - s[0], dy = s[3] - s[1];
          let t = ((px - s[0]) * dx + (py - s[1]) * dy) / (dx * dx + dy * dy || 1);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - s[0] - dx * t, ey = py - s[1] - dy * t, d = ex * ex + ey * ey;
          if (d < best) best = d;
        }
        out[(cy + y) * ATLAS + cx + x] = Math.round(255 * (1 - Math.sqrt(best) / REACH));
      }
  });
  return (atlas = out);
}

/** Capitals and figures only: "Atlético" → "ATLETICO". */
export const plain = (s) =>
  String(s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss").replace(/[Øø]/g, "O").replace(/[Łł]/g, "L").replace(/[Ææ]/g, "AE").replace(/[Đđ]/g, "D").replace(/ı/g, "I").replace(/[’`]/g, "'")
    .toUpperCase().replace(/[^A-Z0-9&.\-'/:!+%*$ ]/g, "");

const GAP = 2.7, SPACE = 3.6;
const widthOf = (c) => (G[c] ? G[c][0] : SPACE);
/** Width of a line for a cap height of 1. */
export function lineWidth(s) {
  const t = plain(s);
  let w = 0;
  for (const c of t) w += widthOf(c) + GAP;
  return Math.max(0, w - GAP + 1.9) / H;
}
/** Which cell of the texture a letter is in ([u0, v0, u1, v1]), or null. */
export function cellOf(ch) {
  const n = CHARS.indexOf(ch);
  if (n < 0) return null;
  const x = (n % COLS) * CELL_W, y = Math.floor(n / COLS) * CELL_H;
  return [x / ATLAS, y / ATLAS, (x + CELL_W) / ATLAS, (y + CELL_H) / ATLAS];
}
export const cellIndex = (ch) => CHARS.indexOf(ch);

/**
 * Lay a line of lettering on a surface. `mid` is the middle of the line,
 * `right` / `up` unit vectors along it, h the height of the capitals; the
 * line is squeezed to fit `max` metres when given. Colour and material come
 * from g (materials.js TEXT).
 */
export function putText(g, s, mid, right, up, h, max = 0) {
  const t = plain(s);
  const w = lineWidth(t) * h;
  if (!t.trim() || w <= 0) return 0;
  const sq = max && w > max ? max / w : 1;
  const hh = sq < 0.72 ? (h * sq) / 0.72 : h; // squeeze a little, then shrink
  const k = hh / H, kx = (Math.min(1, Math.max(sq, 0.72)) * hh) / H;
  const n = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
  let x = (-lineWidth(t) * H) / 2 + 0.95;
  for (const c of t) {
    const cell = cellOf(c), gw = widthOf(c);
    if (cell) {
      const cx = x + gw / 2, a = CELL_W / PX / 2, b = CELL_H / PX / 2;
      const p = (dx, dy) => [0, 1, 2].map((i) => mid[i] + right[i] * (cx + dx) * kx + up[i] * dy * k);
      const q = [[p(-a, -b), cell[0], cell[1]], [p(a, -b), cell[2], cell[1]], [p(a, b), cell[2], cell[3]], [p(-a, b), cell[0], cell[3]]];
      [0, 1, 2, 0, 2, 3].forEach((i) => g.v(q[i][0][0], q[i][0][1], q[i][0][2], n[0], n[1], n[2], q[i][1], q[i][2]));
    }
    x += gw + GAP;
  }
  return Math.min(w, max || w);
}

/**
 * The same line on a surface that bends: `place(x)` gives [middle, right, up]
 * for a letter x metres along from the middle of the line.
 */
export function putTextAlong(g, s, place, h, max = 0) {
  const t = plain(s), w = lineWidth(t) * h;
  if (!t.trim() || w <= 0) return 0;
  const sq = max && w > max ? max / w : 1, hh = sq < 0.72 ? (h * sq) / 0.72 : h, kx = (Math.min(1, Math.max(sq, 0.72)) * hh) / H;
  let x = (-lineWidth(t) * H) / 2 + 0.95;
  for (const c of t) {
    const gw = widthOf(c);
    if (cellOf(c)) {
      const [m, r, u] = place((x + gw / 2) * kx);
      putText(g, c, m, r, u, hh, kx * H < hh * 0.999 ? Math.max(0.01, lineWidth(c) * hh * ((kx * H) / hh)) : 0);
    }
    x += gw + GAP;
  }
  return Math.min(w, max || w);
}

/** The letters of a line set flat: fn(x, y, half width, half height, its cell) for capitals h tall, the line centred on 0. */
export function eachLetter(text, h, fn) {
  const t = plain(text), k = h / H;
  let x = (-lineWidth(t) * H) / 2 + 0.95;
  for (const c of t) {
    const cell = cellOf(c), gw = widthOf(c);
    if (cell) fn((x + gw / 2) * k, 0, (CELL_W / PX / 2) * k, (CELL_H / PX / 2) * k, cell);
    x += gw + GAP;
  }
}

/** The longest form of a club's name that still reads well across `max` metres at height h. */
export function fitName(name, max, h) {
  const full = plain(name).trim();
  if (!full) return "";
  const words = full.split(/\s+/).filter((w) => !/^(FC|CF|AFC|SC|AC|AS)$/.test(w));
  const tries = [full, words.join(" "), words[words.length - 1], words[0], words.map((w) => w[0]).join("")];
  return tries.find((t) => t && lineWidth(t) * h <= max) || words[0] || full;
}
