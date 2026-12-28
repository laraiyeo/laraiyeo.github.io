/**
 * sim.js — deterministic random numbers and the quick score model shared by
 * every simulated competition (other leagues, play-offs, European cups,
 * other nations' cups).
 */

export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function poisson(lambda, r) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 12);
  return k - 1;
}

/** [homeGoals, awayGoals] from the two sides' strength ratings. */
export function simulateScore(rh, ra, r, neutral = false) {
  const diff = (rh || 65) - (ra || 65);
  const hg = poisson((neutral ? 1.27 : 1.42) * Math.exp(diff * 0.075), r);
  const ag = poisson((neutral ? 1.27 : 1.12) * Math.exp(-diff * 0.075), r);
  return [hg, ag];
}

/** Goals in 30 minutes of extra time: [home, away]. */
export function simulateExtra(rh, ra, r, neutral = false) {
  const diff = (rh || 65) - (ra || 65);
  return [poisson((neutral ? 0.42 : 0.46) * Math.exp(diff * 0.075), r), poisson((neutral ? 0.42 : 0.38) * Math.exp(-diff * 0.075), r)];
}

/**
 * Settle a level tie: extra time where the competition has it, then penalties.
 * → { x: [h, a] goals in extra time | null, p: [h, a] | null }
 */
export function settleLevel(rh, ra, r, { extra = false, neutral = false } = {}) {
  const x = extra ? simulateExtra(rh, ra, r, neutral) : null;
  return { x, p: x && x[0] !== x[1] ? null : simulatePens(rh, ra, r) };
}

/** Penalty shoot-out between two ratings: [homePens, awayPens], never level. */
export function simulatePens(rh, ra, r) {
  const gap = ((rh || 65) - (ra || 65)) / 100;
  const pH = Math.min(0.9, Math.max(0.6, 0.75 + gap));
  const pA = Math.min(0.9, Math.max(0.6, 0.75 - gap));
  let h = 0;
  let a = 0;
  for (let i = 0; i < 5; i++) {
    if (r() < pH) h++;
    if (r() < pA) a++;
  }
  let guard = 0;
  while (h === a && guard++ < 20) {
    if (r() < pH) h++;
    if (r() < pA) a++;
  }
  if (h === a) h++;
  return [h, a];
}

/** Seeded Fisher–Yates shuffle (returns a copy). */
export function seededShuffle(arr, r) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Double round robin with balanced home/away ──────────────────────────────
const rrCache = new Map();

/**
 * Every round of a double round robin for `n` clubs as [homeIdx, awayIdx]
 * pairs. Circle method with the classic alternating home/away rule (each club
 * has at most one "break" per half), and a mirrored second half that opens
 * with the reverse of the first half's last round, so no club ever plays more
 * than two home or two away games in a row. Odd `n` gets a phantom club
 * (index n): whoever is drawn against it rests that round.
 */
export function doubleRoundRobin(n) {
  if (rrCache.has(n)) return rrCache.get(n);
  const m = n % 2 ? n + 1 : n;
  const M = m - 1; // the fixed club
  const first = [];
  for (let r = 0; r < M; r++) {
    const out = [r % 2 === 0 ? [r, M] : [M, r]];
    for (let k = 1; k < m / 2; k++) {
      const a = (r + k) % M;
      const b = (((r - k) % M) + M) % M;
      out.push(k % 2 === 1 ? [a, b] : [b, a]);
    }
    first.push(out);
  }
  const second = [];
  for (let i = 0; i < M; i++) second.push(first[(M - 1 + i) % M].map(([a, b]) => [b, a]));
  const rounds = first.concat(second).map((r) => r.filter(([a, b]) => a < n && b < n));
  rrCache.set(n, rounds);
  return rounds;
}

/** Longest run of consecutive home or away matches for any club (byes skipped). */
export function longestVenueRun(fixtures, teamIds) {
  let worst = 0;
  for (const id of teamIds) {
    const mine = fixtures.filter((f) => f.homeTeam === id || f.awayTeam === id).sort((a, b) => a.week - b.week);
    let run = 0;
    let last = null;
    for (const f of mine) {
      const v = f.homeTeam === id ? "H" : "A";
      run = v === last ? run + 1 : 1;
      last = v;
      worst = Math.max(worst, run);
    }
  }
  return worst;
}
