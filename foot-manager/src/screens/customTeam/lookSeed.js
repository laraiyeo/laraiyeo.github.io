/**
 * lookSeed.js — created players' faces.
 *
 * Every portrait in the game is GeneratedFace seeded by the player's id, so a
 * created player gets an id whose generated face has the chosen look:
 * search `<salt>_0`, `<salt>_1`, … for a seed with that skin, hair colour,
 * hair style and beard. The salt (customSquad.newCreateSalt) keeps it unique.
 */
import { faceTraits, SKIN, HAIR } from "../../components/GeneratedFace";

export { SKIN, HAIR };

export function lookSeed(look = {}, salt = "cp") {
  const want = {
    skin: SKIN[look.skin] ?? SKIN[0],
    hair: HAIR[look.hair] ?? HAIR[0],
    hairStyle: look.hairStyle ?? 1,
    beard: !!look.beard,
  };
  let best = `${salt}_0`;
  let bestScore = -1;
  for (let i = 0; i < 40000; i++) {
    const seed = `${salt}_${i}`;
    const t = faceTraits(seed);
    const score = (t.skin === want.skin ? 4 : 0) + (t.hair === want.hair ? 2 : 0) + (t.hairStyle === want.hairStyle ? 2 : 0) + (t.beard === want.beard ? 1 : 0);
    if (score === 9) return seed;
    if (score > bestScore) {
      best = seed;
      bestScore = score;
    }
  }
  return best;
}

/** The look a seed draws, as picker indices. */
export function lookOf(seed) {
  const t = faceTraits(seed);
  return { skin: Math.max(0, SKIN.indexOf(t.skin)), hair: Math.max(0, HAIR.indexOf(t.hair)), hairStyle: t.hairStyle, beard: t.beard };
}
