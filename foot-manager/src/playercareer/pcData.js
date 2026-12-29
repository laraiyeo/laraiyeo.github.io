/**
 * pcData.js — everything a player career is made of: attributes, archetypes,
 * perks, origins, personality, agents, homes, cars, activities, sponsors and
 * training drills. Data only; the rules that use it are in pcCore.js,
 * pcLife.js, pcAgent.js and pcMatch.js.
 */

// ── Attributes ───────────────────────────────────────────────────────────────
export const ATTR_GROUPS = [
  { id: "pace", label: "Pace", color: "#4DA3FF", attrs: ["acceleration", "sprint"] },
  { id: "shooting", label: "Shooting", color: "#F0526B", attrs: ["finishing", "power", "longShots", "curl", "setPieces"] },
  { id: "passing", label: "Passing", color: "#22C55E", attrs: ["shortPass", "vision", "crossing"] },
  { id: "dribbling", label: "Dribbling", color: "#FFC94A", attrs: ["control", "agility", "composure"] },
  { id: "defending", label: "Defending", color: "#9B7BFF", attrs: ["tackling", "marking"] },
  { id: "physical", label: "Physical", color: "#FFA53D", attrs: ["strength", "stamina", "heading"] },
  { id: "keeping", label: "Goalkeeping", color: "#2EC4B6", attrs: ["diving", "reflexes", "handling", "positioning"] },
];
export const ATTR_LABEL = {
  acceleration: "Acceleration", sprint: "Sprint speed", finishing: "Finishing", power: "Shot power", longShots: "Long shots", curl: "Curl", setPieces: "Set pieces",
  shortPass: "Passing", vision: "Vision", crossing: "Crossing", control: "Ball control", agility: "Agility", composure: "Composure",
  tackling: "Tackling", marking: "Marking", strength: "Strength", stamina: "Stamina", heading: "Heading",
  diving: "Diving", reflexes: "Reflexes", handling: "Handling", positioning: "Positioning",
};
export const ATTRS = Object.keys(ATTR_LABEL);
export const GK_ATTRS = ["diving", "reflexes", "handling", "positioning"];

/** What makes a good player in each role (weights). */
export const ROLE_WEIGHTS = {
  GK: { diving: 3, reflexes: 3, handling: 2.2, positioning: 2.4, strength: 0.4, shortPass: 0.4 },
  CB: { marking: 3.2, tackling: 3.2, strength: 1.9, heading: 1.9, sprint: 0.9, shortPass: 0.9, composure: 0.9 },
  FB: { tackling: 2.2, marking: 2.1, sprint: 1.5, acceleration: 1.3, stamina: 1.5, crossing: 1.7, shortPass: 1.1, control: 1, curl: 0.2 },
  CDM: { tackling: 2.8, marking: 2.4, shortPass: 2.1, strength: 1.4, stamina: 1.6, vision: 1.1, control: 1.1, heading: 0.7 },
  CM: { shortPass: 2.9, vision: 2.4, control: 2, stamina: 1.6, tackling: 1.1, marking: 0.9, composure: 1.2, longShots: 1.1, strength: 0.5 },
  CAM: { vision: 2.9, shortPass: 2.6, control: 2.6, agility: 1.2, composure: 1.5, longShots: 1.3, finishing: 1.3, acceleration: 0.8, setPieces: 0.6, curl: 0.5 },
  W: { acceleration: 1.8, sprint: 1.8, control: 2.8, agility: 1.9, crossing: 2, finishing: 1.7, shortPass: 1.1, vision: 1, longShots: 0.7, stamina: 0.5, curl: 0.5 },
  ST: { finishing: 3.8, composure: 2, control: 1.9, sprint: 1.4, acceleration: 1.4, power: 1.5, heading: 1.4, strength: 1, longShots: 0.6, shortPass: 0.7, curl: 0.3 },
};
export const ROLE_KIND = { GK: "GK", CB: "CB", LB: "FB", RB: "FB", LWB: "FB", RWB: "FB", CDM: "CDM", CM: "CM", CAM: "CAM", LM: "W", RM: "W", LW: "W", RW: "W", ST: "ST", CF: "ST" };

/** The pitch map on the creation screen: x across, y from our goal (0) to theirs (100). */
export const PITCH_ROLES = [
  { id: "GK", label: "Goalkeeper", x: 50, y: 6 },
  { id: "LB", label: "Left back", x: 14, y: 26 }, { id: "CB", label: "Centre back", x: 50, y: 21 }, { id: "RB", label: "Right back", x: 86, y: 26 },
  { id: "CDM", label: "Defensive midfield", x: 50, y: 39 },
  { id: "LM", label: "Left midfield", x: 12, y: 54 }, { id: "CM", label: "Centre midfield", x: 50, y: 54 }, { id: "RM", label: "Right midfield", x: 88, y: 54 },
  { id: "CAM", label: "Attacking midfield", x: 50, y: 69 },
  { id: "LW", label: "Left wing", x: 17, y: 80 }, { id: "ST", label: "Striker", x: 50, y: 86 }, { id: "RW", label: "Right wing", x: 83, y: 80 },
];

