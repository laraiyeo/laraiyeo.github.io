/**
 * dressed.js — people in their own clothes: the same body as the players
 * (world3d/figure.js). What fits a body is cut out of that body and let out by
 * as much as the cloth stands off it (a shirt, trousers, a coat); what doesn't
 * (hats, collars, bags) is built from rings. What somebody has on comes from
 * lifeData.js CLOTHES `cut`, the colours from a small palette.
 * One mesh per combination of cuts, one draw per person.
 */
import * as SH from "../world3d/shaders";
import { Program } from "../world3d/program";
import { Body, bodyAttrs, CROWN_EDGE, crowned, hairPiece, J, PART, piece, rgb01, VERTEX } from "../world3d/figure";
import { BINDS } from "../world3d/rig";
import { CLOTH, DYES } from "../../playercareer/lifeData";

/** What each patch of a mesh is painted with: a place in the palette. */
const P = { SKIN: 0, FACE: 1, HAIR: 2, TOP: 3, TOP2: 4, COAT: 5, COAT2: 6, LEGS: 7, LEGS2: 8, SHOE: 9, SOLE: 10, HAT: 11, HAT2: 12, LENS: 13, FRAME: 14, NECK: 15, NECK2: 16, WRIST: 17, DIAL: 18, BAG: 19, BAG2: 20, SOCK: 21, EYE: 22 };
const PAL = 23;

