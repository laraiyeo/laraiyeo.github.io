/**
 * utIdentity.js — an Ultimate Team club's own look: its shirt colour and its
 * crest (ut.color, ut.crest; clubs made before this have neither).
 */
import { applyPreset, CREST_PRESETS, crestForClub, deltaE, initialsOf, normHex } from "../utils/crest";

export const UT_DEFAULT_COLOR = "#DC2626";
export const UT_NAME_MAX = 24;
/** Two shirts closer than this look the same from the stands. */
const CLASH = 32;
const CHANGE_KITS = ["#F4F5F7", "#1F2937", "#FACC15", "#38BDF8"];

export const utColor = (ut) => normHex(ut?.color) || UT_DEFAULT_COLOR;

/** The club's crest: the one it designed, or a preset that depends on its name. */
export function utCrest(ut) {
  if (ut?.crest) return ut.crest;
  const name = ut?.clubName || "";
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return applyPreset(CREST_PRESETS[h % CREST_PRESETS.length], { name, short: initialsOf(name) });
}

/** What the opponents wear: their colour, or a change kit when it is too close to ours. */
export function changeKit(mine, theirs) {
  const a = normHex(mine) || UT_DEFAULT_COLOR;
  const b = normHex(theirs) || "#8899AA";
  if (deltaE(a, b) >= CLASH) return b;
  return CHANGE_KITS.find((c) => deltaE(a, c) >= CLASH) || CHANGE_KITS[0];
}

/** Rename / recolour / redesign the club. Its name also sits on the My Player card. */
export function applyIdentity(state, { clubName, color, crest } = {}) {
  const name = clubName != null ? String(clubName).trim().slice(0, UT_NAME_MAX) || state.clubName : state.clubName;
  const next = { ...state, clubName: name, color: normHex(color) || utColor(state) };
  if (crest) next.crest = crest;
  // a crest kept through a new name: only the lines that spelled the old one change
  else if (state.crest && name !== state.clubName) {
    const of = (n) => ({ name: n, short: initialsOf(n) });
    next.crest = crestForClub({ crest: state.crest, filledFor: of(state.clubName) }, of(name));
  }
  if (name !== state.clubName)
    next.cards = Object.fromEntries(Object.entries(state.cards || {}).map(([id, c]) => [id, c?.club === state.clubName ? { ...c, club: name, realClub: c.realClub === state.clubName ? name : c.realClub } : c]));
  return next;
}
