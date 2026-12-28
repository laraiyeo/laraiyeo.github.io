/**
 * formerPlayer.js — the player page of someone who is in none of the career's
 * squads any more: sold abroad, released, gone with his club, or retired.
 *
 * Nothing new has to be saved for it (old saves work too). He is put together
 * from the records the save already keeps when a player goes:
 *   state.academyGradRecords  graduates: who he was, how and when he left
 *   state.knownPlayers        his figures the day he left the manager's club
 *   state.leagueAlumni        his season lines and awards
 *   state.freeAgents          still without a club: his full record
 * and aged through the New Years since, like everyone else in the world.
 *
 * formerPlayer(state, id) → { player, team, status } or null (nothing known,
 * or he is in a squad: the page finds him there itself).
 *   status: { kind: "free" | "sold" | "left" | "released" | "retired", title,
 *             text, icon, season, apps, goals, seasons, fee }
 */
import { ageDbRow, worldYearsOf } from "./worldPlayers";
import { withAlumni } from "./leagueAlumni";
import { abroadLoanee } from "./loans";
import { teamById } from "./teamLookup";
import { RETIRE_FROM_AGE } from "./retirement";
import { formatMoney } from "./clubSystems";

const sid = (v) => (v == null ? "" : String(v));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];
const n = (v, one, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;
const abs = (s, w) => num(s) * 60 + num(w);

/** `p` after `years` New Years (attributes, value and wage moved with him), and whether he has stopped by now. */
function aged(p, years) {
  if (!(years > 0) || p.age == null || !p.overall) return { p, retired: null };
  const row = { player_id: sid(p.id), age: p.age, overall: p.overall, potential: p.potential ?? p.overall, value_eur: p.value || 0, wage_eur: p.wage || 0 };
  ATTRS.forEach((k) => p[k] != null && (row[k === "physical" ? "physic" : k] = p[k]));
  const r = ageDbRow(row, years), d = r.overall - p.overall;
  const out = { ...p, age: r.age, overall: r.overall, potential: r.potential, ...(p.value ? { value: r.value_eur } : {}), ...(p.wage ? { wage: r.wage_eur } : {}) };
  ATTRS.forEach((k) => p[k] != null && (out[k] = r[k === "physical" ? "physic" : k]));
  if (p.positionRatings) out.positionRatings = Object.fromEntries(Object.entries(p.positionRatings).map(([k, v]) => [k, Number.isFinite(v) ? Math.max(1, Math.min(99, v + d)) : v]));
  return { p: out, retired: r.retired_season ?? null };
}

/** Season totals out of his competition lines, for the parts of the page that read the season aggregate. */
function withTotals(p) {
  if (!p.compStats || Object.keys(p.statistics || {}).length) return p;
  const statistics = {};
  for (const [s, lines] of Object.entries(p.compStats)) {
    const own = (lines || []).filter((l) => l && !l.est);
    if (!own.length) continue;
    const t = (k) => own.reduce((a, l) => a + num(l[k]), 0);
    statistics[s] = { appearances: t("ap"), goals: t("g"), assists: t("a"), matchRating: t("rs") / 10, matchRatingCount: t("rc"), cleanSheets: t("cs"), goalsAgainst: t("gc"), minutesPlayed: t("mp"), motm: t("motm"), yellowCards: t("yc"), redCards: t("red"), matches: [] };
  }
  return { ...p, statistics };
}

/** He is with a club of the league, or out on loan abroad. */
function inSquad(state, id) {
  for (const t of state?.teams || []) if ((t.players || []).some((p) => sid(p.id) === id)) return true;
  return !!abroadLoanee(state, id);
}

export function formerPlayer(state, playerId) {
  const id = sid(playerId);
  if (!id || !state || inSquad(state, id)) return null;
  const rec = state.academyGradRecords?.[id] || null, known = state.knownPlayers?.[id] || null;
  const free = (state.freeAgents || []).find((p) => sid(p?.id) === id) || null;
  if (!rec && !known && !free) return null;

  // The later of the two notes about him counts (he may have left twice)
  const recAt = rec ? abs(rec.left?.season, rec.left?.week) : -1, knownAt = known ? abs(known.s, known.w) : -1;
  const figures = {};
  if (known) ["overall", "potential", "age", "position", "value", "wage", "positionRatings", ...ATTRS].forEach((k) => known[k] != null && (figures[k] = known[k]));
  const mine = Object.fromEntries(Object.entries(rec?.player || {}).filter(([, v]) => v != null && v !== ""));
  let p = recAt > knownAt ? { ...known?.card, ...figures, ...mine } : { ...mine, ...known?.card, ...figures };
  if (!p.name && !free) return null;

  const sale = [...(state.transferHistory || [])].reverse().find((h) => sid(h.playerId) === id && h.type === "OUT" && !h.loan && h.toTeamId != null) || null;
  const left = rec?.left || (sale ? { how: "sold", season: sale.season, week: sale.week, to: sale.toTeam, toId: sale.toTeamId, toColor: sale.toTeamColor, toLogo: sale.toTeamLogoUrl } : { how: known ? "released" : "left", season: known?.s, week: known?.w });
  const season = left.season ?? known?.s ?? null;
  // New Years since he left (older records carry no year: the seasons since)
  const year = recAt > knownAt ? rec?.y ?? null : known?.y ?? rec?.y ?? null;
  const years = Math.max(0, year != null ? worldYearsOf(state) - year : season != null ? num(state.currentSeason) - season : 0);

  // "Retired" in a young man's record is a contract that ran out (records
  // before this file): nobody retires before RETIRE_FROM_AGE
  let kind = free ? "free" : left.how === "retired" && num(p.age) < RETIRE_FROM_AGE ? "released" : left.how || "left";
  let stopped = kind === "retired" ? season : null;
  if (free) p = { ...p, ...free };
  else if (kind !== "retired") {
    const now = aged({ ...p, id }, years);
    p = now.p;
    if (now.retired != null && num(p.age) >= RETIRE_FROM_AGE) {
      kind = "retired";
      stopped = season != null ? Math.min(num(state.currentSeason), season + now.retired) : null;
    }
  }

  // Where he is: the club that bought him (or the one he left the league with), and any move since
  const move = [...(state.world?.moves || [])].filter((m) => sid(m.id) === id && !m.loan).sort((a, b) => abs(b.s, b.w) - abs(a.s, a.w))[0];
  const clubId = ["free", "released"].includes(kind) ? null : move && abs(move.s, move.w) >= abs(season, left.week) ? move.to : left.toId ?? null;
  const live = clubId != null ? teamById(state, clubId) : null;
  const club = live || (clubId != null || left.to ? { id: clubId, name: left.to || "", teamColor: left.toColor || "", teamLogoUrl: left.toLogo || "", players: [] } : null);
  // An older record kept no clubs: he was at least at the one that brought him up
  const home = rec && !p.teamHistory?.length ? teamById(state, rec.clubId) : null;
  if (home) p = { ...p, teamHistory: [{ teamId: home.id, teamName: home.name, teamColor: home.teamColor || "", teamLogoUrl: home.teamLogoUrl || "", startSeason: rec.tag?.season ?? null, startWeek: 1, ...(season != null ? { endSeason: season, endWeek: left.week } : {}) }] };
  const player = withTotals(
    withAlumni(state, {
      teamHistory: [],
      positionRatings: {},
      morale: null,
      contract: null,
      ...p,
      id: rec?.id ?? free?.id ?? playerId,
      potential: p.potential ?? p.overall,
      ...(rec?.tag ? { academyGraduate: rec.tag } : {}),
      teamId: kind === "retired" ? null : clubId,
      teamName: kind === "retired" ? "" : club?.name || "",
      former: kind,
    }),
  );

  const lines = Object.values(player.compStats || {}).flat().filter((l) => l && !l.est);
  const apps = lines.length ? lines.reduce((t, l) => t + num(l.ap), 0) : num(rec?.apps), goals = lines.length ? lines.reduce((t, l) => t + num(l.g), 0) : num(rec?.goals);
  const record = `${n(apps, "senior game")}${goals ? `, ${n(goals, "goal")}` : ""}`;
  const fee = kind === "sold" && sale?.amount ? formatMoney(sale.amount) : null;
  const when = season != null ? ` in season ${season}` : "";
  const status = {
    free: { title: "Free agent", icon: "document-text-outline", text: `Without a club${free?.released?.season != null ? ` since the end of season ${free.released.season}` : when.replace(" in", " since")}. You can sign him from the transfer market.` },
    sold: { title: `Now at ${club?.name || "a club abroad"}`, icon: "airplane-outline", text: `Sold${left.to ? ` to ${left.to}` : " abroad"}${when}${fee ? ` for ${fee}` : ""}.` },
    left: { title: club?.name ? `Now at ${club.name}` : "Left the league", icon: "exit-outline", text: club?.name ? `${club.name} left this league${when}, and he went with them.` : `He left the league${when}.` },
    released: { title: "Released", icon: "exit-outline", text: `Let go${when}. He plays outside this league now.` },
    retired: { title: "Retired", icon: "medal-outline", text: `He has finished playing${stopped != null ? `: he stopped in season ${stopped}` : ""}${p.age ? `, aged ${p.age}` : ""}.` },
  }[kind] || { title: "Left the league", icon: "exit-outline", text: `He left the league${when}.` };
  return { player, team: kind === "retired" ? null : club, status: { kind, season, stopped, apps, goals, fee, record, seasons: Object.keys(player.compStats || {}).length, ...status } };
}
