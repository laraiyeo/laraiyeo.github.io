/**
 * utCareer.js — Ultimate Team "My Player" career mode (pure logic, no RN
 * imports so node tests can exercise it).
 *
 * The user creates one player (name, position, play style, nation, look). He
 * joins the club as a normal card at 60 OVR, but can't be sold, listed,
 * trained, merged or used in SBCs. The only way to raise his overall is to
 * spend stars, which are earned by finishing 1st–3rd in a Division Rivals
 * season (more in higher divisions). Every top-3 finish also puts a trophy in
 * his cabinet. Goals, assists and appearances are tracked from Rivals matches
 * and the 3v3 ladder.
 */
import { tierOf, ordinal, clubRoom } from "./utCore";

export const MP_START_OVR = 60;
export const MP_MAX_OVR = 99;
export const MP_CLUB_ID = "ut_my_club";
export const MP_LEAGUE_ID = "ut_my_league";
export const MP_LEAGUE = "Ultimate League";

// ── Positions & play styles ─────────────────────────────────────────────────
/** Pickable positions: group for the engine/filters, card roles, stat offsets from OVR. */
export const MP_POSITIONS = [
  { id: "GK", label: "Goalkeeper", group: "GK", roles: "GK", height: 190, off: { pac: -22, sho: -45, pas: -18, dri: -22, def: -38, phy: -8 }, gk: { DIV: 1, HAN: -1, KIC: -6, REF: 3, SPD: -14, POS: 0 } },
  { id: "CB", label: "Centre-back", group: "DEF", roles: "CB", height: 188, off: { pac: -6, sho: -28, pas: -10, dri: -12, def: 4, phy: 3 } },
  { id: "LB", label: "Left-back", group: "DEF", roles: "LB, LWB", height: 178, off: { pac: 4, sho: -20, pas: -3, dri: -2, def: 1, phy: -3 } },
  { id: "RB", label: "Right-back", group: "DEF", roles: "RB, RWB", height: 178, off: { pac: 4, sho: -20, pas: -3, dri: -2, def: 1, phy: -3 } },
  { id: "CDM", label: "Defensive mid", group: "MID", roles: "CDM, CM", height: 183, off: { pac: -6, sho: -10, pas: 1, dri: -3, def: 2, phy: 3 } },
  { id: "CM", label: "Central mid", group: "MID", roles: "CM, CDM", height: 180, off: { pac: -4, sho: -4, pas: 3, dri: 1, def: -6, phy: -1 } },
  { id: "CAM", label: "Attacking mid", group: "MID", roles: "CAM, CM", height: 177, off: { pac: -1, sho: 1, pas: 3, dri: 4, def: -28, phy: -10 } },
  { id: "LM", label: "Left mid", group: "MID", roles: "LM, LW", height: 176, off: { pac: 5, sho: -3, pas: 1, dri: 3, def: -22, phy: -8 } },
  { id: "RM", label: "Right mid", group: "MID", roles: "RM, RW", height: 176, off: { pac: 5, sho: -3, pas: 1, dri: 3, def: -22, phy: -8 } },
  { id: "LW", label: "Left wing", group: "FWD", roles: "LW, LM", height: 175, off: { pac: 6, sho: 0, pas: -1, dri: 4, def: -32, phy: -10 } },
  { id: "RW", label: "Right wing", group: "FWD", roles: "RW, RM", height: 175, off: { pac: 6, sho: 0, pas: -1, dri: 4, def: -32, phy: -10 } },
  { id: "ST", label: "Striker", group: "FWD", roles: "ST, CF", height: 184, off: { pac: 3, sho: 4, pas: -6, dri: 0, def: -36, phy: 1 } },
];
export const MP_POSITION_BY_ID = Object.fromEntries(MP_POSITIONS.map((p) => [p.id, p]));

