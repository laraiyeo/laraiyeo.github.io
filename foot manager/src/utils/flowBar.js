/**
 * flowBar.js — layout maths for the Finances screen's "A Usual Week" bars.
 *
 * Pure helpers (no React) so the rules can be tested:
 *  - shadeRamp: segment colours from light to dark in list order;
 *  - estimateTextWidth: a conservative width for a bold label;
 *  - layoutSegments: each segment's pixel width and whether its label fits
 *    inside it whole — labels that would need cutting (an ellipsis) go under
 *    the bar instead.
 */

const hex = (c) => {
  const h = String(c).replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** Relative luminance (0 black … 1 white). */
export function luminance(c) {
  const [r, g, b] = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * `n` colours from `light` to `dark` (first lightest, last darkest), each with
 * the ink that reads on it.
 * @returns {{ bg: string, ink: string }[]}
 */
export function shadeRamp(n, light, dark, inkDark = "#0B1A12", inkLight = "#FFFFFF") {
  if (!(n > 0)) return [];
  const a = hex(light);
  const b = hex(dark);
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.35 : i / (n - 1);
    const bg = toHex(a.map((v, k) => v + (b[k] - v) * t));
    return { bg, ink: luminance(bg) > 0.3 ? inkDark : inkLight };
  });
}

/**
 * A generous estimate of a bold label's width in px (errs wide, so a label
 * judged to fit really does fit without an ellipsis).
 */
export function estimateTextWidth(text, fontSize = 11) {
  let w = 0;
  for (const ch of String(text || "")) {
    if (/[A-Z0-9$%&@#MW]/.test(ch)) w += /[MW@%]/.test(ch) ? 0.9 : 0.68;
    else if (/[a-z]/.test(ch)) w += /[mw]/.test(ch) ? 0.85 : /[iljtf]/.test(ch) ? 0.34 : 0.58;
    else if (ch === " ") w += 0.3;
    else w += 0.36; // , . • · - and the like
  }
  return Math.ceil(w * fontSize);
}

/**
 * Lay a stacked bar out at `barWidth` px for `scale` money units across.
 * Each item gets `px`, and `text` = the first of `variants(item)` that fits
 * inside its segment whole (after `pad` px of padding), else null with
 * `below: true` — its label is then shown under the bar.
 */
export function layoutSegments(items, { scale, barWidth, variants, fontSize = 11, pad = 14 }) {
  const s = Math.max(1, scale || 0);
  return (items || []).map((it) => {
    const px = Math.max(0, ((it.amount || 0) / s) * Math.max(0, barWidth || 0));
    const room = px - pad;
    const text = (variants(it) || []).find((t) => room > 0 && estimateTextWidth(t, fontSize) <= room) || null;
    return { ...it, px, text, below: !text };
  });
}

/**
 * How the "A Usual Week" In and Out bars share the card's width.
 *  - The In bar always spans the full width (`inScale` = money in).
 *  - Out ≤ In: the Out bar is drawn on the In scale, so it is proportionally
 *    shorter and the rest of the row is the "left over" box.
 *  - Out > In: the Out bar spans the full width too (`outScale` = money out)
 *    and the shortfall is only written above it — nothing marks where the
 *    income would have ended.
 * `inFrac` / `outFrac` / `leftFrac` are the shares (0…1) of the row width.
 * @returns {{ inScale: number, outScale: number, inFrac: number, outFrac: number, leftFrac: number, leftOver: number, short: number }}
 */
export function flowScales(moneyIn, moneyOut) {
  const i = Math.max(0, moneyIn || 0);
  const o = Math.max(0, moneyOut || 0);
  const leftOver = i - o;
  const outScale = Math.max(i, o, 1);
  return {
    inScale: Math.max(i, 1),
    outScale,
    inFrac: i > 0 ? 1 : 0,
    outFrac: o / outScale,
    leftFrac: leftOver > 0 ? leftOver / outScale : 0,
    leftOver,
    short: leftOver < 0 ? -leftOver : 0,
  };
}
