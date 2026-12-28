/**
 * dressed.js — people in their own clothes: the same jointed body as the
 * players (world3d/figure.js), with a mesh put together from what somebody
 * has on (lifeData.js CLOTHES `cut`) and a small palette for the colours.
 * One mesh per combination of cuts, one draw per person.
 */
import * as SH from "../world3d/shaders";
import { Program } from "../world3d/program";
import { Body, hairMesh, J, rgb01 } from "../world3d/figure";
import { CLOTH, DYES } from "../../playercareer/lifeData";

/** What each patch of a mesh is painted with: a place in the palette. */
const P = { SKIN: 0, FACE: 1, HAIR: 2, TOP: 3, TOP2: 4, COAT: 5, COAT2: 6, LEGS: 7, LEGS2: 8, SHOE: 9, SOLE: 10, HAT: 11, HAT2: 12, LENS: 13, FRAME: 14, NECK: 15, NECK2: 16, WRIST: 17, DIAL: 18, BAG: 19, BAG2: 20, SOCK: 21 };
const PAL = 22;

const FS = `${SH.BODY_FS.split("void main() {")[0]}
uniform vec3 uPal[${PAL}];
uniform vec4 uFx; // the top's pattern (1 stripes, 2 print, 3 knit, 4 buttons), how far the coat is open, how it shines, beard
void main() {
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float x = sin(vUV.x * 6.2831853), front = cos(vUV.x * 6.2831853);
  // An open coat: nothing down the middle of the front
  if ((vPart == ${P.COAT} || vPart == ${P.COAT2}) && vUV.x < 2.0 && front > 0.0 && abs(x) < uFx.y * (1.25 - 0.45 * vUV.y)) discard;
  if (dot(n, v) < 0.0) n = -n;
  vec3 c = uPal[vPart];
  float spec = 0.03, gloss = 10.0;
  if (vPart == ${P.TOP}) {
    int k = int(uFx.x + 0.5);
    if (k == 1 && fract(vUV.y * 9.0) < 0.42) c = uPal[${P.TOP2}];
    if (k == 2) {
      vec2 g = vec2(vUV.x * 9.0, vUV.y * 7.0), f = fract(g) - 0.5, q = floor(g);
      f += vec2(fract(sin(dot(q, vec2(12.9, 78.2))) * 43.7) - 0.5, fract(sin(dot(q, vec2(39.3, 11.1))) * 27.1) - 0.5) * 0.5;
      float a = atan(f.y, f.x);
      if (length(f) < 0.22 + 0.10 * cos(a * 5.0)) c = uPal[${P.TOP2}];
      if (length(f) < 0.07) c = vec3(0.95, 0.82, 0.35);
    }
    if (k == 3) c *= 0.90 + 0.10 * step(0.5, fract(vUV.x * 26.0)) + 0.05 * sin(vUV.y * 90.0);
    if (k == 4 && front > 0.0 && abs(x) < 0.05) c *= abs(x) > 0.035 ? 0.72 : fract(vUV.y * 7.0) < 0.12 ? 1.35 : 0.97;
    c *= 0.94 + 0.06 * sin(vUV.y * 19.0 + x * 5.0) * smoothstep(0.7, 0.1, vUV.y);
  } else if (vPart == ${P.COAT}) { spec = uFx.z; gloss = 26.0; }
  else if (vPart == ${P.LEGS}) c *= 0.95 + 0.05 * sin(vUV.y * 26.0 + x * 4.0);
  else if (vPart == ${P.SHOE}) { spec = 0.22; gloss = 34.0; }
  else if (vPart == ${P.LENS}) { spec = 0.9; gloss = 80.0; }
  else if (vPart == ${P.WRIST} || vPart == ${P.NECK2} || vPart == ${P.FRAME}) { spec = 0.8; gloss = 50.0; }
  else if (vPart == ${P.HAIR}) { spec = 0.10; gloss = 24.0; }
  else if (vPart == ${P.FACE}) {
    c = uPal[${P.SKIN}];
    if (front > 0.0) {
      vec2 e = vec2((abs(x) - 0.42) / 0.155, (vUV.y - 0.532) / 0.032);
      if (dot(e, e) < 1.0) c = dot(e * vec2(1.0, 0.62), e * vec2(1.0, 0.62)) < 0.20 ? vec3(0.10, 0.07, 0.05) : vec3(0.93);
      if (vUV.y > 0.605 && vUV.y < 0.632 && abs(abs(x) - 0.42) < 0.20) c = mix(c, uPal[${P.HAIR}], 0.75);
      float s = (vUV.y - 0.285 - x * x * 0.16) / 0.012;
      if (abs(s) < 1.0 && abs(x) < 0.30) c = mix(c, vec3(0.42, 0.14, 0.12), 0.65);
    }
    if (uFx.w > 0.5 && (front > 0.0 || abs(x) > 0.8) && vUV.y < 0.36 - 0.10 * (1.0 - abs(x)) * step(abs(x), 0.34) && vUV.y > 0.02) c = mix(uPal[${P.FACE}], uPal[${P.SKIN}], uFx.w > 1.5 ? 0.12 : 0.62);
    spec = 0.06; gloss = 16.0;
  }
  c *= c;
  if (uWet > 0.0) { c *= 1.0 - 0.18 * uWet; spec += 0.10 * uWet; gloss = max(gloss, 26.0); }
  vec3 shine;
  float ao = 0.66 + 0.34 * smoothstep(0.0, 0.9, vPos.y);
  vec3 L = lightOn(vPos, n, v, ao, 1.0, spec, gloss, shine);
  L += uSky * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.3;
  outCol = vec4(finish(c * L + shine, dist), 1.0);
}`;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Rings of the bare body (figure.js bodyMesh): [y, half width, half depth, z]
const ARM = [[1.445, 0.02, 0.03, 0.135, 1], [1.43, 0.058, 0.062, 0.165, 1, "U", 0.5], [1.38, 0.062, 0.066, 0.196, "U"], [1.3, 0.061, 0.066, 0.203, "U"], [1.2, 0.045, 0.049, 0.206, "U"], [1.17, 0.041, 0.045, 0.206, "U", "F", 0.4], [1.13, 0.04, 0.044, 0.207, "U", "F", 0.75], [1.06, 0.04, 0.043, 0.208, "F"], [0.93, 0.029, 0.033, 0.21, "F"]];
const LEG = [[0.9, 0.082, 0.1, 0, "T"], [0.8, 0.08, 0.088, 0.002, "T"], [0.72, 0.077, 0.083, 0.004, "T"], [0.58, 0.063, 0.067, 0.01, "T"], [0.53, 0.057, 0.062, 0.012, "T", "S", 0.35], [0.49, 0.054, 0.06, 0.012, "T", "S", 0.65], [0.44, 0.056, 0.06, 0.004, "S"], [0.36, 0.061, 0.066, -0.01, "S"], [0.27, 0.053, 0.057, -0.012, "S"], [0.16, 0.04, 0.044, -0.01, "S"], [0.08, 0.04, 0.046, -0.008, "S", "B", 0.5]];
const TORSO = [[0.815, 0.183, 0.138, 0, 0], [0.9, 0.178, 0.131, 0, 0], [1.02, 0.168, 0.118, 0.004, 0, 1, 0.5], [1.18, 0.177, 0.121, 0.008, 1], [1.3, 0.195, 0.125, 0.006, 1], [1.39, 0.195, 0.111, 0, 1], [1.445, 0.15, 0.088, -0.004, 1], [1.475, 0.084, 0.071, -0.004, 1]];

