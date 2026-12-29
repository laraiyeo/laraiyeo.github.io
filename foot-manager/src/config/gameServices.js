/**
 * gameServices.js — Game Center (iPhone, iPad) and Google Play Games (Android).
 *
 * Game Center needs nothing here: the ids in data/achievements.js are the ones
 * to use in App Store Connect.
 *
 * Google Play Games is off until its project id is in app.json → plugins →
 * "./plugins/withGameServices" → googleProjectId (Play Console → Grow users →
 * Play Games Services → Setup and management → Configuration, the number under
 * the game's name). It is part of the native app, so it needs a new build.
 *
 * Google makes up the ids of achievements and leaderboards itself; the game
 * finds them by their English name. Only if a name in the Play Console has to
 * differ from the game's: put Google's id beside ours here, e.g.
 *   achievements: { firstWin: "CgkI…" }
 *
 * What to fill in at the stores, step by step: store/games/README.md.
 */
export const GOOGLE_IDS = { achievements: {}, leaderboards: {} };
