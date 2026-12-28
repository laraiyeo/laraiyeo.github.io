/**
 * leagueRules.js — how each division is really played (2027-28 formats; where
 * a 2027-28 change isn't decided yet, the 2026-27 rules).
 *
 *   down       clubs relegated automatically (the bottom ones)
 *   playout    [a, b]: these two places meet over two legs, the loser goes down
 *   relPo      place that has to win a relegation play-off to stay up, against
 *              the winner of the division below's own play-offs (or its
 *              `challenger`)
 *   auto       clubs promoted automatically
 *   challenger place that goes straight into the relegation play-off above
 *   po         the promotion play-offs: seeds `from`–`to`, played in `stages`.
 *              A stage brings `enter` more seeds in (the best ones come in
 *              last), then the best seed left meets the lowest one, and so on.
 *              legs 1: at the higher seed's ground (neutral: true → a neutral
 *              one); legs 2: the higher seed at home in the second leg.
 *              level: "seed" → a level tie goes to the higher seed, no penalties
 *              extra: extra time when it's level (by default only where
 *              penalties would follow it)
 *   winners    how many come through the play-offs (1 unless said)
 *   title      play-offs that decide the champions (MLS Cup, Liga Profesional)
 *   meetings   everyone plays everyone this many times (twice unless said)
 *   split      the table splits in two halves after this round, `splitRounds`
 *              more against the clubs of your own half (once or twice each)
 *   once       everyone once, plus `groups` (rivals) once more, home and away
 *              reversed
 * `unconfirmed` marks a rule its league hadn't announced when this was written.
 */
const one = (name, enter, o = {}) => ({ name, enter, legs: 1, ...o });
const two = (name, enter, o = {}) => ({ name, enter, legs: 2, ...o });

// The English way: two-leg semi-finals, final at Wembley
const EFL = (from) => ({ from, to: from + 3, stages: [two("Semi-final", 4), one("Final", 0, { neutral: true })] });

// Rivals who meet twice in a season where everyone else meets once (database club ids)
export const MLS_DIVISIONS = [
  [111139, 691, 112828, 112134, 689, 111651], // Northeast: Montréal, New England, NYCFC, Philadelphia, Red Bulls, Toronto
  [112885, 114640, 688, 112893, 114162, 112606], // Southeast: Atlanta, Charlotte, D.C., Miami, Nashville, Orlando
  [693, 113149, 687, 696, 111138, 113018], // Central: Chicago, Cincinnati, Columbus, Kansas City, Minnesota, St. Louis
  [114161, 695, 698, 112996, 697, 131439], // Southwest: Austin, Dallas, Houston, LAFC, Galaxy, San Diego
  [694, 111140, 111065, 111144, 111928, 101112], // Northwest: Colorado, Portland, Salt Lake, Seattle, San Jose, Vancouver
];
// Argentina: the one return game of the season is the derby
export const ARG_DERBIES = [
  [1877, 1876], // Boca Juniors, River Plate
  [110093, 101085], // Independiente, Racing
  [111711, 1013], // Huracán, San Lorenzo
  [110580, 110396], // Rosario Central, Newell's
  [101083, 101084], // Estudiantes, Gimnasia (La Plata)
  [110395, 110404], // Lanús, Banfield
  [111022, 112670], // Belgrano, Talleres
  [111716, 112713], // Unión, Sarmiento
  [101088, 111019], // Vélez, Argentinos Juniors
  [112689, 111715], // Platense, Tigre
  [113044, 115472], // Barracas Central, Riestra
  [111020, 861464], // Independiente Rivadavia, Gimnasia (Mendoza)
];

