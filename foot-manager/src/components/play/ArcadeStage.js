/**
 * ArcadeStage — a chance you play yourself, on the whole screen: one finger
 * and the ring on the grass round the player (hands.js; drawn in the 3D world
 * by world3d/groundMarks.js), which is also how much running is left in him;
 * the line of the kick; the view from behind the ball (BallView,
 * MatchView.ballShot); and what's marked over the picture. At the left there's a
 * small map of the whole pitch, two fingers bring the picture nearer, and a
 * captain taps his men to send them somewhere (A.captain).
 *
 * The picture comes from `pitch` (a MatchPitch ref: the match's own ground
 * with everybody on it) or, without one, from a 3D pitch of its own (training);
 * where the device can't do 3D it's the flat one. ref:
 *   begin(A, { roster, home, away, formations, onResult })  → Promise(A) when it's over
 *             (a goal for his side leaves its replay in A.clip: ReplayStage)
 *   busy()
 */
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";
import Match3DView from "../match/Match3DView";
import HeroStar from "../match/HeroStar";
import { world3DReady } from "../world3d/glView";
import { createPitchRefs } from "../../engine/playback";
import { arcadeDone, closing, heroBall, intent, kickFrom, kickLine, listens, orderWay, REST_FOR, stepArcade, toWorld, writeRefs } from "../../engine/arcade";
import { createRecorder, cutClip, record } from "../../engine/arcadeReplay";
import { DRILL_PLAY } from "../../engine/arcadeDrills";
import { ballBox, cameraFor, clearHands, createHands, diveOf, groundAt, handDown, handMove, handUp, isDead, isKeeperKind, keyDown, keyUp, LOOK_MS, neverMind, pointed, pullOf, readHands, ringSize, strikeWords, switchKick, takeZoom } from "./hands";
import { loadPlayView, loadPlayZoom, playView, playZoom, savePlayView, savePlayZoom, zoomPlay } from "./playPrefs";
import MiniMap, { mapOf, mapSize } from "./MiniMap";
import BallView from "./BallView";
import FlatPitch, { flatPoint } from "./FlatPitch";
import { MARK_TONE, ORDER_TONE } from "../world3d/groundMarks";
import { trackStyles } from "../../styles/theme";