/** Play styles shift a few attributes around the position template. */
export const MP_STYLES = [
  { id: "balanced", label: "Balanced", desc: "No weak spots", off: {} },
  { id: "pace", label: "Speedster", desc: "+Pace, +Dribbling", off: { pac: 5, dri: 2, phy: -4, sho: -1, def: -1 }, gkOff: { SPD: 6, KIC: 3, HAN: -3, POS: -2 } },
  { id: "power", label: "Powerhouse", desc: "+Physical, +Defending", off: { phy: 5, def: 2, pac: -4, dri: -2 }, gkOff: { HAN: 3, POS: 3, SPD: -4, KIC: -2 } },
  { id: "technical", label: "Technician", desc: "+Passing, +Shooting", off: { pas: 4, sho: 3, pac: -3, phy: -3 }, gkOff: { KIC: 5, REF: 2, DIV: -2, SPD: -2 } },
];
export const MP_STYLE_BY_ID = Object.fromEntries(MP_STYLES.map((s) => [s.id, s]));

export const MP_NATIONS = ["England", "Spain", "France", "Germany", "Italy", "Portugal", "Netherlands", "Belgium", "Brazil", "Argentina", "Uruguay", "Colombia", "United States", "Mexico", "Nigeria", "Ghana", "Senegal", "Morocco", "Japan", "Korea Republic"];

export const MP_HAIR_STYLES = ["Buzz", "Short", "Quiff", "Afro", "Bald"];

const clampStat = (v) => Math.max(20, Math.min(99, Math.round(v)));

/** Face-stat list for a keeper (same shape as makeCard's `gk`). */
function gkStats(ovr, pos, style) {
  return ["DIV", "HAN", "KIC", "REF", "SPD", "POS"].map((k) => [k, clampStat(ovr + (pos.gk?.[k] || 0) + (style.gkOff?.[k] || 0))]);
}

/** Attributes for a position + style at an overall: every stat moves 1:1 with OVR. */
export function myPlayerStats(role, styleId, ovr) {
  const pos = MP_POSITION_BY_ID[role] || MP_POSITION_BY_ID.CM;
  const style = MP_STYLE_BY_ID[styleId] || MP_STYLES[0];
  const isGk = pos.group === "GK";
  const out = {};
  for (const k of ["pac", "sho", "pas", "dri", "def", "phy"]) out[k] = clampStat(ovr + (pos.off[k] || 0) + (isGk ? 0 : style.off[k] || 0));
  out.gk = isGk ? gkStats(ovr, pos, style) : null;
  return out;
}

// ── Look ────────────────────────────────────────────────────────────────────
/**
 * Generated faces are seeded, so a chosen look (skin / hair colour / hair
 * style / beard) is turned into a seed that draws exactly that face.
 * `traitsFn` is GeneratedFace's faceTraits, `palettes` its { SKIN, HAIR }.
 */
export function findLookSeed(look, traitsFn, palettes, salt = "mp") {
  const want = {
    skin: palettes.SKIN[look.skin] ?? palettes.SKIN[0],
    hair: palettes.HAIR[look.hair] ?? palettes.HAIR[0],
    hairStyle: look.hairStyle ?? 1,
    beard: !!look.beard,
  };
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 60000; i++) {
    const seed = `${salt}_${i}`;
    const t = traitsFn(seed);
    const score = (t.skin === want.skin ? 4 : 0) + (t.hair === want.hair ? 2 : 0) + (t.hairStyle === want.hairStyle ? 2 : 0) + (t.beard === want.beard ? 1 : 0);
    if (score === 9) return seed;
    if (score > bestScore) {
      best = seed;
      bestScore = score;
    }
  }
  return best;
}

// ── Stars ───────────────────────────────────────────────────────────────────
/** Stars needed to go from `ovr` to ovr+1. */
export function starCost(ovr) {
  if (ovr >= MP_MAX_OVR) return Infinity;
  if (ovr < 75) return 1;
  if (ovr < 80) return 2;
  if (ovr < 85) return 3;
  if (ovr < 90) return 4;
  if (ovr < 95) return 5;
  return 6;
}

export const STAR_BANDS = [
  { from: 60, to: 74, cost: 1 },
  { from: 75, to: 79, cost: 2 },
  { from: 80, to: 84, cost: 3 },
  { from: 85, to: 89, cost: 4 },
  { from: 90, to: 94, cost: 5 },
  { from: 95, to: 98, cost: 6 },
];