// ── Archetypes ───────────────────────────────────────────────────────────────
// strong: starts higher, cap 99 · weak: starts lower, cap 84 · the rest cap 93
export const ARCHETYPES = [
  { id: "wall", name: "The Wall", kinds: ["GK"], icon: "hand-left", color: "#2EC4B6", blurb: "Stays on his line and stops everything.", strong: ["reflexes", "diving"], weak: ["shortPass", "acceleration"], signature: "reach" },
  { id: "libero", name: "The Libero", kinds: ["GK"], icon: "walk", color: "#4DA3FF", blurb: "Plays high, sweeps up and starts attacks.", strong: ["positioning", "shortPass"], weak: ["strength", "handling"], signature: "sweeper" },
  { id: "rock", name: "The Rock", kinds: ["CB", "CDM"], icon: "shield", color: "#9B7BFF", blurb: "Wins every duel, on the ground and in the air.", strong: ["tackling", "strength", "heading"], weak: ["vision", "agility", "longShots"], signature: "ironman" },
  { id: "composer", name: "The Composer", kinds: ["CB", "CDM", "CM"], icon: "git-branch", color: "#22C55E", blurb: "Reads the game and builds it from the back.", strong: ["marking", "shortPass", "composure"], weak: ["sprint", "finishing"], signature: "incisive" },
  { id: "raider", name: "The Raider", kinds: ["FB", "W"], icon: "trending-up", color: "#FFA53D", blurb: "Up and down the touchline for ninety minutes.", strong: ["stamina", "sprint", "crossing"], weak: ["heading", "finishing"], signature: "engine" },
  { id: "hound", name: "The Hound", kinds: ["CDM", "CM", "FB"], icon: "paw", color: "#F0526B", blurb: "Hunts the ball down and never stops running.", strong: ["tackling", "stamina", "acceleration"], weak: ["longShots", "setPieces"], signature: "interceptor" },
  { id: "conductor", name: "The Conductor", kinds: ["CM", "CAM", "CDM"], icon: "musical-notes", color: "#FFC94A", blurb: "Everything goes through him.", strong: ["vision", "shortPass", "setPieces"], weak: ["sprint", "tackling"], signature: "deadball" },
  { id: "dynamo", name: "The Dynamo", kinds: ["CM", "CAM", "W"], icon: "flash", color: "#4DA3FF", blurb: "Box to box, a goal threat from anywhere.", strong: ["stamina", "longShots", "power"], weak: ["crossing", "heading"], signature: "rangefinder" },
  { id: "magician", name: "The Magician", kinds: ["CAM", "W", "ST"], icon: "color-wand", color: "#E83E8C", blurb: "Tricks, turns and the pass nobody else saw.", strong: ["control", "agility", "vision", "curl"], weak: ["strength", "heading", "tackling"], signature: "trickster" },
  { id: "flyer", name: "The Flyer", kinds: ["W", "ST", "FB"], icon: "rocket", color: "#29B6D8", blurb: "Give him grass to run into and he's gone.", strong: ["acceleration", "sprint", "agility"], weak: ["strength", "heading", "marking"], signature: "rapid" },
  { id: "hunter", name: "The Hunter", kinds: ["ST", "W", "CAM"], icon: "locate", color: "#F0526B", blurb: "One chance, one goal.", strong: ["finishing", "composure"], weak: ["crossing", "marking", "vision"], signature: "clinical" },
  { id: "tower", name: "The Tower", kinds: ["ST", "CB"], icon: "barbell", color: "#9B7BFF", blurb: "Holds it up, wins it in the air, bullies defenders.", strong: ["heading", "strength", "power"], weak: ["agility", "acceleration"], signature: "aerial" },
  { id: "allrounder", name: "The All-Rounder", kinds: ["GK", "CB", "FB", "CDM", "CM", "CAM", "W", "ST"], icon: "apps", color: "#8A96A8", blurb: "No weakness, no limits: grow any way you like.", strong: [], weak: [], signature: "student" },
];
export const ARCHETYPE = Object.fromEntries(ARCHETYPES.map((a) => [a.id, a]));

// ── Perks ────────────────────────────────────────────────────────────────────
export const PERKS = {
  clinical: { name: "Ice Cold", icon: "snow", text: "Shots from inside 17 metres go over a fifth straighter." },
  hammer: { name: "Hammer", icon: "hammer", text: "Shots are struck about 6% harder." },
  curler: { name: "Curler", icon: "return-up-forward", text: "Everything he bends, bends a third more." },
  rangefinder: { name: "Rangefinder", icon: "telescope", text: "Shots from further out go a quarter straighter." },
  aerial: { name: "Head and Shoulders", icon: "arrow-up-circle", text: "Wins more headers, and they go 30% straighter." },
  poacher: { name: "Poacher", icon: "eye", text: "Half as many chances again in the box and from crosses." },
  rapid: { name: "Afterburner", icon: "rocket", text: "A top speed 5% higher." },
  quickstep: { name: "First Step", icon: "footsteps", text: "Flat out in little more than half the time." },
  trickster: { name: "Trickster", icon: "color-wand", text: "Skill moves last a third longer and come back a third sooner." },
  velcro: { name: "Velcro", icon: "magnet", text: "Loose balls come to him from 70 centimetres further away." },
  shield: { name: "Shield", icon: "shield-half", text: "Hard to knock off the ball." },
  incisive: { name: "Needle", icon: "git-commit", text: "Passes go 40% straighter." },
  whipped: { name: "Whipped In", icon: "swap-horizontal", text: "Crosses find heads far more often." },
  deadball: { name: "Dead-Ball Artist", icon: "radio-button-on", text: "Free kicks, penalties and corners: straighter, with a longer aiming line." },
  magnet: { name: "Go-To Man", icon: "people", text: "Team-mates look for him first: 18% more chances." },
  ironman: { name: "Iron Tackle", icon: "hammer-outline", text: "Wins more tackles." },
  interceptor: { name: "Interceptor", icon: "hand-right", text: "A quarter more chances to win the ball back in a match." },
  cleansheet: { name: "Clean Hands", icon: "ribbon", text: "40% fewer fouls when he goes in, and half the cards." },
  engine: { name: "Big Engine", icon: "battery-full", text: "Energy drops a quarter slower, and sprints last longer." },
  leader: { name: "Leader", icon: "megaphone", text: "The whole team plays better when he starts." },
  biggame: { name: "Big-Game Player", icon: "trophy", text: "4 better in everything in derbies, cup ties and against the best." },
  reach: { name: "Long Arms", icon: "resize", text: "Dives reach further." },
  sweeper: { name: "Sweeper", icon: "walk", text: "Better at smothering one-on-ones." },
  catcher: { name: "Safe Hands", icon: "hand-left", text: "Holds shots others would spill." },
  student: { name: "Student of the Game", icon: "school", text: "Earns 10% more XP from everything." },
  fanfav: { name: "Fan Favourite", icon: "heart", text: "A third more new followers, and sponsors pay 25% more." },
  bounceback: { name: "Rubber Man", icon: "medkit", text: "Half as many injuries, and they're over sooner." },
};
/**
 * Perks nobody gives him: he learns them by doing (deed: { tally: how often };
 * pcPerks.js keeps count) and wears as many as he has places for (SLOT_LEVELS).
 * for: field · gk · all. area: where they help.
 */
