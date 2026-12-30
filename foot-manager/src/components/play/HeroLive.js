/**
 * HeroLive — a player career's match while it's on: the ground as a manager
 * sees it (MatchPitch: the walk-out, the stretches, every move, the goals and
 * how they're celebrated), with a star over your own player, who is always the middle of the picture (on the bench too),
 * or seen through his own eyes; and when a moment
 * falls to him, the same picture fills the screen and it's yours to play
 * (ArcadeStage). Used by screens/player/PlayerMatchScreen.js, which has the
 * team news before it and the report after.
 *
 *   engine    a createHeroMatch
 *   finish()  puts the result into the career (once)
 *   onPost()  on to the report
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, BackHandler, Easing, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { TeamBadge } from "../UI";
import MatchPitch, { CAMERA_LABEL, nextCamera } from "../match/MatchPitch";
import FastForwardView from "../match/FastForwardView";
import { LiveMap } from "./MiniMap";
import ShootoutHud, { shootoutTally, teamCode } from "../match/ShootoutHud";
import { MatchCommentary, MatchStats, MatchTabs, possessionOf, useWarmUp } from "../match/MatchPanels";
import YouPanel from "../match/YouPanel";
import { groupGoals } from "../../utils/matchContext";
import { heatMinute, heatSeen, newHeat, spotOf, warmingUp } from "../match/heroNow";
import { PitchStandsToggle } from "../stands/StandsView";
import { attackDir, ballZoneFor, buildGoalScript, buildSlotTable, buildTrophyScript, fastForwardMs, PITCH_L, PITCH_W, scriptForMoment, shapeTarget } from "../../engine/choreographer";
import { PERIOD_CAP } from "../../engine/liveMatchEngine";
import { landscapeMatchLayout } from "../../utils/orientation";
import { crowdGone, leavingLine } from "../../utils/crowdMood";
import { trophyWon } from "../../utils/trophyDay";
import { arcadeFor, heroRating, kickIsHis, settleChance, settleKick, shootoutArcade, simHero, stepHero } from "../../playercareer/pcMatch";
import ArcadeStage from "./ArcadeStage";
import ReplayStage, { ReplayOffer, replayWords } from "./ReplayStage";
import { Btn, Gauge, pcStyles as P, Row } from "./bits";

const PLANS = [
  { id: "push", label: "Go for it", icon: "flame", text: "More of the ball, heavier legs", rate: 1.2, energy: -5 },
  { id: "same", label: "Keep it steady", icon: "remove", text: "As in the first half", rate: 1, energy: 0 },
  { id: "save", label: "Save the legs", icon: "battery-charging", text: "Fewer chances, more left in the tank", rate: 0.8, energy: 7 },
];
const LIVE = ["1H", "2H", "ET1", "ET2"];
const OFFER = 6; // seconds the replay of his goal is offered for once they've done celebrating
// Under the pitch: his own tab, and the two every match has (match/MatchPanels.js)
const TABS = [{ id: "you", label: "You", testID: "pm-tab-you" }, { id: "feed", label: "Commentary", testID: "pm-tab-feed" }, { id: "stats", label: "Stats", testID: "pm-tab-stats" }];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const other = (s) => (s === "home" ? "away" : "home");
const kept = { speed: 1, camera: "wide", eyes: false, track: "player" }; // (remembered from match to match)

/** The two sides as they were before the changes still to be shown (the match is played a minute at a time, and seen after). */
function sidesBefore(eng, later) {
  const sides = { home: eng.home.onPitch, away: eng.away.onPitch };
  [...later].reverse().filter((x) => x.kind === "substitution" && x.players?.out).forEach(({ side, players }) => {
    const back = (eng[side].used || []).find((p) => p.id === players.out);
    if (back) sides[side] = sides[side].map((p) => (p.id === players.in ? back : p));
  });
  return sides;
}

