/**
 * heroNow.js — what the You tab of a player career's match knows
 * (YouPanel.js): where he has been, who he's up against, what the manager
 * wants of him now, who has the armband and the set pieces, and what the match
 * is worth. Plain functions of a createHeroMatch (playercareer/pcMatch.js).
 */
import { leaderOf } from "../../engine/matchEvents";
import { PITCH_L, PITCH_W } from "../../engine/choreographer";
import { winPay } from "../../playercareer/pcContract";
import { ROLE_KIND } from "../../playercareer/pcData";
import { heroRating, minutesOf, ratingParts } from "../../playercareer/pcMatch";
import { diff } from "../../utils/difficulty";

const other = (s) => (s === "home" ? "away" : "home");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LIVE = ["1H", "2H", "ET1", "ET2"];

// ── Where he has been ────────────────────────────────────────────────────────
export const HEAT_COLS = 15, HEAT_ROWS = 10;
export const newHeat = () => ({ cells: new Array(HEAT_COLS * HEAT_ROWS).fill(0), n: 0, last: null });
/** He was at (x, y) for a while (`w`); dir: which way his side attacks. Kept as if they always attacked to the right. */
export function heatAt(heat, x, y, dir, w = 1) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return heat;
  const u = clamp((dir > 0 ? x : PITCH_L - x) / PITCH_L, 0, 1) * HEAT_COLS - 0.5, v = clamp((dir > 0 ? y : PITCH_W - y) / PITCH_W, 0, 1) * HEAT_ROWS - 0.5;
  const c0 = Math.round(u), r0 = Math.round(v);
  for (let c = c0 - 1; c <= c0 + 1; c++) for (let r = r0 - 1; r <= r0 + 1; r++) {
    if (c < 0 || r < 0 || c >= HEAT_COLS || r >= HEAT_ROWS) continue;
    heat.cells[r * HEAT_COLS + c] += w * Math.exp(-((c - u) ** 2 + (r - v) ** 2) * 0.9);
  }
  heat.n += w;
  return heat;
}
/** 0..1 for each cell. */
export function heatMap(heat) {
  const top = Math.max(...heat.cells, 1e-6);
  return heat.cells.map((v) => Math.sqrt(v / top));
}

// ── The man against him ──────────────────────────────────────────────────────
const FACES = {
  ST: ["CB"], CF: ["CB"], LW: ["RB", "RWB", "RM", "CB"], RW: ["LB", "LWB", "LM", "CB"], LM: ["RB", "RWB", "RM", "CB"], RM: ["LB", "LWB", "LM", "CB"],
  CAM: ["CDM", "CM", "CB"], CM: ["CM", "CDM", "CAM"], CDM: ["CAM", "CM", "CF"], LB: ["RW", "RM", "CAM", "ST"], LWB: ["RW", "RM", "RB", "ST"], RB: ["LW", "LM", "CAM", "ST"], RWB: ["LW", "LM", "LB", "ST"], CB: ["ST", "CF"], GK: ["ST", "CF", "LW"],
};
const GROUP = { ST: "DEF", W: "DEF", CAM: "MID", CM: "MID", CDM: "MID", FB: "FWD", CB: "FWD", GK: "FWD" };
/** Who he meets most: the other side's man for his position (the best of them if there are two). */
export function directRival(m, role) {
  const h = m.hero, me = m[h.side].onPitch.find((p) => p.id === h.id), them = m[other(h.side)].onPitch, mine = String(me?.role || role || "").replace(/^[LR](?=C|DM|AM|S$)/, "").replace(/^S$/, "ST");
  const best = (l) => [...l].sort((a, b) => (b.overall || 0) - (a.overall || 0))[0] || null;
  const short = (p) => String(p.role || "").replace(/^[LR](?=C|DM|AM|S$)/, "").replace(/^S$/, "ST");
  for (const r of FACES[mine] || []) {
    const p = best(them.filter((q) => short(q) === r));
    if (p) return p;
  }
  return best(them.filter((p) => p.position === GROUP[h.kind])) || best(them.filter((p) => p.position !== "GK"));
}
/** What a player has done so far, from the match's events: [[label, number]], only what isn't nought. */
export function didSoFar(m, id) {
  const n = (f) => m.events.filter(f).length, by = (...t) => n((e) => t.includes(e.type) && e.playerId === id);
  return [
    ["goals", by("goal")], ["assists", n((e) => e.type === "goal" && e.assistId === id)], ["shots", by("shot_on_target", "shot_off_target", "goal")], ["saves", by("save")],
    ["men beaten", by("dribble", "successful_dribble")], ["balls won", by("tackle_won", "interception")], ["fouls", by("foul")],
  ].filter(([, v]) => v > 0);
}
/** What to make of him, in a line. */
export function rivalWord(m, me, him) {
  if (!me || !him) return "";
  const s = m[other(m.hero.side)], legs = s.fitness[him.id] ?? 100, k = m.hero.kind, quick = (me.pace || 60) - (him.pace || 60);
  if (s.yellows[him.id]) return "He's on a yellow. He can't afford another foul.";
  if (legs < 58) return "His legs have gone. Run at him.";
  if (k === "GK") return "The one to watch: he gets most of their shots.";
  if (["CB", "FB", "CDM"].includes(k)) return quick < -8 ? "He's quicker than you. Don't let him turn." : quick > 8 ? "You have the pace on him. Step up early." : "Nothing in it for pace. Stay on your feet.";
  return quick > 8 ? "You're quicker. Get him turning." : quick < -8 ? "He'll catch you in a race. Play it early." : "Nothing in it for pace. Move him before you go.";
}

