/**
 * cast.js — everyone at a match in 3D: turns the positions engine/playback.js
 * works out into bodies that run, kick, dive and celebrate, with the ball,
 * the officials, the benches and the marks their boots leave.
 *
 * No GL here except through the engine it is given (figure.js draws bodies,
 * weather.js keeps the footprints), so it can be stepped headlessly.
 *
 * Match coordinates (x 0..105, y 0..68) → world: x − 52.5, z = y − 34.
 */
import * as SH from "./shaders";
import { Program } from "./program";
import { BANDS, EARRINGS, faceTraits, GLASSES, GLOVES, TAPES } from "../face/traits";
import { nextKick } from "../../engine/playback";
import { ACTS, crownOf, Figures, handOf, jointsOf, KICK_AT, kitPaint, mixP, POSES, rgb01, zero } from "./figure";
import { Flow, resolve, stride } from "./rig";
import { SceneProps } from "./props";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const wx = (x) => x - 52.5, wz = (y) => y - 34;
const BOOTS = ["#F2F4F5", "#15181C", "#E8432E", "#F5D320", "#29B6D8", "#9BE22D", "#E83E8C", "#2C4BD8"].map((c) => rgb01(c));
const ORANGE = [1, 0.36, 0.06], WHITE = [0.94, 0.94, 0.93];
/** A substitute's round along the touchline: metres out from his own dugout, how fast, what he does and for how long. */
const WARM = [
  { x: 7, v: 3, act: null }, { x: 19, v: 3.3, act: "highknees", on: true }, { x: 8, v: 3.3, act: "heels", on: true }, { x: 8, v: 2, act: "quad", s: 3.4 }, { x: 8, v: 2, act: "twist", s: 3.2 },
  { x: 20, v: 5.8, act: null }, { x: 20, v: 2, act: "toes", s: 3 }, { x: 20, v: 2, act: "lunge", s: 3.2 }, { x: 9, v: 3.6, act: null }, { x: 9, v: 2, act: "circles", s: 3 },
];
const LINE_Z = 36.1; // between the touchline and the technical area
const DUR = { poke: 0.5, throwin: 0.75 };
// Seconds from the grass to his feet: from a dive or his side, out of a slide, off his back
const GETUP = { side: 0.62, slide: 0.42, back: 0.95 };

// Beards as the shader knows them (shaders.js BODY_FS)
const BEARD_CODE = { stubble: 1, heavyStubble: 1, moustache: 3, handlebar: 3, pencil: 3, horseshoe: 4, goatee: 4, vandyke: 4, balbo: 4, soulpatch: 4, mutton: 5 };
/** What somebody chose to wear and how (face/traits.js): { wear, worn, beardTone } for figure.js. */
function chosenLook(t) {
  const band = t.headband ? BANDS[t.band || 1] : null, ear = t.earring ? rgb01(EARRINGS[t.ring || 1][1]) : null, tape = TAPES[t.tape || 0], big = ["afro", "shortAfro"].includes(t.mesh);
  const worn = [
    band && [big ? "bandBig" : band[2] ? "bandThin" : "band", rgb01(band[1] || t.shirt)],
    t.glasses && ["glasses", rgb01(GLASSES[t.glasses][1]), 1], t.glasses && ["lens", [0.5, 0.63, 0.7], 1], t.strip && ["strip", [0.94, 0.9, 0.84], 1],
    ear && t.ringSide !== 0 && ["earL", ear, 1], ear && (t.ringSide === 0 || t.ringSide === 2) && ["earR", ear, 1],
  ].filter(Boolean);
  const ink = [0, 1, 2, 3, 4, 7][t.ink || 0], glove = t.gloves ? rgb01(GLOVES[t.gloves][1]) : null;
  return {
    worn: worn.length ? worn : undefined, beardTone: t.beardTone ? rgb01(t.beardTone) : undefined,
    wear: { socks: t.socks || 0, sleeves: [0, 4, 3, 1, 2][t.sleeves || 0], tape: tape[2] ? (tape[2].includes("l") ? 1 : 0) + (tape[2].includes("r") ? 2 : 0) : 0, ink, glove: glove ? [...glove, 1] : [0, 0, 0, 0], tapeTone: rgb01(tape[1]) },
  };
}
/** What a player's body looks like: the same face as the portrait (face/traits.js). */
export function bodyLook(id, player) {
  const t = faceTraits(id);
  const cm = Number(player?.height || player?.heightCm) || 0;
  if (t.chosen) {
    const tall = t.height || cm, boot = t.boots || player?.bootColor;
    return {
      skin: rgb01(t.tone), hair: rgb01(t.hairTone), hairKind: t.mesh, beard: t.beardStyle ? BEARD_CODE[t.beardStyle] || 2 : t.shadow ? 1 : 0, boot: boot ? rgb01(boot) : BOOTS[(t.hash >>> 9) % BOOTS.length],
      size: tall ? tall / 181 : 1, wide: 0.95 + t.build * 0.13, seed: t.hash % 97, crown: crownOf(t) || undefined, ...chosenLook(t),
    };
  }
  const own = player?.bootColor ? { boot: rgb01(player.bootColor) } : null; // (a player career's boots: his own pair)
  return {
    skin: rgb01(t.tone), hair: rgb01(t.hairTone), hairKind: t.mesh, beard: t.beardStyle ? (t.beardStyle === "stubble" ? 1 : 2) : t.shadow ? 1 : 0,
    boot: BOOTS[(t.hash >>> 9) % BOOTS.length], size: cm > 140 && cm < 220 ? cm / 181 : 0.965 + ((t.hash >>> 13) % 100) / 1100, wide: 0.95 + t.build * 0.13, seed: t.hash % 97, ...own,
  };
}

const paintOf = (shirt, trim, shorts, socks, o = {}) => ({ ...kitPaint({ primary: shirt, secondary: trim, shorts: { color: shorts, trim }, socks: { color: socks, trim } }), ...o });
const REF_PAINT = paintOf("#15171A", "#E9C46A", "#15171A", "#15171A");
const STEWARD = paintOf("#E8F02A", "#E8F02A", "#20262C", "#20262C", { long: 1 });
const COACH = paintOf("#1B2028", "#1B2028", "#1B2028", "#1B2028", { long: 1 });
const MEDIC = paintOf("#2FA56B", "#FFFFFF", "#1D2A24", "#1D2A24", { long: 1 });

