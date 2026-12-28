/**
 * pixelFont.js — a 5×7 dot-matrix alphabet. The 3D ground has no text
 * textures: names are spelled out in seats, and prices are drawn as small
 * squares, both from these rows (one 5-bit number per row, top first).
 */
const G = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  $: [4, 15, 20, 14, 5, 30, 4], ".": [0, 0, 0, 0, 0, 12, 12], "&": [12, 18, 20, 8, 21, 18, 13], "-": [0, 0, 0, 31, 0, 0, 0], "'": [4, 4, 0, 0, 0, 0, 0],
  "/": [1, 1, 2, 4, 8, 16, 16], "%": [24, 25, 2, 4, 8, 19, 3], "+": [0, 4, 4, 31, 4, 4, 0], " ": [0, 0, 0, 0, 0, 0, 0],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** Capitals without accents: the letters the alphabet above has. */
export const plainText = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/Ø/g, "O")
    .replace(/Ł/g, "L")
    .replace(/ß/g, "SS")
    .replace(/[^A-Z0-9$.&\-'/%+ ]/g, "");

/** Width of a line in dots (5 a letter, 1 between letters; a space is 3). */
export const textWidth = (s) => {
  let w = 0;
  for (const c of s) w += (c === " " ? 3 : GLYPH_W) + 1;
  return Math.max(0, w - 1);
};

/** Is the dot at column `x`, row `y` (0 = top) of the line lit? */
export function textDot(s, x, y) {
  if (y < 0 || y >= GLYPH_H || x < 0) return false;
  let left = 0;
  for (const c of s) {
    const w = c === " " ? 3 : GLYPH_W;
    if (x < left + w) return c === " " ? false : !!((G[c]?.[y] || 0) & (1 << (GLYPH_W - 1 - (x - left))));
    left += w + 1;
    if (x < left) return false;
  }
  return false;
}

/** Runs of lit dots, row by row: [{ x, y, w }] (fewer squares than dot by dot). */
export function textRuns(s) {
  const out = [];
  const W = textWidth(s);
  for (let y = 0; y < GLYPH_H; y++) {
    let from = -1;
    for (let x = 0; x <= W; x++) {
      const on = x < W && textDot(s, x, y);
      if (on && from < 0) from = x;
      if (!on && from >= 0) {
        out.push({ x: from, y, w: x - from });
        from = -1;
      }
    }
  }
  return out;
}
