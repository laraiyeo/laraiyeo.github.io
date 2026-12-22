/**
 * matchChoreography.js
 *
 * Turns a list of match events into a playable 2D choreography:
 *   • formation slots for both teams (normalised 0-100 pitch coords)
 *   • a timeline of "beats" (kickoff, possession, shot, goal, card, sub, …)
 *   • per-beat player targets so the view can animate movement
 *
 * The engine is deterministic given a seed so replays look identical.
 */

// ── Formation slot maps (x: 0 = own goal line, 100 = opponent goal line) ──
// y: 0 = top touchline, 100 = bottom touchline
const FORMATION_SLOTS = {
  "4-4-2": [
    [6, 50],
    [22, 16], [22, 38], [22, 62], [22, 84],
    [48, 14], [48, 38], [48, 62], [48, 86],
    [76, 38], [76, 62],
  ],
  "4-3-3": [
    [6, 50],
    [22, 16], [22, 38], [22, 62], [22, 84],
    [46, 28], [46, 50], [46, 72],
    [76, 18], [76, 50], [76, 82],
  ],
  "4-2-3-1": [
    [6, 50],
    [22, 16], [22, 38], [22, 62], [22, 84],
    [40, 36], [40, 64],
    [62, 18], [62, 50], [62, 82],
    [82, 50],
  ],
  "3-5-2": [
    [6, 50],
    [22, 28], [22, 50], [22, 72],
    [46, 10], [46, 32], [46, 50], [46, 68], [46, 90],
    [76, 38], [76, 62],
  ],
  "3-4-3": [
    [6, 50],
    [22, 28], [22, 50], [22, 72],
    [46, 14], [46, 38], [46, 62], [46, 86],
    [76, 20], [76, 50], [76, 80],
  ],
  "4-5-1": [
    [6, 50],
    [22, 16], [22, 38], [22, 62], [22, 84],
    [46, 10], [46, 30], [46, 50], [46, 70], [46, 90],
    [80, 50],
  ],
  "5-3-2": [
    [6, 50],
    [20, 10], [20, 30], [20, 50], [20, 70], [20, 90],
    [46, 30], [46, 50], [46, 70],
    [76, 38], [76, 62],
  ],
  "5-4-1": [
    [6, 50],
    [20, 10], [20, 30], [20, 50], [20, 70], [20, 90],
    [46, 16], [46, 38], [46, 62], [46, 84],
    [80, 50],
  ],
  "5-2-3": [
    [6, 50],
    [20, 10], [20, 30], [20, 50], [20, 70], [20, 90],
    [44, 36], [44, 64],
    [76, 20], [76, 50], [76, 80],
  ],
  "3-3-4": [
    [6, 50],
    [22, 28], [22, 50], [22, 72],
    [46, 28], [46, 50], [46, 72],
    [78, 14], [78, 38], [78, 62], [78, 86],
  ],
};

export const getSlots = (formation) =>
  FORMATION_SLOTS[formation] || FORMATION_SLOTS["4-4-2"];

// ── Deterministic RNG ──
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Build the initial 22 player positions.
 * Home attacks left→right (x grows), away mirrored.
 */
export function buildInitialPositions(homePlayers, awayPlayers, homeFormation, awayFormation) {
  const homeSlots = getSlots(homeFormation);
  const awaySlots = getSlots(awayFormation);

  const home = homePlayers.slice(0, 11).map((p, i) => {
    const [x, y] = homeSlots[i] || [50, 50];
    return {
      id: p.id,
      name: p.name,
      number: p.jerseyNumber || i + 1,
      position: p.position,
      side: "home",
      baseX: x,
      baseY: y,
      x,
      y,
    };
  });

  const away = awayPlayers.slice(0, 11).map((p, i) => {
    const [x, y] = awaySlots[i] || [50, 50];
    // Mirror horizontally only — keep the vertical slot so the away keeper
    // stays on the goal line instead of swapping to the far touchline.
    return {
      id: p.id,
      name: p.name,
      number: p.jerseyNumber || i + 1,
      position: p.position,
      side: "away",
      baseX: 100 - x,
      baseY: y,
      x: 100 - x,
      y,
    };
  });

  return [...home, ...away];
}

/**
 * Advance one animation frame.
 *
 * `state` = { players, ball: {x,y}, possession: 'home'|'away', targetPlayerId }
 * Returns a new state with players nudged toward their targets.
 */