export const LEAGUE_RULES = {
  // England: the Championship play-offs take in 3rd–8th from 2026-27
  ENG1: { down: 3 },
  ENG2: { auto: 2, down: 3, po: { from: 3, to: 8, stages: [one("Eliminator", 4), two("Semi-final", 2), one("Final", 0, { neutral: true })] } },
  ENG3: { auto: 2, down: 4, po: EFL(3) },
  ENG4: { auto: 3, po: EFL(4) },

  ESP1: { down: 3 },
  ESP2: { auto: 2, down: 4, po: { from: 3, to: 6, stages: [two("Semi-final", 4, { level: "seed", extra: true }), two("Final", 0, { level: "seed", extra: true })] } },
  // (two groups of 20 in reality: both winners up, 2nd–5th of each play off for two places)
  ESP3: { auto: 2, winners: 2, po: { from: 3, to: 10, stages: [two("Semi-final", 8), two("Final", 0)] } },

  GER1: { down: 2, relPo: 16 },
  GER2: { auto: 2, challenger: 3, down: 2, relPo: 16 },
  GER3: { auto: 2, challenger: 3 },

  FRA1: { down: 2, relPo: 16 },
  FRA2: { auto: 2, down: 2, relPo: 16, po: { from: 3, to: 5, stages: [one("Play-off", 2), one("Play-off final", 1)] } },
  FRA3: { auto: 2, po: { from: 3, to: 6, stages: [one("Semi-final", 4), one("Final", 0)] } },

  ITA1: { down: 3 },
  ITA2: {
    auto: 2, down: 3, playout: [16, 17],
    po: { from: 3, to: 8, stages: [one("Preliminary round", 4, { level: "seed", extra: true }), two("Semi-final", 2, { level: "seed" }), two("Final", 0, { level: "seed" })] },
  },
  // (three groups of 20 in reality: the winners up, one more through the play-offs)
  ITA3: { auto: 3, po: { from: 4, to: 9, stages: [one("Preliminary round", 4, { level: "seed" }), two("Semi-final", 2), two("Final", 0)] } },

  NED1: { down: 2, relPo: 16 },
  NED2: { auto: 2, po: { from: 3, to: 8, stages: [one("First round", 4), two("Semi-final", 2), two("Final", 0)] } },
  POR1: { down: 2, relPo: 16 },
  POR2: { auto: 2, challenger: 3 },
  BEL1: { down: 2 },
  BEL2: { auto: 1, po: { from: 2, to: 5, stages: [two("Semi-final", 4), two("Final", 0)] } },
  TUR1: { down: 3 },
  TUR2: { auto: 2, po: { from: 3, to: 7, stages: [one("First round", 4), two("Semi-final", 0), one("Final", 1, { neutral: true })] } },
  SCO1: { down: 1, relPo: 11, meetings: 3, split: 33, splitRounds: 5 },
  SCO2: { auto: 1, po: { from: 2, to: 4, stages: [two("Quarter-final", 2), two("Semi-final", 1)] } },

  USA1: {
    once: true, groups: MLS_DIVISIONS,
    title: { name: "MLS Cup", from: 1, to: 16, stages: [two("Round one", 16, { extra: false }), two("Quarter-final", 0), one("Semi-final", 0), one("Final", 0)] },
  },
  BRA1: { down: 4 },
  BRA2: { auto: 2, winners: 2, po: { from: 3, to: 6, stages: [two("Final", 4, { extra: false })] } },
  ARG1: {
    once: true, groups: ARG_DERBIES, down: 2,
    title: { name: "Championship play-offs", from: 1, to: 16, stages: [one("Round of 16", 16, { extra: false }), one("Quarter-final", 0, { extra: false }), one("Semi-final", 0), one("Final", 0, { neutral: true })] },
  },
  // (two zones of 18 in reality)
  ARG2: { once: true, auto: 1, po: { from: 2, to: 9, stages: [two("Quarter-final", 8, { level: "seed" }), two("Semi-final", 0, { level: "seed" }), two("Final", 0, { extra: false })] } },
  JPN1: { down: 3 },
  JPN2: { auto: 2, po: { from: 3, to: 6, stages: [one("Semi-final", 4, { level: "seed" }), one("Final", 0, { level: "seed" })] } },
  KSA1: { down: 3 },
  KSA2: { auto: 2, po: { from: 3, to: 6, stages: [one("Semi-final", 4), one("Final", 0)] } },
  KOR1: { down: 1, relPo: 13, meetings: 3, unconfirmed: "relegation" },
  KOR2: { auto: 1, po: { from: 2, to: 5, stages: [one("Semi-final", 4), one("Final", 0)] } },

  // The countries with one league in the game: nobody goes down. Where the real
  // table splits into unequal groups (Greece, Czechia, Cyprus, Romania) or the
  // season has two champions (Uruguay, Paraguay, Peru, …) it is one table, home and away
  GRE1: {}, CZE1: {}, NOR1: {}, POL1: {}, SWE1: {}, UKR1: {}, CYP1: {}, ROU1: {},
  DEN1: { meetings: 2, split: 22, splitRounds: 10 },
  AUT1: { meetings: 2, split: 22, splitRounds: 10 },
  FIN1: { meetings: 2, split: 22, splitRounds: 5 },
  SUI1: { meetings: 3, split: 33, splitRounds: 5 },
  HUN1: { meetings: 3 }, AZE1: { meetings: 3 },
  CRO1: { meetings: 4 }, IRL1: { meetings: 4 },
  // (the Apertura and the Clausura as one season, with the Liguilla at its end)
  MEX1: { title: { name: "Liguilla", from: 1, to: 8, stages: [two("Quarter-final", 8, { level: "seed" }), two("Semi-final", 0, { level: "seed" }), two("Final", 0)] } },
  COL1: { title: { name: "Championship play-offs", from: 1, to: 8, stages: [two("Quarter-final", 8, { extra: false }), two("Semi-final", 0, { extra: false }), two("Final", 0, { extra: false })] } },
  AUS1: { title: { name: "Finals Series", from: 1, to: 6, stages: [one("Elimination final", 4), two("Semi-final", 2), one("Grand Final", 0)] } },
  IND1: { title: { name: "ISL play-offs", from: 1, to: 6, stages: [one("Knockout", 4), two("Semi-final", 2), one("Final", 0)] } },
  CHI1: {}, URU1: {}, PAR1: {}, ECU1: {}, PER1: {}, BOL1: {}, VEN1: {}, CHN1: {}, UAE1: {},
};

/** What every division did before these rules (careers part-way through a season keep it until the summer). */
const LEGACY_TOP = { down: 3 };
const LEGACY_LOWER = { auto: 2, down: 3, po: { from: 3, to: 6, stages: [one("Semi-final", 4), one("Final", 0)] } };

export const RULES_VERSION = 2;

/** The rules a division is played under in this world. */
export function rulesFor(world, key) {
  const level = world?.meta?.[key]?.level || Number(String(key).slice(-1)) || 1;
  if ((world?.rules || 0) >= RULES_VERSION) return LEAGUE_RULES[key] || (level > 1 ? LEGACY_LOWER : LEGACY_TOP);
  return level > 1 ? LEGACY_LOWER : LEGACY_TOP;
}