/** Total stars to climb from one overall to another. */
export function starsBetween(from, to) {
  let n = 0;
  for (let o = from; o < Math.min(to, MP_MAX_OVR); o++) n += starCost(o);
  return n;
}

export const FINISH_STARS = { 1: 3, 2: 2, 3: 1 };

/** Bonus stars for a top-3 finish by division: Div 10–7 +0, 6–4 +1, 3–1 +2, Elite +3. */
export function divisionStarBonus(division) {
  if (division <= 0) return 3;
  if (division <= 3) return 2;
  if (division <= 6) return 1;
  return 0;
}

/** Stars for finishing `pos` in `division` (0 outside the top 3). */
export function starsForFinish(pos, division) {
  const base = FINISH_STARS[pos] || 0;
  return base ? base + divisionStarBonus(division) : 0;
}

/** Trophy for a top-3 finish, or null. */
export function trophyForFinish(pos, division, outcome) {
  if (!FINISH_STARS[pos]) return null;
  const div = division === 0 ? "Elite Division" : `Division ${division}`;
  const kind = pos === 1 ? "gold" : pos === 2 ? "silver" : "bronze";
  const title = pos === 1 ? `${div} Champions` : pos === 2 ? `${div} Runners-up` : `${div} Third Place`;
  return { kind, title, division, position: pos, promoted: outcome === "promoted" };
}

// ── State ───────────────────────────────────────────────────────────────────
const emptyLine = () => ({ apps: 0, goals: 0, assists: 0, motm: 0, ratingSum: 0, rated: 0 });

/** Normalise a stored player (older shapes / missing fields). */
export function normMyPlayer(mp) {
  if (!mp) return null;
  return {
    stars: 0,
    starsEarned: 0,
    starsSpent: 0,
    ovr: MP_START_OVR,
    trophies: [],
    seasons: [],
    notice: null,
    ...mp,
    rivals: { ...emptyLine(), ...(mp.rivals || {}) },
    ladder: { ...emptyLine(), ...(mp.ladder || {}) },
    season: { ...emptyLine(), ...(mp.season || {}) },
  };
}

/** Career totals across Rivals and the ladder. */
export function myPlayerTotals(mp) {
  const p = normMyPlayer(mp);
  if (!p) return { apps: 0, goals: 0, assists: 0, motm: 0, avgRating: 0 };
  return {
    apps: p.rivals.apps + p.ladder.apps,
    goals: p.rivals.goals + p.ladder.goals,
    assists: p.rivals.assists + p.ladder.assists,
    motm: p.rivals.motm,
    avgRating: p.rivals.rated ? Math.round((p.rivals.ratingSum / p.rivals.rated) * 10) / 10 : 0,
  };
}

/** The club card for the player (rebuilt whenever he changes). */
export function buildMyPlayerCard(mp, clubName = "My Ultimate XI") {
  const pos = MP_POSITION_BY_ID[mp.role] || MP_POSITION_BY_ID.CM;
  const ovr = Math.max(MP_START_OVR, Math.min(MP_MAX_OVR, mp.ovr || MP_START_OVR));
  const st = myPlayerStats(pos.id, mp.style, ovr);
  return {
    uid: mp.uid,
    pid: mp.faceSeed || `mp_${mp.uid}`,
    name: mp.name,
    // realName mirrors the name so the licensed/unlicensed name passes leave it alone
    realName: mp.name,
    ovr,
    baseOvr: MP_START_OVR,
    pos: pos.group,
    roles: pos.roles,
    nat: mp.nat || "England",
    club: clubName,
    realClub: clubName,
    clubId: MP_CLUB_ID,
    league: MP_LEAGUE,
    leagueId: MP_LEAGUE_ID,
    face: "",
    age: mp.age || 18,
    pac: st.pac,
    sho: st.sho,
    pas: st.pas,
    dri: st.dri,
    def: st.def,
    phy: st.phy,
    gk: st.gk,
    height: pos.height,
    skill: pos.group === "GK" ? 1 : mp.style === "technical" || mp.style === "pace" ? 4 : 3,
    tier: tierOf(ovr),
    rare: true,
    special: "",
    level: 0,
    untradeable: true,
    myPlayer: true,
  };
}