class Person {
  constructor(id, look, paint, number) {
    Object.assign(this, { id, look, number, x: 0, z: 0, yaw: 0, v: 0, ph: (look.seed || 0) / 97, act: null, mud: 0, fresh: true, p: zero(), falls: 0, flow: new Flow(), tip: [0, 0], eyes: [0, 0] });
    this.f = { m: new Float32Array(264), paint, skin: look.skin, hair: look.hair, hairKind: look.hairKind, beard: look.beard, boot: look.boot, number, mud: 0, wear: look.wear, worn: look.worn, beardTone: look.beardTone, crown: look.crown };
  }
  /** He does this now (`key`: what it is; a new one flows out of the last). half: seconds for half the difference to go. */
  does(pose, key, dt, half) {
    const f = this.flow;
    // (moved by somebody else meanwhile: on from where he is)
    if (this.p !== f.now) { f.fresh = false; resolve(this.p, f.now); f.key = null; }
    this.p = f.step(pose, key, dt, half);
  }
  /** Joints from the current pose. */
  place() {
    this.f.m.set(jointsOf(this.p, this.x, this.y || 0, this.z, this.yaw, this.look.size, this.look.wide));
    this.f.mud = this.mud;
  }
}

export class Cast {
  /** kits: { homeKit, awayKit, homeColor, awayColor } */
  constructor(engine, kits = {}) {
    this.e = engine;
    this.people = new Map();
    this.fig = engine.gl ? new Figures(engine) : { list: [], depth() {}, draw() {}, destroy() {} };
    this.ball = { x: 0, y: 0.11, z: 0, spin: [1, 0, 0, 0, 1, 0, 0, 0, 1], off: [0, 0], lift: 0 };
    this.time = 0;
    this.reach = 34;
    this.at = [0, 0, 0];
    this.crowd = [0.15, 0.15]; // how lively each side's fans are
    this.setKits(kits);
    this.extras = [];
    if (engine.gl) {
      this.makeBall();
      this.props = new SceneProps(engine);
    }
  }
  setKits(k) {
    const side = (kit, color, keeper) => (kit ? kitPaint(kit, { keeper }) : paintOf(color || "#C8102E", "#FFFFFF", keeper ? color : "#15181C", color || "#C8102E", { gloves: keeper ? 1 : 0 }));
    const gk = (color) => (/^#f|^#e/i.test(color || "") ? "#2EC4B6" : "#FFD23F");
    this.paints = {
      home: side(k.homeKit?.outfield, k.homeColor), homeGk: side(k.homeKit?.keeper, gk(k.homeColor), true),
      away: side(k.awayKit?.outfield, k.awayColor), awayGk: side(k.awayKit?.keeper, gk(k.awayColor), true),
    };
    this.colors = { home: k.homeColor || k.homeKit?.outfield?.primary || "#C8102E", away: k.awayColor || k.awayKit?.outfield?.primary || "#2A6FDB" };
    this.people.clear();
    this.bench = null;
  }

  // ── The people round the edge ───────────────────────────────────────────────
  /** Substitutes, managers, assistants and stewards: they hardly move, so most are posed once. */
  sideline(ctx) {
    const mate = this.mate; // your own player (player career) while he isn't on the pitch: { id, side, player, up }
    const sig = `${Object.values(ctx?.onPitch || {}).flat().map((p) => p.id).sort().join()}|${mate?.id ?? ""}`, before = this.bench?.find((q) => q.mate);
    if (this.bench && this.benchSig === sig) return;
    this.benchSig = sig;
    const on = new Set(Object.values(ctx?.onPitch || {}).flat().map((p) => p.id));
    const used = new Set(on);
    this.bench = [];
    const n = this.e.low ? 4 : 7;
    ["home", "away"].forEach((side) => {
      const x0 = side === "home" ? -13.5 : 13.5;
      const mine = mate?.side === side && !used.has(mate.id) ? mate : null;
      const subs = (ctx?.bench?.[side] || []).filter((p) => !used.has(p.id) && p.id !== mine?.id).slice(0, n);
      // (he always has a seat in the front row, taken off or not)
      if (mine) subs.splice(1, 0, mine.player || { id: mine.id }), (subs.length = Math.min(subs.length, n));
      while (subs.length < n) subs.push({ id: `${side}-sub-${subs.length}` });
      const bib = paintOf(this.colors[side], "#FFFFFF", "#1B2028", "#1B2028", { long: 1 });
      subs.forEach((p, i) => {
        const q = new Person(p.id, bodyLook(p.id, p), bib, null);
        const r = i >= 5 ? 1 : 0, u = -4.05 + [0, 2, 4, 5, 7, 1, 3][i] * 1.02; // (which of the dugout's nine seats: pitch.js)
        Object.assign(q, { x: x0 - u, z: 39.02 + r * 0.85, y: 0.12 + r * 0.22, yaw: Math.PI, sits: true });
        if (mine && p.id === mine.id) {
          Object.assign(q, { mate: true, side, fresh: false, out: Math.sign(x0), seat: { x: q.x, y: q.y, z: q.z }, go: "sit", n: 0, since: 0 });
          // (somebody else came on: he's where he was)
          if (before && before.id === q.id) ["x", "y", "z", "yaw", "go", "n", "since", "sits", "p", "v", "ph"].forEach((k) => (q[k] = before[k]));
        }
        this.bench.push(q);
      });
      const boss = new Person(`${side}-boss`, { ...bodyLook(`${side}-boss-${this.colors[side]}`), size: 1 }, COACH, null);
      Object.assign(boss, { x: x0 + 1.5, z: 37.1, yaw: Math.PI, boss: side, home: x0 });
      this.bench.push(boss);
    });
    const S = this.e.low ? 4 : 10;
    for (let i = 0; i < S; i++) {
      const id = `steward-${i}`, q = new Person(id, { ...bodyLook(id), size: 0.99 }, STEWARD, null);
      Object.assign(q, { x: -44 + (88 * i) / (S - 1), z: -40.4, yaw: Math.PI, still: true });
      this.bench.push(q);
    }
    this.bench.forEach((q) => {
      if (!q.mate || q.go === "sit") q.p = q.sits ? POSES.sit(0, q.look.seed) : POSES.idle(0, q.look.seed);
      q.f.far = true;
      q.place();
    });
  }

  /** Your own player off the pitch: he sits and watches, feels the goals, and gets up to run and stretch along the line when it's time. */
  waits(q, party, t, dt, bx, bz, ball) {
    const { seat } = q, up = !!this.mate?.up;
    const walk = (x, z, v) => {
      const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), k = d > 0 ? Math.min(1, (v * t) / d) : 0;
      return { x: q.x + dx * k, z: q.z + dz * k, there: d < 0.05 };
    };
    q.since += t;
    const next = (go, n = 0) => Object.assign(q, { go, n, since: 0 });
    if (q.go === "sit") {
      if (up && !party) return next("out");
      const T = this.time, s = q.look.seed, own = party === q.side;
      let pose = POSES.sit(T, s);
      // His head follows the ball; when it's near a goal he sits forward, now and then he claps
      const to = clamp(turn(q.yaw, Math.atan2(bx - q.x, bz - q.z)), -1.05, 1.05), tense = Math.abs(bx) > 33 ? 1 : 0;
      q.look2 = (q.look2 || 0) + (to - (q.look2 || 0)) * Math.min(1, dt * 3);
      q.tense = (q.tense || 0) + (tense - (q.tense || 0)) * Math.min(1, dt * 1.6);
      pose = { ...pose, headY: q.look2, spine: pose.spine + q.tense * 0.42, head: -q.tense * 0.3, la: [0.45 + q.tense * 0.25, 0.1], ra: [0.45 + q.tense * 0.25, 0.1] };
      if (!q.tense && (T * 0.09 + s * 0.13) % 1 < 0.16) pose = { ...pose, la: POSES.clap(T).la, ra: POSES.clap(T).ra, lf: POSES.clap(T).lf, rf: POSES.clap(T).rf };
      if (party && !own) pose = { ...pose, headY: 0, spine: 0.72, head: 0.5, la: [1.5, -0.1], ra: [1.5, -0.1], lf: 2.15, rf: 2.15 };
      if (own) pose = POSES.celebrate(T, s % 3);
      // (on his feet he's a step in front of his seat)
      const z = seat.z - (own ? 0.75 : 0);
      q.z += (z - q.z) * Math.min(1, dt * 5);
      q.y = own ? Math.max(0.02, q.y - dt * 0.3) : Math.min(seat.y, q.y + dt * 0.3);
      if (t > 0) q.p = mixP(q.p, pose, 1 - Math.exp(-dt * (party ? 7 : 5)));
      q.place();
      return undefined;
    }
    q.sits = false;
    let w = { x: q.x, z: q.z }, does = null;
    if (q.go === "out") {
      w = walk(seat.x, LINE_Z, 1.9);
      if (w.there) next("warm");
    } else if (q.go === "warm") {
      const k = WARM[q.n % WARM.length], x = q.out * (13.5 + k.x);
      w = walk(x, LINE_Z, k.v);
      does = k.act ? { act: k.act, on: !!k.on, face: k.on ? null : { x: x + 52.5, y: 34 }, n: q.n, since: q.since } : null;
      if (w.there && (!k.s || q.since > k.s)) up || k.s ? next("warm", q.n + 1) : next("in");
      if (!up && !k.s) next("in");
    } else if (q.go === "in") {
      if (up) return next("warm");
      w = walk(seat.x, LINE_Z, 2.6);
      if (w.there) next("down");
    } else {
      w = walk(seat.x, seat.z, 1.5);
      if (w.there) {
        q.sits = true;
        q.yaw = Math.PI;
        next("sit");
      }
    }
    this.move(q, w.x, w.z, false, t, dt, bx, bz, ball, { does: does || undefined, party: party && q.go === "warm" ? party : null });
    return undefined;
  }
  /** Somebody by id, on the pitch or on the bench, if he's to be seen just now. */
  whereIs(id) {
    const p = this.people.get(id), l = this.shown || [];
    return p && l.includes(p) ? p : l.find((q) => q.id === id) || null;
  }
  /** How high the top of somebody's head is, however he's sitting or standing. */
  headOf(p) {
    const m = p.f.m;
    return m[29] * 1.82 + m[31];
  }

