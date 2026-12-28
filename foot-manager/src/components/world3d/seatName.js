/** The longest form of a club's name that can be spelled out across `cols` seats. */
import { plainText, textWidth } from "./pixelFont";

export function seatName(name, cols) {
  const full = plainText(name).trim();
  if (!full) return "";
  const words = full.split(/\s+/).filter((w) => !/^(FC|CF|AFC|SC|AC|AS)$/.test(w));
  const tries = [full, words.join(" "), words[words.length - 1], words[0], words.map((w) => w[0]).join("")];
  return tries.find((t) => t && textWidth(t) + 4 <= cols) || "";
}