/** The mesh of somebody dressed in these cuts. key: { top, coat, legs, shoes, hat, eyes, neck, wrist, bag, hair } */
function build(k, fine) {
  const g = new Body(), S = fine ? 16 : 8, A = fine ? 10 : 6;
  const arm = (side, part, rows, grow, o = {}) => {
    const U = side > 0 ? J.LA : J.RA, F = U + 1, j = (q) => (q === "U" ? U : q === "F" ? F : q);
    g.tube(part, rows.map(([y, w, d, x, a, b, q], i) => { const e = typeof grow === "function" ? grow(y, i) : grow; return [side * (x + (i < 2 ? e * 0.4 : 0)), y, -0.004 + (1.3 - y) * 0.02, w + e, d + e, j(a), j(b), q]; }), o.seg || A, o);
  };
  const leg = (side, part, rows, grow, o = {}) => {
    const T = side > 0 ? J.LT : J.RT, j = (q) => (q === "T" ? T : q === "S" ? T + 1 : q === "B" ? T + 2 : q);
    g.tube(part, rows.map(([y, w, d, z, a, b, q]) => { const e = typeof grow === "function" ? grow(y) : grow; return [side * (0.1 - (0.88 - y) * 0.004), y, z, w + e, d + e, j(a), j(b), q]; }), o.seg || (fine ? 11 : 7), o);
  };
  const torso = (part, rows, grow, o = {}) => g.tube(part, rows.map(([y, w, d, z, a, b, q]) => { const e = typeof grow === "function" ? grow(y) : grow; return [0, y, z, w + e, d + e, a, b, q, 0.2]; }), S, { v: (i) => (rows[i][0] - 0.815) / 0.66, ...o });
  const cut = (rows, y) => { // rows down to y, with one made there
    const i = rows.findIndex((r) => r[0] <= y);
    if (i <= 0) return rows;
    const a = rows[i - 1], b = rows[i], t = (a[0] - y) / (a[0] - b[0]);
    return [...rows.slice(0, i), [y, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, b[4], b[5], b[6]]];
  };
  const both = (fn) => [1, -1].forEach(fn);
  // ── Skin ──
  g.tube(P.SKIN, [[0, 1.42, 0, 0.055, 0.055, 1], [0, 1.5, 0.004, 0.054, 0.056, 1, 2, 0.4], [0, 1.56, 0.01, 0.055, 0.058, 2]], A);
  const head = [[1.505, 0.03, 0.035, 0.018], [1.525, 0.052, 0.066, 0.024], [1.56, 0.068, 0.086, 0.018], [1.61, 0.077, 0.095, 0.01], [1.66, 0.08, 0.099, 0.004], [1.71, 0.077, 0.096, 0], [1.75, 0.06, 0.076, -0.002], [1.775, 0.032, 0.04, -0.002], [1.783, 0.002, 0.003, -0.002]];
  g.tube(P.FACE, head.map(([y, w, d, z]) => [0, y, z, w, d, 2]), fine ? 22 : 9, { v: (i) => (head[i][0] - 1.505) / 0.278, shape: (a) => 1 + 0.02 * Math.cos(a * 2) });
  if (fine) {
    g.tube(P.SKIN, [[0, 1.6, 0.106, 0.015, 0.018, 2], [0, 1.617, 0.11, 0.014, 0.02, 2], [0, 1.655, 0.1, 0.008, 0.008, 2]], 6);
    both((s) => g.tube(P.SKIN, [[s * 0.079, 1.595, -0.004, 0.006, 0.01, 2], [s * 0.084, 1.63, -0.006, 0.009, 0.018, 2], [s * 0.082, 1.66, -0.008, 0.006, 0.014, 2]], 5));
  }
  const short = !k.coat && ["tee", "polo", "holiday"].includes(k.top), hot = k.legs === "shorts";
  both((s) => {
    const F = (s > 0 ? J.LA : J.RA) + 1;
    if (short) arm(s, P.SKIN, ARM.slice(3), 0);
    g.tube(P.SKIN, [[0.935, 0.026, 0.032], [0.89, 0.024, 0.046], [0.83, 0.021, 0.044], [0.77, 0.014, 0.028], [0.76, 0.002, 0.003]].map(([y, w, d]) => [s * 0.211, y, 0.012, w, d, F]), fine ? 8 : 5);
    if (fine) g.tube(P.SKIN, [[s * 0.198, 0.895, 0.05, 0.012, 0.012, F], [s * 0.192, 0.85, 0.064, 0.011, 0.012, F], [s * 0.19, 0.825, 0.068, 0.003, 0.003, F]], 5); // thumb
  });
  // ── Trousers ──
  const loose = { slim: (y) => 0.007 + (y < 0.2 ? 0.021 : y < 0.45 ? 0.012 : 0), cuff: (y) => (y > 0.3 ? 0.02 : y > 0.13 ? 0.02 : 0.004), wide: (y) => 0.02 + (0.9 - y) * 0.055, shorts: (y) => 0.02 + (0.9 - y) * 0.06 }[k.legs] || (() => 0.01);
  g.tube(P.LEGS, [[0, 0.79, 0, 0.1, 0.1, 0], [0, 0.86, 0, 0.17, 0.123, 0, 0, 0, 0.2], [0, 0.94, 0, 0.165, 0.118, 0, 0, 0, 0.2], [0, 1.02, 0, 0.162, 0.115, 0, 1, 0.3, 0.2]], S);
  both((s) => {
    leg(s, P.LEGS, cut(LEG, hot ? 0.52 : k.legs === "wide" ? 0.045 : 0.075), loose, { v: (i) => i / 10 });
    if (k.legs === "cuff") leg(s, P.LEGS2, [[0.13, 0.044, 0.048, -0.01, "S"], [0.085, 0.045, 0.05, -0.01, "S", "B", 0.4]], 0.004);
    if (hot) leg(s, P.SKIN, LEG.slice(3, k.shoes === "high" ? 9 : 11), 0);
  });
  // ── Shoes: a last along z on a sole ──
  both((s) => {
    const B = (s > 0 ? J.LT : J.RT) + 2, row = ([y, w, d, z]) => [s * 0.1, y, z, w, d, B, B, 0, 0.15], seg = fine ? 14 : 7;
    if (k.shoes === "slide") {
      g.tube(P.SOCK, [[0.15, 0.043, 0.049, -0.01], [0.08, 0.044, 0.07, 0.006], [0.05, 0.045, 0.115, 0.042], [0.035, 0.044, 0.122, 0.048]].map(row), seg);
      g.tube(P.SHOE, [[0.075, 0.03, 0.03, 0.075], [0.07, 0.05, 0.045, 0.078], [0.03, 0.055, 0.048, 0.078]].map(row), seg);
    } else {
      if (k.shoes === "high") g.tube(P.SHOE, [[0.19, 0.05, 0.056, -0.012], [0.12, 0.05, 0.058, -0.01], [0.09, 0.05, 0.075, 0.004]].map(row), seg);
      else g.tube(P.SOCK, [[0.16, 0.043, 0.048, -0.01], [0.09, 0.043, 0.05, -0.008]].map(row), seg);
      g.tube(P.SHOE, [[0.115, 0.045, 0.05, -0.012], [0.08, 0.049, 0.08, 0.008], [0.05, 0.052, 0.128, 0.045], [0.028, 0.053, 0.14, 0.052]].map(row), seg);
      if (fine) for (let i = 0; i < 3; i++) g.tube(P.SOLE, [[s * 0.1, 0.082 - i * 0.009, 0.075 + i * 0.024, 0.026, 0.004, B], [s * 0.1, 0.087 - i * 0.009, 0.075 + i * 0.024, 0.022, 0.004, B]], 5); // laces
    }
    g.tube(P.SOLE, [[0.032, 0.056, 0.144, 0.052], [0.002, 0.055, 0.142, 0.052], [0.0, 0.002, 0.002, 0.052]].map(row), seg);
  });
  // ── Top ──
  const T = { tee: 0.004, polo: 0.005, long: 0.004, shirt: 0.008, holiday: 0.012, zip: 0.01, roll: 0.004, knit: 0.016, hoodie: 0.02 }[k.top] ?? 0.006, low = k.top === "hoodie" || k.top === "knit" ? 0.83 : 0.815;
  torso(P.TOP, [[low, ...TORSO[0].slice(1)], ...TORSO.slice(1)], (y) => (k.coat ? Math.min(T, 0.008) : T + (y < 0.95 ? 0.016 : 0)) * (y > 1.4 ? 0.5 : 1)); // (it hangs clear of the hips)
  if (["hoodie", "knit", "zip"].includes(k.top) && !k.coat) torso(P.TOP2, [[low - 0.012, 0.176, 0.131, 0, 0], [low + 0.03, 0.18, 0.135, 0, 0]], T + 0.003);
  const collar = (rows, part = P.TOP2) => g.tube(part, rows.map(([y, w, d, z, sq]) => [0, y, z, w, d, 1, 2, 0.15, sq || 0]), S);
  if (k.top === "roll") collar([[1.46, 0.072, 0.07, 0], [1.5, 0.063, 0.066, 0.003], [1.53, 0.061, 0.065, 0.006], [1.525, 0.055, 0.058, 0.006]], P.TOP);
  else if (["polo", "shirt", "holiday"].includes(k.top)) collar([[1.455, 0.095, 0.086, 0.004], [1.485, 0.078, 0.078, 0.002], [1.512, 0.062, 0.064, -0.004], [1.5, 0.056, 0.058, -0.002]], k.top === "holiday" ? P.TOP : P.TOP2);
  else if (k.top === "zip") collar([[1.455, 0.09, 0.08, 0], [1.51, 0.066, 0.068, 0.002], [1.515, 0.058, 0.06, 0.002]], P.TOP);
  else collar([[1.468, 0.088, 0.075, -0.003], [1.484, 0.076, 0.07, -0.002], [1.478, 0.06, 0.06, 0]]);
  if (k.top === "hoodie") g.tube(P.TOP, [[0, 1.4, -0.1, 0.06, 0.02, 1], [0, 1.44, -0.115, 0.115, 0.05, 1], [0, 1.49, -0.095, 0.125, 0.06, 1], [0, 1.525, -0.07, 0.095, 0.05, 1], [0, 1.52, -0.06, 0.05, 0.03, 1]], S); // the hood, down
  if (!k.coat) both((s) => {
    if (short) arm(s, P.TOP, cut(ARM, 1.2), (y) => T + 0.004 + (y < 1.36 ? 0.012 : 0) + (k.top === "holiday" && y < 1.36 ? 0.008 : 0));
    else { arm(s, P.TOP, ARM, (y) => T + (k.top === "knit" || k.top === "hoodie" ? 0.006 : 0.002) + (y < 1.1 ? 0.003 : 0)); arm(s, P.TOP2, [[0.965, 0.032, 0.036, 0.2095, "F"], [0.925, 0.03, 0.034, 0.21, "F"]], T + 0.006); }
  });
  // ── Jacket or coat ──
  if (k.coat) {
    const puff = k.coat === "puffer", long = k.coat === "long", C = puff ? 0.042 : long ? 0.03 : k.coat === "suit" ? 0.018 : 0.024, ribs = puff ? { shape: (a, t) => 1 + 0.045 * Math.abs(Math.sin(t * 15)) } : {};
    const hem = long ? 0.46 : puff ? 0.79 : k.coat === "suit" ? 0.74 : 0.85, rows = [];
    for (let i = 0; i < (long ? 5 : 1); i++) { const y = hem + (i * (0.86 - hem)) / (long ? 5 : 1); rows.push([y, 0.186 + (0.86 - y) * 0.09, 0.142 + (0.86 - y) * 0.09, 0, 0]); }
    const all = [...rows, ...TORSO.slice(1)], from = g.v.length;
    // (puffed: more rings, so the quilting shows)
    const dense = puff ? all.flatMap((r, i) => (i ? [0.34, 0.67, 1].map((t) => r.map((v, c) => (c < 4 ? all[i - 1][c] + (v - all[i - 1][c]) * t : v))) : [r])) : all;
    torso(P.COAT, dense, (y) => C * (y > 1.42 ? 0.45 : 1), { v: (i) => (dense[i][0] - hem) / (1.475 - hem), ...ribs });
    if (long || k.coat === "suit") for (let i = from; i < g.v.length; i++) { // the skirt goes with the legs
      const q = g.v[i], [x, y] = q[0];
      if (y > 0.86) continue;
      q[2] = 0; q[3] = x > 0 ? J.LT : J.RT; q[4] = clamp((0.88 - y) * 2.2, 0, 0.72) * clamp(Math.abs(x) / 0.09, 0, 1);
    }
    if (k.coat === "bomber" || puff) torso(P.COAT2, [[hem - 0.02, 0.176, 0.133, 0, 0], [hem + 0.028, 0.18, 0.136, 0, 0]], C, { v: () => 0 });
    const lift = long || k.coat === "suit" ? [[1.4, 0.1, 0.1, 0.02], [1.47, 0.094, 0.09, 0], [1.515, 0.07, 0.074, -0.012], [1.5, 0.062, 0.066, -0.01]] : [[1.45, 0.094, 0.088, 0], [puff ? 1.535 : 1.51, 0.08, 0.082, -0.002], [puff ? 1.53 : 1.505, 0.066, 0.07, 0]];
    collar(lift.map((r) => r), P.COAT2);
    both((s) => { arm(s, P.COAT, puff ? ARM.flatMap((r, i) => (i ? [r.map((v, c) => (c < 4 ? (ARM[i - 1][c] + v) / 2 : v)), r] : [r])) : ARM, (y) => C * 0.62 + (y < 1.1 ? 0.004 : 0), { ...(puff ? { shape: (a, t) => 1 + 0.09 * Math.abs(Math.sin(t * 19)) } : {}), v: () => 0.5 }); arm(s, P.COAT2, [[0.955, 0.033, 0.037, 0.2095, "F"], [0.918, 0.031, 0.035, 0.21, "F"]], C * 0.62 + 0.004); });
    // (sleeves and cuffs aren't cut away where the coat is open: their u is out of the way)
    for (let i = from; i < g.v.length; i++) if (g.v[i][2] >= J.LA && g.v[i][2] <= J.RF) g.v[i][6] += 4;
  }
  // ── Hair and hats ──
  const from = g.v.length, bulky = ["short", "quiff", "afro", "bun", "mohawk", "curtains", "fade", "halfUp", "topLocs", "puff", "shortAfro"].includes(k.hair);
  if (k.hair !== "none") hairMesh(k.hat && bulky ? "buzz" : k.hair, g);
  for (let i = from; i < g.v.length; i++) g.v[i][5] = P.HAIR;
  const dome = (part, y0, w, top, o = {}) => { const n = 6; g.tube(part, Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = t * Math.PI / 2; return [0, y0 + Math.sin(a) * (top - y0), o.z || 0, Math.max(0.002, w * Math.cos(a) ** (o.sq || 0.6)), Math.max(0.002, (w + 0.019) * Math.cos(a) ** (o.sq || 0.6)), 2]; }), fine ? 18 : 9); };
  const brim = (part, y, w, out, drop, o = {}) => g.tube(part, [[0, y, 0, w, w + 0.019, 2], [0, y - drop * 0.5, 0, w + out * 0.6, w + 0.019 + out * 0.6, 2], [0, y - drop, 0, w + out, w + 0.019 + out, 2], [0, y - drop - 0.006, 0, w + out, w + 0.019 + out, 2], [0, y - 0.006, 0, w, w + 0.019, 2]], fine ? 20 : 10, o);
  if (k.hat === "cap") { dome(P.HAT, 1.69, 0.092, 1.81); g.tube(P.HAT2, [[0, 1.694, 0.155, 0.074, 0.075, 2, 2, 0, 0.1], [0, 1.702, 0.15, 0.076, 0.078, 2, 2, 0, 0.1], [0, 1.706, 0.145, 0.05, 0.05, 2]], fine ? 14 : 8); g.tube(P.HAT2, [[0, 1.808, 0, 0.012, 0.012, 2], [0, 1.818, 0, 0.004, 0.004, 2]], 6); }
  if (k.hat === "beanie") { dome(P.HAT, 1.69, 0.094, 1.835, { sq: 0.72 }); g.tube(P.HAT2, [[0, 1.672, 0, 0.093, 0.112, 2], [0, 1.68, 0, 0.099, 0.118, 2], [0, 1.722, 0, 0.099, 0.118, 2], [0, 1.728, 0, 0.09, 0.109, 2]], fine ? 18 : 9); }
  if (k.hat === "bucket") { dome(P.HAT, 1.7, 0.094, 1.8, { sq: 0.34 }); brim(P.HAT, 1.712, 0.093, 0.052, 0.045); }
  if (k.hat === "straw") { dome(P.HAT, 1.7, 0.092, 1.815, { sq: 0.42 }); brim(P.HAT, 1.708, 0.09, 0.115, 0.012); g.tube(P.HAT2, [[0, 1.705, 0, 0.096, 0.115, 2], [0, 1.735, 0, 0.094, 0.113, 2]], fine ? 18 : 9); }
  if (k.hat === "flat") { g.tube(P.HAT, [[0, 1.69, 0, 0.09, 0.108, 2], [0, 1.725, 0.018, 0.103, 0.135, 2], [0, 1.755, 0.022, 0.098, 0.132, 2], [0, 1.778, 0.006, 0.06, 0.085, 2], [0, 1.784, 0, 0.002, 0.002, 2]], fine ? 18 : 9); g.tube(P.HAT2, [[0, 1.698, 0.11, 0.06, 0.05, 2], [0, 1.708, 0.108, 0.062, 0.054, 2]], 10); }
  // ── Glasses, scarf, wrist, bag ──
  if (k.eyes) {
    const wrap = k.eyes === "wrap", round = k.eyes === "round";
    both((s) => {
      const w = wrap ? 0.034 : round ? 0.021 : 0.026, h = round ? 0.02 : wrap ? 0.014 : 0.018, x = s * (wrap ? 0.034 : 0.033), z = 0.098, ring = (e, zz) => { // a disc facing forward
        const m = fine ? 12 : 6;
        for (let i = 0; i < m; i++) { const a = (i / m) * 6.2832, b = ((i + 1) / m) * 6.2832, sq = (c) => (round ? c : Math.sign(c) * Math.abs(c) ** 0.55), pt = (t) => [x + sq(Math.cos(t)) * (w + e), 1.652 + sq(Math.sin(t)) * (h + e), zz - Math.abs(x + Math.cos(t) * w) * 0.25]; [[x, 1.652, zz - Math.abs(x) * 0.25], pt(a), pt(b)].forEach((p) => g.v.push([p, [s * 0.2, 0, 0.98], 2, 2, 0, e ? P.FRAME : P.LENS, 0, 0])); }
      };
      ring(0.005, z); ring(0, z + 0.0025);
      g.tube(P.FRAME, [[s * 0.075, 1.65, 0.035, 0.003, 0.055, 2], [s * 0.075, 1.656, 0.035, 0.003, 0.055, 2]], 4);
    });
    g.tube(P.FRAME, [[0, 1.65, 0.099, 0.014, 0.002, 2], [0, 1.655, 0.099, 0.014, 0.002, 2]], 4);
  }
  if (k.neck === "scarf") {
    const e = k.coat ? 0.012 : 0;
    g.tube(P.NECK, [[0, 1.45, 0.012, 0.09 + e, 0.09 + e, 1], [0, 1.475, 0.014, 0.106 + e, 0.106 + e, 1], [0, 1.515, 0.014, 0.1 + e, 0.1 + e, 1], [0, 1.54, 0.01, 0.075, 0.08, 1, 2, 0.4]], S);
    const z = 0.128 + (k.coat ? 0.035 : 0);
    [[0.05, 1.1], [-0.045, 1.18]].forEach(([x, y]) => { g.tube(P.NECK, [[x, 1.46, z - 0.025, 0.034, 0.012, 1], [x, 1.3, z + 0.006, 0.034, 0.011, 1], [x, y, z, 0.035, 0.01, 1]], 8); g.tube(P.NECK2, [[x, y, z, 0.035, 0.01, 1], [x, y - 0.035, z, 0.036, 0.009, 1]], 8); });
  }
  if (k.neck === "phones") { g.tube(P.NECK, [[0, 1.485, 0.0, 0.088, 0.082, 1], [0, 1.5, 0.0, 0.094, 0.088, 1], [0, 1.512, 0, 0.088, 0.082, 1]], S); both((s) => g.tube(P.NECK, [[s * 0.062, 1.42, 0.085, 0.008, 0.008, 1], [s * 0.062, 1.43, 0.09, 0.034, 0.02, 1], [s * 0.062, 1.485, 0.085, 0.034, 0.02, 1], [s * 0.062, 1.495, 0.08, 0.008, 0.008, 1]], 9)); }
  if (k.neck === "chain") { const z = 0.128 + (k.coat ? 0.004 : 0), m = 18; for (let i = 0; i <= m; i++) { const a = (i / m) * Math.PI, x = Math.cos(a) * 0.085, y = 1.46 - Math.sin(a) * 0.14; g.tube(P.NECK2, [[x, y - 0.008, 0.075 + Math.sin(a) * (z - 0.075), 0.002, 0.002, 1], [x, y, 0.075 + Math.sin(a) * (z - 0.075), 0.009, 0.008, 1], [x, y + 0.008, 0.075 + Math.sin(a) * (z - 0.075), 0.002, 0.002, 1]], 5); } }
  if (k.wrist) { const e = k.coat ? 0.026 : short ? 0 : 0.012; g.tube(P.WRIST, [[0.211, 0.938, 0.008, 0.034 + e, 0.038 + e, J.LF], [0.211, 0.962, 0.008, 0.034 + e, 0.038 + e, J.LF]], 10); g.tube(P.DIAL, [[0.241 + e, 0.93, 0.008, 0.008, 0.02, J.LF], [0.243 + e, 0.95, 0.008, 0.009, 0.024, J.LF], [0.241 + e, 0.97, 0.008, 0.008, 0.02, J.LF]], 8); }
  if (k.bag === "backpack") {
    const z = -0.2 - (k.coat ? 0.035 : k.top === "hoodie" ? 0.02 : 0);
    g.tube(P.BAG, [[0, 1.0, z, 0.002, 0.002, 1], [0, 1.005, z, 0.125, 0.07, 1, 1, 0, 0.5], [0, 1.15, z - 0.012, 0.14, 0.085, 1, 1, 0, 0.5], [0, 1.33, z, 0.13, 0.072, 1, 1, 0, 0.4], [0, 1.41, z + 0.01, 0.09, 0.05, 1, 1, 0, 0.3], [0, 1.43, z + 0.012, 0.002, 0.002, 1]], fine ? 14 : 8);
    g.tube(P.BAG2, [[0, 1.02, z - 0.085, 0.09, 0.02, 1, 1, 0, 0.5], [0, 1.16, z - 0.09, 0.1, 0.022, 1, 1, 0, 0.5], [0, 1.175, z - 0.08, 0.09, 0.01, 1, 1, 0, 0.5]], 8);
    both((s) => { const e = k.coat ? 0.035 : 0.012; [[1.06, -0.15, 1.12, 0.1], [1.12, 0.1, 1.3, 0.13], [1.3, 0.13, 1.42, 0.085], [1.42, 0.085, 1.45, -0.03], [1.45, -0.03, 1.36, -0.14]].forEach(([y0, z0, y1, z1]) => { const ex = (y) => s * (y > 1.4 ? 0.105 : 0.12), q = (y, zz) => [ex(y), y + (y > 1.4 ? e * 0.5 : 0), zz + Math.sign(zz) * e]; strap(g, P.BAG2, q(y0, z0), q(y1, z1), 0.02, [0, 0.3, z1 + z0 > 0 ? 1 : -1]); }); });
  }
  if (k.bag === "sling" || k.bag === "holdall") {
    const e = k.coat ? 0.035 : 0.014, big = k.bag === "holdall";
    // strap from the right shoulder to the left hip
    // (on the body's own curve, or it would cut through a shoulder blade)
    const skin = (y) => { const i = Math.max(1, TORSO.findIndex((r) => r[0] >= y)), a = TORSO[i - 1], b = TORSO[i], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0] || 1))); return [1, 2, 3].map((n) => a[n] + (b[n] - a[n]) * t); }, N = fine ? 7 : 4;
    const on = (t, s) => { const y = 0.97 + (1.44 - 0.97) * t, [w, d, z] = skin(y), x = Math.min(w * 0.96, 0.17 - 0.275 * t); return [x, y, z + s * ((d + 0.012) * Math.sqrt(Math.max(0.12, 1 - (x / (w + 0.012)) ** 2)) + e)]; };
    const side = Array.from({ length: N + 1 }, (_, i) => i / N), pts = [...side.map((t) => on(1 - t, 1)), [0.185 + e, 0.955, 0.01], ...side.map((t) => on(t, -1)), [-0.105, 1.475 + e * 0.6, 0.0], on(1, 1)];
    for (let i = 1; i < pts.length; i++) strap(g, P.BAG2, pts[i - 1], pts[i], 0.016, [(pts[i][0] + pts[i - 1][0]) / 2, 0.2, (pts[i][2] + pts[i - 1][2]) / 2]);
    const x = 0.215 + e + (big ? 0.06 : 0.02), y = big ? 0.62 : 0.84, h = big ? 0.27 : 0.17, w = big ? 0.085 : 0.035, d = big ? 0.24 : 0.105;
    g.tube(P.BAG, [[x, y, 0.01, 0.002, 0.002, 0], [x, y + 0.005, 0.01, w * 0.85, d * 0.95, 0, 0, 0, 0.6], [x, y + h * 0.5, 0.01, w, d, 0, 0, 0, 0.5], [x, y + h * 0.95, 0.01, w * 0.7, d * 0.92, 0, 0, 0, 0.5], [x, y + h, 0.01, 0.002, 0.002, 0]], fine ? 14 : 8);
    g.tube(P.BAG2, [[x, y + h * 0.42, 0.01, w + 0.004, d + 0.004, 0, 0, 0, 0.5], [x, y + h * 0.52, 0.01, w + 0.004, d + 0.004, 0, 0, 0, 0.5]], fine ? 14 : 8);
  }
  return g.bytes();
}
/** A flat strap from a to b, lying against the chest. */
function strap(g, part, a, b, w, n) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], c = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], l = Math.hypot(...c) || 1, e = c.map((v) => (v / l) * w), N = Math.hypot(...n), m = n.map((v) => v / N);
  const q = [[a, 1], [b, 1], [b, -1], [a, 1], [b, -1], [a, -1]];
  q.forEach(([p, s]) => g.v.push([[p[0] + e[0] * s, p[1] + e[1] * s, p[2] + e[2] * s], m, 1, 1, 0, part, 0, 0]));
}

