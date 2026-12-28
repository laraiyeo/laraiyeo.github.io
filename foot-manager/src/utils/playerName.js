/**
 * playerName.js — the short name written under a player on a pitch, a card or
 * in a list: his surname with what belongs to it ("Micky van de Ven" →
 * "Van de Ven", "Kevin De Bruyne" → "De Bruyne", "Vinícius Júnior" stays
 * whole). One word stays as it is.
 */
const PARTICLES = new Set(["van", "von", "de", "der", "den", "del", "della", "di", "da", "do", "dos", "das", "du", "la", "le", "el", "al", "ter", "ten", "te", "bin", "ben", "mac", "st.", "'t", "zu"]);
const SUFFIXES = new Set(["jr", "jr.", "júnior", "junior", "neto", "filho", "ii", "iii"]);

export function lastName(name) {
  const w = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return w[0] || "";
  let i = w.length - 1;
  if (SUFFIXES.has(w[i].toLowerCase())) i--;
  // (never the first word: "Ben White" is White, "El Bilal" stays as it is)
  while (i > 1 && PARTICLES.has(w[i - 1].toLowerCase())) i--;
  const s = w.slice(i).join(" ");
  return s[0].toUpperCase() + s.slice(1);
}