export const LEARNED = {
  glue: { name: "Glued On", icon: "ellipse", area: "dribbling", for: "field", deed: { dribbles: 10 }, text: "As quick with the ball at his feet as without it." },
  burst: { name: "Gone", icon: "flash", area: "dribbling", for: "field", deed: { dribbles: 30 }, text: "Past a man he's flat out at once, and 7% quicker, for two seconds." },
  cushion: { name: "Feather Touch", icon: "leaf", area: "touch", for: "field", deed: { passesOk: 30 }, text: "However hard a ball is hit at him, it never bounces off." },
  firsttime: { name: "First Time", icon: "timer", area: "touch", for: "field", deed: { onTarget: 15 }, text: "Shots he doesn't stop first go 30% straighter." },
  disguise: { name: "No-Look", icon: "eye-off", area: "passing", for: "field", deed: { keyPasses: 12 }, text: "They read his passes late: a defender has to be a third nearer to cut one out." },
  longball: { name: "Postman", icon: "paper-plane", area: "passing", for: "all", deed: { passesOk: 90 }, text: "Passes over 22 metres, or lifted, go twice as straight." },
  onetwo: { name: "Give and Go", icon: "repeat", area: "passing", for: "field", deed: { assists: 6 }, text: "The moment he has passed he's at full speed, for two seconds." },
  snapshot: { name: "Snap Shot", icon: "camera", area: "shooting", for: "field", deed: { goals: 8 }, text: "A defender on him spoils his shot only half as much." },
  dink: { name: "Dink", icon: "umbrella", area: "shooting", for: "field", deed: { goals: 18 }, text: "Chips drop twice as close to where he wants them." },
  knuckle: { name: "Knuckleball", icon: "pulse", area: "shooting", for: "field", deed: { onTarget: 40 }, text: "Struck without bend, his shots wobble: the keeper goes a tenth of a second later." },
  nerveless: { name: "Nerves of Steel", icon: "disc", area: "shooting", for: "field", deed: { pens: 3 }, text: "Penalties go 40% straighter, shootouts too." },
  cleanslide: { name: "Clean Slide", icon: "trending-down", area: "defending", for: "field", deed: { tackles: 12 }, text: "Sliding tackles give away 60% fewer fouls, and he's up a third sooner." },
  reader: { name: "Reads the Game", icon: "book", area: "defending", for: "field", deed: { interceptions: 10 }, text: "Cuts out their passes from a third further away." },
  lastman: { name: "Last Man", icon: "lock-closed", area: "defending", for: "field", deed: { won: 25 }, text: "7% quicker while they have the ball and he's in his own half." },
  economy: { name: "Easy Stride", icon: "speedometer", area: "stamina", for: "field", deed: { minutes: 900 }, text: "A sprint lasts over a quarter longer." },
  lungs: { name: "Deep Lungs", icon: "cloud", area: "stamina", for: "field", deed: { minutes: 1800 }, text: "Gets his breath back half as quick again." },
  secondwind: { name: "Second Wind", icon: "refresh", area: "stamina", for: "field", deed: { minutes: 3200 }, text: "Once in every chance, when his sprint has gone, more than half of it comes back." },
  supersub: { name: "Super Sub", icon: "swap-vertical", area: "stamina", for: "field", deed: { subs: 6 }, text: "45% more chances after coming off the bench." },
  cat: { name: "Cat Reactions", icon: "paw", area: "keeping", for: "gk", deed: { saves: 25 }, text: "Time slows a third more as a shot comes at him." },
  command: { name: "Commands His Box", icon: "hand-right", area: "keeping", for: "gk", deed: { clean: 8 }, text: "Comes nearly a metre further for a high ball, and gets it more often." },
  spotreader: { name: "Spot Reader", icon: "help-buoy", area: "keeping", for: "gk", deed: { saves: 60 }, text: "At penalties he dives quicker and puts more of a near miss right." },
  quickstudy: { name: "Quick Study", icon: "bulb", area: "off", for: "all", deed: { drills: 10 }, text: "25% more XP from every training session." },
  overtime: { name: "Last Off the Pitch", icon: "moon", area: "off", for: "all", deed: { drills: 30 }, text: "Four training sessions a week, not three." },
  sleeper: { name: "Good Sleeper", icon: "bed", area: "off", for: "all", deed: { apps: 12 }, text: "6 more energy back every week." },
  thickskin: { name: "Thick Skin", icon: "shield-checkmark", area: "off", for: "all", deed: { apps: 25 }, text: "Bad games cost half the morale and half the manager's trust." },
  ready: { name: "Always Ready", icon: "alarm", area: "off", for: "all", deed: { apps: 40 }, text: "Weeks without a match cost half the sharpness." },
  homehero: { name: "Home Hero", icon: "home", area: "off", for: "all", deed: { wins: 15 }, text: "2 better in everything in front of his own crowd." },
  bargainer: { name: "Hard Bargainer", icon: "cash", area: "off", for: "all", deed: { motm: 3 }, text: "Sponsors pay 20% more, and clubs offer 8% more wages." },
};
export const PERK_AREAS = [["dribbling", "Dribbling"], ["touch", "First touch"], ["passing", "Passing"], ["shooting", "Shooting"], ["defending", "Defending"], ["keeping", "Goalkeeping"], ["stamina", "Stamina"], ["off", "Off the pitch"]];
export const DEEDS = { dribbles: "men beaten", passesOk: "passes completed", onTarget: "shots on target", keyPasses: "chances created", assists: "goals set up", goals: "goals", pens: "penalties scored", tackles: "tackles won", interceptions: "passes cut out", won: "balls won back", minutes: "minutes played", saves: "saves", clean: "clean sheets", drills: "training sessions", apps: "matches", subs: "matches off the bench", wins: "wins", motm: "man of the match" };
/** The level each place for a learned perk opens at. */
export const SLOT_LEVELS = [2, 7, 13, 20, 29, 40];
export const perkInfo = (id) => PERKS[id] || LEARNED[id];
/** Perks on offer at each tier (pick one a tier; the signature perk is there from the start). */
export const PERK_TIERS = [
  { level: 5, kinds: { GK: ["catcher", "engine"], D: ["cleansheet", "engine"], M: ["incisive", "engine"], A: ["quickstep", "velcro"] } },
  { level: 10, kinds: { GK: ["bounceback", "student"], D: ["shield", "interceptor"], M: ["velcro", "rangefinder"], A: ["shield", "curler"] } },
  { level: 16, kinds: { GK: ["reach", "sweeper"], D: ["aerial", "incisive"], M: ["magnet", "deadball"], A: ["clinical", "whipped"] } },
  { level: 24, kinds: { GK: ["fanfav", "student"], D: ["ironman", "rapid"], M: ["trickster", "whipped"], A: ["poacher", "hammer"] } },
  { level: 34, kinds: { GK: ["biggame", "leader"], D: ["leader", "biggame"], M: ["leader", "biggame"], A: ["magnet", "biggame"] } },
  { level: 45, kinds: { GK: ["leader", "bounceback"], D: ["bounceback", "deadball"], M: ["poacher", "fanfav"], A: ["fanfav", "leader"] } },
];
export const KIND_LINE = { GK: "GK", CB: "D", FB: "D", CDM: "M", CM: "M", CAM: "M", W: "A", ST: "A" };

