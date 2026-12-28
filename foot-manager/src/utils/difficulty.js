/**
 * difficulty.js — how hard a career is: Easy, Normal (default), Hard, Extreme.
 *
 * Picked when the career starts (LeagueSelectScreen, the player career's
 * creation screen), kept in `state.difficulty` and fixed from then on.
 * Careers saved before this existed have no value and play on Normal, where
 * every number below is neutral.
 *
 * What it moves, and where it is read:
 *   rivals / squad  strength on match day     matchEdge → liveMatchEngine boosts, quick sims
 *   aiSkill         how well opponents set up    liveMatchEngine (tactics picked to hurt you, reactions)
 *   legs / knocks   tiredness and injuries    MatchDayScreen boosts
 *   income          money coming in           difficultyIncome (after every action)
 *   training        weekly development        training.applyWeeklyTraining
 *   academy         growth and intake         gameState ADVANCE_WEEK, academy.runAcademyIntake
 *   trustUp / trustDown, patience             board confidence, jobSecurity.boardPatience
 *   ask / bid       transfer prices           scouting.valuationRange, sales.makeSaleOffer
 *   mains / extras / squeeze                  objectives.generateSeasonObjectives
 *   budget          the starting budget       INITIALIZE_GAME_WITH_DATA
 */

export const DEFAULT_DIFFICULTY = "normal";
export const DIFFICULTY_ORDER = ["easy", "normal", "hard", "extreme"];

export const DIFFICULTIES = {
  easy: {
    id: "easy", label: "Easy", icon: "leaf", color: "#22C55E",
    blurb: "A kinder game: opponents a touch weaker, more money and a patient board.",
    rivals: -1.5, squad: 1.5, aiSkill: 0, legs: 0.9, knocks: 0.75,
    income: 1.25, budget: 1.3, training: 1.35, academy: 1.3, academyPot: 2,
    trustUp: 1.25, trustDown: 0.7, patience: -6, ask: 0.92, bid: 1.08,
    mains: 1, extras: 2, squeeze: -0.12, places: 1, chance: 1.2, aim: 1.25,
  },
  normal: {
    id: "normal", label: "Normal", icon: "football", color: "#4DA3FF",
    blurb: "The game as it was made to be played.",
    rivals: 0, squad: 0, aiSkill: 1, legs: 1, knocks: 1,
    income: 1, budget: 1, training: 1, academy: 1, academyPot: 0,
    trustUp: 1, trustDown: 1, patience: 0, ask: 1, bid: 1,
    mains: 1, extras: 2, squeeze: 0, places: 0, chance: 1, aim: 1,
  },
  hard: {
    id: "hard", label: "Hard", icon: "flame", color: "#FFA53D",
    blurb: "Opponents raise their game and plan for you; money is tight and the board want more.",
    rivals: 1.5, squad: -0.5, aiSkill: 2, legs: 1.08, knocks: 1.2,
    income: 0.86, budget: 0.8, training: 0.8, academy: 0.82, academyPot: -1,
    trustUp: 0.85, trustDown: 1.2, patience: 4, ask: 1.08, bid: 0.94,
    mains: 2, extras: 3, squeeze: 0.07, places: 1, chance: 0.88, aim: 0.85,
  },
  extreme: {
    id: "extreme", label: "Extreme", icon: "skull", color: "#F0526B",
    blurb: "Every opponent at its best against you, little money, slow progress and a board that forgives nothing.",
    rivals: 3, squad: -1, aiSkill: 3, legs: 1.15, knocks: 1.4,
    income: 0.72, budget: 0.6, training: 0.62, academy: 0.65, academyPot: -2,
    trustUp: 0.7, trustDown: 1.45, patience: 8, ask: 1.16, bid: 0.88,
    mains: 3, extras: 4, squeeze: 0.14, places: 2, chance: 0.76, aim: 0.72,
  },
};

export const difficultyId = (state) => (DIFFICULTIES[state?.difficulty] ? state.difficulty : DEFAULT_DIFFICULTY);
export const difficultyOf = (state) => DIFFICULTIES[difficultyId(state)];
/** The value of one setting for this career. */
export const diff = (state, key) => difficultyOf(state)[key];

/** Strength the manager's side gains on an opponent on match day (quality points: minus = opponents stronger). */
export const matchEdge = (state) => {
  const d = difficultyOf(state);
  return d.squad - d.rivals;
};

