/**
 * grading.js — ground grading and the inspection (Local Hero's core loop).
 *
 * Promotion isn't just finishing high: the ground must pass the league's
 * inspection for the level above. The inspector comes about 80% of the way
 * through the season, and building work due to finish by the last week
 * counts. Fail it and the next club up the table goes up instead. You also
 * have to stay graded for the level you're at, or the league fines you.
 */
import { STAND_KEYS, standPlaces, standSeated, getRoof, groundEffects, normalizeStand, recomputeStadium, BUILDINGS, floodlightLux, CORNER_LABELS, CORNER_STANDS, STAND_DEFS } from "./groundBuilder";
import { leagueLevel, leagueAbove, currentLeagueMeta, moneyScale } from "./clubScale";
import { weeksLeft } from "./construction";

/** Requirements by division level (1 = top flight). */
export const GRADING = {
  1: { capacity: 20000, seated: 20000, allSeater: true, covered: 15000, lux: 2400, changing: 3, firstAid: 1, police: 1, media: 2, awayEnd: true, pressBox: true, toilets: 20000 },
  2: { capacity: 10000, seated: 6000, covered: 6000, lux: 1600, changing: 2, firstAid: 1, police: 1, media: 1, awayEnd: true, pressBox: false, toilets: 10000 },
  3: { capacity: 5000, seated: 1500, covered: 2000, lux: 800, changing: 1, firstAid: 1, police: 0, media: 0, awayEnd: false, pressBox: false, toilets: 5000 },
};
export const gradeFor = (level) => GRADING[Math.max(1, Math.min(3, level || 1))];

/** Lighting grade by lux. Below Standard (a pylon lost to a corner stand, say) is "Patchy". */
export const luxName = (lux) => (lux >= 3500 ? "Elite LED" : lux >= 2400 ? "Broadcast" : lux >= 1600 ? "Enhanced" : lux >= 800 ? "Standard" : "Patchy");
const LUX_NAME = luxName;

export function getSeasonLength(state) {
  return (state.matches || []).reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38;
}
export const inspectionWeek = (state) => Math.max(4, Math.round(getSeasonLength(state) * 0.8));

/**
 * The stadium + ground as they'll stand at the end of the season: jobs
 * expected to finish by the last week count (Local Hero: "building due to
 * finish by 1 June counts").
 */
export function projectedClub(state) {
  const left = getSeasonLength(state) - (state.currentWeek || 1);
  let stadium = state.stadium;
  let ground = state.ground;
  (state.contracts || []).forEach((c) => {
    if (c.status !== "active" && c.status !== "stalled") return;
    if (weeksLeft(c) > left || c.status === "stalled") return;
    if (c.kind === "stand" && stadium?.stands?.[c.target.standKey]) {
      stadium = recomputeStadium({ ...stadium, stands: { ...stadium.stands, [c.target.standKey]: { ...c.target.draft, works: null } } });
    } else if (c.kind === "corner" && stadium) {
      stadium = recomputeStadium({ ...stadium, corners: { ...(stadium.corners || {}), [c.target.corner]: c.target.on } });
    } else if ((c.kind === "build" || c.kind === "upgrade") && ground) {
      ground = { ...ground, plots: ground.plots.map((p) => (p.id === c.target.plotId && p.building ? { ...p, building: { ...p.building, level: c.target.toLevel, work: null } } : p)) };
    }
  });
  return { stadium, ground };
}

/** Measurements the inspector cares about. */
export function groundStats(stadium, ground) {
  let places = 0;
  let seated = 0;
  let covered = 0;
  let awayEnd = false;
  let pressBox = false;
  STAND_KEYS.forEach((k) => {
    const st = normalizeStand(stadium?.stands?.[k]);
    const p = standPlaces(k, { ...st, works: null });
    places += p;
    seated += standSeated(k, { ...st, works: null });
    covered += p * getRoof(st.roof).cover;
    if (st.extras?.awayEnd) awayEnd = true;
    if (st.extras?.pressBox) pressBox = true;
  });
  places += stadium?.cornerSeats || 0;
  seated += stadium?.cornerSeats || 0;
  const ge = groundEffects(ground);
  // Pylons lost to corner stands count against the lights; roof floodlights count as Elite LED
  const fl = floodlightLux(stadium);
  const lux = fl.lux;
  return { places: Math.round(places), seated: Math.round(seated), covered: Math.round(covered), lux, pylons: fl.pylons.standing.length, pylonsTotal: fl.pylons.all.length, pylonsRemoved: fl.pylons.removed, roofLit: fl.roofLit.length, awayEnd, pressBox, toilets: ge.toiletCapacity, changing: ge.changingRooms, firstAid: ge.firstAid, police: ge.policeBox, media: ge.mediaCentre };
}