  person(id, player, side) {
    let p = this.people.get(id);
    const gk = player?.position === "GK";
    if (!p) {
      const n = Number(player?.jerseyNumber);
      p = new Person(id, bodyLook(id, player), this.paints[side + (gk ? "Gk" : "")], n > 0 && n < 100 ? n : null);
      p.side = side;
      p.gk = gk;
      this.people.set(id, p);
    }
    return p;
  }
  official(id, paint, prop) {
    let p = this.people.get(id);
    if (!p) {
      p = new Person(id, { ...bodyLook(id), size: 1, boot: BOOTS[1] }, paint, null);
      p.official = true;
      if (prop) {
        p.f.prop = prop;
        p.f.propColor = prop === 2 ? rgb01("#F2A81D") : rgb01("#C62F2F");
      }
      this.people.set(id, p);
    }
    return p;
  }

  /**
   * One step. S = the refs of engine/playback.js; dt = seconds on the wall;
   * pace = how much faster than life the match is being played (0 = paused).
   */
  step(S, dt, pace) {
    const ctx = S.ctxRef.current;
    if (!ctx) return;
    const t = dt * pace; // seconds of play
    this.time += dt * Math.min(1.6, Math.max(pace, pace ? 0.6 : 0));
    this.sideline(ctx);
    const st = (this.stage = S.stageRef?.current || null);
    const pl = S.playRef.current, frame = pl?.script?.frames?.[pl.idx] || null, ov = S.ovRef.current;
    if (frame?.goalFor) this.happy = frame.goalFor;
    if (frame?.cue?.pens === "end" && frame.cue.side) this.happy = frame.cue.side;
    // (for a trophy they wait for the lift)
    const party = st ? (st.kind === "trophy" && st.confetti == null ? null : st.party) : frame?.mode === "celebrate" ? this.happy || "home" : null;
    ["home", "away"].forEach((k, i) => (this.crowd[i] = party === k ? Math.min(1, this.crowd[i] + dt * 4) : Math.max(0.12, this.crowd[i] - dt * 0.35)));
    const b = S.ballRef.current, bx = wx(b.x), bz = wz(b.y);
    this.touches(S, frame);
    // His leg goes back before the ball goes: whoever is about to play it
    const nk = pace ? nextKick(S) : null, np = nk && this.people.get(nk.id);
    if (np && !np.fresh && !np.down && !np.hands && nk.in < KICK_AT[nk.hard ? "shot" : "pass"] * 0.9 && (!np.act || np.act.type === "kick") && (b.z || 0) < 0.8) {
      if (!np.act || np.act.t > 0.25) np.act = this.kick(np, bx, bz, nk.hard, -nk.in);
      np.act.wait = 0.4;
    }

    const list = [];
    const seen = new Set();
    const put = (id, player, side) => {
      const pos = S.posRef.current[id];
      if (!pos || seen.has(id) || S.hiddenRef.current.has(id)) return;
      seen.add(id);
      const p = this.person(id, player, side);
      this.move(p, wx(pos.x), wz(pos.y), !!pos.down, t, dt, bx, bz, b, { dive: pos.dive, tackle: pos.tackle, watch: pos.watch, aims: pos.aims, party, holder: S.holderRef.current, frame, does: st?.who[id] });
      if (this.inTunnel(p)) return;
      list.push(p);
    };
    ctx.onPitch.home.forEach((p) => put(p.id, p, "home"));
    ctx.onPitch.away.forEach((p) => put(p.id, p, "away"));
    S.ghostRef.current.forEach((g) => ctx.roster?.[g.id] && put(g.id, ctx.roster[g.id], g.side));

    // The referee, and an assistant on each line level with the last defender but one (nobody at training: S.yard)
    const yard = !!S.yard;
    const ref = this.official("__ref", REF_PAINT), r = S.refPos.current;
    if (ov.card && !ref.card) ref.act = { type: "signal", t: 0, dur: 2.2 };
    ref.card = ov.card;
    ref.f.prop = ov.card ? 1 : 0;
    if (ov.card) ref.f.propColor = ov.card.color === "red" ? [0.85, 0.05, 0.06] : [0.98, 0.80, 0.05];
    this.move(ref, wx(r.x), wz(r.y), false, t, dt, bx, bz, b, {});
    if (!yard && !this.inTunnel(ref)) list.push(ref);
    const xs = list.filter((p) => p.side && Math.abs(p.z) < 35).map((p) => p.x).sort((a, c) => a - c);
    (yard ? [] : [["__ar1", 1, 34.9], ["__ar2", -1, -34.9]]).forEach(([id, sg, z]) => {
      const a = this.official(id, REF_PAINT, 2);
      const line = sg > 0 ? Math.max(0, bx, xs[xs.length - 2] ?? 0) : Math.min(0, bx, xs[1] ?? 0);
      const want = clamp(line, -52, 52);
      if (a.fresh) a.gx = want;
      a.gx += clamp(want - a.gx, -7 * t, 7 * t);
      const up = ov.flag && Math.sign(wx(ov.flag.x) || 1) === sg;
      if (up && (!a.act || a.act.type !== "flag")) a.act = { type: "flag", t: 0, dur: 1.6 };
      this.move(a, a.gx, z, false, t, dt, bx, bz, b, {});
      list.push(a);
    });
    if (ov.medic) {
      const m = this.official("__medic", MEDIC, 3), to = [wx(ov.medic.x) + 0.7, wz(ov.medic.y) + 0.4];
      if (!m.out) Object.assign(m, { out: true, fresh: true, gx: to[0] * 0.5, gz: 37 });
      const d = Math.hypot(to[0] - m.gx, to[1] - m.gz), k = d > 0 ? Math.min(1, (6.5 * t) / d) : 0;
      m.gx += (to[0] - m.gx) * k;
      m.gz += (to[1] - m.gz) * k;
      m.kneels = d < 0.6;
      this.move(m, m.gx, m.gz, false, t, dt, to[0] - 0.7, to[1] - 0.4, b, {});
      list.push(m);
    } else if (this.people.has("__medic")) this.people.get("__medic").out = false;

    // The benches: only the managers and, now and then, a sub get up
    this.bench.forEach((q, i) => {
      if (q.mate) {
        if (seen.has(q.id)) return; // (coming on)
        this.waits(q, party, pace ? dt * clamp(pace, 1, 1.6) : 0, dt, bx, bz, b);
      } else if (q.boss) {
        const won = party === q.boss, x = q.home + 1.5 + Math.sin(this.time * 0.13 + q.look.seed) * 3.2;
        if (won && !q.act) q.act = { type: "celebrate", t: 0, dur: 2.5 };
        if (!q.act && ((this.time * 0.1 + q.look.seed) % 1) < dt * 0.1) q.act = { type: q.look.seed % 2 ? "signal" : "clap", t: 0, dur: 1.4 };
        // (between times he stands with his arms folded, or tells them about it)
        this.move(q, x, 37.1, false, dt, dt, bx, bz, b, { still: ["idle", "folded", "talk"][Math.floor(this.time * 0.07 + q.look.seed * 0.37) % 3] });
      } else if (party && q.sits && party === (q.x < 0 ? "home" : "away")) {
        q.p = mixP(q.p, POSES.celebrate(this.time, q.look.seed), 0.2);
        // (up in front of his seat, then back down on it)
        q.seat = q.seat || { y: q.y, z: q.z };
        q.y = 0.12;
        q.z = q.seat.z - 0.5;
        q.up = 40;
        q.place();
      } else if (q.up || (i + (this.beat = (this.beat || 0) + 1)) % (this.e.low ? 5 : 2) === 0) {
        q.p = mixP(q.p, q.sits ? POSES.sit(this.time, q.look.seed) : POSES.idle(this.time, q.look.seed), q.up ? 0.2 : 1);
        if (q.up && !party) q.up--;
        if (q.seat && !party) (q.y = q.seat.y), (q.z += (q.seat.z - q.z) * (q.up ? 0.2 : 1));
        q.place();
      }
      list.push(q);
    });
    this.moveBall(S, b, t, dt);
    this.fig.list = list.map((p) => p.f);
    this.shown = list;
    this.e.hop = this.crowd;
    this.props?.step(this, st);
  }
  /** Still in the tunnel, out of sight. */
  inTunnel(p) {
    const g = this.gate;
    return !!g && (p.x - wx(g.x)) * g.ox + (p.z - wz(g.y)) * g.oy > -0.35 && Math.abs((p.z - wz(g.y)) * g.ox - (p.x - wx(g.x)) * g.oy) < 4;
  }

