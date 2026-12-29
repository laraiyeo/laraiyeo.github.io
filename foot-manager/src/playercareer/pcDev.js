/**
 * pcDev.js — developer mode in a player career: every number of the player
 * himself. The club and its squad go through utils/developer.js, as in a
 * manager career. Works only when the career was started with it on.
 *
 *   dispatch({ type: PC.DEV, payload: { op, … } })
 */
import { ARCHETYPE, ATTRS, BOOTS, GK_ATTRS, HOMES, ROLE_KIND } from "./pcData";
import { attrCap, clamp, clauseFits, isKeeper, kindOf, mended, myPlayer, overallExact, overallOf } from "./pcCore";
import { learnable } from "./pcPerks";
import { offerFrom, ROLES } from "./pcAgent";
import { TERMS } from "./pcContract";
import { withMe } from "./pcLife";
import { nationOf } from "./pcNation";
import { NATIONS } from "../data/tournamentData";
import { clubDirectory, filterClubs } from "../utils/changeClub";
import { devLocked, devOn } from "../utils/developer";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
const num = (v, [lo, hi]) => clamp(Math.round(Number(v) || 0), lo, hi);
/** What may be typed in, and how far: on the career … */
export const PC_LIMITS = { level: [1, 99], points: [0, 999], ceiling: [40, 99], cash: [0, 9_999_000_000], followers: [50, 900_000_000], manager: [0, 100], team: [0, 100], crowd: [0, 100], media: [0, 100], sharp: [0, 100], golden: [0, 30] };
/** … on his body, and on his contract. */
export const BODY_LIMITS = { age: [15, 45], fitness: [20, 100], morale: [5, 100], injured: [0, 60], suspended: [0, 20] };
const mine = (pc) => ATTRS.filter((k) => GK_ATTRS.includes(k) === isKeeper(pc) || !GK_ATTRS.includes(k));

/** Attributes moved up or down together until the overall says `want`. */
export function attrsAt(pc, want) {
  const attrs = { ...pc.attrs }, keys = isKeeper(pc) ? GK_ATTRS : mine(pc);
  for (let i = 0; i < 24; i++) {
    const d = want - overallExact(attrs, pc.role);
    if (Math.abs(d) < 0.3) break;
    keys.forEach((k) => (attrs[k] = clamp(Math.round(attrs[k] + (Math.abs(d) < 1 ? Math.sign(d) : d)), 1, 99)));
    if (keys.every((k) => attrs[k] === (d > 0 ? 99 : 1))) break;
  }
  return attrs;
}
/** The clubs he can be sent an offer from. */
export const devClubs = (state) => filterClubs(clubDirectory(state), {}).filter((c) => !same(c.teamId, state.playerTeam));