/** Why the lights grade as they do, when corners or roof lights change it (else null). */
export function floodlightNote(stats) {
  const gone = stats?.pylonsRemoved || [];
  const lit = stats?.roofLit || 0;
  if (!gone.length && !lit) return null;
  const parts = [];
  if (gone.length) parts.push(`The ${listOf(gone.map((ck) => CORNER_LABELS[ck]))} pylon${gone.length > 1 ? "s" : ""} came down for corner stands`);
  if (lit) parts.push(`${lit} stand${lit > 1 ? "s have" : " has"} roof floodlights, each worth a quarter of Elite LED`);
  else parts.push("fit roof floodlights to make up the light");
  return `${parts.join("; ")}.`;
}
const listOf = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * What filling (on = true) or clearing a corner does to the lights, for the
 * build quote: null when no pylon stands in that corner.
 */
export function cornerFloodlightNote(stadium, ck, on = true) {
  const before = floodlightLux(stadium);
  if (!before.pylons.all.includes(ck)) return null;
  const after = floodlightLux({ ...stadium, corners: { ...(stadium?.corners || {}), [ck]: on } });
  const where = CORNER_LABELS[ck];
  const fmt = (fl) => `${luxName(fl.lux)} (${fl.lux.toLocaleString()} lux)`;
  if (!on) return after.lux > before.lux ? `Clearing it puts the ${where} floodlight pylon back up: lighting goes from ${fmt(before)} to ${fmt(after)}.` : `Clearing it puts the ${where} floodlight pylon back up.`;
  if (after.lux >= before.lux) return `Building here takes down the ${where} floodlight pylon, but your roof floodlights keep the lighting at ${luxName(after.lux)}.`;
  const unlit = STAND_KEYS.filter((k) => !after.roofLit.includes(k));
  const near = CORNER_STANDS[ck].filter((k) => unlit.includes(k));
  const fit = (near.length ? near : unlit).map((k) => STAND_DEFS[k].name);
  const drop = luxName(after.lux) !== luxName(before.lux) ? `lighting drops from ${fmt(before)} to ${fmt(after)}` : `lighting falls to ${fmt(after)}`;
  return `Building here takes down the ${where} floodlight pylon: ${drop}.${fit.length ? ` Fit roof floodlights to the ${fit.join(" or ")} to keep your lighting grade.` : ""}`;
}

