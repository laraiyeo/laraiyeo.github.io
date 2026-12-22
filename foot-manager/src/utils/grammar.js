// Small English helpers for UI copy.

// "a" or "an" for a word or phrase (by its first letter; covers the game's words:
// "an attacking coach", "an ankle sprain", "a youth coach", "an 18-year-old").
export const article = (w) => {
  const s = String(w ?? "").trim();
  if (!s) return "a";
  if (/^(uni|use|usu|eu|one\b|once)/i.test(s)) return "a"; // "a unique", "a European"
  if (/^(hour|honou?r|heir)/i.test(s)) return "an";
  if (/^(8|11|18|80)/.test(s)) return "an"; // "an 8-week", "an 18-year-old"
  return /^[aeiou]/i.test(s) ? "an" : "a";
};
export const aOrAn = (w) => `${article(w)} ${w}`;

// "1 star", "2 stars", "1½ stars"
export const plural = (n, word, many = `${word}s`) => `${n} ${Number(n) === 1 ? word : many}`;
