/**
 * draw.js — a face's shapes as SVG path data, in the 100 × 100 space the
 * portraits use (head about x 30..70, y 19..65). Pure, so it can be checked
 * without drawing anything.
 */
import { BANDS, mixHex } from "./traits";
import { bandPath, crownOf, crownPath, topOf } from "./crown";

const n1 = (v) => Math.round(v * 10) / 10;
/** A smooth closed shape through points (Catmull–Rom → Béziers). */
export function blob(p, tight = 1) {
  const N = p.length;
  let d = `M${n1(p[0][0])} ${n1(p[0][1])}`;
  for (let i = 0; i < N; i++) {
    const a = p[(i + N - 1) % N], b = p[i], c = p[(i + 1) % N], e = p[(i + 2) % N], k = tight / 6;
    d += `C${n1(b[0] + (c[0] - a[0]) * k)} ${n1(b[1] + (c[1] - a[1]) * k)} ${n1(c[0] - (e[0] - b[0]) * k)} ${n1(c[1] - (e[1] - b[1]) * k)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return d + "Z";
}
const mirror = (right) => [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [100 - x, y])];

/** Half widths of the head: temples, cheekbones, jaw, chin; and how long it is. */
export function headSize(t) {
  const S = {
    oval: [19.6, 20, 15.6, 6.5, 65], round: [20.2, 21.2, 17.6, 8, 63.5], square: [20, 20.2, 18.4, 10, 64.5], long: [18.6, 18.8, 15, 6.8, 67.5],
    heart: [20.8, 20, 13.6, 5.2, 65.5], diamond: [18.4, 21, 14.6, 5.6, 65.5], wide: [21, 21.6, 18, 9, 64],
    narrow: [17.6, 17.8, 13.8, 5.8, 66], strong: [19.8, 20.2, 18.8, 11.4, 67], soft: [19.4, 20.8, 16.4, 9, 63], hollow: [19.4, 20.8, 13.6, 7.4, 66.5],
  }[t.shape] || [19.6, 20, 15.6, 6.5, 65];
  return { T: S[0], C: S[1] + (t.cheek - 0.5) * 0.8, J: S[2] + (t.jaw - 0.5) * 2, H: S[3] + (t.jaw - 0.5) * 1.6, B: S[4] };
}
/** A path that goes with the top of his head (crown.js), if that has another shape. */
const crowned = (t, d) => { const k = crownOf(t); return k ? crownPath(k, headSize(t).T, d) : d; };
/** How high his head goes, with his hair. */
export function headTop(t) {
  const h = hairLayers(t);
  return Math.min(topOf(headPath(t)), ...[...h.back, ...h.front].map((l) => topOf(l.d) - (l.w || 0) / 2));
}
/** How much smaller a portrait is drawn (from the chin up) for a tall head and what's on it to fit. */
export const headFit = (t) => (crownOf(t) ? Math.min(1, 63 / (66 - headTop(t))) : 1);
export function headPath(t) {
  const { T, C, J, H, B } = headSize(t);
  return crowned(t, blob(mirror([[50, 19], [50 + T * 0.72, 22.4], [50 + T, 33], [50 + C, 45], [50 + J, 55.5], [50 + H, B - 1.8], [50, B]])));
}
/** What shows a bare crown's shape from in front, where its outline can't. */
export function crownShade(t) {
  const d = { 3: "M36.4 23.4Q50 21.8 63.6 23.4", 4: "M46.4 27Q48.4 23 49.2 20.6M54 27.4Q52.4 24 51.4 21.6", 7: "M35.4 29.4Q41 23.2 50 23Q59 23.2 64.6 29.4", 8: "M35.4 27.6Q38 23.6 41.4 26M44 24.6Q47 20.8 50.4 23.4M56 25.4Q59.6 21.8 62.6 25.6M50 29.4Q53 26.8 56 28.8", 9: "M50 20.4Q48.9 24 50 27.4" }[t.crown];
  return d ? crowned(t, d) : null;
}

/** Hair over the forehead: outside edge `up` above the crown, down to `y0`, and the hairline. */
function cap(t, { up = 4, out = 1.2, y0 = 40, line = "round", at = 28, side = 2.6, lift = 0 }) {
  const { T } = headSize(t), x = T + out;
  const top = [[50 - x, y0], [50 - x - 0.4, 31], [50 - x * 0.82, 21.5 - up * 0.7], [50 - x * 0.35, 18.6 - up - lift * 0.4], [50 + x * 0.35, 18.6 - up + lift * 0.4], [50 + x * 0.82, 21.5 - up * 0.7], [50 + x + 0.4, 31], [50 + x, y0]];
  const i = T - side;
  const L = {
    round: [[50 + i, 36], [50 + i * 0.62, at + 0.8], [50, at - 1], [50 - i * 0.62, at + 0.8], [50 - i, 36]],
    straight: [[50 + i, 35], [50 + i * 0.86, at], [50, at], [50 - i * 0.86, at], [50 - i, 35]],
    peak: [[50 + i, 35.5], [50 + i * 0.6, at - 2.4], [50, at + 2.4], [50 - i * 0.6, at - 2.4], [50 - i, 35.5]],
    receding: [[50 + i, 35], [50 + i * 0.62, at - 5.5], [50, at + 0.5], [50 - i * 0.62, at - 5.5], [50 - i, 35]],
    side: [[50 + i, 36], [50 + i * 0.55, at + 3], [50 - i * 0.2, at - 1.5], [50 - i * 0.55, at - 5], [50 - i, 34]],
    fringe: [[50 + i, 37], [50 + i * 0.7, at + 5], [50 + i * 0.1, at + 6.5], [50 - i * 0.6, at + 4.5], [50 - i, 37]],
  }[line];
  const pts = [...top, ...L];
  return blob(t.flip ? pts.map(([a, b]) => [100 - a, b]) : pts, 0.95);
}
const dots = (list, r) => list.map(([x, y]) => `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join("");

/**
 * Hair as layers: { back: [...], front: [...] }, each { d, fill, op } or
 * { d, stroke, w, op } (behind the head / over it).
 */
export function hairLayers(t) {
  const c = t.hairTone, dk = mixHex(c, "#000000", 0.35), lt = mixHex(c, "#FFFFFF", 0.16);
  const { T } = headSize(t), back = [], front = [];
  const f = (d, fill = c, op = 1) => front.push({ d, fill, op });
  const b = (d, fill = c, op = 1) => back.push({ d, fill, op });
  const s = (d, stroke = lt, w = 1, op = 0.55) => front.push({ d, stroke, w, op });
  const X = (v) => (t.flip ? 100 - v : v);
  const fade = (y = 42) => f(cap(t, { up: 0.4, out: 0.2, y0: y, at: 27, line: "round", side: 3 }), c, 0.42); // close-cropped sides
  switch (t.cut) {
    case "buzz": f(cap(t, { up: 1, out: 0.4, y0: 40, at: 27 }), c, 0.82); break;
    case "induction": f(cap(t, { up: 0.3, out: 0, y0: 39, at: 27, line: "peak" }), c, 0.5); break;
    case "recedingBuzz": f(cap(t, { up: 0.8, out: 0.2, y0: 40, at: 27, line: "receding" }), c, 0.72); break;
    case "skinFade": f(cap(t, { up: 0.3, out: 0, y0: 38, at: 27 }), c, 0.32); f(cap(t, { up: 2.4, out: -0.4, y0: 28, at: 26.5, line: "straight", side: 3 })); break;
    case "lineUp": f(cap(t, { up: 1.4, out: 0.5, y0: 42, at: 28.5, line: "straight", side: 2.2 }), c, 0.94); s(`M${n1(50 - T + 3)} 28.6H${n1(50 + T - 3)}`, dk, 0.8, 0.5); break;
    case "mohawk": f(cap(t, { up: 0.3, out: 0, y0: 40, at: 27 }), c, 0.3); f(blob([[45, 29], [43.6, 20], [44, 10], [48, 7], [52, 7], [56, 10], [56.4, 20], [55, 29], [50, 30.5]])); s("M48 10V26M52 10V26"); break;
    case "short": f(cap(t, { up: 4, y0: 41, at: 27.5 })); s(`M${X(39)} 20Q${X(47)} 16 ${X(58)} 18.5`); break;
    case "sidePart": f(cap(t, { up: 4.6, y0: 42, at: 26.5, line: "side", lift: 3 })); s(`M${X(40.5)} 15.6Q${X(41)} 21 ${X(39.5)} 24.6`, dk, 1.1, 0.8); s(`M${X(44)} 16.5Q${X(56)} 15 ${X(64)} 24`); break;
    case "crop": f(cap(t, { up: 3.4, y0: 40, at: 30.5, line: "straight", side: 2.4 })); s("M41 25V30M46 24V30.4M51 24V30.4M56 24V30.2M60.5 25V30", dk, 0.9, 0.55); break;
    case "curtains": f(cap(t, { up: 5, out: 2, y0: 46, at: 25, line: "receding", side: 3.4 })); s("M50 14Q46 19 40 23.5M50 14Q54 19 60 23.5", dk, 1, 0.6); break;
    case "slick": f(cap(t, { up: 4.4, out: 0.8, y0: 41, at: 25.4, line: "peak" })); s("M42 24Q44 17 47 15M50 25V14.6M58 24Q56 17 53 15", lt, 1, 0.6); break;
    case "mop": f(cap(t, { up: 5.4, out: 2.6, y0: 47, at: 29, line: "fringe", side: 2 })); s(`M${X(42)} 18Q${X(40)} 26 ${X(44)} 33M${X(52)} 16Q${X(50)} 26 ${X(53)} 34M${X(60)} 19Q${X(60)} 27 ${X(62)} 33`, dk, 0.9, 0.45); break;
    case "long":
      b(blob([[50, 13], [28, 20], [25, 42], [26, 62], [31, 74], [41, 72], [50, 66], [59, 72], [69, 74], [74, 62], [75, 42], [72, 20]]));
      f(cap(t, { up: 5, out: 2.2, y0: 50, at: 26, line: "side", side: 3 })); s(`M${X(30)} 34Q${X(28.5)} 48 ${X(30)} 62M${X(70)} 34Q${X(71.5)} 48 ${X(70)} 62`, dk, 1, 0.5); break;
    case "quiff": f(cap(t, { up: 5, y0: 40, at: 26.5, lift: -5 })); f(blob([[X(34), 25], [X(38), 13], [X(50), 7.5], [X(63), 9.5], [X(67), 18], [X(62), 24], [X(50), 26]])); s(`M${X(42)} 21Q${X(47)} 12 ${X(60)} 12`); break;
    case "spiky": f(cap(t, { up: 2.4, y0: 40, at: 27.5 })); f("M31 27L33 13L38 19L41 8L46 17L50 5L54 17L59 8L62 19L67 13L69 27Q50 20 31 27Z"); break;
    case "pompadour": f(cap(t, { up: 3, out: 0.4, y0: 40, at: 26 }), c, 0.8); f(blob([[33, 26], [32, 15], [41, 6.5], [54, 5], [66, 10], [68, 20], [65, 26], [50, 22]])); s("M38 18Q46 9 60 11M40 22Q50 14 63 17"); break;
    case "fauxHawk": fade(); f(blob([[39, 27], [38, 17], [44, 9], [50, 5], [56, 9], [62, 17], [61, 27], [50, 25]])); s("M46 11L44 23M50 8V23M54 11L56 23", dk, 1, 0.5); break;
    case "undercut": fade(43); f(cap(t, { up: 5.6, out: -0.6, y0: 28, at: 25.6, line: "side", lift: 4, side: 3 })); s(`M${X(42)} 16Q${X(54)} 11 ${X(65)} 21`); break;
    case "bun": b(dots([[50, 9]], 7.4)); f(cap(t, { up: 2.6, out: 0.5, y0: 40, at: 25.6, line: "peak" })); s("M41 25Q45 17 49 14.5M59 25Q55 17 51 14.5", dk, 0.9, 0.55); s("M44.5 14.6Q50 17 55.5 14.6", dk, 1.6, 0.8); break;
    case "ponytail": b(blob([[X(63), 14], [X(76), 20], [X(80), 38], [X(78), 58], [X(72), 66], [X(72), 48], [X(68), 28]])); f(cap(t, { up: 3, out: 0.6, y0: 41, at: 25.6, line: "peak" })); s(`M${X(40)} 24Q${X(50)} 15 ${X(64)} 17`, dk, 0.9, 0.55); break;
    case "afro": b(dots([[50, 35]], 28)); f(cap(t, { up: 8, out: 5, y0: 40, at: 27.5 })); break;
    case "curls": {
      b(dots([[31, 32], [69, 32], [28, 43], [72, 43], [30, 53], [70, 53], [36, 20], [64, 20]], 6.4));
      f(dots([[34, 25], [40, 18.5], [47, 15.5], [54, 15.5], [61, 18.5], [67, 25], [44, 24], [51, 22.5], [58, 24]], 5.4)); s("M36 24q3-4 6 0M46 18q3-4 6 0M56 22q3-4 6 0", lt, 0.9, 0.5); break;
    }
    case "locs":
      for (let i = 0; i < 9; i++) { const x = 27.5 + i * 5.6, e = Math.abs(i - 4) / 4; back.push({ d: `M${n1(x)} 28Q${n1(x + (x < 50 ? -2 : 2))} 46 ${n1(x + (x < 50 ? -1.4 : 1.4))} ${n1(58 + e * 12)}`, stroke: i % 2 ? c : dk, w: 5, op: 1 }); }
      f(cap(t, { up: 4.4, out: 2, y0: 42, at: 26.5 })); s("M38 26L35 17M44 25L42.5 14.5M50 25V13.6M56 25L57.5 14.5M62 26L65 17", dk, 1.1, 0.7); break;
    case "twists": f(cap(t, { up: 1, out: 0.4, y0: 41, at: 27 }), c, 0.7); [[33, 24], [37, 18], [42, 14.6], [47, 13], [53, 13], [58, 14.6], [63, 18], [67, 24]].forEach(([x, y], i) => front.push({ d: `M${n1(50 + (x - 50) * 0.82)} ${n1(y + 7)}L${x} ${y - 1.5 - (i % 2) * 1.5}`, stroke: i % 2 ? c : dk, w: 4.4, op: 1 })); break;
    case "cornrows": f(cap(t, { up: 0.9, out: 0.3, y0: 41, at: 26.5 }), c, 0.62); s("M36.5 28Q35 22 36.5 19.5M42 26.6Q40.6 19 42.6 16.6M47.4 26Q47 18 47.6 15.8M52.6 26Q53 18 52.4 15.8M58 26.6Q59.4 19 57.4 16.6M63.5 28Q65 22 63.5 19.5", dk, 2.3, 0.95); break;
    case "highTop": fade(42); f(blob([[33.6, 28], [32.4, 16], [34, 5.4], [50, 3.6], [66, 5.4], [67.6, 16], [66.4, 28], [50, 26.4]], 0.7)); break;
    case "curlyFade": fade(42); f(dots([[36, 23], [41, 17.5], [47.5, 14.8], [54, 14.8], [60, 17.5], [64.5, 23], [44, 23], [50.5, 21], [57, 23]], 5)); s("M38 21q2.4-3.4 5 0M47 17q2.4-3.4 5 0M56 21q2.4-3.4 5 0", lt, 0.9, 0.5); break;
    // Ones only chosen, never rolled
    case "waves": f(cap(t, { up: 1.2, out: 0.4, y0: 41, at: 27.5, line: "straight", side: 2.4 }), c, 0.9); s("M37 25q4-3 8 0t8 0 8 0M39 21.4q3.6-2.6 7.2 0t7.2 0 7 0M42 18.4q2.6-1.8 5.4 0t5.4 0 5 0", lt, 0.9, 0.45); break;
    case "burst": fade(41); f(dots([[45, 26], [55, 26], [44.6, 19], [55.4, 19], [50, 14], [44.8, 12.6], [55.2, 12.6], [50, 21], [50, 9]], 4.8)); s("M43.6 18q2.4-3.4 5 0M51 14q2.4-3.4 5 0M46 24q2.4-3 5 0", lt, 0.9, 0.5); break;
    case "bowl": f(cap(t, { up: 5, out: 2.8, y0: 45, at: 32.4, line: "straight", side: 1.4 })); s("M38 20Q36 26 36.6 32M46 17.4Q44.6 25 45 32M54 17.4Q55.4 25 55 32M62 20Q64 26 63.4 32", dk, 0.9, 0.4); break;
    case "fringe": f(cap(t, { up: 5.6, out: 2, y0: 43, at: 28, line: "fringe", side: 2.2 })); [[36, 34], [43, 36.4], [50, 35.8], [57, 34.6], [63, 32.6]].forEach(([x, y], i) => f(`M${X(x - 4)} 27L${X(x + (i % 2) * 1.6)} ${y}L${X(x + 4)} 26Z`)); s(`M${X(42)} 16Q${X(38)} 23 ${X(40)} 31M${X(54)} 15Q${X(51)} 23 ${X(53)} 31`, dk, 0.9, 0.45); break;
    case "mullet": b(blob([[32, 30], [28.4, 46], [27.6, 62], [31, 72], [40, 70], [50, 67], [60, 70], [69, 72], [72.4, 62], [71.6, 46], [68, 30]])); f(cap(t, { up: 4.6, out: 0.8, y0: 42, at: 28.6, line: "fringe", side: 2.6 })); s("M41 17Q39 23 40.6 29M50 15.4Q49 23 50.4 30M59 17Q61 23 59.6 28", dk, 0.9, 0.45); s("M31 56Q30 64 32.6 69M69 56Q70 64 67.4 69", dk, 0.9, 0.5); break;
    case "shoulder":
      b(blob([[50, 13], [29, 19], [25.4, 36], [27.6, 48], [24, 58], [28, 69], [38, 71], [50, 65], [62, 71], [72, 69], [76, 58], [72.4, 48], [74.6, 36], [71, 19]]));
      f(cap(t, { up: 5.4, out: 2.6, y0: 52, at: 24.6, line: "receding", side: 3.2 })); s("M50 14Q44 19 37 26M50 14Q56 19 63 26M29 40q2.4 5-.6 10t.6 11M71 40q-2.4 5 .6 10t-.6 11", dk, 1, 0.5); break;
    case "tucked": b(blob([[50, 14], [31, 20], [28, 40], [29, 58], [34, 69], [42, 67], [50, 63], [58, 67], [66, 69], [71, 58], [72, 40], [69, 20]])); f(cap(t, { up: 4.2, out: 1.2, y0: 40, at: 24.4, line: "peak", side: 3 })); s("M39 25Q40 17 45 14.6M46 24.6Q46.6 18 48.6 14M54 24.6Q53.4 18 51.4 14M61 25Q60 17 55 14.6", lt, 0.9, 0.55); break;
    case "combOver": fade(42); f(cap(t, { up: 5, out: -0.2, y0: 30, at: 26, line: "side", lift: 5, side: 2.8 })); s(`M${X(39)} 16.4Q${X(39.6)} 21 ${X(38.4)} 26`, mixHex(t.tone, "#FFFFFF", 0.1), 1, 0.9); s(`M${X(43)} 17.6Q${X(55)} 13 ${X(65)} 23M${X(43)} 21.4Q${X(54)} 17 ${X(63)} 26`); break;
    case "halfUp":
      b(blob([[50, 15], [31, 22], [27.6, 42], [28.6, 60], [34, 71], [42, 68], [50, 64], [58, 68], [66, 71], [71.4, 60], [72.4, 42], [69, 22]])); b(dots([[50, 9.6]], 6.6));
      f(cap(t, { up: 3, out: 1, y0: 46, at: 25, line: "peak" })); s("M41 25Q45 17.6 49 15M59 25Q55 17.6 51 15M45 14.8Q50 17 55 14.8", dk, 1, 0.6); break;
    case "braidBack": b("M44 18Q50 14 56 18L55 26H45Z"); f(cap(t, { up: 1.4, out: 0.4, y0: 41, at: 26.5 }), c, 0.7); s("M37 28Q37 20 44 15.4M42 26.6Q42.6 18.6 47.4 14.8M47.4 26Q47.6 18 49.4 14.6M52.6 26Q52.4 18 50.6 14.6M58 26.6Q57.4 18.6 52.6 14.8M63 28Q63 20 56 15.4", dk, 2.4, 0.95); for (let i = 0; i < 5; i++) back.push({ d: `M${X(68 + i * 0.5)} ${40 + i * 7}q3 3.4 0 6.6`, stroke: i % 2 ? c : dk, w: 5, op: 1 }); break;
    case "boxBraids":
      for (let i = 0; i < 13; i++) { const x = 26 + i * 4; back.push({ d: `M${n1(50 + (x - 50) * 0.86)} 26Q${n1(x)} 48 ${n1(x)} ${n1(72 - Math.abs(i - 6) * 0.4)}`, stroke: i % 2 ? c : dk, w: 3.4, op: 1 }); }
      f(cap(t, { up: 3.4, out: 1.6, y0: 44, at: 26, line: "receding" })); s("M50 14.6V25M43 16L40.6 25M57 16L59.4 25M36.6 19.6L34 28M63.4 19.6L66 28M36 23.4H64", dk, 0.9, 0.6); break;
    case "tiedLocs": [[42, 9], [46, 5.6], [50, 4.6], [54, 5.6], [58, 9]].forEach(([x, y], i) => back.push({ d: `M50 17Q${x} 14 ${n1(50 + (x - 50) * 1.9)} ${y + 3}`, stroke: i % 2 ? c : dk, w: 4.6, op: 1 })); f(cap(t, { up: 3, out: 0.8, y0: 41, at: 26 })); s("M38 27Q40 20 46 15.6M43.6 26Q45 19.6 48.4 15.4M50 25.6V15.4M56.4 26Q55 19.6 51.6 15.4M62 27Q60 20 54 15.6", dk, 1.5, 0.75); break;
    case "puff": b(dots([[50, 8], [44, 10.6], [56, 10.6], [46, 5.6], [54, 5.6]], 6.6)); f(cap(t, { up: 1.8, out: 0.5, y0: 41, at: 26 })); s("M43.6 15.4Q50 18.4 56.4 15.4", t.shirt, 1.8, 0.95); s("M40 25Q43 18.6 47 16.4M60 25Q57 18.6 53 16.4", dk, 0.9, 0.5); break;
    case "shortAfro": b(dots([[50, 31]], 22.6)); f(cap(t, { up: 5, out: 2.4, y0: 41, at: 27.6, line: "straight", side: 2.4 })); break;
    case "stubbleHead": f(cap(t, { up: 0, out: -0.3, y0: 39, at: 26, line: "receding" }), c, 0.22); break;
    case "horseshoe": f(blob([[50 - T - 0.8, 44], [50 - T - 1.6, 34], [50 - T + 0.4, 27], [50 - T + 3, 31], [50 - T + 2.2, 38]])); f(blob([[50 + T + 0.8, 44], [50 + T + 1.6, 34], [50 + T - 0.4, 27], [50 + T - 3, 31], [50 + T - 2.2, 38]])); s("M42 21Q50 18 58 21M44 23.5Q50 21 56 23.5", c, 0.8, 0.5); break;
    default: break; // bald
  }
  if (t.cut === "bald" || t.cut === "stubbleHead" || t.cut === "horseshoe") s("M41 24Q47 20.6 53 21.6", "#FFFFFF", 2, 0.22);
  if (t.headband && t.band > 1 && BANDS[t.band]) {
    const [, tone, thin] = BANDS[t.band];
    if (thin) s(`M${n1(50 - T - 0.6)} 31Q50 25 ${n1(50 + T + 0.6)} 31`, tone, 1.5, 1);
    else f(blob([[50 - T - 1, 30.4], [50, 25.4], [50 + T + 1, 30.4], [50 + T + 0.8, 34], [50, 29.2], [50 - T - 0.8, 34]]), tone);
  } else if (t.headband) f(blob([[50 - T - 1, 30.4], [50, 25.4], [50 + T + 1, 30.4], [50 + T + 0.8, 34], [50, 29.2], [50 - T - 0.8, 34]]), t.shirt);
  if (crownOf(t)) [...back, ...front].forEach((l, i, all) => (l.d = t.headband && i === all.length - 1 ? bandPath(crownOf(t), T, l.d) : crowned(t, l.d)));
  return { back, front };
}

/** Beard and moustache. */
export function beardLayers(t) {
  const c = t.beardTone || t.hairTone, dk = mixHex(c, "#000000", 0.25), { C, J, H, B } = headSize(t);
  const out = [], f = (d, op = 0.92, fill = c) => out.push({ d, fill, op });
  const full = (hi, drop = 0, inner = 0) => blob([
    [50 - C + 0.2, hi], [50 - J - 0.6, 56], [50 - H - 1, B - 1 + drop * 0.7], [50, B + 0.8 + drop], [50 + H + 1, B - 1 + drop * 0.7], [50 + J + 0.6, 56], [50 + C - 0.2, hi],
    [50 + C - 3.6, hi + 6], [50 + 9.5, 53.6 + inner], [50, 52.4 + inner], [50 - 9.5, 53.6 + inner], [50 - C + 3.6, hi + 6],
  ], 0.9);
  const tache = "M41.6 55.6Q45 52 50 53.4Q55 52 58.4 55.6Q54 55 50 55.6Q46 55 41.6 55.6Z";
  const goat = blob([[43.6, 58.4], [44, B - 1], [50, B + 1.8], [56, B - 1], [56.4, 58.4], [53.6, 61.4], [50, 60.8], [46.4, 61.4]]);
  switch (t.beardStyle) {
    case "full": f(full(43)); f(tache, 1, dk); break;
    case "boxed": f(full(47, -0.4, 1.4), 0.88); f(tache, 0.95, dk); break;
    case "long": f(full(43, 6)); f(tache, 1, dk); out.push({ d: `M45 ${B}V${B + 4}M50 ${B + 1}V${B + 5.4}M55 ${B}V${B + 4}`, stroke: dk, w: 1, op: 0.6 }); break;
    case "stubble": f(full(44), 0.34); f(tache, 0.36); break;
    case "goatee": f(goat); break;
    case "vandyke": f(goat); f(tache, 0.95, dk); break;
    case "moustache": f(tache, 1); break;
    case "chinstrap": f(blob([[50 - C + 0.2, 43], [50 - J - 0.6, 56], [50 - H - 1, B - 1], [50, B + 1], [50 + H + 1, B - 1], [50 + J + 0.6, 56], [50 + C - 0.2, 43], [50 + C - 2.2, 48], [50 + J - 2.6, 56.4], [50 + H - 0.6, B - 4], [50, B - 2.6], [50 - H + 0.6, B - 4], [50 - J + 2.6, 56.4], [50 - C + 2.2, 48]], 0.9)); break;
    case "heavyStubble": f(full(43.4), 0.58); f(tache, 0.62); break;
    case "mutton": [-1, 1].forEach((k) => f(blob([[50 + k * (C - 0.2), 42], [50 + k * (J + 0.8), 55.4], [50 + k * (H + 3.4), B - 5.6], [50 + k * (H + 2), 57.4], [50 + k * (J - 4.4), 53.6], [50 + k * (C - 4), 47]], 0.9))); break;
    case "handlebar": f(tache, 1); out.push({ d: "M41.8 55.4Q38.6 56.8 37.4 54.4Q36.8 52.6 38.6 52.6M58.2 55.4Q61.4 56.8 62.6 54.4Q63.2 52.6 61.4 52.6", stroke: c, w: 1.5, op: 1 }); break;
    case "pencil": out.push({ d: "M43 55.2Q46.6 53.4 49.4 54.2M50.6 54.2Q53.4 53.4 57 55.2", stroke: c, w: 0.9, op: 0.95 }); break;
    case "horseshoe": f(tache, 1); out.push({ d: `M41.8 55.4Q40.2 59 41 ${n1(B - 2)}M58.2 55.4Q59.8 59 59 ${n1(B - 2)}`, stroke: c, w: 2.4, op: 1 }); break;
    case "soulpatch": f("M48.4 60.4H51.6L50.8 63.6H49.2Z", 0.95); break;
    case "balbo": f(goat); f(tache, 0.95, dk); out.push({ d: `M44.4 ${n1(B - 1.4)}Q${n1(50 - H - 2)} ${n1(B - 2)} ${n1(50 - J + 1.4)} 58.4M55.6 ${n1(B - 1.4)}Q${n1(50 + H + 2)} ${n1(B - 2)} ${n1(50 + J - 1.4)} 58.4`, stroke: c, w: 2.2, op: 0.9 }); break;
    case "braided": f(full(43, 4)); f(tache, 1, dk); f(blob([[45.6, B + 1], [46.4, B + 8], [50, B + 12.6], [53.6, B + 8], [54.4, B + 1]])); out.push({ d: `M46 ${B + 3}L54 ${B + 5.4}M54 ${B + 3}L46 ${B + 5.4}M46.6 ${B + 7}L53 ${B + 9}`, stroke: dk, w: 1, op: 0.75 }); break;
    case "ducktail": f(full(44, 2)); f(tache, 1, dk); f(blob([[43, B - 1], [46, B + 4.4], [50, B + 8], [54, B + 4.4], [57, B - 1]])); break;
    default: if (t.shadow) { f(full(46), 0.13); f(tache, 0.13); }
  }
  return out;
}

/** Eyes, brows, nose, mouth: measurements and paths for the face's features. */
export function features(t) {
  const e = t.expression, gap = 8.4 + (t.eyeGap - 0.5) * 1.6, y = 42.4;
  const open = { round: 1, almond: 0.84, narrow: 0.6, hooded: 0.7, wide: 1.12, droopy: 0.8, cat: 0.78, deep: 0.82, big: 1.3, sleepy: 0.52 }[t.eyes] * (e === "tired" ? 0.78 : e === "laughing" ? 0.6 : e === "cheerful" || e === "grin" ? 0.8 : e === "focused" || e === "stern" ? 0.84 : 1);
  const w = 3.7 + (t.eyeSize - 0.5) * 0.7, h = 2.3 * open;
  const tilt = { almond: -0.7, droopy: 0.8, narrow: -0.4, cat: -1.5, sleepy: 0.5 }[t.eyes] || 0;
  const eye = (k) => {
    const x = 50 + k * gap;
    return {
      x, y,
      white: `M${n1(x - w)} ${n1(y + (k > 0 ? 0 : tilt))}Q${n1(x)} ${n1(y - h * 1.55)} ${n1(x + w)} ${n1(y + (k > 0 ? tilt : 0))}Q${n1(x)} ${n1(y + h * 1.25)} ${n1(x - w)} ${n1(y + (k > 0 ? 0 : tilt))}Z`,
      lid: `M${n1(x - w - 0.2)} ${n1(y + (k > 0 ? 0 : tilt))}Q${n1(x)} ${n1(y - h * 1.6)} ${n1(x + w + 0.2)} ${n1(y + (k > 0 ? tilt : 0))}`,
      r: Math.min(1.95, h * 0.92 + 0.25),
    };
  };
  const lift = (t.browLift - 0.5) * 1.6 + (t.eyes === "deep" ? 1.3 : 0) - (e === "cheerful" || e === "laughing" ? 1 : 0) + (e === "stern" || e === "focused" ? 1.1 : 0);
  const by = 36.4 + lift - (open > 1 ? 0.6 : 0), inner = (e === "stern" ? 1.5 : e === "focused" ? 1 : e === "tired" ? -0.9 : 0) + (t.brows === "angled" ? 0.9 : t.brows === "sloping" ? -1.4 : 0);
  const arch = { arched: 2.2, soft: 1.3, flat: 0.5, thick: 1.1, thin: 1.6, angled: 1.3, joined: 0.9, bushy: 1, short: 0.9, straight: 0, sloping: 1.1 }[t.brows];
  const brow = (k) => {
    const a = 50 + k * (t.brows === "joined" ? 2 : 4.2), b = 50 + k * (gap + w + (t.brows === "short" ? -1 : 1.4)), raise = (e === "smirk" || e === "doubtful") && k > 0 ? (e === "smirk" ? -1.5 : -2.6) : 0;
    return `M${n1(a)} ${n1(by + inner + raise)}Q${n1((a + b) / 2 + k)} ${n1(by - arch + raise)} ${n1(b)} ${n1(by + 0.9 + raise)}`;
  };
  const bw = { thick: 2.9, joined: 2.5, thin: 1.3, soft: 1.8, flat: 2.1, arched: 1.8, angled: 2.2, bushy: 3.7, short: 2.4, straight: 2.2, sloping: 2 }[t.brows];
  const z = 0.85 + t.noseSize * 0.35;
  const nose = {
    straight: `M48.6 42.5Q48 48 46.8 ${n1(50 + z)}Q50 ${n1(53.2 + z)} 53.2 ${n1(50 + z)}`,
    button: `M47 ${n1(49.6 + z)}Q50 ${n1(53 + z)} 53 ${n1(49.6 + z)}`,
    broad: `M45 ${n1(50.4 + z)}Q46.4 ${n1(52.6 + z)} 50 ${n1(52.4 + z)}Q53.6 ${n1(52.6 + z)} 55 ${n1(50.4 + z)}`,
    long: `M48.4 41Q48.4 48 46.8 ${n1(51.6 + z)}Q50 ${n1(54.6 + z)} 53.2 ${n1(51.6 + z)}`,
    hooked: `M48.2 41Q50.8 44.6 48.6 48Q47 ${n1(50.4 + z)} 49.2 ${n1(52.8 + z)}Q52 ${n1(53 + z)} 53 ${n1(50.8 + z)}`,
    flat: `M45.6 ${n1(50.8 + z)}Q50 ${n1(51.6 + z)} 54.4 ${n1(50.8 + z)}`,
    snub: `M47 ${n1(50.2 + z)}Q48.2 ${n1(48.4 + z)} 50 ${n1(50.8 + z)}Q51.8 ${n1(48.4 + z)} 53 ${n1(50.2 + z)}`,
    pointed: `M48.8 42Q48.6 47 47.4 ${n1(50.4 + z)}L50.2 ${n1(53.6 + z)}L52.8 ${n1(50.4 + z)}`,
    broken: `M49 41Q47 43.6 49.4 45.8Q51.6 48 48.4 ${n1(50.4 + z)}Q50 ${n1(53.4 + z)} 53.2 ${n1(50.2 + z)}`,
    bulb: `M46.6 ${n1(51 + z)}Q46 ${n1(48.6 + z)} 48.2 ${n1(48.4 + z)}M51.8 ${n1(48.4 + z)}Q54 ${n1(48.6 + z)} 53.4 ${n1(51 + z)}Q50 ${n1(54.6 + z)} 46.6 ${n1(51 + z)}`,
    wideFlat: `M43.8 ${n1(50.6 + z)}Q45 ${n1(52.8 + z)} 47.6 ${n1(51.6 + z)}Q50 ${n1(52.8 + z)} 52.4 ${n1(51.6 + z)}Q55 ${n1(52.8 + z)} 56.2 ${n1(50.6 + z)}`,
  }[t.nose];
  const mw = 6.2 + (t.mouth - 0.5) * 2.2, my = 57.6 + (t.shape === "long" ? 1.2 : 0), L = 50 - mw, R = 50 + mw, th = 0.9 + t.lips * 1.5;
  const M = {
    calm: { line: `M${n1(L)} ${my}Q50 ${n1(my + 1)} ${n1(R)} ${my}` },
    smile: { line: `M${n1(L - 0.6)} ${n1(my - 0.8)}Q50 ${n1(my + 3.6)} ${n1(R + 0.6)} ${n1(my - 0.8)}` },
    grin: { teeth: `M${n1(L - 0.8)} ${n1(my - 1.2)}Q50 ${n1(my + 0.6)} ${n1(R + 0.8)} ${n1(my - 1.2)}Q${n1(50 + mw * 0.5)} ${n1(my + 4.2)} 50 ${n1(my + 4.2)}Q${n1(50 - mw * 0.5)} ${n1(my + 4.2)} ${n1(L - 0.8)} ${n1(my - 1.2)}Z` },
    smirk: { line: `M${n1(L)} ${n1(my + 0.4)}Q${n1(50 + 1.5)} ${n1(my + 1.6)} ${n1(R + 0.8)} ${n1(my - 1.6)}` },
    stern: { line: `M${n1(L)} ${n1(my + 0.9)}Q50 ${n1(my - 0.7)} ${n1(R)} ${n1(my + 0.9)}` },
    focused: { line: `M${n1(L + 0.8)} ${my}H${n1(R - 0.8)}` },
    cheerful: { teeth: `M${n1(L)} ${n1(my - 0.8)}Q50 ${n1(my - 0.2)} ${n1(R)} ${n1(my - 0.8)}Q50 ${n1(my + 4.8)} ${n1(L)} ${n1(my - 0.8)}Z` },
    proud: { line: `M${n1(L)} ${n1(my + 0.6)}Q50 ${n1(my - 0.4)} ${n1(R)} ${n1(my - 0.6)}` },
    wink: { line: `M${n1(L - 0.4)} ${n1(my - 0.4)}Q50 ${n1(my + 3)} ${n1(R + 0.8)} ${n1(my - 1.4)}` },
    doubtful: { line: `M${n1(L + 0.6)} ${n1(my + 0.8)}Q50 ${n1(my - 0.6)} ${n1(R)} ${n1(my + 0.2)}` },
    laughing: { teeth: `M${n1(L - 1)} ${n1(my - 1.4)}Q50 ${n1(my - 0.4)} ${n1(R + 1)} ${n1(my - 1.4)}Q${n1(R)} ${n1(my + 5.6)} 50 ${n1(my + 5.8)}Q${n1(L)} ${n1(my + 5.6)} ${n1(L - 1)} ${n1(my - 1.4)}Z` },
    tired: { line: `M${n1(L)} ${n1(my + 0.3)}Q50 ${n1(my + 0.2)} ${n1(R)} ${n1(my + 0.6)}` },
  }[e];
  return { eyes: [eye(-1), eye(1)], brows: [brow(-1), brow(1)], bw, nose, mouth: { ...M, lower: `M${n1(L + 1.4)} ${n1(my + 1)}Q50 ${n1(my + 1 + th * 1.9)} ${n1(R - 1.4)} ${n1(my + 1)}Q50 ${n1(my + 1.7)} ${n1(L + 1.4)} ${n1(my + 1)}Z`, y: my, w: mw }, smiling: e === "smile" || e === "grin" || e === "cheerful" || e === "laughing" || e === "wink", wink: e === "wink" || undefined };
}