const FS = `${SH.HEAD}
uniform vec3 uPal[${PAL}];
uniform vec4 uFx; // the top's pattern (1 stripes, 2 print, 3 knit, 4 buttons), how far the coat is open, how it shines, beard
out vec4 outCol;
${SH.BODY_PAINT}
void main() {
  vec3 p = vRest;
  float y = clamp((p.y - 0.855) / 0.63, 0.0, 1.0), sleeve = vAt.x;
  // An open coat: nothing down the middle of the front
  if ((vPart == ${P.COAT} || vPart == ${P.COAT2}) && sleeve < 0.02 && p.z > 0.05 && abs(p.x) < 0.2 * uFx.y * (1.25 - 0.45 * y)) discard;
  // (hair thins out to nothing at its edge)
  if (vPart == ${P.HAIR} && vAt.x < 0.22 && vAt.x < 0.22 * fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453)) discard;
  vec3 n = normalize(vNrm);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float near = smoothstep(30.0, 8.0, dist);
  vec3 c = vPart == ${P.EYE} ? vec3(1.0) : uPal[vPart];
  float spec = 0.03, gloss = 10.0, h = 0.0, fuzz = 0.5, round = atan(p.x, p.z - 0.026) / 6.2831853;
  bool flesh = false;
  if (vPart == ${P.TOP} || vPart == ${P.TOP2}) {
    int k = vPart == ${P.TOP} ? int(uFx.x + 0.5) : 0;
    if (k == 1 && fract(p.y * 13.0) < 0.42) c = uPal[${P.TOP2}];
    if (k == 2) {
      vec2 g = vec2((p.x + p.z * 0.6) * 11.0, p.y * 11.0), f = fract(g) - 0.5, q = floor(g);
      f += vec2(fract(sin(dot(q, vec2(12.9, 78.2))) * 43.7) - 0.5, fract(sin(dot(q, vec2(39.3, 11.1))) * 27.1) - 0.5) * 0.5;
      float a = atan(f.y, f.x);
      if (length(f) < 0.22 + 0.10 * cos(a * 5.0)) c = uPal[${P.TOP2}];
      if (length(f) < 0.07) c = vec3(0.95, 0.82, 0.35);
    }
    if (k == 3) { h = (0.0010 * sin(round * 6.2831853 * 34.0) + 0.0006 * sin(p.y * 420.0)) * smoothstep(7.0, 2.5, dist); c *= 0.95; }
    if (k == 4 && p.z > 0.05 && abs(p.x) < 0.013 && sleeve < 0.02) c *= abs(p.x) > 0.010 ? 0.72 : fract(p.y * 11.0) < 0.10 ? 1.35 : 0.97;
    h += folds(p, 0.0050 * mix(1.1 - 0.7 * smoothstep(0.95, 1.36, p.y), 0.5, smoothstep(0.0, 0.3, sleeve)));
  } else if (vPart == ${P.COAT} || vPart == ${P.COAT2}) { spec = uFx.z; gloss = 26.0; h = folds(p, 0.0055); }
  else if (vPart == ${P.LEGS} || vPart == ${P.LEGS2}) h = folds(p, 0.0042 + 0.003 * smoothstep(0.35, 0.10, p.y));
  else if (vPart == ${P.SHOE}) { spec = 0.16; gloss = 30.0; fuzz = 0.1; }
  else if (vPart == ${P.LENS}) { spec = 0.9; gloss = 80.0; fuzz = 0.0; }
  else if (vPart == ${P.WRIST} || vPart == ${P.NECK2} || vPart == ${P.FRAME}) { spec = 0.8; gloss = 50.0; fuzz = 0.0; }
  else if (vPart == ${P.HAIR}) {
    float s = texture(uNoise, vec2(atan(p.x, p.z - 0.05) * 2.3, p.y * 1.6 + p.z)).r, s2 = texture(uNoise, vec2(p.x * 9.0 + p.z * 5.0, p.y * 3.0)).r;
    c *= 0.62 + 0.55 * s + 0.25 * s2;
    h = 0.0022 * (s + s2);
    spec = 0.12; gloss = 26.0;
  } else if (vPart == ${P.SKIN}) {
    flesh = true; fuzz = 0.0;
    if (p.y < 0.79 && abs(p.x) > 0.14 && p.y > 0.6) c = mix(c, c * vec3(1.06, 0.88, 0.84), smoothstep(0.76, 0.72, p.y) * 0.7);
  } else if (vPart == ${P.FACE}) { c = faceOf(uPal[${P.SKIN}], uPal[${P.HAIR}], uPal[${P.FACE}], uFx.w, spec, gloss); flesh = true; fuzz = 0.0; }
  else if (vPart == ${P.EYE}) { c = eyeOf(spec, gloss); fuzz = 0.0; }
  if (h != 0.0 && near > 0.01) n = normalize(mix(n, bumped(n, vPos, h), near));
  if (dot(n, v) < -0.2) n = -n;
  c *= c;
  if (uWet > 0.0) { c *= 1.0 - 0.18 * uWet; spec += 0.10 * uWet; gloss = max(gloss, 26.0); }
  vec3 shine;
  float ao = (0.34 + 0.66 * vAt.y) * (0.72 + 0.28 * smoothstep(0.0, 0.9, vPos.y));
  vec3 L = lightOn(vPos, n, v, ao, 1.0, spec, gloss, shine);
  L *= 0.6 + 0.4 * vAt.y;
  if (flesh) L = skinLight(L, n, v);
  L += uSky * pow(1.0 - max(dot(n, v), 0.0), 3.0) * (0.24 + 0.3 * fuzz) * vAt.y;
  outCol = vec4(finish(c * L + shine * vAt.y, dist), 1.0);
}`;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Round the middle of a body in a shirt: [y, half width, half depth, z of its middle, joint a, joint b, weight of b]
const TORSO = [[0.86, 0.222, 0.138, 0.022, J.HIPS], [0.92, 0.207, 0.142, 0.018, J.HIPS], [0.98, 0.2, 0.144, 0.018, J.HIPS, J.SPINE, 0.4], [1.04, 0.189, 0.143, 0.024, J.HIPS, J.SPINE, 0.7], [1.1, 0.176, 0.13, 0.036, J.SPINE], [1.16, 0.172, 0.123, 0.036, J.SPINE, J.CHEST, 0.5], [1.22, 0.177, 0.125, 0.031, J.CHEST], [1.28, 0.183, 0.13, 0.03, J.CHEST], [1.34, 0.18, 0.132, 0.028, J.CHEST], [1.4, 0.17, 0.127, 0.022, J.CHEST], [1.46, 0.125, 0.108, 0.014, J.CHEST]];