  /** A swing at the ball. at: seconds from when his boot meets it (before: < 0). */
  kick(p, bx, bz, hard, at) {
    const s = Math.cos(p.yaw) * (bx - p.x) - Math.sin(p.yaw) * (bz - p.z);
    return { type: "kick", t: at, hard: !!hard, side: s > 0.07 && !p.cocked ? -1 : 1, n: (this.swings = (this.swings || 0) + 1) };
  }
  /** Touches of the ball since the last frame → swings of the leg, headers, throws. */
  touches(S, frame) {
    const log = S.logRef.current;
    if (!log) return;
    log.forEach((e) => {
      const p = this.people.get(e.pid);
      if (!p) return;
      if (e.type === "kick" || e.type === "late_kick") {
        const z = S.ballRef.current.z || 0;
        const line = e.ball && (e.ball.y < 0.8 || e.ball.y > 67.2) && e.ball.x > 1.5 && e.ball.x < 103.5;
        const type = e.setPiece && line ? "throwin" : z > 1.25 ? "header" : "kick";
        const b = S.ballRef.current, was = p.act?.type === "kick" && p.act.t <= 0 ? p.act : null;
        // (already on its way: straight on through the ball)
        if (type === "kick") p.act = was && was.t > -0.16 ? { ...was, t: Math.max(was.t, -0.03), wait: 0, hard: was.hard } : this.kick(p, wx(e.ball?.x ?? b.x), wz(e.ball?.y ?? b.y), e.frameKind === "shot", -0.07);
        else p.act = type === "header" ? { type, t: -0.09 } : { type, t: 0.4, dur: DUR[type] };
        p.hands = false;
      } else if (p.gk && e.type === "receive" && (e.held || frame?.shot || frame?.banner?.kind === "save" || S.ballRef.current.z > 0.4)) {
        p.hands = true;
      }
    });
    log.length = 0;
  }

