import { brightness } from "./crest";

/**
 * The colour to tint a card with for a club: its main colour, or the second
 * one when the main is white or black and wouldn't show (Real Madrid,
 * Newcastle), or a neutral grey when neither would.
 */
export function clubTint(main, second) {
  const shows = (c) => /^#[0-9a-f]{6}$/i.test(c || "") && brightness(c) >= 30 && brightness(c) <= 225;
  return shows(main) ? main : shows(second) ? second : "#8A8D91";
}