/** For quick-simulated matches (matchSimulation.simulateWeekMatches opts). */
export const simEdge = (state) => {
  const by = matchEdge(state);
  return by && state?.playerTeam ? { edge: { teamId: String(state.playerTeam), by } } : {};
};

/** A result's effect on board confidence at this difficulty (never turns a gain into a loss). */
export function scaleTrust(state, change) {
  if (!change) return 0;
  const d = difficultyOf(state);
  const v = Math.round(change * (change > 0 ? d.trustUp : d.trustDown));
  return change > 0 ? Math.max(1, v) : Math.min(-1, v);
}

const pct = (m) => Math.round((m - 1) * 100);
const signed = (n) => `${n > 0 ? "+" : ""}${n}`;
/** The plain list of what a level changes, for the pickers. */
export function difficultyFacts(id, { player = false } = {}) {
  const d = DIFFICULTIES[id] || DIFFICULTIES.normal;
  if (d.id === "normal") return player ? ["Balanced chances, growth and pay"] : ["Balanced opponents, money, training and board", "1 main objective, 2 extra ones"];
  if (player)
    return [
      `Opponents ${signed(d.rivals)} strength, your side ${signed(d.squad)}`,
      `Chances per match ${signed(pct(d.chance))}%, keepers and defenders ${d.aim > 1 ? "slower" : "quicker"} to react`,
      `Growth ${signed(pct(d.training))}%, pay and bonuses ${signed(pct(d.income))}%`,
      d.trustDown > 1 ? "A bad game costs more of the manager's trust" : "The manager forgives a bad game sooner",
    ];
  return [
    `Opponents ${signed(d.rivals)} strength on match day, your players ${signed(d.squad)}`,
    `Money in ${signed(pct(d.income))}%, starting budget ${signed(pct(d.budget))}%`,
    `Training ${signed(pct(d.training))}%, academy ${signed(pct(d.academy))}%`,
    `Board confidence: gains ${signed(pct(d.trustUp))}%, losses ${signed(pct(d.trustDown))}%`,
    `Buying ${signed(pct(d.ask))}%, selling ${signed(pct(d.bid))}%`,
    `${d.mains} main objective${d.mains === 1 ? "" : "s"}${d.squeeze > 0 ? ", with tougher targets" : ", with easier targets"}, ${d.extras} extra ones`,
  ];
}

// ── Money in ────────────────────────────────────────────────────────────────
const INCOME_TYPES = new Set(["income", "matchday", "sponsor", "prize"]);

/**
 * Income booked by an action, scaled to the difficulty: the new entries at the
 * head of the ledger (`df` marks the ones already done, so nested reducer
 * calls never scale twice) and the club's budget with them. Player sales,
 * loans, grants and coins are left alone.
 */
export function difficultyIncome(prev, next, action) {
  const mult = diff(next, "income");
  if (mult === 1 || !next?.playerTeam || next.finances === prev?.finances || !Array.isArray(next.finances)) return next;
  if (action?.type === "LOAD_GAME" || prev?.playerTeam !== next.playerTeam) return next;
  const known = new Set((prev?.finances || []).slice(0, 40).map((f) => f.id));
  let delta = 0;
  const label = difficultyOf(next).label;
  const finances = next.finances.map((f, i) => {
    if (i > 40 || !f || f.df || known.has(f.id) || !INCOME_TYPES.has(f.type) || !(f.amount > 0)) return f;
    const amount = Math.round(f.amount * mult);
    delta += amount - f.amount;
    return {
      ...f,
      amount,
      df: 1,
      ...(f.balance ? { balance: f.balance + amount - f.amount } : {}),
      ...(f.breakdown ? { breakdown: f.breakdown.map((l) => ({ ...l, amount: Math.round(l.amount * mult) })) } : {}),
      description: `${f.description} · ${label} ×${mult}`,
    };
  });
  if (!delta) return next;
  const wr = next.weeklyReport;
  const report =
    wr && wr !== prev?.weeklyReport && wr.income
      ? (() => {
          const lines = wr.income.lines.map((l) => ({ ...l, amount: Math.round(l.amount * mult) }));
          const total = lines.reduce((s, l) => s + l.amount, 0);
          return { ...wr, income: { ...wr.income, lines, total }, net: total + (wr.costs?.total || 0), balance: (wr.balance || 0) + total - wr.income.total };
        })()
      : wr;
  return {
    ...next,
    finances,
    weeklyReport: report,
    teams: next.teams.map((t) => (t.id === next.playerTeam ? { ...t, budget: (t.budget || 0) + delta } : t)),
  };
}
