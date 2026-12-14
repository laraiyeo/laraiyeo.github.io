/**
 * academy.js
 *
 * Youth academy player generation. Extracted from AcademyScreen so the game
 * reducer can generate prospects without importing a React screen (which
 * pulls in react-native and breaks non-UI consumers).
 */

const FIRST_NAMES = [
  "Marcus", "Kai", "Jude", "Bukayo", "Phil", "Cole", "Jamal", "Florian",
  "Eduardo", "Luis", "Carlos", "Miguel", "André", "Lucas", "Matheus",
  "Gabriel", "Rafael", "Daniel", "David", "Marco", "Leon", "Tim", "Felix",
  "Noah", "Emil", "Oscar", "Anton", "Hugo", "Ivan", "Nico", "Youssef",
  "Amine", "Karim", "Omar", "Ali", "Ibrahim", "Santiago", "Thiago", "Mateo",
  "Enzo", "Mathis", "Dylan",
];

const LAST_NAMES = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller",
  "Rodriguez", "Martinez", "Anderson", "Taylor", "Thomas", "Moore", "Silva",
  "Santos", "Oliveira", "Souza", "Costa", "Ferreira", "Müller", "Schmidt",
  "Fischer", "Weber", "Meyer", "Wagner", "Rossi", "Russo", "Ferrari",
  "Bianchi", "Romano", "Fernández", "López", "González", "Hernández",
  "Pérez", "Dubois", "Moreau", "Laurent", "Simon", "Leroy", "Van Dijk",
  "De Jong", "Jansen", "De Boer", "Smit",
];

export function generateYouthName() {
  const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(Math.random() * LAST_NAMES.length)];
  return `${first} ${last}`;
}

/**
 * Generate `count` academy prospects.
 * Positions are drawn from a pool capped at 5 per outfield position and 2 GK,
 * ages 13-16, starting overall 30-45, with 0-5 star talent/work-ethic/skills.
 */
export function generateAcademyPlayers(count = 10, academyLevel = 1) {
  // Better academy facilities raise the odds of high-talent intakes.
  const lift = () => (Math.random() < (academyLevel - 1) * 0.09 ? 1 : 0);
  const players = [];
  const posPool = [];
  const posCounts = { GK: 2, DEF: 5, MID: 5, FWD: 4 };
  for (const pos of Object.keys(posCounts)) {
    for (let i = 0; i < posCounts[pos]; i++) posPool.push(pos);
  }
  const shuffled = posPool.sort(() => Math.random() - 0.5);
  const selectedPositions = shuffled.slice(0, count);

  for (const pos of selectedPositions) {
    const age = 13 + Math.floor(Math.random() * 4);
    const overall = 30 + Math.floor(Math.random() * 16);
    const talent = Math.min(5, Math.floor(Math.random() * 6) + lift());
    const workEthic = Math.floor(Math.random() * 6);
    const skills = Math.min(5, Math.floor(Math.random() * 6) + lift());
    // Talent & Skills drive potential ceiling, Work Ethic is secondary
    // 3★/3★/3★ → ~70, 5★/5★/5★ → 85 max, 4★/4★/0★ → ~67
    const traitBonus = talent * 4 + skills * 3 + Math.round(workEthic * 1.5);
    const academyPotential = Math.min(
      85,
      Math.max(30, 43 + traitBonus + Math.floor(Math.random() * 4)),
    );
    const proPotential = Math.min(
      94,
      academyPotential + 5 + Math.floor(Math.random() * 6),
    );
    const baseStat = () => 25 + Math.floor(Math.random() * 21);
    const startPace = baseStat();
    const startShooting = baseStat();
    const startPassing = baseStat();
    const startDefending = baseStat();
    const startDribbling = baseStat();
    const startPhysical = baseStat();

    players.push({
      id: `acad_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: generateYouthName(),
      position: pos,
      age,
      overall,
      exactOverall: overall,
      potential: academyPotential,
      academyPotential,
      pace: startPace,
      shooting: startShooting,
      passing: startPassing,
      defending: startDefending,
      dribbling: startDribbling,
      physical: startPhysical,
      talent,
      workEthic,
      skills,
      proPotential,
      academyStartStats: {
        pace: startPace,
        shooting: startShooting,
        passing: startPassing,
        defending: startDefending,
        dribbling: startDribbling,
        physical: startPhysical,
        overall,
      },
      value: 50000 + overall * 1000,
      wage: 1000,
      contract: 3,
      morale: 80,
      fitness: 100,
      suspended: 0,
      suspensionAge: 0,
      injured: 0,
      yellowCardAccumulation: 0,
      nationality: "",
      preferredFoot: Math.random() > 0.7 ? "Left" : "Right",
      heightCm: 165 + Math.floor(Math.random() * 20),
      weightKg: 55 + Math.floor(Math.random() * 20),
      skillMoves: 1 + Math.floor(Math.random() * 3),
      weakFoot: 2 + Math.floor(Math.random() * 3),
      playerFaceUrl: "",
      originalPositions: pos,
      positionRatings: {},
      jerseyNumber: 30 + players.length,
      teamId: "",
      teamName: "",
      teamHistory: [],
      isAcademy: true,
      locked: false,
      seasonProgress: [],
    });
  }
  return players;
}