  move(p, x, z, down, t, dt, bx, bz, ball, o) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (p.fresh || d > 5) {
      // put there (a kick-off, a highlight starting elsewhere)
      p.fresh = false;
      p.x = x; p.z = z; p.v = 0; p.act = null; p.down = false; p.hands = false;
      p.yaw = Math.atan2(bx - x, bz - z);
      p.p = POSES.idle(this.time, p.look.seed);
      p.tip = [0, 0];
      p.place();
      return;
    }
    const inst = t > 1e-5 ? d / t : 0;
    const v0 = p.v, yaw0 = p.yaw;
    if (t > 0) p.v += (Math.min(inst, 12) - p.v) * Math.min(1, t * 9);
    const way = d > 1e-4 ? Math.atan2(dx, dz) : p.yaw;
    // Running: face the way you go. Slow: watch the ball, stepping back if need be
    const look = Math.atan2(bx - x, bz - z);
    const lo = o.watch ? 3.6 : 1.8, hi = o.watch ? 4.6 : 2.7;
    p.runs = p.v > hi || (p.v > lo && p.runs);
    // (which way he goes is smoothed too: a step to the side isn't a turn)
    if (d > 1e-4) {
      const q = Math.min(1, (t || 0) * 12);
      p.wu = (p.wu || 0) + ((dx / d) * p.v - (p.wu || 0)) * q;
      p.wd = (p.wd || 0) + ((dz / d) * p.v - (p.wd || 0)) * q;
    }
    const course = Math.hypot(p.wu || 0, p.wd || 0) > 0.6 ? Math.atan2(p.wu, p.wd) : way;
    let want = p.runs ? course : Math.hypot(bx - x, bz - z) > 0.7 ? look : p.yaw;
    if (o.party && p.side) want = p.v > 1.2 ? way : z > 0 ? 0 : Math.PI;
    const does = o.does, doing = does?.act && ACTS[does.act] && (does.on || p.v < 1.3 || (p.doing === does.n && p.v < 2.4));
    if (does) {
      const f = does.face;
      want = f && (p.v < 1.5 || does.act === "flip") ? Math.atan2(wx(f.x) - x, wz(f.y) - z) : p.v > 0.8 ? way : f || Math.hypot(bx - x, bz - z) > 1.5 ? want : p.yaw;
      // (a kick is a single swing, at the start of its key)
      if (does.act === "kick" && p.doing !== does.n && does.since < 0.5) p.act = this.kick(p, bx, bz, true, -0.3);
      p.doing = does.act === "kick" || doing ? does.n : null;
    }
    // Up onto a board or a platform, and down again
    const lift = does?.h && Math.hypot(d, 0) < 0.4 ? does.h : 0;
    p.y = Math.abs(lift - (p.y || 0)) < 0.004 ? lift : (p.y || 0) + (lift - (p.y || 0)) * Math.min(1, dt * (lift ? 9 : 7));
    const diving = p.act?.type === "dive" || p.act?.type === "slide" || p.act?.type === "fall";
    // (through the ball, and after it as it goes)
    if (p.act?.type === "kick" && p.act.t > 0 && Math.hypot(bx - x, bz - z) > 0.6) want = p.yaw + clamp(turn(p.yaw, look), -0.8, 0.8);
    if (!diving && !down) p.yaw += turn(p.yaw, want) * Math.min(1, (t || 0) * (p.runs ? 9 : 5.5));

    // Down: a keeper's dive, a slide, or felled
    const D = o.dive;
    if (down && !p.down) {
      const sp = Math.max(p.v, inst);
      if (p.gk && D) {
        // He faces up the pitch and goes across: which way and how high engine/arcade.js knows
        p.yaw = Math.atan2(-Math.sign(x || 1), 0.0001);
        p.act = { type: "dive", t: 0, s: 0, dur: 1e9, held: 0, side: Math.sign(-Math.sin(p.yaw) * D.way) || 1, up: D.up };
        // Headlong he goes the way he's looking
        if (D.fwd) (p.yaw = yaw0 + turn(yaw0, Math.atan2(D.fwd[0], D.fwd[1])) * 0.5), (p.act.fwd = D.fwd);
      } else if (p.gk) {
        if (!ball || Math.hypot(bx, 1) > 0) p.yaw = Math.atan2(-Math.sign(x || 1), 0.0001 + (bz - z) * 0.02);
        const left = Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz;
        p.act = { type: "dive", t: 0, s: 0, dur: 1e9, held: 0, side: left >= 0 ? 1 : -1, up: clamp((ball?.z || 0) / 2.2, 0, 1) };
      } else {
        // Into a tackle he goes feet first, whatever his pace; anybody else on the grass was brought down
        const G = o.tackle?.slide ? o.tackle : null;
        if (G) p.yaw = Math.atan2(G.x, G.y);
        else if (sp > 1) p.yaw = way;
        // (the leg nearer the ball goes in)
        const s = Math.cos(p.yaw) * (bx - x) - Math.sin(p.yaw) * (bz - z);
        // (running, he goes headlong; standing, he's knocked off his feet, or goes down on his side)
        p.act = { type: G ? "slide" : "fall", how: sp > 2.6 ? "trip" : (p.falls + p.look.seed) % 2 ? "floored" : "felled", t: 0, s: 0, dur: 1e9, side: s > 0.05 ? -1 : 1 };
      }
      p.falls++;
    }
    if (!down && p.down && diving) {
      p.up = p.act.type === "slide" ? "slide" : p.act.how === "floored" ? "back" : "side";
      p.upSide = p.act.side;
      p.act = null;
      p.rise = GETUP[p.up];
    }
    // A leg stuck out for the ball, on his feet
    const G = o.tackle;
    if (G && !G.slide && !down && p.poked !== G.n) {
      p.poked = G.n;
      const s = Math.cos(p.yaw) * (bx - x) - Math.sin(p.yaw) * (bz - z);
      p.act = { type: "poke", t: 0, dur: DUR.poke, side: s > 0.05 ? -1 : 1 };
    }
    p.down = down;
    p.x = x;
    p.z = z;