const OPS = {
  attr: (s, { k, v }) => (ATTRS.includes(k) ? setPc(s, { attrs: { ...s.pc.attrs, [k]: num(v, [1, 99]) }, spent: null }) : s),
  overall: (s, { v }) => { const attrs = attrsAt(s.pc, num(v, [30, 99])); return setPc(s, { attrs, spent: null, ceiling: Math.max(s.pc.ceiling || 0, overallOf({ ...s.pc, attrs })) }); },
  max: (s) => setPc(s, { attrs: { ...s.pc.attrs, ...Object.fromEntries(mine(s.pc).map((k) => [k, 99])) }, ceiling: 99, spent: null }),
  /** As far as his archetype lets each one go. */
  caps: (s) => setPc(s, { attrs: { ...s.pc.attrs, ...Object.fromEntries(mine(s.pc).map((k) => [k, Math.max(s.pc.attrs[k], attrCap(s.pc, k))])) }, spent: null }),
  me(s, { patch = {} }) {
    const out = {};
    Object.entries(patch).forEach(([k, v]) => {
      if (PC_LIMITS[k]) out[k] = num(v, PC_LIMITS[k]);
      else if (k === "home" && HOMES.some((h) => h.id === v)) out.home = v;
      else if (k === "boots" && BOOTS.some((b) => b.id === v)) { out.boots = v; out.bootsOwned = [...new Set([...(s.pc.bootsOwned || []), v])]; }
    });
    if (out.level != null) out.xp = 0;
    return Object.keys(out).length ? setPc(s, out) : s;
  },
  body(s, { patch = {} }) {
    const out = Object.fromEntries(Object.entries(patch).filter(([k]) => BODY_LIMITS[k]).map(([k, v]) => [k, num(v, BODY_LIMITS[k])]));
    if (out.injured === 0) Object.assign(out, { injuryType: undefined, injurySeverity: undefined });
    return Object.keys(out).length ? withMe(s, () => out) : s;
  },
  /** Fit, rested, free of bans, in the mood. */
  fresh: (s) => withMe(setPc(s, { sharp: 100, week: { ...s.pc.week, drills: 0, acts: 0, done: [] } }), () => ({ fitness: 100, morale: 100, injured: 0, suspended: 0, fatigue: 0, injuryType: undefined, injurySeverity: undefined })),
  loved: (s) => setPc(s, { manager: 100, team: 100, crowd: 100, media: 100 }),
  role(s, { role }) {
    const pc = s.pc;
    if (!ROLE_KIND[role] || role === pc.role || (role === "GK") !== isKeeper(pc)) return s;
    const arche = ARCHETYPE[pc.archetype]?.kinds.includes(ROLE_KIND[role]) ? pc.archetype : "allrounder";
    return { ...s, pc: mended({ ...pc, role, archetype: arche, secondary: [...new Set([...pc.secondary.filter((r) => r !== role), pc.role])].slice(-6) }) };
  },
  archetype(s, { id }) {
    const a = ARCHETYPE[id], old = ARCHETYPE[s.pc.archetype];
    if (!a?.kinds.includes(kindOf(s.pc))) return s;
    return setPc(s, { archetype: id, perks: [...new Set([a.signature, ...s.pc.perks.filter((p) => p !== old?.signature)].filter(Boolean))], slots: (s.pc.slots || []).map((p) => (p === a.signature ? null : p)) });
  },
  perks: (s) => setPc(s, { learned: learnable(s.pc) }),
  /** (his country's match and tournament belong to the old one) */
  nationality(s, { name }) {
    if (!name || name === s.pc.nationality || s.pc.cup) return s;
    return withMe(setPc(s, { nationality: name, nation: { ...s.pc.nation, called: false, match: null, pick: null, picks: [] } }), () => ({ nationality: name }));
  },
  nation(s, { patch = {} }) {
    const out = Object.fromEntries(["caps", "goals", "assists"].filter((k) => patch[k] != null).map((k) => [k, num(patch[k], [0, 300])]));
    return Object.keys(out).length ? setPc(s, { nation: { ...s.pc.nation, ...out } }) : s;
  },
  /** A match for his country this week. */
  callup(s) {
    const n = nationOf(s.pc), pc = s.pc;
    if (!n || pc.cup || myPlayer(s)?.injured > 0 || (pc.nation?.match?.week === s.currentWeek && pc.nation.match.season === s.currentSeason)) return s;
    const near = NATIONS.filter((x) => x.name !== n.name).sort((a, b) => Math.abs(a.level - n.level) - Math.abs(b.level - n.level)).slice(0, 12), opp = near[(s.currentWeek + s.currentSeason * 5) % near.length];
    return setPc(s, { nation: { ...pc.nation, called: true, match: { opp: opp.name, home: s.currentWeek % 2 === 0, comp: "International friendly", season: s.currentSeason, week: s.currentWeek } } });
  },
  contract(s, { patch = {} }) {
    const c = s.pc.contract, out = {};
    if (!c) return s;
    if (patch.wage != null) out.wage = num(patch.wage, [0, 50_000_000]);
    if (patch.release != null) out.release = num(patch.release, [0, 5_000_000_000]);
    if (patch.until != null) out.until = num(patch.until, [s.currentSeason, s.currentSeason + 10]);
    if (ROLES[patch.role]) out.role = patch.role;
    TERMS.filter((t) => t.clause && patch[t.id] != null && clauseFits(t.id, kindOf(s.pc))).forEach((t) => (out[t.id] = num(patch[t.id], [0, 500_000_000])));
    return Object.keys(out).length ? setPc(s, { contract: { ...c, ...out } }) : s;
  },
  /** An offer from any club, there to be signed or talked over. */
  offer(s, { teamId }) {
    if (s.pc.loan) return s;
    const c = devClubs(s).find((x) => same(x.teamId, teamId));
    if (!c || (s.pc.offers || []).some((o) => same(o.teamId, teamId) && !o.dead)) return s;
    return setPc(s, { offers: [{ ...offerFrom(s, c, s.pc.mustSign ? "free" : "transfer"), keen: true, until: 1e9 }, ...(s.pc.offers || []).filter((o) => !same(o.teamId, teamId))] });
  },
};
export function devPc(state, { op, ...payload } = {}) {
  if (!devOn(state) || devLocked() || !OPS[op]) return state;
  const s = OPS[op](state, payload);
  return s === state ? state : { ...s, developer: { ...s.developer, edits: (state.developer.edits || 0) + 1 } };
}