// ── What his position is measured by ─────────────────────────────────────────
/** The bonuses a club writes in without being asked, in weeks of his wage: what his position is paid for. */
const PACKS = {
  GK: { cleanBonus: 0.3, saveBonus: 0.04 }, CB: { cleanBonus: 0.25, ballBonus: 0.06, assistBonus: 0.1 }, FB: { cleanBonus: 0.22, ballBonus: 0.05, assistBonus: 0.14 },
  CDM: { ballBonus: 0.06, assistBonus: 0.15, keyBonus: 0.1 }, CM: { assistBonus: 0.2, keyBonus: 0.12, goalBonus: 0.18 }, CAM: { assistBonus: 0.2, keyBonus: 0.1, goalBonus: 0.2 },
  W: { goalBonus: 0.22, assistBonus: 0.18, hatBonus: 0.5 }, ST: { goalBonus: 0.25, assistBonus: 0.1, hatBonus: 0.6 },
};
export const clausePack = (kind, wage) => Object.fromEntries(Object.entries(PACKS[kind] || PACKS.CM).map(([k, x]) => {
  const v = (wage || 0) * x, p = v >= 400 ? 50 : 10;
  return [k, Math.max(p, Math.round(v / p) * p)];
}));
/** The numbers of a season, a career or his caps, most telling first. */
export const FIGURE = { goals: "Goals", assists: "Assists", cleanSheets: "Clean sheets", saves: "Saves", conceded: "Conceded", penSaves: "Penalties saved", won: "Balls won", keyPasses: "Chances created", onTarget: "Shots on target", dribbles: "Men beaten" };
const FIGURES = {
  GK: ["cleanSheets", "saves", "conceded", "penSaves"], CB: ["cleanSheets", "won", "goals", "assists"], FB: ["cleanSheets", "won", "assists", "goals"],
  CDM: ["won", "assists", "keyPasses", "cleanSheets", "goals"], CM: ["assists", "keyPasses", "goals", "won"], CAM: ["assists", "goals", "keyPasses", "dribbles"],
  W: ["goals", "assists", "keyPasses", "dribbles"], ST: ["goals", "assists", "onTarget", "dribbles"],
};
/** [[key, label]] for his position, the first `n` of them. */
export const figuresFor = (kind, n = 9) => (FIGURES[kind] || FIGURES.CM).slice(0, n).map((k) => [k, FIGURE[k]]);
const ONE = { goals: "goal", assists: "assist", cleanSheets: "clean sheet", saves: "save", won: "ball won", keyPasses: "chance created", onTarget: "shot on target", dribbles: "man beaten", penSaves: "penalty saved" }, MANY = { cleanSheets: "clean sheets", won: "balls won", keyPasses: "chances created" };
export const figureWord = (k, v) => `${v} ${v === 1 ? ONE[k] || FIGURE[k].toLowerCase() : MANY[k] || FIGURE[k].toLowerCase()}`;

// ── Badges (utils/badgeSystem.js) ─ what each lifts on match day ─────────────
export const BADGE_ATTRS = {
  POWER: ["power"], ACCURACY: ["longShots", "curl"], FINISHER: ["finishing"], HAT_TRICK_HERO: ["composure"], PLAYMAKER: ["vision"], PASSER: ["shortPass"], CREATOR: ["crossing", "vision"],
  DEFENDER: ["tackling"], INTERCEPTOR: ["marking"], ROCK: ["strength", "marking"], AERIAL: ["heading"], SPEEDSTER: ["sprint", "acceleration"], DRIBBLER: ["control"], SHOWBOAT: ["agility"], FOUL_MAGNET: ["strength"],
  WORKHORSE: ["stamina"], ENGINE: ["stamina"], IRON_MAN: ["stamina"], WINNER: ["composure"], CONSISTENT: ["composure", "positioning"], CAPTAIN: ["composure"],
  SHOT_STOPPER: ["reflexes", "diving"], SAFE_HANDS: ["handling"], PENALTY_STOPPER: ["diving"],
};

// ── Where he comes from ──────────────────────────────────────────────────────
export const ORIGINS = [
  { id: "academy", name: "Academy graduate", icon: "school", text: "At the club since he was nine. The manager knows him and the fans sing his name already.", start: 63, ceiling: 88, manager: 58, fans: 15000, cash: 5000, mood: { heart: 12 } },
  { id: "street", name: "Street footballer", icon: "football", text: "Learned the game between parked cars. Skill to burn, nobody's idea of a professional yet.", start: 61, ceiling: 91, manager: 44, fans: 6000, cash: 500, mood: { showman: 14 }, bonus: { control: 5, agility: 5, tackling: -4, stamina: -3 } },
  { id: "wonderkid", name: "Wonderkid", icon: "star", text: "The next big thing since he was fourteen. Everyone expects, and quickly.", start: 67, ceiling: 94, manager: 52, fans: 250000, cash: 40000, mood: { showman: 8, pro: 4 }, maxAge: 18 },
  { id: "late", name: "Late bloomer", icon: "time", text: "Released at sixteen, worked nights, never stopped training. Nobody will outwork him.", start: 64, ceiling: 86, manager: 48, fans: 2500, cash: 1500, mood: { pro: 16 }, bonus: { stamina: 6, strength: 4 }, minAge: 19 },
  { id: "family", name: "Famous family", icon: "people", text: "A father with medals and a surname on every tongue. Doors open; comparisons never stop.", start: 64, ceiling: 89, manager: 55, fans: 600000, cash: 250000, mood: { showman: 6, heart: 4 } },
  { id: "abroad", name: "Far from home", icon: "airplane", text: "Left his country with one suitcase to chase the dream. The whole village is watching.", start: 63, ceiling: 90, manager: 48, fans: 40000, cash: 2000, mood: { heart: 8, pro: 6 } },
];
export const ORIGIN = Object.fromEntries(ORIGINS.map((o) => [o.id, o]));

// ── The shape of a career ────────────────────────────────────────────────────
// xp: [up to 21, 22-25, 26-29, 30+] · fade: the age his legs start to go · swing: how much form moves him
export const GROWTHS = [
  { id: "early", name: "Early bloomer", icon: "rocket", text: "Learns fastest as a teenager and is at his best early.", xp: [1.18, 1.02, 0.88, 0.74], fade: 31, swing: 1.1 },
  { id: "steady", name: "Steady climber", icon: "trending-up", text: "A little better every year, with no great jumps.", xp: [1, 1.04, 1.04, 0.88], fade: 33, swing: 0.85 },
  { id: "late", name: "Late developer", icon: "time", text: "Slow to start. His best years come after 25.", xp: [0.88, 1.06, 1.2, 1], fade: 34, swing: 0.95 },
  { id: "streaky", name: "Streaky", icon: "pulse", text: "Unplayable one month, invisible the next.", xp: [1.06, 1.04, 0.98, 0.82], fade: 32, swing: 1.45 },
  { id: "grafter", name: "Grafter", icon: "barbell", text: "Everything he has, he worked for. Drills pay off more.", xp: [0.96, 1.02, 1.04, 0.92], fade: 33, swing: 0.8, drills: 1.2 },
  { id: "evergreen", name: "Evergreen", icon: "leaf", text: "Looks after himself: still going when others have stopped.", xp: [0.95, 1, 1.04, 1.02], fade: 36, swing: 0.9 },
];
export const GROWTH_FITS = { academy: ["steady", "early", "grafter"], street: ["streaky", "late", "early"], wonderkid: ["early", "streaky", "steady"], late: ["late", "grafter", "evergreen"], family: ["steady", "streaky", "evergreen"], abroad: ["grafter", "late", "steady"] };