    const T = this.time, s = p.look.seed;
    let pose, key = "go", half = 0.1;
    // Leaning into a turn, a burst of pace or a stop (the feet stay where they are)
    if (t > 0) {
      const f = clamp((p.v - v0) / t, -14, 14) * 0.02, l = clamp((turn(yaw0, p.yaw) / t) * p.v * 0.085, -0.34, 0.34), q = Math.min(1, t * 7);
      p.tip[0] += (clamp(f, -0.2, 0.15) - p.tip[0]) * q;
      p.tip[1] += (l - p.tip[1]) * q;
    }
    const near = Math.hypot(bx - x, bz - z);
    const gait = () => {
      const old = p.ph, v = p.v, off = v > 0.35 && !p.runs ? turn(p.yaw, course) : 0;
      const g = stride(v, off, old, T, s, o.still);
      p.ph = (old + d / g.stride) % 1;
      // a boot comes down as each leg swings through
      if (v > 0.4 && t > 0) [[0.06, 1], [0.56, -1]].forEach(([at, leg]) => {
        if (!((old < at && p.ph >= at) || (old > p.ph && (old < at || p.ph >= at)))) return;
        const c = Math.cos(p.yaw), n = Math.sin(p.yaw), w = 0.1 * leg, f = 0.12 + v * 0.02;
        this.e.fx?.print(x + c * w + n * f, z - n * w + c * f, p.yaw, 0.62 + Math.min(0.3, v * 0.04));
      });
      // His eyes are on the ball
      const to = turn(p.yaw, look), sees = !o.party && !does && near > 0.3 && Math.abs(to) < 2.2, q = Math.min(1, dt * 6);
      p.eyes[0] += ((sees ? clamp(to, -1.1, 1.1) * 0.85 : 0) - p.eyes[0]) * q;
      p.eyes[1] += ((sees ? clamp(Math.atan2(1.55 - (ball?.z || 0), near) * 0.75, -0.5, 0.42) : 0) - p.eyes[1]) * q;
      return { ...g, tip: p.tip, look: p.eyes };
    };
    if (p.act?.s != null) p.act.s = D?.t != null ? Math.max(p.act.s, D.t) : p.act.s + (t || 0); // (seconds of play since he went down)
    else if (p.act?.type === "kick") {
      // His foot waits for the ball, then goes through it
      const k = p.act;
      if (k.wait > 0) { k.wait -= t || 0; k.t = Math.min(k.t + (t || 0), -0.05); if (k.wait <= 0) p.act = null; } else k.t += t || 0;
      if (k.t > 0.26 + 0.36 * (1 - clamp(p.v / 5, 0, 1))) p.act = null;
    } else if (p.act?.type === "header") {
      p.act.t += t || 0;
      if (p.act.t > 0.48) p.act = null;
    } else if (p.act) {
      p.act.t += (t || 0) / p.act.dur;
      if (p.act.t >= 1) p.act = null;
    }
    const a = p.act;
    if (a?.type === "dive") {
      // (with the ball in his hands he curls up round it)
      a.held += clamp((o.holder === p.id ? 1 : 0) - a.held, -(t || 0) * 6, (t || 0) * 3.5);
      if (a.fwd) p.yaw += turn(p.yaw, Math.atan2(a.fwd[0], a.fwd[1])) * Math.min(1, (t || 0) * 22);
      const held = a.held * clamp((a.s - 0.45) / 0.4, 0, 1);
      pose = a.fwd ? POSES.plunge(a.s, held) : POSES.dive(a.s, a.side, a.up, held);
      key = `dive${p.falls}`; half = 0.035;
      if (t > 0 && a.s > 0.6 && d > 0.02) this.e.fx?.print(x, z, 0, 0.35, 1, 0.55);
    } else if (a?.type === "slide") {
      pose = POSES.slide(a.s, a.side);
      key = `slide${p.falls}`; half = 0.045;
      if (t > 0 && d > 0.05) this.e.fx?.print(x, z, 0, 0.3, 1, 0.34);
    } else if (a?.type === "fall") {
      // (once he's down he rolls onto his side and holds his shin)
      const how = a.how === "trip" && a.s > 1.05 ? "felled" : a.how;
      pose = how === "trip" ? POSES.trip(a.s, a.side) : how === "floored" ? POSES.floored(a.s, a.side) : POSES.felled(a.how === "trip" ? 0.75 + (a.s - 1.05) : a.s, a.side);
      key = `${how}${p.falls}`; half = a.how === "trip" && how === "felled" ? 0.2 : 0.055;
      if (p.v > 0.3 && t > 0) this.e.fx?.print(x, z, 0, 0.25, 1, 0.5);
    } else if (a) {
      const g = gait();
      if (a.type === "kick") { pose = POSES.kick(a.t, a.hard, a.side); key = `kick${a.n}`; half = a.t > -0.12 ? 0.035 : 0.07; }
      else if (a.type === "poke") { pose = mixP(g, POSES.poke(a.t, a.side), Math.min(1, a.t * 9, (1 - a.t) * 3.5)); half = 0.05; }
      else if (a.type === "header") { pose = POSES.header(a.t, 0.95); half = 0.05; }
      else if (a.type === "throwin") pose = POSES.throwin(a.t);
      else if (a.type === "signal") pose = POSES.signal(T);
      else if (a.type === "flag") pose = POSES.flag(T);
      else if (a.type === "clap") pose = ACTS.clap(g, T, s);
      else pose = POSES.celebrate(T, s);
      if (a.type !== "kick") key = a.type;
    } else if (p.kneels) { pose = POSES.kneel(); key = "kneel"; half = 0.12; }
    else if (D?.hop != null) {
      // Up for it with both hands
      pose = POSES.leap(D.t, D.hop);
      key = "leap"; half = 0.035;
    } else if (D?.small) {
      // a shot near enough to him: both hands to it
      const g = gait(), low = 1 - Math.min(1, D.up * 1.6), c = POSES.catch(Math.min(1, D.t / 0.5)), arms = { la: [1.75 - 1.0 * low, -0.15], ra: [1.75 - 1.0 * low, -0.15] };
      pose = mixP(g, low > 0.25 ? { ...c, ...arms, y: -0.34 * low, spine: 0.12 + 0.55 * low, lt: [1.15 * low, 0.16], rt: [1.0 * low, 0.14], ls: 1.5 * low + 0.2, rs: 1.6 * low + 0.2, lb: -0.2 * low, rb: 0.1 } : { ...g, ...arms, spine: 0.1, lf: c.lf, rf: c.rf }, Math.min(1, D.t / 0.12));
      key = "small"; half = 0.05;
    } else {
      o.ready = p.gk && near < 38 && !o.party && !does;
      pose = gait();
      key = `go${o.still || ""}`;
      // (a keeper is on his toes: knees bent, hands ready)
      if (o.ready && !p.hands) { const k = clamp(1 - p.v / 2.2, 0, 1); if (k > 0) pose = { ...mixP(pose, POSES.ready(T, s), k * 0.9), tip: p.tip, look: p.eyes }; }
      // (picking his spot: weight on the other foot, the leg already going back)
      p.cocked = clamp((p.cocked || 0) + (o.aims ? dt * 5 : -dt * 7), 0, 1);
      if (p.cocked > 0 && !doing) pose = { ...mixP(pose, POSES.kick(-0.2, 1, 1), 0.6 * p.cocked), tip: p.tip };
      if (doing) {
        pose.still = p.v < 0.6;
        const act = ACTS[does.act](pose, T, s, does.since);
        // (standing about in it he sees nothing but what he's doing)
        pose = act.look && act !== pose ? { ...act, look: null } : act;
        key = `act${does.act}`; half = pose.exact ? 0.04 : 0.1;
      } else if (o.party && p.side) {
        if (p.side === o.party) { pose = p.v > 1.4 ? { ...pose, la: [0.1, 1.45], ra: [0.1, 1.45], lf: 0.15, rf: 0.15, head: -0.3 } : POSES.celebrate(T, s); key = p.v > 1.4 ? "wheel" : "cheer"; }
        else if (p.v < 1.6) { pose = POSES.dejected(T, s); key = "down"; }
        half = 0.14;
      } else if (p.hands) {
        if (o.holder !== p.id) p.hands = false;
        pose = { ...pose, la: [0.95, -0.17], ra: [0.95, -0.17], lf: 1.0, rf: 1.0 };
        key = "hands"; half = 0.08;
      }
    }
    if (p.rise > 0) {
      // Up on a knee, then on his feet; a keeper brings the ball up with him
      if (t > 0) p.rise -= Math.max(dt * 0.5, t);
      const q = 1 - clamp(p.rise / GETUP[p.up || "side"], 0, 1), up = p.up === "slide" ? POSES.slideUp(q * 0.4, p.upSide) : p.up === "back" ? POSES.rise(q * 1.35, p.upSide) : POSES.getup(q), stand = clamp((q - 0.72) / 0.28 + (p.v > 2.5 ? q * q : 0), 0, 1);
      const arms = p.hands ? { la: [0.95, -0.17], ra: [0.95, -0.17], lf: 1.2, rf: 1.2 } : null;
      pose = stand < 1 ? mixP(arms ? { ...up, ...arms } : up, pose, stand * stand * (3 - 2 * stand)) : pose;
      if (stand < 1) { key = `up${p.falls}`; half = 0.06; }
    }
    if (t > 0 || !p.p) p.does(pose, key, dt * clamp(t / Math.max(dt, 1e-4), 1, 3), half);
    // Wet grass and snow leave their mark on a kit
    const wet = this.e.fx ? Math.max(this.e.fx.wet * 0.9, 0.1) : 0;
    if (t > 0) p.mud = Math.min(0.9, p.mud + (down ? 0.05 * wet * t * 10 : 0.0012 * wet * d));
    p.place();
  }

  moveBall(S, b, t, dt) {
    const B = this.ball, bx = wx(b.x), bz = wz(b.y);
    const R = 0.115;
    const h = S.holderRef.current && this.people.get(S.holderRef.current);
    let ox = 0, oz = 0, lift = 0, grip = false;
    const carrier = this.stage?.held != null && this.people.get(this.stage.held);
    if (carrier && (b.z || 0) > 0.4) {
      // under his arm
      const q = handOf(carrier.f.m, -1);
      ox = q[0] - bx - Math.cos(carrier.yaw) * 0.06; oz = q[2] - bz + Math.sin(carrier.yaw) * 0.06; lift = q[1] - R - (b.z || 0) + 0.08;
    } else if (h && h.gk && (h.down || h.rise > 0) && Math.hypot(h.x - bx, h.z - bz) < 2.2) {
      // Caught: it's between his gloves, wherever they are
      const l = handOf(h.f.m, 1), r = handOf(h.f.m, -1);
      ox = (l[0] + r[0]) / 2 - bx; oz = (l[2] + r[2]) / 2 - bz; lift = Math.max(0, (l[1] + r[1]) / 2 - R) - (b.z || 0);
      grip = true;
    } else if (h && (b.z || 0) < 0.35 && Math.hypot(h.x - bx, h.z - bz) < 1.2 && !h.down) {
      const f = h.hands ? 0.34 : 0.34 + 0.2 * Math.min(1, h.v / 5) * (0.5 + 0.5 * Math.sin(h.ph * TAU * 2));
      // (on the run the ball is played ahead of him, touch by touch, by engine/playback.js)
      const near = h.hands ? 1 : 1 - clamp((h.v - 1.4) / 1.6, 0, 1);
      ox = (h.x + Math.sin(h.yaw) * f - bx) * near;
      oz = (h.z + Math.cos(h.yaw) * f - bz) * near;
      lift = h.hands ? 1.02 : 0;
    }
    const k = 1 - Math.exp(-dt * (grip ? 32 : 14));
    B.off[0] += (ox - B.off[0]) * k;
    B.off[1] += (oz - B.off[1]) * k;
    B.lift += (lift - B.lift) * k;
    const x = bx + B.off[0], z = bz + B.off[1], y = R + (b.z || 0) + B.lift;
    const dx = x - B.x, dz = z - B.z, d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < 6 && t > 0) {
      // roll: about the axis across its path
      const a = Math.min(d / R, 2.4), ux = dz / d, uz = -dx / d, c = Math.cos(a), s = Math.sin(a), q = 1 - c, m = B.spin;
      const r = [c + ux * ux * q, -uz * s, ux * uz * q, uz * s, c, -ux * s, ux * uz * q, ux * s, c + uz * uz * q];
      const o = new Array(9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
      const n0 = Math.hypot(o[0], o[1], o[2]), n1 = Math.hypot(o[3], o[4], o[5]), n2 = Math.hypot(o[6], o[7], o[8]);
      B.spin = o.map((v, i) => v / (i < 3 ? n0 : i < 6 ? n1 : n2));
      if (y < 0.16 && this.e.fx && this.e.fx.snow > 0 && d > 0.05) this.e.fx.print(x, z, 0, 0.18, 1, 0.13);
    }
    B.x = x; B.y = y; B.z = z;
    this.at = [x, 0, z];
  }

  // ── What the engine asks of its actors ─────────────────────────────────────
  makeBall() {
    const e = this.e, gl = e.gl, v = [], N = e.low ? 16 : 36;
    const p = (i, j) => {
      const a = (i / N) * TAU, c = (j / (N / 2)) * Math.PI;
      return [Math.sin(c) * Math.cos(a), Math.cos(c), Math.sin(c) * Math.sin(a)];
    };
    for (let j = 0; j < N / 2; j++) for (let i = 0; i < N; i++) [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(([a, b]) => v.push(...p(i + a, j + b)));
    this.pBall = new Program(gl, SH.BALL_VS, SH.BALL_FS, e.low);
    this.pBallD = new Program(gl, SH.DEPTH_VS, SH.DEPTH_FS);
    const vbo = e.rawBuffer(new Float32Array(v));
    this.ballMesh = { vbo, count: v.length / 3, vao: e.vao(() => e.attr(0, 3, gl.FLOAT, false, 12, 0)) };
  }
  ballModel() {
    // A touch larger than life from far off, so it never gets lost
    const B = this.ball, eye = this.e.eye || [0, 30, 60], d = Math.hypot(B.x - eye[0], B.y - eye[1], B.z - eye[2]);
    const r = 0.115 + clamp((d - 18) * 0.0016, 0, 0.11), m = B.spin;
    return new Float32Array([m[0] * r, m[3] * r, m[6] * r, 0, m[1] * r, m[4] * r, m[7] * r, 0, m[2] * r, m[5] * r, m[8] * r, 0, B.x, B.y - 0.115 + r, B.z, 1]);
  }
  focus() {
    return this.focusAt || this.at;
  }
  /** Everything else with the ball's shape: [x, y, z] of each. */
  spare() {
    return (this.stage?.balls || []).map((b) => [wx(b.x), 0.115 + b.z, wz(b.y)]);
  }
  depth(vp) {
    const all = this.fig.list, c = this.focus(), R = this.reach + 2;
    this.fig.list = (this.shown || []).filter((p) => Math.abs(p.x - c[0]) < R && Math.abs(p.z - c[2]) < R).map((p) => p.f);
    this.fig.depth(vp);
    this.fig.list = all;
    if (this.ballMesh) {
      const gl = this.e.gl;
      this.pBallD.use().m4("uVP", vp).f("uGrow", 1);
      gl.bindVertexArray(this.ballMesh.vao);
      this.eachBall((m) => {
        this.pBallD.m4("uModel", m);
        gl.drawArrays(gl.TRIANGLES, 0, this.ballMesh.count);
      });
      this.props?.depth(this.pBallD);
    }
  }
  draw() {
    const e = this.e, eye = e.eye, near = e.low ? 11 : 24, far = e.low ? 30 : 62, z = Math.tan(e.fovY / 2) * 2.4;
    // Close-ups: nobody walks through the camera or stands right in front of it
    const shot = this.still ? null : this.stage?.shot, room = !shot ? this.room || 0 : shot.type === "star" ? 4.4 : 3.3, star = shot ? shot.who : this.keep;
    (this.shown || []).forEach((p) => {
      const d = Math.hypot(p.x - eye[0], p.z - eye[2]);
      // (how big he is in the picture says how much of him there is to draw)
      const size = Math.hypot(d, eye[1]) * z;
      p.f.far = size > far ? 2 : size > near ? 1 : 0;
      p.f.hide = (d < room && String(p.id) !== String(star)) || (this.unseen != null && String(p.id) === String(this.unseen));
    });
    this.fig.draw();
    const gl = e.gl, q = e.common(this.pBall.use());
    q.v3("uTone", e.fx.snow > 0.2 ? ORANGE : WHITE);
    gl.bindVertexArray(this.ballMesh.vao);
    this.eachBall((m) => {
      q.m4("uModel", m);
      gl.drawArrays(gl.TRIANGLES, 0, this.ballMesh.count);
    });
  }
  /** The match ball (there's none at a presentation), then the ones for a warm-up. */
  eachBall(fn) {
    const k = this.stage?.kind;
    if (k !== "trophy" && k !== "walkout") fn(this.ballModel());
    this.spare().forEach((p) => {
      const a = p[0] * 5, b = p[2] * 5, c = Math.cos(a), s = Math.sin(a), C = Math.cos(b), S = Math.sin(b), r = 0.13;
      fn(new Float32Array([c * C * r, s * C * r, -S * r, 0, -s * r, c * r, 0, 0, c * S * r, s * S * r, C * r, 0, p[0], p[1], p[2], 1]));
    });
  }
  destroy() {
    this.fig.destroy();
    this.props?.destroy();
    if (this.ballMesh) this.e.free(this.ballMesh);
  }
}