const cuts = {};
/** A piece of the modelled body taken apart: places (as modelled and at rest), normals, what's where, and its triangles by part. */
function taken(name) {
  if (cuts[name]) return cuts[name];
  const { v, i } = piece(name), n = v.length / VERTEX, p16 = new Int16Array(v.buffer, v.byteOffset, v.length >> 1), i8 = new Int8Array(v.buffer, v.byteOffset, v.length);
  const o = { n, p: new Float32Array(n * 3), r: new Float32Array(n * 3), q: new Float32Array(n * 3), t: new Float32Array(n), v, tris: {} };
  for (let k = 0; k < n; k++) {
    const b = k * VERTEX;
    for (let a = 0; a < 3; a++) { o.p[k * 3 + a] = p16[(b >> 1) + a] / 8000; o.q[k * 3 + a] = i8[b + 8 + a] / 127; }
    o.t[k] = v[b + 6] / 255;
    for (let c = 0; c < 4; c++) {
      const w = v[b + 16 + c] / 255, m = v[b + 12 + c] * 12;
      if (w) for (let a = 0; a < 3; a++) o.r[k * 3 + a] += w * (BINDS[m + a * 4] * o.p[k * 3] + BINDS[m + a * 4 + 1] * o.p[k * 3 + 1] + BINDS[m + a * 4 + 2] * o.p[k * 3 + 2] + BINDS[m + a * 4 + 3]);
    }
  }
  for (let k = 0; k < i.length; k += 3) { const part = v[i[k] * VERTEX + 11]; (o.tris[part] ||= []).push(i[k], i[k + 1], i[k + 2]); }
  return (cuts[name] = o);
}
/** Cloth and skin put together: vertices (as figure.js has them) and triangles. */
class Tailor {
  constructor() {
    this.v = new Uint8Array(VERTEX * 4096);
    this.n = 0;
    this.i = [];
  }
  room(k) {
    if ((this.n + k) * VERTEX <= this.v.length) return;
    const b = new Uint8Array(Math.max(this.v.length * 2, (this.n + k) * VERTEX));
    b.set(this.v);
    this.v = b;
  }
  /**
   * The parts of a piece, painted `code`, let out by `ease` metres (a number or
   * (y, t, x, z) => metres, at rest) and cut where `keep` ((y, t, x, z) => metres
   * or so) goes below nought. at: what's written along it (the sleeve: > 0)
   */
  cut(name, parts, code, ease = 0, keep = null, at = null) {
    const o = taken(name), got = new Map(), p16 = () => new Int16Array(this.v.buffer);
    const val = (k) => (keep ? keep(o.r[k * 3 + 1], o.t[k], Math.abs(o.r[k * 3]), o.r[k * 3 + 2]) : 1);
    const put = (k) => {
      let i = got.get(k);
      if (i !== undefined) return i;
      this.room(1);
      i = this.n++;
      got.set(k, i);
      const b = i * VERTEX, a = k * VERTEX, y = o.r[k * 3 + 1], e = typeof ease === "function" ? ease(y, o.t[k], Math.abs(o.r[k * 3]), o.r[k * 3 + 2]) : ease;
      this.v.set(o.v.subarray(a, a + VERTEX), b);
      const over = part_ === PART.SHIRT && o.t[k] <= 0.02;
      // (round the hips cloth stands straight out: along its own folds it would tear)
      const q = over ? clamp((1.12 - y) / 0.12, 0, 1) : 0, rx = o.r[k * 3], rz = o.r[k * 3 + 2] - 0.02, rl = Math.hypot(rx, rz) || 1;
      if (e) { const w = p16(); for (let c = 0; c < 3; c++) w[(b >> 1) + c] = Math.round((o.p[k * 3 + c] + (o.q[k * 3 + c] * (1 - q) + (c === 0 ? rx / rl : c === 2 ? rz / rl : 0) * q) * e) * 8000); }
      // (…and hangs from the waist: it goes with the legs only a little)
      if (over) for (let c = 0; c < 4; c++) if (this.v[b + 12 + c] === J.LT || this.v[b + 12 + c] === J.RT) {
        const give = Math.round(this.v[b + 16 + c] * 0.7);
        for (let d = 0; d < 4; d++) if (d !== c && (this.v[b + 12 + d] === J.HIPS || (d > c && !this.v[b + 16 + d]))) { this.v[b + 12 + d] = J.HIPS; this.v[b + 16 + d] += give; this.v[b + 16 + c] -= give; break; }
      }
      if (at != null) this.v[b + 6] = Math.round(255 * (typeof at === "function" ? at(o.t[k]) : at));
      this.v[b + 11] = code;
      return i;
    };
    // (a new corner on the edge a–b: k of the way; it takes the joints of the nearer one, so nothing tears)
    const mid = (a, b, k) => {
      const A = put(a), B = put(b), key = a < b ? `${a}|${b}` : `${b}|${a}`;
      let i = got.get(key);
      if (i !== undefined) return i;
      this.room(1);
      i = this.n++;
      got.set(key, i);
      const w = p16(), d = i * VERTEX, x = A * VERTEX, y = B * VERTEX, v = this.v;
      v.copyWithin(d, x, x + VERTEX);
      for (let c = 0; c < 3; c++) w[(d >> 1) + c] = Math.round(w[(x >> 1) + c] * (1 - k) + w[(y >> 1) + c] * k);
      v[d + 6] = v[x + 6] * (1 - k) + v[y + 6] * k; v[d + 7] = v[x + 7] * (1 - k) + v[y + 7] * k;
      const J4 = new Map();
      for (let c = 0; c < 4; c++) { J4.set(v[x + 12 + c], (J4.get(v[x + 12 + c]) || 0) + v[x + 16 + c] * (1 - k)); J4.set(v[y + 12 + c], (J4.get(v[y + 12 + c]) || 0) + v[y + 16 + c] * k); }
      const top = [...J4].sort((q, z) => z[1] - q[1]).slice(0, 4), all = top.reduce((q, z) => q + z[1], 0) || 1;
      for (let c = 0; c < 4; c++) { v[d + 12 + c] = top[c]?.[0] || 0; v[d + 16 + c] = Math.round(((top[c]?.[1] || 0) / all) * 255); }
      return i;
    };
    let part_ = 0;
    parts.forEach((part) => {
      part_ = part;
      const T = o.tris[part] || [];
      for (let k = 0; k < T.length; k += 3) {
        const q = [T[k], T[k + 1], T[k + 2]], d = keep ? q.map(val) : null;
        if (!d || (d[0] >= 0 && d[1] >= 0 && d[2] >= 0)) { this.i.push(put(q[0]), put(q[1]), put(q[2])); continue; }
        if (d[0] < 0 && d[1] < 0 && d[2] < 0) continue;
        const out = [];
        for (let a = 0; a < 3; a++) {
          const b = (a + 1) % 3;
          if (d[a] >= 0) out.push(put(q[a]));
          if (d[a] >= 0 !== d[b] >= 0) out.push(d[a] >= 0 ? mid(q[a], q[b], d[a] / (d[a] - d[b])) : mid(q[b], q[a], d[b] / (d[b] - d[a])));
        }
        for (let a = 2; a < out.length; a++) this.i.push(out[0], out[a - 1], out[a]);
      }
    });
  }
  /** What was built from rings (a Body). */
  sew(g) {
    const b = g.bytes(), n = b.length / VERTEX;
    this.room(n);
    this.v.set(b, this.n * VERTEX);
    for (let k = 0; k < n; k++) this.i.push(this.n + k);
    this.n += n;
  }
  done() {
    return { v: this.v.slice(0, this.n * VERTEX), i: new Uint16Array(this.i) };
  }
}

