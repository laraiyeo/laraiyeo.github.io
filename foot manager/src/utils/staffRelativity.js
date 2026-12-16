/**
 * staffRelativity.js — staff skill is relative to the club's league.
 *
 * Every member of staff (and every candidate on the market) has an ABSOLUTE
 * `ability`: the rating they would have in a league of strength REF_STRENGTH
 * (70, about Championship level). The `rating` the rest of the game reads
 * (stars, effects, wages, renewal talks) is that ability seen from the league
 * the club is in now:
 *
 *   rating  = clamp(round(ability − K × (strength − REF)), 40, 99)    K = 5.5
 *   ability = rating + K × (strength − REF)
 *
 * League strength = the average squad rating of the division's clubs
 * (world.teams[].rating; Premier League ≈ 77.6, Championship ≈ 69.4, League
 * One ≈ 64.5, La Liga ≈ 75.2, Serie C ≈ 62.6). One step between the English
 * divisions is about 4–5 strength = 22–27 rating = 2 stars, so a 5★ League One
 * coach (rated 95) is a 3★ (≈73) in the Championship, ½★ in the Premier
 * League, and a 5★ again if the club goes back down. Strengths are measured
 * once per league and kept in state.staffLeague.seen, so a promotion and a
 * relegation cancel out exactly.
 *
 * state.staff[role].rating is kept in step with the current league by
 * syncStaffRelativity (run after every action by gameReducer), so code that
 * reads `rating` directly sees the relative value; staffMember / staffRating
 * do the same conversion on the fly (safe mid-reducer, before the sync).
 * Old saves: staff with no `ability` are taken to be rated for the league the
 * club is in when the save loads, and converted once.
 *
 * No imports on purpose: clubSystems, staffSystem, scouting and the rest all
 * import this module.
 */

export const REF_STRENGTH = 70;
export const STRENGTH_K = 5.5;
const MIN_RATING = 40;
const MAX_RATING = 99;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);

/** Rating (40–99) an absolute ability shows in a league of this strength. */
export const toRating = (ability, strength) => Math.round(clamp(num(ability) - STRENGTH_K * (num(strength) - REF_STRENGTH), MIN_RATING, MAX_RATING));
/** Absolute ability behind a rating seen in a league of this strength. */
export const toAbility = (rating, strength) => round1(num(rating) + STRENGTH_K * (num(strength) - REF_STRENGTH));

/** Half stars (½–5) from a 40–99 rating: the same scale as clubSystems.halfStars. */
export const ratingHalfStars = (rating) => (!rating ? 0 : clamp(Math.round(((rating - 40) / 55) * 10) / 2, 0.5, 5));
const halfRound = (v) => clamp(Math.round(v * 2) / 2, 0.5, 5);

// ─────────────────────────────────────────────────────────────────────────────
// Leagues
// ─────────────────────────────────────────────────────────────────────────────

/** Key of the club's current league (world tier key, else the database league id). */
export function staffLeagueKey(state) {
  const w = state?.world;
  if (w?.userLeague) return String(w.userLeague);
  const id = state?.selectedLeague?.league_id ?? state?.leagueData?.leagueId;
  return id != null ? String(id) : "league";
}

/** Display name of a league ("Championship"). */
export function staffLeagueName(state, key = staffLeagueKey(state)) {
  const meta = state?.world?.meta?.[key];
  if (meta?.name) return meta.name;
  if (key === staffLeagueKey(state)) return state?.selectedLeague?.league_name || state?.leagueData?.leagueName || "the league";
  return "another league";
}

const squadStrength = (team) => {
  const top = [...(team?.players || [])].map((p) => num(p?.overall)).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 16);
  return top.length ? top.reduce((s, v) => s + v, 0) / top.length : NaN;
};

/** Average squad rating of a league's clubs (REF_STRENGTH when unknown). */
export function measureLeagueStrength(state, key = staffLeagueKey(state)) {
  const w = state?.world;
  const ids = w?.leagues?.[key]?.teams;
  if (ids?.length && w?.teams) {
    const r = ids.map((id) => num(w.teams[id]?.rating)).filter(Number.isFinite);
    if (r.length) return round1(r.reduce((s, v) => s + v, 0) / r.length);
  }
  if (key === staffLeagueKey(state) && state?.teams?.length) {
    const r = state.teams.map(squadStrength).filter(Number.isFinite);
    if (r.length) return round1(r.reduce((s, v) => s + v, 0) / r.length);
  }
  return REF_STRENGTH;
}

/** Strength of a league: the frozen figure from state.staffLeague.seen, else measured now. */
export function leagueStrengthFor(state, key = staffLeagueKey(state)) {
  const seen = num(state?.staffLeague?.seen?.[key]);
  return Number.isFinite(seen) ? seen : measureLeagueStrength(state, key);
}

