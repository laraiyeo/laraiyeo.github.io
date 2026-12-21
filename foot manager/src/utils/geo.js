/**
 * geo.js — country outlines for the tournament maps (data/worldMap.js) and the
 * two projections the pickers draw them with:
 *   • an orthographic globe turned to face a point (World Cup / Club World Cup);
 *   • a flat (equirectangular) map of one region (continental tournaments).
 * Pure: SVG path strings and points, no React. Works the same on native and web.
 */
import { COUNTRY_SHAPES } from "../data/worldMap";
import { NATION_POINTS } from "../data/tournamentData";

const RAD = Math.PI / 180;
let decoded = null;

/** [{ name, c: [lon, lat], rings: [[[lon, lat], …], …] }] — decoded once. */
export function countryShapes() {
  if (decoded) return decoded;
  decoded = COUNTRY_SHAPES.map(([name, lon, lat, enc]) => ({
    name,
    c: [lon, lat],
    rings: String(enc || "")
      .split("|")
      .filter(Boolean)
      .map((ring) => {
        let x = 0;
        let y = 0;
        return ring.split(" ").map((pt, i) => {
          const [a, b] = pt.split(",").map(Number);
          x = i === 0 ? a : x + a;
          y = i === 0 ? b : y + b;
          return [x / 10, y / 10];
        });
      }),
  }));
  return decoded;
}

/** Where a nation sits on the map: its own point, else its outline's centre. */
export function nationPoint(name) {
  if (NATION_POINTS[name]) return NATION_POINTS[name];
  const s = countryShapes().find((c) => c.name === name);
  return s ? s.c : null;
}

/** Outline that carries a nation (the home nations share the UK's). */
export function shapeNameFor(name) {
  if (["Scotland", "Wales", "Northern Ireland"].includes(name)) return "England";
  return name;
}

// ── Orthographic globe ───────────────────────────────────────────────────────
/**
 * Projection centred on [lon0, lat0]. project() returns { x, y, front } —
 * points on the far side are pulled onto the rim (cheap horizon clipping).
 */
export function globe(lon0, lat0, R, cx, cy) {
  const l0 = lon0 * RAD;
  const p0 = lat0 * RAD;
  const sp0 = Math.sin(p0);
  const cp0 = Math.cos(p0);
  const project = (lon, lat) => {
    const l = lon * RAD - l0;
    const p = lat * RAD;
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    let x = cp * Math.sin(l);
    let y = cp0 * sp - sp0 * cp * Math.cos(l);
    const front = sp0 * sp + cp0 * cp * Math.cos(l) >= 0;
    if (!front) {
      const len = Math.hypot(x, y) || 1;
      x /= len;
      y /= len;
    }
    return { x: cx + R * x, y: cy - R * y, front };
  };
  return { project, R, cx, cy, kind: "globe" };
}

// ── Flat region map ──────────────────────────────────────────────────────────
/** Equirectangular map of a lon/lat box fitted into width × height (aspect kept). */
export function flatMap(region, width, height, pad = 8) {
  const [lo0, lo1] = region.lon;
  const [la0, la1] = region.lat;
  const k = Math.cos(((la0 + la1) / 2) * RAD);
  const w = (lo1 - lo0) * k;
  const h = la1 - la0;
  const s = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h);
  const ox = (width - w * s) / 2;
  const oy = (height - h * s) / 2;
  const project = (lon, lat) => ({ x: ox + (lon - lo0) * k * s, y: oy + (la1 - lat) * s, front: true });
  return { project, kind: "flat", width, height, inside: (lon, lat) => lon >= lo0 - 15 && lon <= lo1 + 15 && lat >= la0 - 12 && lat <= la1 + 12 };
}

/** Natural height for a region map at a given width. */
export function flatMapHeight(region, width, max = 520) {
  const k = Math.cos(((region.lat[0] + region.lat[1]) / 2) * RAD);
  const ratio = (region.lat[1] - region.lat[0]) / ((region.lon[1] - region.lon[0]) * k);
  return Math.min(max, Math.round(width * ratio));
}

/** SVG path of a country under a projection ("" when nothing of it is visible). */
export function countryPath(shape, proj) {
  let d = "";
  for (const ring of shape.rings) {
    if (proj.inside && !ring.some(([lon, lat]) => proj.inside(lon, lat))) continue;
    const pts = ring.map(([lon, lat]) => proj.project(lon, lat));
    if (proj.kind === "globe" && !pts.some((p) => p.front)) continue;
    d += `M${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("L")}Z`;
  }
  return d;
}

/** Nearest of `points` ([{ id, x, y }]) to a tap, within `radius` px. */
export function nearestPoint(points, x, y, radius = 36) {
  let best = null;
  let bd = radius * radius;
  for (const p of points) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d <= bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Shortest-way longitude interpolation (for the globe spin). */
export function lerpLon(a, b, t) {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}