const dark = (c, k) => c.map((v) => v * k), dye = (d) => rgb01(DYES[d], [0.5, 0.5, 0.5]);
const light = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
/**
 * An outfit (lifeState wearing(): { slot: { item, dye } }) on somebody (cast.js
 * bodyLook) → { key, pal, fx } as this file draws it.
 */
export function dressOf(outfit, look, hairKind = look.hairKind) {
  const it = (s) => CLOTH[outfit[s]?.item], cutOf = (s) => it(s)?.cut || "", c = (s, d) => (outfit[s] ? dye(outfit[s].dye) : d);
  const cuts = { top: cutOf("top") || "tee", coat: cutOf("coat"), legs: cutOf("legs") || "slim", shoes: cutOf("shoes") || "low", hat: cutOf("hat"), eyes: cutOf("eyes"), neck: cutOf("neck"), wrist: cutOf("wrist"), bag: cutOf("bag"), hair: hairKind || "short" };
  const pal = new Float32Array(PAL * 3), set = (i, v) => pal.set(v, i * 3), top = c("top", [0.5, 0.5, 0.5]), coat = c("coat", top), legs = c("legs", [0.25, 0.35, 0.5]), shoe = c("shoes", [0.9, 0.9, 0.9]), hat = c("hat", [0.2, 0.2, 0.2]), neck = c("neck", [0.8, 0.8, 0.8]), bag = c("bag", [0.1, 0.1, 0.1]), white = [0.93, 0.93, 0.91];
  set(P.SKIN, look.skin); set(P.FACE, look.beardTone || look.hair); /* (the beard: the face itself is skin) */ set(P.HAIR, look.hair);
  set(P.TOP, top); set(P.TOP2, it("top")?.stripe || it("top")?.print ? white : light(top) > 0.8 ? dark(top, 0.9) : dark(top, 0.78));
  set(P.COAT, coat); set(P.COAT2, dark(coat, 0.74)); set(P.LEGS, legs); set(P.LEGS2, dark(legs, 0.75));
  set(P.SHOE, shoe); set(P.SOLE, it("shoes")?.sole ? dark(dye(it("shoes").sole), 0.6) : light(shoe) > 0.75 ? [0.8, 0.8, 0.78] : white); set(P.SOCK, white);
  set(P.HAT, hat); set(P.HAT2, cuts.hat === "straw" ? [0.12, 0.14, 0.2] : dark(hat, 0.8));
  set(P.FRAME, it("eyes")?.clear ? c("eyes") : dark(c("eyes", [0.1, 0.1, 0.1]), 0.9)); set(P.LENS, it("eyes")?.clear ? dark(look.skin, 0.96) : cuts.eyes === "wrap" ? c("eyes") : [0.07, 0.08, 0.1]);
  set(P.NECK, neck); set(P.NECK2, cuts.neck === "scarf" ? white : neck); set(P.WRIST, c("wrist", [0.1, 0.1, 0.1])); set(P.DIAL, outfit.wrist?.item === "digital" ? [0.55, 0.65, 0.55] : [0.95, 0.95, 0.92]);
  set(P.BAG, bag); set(P.BAG2, dark(bag, 0.72));
  const t = it("top"), fx = [t?.stripe ? 1 : t?.print ? 2 : cuts.top === "knit" ? 3 : cuts.top === "shirt" || cuts.top === "polo" ? 4 : 0, cuts.coat === "suit" ? 0.42 : cuts.coat === "long" ? 0.3 : cuts.coat ? 0.24 : 0, it("coat")?.shine ? 0.55 : cuts.coat === "puffer" ? 0.2 : 0.03, look.beard || 0];
  return { cuts, key: Object.values(cuts).join("|"), pal, fx };
}