/** Every grading check for a level, with what's there and what's needed. */
export function gradingChecks(stats, level) {
  const g = gradeFor(level);
  const num = (key, label, have, need, fix, icon) => ({ key, label, have, need, ok: have >= need, short: Math.max(0, need - have), fix, icon, kind: "number" });
  const flag = (key, label, have, need, fix, icon) => ({ key, label, have: have ? "Yes" : "No", need: need ? "Yes" : "—", ok: !need || !!have, fix, icon, kind: "flag" });
  const checks = [
    num("capacity", "Capacity", stats.places, g.capacity, "Stands", "people"),
    g.allSeater
      ? { key: "seated", label: "All-seater", have: stats.seated, need: stats.places, ok: stats.seated >= stats.places, short: stats.places - stats.seated, fix: "Stands", icon: "grid", kind: "number" }
      : num("seated", "Seated places", stats.seated, g.seated, "Stands", "grid"),
    num("covered", "Under cover", stats.covered, g.covered, "Roof", "umbrella"),
    { key: "floodlights", label: "Floodlights", have: LUX_NAME(stats.lux), need: LUX_NAME(g.lux), ok: stats.lux >= g.lux, fix: "Floodlights", icon: "flash", kind: "text", note: floodlightNote(stats) },
    num("toilets", "Toilets (fans served)", stats.toilets, g.toilets, "Toilet Block", "water"),
    { key: "changing", label: "Changing rooms", have: stats.changing ? BUILDINGS.changingRooms.levelNames[stats.changing - 1] : "None", need: BUILDINGS.changingRooms.levelNames[g.changing - 1], ok: stats.changing >= g.changing, fix: "Changing Rooms", icon: "shirt", kind: "text" },
  ];
  if (g.firstAid) checks.push(flag("firstAid", "First aid post", stats.firstAid, g.firstAid, "First Aid Post", "medical"));
  if (g.police) checks.push(flag("police", "Police control", stats.police, g.police, "Police Control", "shield-checkmark"));
  if (g.media) checks.push({ key: "media", label: "Media centre", have: stats.media ? `Level ${stats.media}` : "None", need: `Level ${g.media}`, ok: stats.media >= g.media, fix: "Media Centre", icon: "videocam", kind: "text" });
  if (g.awayEnd) checks.push(flag("awayEnd", "Away end", stats.awayEnd, true, "Stand extras", "swap-horizontal"));
  if (g.pressBox) checks.push(flag("pressBox", "Press box", stats.pressBox, true, "Stand extras", "newspaper"));
  return checks;
}

/**
 * Status for staying where you are and for going up.
 * { stay: {...}, up: {...}|null, inspectionWeek, inspected, result }
 */
export function gradingStatus(state, { projected = true } = {}) {
  const { stadium, ground } = projected ? projectedClub(state) : { stadium: state.stadium, ground: state.ground };
  const stats = groundStats(stadium, ground);
  const level = leagueLevel(state);
  const here = currentLeagueMeta(state);
  const above = leagueAbove(state);
  const mk = (lv, name) => {
    const checks = gradingChecks(stats, lv);
    const met = checks.filter((c) => c.ok).length;
    return { level: lv, name, checks, met, total: checks.length, ok: met === checks.length, short: checks.length - met };
  };
  const stay = mk(level, here?.name || "this league");
  const up = above ? mk(above.level, above.name) : null;
  const result = state.grading?.season === state.currentSeason ? state.grading : null;
  return { stats, stay, up, inspectionWeek: inspectionWeek(state), inspected: !!result, result };
}

/** League position + grading in one line (Local Hero's Promotion meter). */
export function promotionMeter(state) {
  const g = gradingStatus(state);
  const table = state.league || [];
  const pos = table.findIndex((e) => e.teamId === state.playerTeam) + 1;
  const n = table.length || 20;
  const ord = (p) => `${p}${p % 10 === 1 && p % 100 !== 11 ? "st" : p % 10 === 2 && p % 100 !== 12 ? "nd" : p % 10 === 3 && p % 100 !== 13 ? "rd" : "th"}`;
  if (!g.up) {
    const stayTxt = g.stay.ok ? "Ground meets the league's grading" : `Ground ${g.stay.short} short of this league's grading`;
    return { segments: 5, filled: Math.max(0, 5 - Math.min(5, g.stay.short)), label: pos ? `${stayTxt}, team ${ord(pos)}` : stayTxt, grading: g, top: true };
  }
  const groundPart = g.up.ok ? 2.5 : 2.5 * (g.up.met / g.up.total);
  const posPart = pos ? 2.5 * Math.max(0, 1 - (pos - 1) / Math.max(1, n - 1)) : 1.25;
  const groundTxt = g.result ? (g.result.passedUp ? "Ground passed" : "Ground failed") : g.up.ok ? "Ground ready" : `Ground ${g.up.short} short`;
  return { segments: 5, filled: Math.round(groundPart + posPart), label: `${groundTxt}${pos ? `, team ${ord(pos)}` : ", season to come"}`, grading: g, top: false };
}

/** Fine for failing to stay graded (scaled to the league). */
export const stayFine = (state) => Math.round(1_500_000 * moneyScale(state) / 1000) * 1000;
