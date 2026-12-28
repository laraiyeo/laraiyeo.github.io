/**
 * lookSeed.js — created players' faces.
 *
 * Every portrait in the game is GeneratedFace seeded by the player's id, so a
 * created player gets an id that carries the chosen look (face/traits.js).
 * The salt (customSquad.newCreateSalt) keeps it unique.
 */
import { lookDetail, lookSeed, SKIN, HAIR } from "../../components/face/traits";

export { SKIN, HAIR, lookSeed, lookDetail };

/** The basic look a seed draws, as picker indices. */
export function lookOf(seed) {
  const { skin, hair, hairStyle, beard } = lookDetail(seed);
  return { skin, hair, hairStyle, beard };
}