// ── The manager ──────────────────────────────────────────────────────────────
const WANTS = {
  ST: { level: "Play on the last man's shoulder and hit the target when it comes.", behind: "Stay high. Everything goes forward to you now.", ahead: "You're the first defender now. Keep their centre-halves busy." },
  W: { level: "Take your full-back on and get it into the box.", behind: "Every time you get it, go at him.", ahead: "Help your full-back first, then break." },
  CAM: { level: "Find the space between their lines and turn.", behind: "Get into the box as well. We need numbers there.", ahead: "Keep the ball. Make them run after it." },
  CM: { level: "Keep it moving, and win the second balls.", behind: "Get it forward quicker. Take a risk.", ahead: "Slow it down. Nothing silly in the middle." },
  CDM: { level: "Sit in front of the back four and break it up.", behind: "Win it higher up the pitch.", ahead: "Don't get pulled out. Protect the middle." },
  FB: { level: "Nothing down your side, then support the winger.", behind: "Push on. We need crosses.", ahead: "Stay home now. Nobody gets round you." },
  CB: { level: "Stay tight to him and keep the line.", behind: "Step up with the ball if nobody comes to you.", ahead: "Head it, kick it, clear it." },
  GK: { level: "Command your box, and be quick off your line.", behind: "Get it out fast. No time to waste.", ahead: "Take your time with everything." },
};
/** { mood: good | ok | bad, thinks, wants } right now. trust: what he thinks of him anyway, 0..100. */
export function managerNow(m, { trust = 50, up = false, minute = m.minute } = {}) {
  const h = m.hero, d = m.score[h.side] - m.score[other(h.side)], legs = m[h.side].fitness[h.id] ?? 100, r = heroRating(m), late = minute >= 65;
  if (h.stats.red) return { mood: "bad", thinks: "Furious. Ten men because of you.", wants: "Go in and wait in the dressing room." };
  if (h.offAt != null) return h.hurt ? { mood: "ok", thinks: "Worried about the injury more than the match.", wants: "Let the physio look at it." } : { mood: r >= 7 ? "good" : r >= 6 ? "ok" : "bad", thinks: r >= 7 ? "Pleased. That was a good shift." : r >= 6 ? "You did your job. Fresh legs now." : "It wasn't your day. He'll want a word in the week.", wants: "Coat on, and get behind the lads." };
  if (h.onAt == null) {
    if (h.day.slot !== "bench") return { mood: "ok", thinks: h.day.why || "You're not in the squad today.", wants: "Watch the man in your place. Learn something." };
    const soon = h.planned != null && minute >= h.planned - 8;
    return {
      mood: trust >= 60 ? "good" : trust >= 40 ? "ok" : "bad",
      thinks: soon ? "He keeps looking down the bench at you." : trust >= 60 ? "He trusts you. You'll be the first one he turns to." : trust >= 40 ? "He hasn't decided who to turn to yet." : "You have to win him round. Be ready when he asks.",
      wants: soon ? "Get warm, and get your shirt on." : up ? "Get along the line and keep loose." : d < 0 && late ? "Stay ready. We'll need something from you." : "Sit tight, watch the game, stay ready.",
    };
  }
  const k = WANTS[h.kind] || WANTS.CM;
  return {
    mood: r >= 7.2 ? "good" : r >= 6 ? "ok" : "bad",
    thinks: r >= 8 ? "Delighted. You're running this match." : r >= 7.2 ? "Pleased with you. Keep doing it." : r >= 6.5 ? "Happy enough. He knows there's more in you." : r >= 6 ? "Waiting for you to get into the game." : legs < 60 ? "He's asked who's warm." : "Not happy. He wants to see a reaction.",
    wants: legs < 52 && h.kind !== "GK" ? "Pick your runs. Don't chase lost causes." : d < 0 && (late || d < -1) ? k.behind : d > 0 && late ? k.ahead : k.level,
  };
}