/** The mesh of somebody dressed in these cuts. key: { top, coat, legs, shoes, hat, eyes, neck, wrist, bag, hair, crown } */
export function build(k, fine) {
  const T = new Tailor(), raw = new Body(), S = fine ? 16 : 8, me = fine ? "body0" : "body1", own = fine ? "wear0" : "wear1"; // (own: a long-sleeved top and long trousers, modelled on the same body)
  // The rings below were drawn round a plainer body: moved to where this one is (a hat to the head, a bag to the back)
  const onto = ([x, y, z, w, d, a, b, ...o]) => {
    if (a === J.HEAD) return [x, 1.688 + (y - 1.653) * 0.88, z + 0.05, w * 0.985, d * 0.985, a, b ?? a, ...o];
    if (a === J.LF) return [x - 0.014, y - 0.045, z + 0.012, w, d, a, b ?? a, ...o];
    return [x, y * 1.008 + (y > 1.4 ? 0.006 : 0), z * 1.04 + 0.022, w, d, a, b ?? a, ...o];
  };
  const g = { v: raw.v, tube: (part, rings, seg, o) => raw.tube(part, rings.map(onto), seg, o) };
  const torso = (part, rows, grow, o = {}) => raw.tube(part, rows.map(([y, w, d, z, a, b, q]) => { const e = typeof grow === "function" ? grow(y) : grow; return [0, y, z, w + e, d + e, a, b ?? a, q || 0, 0.2]; }), S, { v: () => 0, ...o });
  const both = (fn) => [1, -1].forEach(fn);
  const short = !k.coat && ["tee", "polo", "holiday"].includes(k.top), hot = k.legs === "shorts";
  // ── Skin ──
  T.cut(me, [PART.HEAD], P.FACE);
  T.cut(me, [PART.EYE], P.EYE);
  T.cut(me, [PART.HAND], P.SKIN);
  if (short) T.cut(me, [PART.ARM], P.SKIN);
  if (hot) T.cut(me, [PART.LEG], P.SKIN, 0, k.shoes === "high" ? (y) => y - 0.13 : null);
  // ── Trousers: off the hips, then down each leg ──
  if (hot) T.cut(me, [PART.SHORTS], P.LEGS, (y) => (y > 0.87 ? -0.008 : 0.002), null, 0);
  else {
    const wide = k.legs === "wide", hem = wide ? 0.05 : 0.082;
    const loose = { slim: () => -0.002, cuff: (y) => 0.007 * clamp((0.85 - y) / 0.2, 0, 1) - 0.007 * clamp((0.19 - y) / 0.06, 0, 1), wide: (y) => 0.004 + 0.034 * clamp((0.86 - y) / 0.75, 0, 1) }[k.legs] || (() => 0.002);
    T.cut(own, [PART.SHORTS], P.LEGS, (y) => { const q = clamp((y - 0.865) / 0.035, 0, 1); return loose(y) * (1 - q) - 0.017 * q; }, (y) => y - (k.legs === "cuff" ? 0.125 : hem), 0);
    if (k.legs === "cuff") T.cut(own, [PART.SHORTS], P.LEGS2, -0.001, (y) => Math.min(y - 0.085, 0.130 - y), 0);
    T.cut(me, [PART.LEG], P.SOCK, 0.002, (y) => 0.16 - y, 0);
  }
  // ── Shoes: the foot let out, on a sole ──
  const row = (s) => ([y, w, d, z]) => [s * (0.112 + (z - 0.08) * 0.12), y, z, w, d, s > 0 ? J.LB : J.RB, s > 0 ? J.LB : J.RB, 0, 0.15], seg = fine ? 14 : 7;
  if (k.shoes === "slide") {
    T.cut(me, [PART.BOOT], P.SOCK, 0.001);
    both((s) => raw.tube(P.SHOE, [[0.082, 0.032, 0.03, 0.115], [0.075, 0.053, 0.045, 0.118], [0.03, 0.058, 0.048, 0.118]].map(row(s)), seg));
  } else {
    T.cut(me, [PART.BOOT], P.SHOE, 0.004);
    if (k.shoes === "high") T.cut(me, [PART.LEG], P.SHOE, (y) => 0.011 + (y > 0.165 ? 0.003 : 0), (y) => 0.175 - y, 0);
    else if (hot) T.cut(me, [PART.LEG], P.SOCK, 0.0025, (y) => 0.15 - y, 0);
    if (fine) both((s) => { for (let i = 0; i < 4; i++) raw.tube(P.SOLE, [[0.087 - i * 0.0085, 0.022, 0.004, 0.072 + i * 0.022], [0.093 - i * 0.0085, 0.019, 0.004, 0.072 + i * 0.022]].map(row(s)), 5); }); // laces
  }
  both((s) => raw.tube(P.SOLE, [[0.036, 0.057, 0.149, 0.083], [0.002, 0.056, 0.147, 0.083], [0.0, 0.002, 0.002, 0.083]].map(row(s)), seg));
  // ── Top ── (the shirt he's modelled in for a tee, the long-sleeved one for the rest)
  const thick = { tee: 0, polo: 0.001, long: 0.001, shirt: 0.003, holiday: 0.006, zip: 0.006, roll: 0, knit: 0.012, hoodie: 0.016 }[k.top] ?? 0.002;
  const fit = k.coat ? Math.min(thick, 0.002) - 0.004 : thick;
  if (short) T.cut(me, [PART.SHIRT], P.TOP, fit);
  else if (k.coat) T.cut(me, [PART.SHIRT], P.TOP, fit, (y, t, x, z) => Math.min(0.10 - t, z - 0.02, y - 0.876)); // (what shows between a coat's fronts)
  else {
    T.cut(own, [PART.SHIRT], P.TOP, (y, t) => fit * (t > 0.02 ? 0.7 : 1), (y, t) => (t > 0.02 ? 0.94 - t : y - 0.874));
    T.cut(me, [PART.ARM], P.TOP2, 0.0135 + fit * 0.7, (y, t) => t - 0.925);
  }
  if (["hoodie", "knit", "zip"].includes(k.top) && !k.coat) T.cut(own, [PART.SHIRT], P.TOP2, fit + 0.0035, (y, t) => (t > 0.02 ? -1 : 0.915 - y));
  const collar = (rows, part = P.TOP2) => raw.tube(part, rows.map(([y, w, d, z, sq]) => [0, y, z, w, d, J.CHEST, J.NECK, clamp((y - 1.47) * 6, 0, 0.4), sq || 0]), S, { v: () => 0 });
  // (…open at the throat, and lower there)
  const open = (rows, part) => {
    const from = raw.v.length;
    collar(rows, part);
    const V = raw.v.splice(from);
    for (let i = 0; i < V.length; i += 3) if (!V.slice(i, i + 3).every(([p]) => p[2] > 0.05 && Math.abs(p[0]) < 0.045)) raw.v.push(...V.slice(i, i + 3).map((q) => [[q[0][0], q[0][1] - 0.022 * clamp(q[0][2] / 0.09, 0, 1) + 0.016 * clamp(-q[0][2] / 0.07, 0, 1), q[0][2]], ...q.slice(1)]));
  };
  if (k.top === "roll") collar([[1.462, 0.098, 0.094, 0.012], [1.50, 0.078, 0.078, 0.010], [1.55, 0.071, 0.072, 0.012], [1.545, 0.062, 0.064, 0.012]], P.TOP);
  else if (["polo", "shirt", "holiday"].includes(k.top)) open([[1.448, 0.112, 0.108, 0.018], [1.492, 0.096, 0.094, 0.010], [1.534, 0.080, 0.082, 0.000], [1.522, 0.071, 0.073, 0.002]], k.top === "holiday" ? P.TOP : P.TOP2);
  else if (k.top === "zip") collar([[1.448, 0.110, 0.104, 0.014], [1.535, 0.083, 0.084, 0.008], [1.541, 0.074, 0.075, 0.008]], P.TOP);
  if (k.top === "hoodie") raw.tube(P.TOP, [[0, 1.39, -0.085, 0.06, 0.02, 1, 1], [0, 1.43, -0.10, 0.115, 0.05, 1, 1], [0, 1.485, -0.082, 0.128, 0.06, 1, 1], [0, 1.53, -0.055, 0.10, 0.05, 1, 1], [0, 1.525, -0.045, 0.055, 0.03, 1, 1]], S, { v: () => 0 }); // the hood, down
  // ── Jacket or coat ──
  if (k.coat) {
    const puff = k.coat === "puffer", long = k.coat === "long", C = puff ? 0.036 : long ? 0.022 : k.coat === "suit" ? 0.012 : 0.018;
    const quilt = (y) => (puff ? 0.007 * Math.abs(Math.sin(y * 52)) : 0), hem = long ? 0.46 : k.coat === "suit" ? 0.74 : 0.84, near = (y) => clamp((1.50 - y) / 0.06, 0.25, 1);
    T.cut(own, [PART.SHIRT], P.COAT, (y, t) => (t > 0.02 ? (C + quilt(y)) * 0.75 : (C + quilt(y)) * near(y)), (y, t) => (t > 0.02 ? 0.95 - t : y - 0.872));
    T.cut(me, [PART.ARM], P.COAT2, 0.017 + C * 0.75, (y, t) => t - 0.93);
    if (hem < 0.8) {
      const rows = [], N = long ? 6 : 3, from = raw.v.length;
      for (let i = 0; i <= N; i++) { const y = hem + (i * (0.90 - hem)) / N; rows.push([y, 0.215 + (0.90 - y) * 0.075, 0.142 + (0.90 - y) * 0.075, 0.02, J.HIPS]); }
      torso(P.COAT, rows, C);
      for (let i = from; i < raw.v.length; i++) { // the skirt goes with the legs
        const q = raw.v[i], [x, y] = q[0];
        if (y > 0.86) continue;
        q[2] = J.HIPS; q[3] = x > 0 ? J.LT : J.RT; q[4] = clamp((0.88 - y) * 2.2, 0, 0.72) * clamp(Math.abs(x) / 0.09, 0, 1);
      }
    } else T.cut(own, [PART.SHIRT], P.COAT2, (y) => C + quilt(0.9) + 0.004, (y, t) => (t > 0.02 ? -1 : 0.912 - y));
    if (long || k.coat === "suit") open([[1.39, 0.118, 0.142, 0.03], [1.47, 0.112, 0.115, 0.012], [1.53, 0.088, 0.09, -0.004], [1.515, 0.078, 0.08, 0.0]], P.COAT2);
    else collar([[1.45, 0.118, 0.112, 0.012], [puff ? 1.56 : 1.535, 0.094, 0.096, 0.008], [puff ? 1.555 : 1.53, 0.080, 0.083, 0.008]], P.COAT2);
  }
  // ── Hair and hats ──
  const bulky = ["short", "quiff", "afro", "bun", "mohawk", "curtains", "fade", "halfUp", "topLocs", "puff", "shortAfro"].includes(k.hair);
  const worn = k.hat && bulky ? "buzz" : k.hair;
  if (worn !== "none" && hairPiece(worn, !fine)) T.cut(`hair${fine ? 0 : 1}:${taken_(worn, fine)}`, [PART.HAIR], P.HAIR);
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
        for (let i = 0; i < m; i++) { const a = (i / m) * 6.2832, b = ((i + 1) / m) * 6.2832, sq = (c) => (round ? c : Math.sign(c) * Math.abs(c) ** 0.55), pt = (t) => [x + sq(Math.cos(t)) * (w + e), 1.652 + sq(Math.sin(t)) * (h + e), zz - Math.abs(x + Math.cos(t) * w) * 0.25]; [[x, 1.652, zz - Math.abs(x) * 0.25], pt(a), pt(b)].forEach((q) => { const p = [q[0], 1.688 + (q[1] - 1.652) * 0.95, q[2] + 0.058]; g.v.push([p, [s * 0.2, 0, 0.98], 2, 2, 0, e ? P.FRAME : P.LENS, 0, 0]); }); }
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
    const e = k.coat ? 0.045 : 0.028 + thick, big = k.bag === "holdall";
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
  T.sew(raw);
  return crowned(T.done(), k.crown, CROWN_EDGE[fine ? 0 : 1]); // (the head, the hair and the hat at once)
}
/** Which hair there is a model of. */
const taken_ = (kind, fine) => { try { piece(`hair${fine ? 0 : 1}:${kind}`); return kind; } catch { return "short"; } };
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
  const cuts = { top: cutOf("top") || "tee", coat: cutOf("coat"), legs: cutOf("legs") || "slim", shoes: cutOf("shoes") || "low", hat: cutOf("hat"), eyes: cutOf("eyes"), neck: cutOf("neck"), wrist: cutOf("wrist"), bag: cutOf("bag"), hair: hairKind || "short", ...(look.crown ? { crown: look.crown } : null) };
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
    this.p = new Program(engine.gl, SH.bodyVS(), FS, engine.low);
    this.pd = new Program(engine.gl, SH.BODY_DEPTH_VS, SH.DEPTH_FS);
    this.meshes = new Map();
    this.list = [];
  }
  mesh(dress, far) {
    const key = `${far ? "f" : "n"}${dress.key}`;
    let m = this.meshes.get(key);
    if (m) return (m.used = this.tick), m;
    const e = this.e, gl = e.gl, { v, i } = build(dress.cuts, !far), vbo = e.rawBuffer(v), ibo = gl.createBuffer();
    m = { vbo, ibo, count: i.length, used: this.tick, vao: e.vao(() => { bodyAttrs(e); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); }) };
    this.meshes.set(key, m);
    // Trying clothes on: the meshes he had on a while ago go
    if (this.meshes.size > 40) { let old = null; this.meshes.forEach((v, k) => v !== m && (!old || (v.used || 0) < (old[1].used || 0)) && (old = [k, v])); this.drop(old[1]); this.meshes.delete(old[0]); }
    return m;
  }
  drop(m) {
    this.e.gl.deleteBuffer(m.ibo);
    this.e.free(m);
  }
  depth(vp) {
    const gl = this.e.gl, p = this.pd.use().m4("uVP", vp), l = p.at("uJ[0]");
    gl.uniform4fv(p.at("uB[0]"), BINDS);
    this.list.forEach((f) => { const m = this.mesh(f.dress, true); gl.uniform4fv(l, f.m); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); });
  }
  draw() {
    if (!this.list.length) return;
    this.tick = (this.tick || 0) + 1;
    const gl = this.e.gl, p = this.e.common(this.p.use()), l = p.at("uJ[0]"), pal = p.at("uPal[0]");
    gl.uniform4fv(p.at("uB[0]"), BINDS);
    this.list.forEach((f) => {
      if (f.hide) return;
      const m = this.mesh(f.dress, f.far), x = f.dress.fx;
      gl.uniform4fv(l, f.m);
      gl.uniform3fv(pal, f.dress.pal);
      p.v4("uFx", x[0], x[1], x[2], x[3]);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    });
  }
  destroy() {
    this.meshes.forEach((m) => this.drop(m));
    this.meshes.clear();
  }
}
/** How many triangles somebody is (tests). */
export const trisOf = (dress, far) => build(dress.cuts, !far).i.length / 3;