/** Draws a list of dressed people: { m: joints, dress: dressOf(), far, hide }. */
export class Dressed {
  constructor(engine) {
    this.e = engine;
    this.p = new Program(engine.gl, SH.BODY_VS, FS, engine.low);
    this.pd = new Program(engine.gl, SH.BODY_DEPTH_VS, SH.DEPTH_FS);
    this.meshes = new Map();
    this.list = [];
  }
  mesh(dress, far) {
    const key = `${far ? "f" : "n"}${dress.key}`;
    let m = this.meshes.get(key);
    if (m) return (m.used = this.tick), m;
    const e = this.e, gl = e.gl, bytes = build(dress.cuts, !far), vbo = e.rawBuffer(bytes);
    m = { vbo, count: bytes.length / 28, used: this.tick, vao: e.vao(() => { e.attr(0, 3, gl.FLOAT, false, 28, 0); e.attr(1, 3, gl.BYTE, true, 28, 12); e.attr(2, 4, gl.UNSIGNED_BYTE, false, 28, 16); e.attr(3, 2, gl.FLOAT, false, 28, 20); }) };
    this.meshes.set(key, m);
    // Trying clothes on: the meshes he had on a while ago go
    if (this.meshes.size > 40) { let old = null; this.meshes.forEach((v, k) => v !== m && (!old || (v.used || 0) < (old[1].used || 0)) && (old = [k, v])); e.free(old[1]); this.meshes.delete(old[0]); }
    return m;
  }
  depth(vp) {
    const gl = this.e.gl, p = this.pd.use().m4("uVP", vp), l = p.at("uJ[0]");
    this.list.forEach((f) => { const m = this.mesh(f.dress, true); gl.uniform4fv(l, f.m); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); });
  }
  draw() {
    if (!this.list.length) return;
    this.tick = (this.tick || 0) + 1;
    const gl = this.e.gl, p = this.e.common(this.p.use()), l = p.at("uJ[0]"), pal = p.at("uPal[0]");
    this.list.forEach((f) => {
      if (f.hide) return;
      const m = this.mesh(f.dress, f.far), x = f.dress.fx;
      gl.uniform4fv(l, f.m);
      gl.uniform3fv(pal, f.dress.pal);
      p.v4("uFx", x[0], x[1], x[2], x[3]);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    });
  }
  destroy() {
    this.meshes.forEach((m) => this.e.free(m));
    this.meshes.clear();
  }
}
/** How many triangles somebody is (tests). */
export const trisOf = (dress, far) => build(dress.cuts, !far).length / 28 / 3;