// ── Personality ──────────────────────────────────────────────────────────────
export const TRAITS = {
  pro: { id: "pro", name: "Professional", icon: "briefcase", color: "#4DA3FF", text: "Lives for the training ground. More XP from drills, fewer injuries." },
  heart: { id: "heart", name: "Team man", icon: "heart", color: "#22C55E", text: "Puts the dressing room first. Managers and team-mates love him; more passes come his way." },
  showman: { id: "showman", name: "Showman", icon: "sparkles", color: "#E83E8C", text: "Born for the camera. Followers and sponsors flock to him; managers count to ten." },
};
export const TRAIT_IDS = ["pro", "heart", "showman"];

// ── Agents ───────────────────────────────────────────────────────────────────
export const AGENTS = [
  { id: "uncle", name: "Uncle Sal", title: "Family friend", cut: 0.03, skill: 0, reach: 66, sponsor: 0.85, fee: 0, need: 0, text: "Means well. Has the phone numbers of two clubs and a sandwich shop." },
  { id: "marta", name: "Marta Ilves", title: "Local agent", cut: 0.06, skill: 1, reach: 74, sponsor: 1, fee: 15000, need: 62, text: "Knows every sporting director in the country, and what they had for lunch." },
  { id: "okoro", name: "Chidi Okoro", title: "Established agent", cut: 0.08, skill: 2, reach: 81, sponsor: 1.12, fee: 120000, need: 70, text: "A tidy office, a tidy mind, forty tidy contracts." },
  { id: "lindqvist", name: "Greta Lindqvist", title: "Top agency", cut: 0.1, skill: 3, reach: 88, sponsor: 1.28, fee: 900000, need: 77, text: "If a big club is looking for your position, she knew last month." },
  { id: "vassallo", name: "Enzo Vassallo", title: "Super agent", cut: 0.12, skill: 4, reach: 99, sponsor: 1.5, fee: 4000000, need: 84, text: "Presidents take his calls. So do the newspapers." },
];
export const AGENT = Object.fromEntries(AGENTS.map((a) => [a.id, a]));

// ── What money buys ──────────────────────────────────────────────────────────
// home: energy won back each week, morale, room for things
export const HOMES = [
  { id: "digs", name: "Club digs", price: 0, icon: "bed", energy: 0, mood: 0, text: "A single bed, a landlady called Joan and a curfew." },
  { id: "flat", name: "City flat", price: 120000, icon: "business", energy: 2, mood: 1, text: "Two rooms and a view of the training ground." },
  { id: "town", name: "Townhouse", price: 650000, icon: "home", energy: 4, mood: 2, text: "Three floors, a garden and a home gym in the garage.", gym: 1 },
  { id: "pent", name: "Penthouse", price: 2800000, icon: "diamond", energy: 5, mood: 4, text: "The whole top floor. The lift opens into the living room.", fame: 1.05 },
  { id: "villa", name: "Lakeside villa", price: 8500000, icon: "leaf", energy: 8, mood: 5, text: "Pool, spa, a pitch at the back and nobody for miles.", gym: 2 },
  { id: "estate", name: "Private estate", price: 26000000, icon: "ribbon", energy: 10, mood: 7, text: "A gatehouse, a helipad and a recovery centre better than the club's.", gym: 3, fame: 1.1 },
];
// Goods: things kept (sell back at half price)
export const SHOP = [
  { id: "bike", type: "car", name: "Second-hand bike", price: 400, icon: "bicycle", mood: 1, text: "Two gears, one brake." },
  { id: "hatch", type: "car", name: "Little hatchback", price: 9000, icon: "car", mood: 1, text: "First car. Smells of the last owner's dog." },
  { id: "saloon", type: "car", name: "Sports saloon", price: 70000, icon: "car", mood: 2, fame: 1.01, text: "Sensible, until third gear." },
  { id: "suv", type: "car", name: "Big off-roader", price: 160000, icon: "car-sport", mood: 3, fame: 1.02, text: "Every car park in football has nine of these." },
  { id: "coupe", type: "car", name: "Grand tourer", price: 320000, icon: "car-sport", mood: 4, fame: 1.03, text: "A V12 and a door that closes like a bank vault." },
  { id: "hyper", type: "car", name: "Hypercar", price: 2600000, icon: "speedometer", mood: 6, fame: 1.06, text: "One of eighty. Parked more than driven." },
  { id: "yacht", type: "car", name: "Motor yacht", price: 9500000, icon: "boat", mood: 8, fame: 1.08, text: "Five cabins, summer berth included." },
  { id: "jet", type: "car", name: "Private jet", price: 32000000, icon: "airplane", mood: 10, fame: 1.12, energy: 3, text: "Home from an away game before the team bus has left." },
  { id: "tee", type: "wear", name: "Plain white tee", price: 60, icon: "shirt", mood: 1, text: "A classic is a classic." },
  { id: "fit", type: "wear", name: "Tunnel-walk outfit", price: 4500, icon: "shirt", mood: 1, fame: 1.01, text: "Half the internet will have an opinion." },
  { id: "suit", type: "wear", name: "Tailored suit", price: 14000, icon: "man", mood: 2, fame: 1.02, text: "For award nights, and for looking like you'll win." },
  { id: "shades", type: "wear", name: "Designer shades", price: 900, icon: "glasses", mood: 1, fame: 1.01, text: "Indoors, obviously." },
  { id: "watch", type: "wear", name: "Gold watch", price: 85000, icon: "watch", mood: 3, fame: 1.02, text: "Always knows when to run in behind." },
  { id: "chain", type: "wear", name: "Diamond chain", price: 420000, icon: "sparkles", mood: 4, fame: 1.04, text: "Taped up on match days. The referee insists." },
  { id: "cat", type: "pet", name: "Rescue cat", price: 150, icon: "paw", mood: 2, text: "Unimpressed by your hat-trick." },
  { id: "dog", type: "pet", name: "Golden retriever", price: 1800, icon: "paw", mood: 3, energy: 1, text: "Gets you out for a walk whatever the result." },
  { id: "horse", type: "pet", name: "Racehorse", price: 260000, icon: "medal", mood: 4, fame: 1.02, text: "Runs on Tuesdays. Sometimes in the right direction." },
  { id: "arcade", type: "room", name: "Arcade corner", price: 12000, icon: "game-controller", mood: 3, text: "Team-mates come round more often now." },
  { id: "cinema", type: "room", name: "Home cinema", price: 60000, icon: "film", mood: 3, text: "Mostly used for watching your own goals." },
  { id: "icebath", type: "room", name: "Ice bath", price: 25000, icon: "snow", energy: 3, text: "Three minutes. You get used to it. You don't." },
  { id: "physio", type: "room", name: "Treatment room", price: 180000, icon: "medkit", energy: 4, heal: 1, text: "A table, a laser and a very strong physio." },
  { id: "trophyroom", type: "room", name: "Trophy room", price: 300000, icon: "trophy", mood: 4, fame: 1.02, text: "Lit from below. Room to grow." },
];
export const BOOTS = [
  { id: "worn", name: "Hand-me-downs", price: 0, icon: "footsteps", color: "#6B7280", text: "Your cousin's. Half a size too big." },
  { id: "classic", name: "Black leather", price: 180, icon: "footsteps", color: "#1F2937", bonus: { control: 1 }, text: "Soft, simple, polished on Fridays." },
  { id: "wind", name: "Slipstream", price: 2200, icon: "rocket", color: "#29B6D8", bonus: { acceleration: 2, sprint: 1 }, text: "Barely there. Built for the first five yards." },
  { id: "strike", name: "Thunderhead", price: 3200, icon: "flash", color: "#F0526B", bonus: { power: 2, longShots: 2 }, text: "A sweet spot the size of a dinner plate." },
  { id: "touch", name: "Second Skin", price: 3400, icon: "hand-left", color: "#22C55E", bonus: { control: 2, shortPass: 1 }, text: "Like playing barefoot, without the studs in your toes." },
  { id: "anchor", name: "Anchor", price: 3000, icon: "shield", color: "#9B7BFF", bonus: { tackling: 2, strength: 2 }, text: "Long studs, thick leather, no nonsense." },
  { id: "master", name: "Masterpiece", price: 45000, icon: "diamond", color: "#FFC94A", bonus: { finishing: 2, control: 2, shortPass: 2 }, text: "Made on a mould of your own foot." },
  { id: "signature", name: "Your signature boot", price: 0, icon: "star", color: "#E83E8C", bonus: { finishing: 2, acceleration: 2, control: 2, power: 1 }, need: "bootdeal", text: "Your name on the tongue, your number on the heel. Comes with a boot deal." },
];

