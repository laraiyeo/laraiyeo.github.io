/**
 * build.js — the club's ground, ready for the 3D engine: the scene
 * (scene.js, with the 3D extras), its triangles, the seats and what can be
 * picked. Pure JS.
 */
import { buildScene, standArea } from "../scene";
import { STAND_KEYS } from "../../../utils/groundBuilder";
import { weeksLeft } from "../../../utils/construction";
import { meshScene, pickList } from "./mesh";
import { meshSeats } from "./seats";
import { makeDetail } from "./detail";

export function buildGround(inp) {
  const scene = buildScene({ ...inp, lod: 0, gl: makeDetail() });
  const teamColors = (inp.teamColors || []).filter(Boolean).length ? inp.teamColors.filter(Boolean) : [inp.teamColor || "#C8102E", "#FFFFFF"];
  return {
    scene,
    meshes: meshScene(scene),
    seats: meshSeats({ stadium: inp.stadium, crowd: inp.crowd || 0, teamColors, clubName: inp.clubName }),
    picks: pickList(scene),
    owned: (inp.ground?.plots || []).filter((p) => p.owned),
    teamColors,
    crowd: inp.crowd || 0,
    onlyStadium: !!inp.onlyStadium,
  };
}

/** Building work under way, with a label and a progress bar over each: { x, y, z, label, progress }. */
export function worksOf(stadium, ground, contracts = []) {
  const weeks = (n) => `${n} WK${n === 1 ? "" : "S"}`;
  const done = (w) => (w?.total ? 1 - w.weeksLeft / w.total : 0.5);
  const out = [];
  (ground?.plots || []).forEach((p) => {
    const w = p.building?.work;
    if (p.building?.preview) out.push({ x: p.x * 10 + 5, y: p.y * 10 + 5, z: 7.4, label: "PREVIEW", progress: 1 });
    else if (w) out.push({ x: p.x * 10 + 5, y: p.y * 10 + 5, z: 6.4, label: weeks(w.weeksLeft ?? 1), progress: done(w) });
  });
  STAND_KEYS.forEach((k) => {
    const w = stadium?.stands?.[k]?.works;
    if (!w) return;
    const c = (contracts || []).find((q) => q.id === w.contractId);
    const [x0, y0, x1, y1] = standArea(k);
    out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 11, label: c ? weeks(Math.max(1, weeksLeft(c))) : "WORKS", progress: c ? c.progress || 0 : 0.5 });
  });
  return out;
}

/** The outline of what's picked: [x0, y0, x1, y1] or null. */
export function selectionBox(selected) {
  if (!selected) return null;
  if (selected.kind === "plot") {
    const m = /^p(\d+)_(\d+)$/.exec(selected.id || "");
    return m ? [+m[1] * 10 + 0.2, +m[2] * 10 + 0.2, +m[1] * 10 + 9.8, +m[2] * 10 + 9.8] : null;
  }
  return selected.kind === "stand" || selected.kind === "corner" ? standArea(selected.id) : null;
}
