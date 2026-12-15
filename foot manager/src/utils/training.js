/**
 * training.js
 *
 * Weekly training: recovery, development and training-ground injuries.
 * Training Ground level, Head Coach and Fitness Coach all feed in, so
 * facility and staff upgrades have a visible effect on the squad.
 */

import { recoverPlayer, recoveryOptions, injuryRiskMult } from "./fitness";

export const TRAINING_FOCUS = {
  balanced: { name: "Balanced", icon: "options", color: "#4DA3FF", attrs: ["pace", "shooting", "passing", "defending", "dribbling", "physical"], desc: "All-round development" },
  attacking: { name: "Attacking", icon: "flash", color: "#FF5C7A", attrs: ["shooting", "dribbling", "pace"], desc: "Finishing, movement and flair" },
  defending: { name: "Defending", icon: "shield", color: "#4DA3FF", attrs: ["defending", "physical"], desc: "Marking, tackling and shape" },
  possession: { name: "Possession", icon: "git-network", color: "#00E08A", attrs: ["passing", "dribbling"], desc: "Passing patterns and control" },
  fitness: { name: "Fitness", icon: "barbell", color: "#FFA53D", attrs: ["physical", "pace"], desc: "Strength, stamina and speed" },
  tactical: { name: "Tactical", icon: "clipboard", color: "#A78BFA", attrs: [], desc: "+Match sharpness (team strength)" },
  recovery: { name: "Recovery", icon: "bed", color: "#00C7BE", attrs: [], desc: "Maximum fitness recovery" },
};

// `recovery` is kept for old callers; the real recovery model lives in
// fitness.js (TRAINING_FITNESS: recovery speed, weekly load, fatigue fade).
export const TRAINING_INTENSITY = {
  light: { name: "Light", growth: 0.6, recovery: 30, injury: 0.4, color: "#00C7BE", note: "Fast recovery, sheds fatigue — slow development" },
  normal: { name: "Normal", growth: 1, recovery: 22, injury: 1, color: "#4DA3FF", note: "Steady recovery and development" },
  hard: { name: "Hard", growth: 1.45, recovery: 13, injury: 2.4, color: "#FF5C7A", note: "Faster growth, but legs recover ~25% slower and fatigue builds" },
};

export const defaultTraining = () => ({ focus: "balanced", intensity: "normal" });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function ageFactor(age) {
  if (age <= 19) return 1.5;
  if (age <= 21) return 1.25;
  if (age <= 23) return 1;
  if (age <= 26) return 0.55;
  if (age <= 29) return 0.25;
  return 0;
}

/** Strength bonus applied to the user's side in the live engine. */
export function getTrainingMatchBoost(training) {
  return training?.focus === "tactical" ? 0.9 : 0;
}

/**
 * Apply one week of training.
 * @returns { teams, report }  report summarises growth for the inbox.
 */
export function applyWeeklyTraining(teams, { playerTeamId, training, facilityLevel = 1, coachRating = 0, fitnessCoachRating = 0, medicalLevel = 1, restDays = null, rng = Math.random }) {
  const t = training || defaultTraining();
  const focus = TRAINING_FOCUS[t.focus] || TRAINING_FOCUS.balanced;
  const inten = TRAINING_INTENSITY[t.intensity] || TRAINING_INTENSITY.normal;
  const facilityMult = 1 + (facilityLevel - 1) * 0.07;
  const coachMult = 1 + coachRating / 220;
  const report = { improved: [], injured: [] };
  // Recovery is time-based (fitness.js): the days left in this week after the
  // club's fixtures — 7 after one game, 4 after a midweek tie, 3 after three.
  const userRecovery = recoveryOptions({ intensity: t.intensity, focus: t.focus, fitnessCoachRating, medicalLevel });
  const aiRecovery = recoveryOptions();

  const nextTeams = teams.map((team) => {
    const isUser = team.id === playerTeamId;
    const days = restDays?.[team.id] ?? 7;
    const ro = isUser ? userRecovery : aiRecovery;
    return {
      ...team,
      players: team.players.map((p) => {
        let next = { ...recoverPlayer(p, days, ro) };
        if (!isUser) return next;

        delete next.trainingDelta;
        if (p.injured || p.loanedOut) return next;

        // Development
        const pot = p.potential || p.overall;
        if (focus.attrs.length && p.overall < pot) {
          const chance = 0.11 * inten.growth * facilityMult * coachMult * ageFactor(p.age || 25);
          if (rng() < chance) {
            const attr = focus.attrs[Math.floor(rng() * focus.attrs.length)];
            const from = p[attr] || 50;
            next[attr] = Math.min(99, from + 1);
            // Record how far the attribute (and overall) moved so the
            // Training tab can show "Passing +1 (64 → 65)".
            next.trainingDelta = { attr, from, to: next[attr], amount: next[attr] - from, week: true };
            if (rng() < 0.38) {
              next.overall = Math.min(pot, p.overall + 1);
              next.value = Math.round((p.value || 100000) * 1.06);
              if (next.overall > p.overall) {
                next.trainingDelta.overallFrom = p.overall;
                next.trainingDelta.overallTo = next.overall;
              }
              report.improved.push({ name: p.name, overall: next.overall, attr, amount: next[attr] - from });
            }
          }
        }

        // Training-ground knocks
        // Training-ground knocks: tired, jaded bodies break down more often
        const injuryChance = 0.0035 * inten.injury * (1 - (medicalLevel - 1) * 0.05) * injuryRiskMult(next.fitness, next.fatigue);
        if (rng() < injuryChance) {
          next.injured = 1 + Math.floor(rng() * 2);
          next.injuryType = "Training knock";
          next.injurySeverity = "minor";
          report.injured.push({ name: p.name, weeks: next.injured });
        }
        return next;
      }),
    };
  });

  return { teams: nextTeams, report };
}
