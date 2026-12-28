/**
 * world.js — turns a ground (spec.js) into parts for the engine, each with a
 * key that says when it has to be built again.
 */
import { M } from "./materials";
import { cornerRun, standRun } from "./spec";
import { buildStand, endWall } from "./bowl";
import { buildRoof } from "./roofs";
import { buildFacade } from "./facade";
import { buildGoals, buildMast, buildPitch, buildPitchside, buildScreens } from "./pitch";
import { hashStr } from "./geo";

const plain = (o) => JSON.stringify(o, (k, v) => (k === "works" ? (v ? 1 : 0) : v));

/** The stadium: pitch, stands, corners, lights. */
export function stadiumParts(spec, o = {}) {
  const parts = [];
  const about = plain([spec.name, spec.home, spec.away2, spec.seed]);
  const joined = (k) => Object.entries(spec.corners).filter(([, c]) => c.A.side === k || c.B.side === k).map(([ck, c]) => `${ck}${c.full ? 1 : 0}`).join();
  parts.push({
    id: "pitch", key: `p1|${Object.values(spec.stands).map((s) => `${s.side}${s.bow}${s.bow ? `${s.L}${s.front}` : ""}`)}`, shadow: false,
    build(out) {
      buildPitch(out.solid, spec);
    },
  });
  parts.push({
    id: "goals", key: "g1", inTop: false,
    build(out) {
      buildGoals(out.solid, out.clear);
    },
  });
  parts.push({
    id: "side", key: `s|${about}|${Object.values(spec.stands).map((s) => `${s.side}${s.boards}${s.type}${s.L}${s.bow}${s.front}${s.tunnel ? "t" : ""}`)}|${o.match ? 1 : 0}|${plain(spec.boardC)}`, inTop: false,
    build(out) {
      buildPitchside(out.solid, out.clear, spec, o);
    },
  });
  Object.entries(spec.stands).forEach(([k, S]) => {
    parts.push({
      id: `stand:${k}`, key: `${plain({ ...S, t: 0 })}|${about}|${joined(k)}`,
      build(out) {
        const run = standRun(S), c = Object.values(spec.corners);
        const env = { ...spec, lamp: out.lamp, flag: out.flag, joined: [c.some((q) => q.B.side === k && S.len === 1), c.some((q) => q.A.side === k && S.len === 1)] };
        buildStand(out.solid, run, out.crowd, env);
        buildRoof(out.solid, out.clear, run, env);
        buildFacade(out.solid, out.clear, run, env);
        // An end is closed unless the stand runs on round the corner there
        if (!c.some((q) => q.B.side === k && q.full && S.len === 1)) endWall(out.solid, run, 0);
        if (!c.some((q) => q.A.side === k && q.full && S.len === 1)) endWall(out.solid, run, 1);
        flags(out);
      },
    });
  });
  Object.entries(spec.corners).forEach(([ck, C]) => {
    parts.push({
      id: `corner:${ck}`, key: `${plain([{ ...C.A, t: 0 }, { ...C.B, t: 0 }])}|${about}`,
      build(out) {
        const run = cornerRun(ck, C), env = { ...spec, lamp: out.lamp, flag: out.flag };
        buildStand(out.solid, run, out.crowd, env);
        buildRoof(out.solid, out.clear, run, env);
        buildFacade(out.solid, out.clear, run, env);
        flags(out);
      },
    });
  });
  if (spec.pylons?.length && spec.lights) {
    const h = Math.max(24, Math.min(46, spec.topY + 16));
    parts.push({
      id: "masts", key: `m|${spec.pylons}|${spec.lights}|${spec.half}|${h}`, inTop: false,
      build(out) {
        spec.pylons.forEach((ck) => {
          const x = (ck[1] === "w" ? -1 : 1) * Math.min(spec.half[0] * 0.86, 78), z = (ck[0] === "n" ? -1 : 1) * Math.min(spec.half[1] * 0.92, 62);
          buildMast(out.solid, x, z, h, out, spec.lights);
        });
      },
    });
  }
  if (Object.values(spec.stands).some((s) => s.screen || s.score))
    parts.push({
      id: "screens", key: `sc|${about}|${plain(Object.values(spec.stands).map((s) => [s.side, s.screen, s.score, s.eave, s.dB, s.L, s.bow, s.roof, s.style, s.shape, s.type, s.boxes, s.sign, s.rows]))}|${plain(o.score || 0)}`, inTop: false,
      build(out) {
        buildScreens(out.solid, spec, o);
      },
    });
  return parts;
}

/** Flags flying from the roof: a pole and a rippling sheet. */
export function flags(out) {
  out.flags.forEach(([p, color, h], n) => {
    const g = out.solid;
    g.use(M.STEEL, "#E9ECEE");
    g.bar(p, [p[0], p[1] + h, p[2]], 0.06, 5);
    g.use(M.PAINT, color);
    const w = h * 0.55, t = h * 0.36, a = 0.5 + n * 0.21;
    g.sheet(6, 2, (s, v) => [p[0] + Math.cos(0.5) * s * w + Math.sin(s * 6 + a) * 0.12 * s, p[1] + h - t + v * t - s * 0.12, p[2] + Math.sin(0.5) * s * w + Math.sin(s * 5 + a) * 0.18 * s]);
  });
}

/** The ground round the stadium when nothing else is drawn there: paving, then grass. */
export function plainSurround(spec, o = {}) {
  const [hx, hz] = spec.half;
  return {
    id: "round", key: `r|${spec.half}|${o.wide || 0}|${hashStr(o.tone || "")}`, shadow: false, inTop: false,
    build(out) {
      const g = out.solid, X = hx + 16, Z = hz + 16, W = o.wide || 420;
      g.use(M.PAVE, "#A9A8A4");
      g.floor(-X, -Z, X, Z, -0.02);
      g.use(M.TURF, "#42552F");
      [[-W, -W, W, -Z], [-W, Z, W, W], [-W, -Z, -X, Z], [X, -Z, W, Z]].forEach((r) => g.floor(r[0], r[1], r[2], r[3], -0.05));
    },
  };
}