// ── A free afternoon ─────────────────────────────────────────────────────────
// Two a week. fx: energy, mood, manager, team, fans (share), cash (paid), xp, trait shifts
export const ACTIVITIES = [
  { id: "rest", name: "Feet up", icon: "bed", cost: 0, text: "Phone off, curtains closed.", fx: { energy: 12, mood: 2, pro: 1 } },
  { id: "spa", name: "Spa day", icon: "water", cost: 600, text: "Massage, sauna, cold plunge.", fx: { energy: 18, mood: 3 } },
  { id: "gym", name: "Extra gym", icon: "barbell", cost: 0, text: "An hour more than anyone asked for.", fx: { energy: -9, xp: 45, manager: 1, pro: 3 } },
  { id: "video", name: "Study the opposition", icon: "film", cost: 0, text: "Next week's full-back, every clip there is.", fx: { energy: -2, xp: 18, edge: 1, pro: 2 } },
  { id: "dinner", name: "Team dinner", icon: "restaurant", cost: 1500, text: "You're paying. They'll remember.", fx: { mood: 4, team: 5, heart: 3 } },
  { id: "manager", name: "Coffee with the manager", icon: "cafe", cost: 0, text: "What does he want from you?", fx: { manager: 3, pro: 1, heart: 1 } },
  { id: "hospital", name: "Hospital visit", icon: "heart", cost: 0, text: "No cameras. Just shirts and smiles.", fx: { mood: 5, fans: 0.01, heart: 4 } },
  { id: "camp", name: "Run a kids' camp", icon: "people", cost: 2500, text: "Two hundred kids and one referee.", fx: { energy: -6, mood: 4, fans: 0.02, heart: 3 } },
  { id: "party", name: "Night out", icon: "wine", cost: 6000, text: "One drink. It's always one drink.", fx: { energy: -14, mood: 9, team: 2, fans: 0.02, manager: -3, showman: 4 }, risk: 0.22 },
  { id: "shoot", name: "Fashion shoot", icon: "camera", cost: 0, text: "Hold the ball. Look moody. Again.", fx: { energy: -5, mood: 2, fans: 0.035, pay: 1, showman: 3 }, needFans: 200000 },
  { id: "stream", name: "Stream with fans", icon: "game-controller", cost: 0, text: "Three hours, and you lose to a twelve-year-old.", fx: { energy: -4, mood: 4, fans: 0.03, showman: 2 } },
  { id: "race", name: "Track day", icon: "speedometer", cost: 20000, text: "Your car, a circuit and an instructor with good insurance.", fx: { energy: -4, mood: 8, fans: 0.015, showman: 2 }, needCar: true },
  { id: "family", name: "Trip home", icon: "home", cost: 800, text: "Mum's cooking, the old pitch, nobody asking about contracts.", fx: { energy: 4, mood: 9, heart: 2 } },
  { id: "charity", name: "Charity gala", icon: "gift", cost: 25000, text: "Black tie, a silent auction, your shirt on the wall.", fx: { mood: 5, fans: 0.025, heart: 3, showman: 1 }, needFans: 100000 },
  { id: "mentor", name: "Session with your mentor", icon: "school", cost: 0, text: "Everything he knows, one afternoon at a time.", fx: { energy: -5, xp: 60, pro: 2 }, needMentor: true },
];

// ── Drills: three a week ─────────────────────────────────────────────────────
export const DRILLS = [
  { id: "finish", name: "Finishing", icon: "locate", kind: "box", attrs: ["finishing", "composure"], who: ["ST", "W", "CAM", "CM"] },
  { id: "oneone", name: "One on one", icon: "person", kind: "through", attrs: ["finishing", "acceleration"], who: ["ST", "W", "CAM"] },
  { id: "long", name: "Shooting from distance", icon: "rocket", kind: "box", attrs: ["longShots", "power"], who: ["ST", "W", "CAM", "CM", "CDM"] },
  { id: "freekicks", name: "Free kicks", icon: "radio-button-on", kind: "freekick", attrs: ["setPieces", "curl"], who: ["ST", "W", "CAM", "CM", "CDM", "FB"] },
  { id: "pens", name: "Penalties", icon: "disc", kind: "penalty", attrs: ["setPieces", "composure"], who: ["ST", "W", "CAM", "CM", "CB", "FB", "CDM"] },
  { id: "wing", name: "Take on and cross", icon: "swap-horizontal", kind: "wing", attrs: ["crossing", "agility"], who: ["W", "FB", "CAM"] },
  { id: "headers", name: "Attacking crosses", icon: "arrow-up-circle", kind: "cross", attrs: ["heading", "strength"], who: ["ST", "CB", "CDM"] },
  { id: "passing", name: "Passing circle", icon: "git-commit", kind: "create", attrs: ["shortPass", "vision"], who: ["CM", "CAM", "CDM", "W", "CB", "FB"] },
  { id: "break", name: "Dribbling gates", icon: "flag", kind: "counter", attrs: ["control", "sprint"], who: ["W", "ST", "CAM", "CM", "FB"] },
  { id: "duel", name: "One against one", icon: "shield", kind: "defend", attrs: ["tackling", "marking"], who: ["CB", "FB", "CDM", "CM"] },
  { id: "pressing", name: "Four against one", icon: "contract", kind: "press", attrs: ["tackling", "stamina"], who: ["CDM", "CM", "FB", "CB", "CAM", "W", "ST"] },
  { id: "corners", name: "Corner delivery", icon: "navigate", kind: "corner", attrs: ["crossing", "setPieces"], who: ["W", "CM", "CAM", "FB"] },
  { id: "stops", name: "Shot stopping", icon: "hand-left", kind: "keeper", attrs: ["diving", "reflexes"], who: ["GK"] },
  { id: "rush", name: "One-on-ones", icon: "walk", kind: "keeperOne", attrs: ["positioning", "handling"], who: ["GK"] },
  { id: "claims", name: "Claiming crosses", icon: "hand-right", kind: "keeper", attrs: ["handling", "positioning"], who: ["GK"] },
  { id: "pensave", name: "Penalty saving", icon: "disc", kind: "keeperPen", attrs: ["reflexes", "diving"], who: ["GK"] },
];
export const DRILL = Object.fromEntries(DRILLS.map((d) => [d.id, d]));

