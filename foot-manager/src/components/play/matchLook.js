/**
 * matchLook.js — the ground a chance is played in: his club's own (as it was
 * built), another club's, or neutral ground. What MatchDayScreen shows a
 * manager, for the player's matches.
 */
import { getMatchLook } from "../../utils/groundBuilder";
import { getStadiumCapacity } from "../../utils/clubSystems";
import { computeAttendance } from "../../utils/fans";
import { neutralCrowd, neutralVenue } from "../../utils/venues";
import { estimateCapacity, generatedGroundModel, hashStr, userGroundModel, venueCapacity } from "../match/stadiumModel";
import { resolveMatchKits } from "../../utils/kits";

const clamp01 = (v) => Math.max(0.05, Math.min(1, v));

/** { look, kits, name, capacity } for a match between these two teams. */
export function matchSetting(state, match, homeTeam, awayTeam, { nation = false } = {}) {
  const k = resolveMatchKits(homeTeam, awayTeam), kits = { home: k.home.outfield.primary, away: k.away.outfield.primary, homeKit: k.home, awayKit: k.away };
  const jitter = (hashStr(String(match?.id)) % 1000) / 1000, awayFill = clamp01(0.35 + ((awayTeam?.reputation ?? 60) - 50) / 70 + jitter * 0.15);
  if (nation) {
    const capacity = match?.venue ? venueCapacity(match.venue) : 52000;
    const model = generatedGroundModel({ id: `nat|${match?.venue || homeTeam?.name}`, name: homeTeam?.name, reputation: 86, teamColor: homeTeam?.teamColor || "#4A5568", teamAwayColor: "#E5E7EB" }, { capacity, fill: 0.93, awayFill: 0.9, split: !!match?.venue });
    return { kits, look: { floodlights: model.floodlights, pitchQuality: 3, model }, name: match?.venue || `National Stadium, ${homeTeam?.name}`, capacity };
  }
  const neutral = neutralVenue(state, match), own = String(homeTeam?.id) === String(state.playerTeam) && !neutral;
  if (neutral) {
    const capacity = neutral.capacity || 60000, crowd = clamp01(neutralCrowd(state, match, capacity) / capacity);
    const model = generatedGroundModel({ id: `venue|${neutral.label}`, name: neutral.name, reputation: 88, teamColor: "#4A5568", teamAwayColor: "#C3CBD8" }, { capacity, fill: crowd, awayFill: crowd, split: true });
    return { kits, look: { floodlights: model.floodlights, pitchQuality: 3, model }, name: neutral.label, capacity };
  }
  if (own && state.stadium) {
    const base = getMatchLook(state.stadium, { staff: state.staff, sponsors: state.sponsors }), c = state.pitch?.condition, capacity = getStadiumCapacity(state.stadium) || estimateCapacity(homeTeam);
    let fill = 0.85;
    try {
      const att = computeAttendance(state, match)?.attendance;
      if (att != null && capacity > 0) fill = clamp01(att / capacity);
    } catch (e) {
      fill = 0.85;
    }
    const model = userGroundModel(base, state.stadium, { fill, awayFill, homeColor: homeTeam?.teamColor });
    if (Object.keys(model.stands).length) return { kits, look: { ...base, ...(c == null ? {} : { pitchQuality: c >= 80 ? 4 : c >= 62 ? 3 : c >= 42 ? 2 : 1 }), model }, name: state.stadium.name || `${homeTeam?.name} Stadium`, capacity };
  }
  const capacity = estimateCapacity(homeTeam), rep = homeTeam?.reputation ?? 60;
  const model = generatedGroundModel(homeTeam, { capacity, fill: clamp01(0.58 + (rep - 55) / 110 + ((awayTeam?.reputation ?? 60) - 60) / 200 + (match?.isCup ? 0.08 : 0) + (jitter - 0.5) * 0.12), awayFill });
  return { kits, look: { floodlights: model.floodlights, pitchQuality: rep >= 85 ? 3 : 2, model }, name: `${homeTeam?.name} Stadium`, capacity };
}