export default function HeroLive({ engine: eng, state, game, setting, size, insets, headerEdge, nation, pc, finish, onPost }) {
  const W = size.windowWidth - size.side.left - size.side.right, H = size.height, top = insets.top || 0;
  const [speed, setSpeed] = useState(kept.speed);
  const [camera, setCamera] = useState(kept.camera);
  const [track, setTrack] = useState(kept.track); // who the camera on the pitch goes with: "player" | "ball"
  const [onHim, setOnHim] = useState(kept.eyes); // the match through his own eyes
  const { warming, onStage, end: endWarmUp } = useWarmUp(true); // the walk-out and the warm-up: always the pitch
  const [due, setDue] = useState(false); // his own substitution is played but not seen yet
  const [paused, setPaused] = useState(false);
  const [rush, setRush] = useState(false); // on to the next moment that is his
  const [ff, setFf] = useState(null); // { zone, comment } while minutes fly by
  const [half, setHalf] = useState(false);
  const [pens, setPens] = useState(null);
  const [moment, setMoment] = useState(null); // { camera } his moment: the pitch is the whole screen
  const [playing, setPlaying] = useState(false); // … and in his hands
  const [wipe, setWipe] = useState(null); // { title } between the two
  const [flash, setFlash] = useState(null); // what the last one came to
  const [offer, setOffer] = useState(null); // { wait } his goal: see it again?
  const [replay, setReplay] = useState(null); // { clip, words, label } … it's on
  const [ending, setEnding] = useState(null), [trophy, setTrophy] = useState(null);
  const [tab, setTab] = useState("you");
  const [display, setDisplay] = useState({ minute: 0, period: "1H", home: 0, away: 0, lines: 0, v: 0 });
  const pitch = useRef(null), stage = useRef(null), L = useRef({ mounted: true, heat: newHeat(), spots: [] }).current;
  Object.assign(L, { speed, rush, paused, half });
  const bump = () => setDisplay((d) => ({ ...d, v: d.v + 1 }));

  // ── Where things go ──
  const land = size.landscape ? landscapeMatchLayout(W, H - top - (insets.bottom || 0), { reserve: 8 }) : null;
  const boardH = top + 58;
  const win = useMemo(() => {
    if (moment) return null;
    if (land) return { x: 0, y: top + Math.max(0, Math.round((H - top - (insets.bottom || 0) - land.pitchH) / 2)), width: land.pitchW, height: land.pitchH };
    const width = Math.min(W, 820);
    return { x: Math.round((W - width) / 2), y: boardH, width, height: Math.round(width * 0.6) };
  }, [moment, land?.pitchW, land?.pitchH, W, H, top, boardH, insets.bottom]); // eslint-disable-line react-hooks/exhaustive-deps

  const kits = setting.kits, roster = useMemo(() => Object.fromEntries(["home", "away"].flatMap((k) => [...eng[k].onPitch, ...eng[k].bench]).map((p) => [p.id, p])), [eng]);
  const makeCtx = useCallback((period) => ({
    dirs: { home: attackDir("home", period), away: attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch }, formations: { home: eng.home.formation, away: eng.away.formation }, bench: { home: eng.home.bench, away: eng.away.bench },
    roster, names: { home: eng.home.name, away: eng.away.name }, pace: game.conditions?.effects?.move || 1,
    ball: pitch.current?.getBall() || { x: 52.5, y: 34, z: 0 }, positions: pitch.current?.getPositions() || {}, places: pitch.current?.getPlaces?.(), walkout: true,
  }), [eng, roster, game]);
  const onCue = useCallback((cue) => {
    if (!cue?.pens) return;
    setPens((p) => {
      const cur = p || { shown: 0, current: null, done: null };
      if (cue.pens === "start") return { shown: 0, current: null, done: null };
      if (cue.pens === "up") return { ...cur, current: { n: cue.n, side: cue.side, name: cue.name } };
      if (cue.pens === "kick") return { ...cur, shown: Math.max(cur.shown, (cue.n ?? 0) + 1), current: { n: cue.n, side: cue.side, name: cue.name } };
      return cue.pens === "end" ? { ...cur, current: null, done: cue.side || null } : cur;
    });
  }, []);
  const onGoal = useCallback((side) => setDisplay((d) => ({ ...d, [side]: Math.min(d[side] + 1, eng.score[side]) })), [eng]);

  /** Everybody on the pitch and the ball, as it's drawn just now (LiveMap). */
  const mapLook = useCallback(() => {
    const at = pitch.current?.getPositions(), b = pitch.current?.getBall();
    if (!at || !b) return null;
    const us = eng.hero.side, list = ["home", "away"].flatMap((k) => eng[k].onPitch.filter((p) => at[p.id]).map((p) => ({ us: k === us, x: at[p.id].x, y: at[p.id].y, hero: p.id === eng.hero.id })));
    return { list, ball: b };
  }, [eng]);

  // ── Where he's been ──
  const heroAt = useCallback(() => pitch.current?.getPositions()?.[eng.hero.id] || null, [eng]);
  useEffect(() => {
    // Twice a second, from the pitch itself
    const id = setInterval(() => {
      // (not while they celebrate, walk out or line up again: only the match itself)
      const refs = pitch.current?.refs?.(), pl = refs?.playRef.current, scene = !!refs?.stageRef.current || ["celebrate", "kickoff"].includes(pl?.script?.frames?.[pl.idx]?.mode);
      const p = !scene && !L.paused && !L.half && !L.ff && !L.over && !L.warming && !L.due && eng.hero.on && LIVE.includes(L.period) ? heroAt() : null;
      const me = L.chance && !L.chance.result && L.chance.heroP; // (in his own hands: engine/arcade.js knows, always towards the right)
      if (me) heatSeen(L.heat, me.u, me.v, 1);
      else if (p && !L.busy) heatSeen(L.heat, p.x, p.y, attackDir(eng.hero.side, L.period));
    }, 250);
    return () => clearInterval(id);
  }, [eng, heroAt, L]);
  /** The minutes that fly by: where his place in the side was, with the ball where it was. */
  const heatOf = useCallback((mo, z) => {
    const h = eng.hero, s = eng[h.side], slot = h.on && z ? buildSlotTable(s.onPitch, s.formation)?.[h.id] : null;
    if (!slot) return;
    const d = attackDir(h.side, mo.period), bd = attackDir(z.side, mo.period);
    // (the ball goes up and down and from side to side in that time, and he goes with it)
    for (let i = 0; i < 6; i++) {
      const ax = Math.max(6, Math.min(99, z.ax + (i - 2.5) * 6)), y = PITCH_W * (0.2 + (((mo.minute * 37 + i * 23) % 61) / 100));
      const p = shapeTarget(slot, d, { x: bd > 0 ? ax : PITCH_L - ax, y }, z.side === h.side, "play");
      heatSeen(L.heat, p.x, p.y, d);
    }
  }, [eng, L]);

  // ── His moment ──
  /** The whole screen, his hands on it, and back to the match. play(onResult) → Promise(A) */
  const takeOver = useCallback(async (A, title, settle) => {
    L.rush = false;
    setRush(false);
    setWipe({ title });
    await sleep(430);
    if (!L.mounted) return null;
    setFf(null);
    pitch.current?.hold(true);
    // (minutes that flew by may have had substitutions in them, his own too: the pitch still has the old eleven)
    if (LIVE.includes(eng.period)) pitch.current?.resume(makeCtx(eng.period));
    setMoment({ camera: "play" });
    setPlaying(true);
    await sleep(70); // (the picture has its new size before anybody moves)
    setTimeout(() => L.mounted && setWipe(null), 90);
    let note = null;
    const sides = { home: [...eng.home.onPitch], away: [...eng.away.onPitch] };
    if (stage.current) {
      await stage.current.begin(A, {
        roster, ...sides, formations: { home: eng.home.formation, away: eng.away.formation },
        onResult: (done) => {
          note = settle(done);
          bump();
          return note;
        },
      });
    } else note = settle(A);
    if (!L.mounted) return null;
    setPlaying(false);
    pitch.current?.hold(false);
    return note;
  }, [eng, roster, makeCtx, L]);
  const backToMatch = useCallback(async (spot) => {
    setWipe({ title: null });
    await sleep(330);
    if (!L.mounted) return;
    setMoment(null);
    if (spot) pitch.current?.resume(makeCtx(eng.period), spot);
    await sleep(60);
    setWipe(null);
  }, [eng, makeCtx, L]);

  // ── His goals again (engine/arcadeReplay.js) ──
  /** What he said to the offer: "replay" | "go". */
  const pick = useCallback((what) => {
    L.pick = what;
    pitch.current?.skipScene?.(); // (they're still celebrating)
    L.picked?.();
  }, [L]);
  const showReplay = useCallback((it, label) => new Promise((resolve) => {
    L.replayed = () => {
      L.replayed = null;
      setReplay(null);
      resolve();
    };
    setReplay({ ...it, words: replayWords(it.clip, it.minute), label });
  }), [L]);
  /** From his list of moments: the match waits where it is. */
  const openReplay = useCallback(async (it) => {
    if (L.replay || L.busy || L.ff || L.rush || L.half || L.over || L.warming) return;
    L.replay = true;
    setWipe({ title: null });
    await sleep(330);
    if (!L.mounted) return;
    setMoment({ camera: "play" });
    await sleep(70);
    setTimeout(() => L.mounted && setWipe(null), 90);
    await showReplay(it, "Back to the match");
    setWipe({ title: null });
    await sleep(330);
    if (!L.mounted) return;
    setMoment(null);
    await sleep(60);
    setWipe(null);
    L.replay = false;
  }, [L, showReplay]);

  const playChance = useCallback(async () => {
    const chance = eng.hero.chance, before = eng.moments.length, period = eng.period, A = arcadeFor(eng, chance);
    const lines = eng.commentary.length;
    setDisplay((d) => ({ ...d, minute: chance.minute, lines }));
    L.chance = A;
    const note = await takeOver(A, "YOUR MOMENT", (done) => settleChance(eng, done));
    L.chance = null;
    if (!L.mounted) return;
    setFlash(note);
    // (a goal of his, or one he laid on)
    const again = A.clip && note && [A.clip.by, A.clip.assist].includes(eng.hero.id) ? { clip: A.clip, minute: note.minute } : null;
    if (again) (eng.clips = eng.clips || new Map()).set(note, again); // (with the match, never in a save)
    A.clip = null;
    const spot = spotOf(A, note?.tone);
    if (spot) L.spots.push(spot);
    const r = A.result || {}, goal = r.type === "goal" || r.type === "conceded";
    // (a penalty somebody else takes is still to be seen: its line waits)
    if (eng.moments.length === before) setDisplay((d) => ({ ...d, lines: eng.commentary.length }));
    if (goal && pitch.current) {
      const side = r.type === "goal" ? eng.hero.side : other(eng.hero.side), g = [...eng.events].reverse().find((e) => e.type === "goal");
      const ctx = makeCtx(period);
      L.pick = null;
      if (again) setOffer({ wait: false });
      await pitch.current.play(buildGoalScript({ side, scorerId: g?.playerId, scorerName: g?.player, assistName: g?.assist, penalty: g?.how === "penalty" || g?.penalty, score: { ...eng.score }, minute: eng.minute, id: eng.minute * 7 + eng.score.home + eng.score.away }, ctx), ctx);
      if (!L.mounted) return;
      if (again) {
        if (!L.pick) {
          setOffer({ wait: true });
          await new Promise((resolve) => {
            L.picked = resolve;
            setTimeout(resolve, OFFER * 1000);
          });
          L.picked = null;
          if (!L.mounted) return;
        }
        setOffer(null);
        if (L.pick === "replay") await showReplay(again);
        if (!L.mounted) return;
      }
      await backToMatch(null);
    } else {
      const c = pitch.current?.getBall(), won = !["cleared", "lost", "claimed", "saved", "wide", "out", "offside"].includes(r.type);
      const holder = won ? eng.hero.side : other(eng.hero.side), d2 = attackDir(holder, period);
      await backToMatch({ side: holder, ax: Math.max(12, Math.min(70, d2 > 0 ? c?.x ?? 50 : PITCH_L - (c?.x ?? 50))) });
    }
    setDisplay((d) => ({ ...d, home: eng.moments.length === before ? eng.score.home : d.home, away: eng.moments.length === before ? eng.score.away : d.away }));
  }, [eng, takeOver, backToMatch, makeCtx, showReplay, L]);

  const playKick = useCallback(async (mo) => {
    onCue({ pens: "up", n: mo.n, side: mo.side, name: mo.takerName });
    await takeOver(shootoutArcade(eng, mo), mo.players.taker === eng.hero.id ? "YOUR KICK" : "SAVE IT", (done) => settleKick(eng, mo, done));
    if (!L.mounted) return;
    const now = eng.moments.find((x) => x.kind === "shootout_kick" && x.n === mo.n);
    onCue({ pens: "kick", n: mo.n, side: mo.side, name: mo.takerName });
    setDisplay((d) => ({ ...d, lines: Math.max(d.lines, now?.commentaryEnd || 0) }));
    await backToMatch(null);
  }, [eng, takeOver, backToMatch, onCue, L]);

  // ── The match ──
  const run = useCallback(async () => {
    let idx = eng.moments.length;
    const queue = [];
    const pull = () => {
      while (idx < eng.moments.length) {
        const mo = eng.moments[idx++];
        if (mo.commentaryEnd == null) mo.commentaryEnd = eng.commentary.length;
        if (mo.momentum == null) mo.momentum = eng.momentum;
        queue.push(mo);
      }
    };
    const step = () => {
      stepHero(eng);
      pull();
    };
    while (L.mounted && !L.over) {
      if (L.paused || L.half || L.replay) {
        await sleep(120);
        continue;
      }
      pull();
      if (!queue.length) {
        if (eng.hero.chance) {
          L.busy = true;
          await playChance();
          L.busy = false;
          continue;
        }
        if (eng.period === "FT") {
          L.end?.();
          break;
        }
        if ((eng.period === "HT" || eng.period === "ETB") && eng._breakShown !== eng.period) {
          eng._breakShown = eng.period;
          if (L.rush) continue; // (straight on to his next moment: the plan stays as it was)
          setFf(null);
          L.half = true;
          setHalf(true);
          continue;
        }
        step();
        continue;
      }
      const mo = queue.shift(), next = queue[0] || null;
      setDue(queue.some((x) => x.kind === "substitution" && [x.players?.in, x.players?.out].includes(eng.hero.id)));
      // On to his next moment: everything before it flies by, goals and half-time too (a shootout doesn't)
      if (L.rush && mo.period !== "PENS" && mo.kind !== "fulltime" && !L.warming) {
        const z = ballZoneFor(mo), dir = z ? attackDir(z.side, mo.period) : 1, said = eng.commentary[(mo.commentaryEnd || eng.commentary.length) - 1];
        L.ff = true;
        heatOf(mo, z);
        heatMinute(L.heat, mo.minute);
        setFf({ zone: z ? { side: z.side, x: (dir > 0 ? z.ax : PITCH_L - z.ax) / PITCH_L } : null, comment: said && said.kind !== "whistle" ? said.text : null });
        const goal = mo.outcome === "goal" && mo.side;
        if (goal) onGoal(goal);
        setDisplay((d) => ({ ...d, minute: mo.minute, period: mo.period, lines: Math.max(d.lines, mo.commentaryEnd || 0), momentum: mo.momentum }));
        await sleep(goal ? 1100 : fastForwardMs(mo) * 0.4);
        continue;
      }
      if (L.rush && !L.warming) {
        L.rush = false;
        setRush(false);
      }
      if (L.ff) {
        L.ff = false;
        const z = ballZoneFor(mo);
        pitch.current?.resume({ ...makeCtx(mo.period), onPitch: sidesBefore(eng, [mo, ...queue]) }, z ? { side: z.side, ax: Math.min(z.ax, 60) } : {});
        setFf(null);
      }
      heatMinute(L.heat, mo.minute);
      setDisplay((d) => ({ ...d, minute: mo.minute, period: mo.period }));
      if (kickIsHis(eng, mo)) {
        L.busy = true;
        await playKick(mo);
        L.busy = false;
        // (the kicks after it may not be the ones there were)
        queue.length = 0;
        idx = eng.moments.findIndex((x) => x.kind === "shootout_kick" && x.n === mo.n) + 1;
        continue;
      }
      const ctx = { ...makeCtx(mo.period), onPitch: sidesBefore(eng, queue), next }, script = scriptForMoment(mo, "full", ctx);
      if (pitch.current) await pitch.current.play(script, ctx);
      else await sleep(110 / L.speed);
      if (!L.mounted) break;
      if (mo.kind === "kickoff") endWarmUp();
      if (mo.kind === "shootout_start") onCue({ pens: "up", n: 0, side: eng.shootout?.first, name: eng.shootout?.kicks?.[0]?.name });
      if (mo.kind === "shootout_kick") onCue({ pens: "kick", n: mo.n, side: mo.side, name: mo.takerName });
      if (mo.kind === "shootout_end") onCue({ pens: "end", side: mo.side });
      setDisplay((d) => ({ ...d, lines: Math.max(d.lines, mo.commentaryEnd || eng.commentary.length), momentum: mo.momentum ?? eng.momentum }));
    }
  }, [eng, makeCtx, onCue, onGoal, playChance, playKick, endWarmUp, heatOf, L]);
  /** The match, whatever happens: a move that can't be shown is left out, and the rest goes on. */
  const loop = useCallback(async () => {
    if (L.running) return;
    L.running = true;
    for (let bad = 0; L.mounted && !L.over;) {
      try {
        await run();
        break;
      } catch (e) {
        console.warn("match:", e?.message || e);
        if (!L.mounted || L.over) break;
        L.busy = L.ff = false;
        pitch.current?.hold(false);
        setPlaying(false);
        setMoment(null);
        setWipe(null);
        setFf(null);
        setOffer(null);
        setReplay(null);
        if (eng.hero.chance) settleChance(eng, {});
        if (++bad > 3) {
          simHero(eng);
          L.end?.();
          break;
        }
        setDisplay((d) => ({ ...d, home: eng.score.home, away: eng.score.away, minute: eng.minute, lines: eng.commentary.length }));
        await sleep(200);
      }
    }
    L.running = false;
  }, [eng, run, L]);

  // ── The end ──
  const stateNow = useRef(state);
  stateNow.current = state;
  L.end = () => {
    if (L.over) return;
    L.over = true;
    setFf(null);
    setDisplay((d) => ({ ...d, home: eng.score.home, away: eng.score.away, period: "FT", lines: eng.commentary.length }));
    setEnding(stateNow.current);
    finish();
  };
  useEffect(() => {
    if (!ending || trophy) return undefined;
    let won = null;
    try {
      won = nation ? null : trophyWon(ending, state, game.match);
    } catch (e) {
      won = null; // never in the way of the result
    }
    if (won && pitch.current) return void setTrophy(won);
    const id = setTimeout(onPost, state !== ending ? 250 : 1500);
    return () => clearTimeout(id);
  }, [ending, state, trophy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!trophy) return;
    const side = game.side, mine = eng[side], ctx = makeCtx("2H");
    const script = buildTrophyScript({ side, captain: pc.captain && mine.onPitch.some((p) => p.id === pc.heroId) ? pc.heroId : mine.captain, name: trophy.name, look: trophy.look, colors: [kits[side]], extras: mine.bench || [] }, ctx);
    Promise.resolve(pitch.current ? pitch.current.play(script, ctx) : null).then(() => L.mounted && onPost());
  }, [trophy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    L.mounted = true;
    const id = setTimeout(() => {
      pitch.current?.reset(makeCtx("1H"));
      loop();
    }, 50);
    return () => {
      L.mounted = false;
      clearTimeout(id);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), 5200);
    return () => clearTimeout(t);
  }, [flash]);

  // Out of the match (never out of a moment that is his)
  const leave = useCallback(() => {
    if (L.busy || L.over || L.replay) return;
    Alert.alert("Leave the match?", "The rest will be played for you, and the result counts.", [
      { text: "Stay", style: "cancel" },
      { text: "Play it out", onPress: () => {
        if (L.busy || L.over) return;
        L.over = true;
        simHero(eng);
        finish();
        onPost();
      } },
    ]);
  }, [eng, finish, onPost, L]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  // ── The crowd ──
  const winner = trophy ? game.side : null;
  const gone = useMemo(() => crowdGone({ home: display.home, away: display.away }, display.minute || 0, winner), [display.home, display.away, display.minute, winner]);
  const goneBefore = useRef(null);
  useEffect(() => {
    const line = !trophy ? leavingLine(goneBefore.current, gone, { home: game.home?.shortName || game.home?.name, away: game.away?.shortName || game.away?.name }) : null;
    goneBefore.current = gone;
    if (line) eng.commentary.push({ minute: display.minute || 0, period: display.period, text: line, kind: "info" });
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── What's on the screen ──
  const h = eng.hero, rating = heroRating(eng), energy = eng[h.side].fitness[h.id] ?? 100, cap = PERIOD_CAP[display.period] || 90;
  L.warming = warming;
  L.due = due;
  L.period = display.period;
  const clock = ["HT", "FT", "PENS"].includes(display.period) ? display.period : `${Math.min(display.minute, cap)}'${display.minute > cap ? `+${display.minute - cap}` : ""}`;
  const boardMin = Math.floor((display.minute || 0) / 5) * 5;
  const screens = useMemo(() => ({ home: teamCode(game.home), away: teamCode(game.away), h: display.home, a: display.away, awayColor: kits.away, clock: display.period === "HT" ? "HALF TIME" : display.period === "FT" ? "FULL TIME" : `${boardMin}'` }), [display.home, display.away, display.period, boardMin, kits, game]);
  const poss = possessionOf(eng);
  const tally = pens && eng.shootout ? shootoutTally(eng.shootout, pens.shown) : null;
  const goals = (side) => eng.events.filter((e) => e.type === "goal" && e.teamId === eng[side].teamId).slice(0, display[side]);
  const scorers = (side) => groupGoals(goals(side), { short: false }).map((g) => `${g.name} ${g.minutes}`).join(" · ");
  const goalsH = scorers("home"), goalsA = scorers("away"), momentum = display.momentum || 0;
  // Not on the pitch: on the bench (before he comes on, or taken off), or in the stands when he isn't in the squad; sent off, he's gone in
  const on = due ? !h.on : h.on, coming = due && h.on, seen = useMemo(() => (coming ? { ...eng, hero: { ...h, on: false, onAt: null, planned: h.onAt } } : eng), [coming, eng, h, display.v]);
  const up = coming || warmingUp(eng, display.minute || 0, display.period), place = on || trophy || h.stats.red ? null : h.day.slot === "bench" || h.offAt != null ? "bench" : "stands";
  const mate = useMemo(() => (place === "bench" ? { id: h.id, side: h.side, player: roster[h.id], up } : null), [place, up, roster]); // eslint-disable-line react-hooks/exhaustive-deps
  const choice = !ending && !trophy && !h.stats.red, him = onHim && choice;
  const done = h.on && h.leaves != null && h.leaves <= 46; // (the first half was all of it)
  const status = on ? null : h.offAt != null ? (h.hurt ? "Off injured" : h.stats.red ? "Sent off" : `Taken off after ${h.offAt} minutes`) : h.day.slot === "bench" ? (up ? "Warming up" : "On the bench") : "Watching from the stands";
  const teamName = (t) => t?.shortName || t?.displayName || t?.name;

  const board = (
    <View style={[st.board, land ? { paddingTop: 6 } : { height: boardH, paddingTop: top + 4 }]}>
      <View style={st.boardSide}>
        <TeamBadge teamName={game.home?.name} teamColor={kits.home} logoUrl={game.home?.teamLogoUrl} size={30} nation={nation ? game.home?.name : undefined} />
        <Text style={st.boardName} numberOfLines={2} asWritten>{teamName(game.home)}</Text>
      </View>
      <View style={{ alignItems: "center", minWidth: 84 }}>
        <Text style={st.score} asWritten testID="pm-score">{display.home} - {display.away}</Text>
        <Text style={st.clock} asWritten testID="pm-clock">{tally ? `${tally.home}-${tally.away} pens` : clock}</Text>
      </View>
      <View style={[st.boardSide, { justifyContent: "flex-end" }]}>
        <Text style={[st.boardName, { textAlign: "right" }]} numberOfLines={2} asWritten>{teamName(game.away)}</Text>
        <TeamBadge teamName={game.away?.name} teamColor={kits.away} logoUrl={game.away?.teamLogoUrl} size={30} nation={nation ? game.away?.name : undefined} />
      </View>
    </View>
  );
  const controls = (
    <View style={st.controls}>
      <TouchableOpacity testID="pm-pause" style={st.ctrl} onPress={() => setPaused((p) => !p)} accessibilityLabel={paused ? "Play" : "Pause"}><Ionicons name={paused ? "play" : "pause"} size={15} color={theme.colors.textPrimary} /></TouchableOpacity>
      {[1, 2, 4].map((v, i) => (
        <TouchableOpacity key={v} testID={`pm-pace-${i + 1}`} style={[st.ctrl, speed === v && st.ctrlOn]} onPress={() => { kept.speed = v; setSpeed(v); }}><Text style={[st.ctrlText, speed === v && { color: "#FFFFFF" }]}>{v}×</Text></TouchableOpacity>
      ))}
      {warming || him ? null : <TouchableOpacity testID="pm-camera" style={[st.ctrl, st.wide]} onPress={() => setCamera((c) => (kept.camera = nextCamera(c)))} accessibilityLabel="Change the camera"><Ionicons name="videocam" size={12} color={theme.colors.textSecondary} /><Text style={st.ctrlText}>{CAMERA_LABEL[camera]}</Text></TouchableOpacity>}
      {warming || him || !on ? null : (
        <TouchableOpacity testID="pm-track" style={[st.ctrl, st.wide]} onPress={() => setTrack((t) => (kept.track = t === "ball" ? "player" : "ball"))} accessibilityLabel={track === "ball" ? "The camera follows the ball. Follow your player" : "The camera follows your player. Follow the ball"}>
          <Ionicons name={track === "ball" ? "football" : "person"} size={12} color={theme.colors.textSecondary} /><Text style={st.ctrlText}>{track === "ball" ? "Ball" : "Player"}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity testID="pm-leave" style={st.ctrl} onPress={leave} accessibilityLabel="Leave the match"><Ionicons name="exit-outline" size={16} color={theme.colors.textSecondary} /></TouchableOpacity>
    </View>
  );
  const watching = !half && !ending;
  const panel = (
    <>
      <View style={st.momentum}><View style={[st.momentumFill, { backgroundColor: theme.legible(momentum >= 0 ? kits.home : kits.away), left: momentum >= 0 ? "50%" : `${50 + momentum / 2}%`, width: `${Math.abs(momentum) / 2}%` }]} /><View style={st.momentumMid} /></View>
      {goalsH || goalsA ? <View style={st.goals}>{goalsH ? <Text style={st.scorers} testID="pm-scorers-home" asWritten>{goalsH}</Text> : null}{goalsA ? <Text style={[st.scorers, { textAlign: "right" }]} testID="pm-scorers-away" asWritten>{goalsA}</Text> : null}</View> : null}
      {controls}
      <MatchTabs tabs={TABS} value={tab} onChange={setTab} />
      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 30 }}>
        {tab === "you" ? (
          <YouPanel eng={seen} pc={pc} state={state} minute={display.minute || 0} nation={nation} status={status} up={up} flash={flash} heat={L.heat} spots={L.spots} plan={PLANS.find((p) => p.id === h.plan)?.label} color={kits[h.side]} onReplay={rush || ff || !watching || warming ? null : openReplay} />
        ) : tab === "feed" ? <MatchCommentary lines={eng.commentary} shown={display.lines} /> : <MatchStats eng={eng} homeColor={kits.home} awayColor={kits.away} />}
      </ScrollView>
      <View style={[st.foot, { paddingBottom: Math.max(insets.bottom || 0, 8) }, land ? headerEdge : null]}>
        <Btn testID="pm-rush" label={rush ? "On the way…" : h.on || h.planned != null ? "My next moment" : "To the final whistle"} icon="play-skip-forward" style={{ flex: 1 }} disabled={!watching || rush || !LIVE.includes(eng.period)} onPress={() => {
          pitch.current?.skipScene?.(); // (the walk out, a celebration)
          setRush(true);
        }} />
      </View>
    </>
  );

  // The small map in the picture's bottom left corner; what the picture says itself goes beside it
  // (no win: one of his moments has the whole screen)
  const mapped = !!win && !ff && !pens && !warming && watching && !trophy, mapW = mapped ? Math.round(Math.min(win.width * 0.27, 132)) : 0, mapX = 8 + (land ? size.edge?.left || 0 : 0);
  return (
    <View style={{ flex: 1, backgroundColor: "#0A0A0A" }} testID="player-match">
      <MatchPitch
        ref={pitch} width={W} height={H} win={win} noteLeft={mapped ? mapX + mapW + 8 : mapX} star={replay ? null : pc.heroId} track={track} mate={mate}
        look={setting.look} homeColor={kits.home} awayColor={kits.away} homeKit={kits.homeKit} awayKit={kits.awayKit} clubName={game.home?.name}
        paused={paused || half} speed={moment ? 1 : rush ? 7 : speed} camera={moment ? moment.camera : him ? (place === "stands" ? "stands" : "eyes") : warming ? "wide" : camera} conditions={game.conditions} minute={display.minute || 0} score={screens} gone={gone}
        onGoalShown={onGoal} onCue={onCue} onStage={onStage} active={!ff}
      />
      {moment ? null : (
        <>
          {land ? null : <View style={{ position: "absolute", left: 0, right: 0, top: 0 }}>{board}</View>}
          <View style={land ? [st.panel, { left: land.pitchW, top: 0, right: 0, bottom: 0, paddingTop: top }] : [st.panel, { left: 0, right: 0, top: win.y + win.height, bottom: 0 }]}>
            {land ? board : null}
            {panel}
          </View>
          {choice && !ff ? <PitchStandsToggle value={onHim} onChange={(v) => setOnHim((kept.eyes = v))} other="Player" style={[{ position: "absolute", right: W - win.x - win.width + 8 }, pens ? { top: win.y + win.height - 38 } : { top: win.y + 8 }]} /> : null}
          {mapped ? <LiveMap look={mapLook} us={kits[h.side]} them={kits[other(h.side)]} width={mapW} style={{ left: win.x + mapX, bottom: H - win.y - win.height + 8 }} /> : null}
          {ff ? (
            <View style={{ position: "absolute", left: win.x, top: win.y }} testID="pm-ff">
              <FastForwardView width={win.width} height={win.height} clock={clock} homeName={teamName(game.home)} awayName={teamName(game.away)} homeColor={kits.home} awayColor={kits.away} homeScore={display.home} awayScore={display.away} zone={ff.zone} possHome={poss} comment={ff.comment} paused={paused} />
            </View>
          ) : null}
          {pens && eng.shootout && !ff ? <ShootoutHud so={eng.shootout} pens={pens} homeName={teamCode(game.home)} awayName={teamCode(game.away)} homeColor={kits.home} awayColor={kits.away} fullName={{ home: game.home?.name, away: game.away?.name }} style={{ position: "absolute", top: win.y + 6, left: win.x + 8, width: win.width - 16 }} /> : null}
        </>
      )}
      <ArcadeStage
        ref={stage} pitch={pitch} width={W} height={H} landscape={size.landscape} edge={size.edge} topPad={Math.max(top, 6) + 36}
        kits={kits} conditions={game.conditions} minute={display.minute} visible={playing} onCamera={(c) => setMoment({ camera: c })}
      />
      {moment ? (
        <View pointerEvents="none" style={[st.strip, { top: Math.max(top, 6) }]} testID="pm-strip">
          <View style={[st.chip, { backgroundColor: kits.home }]} />
          <Text asWritten style={st.stripText}>{teamCode(game.home)} {display.home}-{display.away} {teamCode(game.away)}</Text>
          <View style={[st.chip, { backgroundColor: kits.away }]} />
          <Text asWritten style={[st.stripText, { color: "#FFC928" }]}>{clock}</Text>
          {rating && h.onAt != null ? <Text asWritten style={[st.stripText, { color: "#FFFFFF" }]}>★ {rating.toFixed(1)}</Text> : null}
        </View>
      ) : null}
      {offer && moment && !replay ? <ReplayOffer wait={offer.wait} left={OFFER} bottom={insets.bottom || 0} onReplay={() => pick("replay")} onGo={() => pick("go")} /> : null}
      {replay ? (
        <ReplayStage
          key={replay.words.text} clip={replay.clip} words={replay.words} pitch={pitch} width={W} height={H} landscape={size.landscape} edge={size.edge} insets={insets} topPad={Math.max(top, 6) + 36}
          kits={kits} onDone={() => L.replayed?.()} doneLabel={replay.label}
        />
      ) : null}
      <Wipe wipe={wipe} name={pc.short} />
      {half ? (
        <View style={st.over} testID="pm-half">
          <View style={[P.card, st.halfCard]}>
            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              <Text style={st.halfTitle}>{eng.aet || display.minute >= 90 ? "Extra time" : "Half-time"}</Text>
              <Text style={st.halfScore} asWritten>{teamName(game.home)} {display.home} - {display.away} {teamName(game.away)}</Text>
              <Text style={[P.p, { marginTop: 3, textAlign: "center" }]}>{halfWords(eng, rating)}</Text>
              {h.on ? <Gauge icon="flash" label="Energy left" value={energy} text={`${Math.round(energy)}%`} /> : null}
              {(h.on && !done ? PLANS : []).map((p) => (
                <Row key={p.id} testID={`half-${p.id}`} icon={p.icon} title={p.label} text={p.text} chevron onPress={() => {
                  h.rate *= p.rate;
                  h.plan = p.id;
                  eng[h.side].fitness[h.id] = Math.max(20, Math.min(100, (eng[h.side].fitness[h.id] ?? 80) + p.energy));
                  setHalf(false);
                }} />
              ))}
              {!h.on || done ? <Btn testID="half-go" label={eng.aet ? "Extra time" : "Second half"} icon="play" onPress={() => setHalf(false)} style={{ marginTop: 8 }} /> : null}
            </ScrollView>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Into his moment and out of it: a dark sweep with his star. */
function Wipe({ wipe, name }) {
  const v = useRef(new Animated.Value(0)).current, last = useRef(null), [up, setUp] = useState(false);
  if (wipe) last.current = wipe;
  useEffect(() => {
    if (wipe) setUp(true);
    Animated.timing(v, { toValue: wipe ? 1 : 0, duration: wipe ? 260 : 340, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    const id = wipe ? null : setTimeout(() => setUp(false), 380);
    return () => id && clearTimeout(id);
  }, [!!wipe]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!up && !wipe) return null;
  const title = last.current?.title;
  return (
    <Animated.View pointerEvents={wipe ? "auto" : "none"} style={[StyleSheet.absoluteFill, st.wipe, { opacity: v }]} testID="pm-wipe">
      <Animated.View style={{ alignItems: "center", transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
        <Text asWritten style={[st.wipeStar, !title && { fontSize: 40, lineHeight: 48 }]}>★</Text>
        {title ? <Text asWritten style={st.wipeText}>{title}</Text> : null}
        {title ? <Text asWritten style={st.wipeName}>{name}</Text> : null}
      </Animated.View>
    </Animated.View>
  );
}

function halfWords(m, rating) {
  const h = m.hero, d = m.score[h.side] - m.score[other(h.side)];
  if (h.on && h.leaves != null && h.leaves <= 46) return "\"That's your day done, as we said. Good work. Shower, ice, home.\"";
  if (!h.on && h.planned != null && h.planned <= 46) return "\"You're on. Forty-five minutes: use them.\"";
  if (!h.on) return d < 0 ? "\"Get stripped. We'll need you.\"" : "\"Stay ready. You'll get your minutes.\"";
  if (rating >= 7.6) return d < 0 ? "\"You're the only one playing. Drag them with you.\"" : "\"Whatever you had for breakfast, have it again next week.\"";
  if (rating < 6) return "\"Head up. Next ball, simple. Then the one after that.\"";
  return d > 0 ? "\"Good. Same again, and no silly business at the back.\"" : d < 0 ? "\"We're a goal away from a different game. Who wants it?\"" : "\"It's there for us. One moment. It could be yours.\"";
}

const st = trackStyles({
  board: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 6, backgroundColor: "#16181D" },
  boardSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7 },
  boardName: { flexShrink: 1, color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  score: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", fontVariant: ["tabular-nums"] },
  clock: { color: "#FFC94A", fontSize: 11.5, fontWeight: "900" },
  panel: { position: "absolute", backgroundColor: theme.colors.primary },
  momentum: { height: 5, backgroundColor: theme.colors.surfaceSecondary },
  momentumFill: { position: "absolute", top: 0, bottom: 0 },
  momentumMid: { position: "absolute", left: "50%", top: 0, bottom: 0, width: 1.5, backgroundColor: theme.colors.textTertiary },
  goals: { flexDirection: "row", gap: 14, paddingHorizontal: 12, paddingTop: 6 },
  scorers: { flex: 1, color: theme.colors.textSecondary, fontSize: 10.5, lineHeight: 14 },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12, paddingTop: 8 },
  ctrl: { minWidth: 34, height: 32, paddingHorizontal: 7, borderRadius: 9, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  ctrlOn: { backgroundColor: theme.colors.accent },
  ctrlText: { fontSize: 12, fontWeight: "900", color: theme.colors.textSecondary },
  wide: { flexGrow: 1 },
  foot: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 8, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  strip: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, height: 28, borderRadius: 8, backgroundColor: "rgba(10,14,20,0.8)" },
  stripText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  chip: { width: 5, height: 16, borderRadius: 2 },
  over: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 18, backgroundColor: "rgba(0,0,0,0.62)" },
  halfCard: { width: "100%", maxWidth: 420, maxHeight: "92%", padding: 16 },
  halfTitle: { textAlign: "center", fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  halfScore: { textAlign: "center", fontSize: 14, fontWeight: "800", color: theme.colors.textSecondary, marginTop: 2 },
  wipe: { alignItems: "center", justifyContent: "center", backgroundColor: "#0B0D12" },
  wipeStar: { fontSize: 76, lineHeight: 88, color: "#FFC928" },
  wipeText: { color: "#FFFFFF", fontSize: 30, fontWeight: "900", letterSpacing: 3 },
  wipeName: { color: "#FFC928", fontSize: 14, fontWeight: "800", marginTop: 4 },
});