export function stepPositions(state, dt, opts = {}) {
  const { ball, possession, targetPlayerId, intensity = 1 } = state;
  const players = state.players.map((p) => {
    let tx = p.baseX;
    let ty = p.baseY;

    // Shift the whole team toward the ball (compactness)
    const ballPull = possession === p.side ? 0.34 : 0.22;
    tx += (ball.x - p.baseX) * ballPull * 0.5;
    ty += (ball.y - p.baseY) * ballPull * 0.5;

    // The player on the ball drives right at it
    if (p.id === targetPlayerId) {
      tx = ball.x;
      ty = ball.y;
    } else if (p.position === "GK") {
      // Keepers stay near their line, tracking the ball vertically
      tx = p.side === "home" ? 5 : 95;
      ty = clamp(50 + (ball.y - 50) * 0.35, 32, 68);
    }

    // Small jitter so the shape breathes
    const jitter = 0.6 * intensity;
    tx += (Math.random() - 0.5) * jitter;
    ty += (Math.random() - 0.5) * jitter;

    tx = clamp(tx, 2, 98);
    ty = clamp(ty, 3, 97);

    const speed = p.id === targetPlayerId ? 0.30 : 0.10;
    const k = Math.min(1, speed * dt * 60);
    return {
      ...p,
      x: p.x + (tx - p.x) * k,
      y: p.y + (ty - p.y) * k,
    };
  });

  return { ...state, players };
}

/**
 * Convert match events into a beat timeline the view can play back.
 * Each beat has a duration (ms) and a kind that drives the overlay.
 */
export function buildTimeline(events, homeTeamId, awayTeamId) {
  const beats = [];
  const sorted = [...(events || [])].sort((a, b) => (a.minute || 0) - (b.minute || 0));

  beats.push({ kind: "kickoff", minute: 0, duration: 2600, label: "KICK OFF" });

  let lastMinute = 0;
  for (const ev of sorted) {
    const minute = ev.minute || 0;
    if (minute > 45 && lastMinute <= 45) {
      beats.push({ kind: "halftime", minute: 45, duration: 2400, label: "HALF TIME" });
    }
    lastMinute = minute;

    const side = ev.teamId === homeTeamId ? "home" : "away";
    switch (ev.type) {
      case "goal":
        beats.push({
          kind: "goal", minute, duration: 3200, side,
          label: "GOAL!", player: ev.player, assist: ev.assist,
        });
        break;
      case "yellow_card":
        beats.push({ kind: "card", minute, duration: 1800, side, card: "yellow", label: "YELLOW CARD", player: ev.player });
        break;
      case "red_card":
        beats.push({ kind: "card", minute, duration: 2000, side, card: "red", label: "RED CARD", player: ev.player });
        break;
      case "substitution":
        beats.push({
          kind: "sub", minute, duration: 1800, side,
          label: "SUBSTITUTION", player: ev.playerIn || ev.player, playerOut: ev.playerOut,
        });
        break;
      case "corner":
        beats.push({ kind: "corner", minute, duration: 1500, side, label: "CORNER" });
        break;
      case "penalty":
        beats.push({ kind: "penalty", minute, duration: 2400, side, label: "PENALTY" });
        break;
      case "free_kick":
        beats.push({ kind: "freekick", minute, duration: 1600, side, label: "FREE KICK" });
        break;
      case "throw_in":
        beats.push({ kind: "throwin", minute, duration: 1100, side, label: "THROW IN" });
        break;
      case "save":
        beats.push({ kind: "save", minute, duration: 1300, side, label: "SAVE", player: ev.player });
        break;
      case "shot_on_target":
        beats.push({ kind: "shot", minute, duration: 1200, side, label: "SHOT", player: ev.player });
        break;
      default:
        break;
    }
  }

  if (lastMinute <= 45) {
    beats.push({ kind: "halftime", minute: 45, duration: 2400, label: "HALF TIME" });
  }
  beats.push({ kind: "fulltime", minute: 90, duration: 3000, label: "FULL TIME" });

  return beats;
}

/**
 * Pick the next possession target for the animation loop.
 * Biased toward the team that has the ball and toward attacking players.
 */
export function pickPossessionTarget(players, side, rng) {
  const pool = players.filter((p) => p.side === side && p.position !== "GK");
  if (pool.length === 0) return null;
  const weights = pool.map((p) => {
    const posW = p.position === "FWD" ? 3 : p.position === "MID" ? 2 : 1;
    return posW;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}