// ── Sponsors ─────────────────────────────────────────────────────────────────
// need: followers to be offered it; pay: a week, before followers and the agent
export const SPONSORS = [
  { id: "chippy", name: "Codfather Fish Bar", type: "local", icon: "fish", need: 0, pay: 120, weeks: 26 },
  { id: "tyres", name: "Dunbar Tyres", type: "local", icon: "car", need: 5000, pay: 350, weeks: 30 },
  { id: "drink", name: "Voltz Energy", type: "drink", icon: "flash", need: 60000, pay: 1800, weeks: 38 },
  { id: "phone", name: "Nimbus Mobile", type: "tech", icon: "phone-portrait", need: 250000, pay: 5500, weeks: 38 },
  { id: "bootA", name: "Falke Sport", type: "boots", icon: "footsteps", need: 120000, pay: 6500, weeks: 76, boots: true },
  { id: "bootB", name: "Aurion Athletics", type: "boots", icon: "footsteps", need: 2500000, pay: 42000, weeks: 114, boots: true },
  { id: "game", name: "Pixel Pitch Games", type: "tech", icon: "game-controller", need: 900000, pay: 14000, weeks: 38 },
  { id: "scent", name: "Maison Verre", type: "style", icon: "rose", need: 1800000, pay: 26000, weeks: 38 },
  { id: "watchco", name: "Helvaux Watches", type: "style", icon: "watch", need: 6000000, pay: 70000, weeks: 76 },
  { id: "air", name: "Crescent Airways", type: "global", icon: "airplane", need: 14000000, pay: 130000, weeks: 76 },
  { id: "cola", name: "Koru Cola", type: "global", icon: "beer", need: 30000000, pay: 240000, weeks: 114 },
];
export const SPONSOR = Object.fromEntries(SPONSORS.map((s) => [s.id, s]));

// ── Match objectives ─────────────────────────────────────────────────────────
// lines: who gets them; check(stats, match) → done
export const MATCH_AIMS = [
  { id: "score", text: "Score a goal", lines: ["A", "M"], xp: 70, done: (s) => s.goals >= 1 },
  { id: "brace", text: "Score twice", lines: ["A"], xp: 130, hard: true, done: (s) => s.goals >= 2 },
  { id: "assist", text: "Set up a goal", lines: ["A", "M", "D"], xp: 65, done: (s) => s.assists >= 1 },
  { id: "involved", text: "Be involved in a goal", lines: ["A", "M"], xp: 55, done: (s) => s.goals + s.assists >= 1 },
  { id: "shots", text: "Two shots on target", lines: ["A", "M"], xp: 40, done: (s) => s.onTarget >= 2 },
  { id: "keypass", text: "Create two chances", lines: ["M", "A"], xp: 45, done: (s) => s.keyPasses >= 2 },
  { id: "dribble", text: "Beat your man twice", lines: ["A", "M"], xp: 40, done: (s) => s.dribbles >= 2 },
  { id: "win2", text: "Win the ball twice", lines: ["D", "M"], xp: 45, done: (s) => s.won >= 2 },
  { id: "win3", text: "Win the ball three times", lines: ["D"], xp: 70, hard: true, done: (s) => s.won >= 3 },
  { id: "clean", text: "Keep a clean sheet", lines: ["GK", "D"], xp: 65, done: (s, m) => m.against === 0 },
  { id: "saves", text: "Make three saves", lines: ["GK"], xp: 55, done: (s) => s.saves >= 3 },
  { id: "concede1", text: "Concede no more than one", lines: ["GK", "D"], xp: 40, done: (s, m) => m.against <= 1 },
  { id: "nocard", text: "Stay out of the book", lines: ["D", "M"], xp: 20, done: (s) => !s.yellow && !s.red },
  { id: "rate7", text: "Rating of 7.0 or better", lines: ["GK", "D", "M", "A"], xp: 45, done: (s, m) => m.rating >= 7 },
  { id: "rate8", text: "Rating of 8.0 or better", lines: ["GK", "D", "M", "A"], xp: 90, hard: true, done: (s, m) => m.rating >= 8 },
  { id: "winit", text: "Win the match", lines: ["GK", "D", "M", "A"], xp: 40, done: (s, m) => m.won },
];