const READY = 1.1; // seconds of "here it comes" before the clock of a chance starts
const TONE = { goal: "#22C55E", win: "#22C55E", near: "#FFC94A", miss: "#CBD5E1", bad: "#F0526B" };
const GOLD = "#FFC928";
/** A drill filmed its own way (the whole circle in sight, or from behind). */
const drillCam = (A) => (["yard", "behind"].includes(DRILL_PLAY[A?.drill]?.view) ? DRILL_PLAY[A.drill].view : null);
/** No map where there's nothing to see on it: a drill, a penalty. */
const hasMap = (A) => !!A && !A.drill && !A.so && !["penalty", "keeperPen"].includes(A.kind);
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(",")},${a})`;
const now = () => (globalThis.performance?.now ? performance.now() : Date.now());

/** What a pull of the sling means just now. */
export function jobOf(A) {
  if (A.phase === "aim") return "dead";
  const p = A.heroP, own = A.ball.owner && A.byId[A.ball.owner];
  if (p.gk) return "dive";
  if (heroBall(A)) return "ball";
  return own && own.side === "us" ? "call" : own || A.def.side === "defend" ? "tackle" : "call";
}
/** Which edge of the picture something is towards (x right, y up). */
const sideOf = (x, y) => (Math.abs(x) > Math.abs(y) * 0.7 ? (x > 0 ? "right" : "left") : y > 0 ? "top" : "bottom");
const PULLS = { tackle: (p) => (p > 0.55 ? "Slide tackle" : "Tackle"), dive: (p, sort) => ({ jump: "Jump", forward: "Dive forward" }[sort] || "Dive"), call: () => "Call for it" };

const ArcadeStage = forwardRef(function ArcadeStage({ width, height, landscape = false, edge = { left: 0, right: 0 }, topPad = 44, pitch = null, look, clubName, kits, conditions, minute = 0, score = null, standNames, gone = null, visible = true, energy = true, onCamera }, ref) {
  const [flat, setFlat] = useState(() => !world3DReady());
  const [view, setView] = useState(() => playView(landscape));
  const [run, setRun] = useState(null); // { A, kind }
  const [hud, setHud] = useState(null); // what's marked over the picture this moment
  const [note, setNote] = useState(null); // { tone, title, text }
  const own = useMemo(() => {
    const refs = createPitchRefs();
    refs.focusRef = { current: null };
    return refs;
  }, []);
  const R = ringSize(width, height), H = useRef(null);
  if (!H.current) H.current = createHands(R);
  H.current.R = R;
  const live = useRef({});
  const view3d = useRef(null), surface = useRef(null), at = useRef({ x: 0, y: 0 });
  const camera = run ? cameraFor(run.kind, view, drillCam(run.A), run.open) : "play";
  const box = useMemo(() => ballBox(width, height), [width, height]);
  Object.assign(live.current, { run, camera, flat: pitch ? flat || !world3DReady() : flat, width, height, box3: box, pitch });

  // The picture: the match's own pitch, or ours
  const host = () => (live.current.pitch ? live.current.pitch.current : null);
  const S = () => host()?.refs() || own;
  const draw = (dt, pace) => (host() ? host().draw(dt, pace) : view3d.current?.frame(own, dt, pace));
  const cut = () => (host() || view3d.current)?.cut?.();
  /** The ball he's looking at, on the screen: the real one, or the one drawn over a flat pitch. */
  const ballNow = () => (live.current.flat ? live.current.box3 : (host() || view3d.current)?.ballOn?.() || live.current.box3);
  const project = (x, y, z) => (host() || view3d.current)?.project?.(x, y, z) || null;

  useEffect(() => {
    loadPlayView().then((v) => v && setView(v));
    loadPlayZoom();
  }, []);
  useEffect(() => {
    setView(playView(landscape));
  }, [landscape]);

  // ── The loop ──
  const stop = useCallback(() => {
    const L = live.current;
    if (L.raf) cancelAnimationFrame(L.raf);
    L.raf = null;
  }, []);
  useEffect(() => stop, [stop]);

  const finish = useCallback((A) => {
    const L = live.current, done = L.done;
    if (!done) return;
    L.done = null;
    stop();
    clearHands(H.current);
    if (!L.settled) {
      L.settled = true;
      L.onResult?.(A);
    }
    try {
      const clip = cutClip(L.rec, A);
      if (clip) A.clip = { ...clip, cast: L.cast };
    } catch (e) {
      // (the goal stands without it)
    }
    L.rec = null;
    setTimeout(() => {
      setRun(null);
      setHud(null);
      setNote(null);
      done(A);
    }, 60);
  }, [stop]);

  /** Where a spot of the pitch (attack frame) is on the screen. */
  const point = useCallback((u, v, z = 0) => {
    const L = live.current;
    if (L.flat) return flatPoint(L.box, u, v, z);
    const w = toWorld(L.A, u, v);
    return project(w.x, w.y, z);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** The ring: on the grass round him and the ball (the same when it's a dead one: it takes in both of them), and what a pull in it would do. */
  const ringNow = (A) => {
    const L = live.current, h = A.heroP, dead = A.phase === "aim";
    // (while the camera is down behind the ball the ring stays as it was)
    if (L.ring && (H.current.look || L.fly)) {
      L.ring.job = jobOf(A);
      return L.ring;
    }
    const c = L.ring || (L.ring = { cx: L.width / 2, cy: L.height * 0.6, r: 0, du: 0, dv: 0 });
    c.job = jobOf(A);
    const [u, v] = ringAt(A, c), p = point(u, v, 0), g = groundAt((a, d) => point(a, d, 0), u, v);
    if (p) {
      // (never off the screen, however far the camera is behind)
      const x = Math.max(24, Math.min(L.width - 24, p[0])), y = Math.max(24, Math.min(L.height - 24, p[1])), k = L.ringSet ? 0.6 : 1;
      c.cx += (x - c.cx) * k;
      c.cy += (y - c.cy) * k;
    }
    // As many metres as make it the usual size on the screen; lying down, it's wider than it's tall
    if (g.scale > 0) {
      const size = H.current.R / g.scale, r = Math.max(dead ? Math.hypot(h.u - A.spot.u, h.v - A.spot.v) / 2 + 0.8 : 1.15, Math.min((dead ? 3.6 : 5.2) * Math.max(1, 1 / playZoom()), size));
      c.r = L.ringSet && c.r ? c.r + (r - c.r) * (dead === c.dead ? 0.12 : 0.3) : r;
      c.dead = dead;
      c.rim = (dx, dy) => Math.max(12, c.r / (g.metres(dx, dy) || 1e-3));
      L.ringSet = !!p;
    }
    c.toPitch = g.toPitch;
    c.mateAt = A.captain ? (x, y) => mateAt(A, c, x, y) : null;
    return c;
  };
  /** The man of his under a finger, if he's one who takes orders. (In the ring only when the finger is clearly on him.) */
  const mateAt = (A, c, x, y) => {
    let best = null;
    const h = A.heroP, on = (p, a = point(p.u, p.v, 0), b = point(p.u, p.v, 1.9)) => {
      if (!a || !b) return null;
      const k = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2 || 1)));
      return { d: Math.hypot(x - a[0] - (b[0] - a[0]) * k, y - a[1] - (b[1] - a[1]) * k), tall: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    };
    const me = on(h), inside = Math.hypot(x - c.cx, y - c.cy) < (c.rim ? c.rim(x - c.cx, y - c.cy) : H.current.R);
    A.ps.forEach((p) => {
      if (!listens(A, p)) return;
      const q = on(p);
      if (!q || q.d > (inside ? 20 : Math.max(30, q.tall * 0.55)) || (inside && me && me.d < q.d * 2)) return;
      if (!best || q.d < best.d) best = { id: p.id, d: q.d };
    });
    return best?.id ?? null;
  };

  /** What lies on the grass (world3d/groundMarks.js) and stands on it (cones), in world metres. */
  const onGrass = (A, c) => {
    const L = live.current, G = H.current, list = [], cones = [], at3 = (u, v) => {
      const w = toWorld(A, u, v);
      return { x: w.x - 52.5, z: w.y - 34 };
    };
    if (!A.result && c.r) {
      const [u, v] = ringAt(A, c), run = G.mode === "run" && c.toPitch(c.cx - G.x, c.cy - G.y);
      list.push({ type: "ring", ...at3(u, v), r: c.r, stam: A.stam, on: G.mode === "pull", way: run && L.wait <= 0 ? [run.x * A.dir, run.y * A.dir] : null });
    }
    if (A.captain && !A.result) A.ps.forEach((p) => {
      if (!p.order) return;
      const w = orderWay(A, p);
      list.push({ type: "order", ...at3(p.u, p.v), does: p.order, way: w ? [w.u * A.dir, w.v * A.dir] : null });
    });
    const b = A.ball;
    if (A.phase === "live" && !A.result && b.drop && b.z > 0.4) list.push({ type: "drop", ...at3(b.drop.u, b.drop.v), t: Math.max(0, Math.min(1, (b.drop.t - A.t) / 1.6)) });
    (A.props || []).forEach((p) => {
      if (p.type === "man") {
        const m = A.byId[p.id];
        if (m) list.push({ type: "zone", ...at3(m.u, m.v), r: p.gold ? 1.15 : 0.85, w: p.gold ? 0.16 : 0.08, color: p.gold ? MARK_TONE.next : [1, 1, 1], fill: p.gold ? 0.25 : 0 });
      } else if (p.type === "zone") list.push({ type: "zone", ...at3(p.u, p.v), r: p.r, w: 0.16, color: MARK_TONE[p.state] || [1, 1, 1], fill: 0.2 });
      else if (p.type === "line") {
        const a = at3(p.u, p.v0), z = at3(p.u, p.v1);
        list.push({ type: "line", x0: a.x, z0: a.z, x1: z.x, z1: z.z });
      } else if (p.type === "gate") {
        const a = at3(p.u, p.v - p.w / 2), z = at3(p.u, p.v + p.w / 2);
        cones.push({ ...a, state: p.state }, { ...z, state: p.state });
        if (p.state) list.push({ type: "line", x0: a.x, z0: a.z, x1: z.x, z1: z.z, w: 0.1, a: p.state === "next" ? 0.9 : 0.35, color: MARK_TONE[p.state] });
      }
    });
    return { marks: list, cones };
  };
  /** His own men near him, by name, while he looks for somebody. */
  const mates = (A, c) => {
    const h = A.heroP;
    if (A.result || c.job !== "ball" || H.current.look || live.current.fly || A.drill) return [];
    return A.ps.filter((p) => p.side === "us" && p !== h && !p.gk && Math.hypot(p.u - h.u, p.v - h.v) < 34).map((p) => ({ id: p.id, name: String(p.name || "").split(" ").slice(-1)[0], u: p.u, v: p.v }));
  };

  /** Everything drawn over the picture. */
  const marks = (A, c) => {
    const L = live.current, h = A.heroP, b = A.ball, W = L.width, Hh = L.height, G = H.current, rim = (dx, dy) => (c.rim ? c.rim(dx, dy) : G.R), out = { ring: { x: c.cx, y: c.cy, rx: rim(1, 0), ry: rim(0, 1), job: c.job }, stam: A.stam, chip: G.chip, kick: c.job === "ball" || c.job === "dead", dim: A.result || G.look || L.fly ? 0 : Math.max(0, 1 - (A.slow ?? 1)) * (A.resting ? 0.45 : h.gk && !out0(G) ? 0 : 1), rest: A.resting && !L.fly ? Math.max(0, 1 - A.rested / REST_FOR) : null };
    out.hero = L.flat || !L.run ? point(h.u, h.v, 2.1) : null;
    out.top = (point(h.u, h.v, 2.9) || [0, c.cy - G.R])[1]; // (over his head, and the star on it)
    out.own = b.owner === h.id;
    if (!A.result && (G.mode === "pull" || G.look)) {
      const p = G.look ? { ...G.look } : pullOf(G, c), way = G.look || pointed(p, c);
      const free = G.from || { x: c.cx, y: c.cy };
      out.pull = G.look ? null : { ax: free.x, ay: free.y, x: G.keyPull ? c.cx - p.dx * p.power * (c.job === "dead" ? G.R : rim(p.dx, p.dy)) : G.x, y: G.keyPull ? c.cy - p.dy * p.power * (c.job === "dead" ? G.R : rim(p.dx, p.dy)) : G.y, power: p.power, on: p.on, dx: p.dx, dy: p.dy };
      if (out.kick && (p.on || G.look)) {
        const it = intent(A, way.du, way.dv, p.power, G.chip, G.look?.to), s = G.look?.spot || { sx: 0, sy: 0 }, pts = kickLine(A, it, s.sx, s.sy);
        out.label = `${it.label} · ${Math.round(p.power * 100)}%`;
        out.dots = pts.map((q) => point(q.u, q.v, q.z)).filter(Boolean);
        out.end = pts.end ? point(pts.end.u, pts.end.v, pts.end.z) : null;
        out.shotAt = it.type === "shot";
        out.mate = it.q ? point(it.q.u, it.q.v, 2.2) : null;
        if (G.look) out.look = { spot: G.look.spot, label: out.label, words: strikeWords(G.look.spot, it.type, G.chip), box: ballNow(), drawn: L.flat, left: Math.max(0, 1 - (now() - G.look.t0) / LOOK_MS) };
      } else if (PULLS[c.job] && p.on) out.label = PULLS[c.job](p.power, c.job === "dive" ? diveOf(G, p) : null);
      else if (out.pull && !p.on) out.label = "Let go: never mind";
    }
    if (!A.result && G.mode === "run" && L.flat) {
      // The way he's off, from the ring
      const dx = c.cx - G.x, dy = c.cy - G.y, d = Math.hypot(dx, dy) || 1;
      out.way = { dx: dx / d, dy: dy / d, x: G.x, y: G.y };
    }
    // Somebody about to be on him: that side of the picture glows
    if (!A.result && out.kick && !L.fly) {
      const back = G.look ? null : [c.toPitch(1, 0), c.toPitch(0, -1)], edges = {};
      closing(A).forEach((m) => {
        const x = G.look ? m.v * G.look.du - m.u * G.look.dv : m.u * back[0].x + m.v * back[0].y, y = G.look ? m.u * G.look.du + m.v * G.look.dv : m.u * back[1].x + m.v * back[1].y, s = sideOf(x, y);
        edges[s] = Math.max(edges[s] || 0, m.k);
      });
      const pulse = 0.55 + 0.45 * Math.sin(now() / 260);
      out.edges = Object.entries(edges).map(([side, k]) => ({ side, o: (0.12 + 0.4 * k) * pulse }));
    }
    // Who's who among his own while he looks for somebody (in 3D the names are part of the picture)
    if (L.flat) out.names = mates(A, c).map((p) => ({ id: p.id, name: p.name, at: point(p.u, p.v, 0) })).filter((p) => p.at && p.at[0] > 20 && p.at[0] < W - 20 && p.at[1] > 60 && p.at[1] < Hh - 10);
    if (A.phase === "live" && !A.result) {
      if (L.flat && b.drop && b.z > 0.4) {
        const d = point(b.drop.u, b.drop.v, 0);
        if (d) out.drop = { x: d[0], y: d[1], t: Math.max(0, Math.min(1, (b.drop.t - A.t) / 1.6)) };
      }
      const p = point(b.u, b.v, b.z);
      if (p && (p[0] < 6 || p[0] > W - 6 || p[1] < 6 || p[1] > Hh - 6)) {
        const cx = W / 2, cy = Hh / 2, a = Math.atan2(p[1] - cy, p[0] - cx), k = Math.min((W / 2 - 24) / Math.abs(Math.cos(a) || 1e-6), (Hh / 2 - 24) / Math.abs(Math.sin(a) || 1e-6));
        out.off = { x: cx + Math.cos(a) * k, y: cy + Math.sin(a) * k, a };
      }
      const f = 3.2 + (A.h.composure || 60) / 40;
      out.focus = A.focus != null && A.focus < f - 0.05 ? A.focus / f : null;
    }
    // What the captain has just said, at the man's feet; without 3D the arrow under them too
    if (A.captain && !A.result && !G.look && !L.fly) {
      out.orders = A.ps.filter((p) => p.told || p.order).map((p) => {
        if (p.told && p.told.n !== p.heard) (p.heard = p.told.n), (p.heardAt = now());
        const says = p.told && now() - (p.heardAt || 0) < 1500 ? p.told.text : null;
        if (!says && !(L.flat && p.order)) return null;
        const f = point(p.u, p.v, 0), w = L.flat && orderWay(A, p), to = w && point(p.u + w.u, p.v + w.v, 0);
        return f && { id: p.id, x: f[0], y: f[1], says, does: p.order, flat: L.flat, turn: to ? Math.atan2(to[1] - f[1], to[0] - f[0]) : null };
      }).filter(Boolean);
    }
    // Lost: how long he has to win it back
    out.lost = A.lost != null && !A.result && !L.fly ? Math.max(1, Math.ceil(A.lost - 1e-6)) : null;
    if (hasMap(A)) {
      if (!L.map || now() - L.mapAt > 90) {
        L.mapAt = now();
        L.map = mapOf(A.ps.map((p) => ({ us: p.side === "us", x: p.u, y: p.v, hero: p === h })), { x: b.u, y: b.v }, L.camera !== "play");
      }
      out.map = L.map;
    }
    if (L.zoomed && now() - L.zoomed < 900) out.zoom = playZoom();
    if (A.props && L.flat) out.props = A.props.map((p) => propAt(A, p, point)).filter(Boolean);
    if (A.tally) out.tally = { good: A.tally.good, of: A.tally.of, clock: A.tally.clock ?? null, left: A.tally.left ?? null, last: A.tally.last && A.t - A.tally.last.t < 0.7 ? A.tally.last.ok : null };
    out.fly = !!L.fly;
    out.wait = L.wait > 0;
    out.energy = A.energy;
    return out;
  };

  const step = (t) => {
    const L = live.current, A = L.A;
    const dt = Math.min(0.05, Math.max(0.001, (t - (L.last || t)) / 1000));
    L.last = t;
    const refs = S();
    if (L.flat) L.box = { w: L.width, h: L.height, u: A.heroP.u, A, zoom: playZoom(), n: (L.box?.n || 0) + 1 };
    const c = ringNow(A);
    if (L.wait > 0) L.wait -= dt;
    else {
      const look = L.look, was = A.ball.shot; // (the finger let go between two pictures: what he was looking at in the last one)
      stepArcade(A, dt, readHands(H.current, now(), c));
      // A shot of his: the camera stays down there and sees it go
      if (look && !H.current.look && A.ball.shot && A.ball.shot !== was && A.ball.shot.by === A.heroP.id) L.fly = look;
      else if (L.fly && !A.ball.shot && !A.result) L.fly = null;
      if (H.current.look) hold(A, H.current.look, H.current.chip);
      L.look = H.current.look;
      // A free kick that's in play again (off the post, off the keeper, off the wall, to a man): filmed from up high like
      // any other moment. Corners and penalties stay with the camera they started on: behind the taker, the box or the goal in sight
      if (!L.open && A.kind === "freekick" && A.kicked && !A.drill && !A.so && !A.result && !A.ball.shot && !L.fly && (A.ball.owner || A.post || A.saved || A.blocked)) {
        L.open = true;
        setRun((r) => (r ? { ...r, open: true } : r));
        onCamera?.(cameraFor(A.kind, view, null, true));
      }
    }
    writeRefs(A, refs);
    if (L.rec) record(L.rec, A, refs);
    const spot = A.spot ? toWorld(A, A.spot.u, A.spot.v) : null;
    refs.focusRef.current = { id: A.heroP.id, hero: refs.posRef.current[A.heroP.id], spot, ball: L.flat ? null : ballView(A, H.current.look, L.fly), corner: A.kind === "corner", dir: A.dir, zoom: playZoom(), middle: A.middle ? toWorld(A, A.middle.u, A.middle.v) : null, ...(L.flat ? null : { ...onGrass(A, c), names: mates(A, c) }) };
    if (!L.flat) draw(dt, L.wait > 0 ? 0.001 : A.slow || 1);
    if (A.result && !L.settled) {
      L.settled = true;
      clearHands(H.current);
      setNote(L.onResult?.(A) || null);
    }
    L.beat = (L.beat || 0) + dt;
    // (what moves with him is in the 3D picture; over it only what a finger is doing has to be quick)
    if (L.beat > (H.current.mode === "pull" || H.current.look ? 0.03 : 0.05)) {
      L.beat = 0;
      setHud(marks(A, c));
    }
    if (arcadeDone(A)) finish(A);
  };
  const doing = useRef(step);
  doing.current = step;
  const tick = useCallback((t) => {
    const L = live.current;
    L.raf = requestAnimationFrame(tick);
    if (!L.A) return;
    try {
      doing.current(t);
      L.bad = 0;
    } catch (err) {
      // One picture that went wrong isn't the end of the match; if it stays that way, the chance is over and the match goes on
      if (__DEV__) console.warn("Chance:", err?.message);
      L.bad = (L.bad || 0) + 1;
      if (L.bad < 5) return;
      L.A.result = L.A.result || { type: "time", t: L.A.t };
      try {
        finish(L.A);
      } catch (e) {
        L.settled = true;
        finish(L.A);
      }
    }
  }, [finish]);

  useImperativeHandle(ref, () => ({
    begin(A, { roster = {}, home: hs, away: as, formations, onResult } = {}) {
      const L = live.current, refs = S();
      stop();
      clearHands(H.current);
      H.current.chip = false;
      H.current.rest = !!A.mine; // (he has it at his feet: slow until the first touch)
      const ours = A.usKey === "home" ? A.dir : -A.dir;
      const dirs = { home: ours, away: -ours };
      if (!host()) refs.ctxRef.current = { onPitch: { home: hs, away: as }, dirs, roster, formations };
      refs.posRef.current = {};
      refs.yard = !!A.drill;
      refs.playRef.current = null;
      writeRefs(A, refs);
      L.rec = A.drill || A.def.side === "keeper" ? null : createRecorder(A);
      L.cast = { home: hs || [], away: as || [], roster, formations, dirs };
      Object.assign(L, { A, settled: false, onResult, last: 0, beat: 1, box: null, ring: null, ringSet: false, map: null, zoomed: 0, fly: null, look: null, open: false, bad: 0, wait: isDead(A.kind) ? 0.35 : A.drill ? 0.8 : READY });
      setNote(null);
      setRun({ A, kind: A.kind });
      onCamera?.(cameraFor(A.kind, playView(landscape), drillCam(A)));
      cut();
      return new Promise((done) => {
        L.done = done;
        L.raf = requestAnimationFrame(tick);
      });
    },
    busy: () => !!live.current.done,
  }), [tick, stop, landscape, onCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The finger ──
  const ready = () => live.current.A && !live.current.A.result && live.current.wait <= 0.45 && live.current.ring?.toPitch;
  const start = (key, x, y) => ready() && handDown(H.current, key, x, y, now(), live.current.ring, H.current.look ? ballNow() : null);
  const nearer = (k) => {
    if (k === 1) return;
    zoomPlay(k);
    live.current.zoomed = now();
    clearTimeout(live.current.zoomSave);
    live.current.zoomSave = setTimeout(() => savePlayZoom(), 500);
  };
  const move = (key, x, y) => {
    if (!ready()) return;
    handMove(H.current, key, x, y, live.current.ring, H.current.look ? ballNow() : null);
    nearer(takeZoom(H.current));
  };
  const up = (key) => (ready() ? handUp(H.current, key, now(), live.current.ring) : clearHands(H.current));
  const each = (fn) => (e) => {
    const n = e.nativeEvent, list = n.changedTouches?.length ? n.changedTouches : [n];
    for (let i = 0; i < list.length; i++) fn(`t${list[i].identifier ?? 0}`, (list[i].pageX ?? 0) - at.current.x, (list[i].pageY ?? 0) - at.current.y);
    if (Platform.OS === "web") e.preventDefault?.();
  };
  const measure = () => surface.current?.measureInWindow?.((x, y) => (at.current = { x: x || 0, y: y || 0 }));
  const mouse = Platform.OS === "web" ? {
    onMouseDown: (e) => start("mouse", e.nativeEvent.pageX - at.current.x, e.nativeEvent.pageY - at.current.y),
    onMouseMove: (e) => move("mouse", e.nativeEvent.pageX - at.current.x, e.nativeEvent.pageY - at.current.y),
    onMouseUp: () => up("mouse"),
    onMouseLeave: () => up("mouse"),
  } : null;
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !window.addEventListener || !run) return undefined;
    const down = (e) => ready() && (e.repeat ? e.key === " " : keyDown(H.current, e.key.toLowerCase(), now(), live.current.ring)) && e.preventDefault?.();
    const wheel = (e) => ready() && !H.current.look && nearer(e.deltaY < 0 ? 1.08 : 1 / 1.08);
    const lift = (e) => live.current.ring?.toPitch && keyUp(H.current, e.key.toLowerCase(), now(), live.current.ring);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", lift);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", lift);
    };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const A = run?.A, kind = run?.kind, off = !visible || !run;
  const switchView = () => {
    const v = (view || playView(landscape)) === "play" ? "behind" : "play";
    savePlayView(v);
    setView(v);
    onCamera?.(cameraFor(kind, v, null, run?.open));
    cut();
  };
  const [titleH, setTitleH] = useState(0); // (the tallest it has been, so the map under it never jumps)
  const isFlat = live.current.flat, ours = A?.usKey === "away" ? [kits.away, kits.home] : [kits.home, kits.away];
  // The map: upright under the title, on its side down in the corner
  const mapW = !hud?.map ? 0 : hud.map.up ? Math.round(Math.min(width, height) * 0.2) : Math.round(Math.min(width * 0.32, 132)), left = 12 + (landscape ? edge.left : 0);
  const mapAt = landscape ? { left, bottom: 14 } : { left, top: topPad + Math.max(108, titleH + 8) };
  return (
    <View testID="arcade-stage" style={[StyleSheet.absoluteFill, !pitch && { backgroundColor: "#0B0F14" }, off && { opacity: 0 }]} pointerEvents={off ? "none" : "auto"}>
      {isFlat ? (
        run ? <FlatPitch box={live.current.box} kits={kits} heroId={A.heroP?.id} beat={hud} /> : null
      ) : pitch ? null : (
        <Match3DView ref={view3d} width={width} height={height} look={look} clubName={clubName} homeColor={kits.home} awayColor={kits.away} homeKit={kits.homeKit} awayKit={kits.awayKit} camera={camera} star={run ? A.heroP?.id : null} conditions={conditions} minute={minute} score={score} standNames={standNames} gone={gone} hidden={off} onFail={() => setFlat(true)} />
      )}
      {hud?.map && !hud.look && !hud.fly ? <MiniMap data={hud.map} us={ours[0]} them={ours[1]} width={mapW} style={mapAt} /> : null}
      {run && hud ? <Marks hud={hud} R={R} flat={isFlat} width={width} height={height} top={topPad + 4} /> : null}
      {run ? (
        <View
          ref={surface}
          testID="arcade-touch"
          style={StyleSheet.absoluteFill}
          onLayout={measure}
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onTouchStart={each(start)}
          onTouchMove={each(move)}
          onTouchEnd={each(up)}
          onTouchCancel={each(up)}
          {...mouse}
        />
      ) : null}
      {run ? (
        <View pointerEvents="box-none" style={[styles.top, { top: topPad, justifyContent: "space-between", paddingLeft: 12 + (landscape ? edge.left : 0), paddingRight: 12 + (landscape ? edge.right : 0) }]}>
          <View style={[styles.titleBox, hud?.look && { opacity: 0 }]} pointerEvents="none" onLayout={(e) => { const h = e.nativeEvent.layout.height; setTitleH((was) => Math.max(was, Math.round(h))); }}>
            <Text asWritten style={styles.title} numberOfLines={1}>{A.def.title}</Text>
            {hud?.wait || A.phase === "aim" ? <Text asWritten style={styles.tip} numberOfLines={3}>{A.def.tip}</Text> : null}
            {hud?.wait && A.captain && hasMap(A) ? <Text asWritten style={[styles.tip, { color: GOLD }]} numberOfLines={2} testID="arcade-captain">Captain: tap a team-mate to send him forward, hold him or bring him back</Text> : null}
            {energy ? <Energy value={hud?.energy ?? A.energy} /> : null}
          </View>
          {hud?.tally ? (
            <View style={styles.tally} pointerEvents="none" testID="arcade-tally">
              <Text asWritten style={[styles.tallyText, hud.tally.last != null && { color: hud.tally.last ? "#22C55E" : "#F0526B" }]}>{hud.tally.good}/{hud.tally.of}</Text>
              {hud.tally.clock != null || hud.tally.left != null ? <Text asWritten style={styles.tallyTime}>{(hud.tally.clock ?? hud.tally.left).toFixed(1)}s</Text> : null}
            </View>
          ) : null}
          <View style={{ alignItems: "flex-end", gap: 8 }} pointerEvents="box-none">
            {(!isDead(kind) || run.open) && !isKeeperKind(kind) && !drillCam(A) && !hud?.look ? (
              <TouchableOpacity testID="arcade-view" style={styles.round} onPress={switchView} accessibilityLabel="Change the camera">
                <Ionicons asWritten name="videocam" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
            {!isKeeperKind(kind) && !hud?.look && !hud?.fly && !A.result ? <KickType chip={!!hud?.chip} onPress={() => switchKick(H.current)} /> : null}
          </View>
        </View>
      ) : null}
      {hud?.lost ? (
        <View pointerEvents="none" testID="arcade-lost" style={[styles.lost, { top: topPad + (landscape ? 0 : 58) }]}>
          <Text asWritten style={[styles.lostN, hud.lost <= 2 && { color: "#F0526B" }]}>{hud.lost}</Text>
          <Text asWritten style={styles.lostText}>Win it back</Text>
        </View>
      ) : null}
      {run && hud?.look ? (
        <TouchableOpacity testID="arcade-cancel" style={[styles.cancel, { bottom: landscape ? 14 : 34, left: 16 + (landscape ? edge.left : 0) }]} onPress={() => neverMind(H.current)} accessibilityLabel="Don't kick it">
          <Ionicons asWritten name="arrow-undo" size={15} color="#FFFFFF" />
          <Text asWritten style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      ) : null}
      {note ? (
        <View pointerEvents="none" style={styles.noteWrap} testID="arcade-note">
          <Text asWritten style={[styles.noteTitle, { color: TONE[note.tone] || "#FFFFFF" }]} adjustsFontSizeToFit numberOfLines={1}>{note.title}</Text>
          {note.text ? <Text asWritten style={styles.noteText} numberOfLines={2}>{note.text.replace(/^(GOAL|PENALTY|SAVED|MISSED)! /, "")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
});

/** The middle of the ring on the pitch: him, and the ball if he has it (it's played ahead of him in touches: the ring doesn't go to and fro with it). */
function ringAt(A, c) {
  const h = A.heroP, b = A.ball;
  if (A.phase === "aim") return [(A.spot.u + h.u) / 2, (A.spot.v + h.v) / 2];
  const has = b.owner === h.id && !h.gk;
  if (c.t !== A.t) {
    c.t = A.t;
    c.du += ((has ? (b.u - h.u) / 2 : 0) - c.du) * 0.1;
    c.dv += ((has ? (b.v - h.v) / 2 : 0) - c.dv) * 0.1;
  }
  return [h.u + c.du, h.v + c.dv];
}

/** He has let go and picks where to strike it: the team-mate he pointed at stays the one it's for, and the view goes with him. */
function hold(A, look, chip) {
  if (look.to === undefined) {
    const it = intent(A, look.du, look.dv, look.power, chip);
    look.to = it.q && A.kind !== "corner" ? it.q.id : null;
  }
  const q = look.to != null && A.byId[look.to], f = q && kickFrom(A), d = q ? Math.hypot(q.u - f.u, q.v - f.v) : 0;
  if (d > 1) (look.du = (q.u - f.u) / d), (look.dv = (q.v - f.v) / d);
}
/** Whether he has his mind on the ball or the ring just now. */
const out0 = (G) => G.mode === "pull" || !!G.look;
/** For the camera behind the ball: which way on the real pitch, and whether it has gone. */
const ballView = (A, look, fly) => {
  const l = look || fly;
  return l ? { x: l.du * A.dir, y: l.dv * A.dir, fly: !look } : null;
};

/** What a tap changes: driven, or lifted over them. */
const KickType = memo(function KickType({ chip, onPress }) {
  return (
    <TouchableOpacity testID="arcade-type" style={styles.type} onPress={onPress} accessibilityLabel={chip ? "Chip: tap for a shot" : "Shot: tap for a chip"}>
      {[["Shot", false, "M3 16 L23 8 M17 6.5 L23 8 L20 13.5"], ["Chip", true, "M3 17 Q12 -3 22 14 M22.6 7.5 L22 14 L15.8 12.4"]].map(([name, is, d]) => (
        <View key={name} style={[styles.typeOne, chip === is && { backgroundColor: GOLD }]}>
          <Svg width={26} height={20} viewBox="0 0 26 20"><Path d={d} stroke={chip === is ? "#14181F" : "#FFFFFF"} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
          <Text asWritten style={[styles.typeText, chip === is && { color: "#14181F" }]}>{name}</Text>
        </View>
      ))}
    </TouchableOpacity>
  );
});

const STATE = { good: "#22C55E", bad: "#F0526B", next: GOLD };
/** Something marked on the grass for a drill → what to draw where. */
function propAt(A, p, point) {
  if (p.type === "man") {
    const m = A.byId[p.id], a = m && point(m.u, m.v, 0), b = m && point(m.u, m.v, 2.1);
    return a && b ? { ...p, x: a[0], y: a[1], r: Math.max(13, Math.abs(a[1] - b[1]) * 0.45) } : null;
  }
  if (p.type === "gate") {
    const a = point(p.u, p.v - p.w / 2, 0), b = point(p.u, p.v + p.w / 2, 0), t = point(p.u, p.v, 1.1), g = point(p.u, p.v, 0);
    return a && b && t && g ? { type: "gate", state: p.state, a, b, h: Math.max(7, Math.abs(g[1] - t[1])) } : null;
  }
  if (p.type === "line") {
    const pts = Array.from({ length: 15 }, (_, i) => point(p.u, p.v0 + ((p.v1 - p.v0) * i) / 14, 0)).filter(Boolean);
    return pts.length > 1 ? { type: "line", pts } : null;
  }
  const c = point(p.u, p.v, 0), e = point(p.u, p.v + p.r, 0), n = point(p.u + p.r, p.v, 0);
  return c && e && n ? { type: "zone", state: p.state, x: c[0], y: c[1], rx: Math.max(8, Math.hypot(e[0] - c[0], n[0] - c[0])), ry: Math.max(4, Math.hypot(e[1] - c[1], n[1] - c[1])) } : null;
}
/** Gates, circles and rings of a drill. */
const Props = ({ list }) => list.map((p, i) => {
  const c = STATE[p.state] || "rgba(255,255,255,0.85)";
  if (p.type === "man") return <View key={i} style={{ position: "absolute", left: p.x - p.r, top: p.y - p.r, width: p.r * 2, height: p.r * 2, borderRadius: p.r, transform: [{ scaleY: 0.5 }], borderWidth: p.gold ? 4 : 2, borderColor: p.gold ? GOLD : "rgba(255,255,255,0.8)", backgroundColor: p.gold ? "rgba(255,201,40,0.28)" : "transparent" }} />;
  if (p.type === "zone") return <View key={i} style={{ position: "absolute", left: p.x - p.rx, top: p.y - p.rx, width: p.rx * 2, height: p.rx * 2, borderRadius: p.rx, borderWidth: 4, borderColor: c, backgroundColor: "rgba(255,201,40,0.2)", transform: [{ scaleY: Math.min(1, p.ry / p.rx) }] }} />;
  if (p.type === "line") return p.pts.map((q, k) => <View key={`${i}-${k}`} style={{ position: "absolute", left: q[0] - 5, top: q[1] - 2, width: 10, height: 4, borderRadius: 2, backgroundColor: GOLD }} />);
  const w = p.h * 0.62;
  return [p.a, p.b].map((q, k) => (
    <View key={`${i}-${k}`} style={{ position: "absolute", left: q[0] - w / 2, top: q[1] - p.h, width: 0, height: 0, borderLeftWidth: w / 2, borderRightWidth: w / 2, borderBottomWidth: p.h, borderLeftColor: "transparent", borderRightColor: "transparent", borderBottomColor: p.state ? c : "#FF7A1A" }} />
  ));
});

/** What's left in his legs. */
export const Energy = memo(function Energy({ value }) {
  const v = Math.round(value ?? 100), c = v > 65 ? "#22C55E" : v > 45 ? "#FFC94A" : "#F0526B";
  return (
    <View style={styles.energy} testID="arcade-energy">
      <Ionicons asWritten name="flash" size={11} color={c} />
      <View style={styles.energyTrack}><View style={{ width: `${v}%`, height: 5, borderRadius: 3, backgroundColor: c }} /></View>
      <Text asWritten style={styles.energyText}>{v}%</Text>
    </View>
  );
});

const powerColor = (p) => (p > 0.86 ? "#F0526B" : p > 0.55 ? "#FF9F43" : "#22C55E");

const legsColor = (s) => (s > 0.5 ? "#22C55E" : s > 0.22 ? "#FFC94A" : "#F0526B");

/** The ring round him, filled as far as his legs are, on the flat pitch. In 3D it's on the grass: here only where it is. */
function Ring({ x, y, rx, ry, R, stam, on, flat }) {
  if (!flat) return <View testID="arcade-ring" style={{ position: "absolute", left: x - rx, top: y - ry, width: rx * 2, height: ry * 2 }} />;
  const c = 2 * Math.PI * R, n = R + 5;
  return (
    <View testID="arcade-ring" style={{ position: "absolute", left: x - n, top: y - n, width: n * 2, height: n * 2, borderRadius: n, backgroundColor: on ? "rgba(10,14,20,0.22)" : "transparent" }}>
      <Svg width={n * 2} height={n * 2}>
        <Circle cx={n} cy={n} r={R} stroke="rgba(255,255,255,0.4)" strokeWidth="3" fill="none" />
        <Circle cx={n} cy={n} r={R} stroke={legsColor(stam)} strokeWidth={on ? 7 : 5} fill="none" strokeLinecap="round" strokeDasharray={`${(c * Math.max(0.004, stam)).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${n} ${n})`} />
      </Svg>
    </View>
  );
}
/** What a man has been told: the words for a moment, and on the flat pitch the arrow at his feet. */
function Order({ o }) {
  const c = css(ORDER_TONE[o.does] || [1, 1, 1]);
  return (
    <>
      {o.flat && o.does ? (
        <View testID={`order-${o.does}`} style={{ position: "absolute", left: o.x - 26, top: o.y - 26, width: 52, height: 52, alignItems: o.turn == null ? "center" : "flex-end", justifyContent: "center", transform: [{ rotate: `${o.turn || 0}rad` }] }}>
          <Ionicons asWritten name={o.turn == null ? "pause" : "caret-forward"} size={o.turn == null ? 14 : 20} color={c} />
        </View>
      ) : null}
      {o.says ? <Text asWritten testID="arcade-order" numberOfLines={1} style={[styles.order, { left: o.x - 55, top: o.y + (o.does === "back" ? 34 : 12), color: c }]}>{o.says}</Text> : null}
    </>
  );
}
/** Which way he's running: an arrowhead off the ring. */
const Way = ({ ring, way, R }) => (
  <View style={{ position: "absolute", left: ring.x + way.dx * (R + 17) - 13, top: ring.y + way.dy * (R + 17) - 13, width: 26, height: 26, alignItems: "center", justifyContent: "center", transform: [{ rotate: `${Math.atan2(way.dy, way.dx)}rad` }] }}>
    <Ionicons asWritten name="chevron-forward" size={26} color={GOLD} />
  </View>
);
/** Somebody is coming from there. */
const EDGE = { left: { x: 0, y: 0.5 }, right: { x: 1, y: 0.5 }, top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }, AWAY = { left: EDGE.right, right: EDGE.left, top: EDGE.bottom, bottom: EDGE.top };
function Glow({ side, o, width, height }) {
  const flat = side === "top" || side === "bottom", deep = Math.min(width, height) * 0.22;
  return <LinearGradient testID={`arcade-near-${side}`} colors={["rgba(240,82,60,0.95)", "rgba(240,82,60,0)"]} start={EDGE[side]} end={AWAY[side]} style={{ position: "absolute", [side]: 0, ...(flat ? { left: 0, right: 0, height: deep } : { top: 0, bottom: 0, width: deep }), opacity: o }} />;
}

/** The ring and the sling, the line of the kick, where a cross comes down, the ball when it's out of the picture. */
const Marks = memo(function Marks({ hud, R, flat, width, height, top }) {
  const { ring, pull, dots, end, off, drop, look, label, hero, mate, focus, rest } = hud, on = !!pull;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {hud.dim > 0.05 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "#060A12", opacity: hud.dim * 0.42 }]} /> : null}
      {(hud.edges || []).map((e) => <Glow key={e.side} {...e} width={width} height={height} />)}
      {(hud.names || []).map((p) => <Text key={p.id} asWritten numberOfLines={1} style={[styles.name, { left: p.at[0] - 50, top: p.at[1] + 5 }]}>{p.name}</Text>)}
      {hud.props && !look ? <Props list={hud.props} /> : null}
      {(hud.orders || []).map((o) => <Order key={o.id} o={o} />)}
      {hud.zoom ? <Text asWritten testID="arcade-zoom" style={[styles.zoom, { left: ring.x - 30, top: Math.max(100, ring.y - ring.ry - 46) }]}>{hud.zoom.toFixed(1)}×</Text> : null}
      {drop ? (
        <>
          <View style={[styles.drop, { left: drop.x - 17 - drop.t * 20, top: drop.y - 9 - drop.t * 11, width: 34 + drop.t * 40, height: 18 + drop.t * 22, borderRadius: 40 }]} />
          <View style={[styles.dropDot, { left: drop.x - 6, top: drop.y - 4 }]} />
        </>
      ) : null}
      {!look ? (
        <>
          {hud.fly ? null : <Ring x={ring.x} y={ring.y} rx={ring.rx} ry={ring.ry} R={(ring.rx + ring.ry) / 2} stam={hud.stam} on={on} flat={flat} />}
          {hud.way ? <Way ring={ring} way={hud.way} R={ring.rx} /> : null}
          {rest != null ? (
            <View testID="arcade-rest" style={[styles.rest, { left: ring.x - 47, top: Math.min(height - 40, ring.y + ring.ry + 12) }]}>
              <Ionicons asWritten name="hourglass" size={11} color={GOLD} />
              <View style={{ flex: 1 }}>
                <Text asWritten style={styles.restText}>Slow motion</Text>
                <View style={styles.restTrack}><View style={{ width: `${Math.round(rest * 100)}%`, height: 3, borderRadius: 2, backgroundColor: GOLD }} /></View>
              </View>
            </View>
          ) : focus != null ? <View style={[styles.focus, { left: ring.x - 36, top: ring.y + ring.ry + 10 }]}><View style={{ width: `${Math.round(focus * 100)}%`, height: 4, borderRadius: 2, backgroundColor: "#4DA3FF" }} /></View> : null}
        </>
      ) : null}
      {pull ? <Sling p={pull} /> : null}
      {mate ? <View style={[styles.mate, { left: mate[0] - 6, top: mate[1] - 13 }]} /> : null}
      {(dots || []).map((p, i) => (
        <View key={i} style={[styles.dot, { left: p[0] - 3.5, top: p[1] - 3.5, opacity: 0.98 - (i / dots.length) * 0.4 }]} />
      ))}
      {end ? <View style={[styles.target, { left: end[0] - 12, top: end[1] - 12 }]} /> : null}
      {label && !look ? <Text asWritten style={[styles.label, { left: ring.x - 110, top: Math.max(100, Math.min(ring.y - ring.ry, hud.top) - 26) }]} numberOfLines={1}>{label}</Text> : null}
      {flat && hero && !look ? <HeroStar x={hero[0]} y={hero[1]} size={17} /> : null}
      {off ? (
        <View style={{ position: "absolute", left: off.x - 11, top: off.y - 11, width: 22, height: 22, alignItems: "center", justifyContent: "center", transform: [{ rotate: `${off.a}rad` }] }}>
          <Ionicons asWritten name="caret-forward" size={22} color="#FFFFFF" />
        </View>
      ) : null}
      {look ? <BallView {...look} top={top} /> : null}
    </View>
  );
});
/** From the middle, where nothing is kicked, to the finger. */
function Sling({ p }) {
  const len = Math.hypot(p.x - p.ax, p.y - p.ay), a = Math.atan2(p.y - p.ay, p.x - p.ax), c = p.on ? powerColor(p.power) : "#CBD5E1";
  return (
    <>
      <View style={{ position: "absolute", left: (p.x + p.ax) / 2 - len / 2, top: (p.y + p.ay) / 2 - 2, width: len, height: 4, borderRadius: 2, backgroundColor: c, opacity: 0.85, transform: [{ rotate: `${a}rad` }] }} />
      <View style={[styles.anchor, { left: p.ax - 11, top: p.ay - 11, borderColor: p.on ? "rgba(255,255,255,0.55)" : "#FFFFFF" }]} />
      <View style={[styles.thumb, { left: p.x - 21, top: p.y - 21, borderColor: c }]} />
    </>
  );
}

const styles = trackStyles({
  top: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  titleBox: { flexShrink: 1, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(10,14,20,0.5)" },
  title: { color: "#FFFFFF", fontSize: 17, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  tip: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700", marginTop: 2, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  lost: { position: "absolute", alignSelf: "center", minWidth: 92, alignItems: "center", paddingHorizontal: 12, paddingTop: 2, paddingBottom: 6, borderRadius: 12, backgroundColor: "rgba(10,14,20,0.7)" },
  lostN: { color: GOLD, fontSize: 34, lineHeight: 40, fontWeight: "900", fontVariant: ["tabular-nums"] },
  lostText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  tally: { alignItems: "center", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(10,14,20,0.6)" },
  tallyText: { color: "#FFFFFF", fontSize: 20, fontWeight: "900", fontVariant: ["tabular-nums"] },
  tallyTime: { color: GOLD, fontSize: 12.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,14,20,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  energy: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4, alignSelf: "flex-start", height: 14 },
  energyTrack: { width: 70, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.22)", overflow: "hidden" },
  energyText: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  type: { padding: 3, borderRadius: 12, backgroundColor: "rgba(10,14,20,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  typeOne: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9 },
  typeText: { color: "#FFFFFF", fontSize: 11.5, fontWeight: "900" },
  cancel: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 6, height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: "rgba(10,14,20,0.72)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  cancelText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "900" },
  name: { position: "absolute", width: 100, textAlign: "center", color: "rgba(255,255,255,0.92)", fontSize: 10.5, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.95)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  order: { position: "absolute", width: 110, textAlign: "center", fontSize: 12, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.95)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  zoom: { position: "absolute", width: 60, paddingVertical: 3, borderRadius: 9, overflow: "hidden", textAlign: "center", color: "#FFFFFF", fontSize: 13, fontWeight: "900", backgroundColor: "rgba(10,14,20,0.66)", fontVariant: ["tabular-nums"] },
  focus: { position: "absolute", width: 72, height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.5)", overflow: "hidden" },
  rest: { position: "absolute", width: 94, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, backgroundColor: "rgba(10,14,20,0.6)" },
  restText: { color: "#FFFFFF", fontSize: 9.5, lineHeight: 12, fontWeight: "900" },
  restTrack: { height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden", marginTop: 1 },
  anchor: { position: "absolute", width: 22, height: 22, borderRadius: 11, borderWidth: 2.5, borderColor: "#FFFFFF" },
  thumb: { position: "absolute", width: 42, height: 42, borderRadius: 21, borderWidth: 3, backgroundColor: "rgba(255,255,255,0.3)" },
  mate: { position: "absolute", width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 9, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#FFFFFF" },
  dot: { position: "absolute", width: 7, height: 7, borderRadius: 4, backgroundColor: "#FFFFFF" },
  target: { position: "absolute", width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: GOLD },
  label: { position: "absolute", width: 220, textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  drop: { position: "absolute", borderWidth: 2.5, borderColor: GOLD },
  dropDot: { position: "absolute", width: 12, height: 8, borderRadius: 6, backgroundColor: GOLD },
  noteWrap: { position: "absolute", left: 20, right: 20, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  noteTitle: { fontSize: 40, fontWeight: "900", textAlign: "center", textShadowColor: "rgba(0,0,0,0.85)", textShadowRadius: 10, textShadowOffset: { width: 0, height: 2 } },
  noteText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", textAlign: "center", marginTop: 4, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
});

export default memo(ArcadeStage);