/** The league below (or, at the bottom, above) the current one in the same country: { key, name } or null. */
export function neighbourLeague(state) {
  const w = state?.world;
  const me = w?.meta?.[w?.userLeague];
  if (!me) return null;
  const metas = Object.values(w.meta).filter((m) => m && m.country === me.country && m.key !== me.key);
  const pick = metas.find((m) => m.level === me.level + 1) || metas.find((m) => m.level === me.level - 1);
  return pick ? { key: pick.key, name: pick.name } : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Members
// ─────────────────────────────────────────────────────────────────────────────

const subOffsets = (m, base) => {
  const out = {};
  if (m.sub && typeof m.sub === "object") {
    out.sub = {};
    Object.entries(m.sub).forEach(([k, v]) => Number.isFinite(v) && (out.sub[k] = v - base));
  }
  if (Array.isArray(m.shownRange)) out.range = [num(m.shownRange[0]) - base, num(m.shownRange[1]) - base];
  if (m.subRanges && typeof m.subRanges === "object") {
    out.subRanges = {};
    Object.entries(m.subRanges).forEach(([k, r]) => Array.isArray(r) && (out.subRanges[k] = [num(r[0]) - base, num(r[1]) - base]));
  }
  return out;
};

/** Stars, sub-skills and shown ranges for a new rating (kept the same distance from the stars as before). */
function rederive(m, rating) {
  const stars = ratingHalfStars(rating);
  const off = m.starOff || {};
  const out = { stars };
  if (off.sub && m.sub) {
    out.sub = { ...m.sub };
    Object.entries(off.sub).forEach(([k, d]) => Number.isFinite(d) && (out.sub[k] = halfRound(stars + d)));
  }
  if (off.range && Array.isArray(m.shownRange) && off.range.every(Number.isFinite)) {
    const lo = halfRound(Math.min(stars, stars + off.range[0]));
    out.shownRange = [lo, halfRound(Math.max(stars, lo, stars + off.range[1]))];
  }
  if (off.subRanges && m.subRanges) {
    out.subRanges = { ...m.subRanges };
    Object.entries(off.subRanges).forEach(([k, r]) => {
      if (!Array.isArray(r) || !r.every(Number.isFinite)) return;
      const lo = halfRound(stars + r[0]);
      out.subRanges[k] = [lo, halfRound(Math.max(lo, stars + r[1]))];
    });
  }
  return out;
}

/**
 * A member (or candidate) seen from the league `key` of strength `strength`.
 * Returns the same object when nothing changes. A rating edited since the last
 * sync (a coaching course) moves their absolute ability by the same amount.
 */
export function rebaseMember(m, key, strength) {
  if (!m || typeof m !== "object" || !Number.isFinite(num(m.rating)) || !Number.isFinite(num(strength))) return m;
  const rating = num(m.rating);
  const fresh = !Number.isFinite(num(m.ability)) || !Number.isFinite(num(m.relStrength));
  let ability = num(m.ability);
  const relStrength = fresh ? strength : num(m.relStrength);
  if (fresh) {
    // Old save or a new candidate: rated for the league the club is in now
    ability = toAbility(rating, strength);
  } else {
    const exp = toRating(ability, relStrength);
    if (exp !== rating) {
      // Same amount on the absolute scale; from a clamped 40/99 start, at least
      // enough to show the new rating
      const shifted = ability + rating - exp;
      const want = toAbility(rating, relStrength);
      const clamped = exp <= MIN_RATING || exp >= MAX_RATING;
      ability = round1(!clamped ? shifted : rating > exp ? Math.max(shifted, want) : Math.min(shifted, want));
    }
  }
  if (!fresh && m.relLeague === key && relStrength === strength && ability === m.ability) return m;
  const next = toRating(ability, strength);
  const out = { ...m, ability, relLeague: key, relStrength: strength, rating: next };
  // The league they were first rated in (the detail view compares with it)
  if (fresh && !m.homeLeague) out.homeLeague = key;
  if (!m.starOff) out.starOff = subOffsets(m, Number.isFinite(num(m.stars)) ? num(m.stars) : ratingHalfStars(rating));
  if (next !== rating || (!fresh && ability !== m.ability)) Object.assign(out, rederive(out, next));
  return out;
}

/** The member as the current league sees them (rating, stars and sub-skills). */
export function relativeMember(m, state) {
  if (!m || !state || !Number.isFinite(num(m.ability))) return m;
  const key = staffLeagueKey(state);
  if (m.relLeague === key && Number.isFinite(num(m.relStrength)) && toRating(m.ability, m.relStrength) === num(m.rating)) return m;
  return rebaseMember(m, key, leagueStrengthFor(state, key));
}

/** The one way in for effects: state.staff[role] relative to the current league (null when the chair's empty). */
export const staffMember = (state, role) => relativeMember(state?.staff?.[role] || null, state);
/** Relative 40–99 rating of a member (0 for nobody). */
export const relativeRating = (m, state) => num(relativeMember(m, state)?.rating) || 0;
/** Relative rating of whoever holds `role` (0 when the chair's empty). */
export const staffRating = (state, role) => relativeRating(state?.staff?.[role], state);
/** Half stars an absolute ability shows in a league of this strength. */
export const relativeStars = (ability, strength) => ratingHalfStars(toRating(ability, strength));

/**
 * Stars this member would show in another league (by key), or null when that
 * league's strength isn't known (no world).
 */
export function starsInLeague(m, state, key) {
  if (!m || !key) return null;
  const strength = num(state?.staffLeague?.seen?.[key]);
  const s = Number.isFinite(strength) ? strength : state?.world?.leagues?.[key] ? measureLeagueStrength(state, key) : NaN;
  if (!Number.isFinite(s)) return null;
  const cur = relativeMember(m, state);
  const ability = Number.isFinite(num(cur?.ability)) ? cur.ability : toAbility(num(cur?.rating) || 0, leagueStrengthFor(state));
  return ratingHalfStars(toRating(ability, s));
}

// ─────────────────────────────────────────────────────────────────────────────
// Sync (gameReducer, after every action)
// ─────────────────────────────────────────────────────────────────────────────

const mapObj = (o, fn) => {
  if (!o || typeof o !== "object") return o;
  let changed = false;
  const out = {};
  Object.entries(o).forEach(([k, v]) => {
    const n = fn(v);
    if (n !== v) changed = true;
    out[k] = n;
  });
  return changed ? out : o;
};
const mapArr = (a, fn) => {
  if (!Array.isArray(a)) return a;
  let changed = false;
  const out = a.map((v) => {
    const n = fn(v);
    if (n !== v) changed = true;
    return n;
  });
  return changed ? out : a;
};

/**
 * Keep every member's and candidate's rating relative to the club's current
 * league (and convert old saves' staff once). Returns `state` untouched when
 * nothing changed.
 */
export function syncStaffRelativity(state) {
  if (!state || !state.playerTeam) return state;
  const key = staffLeagueKey(state);
  let sl = state.staffLeague;
  if (!sl || sl.key !== key || !Number.isFinite(num(sl.seen?.[key]))) {
    const seen = { ...(sl?.seen || {}) };
    Object.keys(state.world?.leagues || {}).forEach((k) => {
      if (!Number.isFinite(num(seen[k]))) seen[k] = measureLeagueStrength(state, k);
    });
    if (!Number.isFinite(num(seen[key]))) seen[key] = measureLeagueStrength(state, key);
    sl = { key, strength: seen[key], seen };
  }
  const strength = sl.strength;
  const staff = mapObj(state.staff, (m) => rebaseMember(m, key, strength));
  const staffMarket = mapArr(state.staffMarket, (c) => rebaseMember(c, key, strength));
  if (sl === state.staffLeague && staff === state.staff && staffMarket === state.staffMarket) return state;
  return { ...state, staffLeague: sl, staff, staffMarket };
}

/**
 * "★★★ in Championship (★★★★★ in League One)" data for a member's detail
 * view: { here: { name, stars }, other: { name, stars } | null }.
 * `other` is the league they were first rated in when that's not this one,
 * else the division below (or above, at the bottom).
 */
export function leagueContext(m, state) {
  if (!m || !state) return null;
  const key = staffLeagueKey(state);
  const cur = relativeMember(m, state);
  const here = { key, name: staffLeagueName(state, key), stars: ratingHalfStars(num(cur?.rating) || 0) };
  let other = null;
  const homeKey = m.homeLeague && m.homeLeague !== key ? m.homeLeague : null;
  const n = homeKey ? { key: homeKey, name: staffLeagueName(state, homeKey) } : neighbourLeague(state);
  if (n) {
    const stars = starsInLeague(cur, state, n.key);
    if (stars != null) other = { key: n.key, name: n.name, stars };
  }
  return { here, other };
}

/** ★★★½ text for half stars. */
export const starGlyphs = (v) => {
  const x = Math.max(0, Math.round((Number(v) || 0) * 2) / 2);
  const whole = Math.floor(x);
  return `${"★".repeat(whole)}${x - whole >= 0.5 ? "½" : ""}` || "½";
};
