/**
 * pitchLayout.js — where the Tactics board draws each formation slot.
 *
 * Pure geometry (no React) so the screen's rendering and hit-testing and the
 * node tests share one set of rectangles. A player marker is a fixed-size
 * box: the face circle, then his name, role and a fitness bar underneath.
 *
 * Slot coordinates come from formations.js getFormationSlots (x: 0 left → 100
 * right touchline, y: 0 own goal → 100 opponent goal). They are spread over
 * the board so that no two markers overlap at any phone width:
 *   • laterally the outermost slots (10 / 90) sit at the touchlines, so a
 *     back five or a five-man midfield gets a full marker width each;
 *   • vertically each line of the formation (GK, defence, midfield …) is a
 *     row placed by its depth, but never closer than one marker height to the
 *     next row — the keeper and a flat back line no longer collide.
 */

/** Height of the text stack under the face circle (name 3+12, role 10, fitness bar 2+3). */
export const TOKEN_TEXT_H = 30;
/** Extra space between rows (covers the selected/hover scale-up of the circle). */
export const ROW_GAP = 4;
const PAD = 6; // inside the pitch, top and bottom
const SIDE = 2; // inside the pitch, left and right
const MAX_ROWS = 5; // GK + four outfield lines (4-2-3-1)

/** Marker size for a board `W` px wide. */
export function pitchTokenSize(W) {
  const tokenW = Math.round(Math.min(64, W / 5.8));
  const circleD = Math.round(tokenW * 0.72);
  return { tokenW, circleD, tokenH: circleD + TOKEN_TEXT_H };
}

/** Pitch height for a board `W` px wide: the same for every formation, tall enough for five rows. */
export function pitchHeight(W) {
  const { tokenH } = pitchTokenSize(W);
  const needed = 2 * PAD + MAX_ROWS * tokenH + (MAX_ROWS - 1) * ROW_GAP;
  return Math.round(Math.max(needed, Math.min(W * 1.4, 820)));
}

/**
 * @param W     board width in px
 * @param slots getFormationSlots(formation)
 * @returns { pitchH, tokenW, tokenH, circleD, rects: [{ x, y, w, h }] } —
 *          one rect per slot (top-left of the marker box), in slot order
 */
export function pitchSlotLayout(W, slots) {
  const { tokenW, circleD, tokenH } = pitchTokenSize(W);
  const pitchH = pitchHeight(W);
  const list = slots || [];

  // Lateral: 50 → centre, 10 / 90 → a marker's half-width in from the touchline
  const half = W / 2 - tokenW / 2 - SIDE;
  const cxOf = (x) => W / 2 + Math.max(-1, Math.min(1, ((Number(x) || 50) - 50) / 40)) * half;

  // Rows: slot depths within 3 units are one line of the formation
  const depths = [...new Set(list.map((s) => Number(s.y) || 0))].sort((a, b) => a - b);
  const rows = [];
  for (const d of depths) {
    const last = rows[rows.length - 1];
    if (last && d - last.max <= 3) last.max = d;
    else rows.push({ min: d, max: d });
  }
  const span = pitchH - 2 * PAD - tokenH;
  const step = tokenH + ROW_GAP;
  // Natural place by depth (keeper ~6 at the bottom, striker line ~82 at the top)…
  const tops = rows.map((r) => {
    const t = Math.max(0, Math.min(1, ((r.min + r.max) / 2 - 6) / 76));
    return PAD + (1 - t) * span;
  });
  // …then at least one marker height apart, keeper first, and back inside the pitch.
  for (let i = 1; i < tops.length; i++) tops[i] = Math.min(tops[i], tops[i - 1] - step);
  if (tops.length) tops[tops.length - 1] = Math.max(tops[tops.length - 1], PAD);
  for (let i = tops.length - 2; i >= 0; i--) tops[i] = Math.max(tops[i], tops[i + 1] + step);

  const rowOf = (y) => rows.findIndex((r) => y >= r.min && y <= r.max);
  const rects = list.map((s) => {
    const top = tops[rowOf(Number(s.y) || 0)] ?? PAD;
    return { x: cxOf(s.x) - tokenW / 2, y: top, w: tokenW, h: tokenH };
  });
  return { pitchH, tokenW, tokenH, circleD, rects };
}