// ── Armband and set pieces ───────────────────────────────────────────────────
/** [{ id, label, icon, who, me }] for his side as it stands. */
export function dutyList(m) {
  const h = m.hero, s = m[h.side], out = s.onPitch.filter((p) => p.position !== "GK"), hero = h.on ? s.onPitch.find((p) => p.id === h.id) : null;
  const row = (id, label, icon, p) => ({ id, label, icon, who: p?.name || "Nobody", me: !!p && p.id === h.id });
  return [
    row("captain", "Captain", "ribbon", leaderOf(s.onPitch, s.captain)),
    row("pens", "Penalties", "disc", (h.duties.pens && hero) || leaderOf(out, s.penaltyTaker)),
    row("fks", "Free kicks", "locate", (h.duties.fks && hero) || leaderOf(out, s.freeKickTaker)),
    row("corners", "Corners", "flag", (h.duties.corners && hero) || leaderOf(out, s.cornerTaker)),
  ];
}

// ── What it's worth ──────────────────────────────────────────────────────────
/** The bonuses in his contract as they stand (what playercareer/pcReducer.js pays at the end): [{ id, label, each, got, open }] */
export function bonusesNow(m, state, nation = false) {
  const h = m.hero, c = state?.pc?.contract, k = diff(state, "income");
  if (!c || nation) return [];
  const played = h.onAt != null, st = h.stats, them = m.score[other(h.side)], us = m.score[h.side], pay = (v) => Math.round((v || 0) * k);
  return [
    { id: "app", label: "For playing", each: pay(c.appBonus), got: played ? pay(c.appBonus) : 0, open: !played },
    { id: "goal", label: "A goal", each: pay(c.goalBonus), got: st.goals * pay(c.goalBonus), n: st.goals },
    { id: "assist", label: "An assist", each: pay(c.assistBonus), got: st.assists * pay(c.assistBonus), n: st.assists },
    { id: "clean", label: "A clean sheet", note: "60 minutes or more", each: pay(c.cleanBonus), got: 0, open: them === 0, lost: them > 0 },
    { id: "win", label: "A win", each: pay(winPay(c)), got: 0, open: us > them },
    { id: "motm", label: "Man of the match", each: pay(c.motmBonus), got: 0, open: played },
  ].filter((b) => b.each > 0);
}

// ── His rating ───────────────────────────────────────────────────────────────
/** What moved it from 6.2: [{ label, v }], the biggest first; what makes no difference is left out. */
export function ratingMoves(m) {
  const p = ratingParts(m), h = m.hero;
  if (!p) return [];
  const best = (h.history || []).filter((x) => Math.abs(x.points || 0) >= 0.05), seen = best.reduce((t, x) => t + x.points, 0), us = m.score[h.side], them = m.score[other(h.side)];
  const by = {};
  best.forEach((x) => (by[x.title] = (by[x.title] || 0) + x.points));
  const list = [
    ...Object.entries(by).map(([label, v]) => ({ label: label.replace(/!+$/, ""), v })),
    { label: "The simple things", v: p.simple + p.moments - seen },
    { label: us > them ? "Winning" : "Losing", v: p.score },
    { label: p.back > 0 ? "Nothing conceded" : "Goals conceded", v: p.back },
    { label: p.level > 0 ? "Better than their side" : "A stronger side", v: p.level },
  ].map((x) => ({ ...x, raw: x.v * 10, v: Math.round(x.v * 10) }));
  // (in tenths, and together they come to the rating that's shown)
  for (let i = 0, d = Math.round((heroRating(m) - p.start) * 10) - list.reduce((t, x) => t + x.v, 0); d && i < list.length; i++, d -= Math.sign(d)) {
    const s = Math.sign(d), x = list.reduce((a, b) => ((b.raw - b.v) * s > (a.raw - a.v) * s ? b : a));
    x.v += s;
  }
  return list.map(({ label, v }) => ({ label, v: v / 10 })).filter((x) => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}

/** Is it time for him to warm up? Before he's due on, and with the others now and then. */
export function warmingUp(m, minute, period) {
  const h = m.hero;
  if (h.on || h.offAt != null || h.day.slot !== "bench" || !LIVE.includes(period)) return false;
  if (h.planned != null && minute >= h.planned - 8) return true;
  return minute < 84 && minute % 24 >= 13 && minute % 24 < 19;
}
export { minutesOf };
export const kindOfRole = (role) => ROLE_KIND[role] || "CM";
/** What each of his moments was (engine/arcade.js kinds). */
export const MOMENT = {
  through: "Through on goal", box: "Ball in the box", cross: "Cross coming in", counter: "On the break", create: "On the ball", press: "Closing down", wing: "Out wide", defend: "Defending", keeper: "Shot to stop", keeperOne: "One against one",
  keeperPen: "Penalty to stop", penalty: "Penalty", freekick: "Free kick", corner: "Your corner", cornerIn: "Corner coming in", pass: "A simple ball", shootout: "Shootout",
};