/** Can't be sold, listed, trained, merged or used in an SBC. */
export const isLockedCard = (c) => !!c?.myPlayer;

/**
 * Shared-reducer guard: strips / rejects actions that would sell, list,
 * train, merge, combine or SBC the career player. Returns the (possibly
 * filtered) action, or null to ignore it.
 */
export function guardMyPlayerAction(state, action) {
  const uid = state?.myPlayer?.uid;
  if (!uid || !action) return action;
  const locked = (u) => u === uid || isLockedCard(state.cards?.[u]);
  switch (action.type) {
    case "SELL":
      return Array.isArray(action.uids) && action.uids.some(locked) ? { ...action, uids: action.uids.filter((u) => !locked(u)) } : action;
    case "PACK_DONE":
      return Array.isArray(action.sell) && action.sell.some(locked) ? { ...action, sell: action.sell.filter((u) => !locked(u)) } : action;
    case "COMBINE":
    case "SBC_DONE":
      return (action.uids || []).some(locked) ? null : action;
    case "UPGRADE":
    case "MERGE":
    case "LIST_CARD":
      return locked(action.uid) || locked(action.dupUid) ? null : action;
    default:
      return action;
  }
}

/** Put the (rebuilt) card back into the club. */
function syncCard(state, mp) {
  const card = buildMyPlayerCard(mp, state.clubName);
  return { ...state, myPlayer: mp, cards: { ...state.cards, [card.uid]: card } };
}

/** Older saves have no player; a player whose card went missing gets it back. */
export function migrateMyPlayer(state) {
  if (!state?.myPlayer) return state;
  const mp = normMyPlayer(state.myPlayer);
  if (!state.cards?.[mp.uid]) return syncCard(state, mp);
  return state;
}

const cleanName = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 24);

export function createMyPlayer(state, spec, at = Date.now()) {
  if (!state?.created || state.myPlayer) return state;
  // He is a normal club card for the 75-card limit
  if (clubRoom(state) <= 0) return state;
  const name = cleanName(spec.name);
  if (!name || !MP_POSITION_BY_ID[spec.role]) return state;
  const mp = normMyPlayer({
    uid: spec.uid || `mp${at.toString(36)}`,
    name,
    role: spec.role,
    style: MP_STYLE_BY_ID[spec.style] ? spec.style : "balanced",
    nat: spec.nat || "England",
    look: spec.look || null,
    faceSeed: spec.faceSeed || null,
    age: 18,
    ovr: MP_START_OVR,
    created: at,
  });
  return syncCard(state, mp);
}

export function editMyPlayer(state, patch) {
  if (!state?.myPlayer) return state;
  const mp = normMyPlayer(state.myPlayer);
  const name = patch.name != null ? cleanName(patch.name) || mp.name : mp.name;
  const next = { ...mp, name, ...(patch.look ? { look: patch.look } : {}), ...(patch.faceSeed ? { faceSeed: patch.faceSeed } : {}), ...(patch.nat ? { nat: patch.nat } : {}) };
  return syncCard(state, next);
}

/** Spend stars for +1 OVR. */
export function upgradeMyPlayer(state) {
  if (!state?.myPlayer) return state;
  const mp = normMyPlayer(state.myPlayer);
  const cost = starCost(mp.ovr);
  if (!Number.isFinite(cost) || mp.stars < cost) return state;
  return syncCard(state, { ...mp, ovr: mp.ovr + 1, stars: mp.stars - cost, starsSpent: mp.starsSpent + cost });
}

/** Add one match to a stat line. `line` is "rivals" or "ladder". */
function addMatch(mp, line, { goals = 0, assists = 0, motm = false, rating = null }) {
  const add = (l) => ({
    ...l,
    apps: l.apps + 1,
    goals: l.goals + goals,
    assists: l.assists + assists,
    motm: l.motm + (motm ? 1 : 0),
    ratingSum: l.ratingSum + (rating != null ? rating : 0),
    rated: l.rated + (rating != null ? 1 : 0),
  });
  return { ...mp, [line]: add(mp[line]), season: line === "rivals" ? add(mp.season) : mp.season };
}

