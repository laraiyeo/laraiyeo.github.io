/**
 * honours.js — the club's honours, season by season, for the Clubhouse
 * "Honours" tab. Pure (tested in _tests/honours.js).
 *
 * Sources (all optional, so old saves load):
 *  - state.seasonHistory     league finish: champions / promoted
 *  - team.trophies           cups the club lifted: domestic cup (utils/cup.js)
 *                            and European trophies (utils/europeFlow.js)
 *  - state.cupHistory        every domestic cup final (a backup for cups whose
 *                            trophy entry is missing)
 *  - state.playoff           the current/last promotion play-off
 */

// (a domestic super cup — "Turkish Super Cup" — is a cup; the UEFA / European Super Cup is European)
const EURO_RE = /champions league|europa|conference|european|uefa/i;

const same = (a, b) => a != null && b != null && String(a) === String(b);

/** What kind of honour a trophy name is: "europe" | "cup". */
export function trophyKind(name = "") {
  return EURO_RE.test(name) ? "europe" : "cup";
}

/**
 * All honours, newest first: [{ key, season, name, kind, icon }]
 * kind: "league" | "promotion" | "playoff" | "cup" | "europe"
 */
export function clubHonours(state, team) {
  const out = [];
  const seen = new Set();
  const add = (h) => {
    const id = `${h.season ?? "?"}|${h.kind}|${String(h.name).toLowerCase()}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ ...h, key: id });
  };
  const hist = Array.isArray(state?.seasonHistory) ? state.seasonHistory.filter(Boolean) : [];
  const po = state?.playoff;
  const wonPlayoff = (season) => !!po && same(po.season, season) && po.winner != null && same(po.winner, state.playerTeam);

  hist.forEach((h) => {
    if (h.position === 1 && h.title) add({ season: h.season, name: `${h.league || "League"} regular-season winners`, kind: "league", icon: "ribbon" });
    else if (h.position === 1) add({ season: h.season, name: `${h.league || "League"} champions`, kind: "league", icon: "trophy" });
    else if (h.move === "promoted") {
      if (wonPlayoff(h.season)) add({ season: h.season, name: `${po.name || "Play-offs"} winners`, kind: "playoff", icon: "trophy" });
      else add({ season: h.season, name: `Promoted from the ${h.league || "league"}`, kind: "promotion", icon: "arrow-up-circle" });
    }
  });
  // A play-off won this season, before the season closes (promotion confirmed at the end)
  if (po && wonPlayoff(po.season) && !hist.some((h) => same(h.season, po.season))) {
    add({ season: po.season, name: `${po.name || "Play-offs"} winners`, kind: "playoff", icon: "trophy" });
  }
  (Array.isArray(team?.trophies) ? team.trophies : []).forEach((t) => {
    if (!t) return;
    const name = t.name || "Cup";
    add({ season: t.season ?? null, name, kind: trophyKind(name), icon: "trophy" });
  });
  (Array.isArray(state?.cupHistory) ? state.cupHistory : []).forEach((c) => {
    if (c && team && same(c.winner, team.id)) add({ season: c.season ?? null, name: c.name || "Cup", kind: trophyKind(c.name || ""), icon: "trophy" });
  });
  out.sort((a, b) => (b.season || 0) - (a.season || 0));
  return out;
}

/** Honours grouped by season: Map(season -> honour[]) */
export function honoursBySeason(honours) {
  const m = new Map();
  (honours || []).forEach((h) => {
    if (h.season == null) return;
    const k = Number(h.season);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(h);
  });
  return m;
}

/** Trophies only (titles, play-offs, cups, European) — what goes in the cabinet count. */
export function trophyCount(honours) {
  return (honours || []).filter((h) => h.icon === "trophy").length;
}
