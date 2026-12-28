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
import { sortStandings } from "./standings";
import { leagueRules } from "./world";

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
  const n = (state.matches || []).reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38;
  // A league that splits (Scotland): its last rounds are drawn later, but they count
  const fmt = state.leagueFormat;
  return fmt?.splitAt && fmt.season === state.currentSeason ? Math.max(n, fmt.rounds) : n;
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

/**
 * League position + grading in one line (Local Hero's Promotion meter).
 * The bar counts the grading requirements met for the level that matters
 * (the one above while there is one to go up to, else this one): one segment
 * per requirement, so a top-flight ground shows "9 of 11", not "of 5".
 * { segments, filled, ratio, tone: "good"|"mid"|"bad", label, grading, top }
 */
export function promotionMeter(state) {
  const g = gradingStatus(state);
  const table = state.league || [];
  // (no place to show until the first game)
  const pos = table.some((e) => e.played > 0) ? table.findIndex((e) => e.teamId === state.playerTeam) + 1 : 0;
  const ord = (p) => `${p}${p % 10 === 1 && p % 100 !== 11 ? "st" : p % 10 === 2 && p % 100 !== 12 ? "nd" : p % 10 === 3 && p % 100 !== 13 ? "rd" : "th"}`;
  const tally = (lv, filled) => {
    const total = Math.max(1, lv.total);
    const met = Math.max(0, Math.min(total, filled));
    const ratio = met / total;
    return { segments: total, filled: met, ratio, tone: ratio >= 0.999 ? "good" : ratio >= 0.6 ? "mid" : "bad" };
  };
  if (!g.up) {
    const stayTxt = g.stay.ok ? "Ground meets the league's grading" : `Ground ${g.stay.short} short of this league's grading`;
    return { ...tally(g.stay, g.stay.met), label: pos ? `${stayTxt}, team ${ord(pos)}` : stayTxt, grading: g, top: true };
  }
  // Once inspected, a pass fills the bar; a fail shows where the ground stands now
  const passed = g.result ? g.result.passedUp !== false : false;
  const groundTxt = g.result ? (g.result.passedUp ? "Ground passed" : "Ground failed") : g.up.ok ? "Ground ready" : `Ground ${g.up.short} short`;
  return { ...tally(g.up, passed ? g.up.total : g.up.met), label: `${groundTxt}${pos ? `, team ${ord(pos)}` : ", season to come"}`, grading: g, top: false };
}

/**
 * The promotion race against the ground: the club sits in the promotion or
 * play-off places (or within `near` places of them) and its ground would fail
 * — or has failed — the inspection for the level above. null when there's
 * nothing to warn about (top flight, ground ready or passed, mid-table, no games yet).
 * { pos, zone: "auto"|"playoff"|"near", upName, missing: [{ key, label, text, fix }],
 *   inspected, failed, inspectionWeek, weeksToInspection }
 */
export function promotionGroundRisk(state, { near = 0 } = {}) {
  if (!state?.playerTeam || !leagueAbove(state)) return null;
  const table = sortStandings(state.league || []);
  const idx = table.findIndex((e) => e.teamId === state.playerTeam);
  if (idx < 0 || !(table[idx].played > 0)) return null;
  const pos = idx + 1;
  const rules = leagueRules(state, state.world?.userLeague);
  const auto = rules.auto || 0;
  const last = Math.max(auto, rules.po?.to || rules.challenger || 0);
  if (pos > last + near) return null;
  const g = gradingStatus(state);
  if (!g.up) return null;
  if (g.result ? g.result.passedUp !== false : g.up.ok) return null;
  const missing = g.result
    ? (g.result.failed || []).map((label) => ({ key: label, label, text: "failed", fix: null }))
    : g.up.checks
        .filter((c) => !c.ok)
        .map((c) => ({ key: c.key, label: c.label, text: c.kind === "number" ? `${Number(c.have).toLocaleString()} of ${Number(c.need).toLocaleString()}` : `${c.have}, needs ${c.need}`, fix: c.fix }));
  return {
    pos,
    zone: pos <= auto ? "auto" : pos <= last ? "playoff" : "near",
    upName: g.up.name,
    missing,
    inspected: !!g.result,
    failed: !!g.result,
    inspectionWeek: g.inspectionWeek,
    weeksToInspection: Math.max(0, g.inspectionWeek - (state.currentWeek || 1)),
  };
}

/** How many weeks before the inspection the board sends its last warning. */
export const GROUND_FINAL_WARNING_WEEKS = 4;

/**
 * Board mail about the ground while the club chases promotion (before the
 * inspection): once when the club first gets into the promotion / play-off
 * places with a ground that would fail, and a final warning a few weeks before
 * the inspector comes (if it's still in or near the race). Each at most once a
 * season: `key` is the flag to remember it by. null when there's nothing to say.
 */
export function groundWarningMail(state, seen = {}) {
  const season = state?.currentSeason || 1;
  const risk = promotionGroundRisk(state, { near: 3 });
  if (!risk || risk.inspected) return null;
  const list = risk.missing.map((m) => `• ${m.label}: ${m.text}${m.fix ? ` (${m.fix})` : ""}`).join("\n");
  const how = "Building work counts if it's due to finish by the end of the season — check each quote's finish week in the Stadium screen.";
  const weeks = risk.weeksToInspection;
  const inWeeks = `${weeks} week${weeks === 1 ? "" : "s"}`;
  if (weeks > 0 && weeks <= GROUND_FINAL_WARNING_WEEKS && !seen[`ground_final_${season}`]) {
    return {
      key: `ground_final_${season}`,
      subject: `Final warning: the ground isn't ready for ${risk.upName}`,
      body: `The league's inspector comes in week ${risk.inspectionWeek}, ${inWeeks} from now. As things stand the ground fails the grading for ${risk.upName}, and if it fails, the club can't go up — wherever the team finishes. The next club in line would take the place.\n\nStill missing:\n${list}\n\n${how}`,
    };
  }
  if (risk.zone !== "near" && weeks > GROUND_FINAL_WARNING_WEEKS && !seen[`ground_zone_${season}`]) {
    return {
      key: `ground_zone_${season}`,
      subject: `Promotion race: the ground needs work for ${risk.upName}`,
      body: `The team is ${risk.zone === "auto" ? "in the automatic promotion places" : "in the play-off places"}, but the ground would fail the inspection for ${risk.upName}. Fail it and the club can't go up this season, wherever it finishes.\n\nThe inspector comes in week ${risk.inspectionWeek} (${inWeeks} from now). Still missing:\n${list}\n\n${how}`,
    };
  }
  return null;
}

/** Fine for failing to stay graded (scaled to the league). */
export const stayFine = (state) => Math.round(1_500_000 * moneyScale(state) / 1000) * 1000;
