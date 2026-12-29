/**
 * achievements.js — the game's achievements and leaderboards, for the
 * Achievements screen, Game Center (iPhone, iPad) and Google Play Games.
 *
 * One list for both stores, within the limits of both:
 *   • at most 100 achievements and 1,000 points in all, at most 100 points each (Apple)
 *   • points in steps of 5, from 5 (Google)
 *   • counted ones need 2 to 10,000 steps (Google)
 * The id is what App Store Connect calls the Achievement ID / Leaderboard ID.
 * It can't be changed there once made, so never change one here. Google gives
 * ids of its own and is matched by the name (services/gameServices.js), so a
 * name changed here has to be changed in the Play Console too.
 *
 * `metric` is a figure of utils/achievements.js, `goal` what it has to reach.
 * `steps`: the store shows how far along you are ("37 of 50").
 * store/games/ holds the pictures and the texts to fill in at the stores
 * (written by scripts/gameServicesFiles.js from this file).
 */
const A = (id, name, how, done, metric, goal, points, icon, steps = false) => ({ id, name, how, done, metric, goal, points, icon, steps });

export const ACHIEVEMENT_GROUPS = [
  {
    id: "manager", title: "Manager career", icon: "briefcase", color: "#DC2626", list: [
      A("firstWin", "Off the Mark", "Win a match as a manager.", "You won your first match as a manager.", "mWins", 1, 5, "football"),
      A("wins50", "Fifty Up", "Win 50 matches in one manager career.", "You won 50 matches in one manager career.", "mWins", 50, 15, "stats-chart", true),
      A("wins250", "Touchline Legend", "Win 250 matches in one manager career.", "You won 250 matches in one manager career.", "mWins", 250, 45, "medal", true),
      A("winStreak10", "Ten in a Row", "Win ten matches in a row in one season.", "You won ten matches in a row in one season.", "mStreak", 10, 20, "flame"),
      A("firstTrophy", "Something for the Cabinet", "Win a trophy as a manager.", "You won your first trophy as a manager.", "mTrophies", 1, 10, "trophy"),
      A("trophies10", "Full Cabinet", "Win ten trophies in one manager career.", "You won ten trophies in one manager career.", "mTrophies", 10, 40, "file-tray-stacked", true),
      A("promotion", "Going Up", "Win promotion to a higher division.", "You took a club up a division.", "mPromotions", 1, 15, "trending-up"),
      A("champions", "Champions", "Win your country's top division.", "You won your country's top division.", "mTopTitles", 1, 25, "ribbon"),
      A("titles5", "The Dynasty", "Win five top division titles in one manager career.", "You won five top division titles in one manager career.", "mTopTitles", 5, 45, "podium", true),
      A("cupWinner", "Cup Final Day", "Win a domestic cup as a manager.", "You won a domestic cup as a manager.", "mCups", 1, 15, "shield"),
      A("continental", "Kings of the Continent", "Win your continent's biggest club competition.", "You won your continent's biggest club competition.", "mContinental", 1, 40, "star"),
      A("treble", "The Treble", "Win the league, a cup and a continental trophy in one season.", "You won the league, a cup and a continental trophy in one season.", "mTrebles", 1, 45, "layers"),
      A("unbeaten", "Unbeaten", "Finish a league season without losing a match.", "You finished a league season without losing a match.", "mUnbeaten", 1, 45, "shield-checkmark"),
      A("points100", "The Hundred", "Take 100 points in one league season.", "You took 100 points in one league season.", "mHundreds", 1, 30, "speedometer"),
      A("worldCup", "Champions of the World", "Lead a nation to the World Cup.", "You led a nation to the World Cup.", "mWorldCups", 1, 35, "earth"),
      A("bestPlayer", "Player of the Year", "Have one of your players named the best in the world.", "One of your players was named the best in the world.", "mGoldenBalls", 1, 20, "sparkles"),
      A("clubs3", "New Challenge", "Manage three clubs in one career.", "You managed three clubs in one career.", "mClubs", 3, 10, "swap-horizontal"),
      A("seasons10", "Part of the Furniture", "Finish ten seasons in one manager career.", "You finished ten seasons in one manager career.", "mSeasons", 10, 30, "hourglass", true),
    ],
  },
  {
    id: "club", title: "Building a club", icon: "business", color: "#FF8C42", list: [
      A("star90", "World Beater", "Develop a player to 90 OVR or sign one.", "You brought a 90-rated player to your club.", "mStars", 1, 20, "flash"),
      A("graduate80", "One of Our Own", "See a graduate of your academy reach 80 OVR.", "A graduate of your academy reached 80 OVR.", "mGrads", 1, 20, "school"),
      A("ground40k", "Room for More", "Build a ground up to 40,000 seats.", "You built a ground up to 40,000 seats.", "mSeats", 40000, 15, "people"),
      A("ground80k", "A Cathedral", "Build a ground up to 80,000 seats.", "You built a ground up to 80,000 seats.", "mSeats", 80000, 35, "business"),
    ],
  },
  {
    id: "player", title: "Player career", icon: "person", color: "#4DA3FF", list: [
      A("debut", "The Debut", "Play a senior match in a player career.", "You played your first senior match.", "pApps", 1, 5, "walk"),
      A("firstGoal", "First of Many", "Score a goal in a player career.", "You scored your first senior goal.", "pGoals", 1, 5, "football"),
      A("cleanSheet", "Nothing Gets Past", "Keep a clean sheet in a player career.", "You kept your first senior clean sheet.", "pClean", 1, 5, "hand-left"),
      A("hatTrick", "Match Ball", "Score a hat-trick in a player career.", "You scored a hat-trick.", "pHats", 1, 15, "gift"),
      A("goals100", "Centurion", "Score 100 goals in one player career.", "You scored 100 goals in one player career.", "pGoals", 100, 25, "flame", true),
      A("goals300", "Goal Machine", "Score 300 goals in one player career.", "You scored 300 goals in one player career.", "pGoals", 300, 45, "rocket", true),
      A("assists100", "The Provider", "Set up 100 goals in one player career.", "You set up 100 goals in one player career.", "pAssists", 100, 25, "git-branch", true),
      A("cleanSheets100", "The Wall", "Keep 100 clean sheets in one player career.", "You kept 100 clean sheets in one player career.", "pClean", 100, 25, "grid", true),
      A("apps500", "Iron Legs", "Play 500 senior matches in one player career.", "You played 500 senior matches in one player career.", "pApps", 500, 30, "fitness", true),
      A("overall85", "World Class", "Reach 85 overall in a player career.", "You reached 85 overall.", "pOvr", 85, 15, "star-half"),
      A("overall92", "One of One", "Reach 92 overall in a player career.", "You reached 92 overall.", "pOvr", 92, 30, "star"),
      A("medals5", "Serial Winner", "Win five trophies in one player career.", "You won five trophies in one player career.", "pTrophies", 5, 20, "trophy", true),
      A("firstCap", "For My Country", "Play for your country in a player career.", "You played for your country.", "pCaps", 1, 10, "flag"),
      A("goldenBall", "The Golden Ball", "Be named the best player in the world.", "You were named the best player in the world.", "pGolden", 1, 45, "sunny"),
    ],
  },
  {
    id: "ultimate", title: "Ultimate Team", icon: "albums", color: "#7C3AED", list: [
      A("firstPack", "Pack Day", "Open a pack in Ultimate Team.", "You opened your first pack.", "uPacks", 1, 5, "cube"),
      A("packs50", "The Collector", "Open 50 packs in Ultimate Team.", "You opened 50 packs.", "uPacks", 50, 10, "albums", true),
      A("ultimateWins100", "Ultimate Hundred", "Win 100 matches in Ultimate Team.", "You won 100 matches in Ultimate Team.", "uWins", 100, 25, "game-controller", true),
      A("divisionFive", "Halfway There", "Reach Division 5 in Division Rivals.", "You reached Division 5.", "uClimb", 5, 10, "chevron-up-circle"),
      A("divisionOne", "The Summit", "Reach Division 1 in Division Rivals.", "You reached Division 1.", "uClimb", 9, 25, "triangle"),
      A("ultimateCup", "Ultimate Cup", "Win the Ultimate Cup.", "You won the Ultimate Cup.", "uCups", 1, 15, "trophy"),
      A("draftFour", "Draft Champion", "Win all four matches of a draft.", "You won all four matches of a draft.", "uDrafts", 1, 15, "shuffle"),
      A("shootout5", "Nerves of Steel", "Win five shootouts in a row in Ultimate Team.", "You won five shootouts in a row.", "uPens", 5, 15, "locate"),
    ],
  },
].map((g) => ({ ...g, list: g.list.map((a) => ({ ...a, group: g.id, color: g.color })) }));