// ── Achievements ─────────────────────────────────────────────────────────────
// have(t): t = { apps, goals, assists, cleanSheets, motm, trophies, caps, intlGoals, hats, followers, cash, ovr, clubs, seasons, pc, … }
// who: the positions it's for ("field": everyone but keepers, "back": those with clean sheets), everyone when left out
export const ACHIEVEMENTS = [
  ["debut", "First steps", "Play a senior match", "bronze", (t) => t.apps >= 1],
  ["goal1", "Off the mark", "Score a senior goal", "bronze", (t) => t.goals >= 1, "field"],
  ["assist1", "Unselfish", "Set up a goal", "bronze", (t) => t.assists >= 1, "field"],
  ["clean1", "Nothing gets past", "Keep a clean sheet", "bronze", (t) => t.cleanSheets >= 1, "back"],
  ["motm1", "Star of the show", "Be man of the match", "bronze", (t) => t.motm >= 1],
  ["hat", "Match ball", "Score a hat-trick", "silver", (t) => t.hats >= 1, "field"],
  ["apps50", "Regular", "50 appearances", "bronze", (t) => t.apps >= 50],
  ["apps200", "Pillar", "200 appearances", "silver", (t) => t.apps >= 200],
  ["apps500", "Iron man", "500 appearances", "gold", (t) => t.apps >= 500],
  ["goals25", "On the scoresheet", "25 goals", "bronze", (t) => t.goals >= 25, "field"],
  ["goals100", "Centurion", "100 goals", "silver", (t) => t.goals >= 100, "field"],
  ["goals300", "All-time great", "300 goals", "gold", (t) => t.goals >= 300, "field"],
  ["goals500", "Beyond belief", "500 goals", "legend", (t) => t.goals >= 500, "field"],
  ["assists100", "Provider", "100 assists", "silver", (t) => t.assists >= 100, "field"],
  ["cs25", "Shut the door", "25 clean sheets", "silver", (t) => t.cleanSheets >= 25, "back"],
  ["cs100", "Lockdown", "100 clean sheets", "gold", (t) => t.cleanSheets >= 100, "back"],
  ["saves100", "Safe hands", "100 saves", "bronze", (t) => t.saves >= 100, "GK"],
  ["saves500", "The wall", "500 saves", "silver", (t) => t.saves >= 500, "GK"],
  ["saves1500", "Nothing to see here", "1,500 saves", "gold", (t) => t.saves >= 1500, "GK"],
  ["pen1", "Read the taker", "Save a penalty", "silver", (t) => t.penSaves >= 1, "GK"],
  ["csrun5", "Five shut out", "Five clean sheets in a row", "silver", (t) => (t.pc.records?.shut?.v || 0) >= 5, "back"],
  ["won250", "Ball winner", "Win the ball 250 times", "silver", (t) => t.won >= 250, "field"],
  ["ovr75", "Established", "Reach 75 overall", "bronze", (t) => t.ovr >= 75],
  ["ovr85", "World class", "Reach 85 overall", "silver", (t) => t.ovr >= 85],
  ["ovr92", "One of one", "Reach 92 overall", "gold", (t) => t.ovr >= 92],
  ["trophy1", "Silverware", "Win a trophy", "bronze", (t) => t.trophies >= 1],
  ["trophy5", "Serial winner", "Win five trophies", "silver", (t) => t.trophies >= 5],
  ["trophy15", "Dynasty", "Win fifteen trophies", "gold", (t) => t.trophies >= 15],
  ["cap1", "For my country", "Win a cap", "silver", (t) => t.caps >= 1],
  ["cap50", "National icon", "50 caps", "gold", (t) => t.caps >= 50],
  ["world", "On top of the world", "Win a summer tournament with your country", "legend", (t) => t.pc.nation?.won > 0],
  ["golden", "The golden ball", "Be named the best player in the world", "legend", (t) => (t.pc.golden || 0) > 0],
  ["fans1m", "Influencer", "A million followers", "silver", (t) => t.followers >= 1e6],
  ["fans50m", "Global icon", "Fifty million followers", "gold", (t) => t.followers >= 5e7],
  ["rich", "Set for life", "$10M in the bank", "silver", (t) => t.cash >= 1e7],
  ["estate", "Lord of the manor", "Buy the private estate", "gold", (t) => t.pc.home === "estate"],
  ["captain", "Armband", "Be made captain", "silver", (t) => !!t.pc.captain || t.pc.flags?.captain],
  ["rival", "Settled", "Win a rivalry outright", "silver", (t) => (t.pc.rivalsBeaten || 0) >= 1],
  ["oneclub", "One-club man", "Ten seasons, one club", "gold", (t) => t.seasons >= 10 && t.clubs === 1],
  ["nomad", "Have boots, will travel", "Play for five clubs", "silver", (t) => t.clubs >= 5],
  ["dream", "Where he belongs", "Sign for the club you dreamed of", "gold", (t) => !!t.pc.flags?.dream],
  ["badge1", "Decorated", "Earn a badge", "bronze", (t) => Object.keys(t.pc.badgesSeen || {}).length >= 1],
  ["badge8", "Full collection", "Earn eight badges", "silver", (t) => Object.keys(t.pc.badgesSeen || {}).length >= 8],
  ["badgeD", "Cut and polished", "Take a badge to diamond", "gold", (t) => Object.values(t.pc.badgesSeen || {}).some((l) => String(l).toLowerCase() === "diamond")],
  ["duel1", "Settled on the pitch", "Win a rival's challenge", "bronze", (t) => (t.pc.challenges?.won || 0) >= 1],
  ["duel10", "Undisputed", "Win ten challenges", "gold", (t) => (t.pc.challenges?.won || 0) >= 10],
  ["run5", "Can't stop", "Score in five matches in a row", "silver", (t) => (t.pc.records?.scoring?.v || 0) >= 5, "field"],
  ["perfect", "Out of ten", "A rating of 9.5 or better", "silver", (t) => (t.pc.records?.rating?.v || 0) >= 9.5],
  ["strapped", "Strapped up", "Play through an injury", "bronze", (t) => !!t.pc.flags?.hero],
  ["loved", "One of our own", "Supporters at 90 or more", "silver", (t) => (t.pc.crowd || 0) >= 90],
  ["drillsA", "Top of the class", "Grade A in five different drills", "silver", (t) => Object.values(t.pc.drillBest || {}).filter((v) => v >= 3).length >= 5],
  ["level25", "Master of the craft", "Archetype level 25", "silver", (t) => t.pc.level >= 25],
  ["level50", "Nothing left to learn", "Archetype level 50", "gold", (t) => t.pc.level >= 50],
].map(([id, name, text, tier, have, who]) => ({ id, name, text, tier, have, who }));
/** Is there anything in it for this position? */
export const isFor = (who, kind) => !who || who === kind || (who === "field" && kind !== "GK") || (who === "back" && ["GK", "CB", "FB", "CDM"].includes(kind));
export const TIER_STYLE = { bronze: { color: "#C98A4B", xp: 60, coins: 100 }, silver: { color: "#B8C2CF", xp: 140, coins: 250 }, gold: { color: "#FFC94A", xp: 300, coins: 600 }, legend: { color: "#E83E8C", xp: 700, coins: 1500 } };

/** After the last match. */
export const PATHS = [
  { id: "manager", name: "Into management", icon: "clipboard", text: "Hang up the boots on Sunday, take training on Monday. The career goes on from the dugout at your last club." },
  { id: "pundit", name: "The studio", icon: "mic", text: "A sharp suit, a touchscreen and an opinion on every offside line." },
  { id: "owner", name: "Buy a club", icon: "business", text: "Your boyhood club, your name over the door.", need: 40000000 },
  { id: "academy", name: "Build an academy", icon: "school", text: "Your town, your pitches, the next you.", need: 5000000 },
  { id: "away", name: "Walk away", icon: "sunny", text: "No statement. No farewell tour. Just the sea." },
];
