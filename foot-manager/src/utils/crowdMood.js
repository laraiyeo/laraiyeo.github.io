/**
 * crowdMood.js — what the fans make of the score: who has seen enough and is
 * on the way out. Pure (tested in _tests/scenes.js); drawn by world3d (the
 * share of each side's fans gone) and told in words on the match screen.
 */

// Goals behind → [minute they start to go, share gone at 90]
const WALKS = { 2: [81, 0.22], 3: [64, 0.55], 4: [50, 0.78], 5: [38, 0.92] };

/**
 * Share (0..0.92) of a side's fans who have left, `behind` goals down at
 * `minute`. Away fans came a long way: far fewer of them give up.
 */
export function shareGone(behind, minute, away = false) {
  if (!(behind >= 2)) return 0;
  const [from, most] = WALKS[Math.min(5, Math.floor(behind))];
  const t = Math.max(0, Math.min(1, (minute - from) / (90 - from)));
  return most * t * (away ? 0.35 : 1);
}

/** { home, away }: shares gone at this score and minute. `won`: once it's over, who won ("home" | "away"). */
export function crowdGone(score, minute, won = null) {
  const h = score?.home ?? score?.h ?? 0, a = score?.away ?? score?.a ?? 0;
  const out = { home: shareGone(a - h, minute), away: shareGone(h - a, minute, true) };
  if (won) {
    const lost = won === "home" ? "away" : "home";
    out[lost] = Math.max(out[lost], lost === "home" ? 0.7 : 0.45);
    out[won] = 0;
  }
  return out;
}

/** A line for the commentary the first time a stand starts to empty, and when it is nearly bare. */
export function leavingLine(before, now, names) {
  for (const side of ["home", "away"]) {
    const a = before?.[side] || 0, b = now?.[side] || 0, who = names?.[side] || (side === "home" ? "The home" : "The away");
    if (a < 0.12 && b >= 0.12) return `Some of the ${who} fans have seen enough and are heading for the exits.`;
    if (a < 0.6 && b >= 0.6) return `There are more empty seats than ${who} fans in here now.`;
  }
  return null;
}