/** Count goals/assists for a uid in a goal list ({ mine, pid|uid, aid|assistUid, player, assist }). */
export function countContributions(goals, uid, name) {
  let g = 0;
  let a = 0;
  for (const x of goals || []) {
    if (!x || x.mine === false) continue;
    const scorer = x.pid ?? x.uid;
    const assister = x.aid ?? x.assistUid;
    if (scorer != null ? scorer === uid : name && x.player === name) g++;
    if (assister != null ? assister === uid : name && x.assist === name) a++;
  }
  return { goals: g, assists: a };
}

/**
 * After a Rivals match: appearance + goals/assists (if he played), then on
 * the last round of the season the stars and trophy for a top-3 finish.
 * `appeared`: [{ id, rating }] from the match screen (optional); `xi`: the
 * squad's XI at kick-off; `seasonFinish`: { position, division, outcome }.
 */
export function myPlayerAfterRivals(state, { goals, appeared, xi, motm, seasonFinish, at = Date.now() }) {
  if (!state?.myPlayer) return state;
  let mp = normMyPlayer(state.myPlayer);
  const uid = mp.uid;
  const entry = Array.isArray(appeared) ? appeared.find((p) => p && p.id === uid) : null;
  const c = countContributions(goals, uid, mp.name);
  const played = !!entry || (Array.isArray(xi) && xi.includes(uid)) || c.goals > 0 || c.assists > 0;
  if (played) mp = addMatch(mp, "rivals", { ...c, motm: motm?.id === uid, rating: entry?.rating ?? null });
  if (seasonFinish) {
    const { position, division, outcome } = seasonFinish;
    const stars = starsForFinish(position, division);
    const trophy = trophyForFinish(position, division, outcome);
    const record = { division, position, outcome: outcome || null, stars, apps: mp.season.apps, goals: mp.season.goals, assists: mp.season.assists, at };
    mp = {
      ...mp,
      stars: mp.stars + stars,
      starsEarned: mp.starsEarned + stars,
      trophies: trophy ? [{ ...trophy, at }, ...mp.trophies].slice(0, 60) : mp.trophies,
      seasons: [record, ...mp.seasons].slice(0, 30),
      season: emptyLine(),
      notice: { stars, trophy, position, division, label: `${ordinal(position)} in ${division === 0 ? "Elite Division" : `Division ${division}`}`, at },
    };
  }
  return { ...state, myPlayer: mp };
}

/** After a 3v3 ladder match he took part in. */
export function myPlayerAfterLadder(state, { trio, goals }) {
  if (!state?.myPlayer) return state;
  const mp = normMyPlayer(state.myPlayer);
  if (!Array.isArray(trio) || !trio.includes(mp.uid)) return state;
  return { ...state, myPlayer: addMatch(mp, "ladder", countContributions(goals, mp.uid, mp.name)) };
}

/** Trophy cabinet grouped by title: [{ title, kind, division, count }]. */
export function trophyCabinet(trophies) {
  const map = new Map();
  for (const t of trophies || []) {
    const k = t.title;
    if (!map.has(k)) map.set(k, { title: t.title, kind: t.kind, division: t.division, position: t.position, count: 0 });
    map.get(k).count++;
  }
  return [...map.values()].sort((a, b) => a.position - b.position || a.division - b.division);
}

export function myPlayerReducer(state, action) {
  switch (action.type) {
    case "MYPLAYER_CREATE":
      return createMyPlayer(state, action.spec || {}, action.at || Date.now());
    case "MYPLAYER_EDIT":
      return editMyPlayer(state, action.patch || {});
    case "MYPLAYER_UPGRADE":
      return upgradeMyPlayer(state);
    case "MYPLAYER_ACK":
      return state?.myPlayer ? { ...state, myPlayer: { ...state.myPlayer, notice: null } } : state;
    default:
      return state;
  }
}
