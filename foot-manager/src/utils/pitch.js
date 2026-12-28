/**
 * pitch.js — the pitch as a living, decaying asset.
 *
 * Condition (0–100) drifts toward a target set by the groundsman, the pitch
 * budget, the surface and the time of year, capped by a ceiling the kit
 * allows. Home matches, rain and events wear it down. A good pitch is worth
 * something at home; a bog levels the game and hurts people.
 */
import { getPitchOption, staffStars } from "./clubSystems";
import { budgetIndex } from "./budgets";
import { moneyScale, niceMoney } from "./clubScale";
import { staffMember } from "./staffRelativity";
import { buildingLevel } from "./groundBuilder";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const PITCH_KIT = [
  { id: "mower", name: "Cylinder mower", cost: 45_000, ceiling: 4, icon: "cut", desc: "A proper cut every day. +4 on the best the pitch can be." },
  { id: "spiker", name: "Spiker & sand", cost: 90_000, ceiling: 2, recovery: 0.04, icon: "construct", desc: "Air and drainage in the top layer: +2, and it recovers faster." },
  { id: "frostCovers", name: "Frost covers", cost: 150_000, winter: 5, icon: "snow", desc: "Keeps the frost off: a smaller midwinter dip." },
  { id: "drainage", name: "Drainage", cost: 600_000, ceiling: 4, rain: 0.5, icon: "water", desc: "Rain runs off instead of sitting there: +4 and half the rain damage." },
  { id: "growLights", name: "Grow lights", cost: 1_200_000, ceiling: 3, recovery: 0.06, icon: "bulb", desc: "Light rigs for the shaded end: +3 and quick recovery." },
  { id: "undersoil", name: "Undersoil heating", cost: 2_500_000, ceiling: 4, winter: 8, icon: "flame", desc: "Never frozen: +4 and almost no winter dip." },
];
export const kitPrice = (state, id) => niceMoney((PITCH_KIT.find((k) => k.id === id)?.cost || 0) * moneyScale(state));

export const pitchLabel = (c) =>
  c >= 85 ? { label: "Immaculate", color: "#22C55E" } :
  c >= 70 ? { label: "Excellent", color: "#7BD88F" } :
  c >= 55 ? { label: "Good", color: "#4DA3FF" } :
  c >= 40 ? { label: "Patchy", color: "#FFC94A" } :
  c >= 25 ? { label: "Poor", color: "#FFA53D" } : { label: "A bog", color: "#F0526B" };

const groundsmanSkill = (state) => {
  const m = staffMember(state, "groundsman");
  if (!m) return { graft: 1.5, knowhow: 1, stars: 0 };
  const stars = staffStars(m.rating);
  return { graft: m.sub?.graft ?? stars, knowhow: m.sub?.knowhow ?? stars, stars };
};

/** The pitch model for a budget preset (index) — used by the season and the forecast text. */
export function pitchModel(state, budgetIdx = budgetIndex(state, "pitch")) {
  const kit = state.pitch?.kit || {};
  const owned = PITCH_KIT.filter((k) => kit[k.id]);
  const surface = getPitchOption(state.stadium?.pitch).quality - 1; // 0..3
  const g = groundsmanSkill(state);
  const budgetBits = [0, 6, 11, 15][budgetIdx] * (0.6 + g.knowhow * 0.1);
  const ceiling = clamp(70 + owned.reduce((s, k) => s + (k.ceiling || 0), 0) + surface * 4, 60, 99);
  const yard = buildingLevel(state.ground, "groundsYard"); // mowers, spare turf, grow lights
  const mean = clamp(38 + g.graft * 4 + budgetBits + surface * 5 + yard * 3, 15, ceiling);
  const winterDip = Math.max(0, 15 - yard * 2 - owned.reduce((s, k) => s + (k.winter || 0), 0) - surface * 2);
  const summer = 8;
  const recovery = 0.22 + g.graft * 0.02 + owned.reduce((s, k) => s + (k.recovery || 0), 0);
  const rainWear = owned.some((k) => k.rain) ? 0.5 : 1;
  return {
    ceiling: Math.round(ceiling),
    mean: Math.round(mean),
    winter: Math.round(clamp(mean - winterDip, 10, ceiling)),
    summer: Math.round(clamp(mean + summer, 10, ceiling)),
    winterDip,
    recovery,
    rainWear,
  };
}

/** Time-of-year shape: 0 at the edges of the season, 1 in midwinter. */
export const winterness = (week, seasonLength = 38) => {
  const ph = week / Math.max(1, seasonLength);
  return Math.exp(-Math.pow((ph - 0.48) / 0.16, 2));
};

export function pitchTarget(state, week = state.currentWeek, seasonLength = 38) {
  const m = pitchModel(state);
  const w = winterness(week, seasonLength);
  const edge = Math.max(0, 1 - Math.min(week, seasonLength - week) / 6);
  return clamp(m.mean - m.winterDip * w + 8 * edge, 10, m.ceiling);
}

export const createPitch = (state) => {
  const m = pitchModel(state);
  return { condition: m.summer, kit: {}, history: [] };
};

/**
 * One week on the pitch. `wear` = { homeMatches, rain, eventWear }.
 * Returns the new pitch object.
 */
export function weeklyPitch(state, { homeMatches = 0, rain = false, eventWear = 0, seasonLength = 38 } = {}) {
  const p = state.pitch || createPitch(state);
  const m = pitchModel(state);
  const target = pitchTarget(state, state.currentWeek, seasonLength);
  let c = p.condition ?? m.mean;
  c += (target - c) * m.recovery;
  c -= homeMatches * (2.5 + (rain ? 3 * m.rainWear : 0));
  c -= eventWear;
  c = clamp(c, 5, m.ceiling);
  const history = [...(p.history || []), { season: state.currentSeason, week: state.currentWeek, c: Math.round(c) }].slice(-80);
  return { ...p, condition: Math.round(c * 10) / 10, history };
}

/** Home advantage from the surface: a great pitch helps the side used to it. */
export const pitchHomeEdge = (state) => clamp(((state.pitch?.condition ?? 60) - 55) / 45 * 0.45, -0.45, 0.45);
export const pitchInjuryMult = (state) => {
  const c = state.pitch?.condition ?? 60;
  return c < 30 ? 1.3 : c < 45 ? 1.12 : 1;
};

export function groundsmanSentence(state, idx = budgetIndex(state, "pitch")) {
  const m = pitchModel(state, idx);
  const who = state.staff?.groundsman ? state.staff.groundsman.name.split(" ")[0] : "The volunteers";
  return `${who} keep${state.staff?.groundsman ? "s" : ""} the pitch around ${m.mean} (${m.winter} in midwinter, ${m.summer} at the ends of the season). ${m.ceiling}: the best this kit can get it.`;
}
