/**
 * lightText.js — light mode only: coloured words and icons stay readable.
 *
 * The game writes many colours straight from its data (a staff role's colour,
 * a training focus, a fan group, a rating band…): bright shades made for the
 * dark design, too pale on SportsHeart's white surfaces. In light mode every
 * <Text> colour and every vector icon's `color` that is a saturated colour
 * reading at less than 3:1 on white is deepened (same hue) until it does.
 * Greys, white and black are left alone (white text sits on coloured buttons),
 * and nothing changes in dark mode. Elements are adjusted as they are created
 * (the JSX runtime and React.createElement), with a cache per colour. Text on
 * a panel that stays dark in light mode opts out with the prop `asWritten`.
 *
 * Installed by index.js (and the crash sweep) before the app's modules load.
 */
import { getThemeMode, parseColor } from "./theme";

const cache = new Map();
const lum = (c) => {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const onWhite = (c) => 1.05 / (lum(c) + 0.05);

function toHsl({ r, g, b }) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return { h: 0, s: 0, l };
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}
function fromHsl({ h, s, l }) {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const k = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return { r: k(h + 1 / 3) * 255, g: k(h) * 255, b: k(h - 1 / 3) * 255 };
}
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/** The colour as light mode shows words and icons in it (the same string when it already reads). */
export function readableOnLight(color) {
  if (typeof color !== "string") return color;
  const hit = cache.get(color);
  if (hit !== undefined) return hit;
  let out = color;
  const c = parseColor(color);
  if (c && c.a >= 0.5) {
    const hsl = toHsl(c);
    if (hsl.s >= 0.25 && onWhite(c) < 3) {
      let x = { ...hsl };
      let rgb = c;
      for (let i = 0; i < 40 && onWhite(rgb) < 3.1; i++) {
        x = { ...x, l: x.l - 0.02 };
        rgb = fromHsl(x);
      }
      out = c.a >= 1 ? `#${hex2(rgb.r)}${hex2(rgb.g)}${hex2(rgb.b)}`.toUpperCase() : `rgba(${Math.round(rgb.r)},${Math.round(rgb.g)},${Math.round(rgb.b)},${c.a})`;
    }
  }
  cache.set(color, out);
  return out;
}

function flatColor(style, flatten) {
  if (!style) return undefined;
  if (Array.isArray(style)) {
    let v;
    for (const s of style) {
      const x = flatColor(s, flatten);
      if (x !== undefined) v = x;
    }
    return v;
  }
  if (typeof style === "object") return style.color;
  return flatten ? flatten(style)?.color : undefined;
}

let installed = false;
/** Wrap element creation (once). `Text` / `isIcon` say which elements to adjust. */
export function installLightModeText({ Text, AnimatedText = null, flatten = null, React = require("react") } = {}) {
  if (installed) return;
  installed = true;
  const isText = (t) => t && (t === Text || (AnimatedText && t === AnimatedText));
  const isIcon = (t) => t && typeof t === "function" && t.glyphMap && typeof t.glyphMap === "object";
  const adjust = (type, props) => {
    // (`asWritten`: on a panel that is dark in both modes, the colour is right already)
    if (!props || props.asWritten || getThemeMode() !== "light") return props;
    if (isText(type)) {
      const c = flatColor(props.style, flatten);
      if (typeof c !== "string") return props;
      const t = readableOnLight(c);
      return t === c ? props : { ...props, style: [props.style, { color: t }] };
    }
    if (typeof props.color === "string" && isIcon(type)) {
      const t = readableOnLight(props.color);
      return t === props.color ? props : { ...props, color: t };
    }
    return props;
  };
  const wrap = (mod, name) => {
    const orig = mod?.[name];
    if (typeof orig !== "function") return;
    try {
      mod[name] = function (type, props, ...rest) {
        return orig.call(this, type, adjust(type, props), ...rest);
      };
    } catch (e) {
      // (read-only: light mode keeps the colours as written)
    }
  };
  // (static requires: the bundler needs the names written out)
  try {
    const m = require("react/jsx-runtime");
    wrap(m, "jsx");
    wrap(m, "jsxs");
  } catch (e) {
    // (not in this build)
  }
  try {
    wrap(require("react/jsx-dev-runtime"), "jsxDEV");
  } catch (e) {
    // (not in this build)
  }
  wrap(React, "createElement");
}