export const ACHIEVEMENTS = ACHIEVEMENT_GROUPS.flatMap((g) => g.list);
export const TOTAL_POINTS = ACHIEVEMENTS.reduce((n, a) => n + a.points, 0);

/** Whole numbers, more is better, your best counts (all of them in one career or club). */
const L = (id, name, unit, metric, max, icon, color) => ({ id, name, unit, metric, max, icon, color });
export const LEADERBOARDS = [
  L("managerWins", "Wins as a Manager", ["win", "wins"], "mWins", 100000, "briefcase", "#DC2626"),
  L("managerTrophies", "Trophies as a Manager", ["trophy", "trophies"], "mTrophies", 10000, "trophy", "#F5B301"),
  L("winningRun", "Longest Winning Run", ["win", "wins"], "mStreak", 1000, "flame", "#FF8C42"),
  L("playerGoals", "Goals in a Player Career", ["goal", "goals"], "pGoals", 10000, "football", "#4DA3FF"),
  L("playerAssists", "Assists in a Player Career", ["assist", "assists"], "pAssists", 10000, "git-branch", "#22B8CF"),
  L("playerLegacy", "Player Legacy", ["point", "points"], "pLegacy", 100, "sunny", "#E83E8C"),
  L("ultimateWins", "Ultimate Team Wins", ["win", "wins"], "uWins", 100000, "albums", "#7C3AED"),
  L("achievementPoints", "Achievement Points", ["point", "points"], "points", 1000, "ribbon", "#30D158"),
];
