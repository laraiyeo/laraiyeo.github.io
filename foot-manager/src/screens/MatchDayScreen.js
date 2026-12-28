import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onCareerSwitch } from "../utils/careerSwitch";
import { noteGameFinished, showAdIfDue } from "../services/ads";
import MatchMail from "../components/MatchMail";
import { landscapeMatchLayout, gradientEdge } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  BackHandler,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { holdSaves } from "../utils/saveSystem";
import { theme } from "../styles/theme";
import StatusScrim from "../components/StatusScrim";
import CompetitionLogo from "../components/CompetitionLogo";
import { TeamBadge, PlayerFace } from "../components/UI";
import MatchPitch, { CAMERA_LABEL, nextCamera } from "../components/match/MatchPitch";
import { resolveMatchKits } from "../utils/kits";
import { levelRule } from "../utils/extraTime";
import {
  createLiveMatch,
  PERIOD_CAP,
  stepMinute,
  simulateToEnd,
  buildMatchResult,
  makeSubstitution,
  setMentality,
  setTactics,
  applyShout,
  SHOUTS,
  estimateOdds,
  mentalityOddsNote,
  getMatchLineup,
} from "../engine/liveMatchEngine";
import {
  scriptForMoment,
  buildTrophyScript,
  attackDir,
  keyModeAction,
  fastForwardMs,
  ballZoneFor,
  nextHighlightMode,
  HIGHLIGHT_LABEL,
  PITCH_L,
} from "../engine/choreographer";
import FastForwardView from "../components/match/FastForwardView";
import ShootoutHud, { teamCode, shootoutTally } from "../components/match/ShootoutHud";
import { crowdGone, leavingLine } from "../utils/crowdMood";
import { trophyWon } from "../utils/trophyDay";
import { PitchStandsToggle, useStandsView } from "../components/stands/StandsView";
import { standDisplayName } from "../utils/sponsors";
import { cachedHighlightMode, loadHighlightMode, saveHighlightMode } from "../utils/matchPrefs";
import {
  formatMoney,
  getFacilityLevel,
  getStadiumCapacity,
  getSeatTier,
  getRoofOption,
  getFloodlightOption,
  getPitchOption,
} from "../utils/clubSystems";
import { getTrainingMatchBoost } from "../utils/training";
import { homeAdvantage, computeAttendance } from "../utils/fans";
import { neutralVenue, neutralCrowd } from "../utils/venues";
import { getMatchLook } from "../utils/groundBuilder";
import { estimateCapacity, venueCapacity, generatedGroundModel, userGroundModel, hashStr } from "../components/match/stadiumModel";
import { winBonusBoost } from "../utils/budgets";
import { pitchInjuryMult } from "../utils/pitch";
import { MENTALITIES as TAC_MENTALITIES, SLIDERS, TOGGLES, teamTactics } from "../utils/tactics";
import { FIT_COLOR, fitLevel } from "../utils/formations";
import { effectiveOverall } from "../utils/effectiveOverall";
import { pressDue, buildPressConference } from "../utils/dynamics";
import { preMatchTalkEffect } from "../utils/matchSimulation";

import { teamById } from "../utils/teamLookup";
import { matchConditions, weatherBadge, conditionNotes, PHASES, lightAt } from "../utils/matchConditions";
import { kickoffLabel } from "../utils/schedule";
import { forfeitCheck, forfeitResult } from "../utils/forfeit";
import { diff, matchEdge } from "../utils/difficulty";
import { SIM_EARLY_KICKOFFS } from "../engine/earlyKickoffs";
import { competitionStanding, groupGoals } from "../utils/matchContext";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MENTALITIES = TAC_MENTALITIES.map((m) => ({ id: m.id, label: m.short, icon: m.icon }));
const PRE_TALKS = [
  { id: "assertive", label: "Assertive", icon: "megaphone" },
  { id: "passionate", label: "Passionate", icon: "flame" },
  { id: "encouraging", label: "Encouraging", icon: "thumbs-up" },
  { id: "calm", label: "Calm", icon: "leaf" },
];
// One pre-match talk per fixture — remembered if the manager pops out to the tactics board and back
const TALKS_GIVEN = new Map();
onCareerSwitch(() => TALKS_GIVEN.clear()); // (another save has fixtures with the same ids)
/** The line-ups each side started with: formation, slot per starter, named bench. */
function snapshotLineups(eng) {
  const out = {};
  ["home", "away"].forEach((k) => {
    const s = eng[k];
    out[s.teamId] = {
      formation: s.formation,
      slots: s.onPitch.map((p) => ({ slotId: p.slotId, role: p.role, playerId: p.id })),
      bench: s.bench.map((p) => p.id),
    };
  });
  return out;
}
function withKickoffLineups(result, eng) {
  const snap = eng._kickoffLineups;
  if (!snap || !result.lineups) return result;
  const lineups = { ...result.lineups };
  Object.keys(snap).forEach((id) => {
    lineups[id] = { ...(lineups[id] || {}), ...snap[id] };
  });
  return { ...result, lineups };
}
const fmtMin = (e) => `${e.minute}${e.added ? `+${e.added}` : ""}'`;
const TABS = ["Commentary", "Stats", "Squad", "Tactics"];

// ── Colour clash handling ────────────────────────────────────────────────────
// Each club wears its own kit (utils/kits.js): the away side switches to its
// away kit on a colour clash and keepers are picked to stand out.
function kitColors(home, away) {
  const k = resolveMatchKits(home, away);
  return { home: k.home.outfield.primary, away: k.away.outfield.primary, homeKit: k.home, awayKit: k.away };
}

const sbLabel = (t) => t.shortName || t.name.slice(0, 3).toUpperCase();

function formOf(matches, teamId) {
  return matches
    .filter((m) => m.played && (m.homeTeam === teamId || m.awayTeam === teamId))
    .sort((a, b) => b.week - a.week)
    .slice(0, 5)
    .map((m) => {
      const mine = m.homeTeam === teamId ? m.homeScore : m.awayScore;
      const theirs = m.homeTeam === teamId ? m.awayScore : m.homeScore;
      return mine > theirs ? "W" : mine === theirs ? "D" : "L";
    })
    .reverse();
}

/**
 * A rating at today's fitness, with "↓n" for what tiredness costs (as on the
 * tactics board): 85 fresh, 84↓1 tired. `fitness` defaults to p.fitness.
 */
function RatingToday({ p, fitness }) {
  const base = p?.overall || 0;
  const eff = effectiveOverall(p, fitness ?? p?.fitness);
  const drop = Math.max(0, base - eff);
  return (
    <Text style={[styles.ovr, drop > 0 && { width: 40 }, { color: theme.getOverallColor(eff) }]} testID={drop > 0 ? "rating-today-drop" : undefined}>
      {eff}
      {drop > 0 ? <Text style={styles.ovrDrop}>{"↓"}{drop}</Text> : null}
    </Text>
  );
}

const FORM_COLOR = { W: "#22C55E", D: "#F5B942", L: "#F0526B" };

function FormPills({ form }) {
  return (
    <View style={{ flexDirection: "row", gap: 3, marginTop: 6 }}>
      {form.length === 0 ? (
        <Text style={styles.dim}>No games yet</Text>
      ) : (
        form.map((f, i) => (
          <View key={i} style={[styles.formPill, { backgroundColor: FORM_COLOR[f] }]}>
            <Text style={styles.formPillText}>{f}</Text>
          </View>
        ))
      )}
    </View>
  );
}

function StatBar({ label, home, away, homeColor, awayColor, fmt = (v) => v }) {
  const total = (Number(home) || 0) + (Number(away) || 0);
  const hp = total > 0 ? (home / total) * 100 : 50;
  return (
    <View style={styles.statRow}>
      <View style={styles.statHead}>
        <Text style={styles.statVal}>{fmt(home)}</Text>
        <Text style={styles.statLabel}>{label}</Text>
        <Text style={[styles.statVal, { textAlign: "right" }]}>{fmt(away)}</Text>
      </View>
      <View style={styles.statTrack}>
        <View style={{ flex: hp, backgroundColor: theme.legible(homeColor), borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }} />
        <View style={{ width: 2 }} />
        <View style={{ flex: 100 - hp, backgroundColor: theme.legible(awayColor), borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
      </View>
    </View>
  );
}

const COMMENT_ICON = {
  goal: { icon: "football", color: "#00E08A" },
  card: { icon: "square", color: "#FFD23F" },
  red: { icon: "square", color: "#E63946" },
  sub: { icon: "swap-vertical", color: "#4DA3FF" },
  chance: { icon: "flash", color: "#FFA53D" },
  penalty: { icon: "alert-circle", color: "#FF8C42" },
  whistle: { icon: "megaphone", color: "#C9D2E3" },
  injury: { icon: "medkit", color: "#FF5C7A" },
  tactic: { icon: "clipboard", color: "#A78BFA" },
  set: { icon: "flag", color: "#9AA8C2" },
  info: { icon: "ellipse", color: "#66748F" },
};

/** FM-style pre-match press conference: two questions, three answers each. */
function PressConference({ match, state, dispatch, underdog }) {
  const due = pressDue(state, match);
  const done = state.dynamics?.pressDone === match.id;
  const qs = useMemo(() => (due ? buildPressConference(state, match) : []), [due, match.id]);
  const [picked, setPicked] = useState({});
  const [skipped, setSkipped] = useState(false);
  if (done) {
    return (
      <View style={[styles.card, { marginBottom: 6 }]} testID="press-done">
        <Text style={[styles.section, { marginTop: 0 }]}>Press conference</Text>
        <Text style={styles.dim}>{state.dynamics?.pressSummary || "Done."}</Text>
      </View>
    );
  }
  if (!due || skipped || !qs.length) return null;
  const ready = qs.every((q) => picked[q.id] != null);
  return (
    <View style={[styles.card, { marginBottom: 6 }]} testID="press-conference">
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={[styles.section, { marginTop: 0 }]}>Press conference</Text>
        <TouchableOpacity onPress={() => setSkipped(true)} testID="press-skip">
          <Text style={styles.link}>Send assistant</Text>
        </TouchableOpacity>
      </View>
      {qs.map((q) => (
        <View key={q.id} style={{ marginTop: 8 }}>
          <Text style={{ color: theme.colors.textPrimary, fontWeight: "800", fontSize: 13 }}>
            <Ionicons name="mic" size={12} color={theme.colors.gold} /> {q.question}
          </Text>
          {q.answers.map((a) => (
            <TouchableOpacity
              key={a.i}
              testID={`press-${q.id}-${a.i}`}
              style={[styles.pressAnswer, picked[q.id] === a.i && styles.chipActive]}
              onPress={() => setPicked((p) => ({ ...p, [q.id]: a.i }))}
            >
              <Text style={[styles.chipText, { flex: 1 }, picked[q.id] === a.i && { color: theme.colors.accent }]}>{a.text}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ))}
      <TouchableOpacity
        testID="press-submit"
        disabled={!ready}
        style={[styles.pressSubmit, !ready && { opacity: 0.4 }]}
        onPress={() =>
          dispatch({
            type: gameActions.PRESS_CONFERENCE,
            payload: { matchId: match.id, answers: qs.map((q) => ({ id: q.id, i: picked[q.id] })), underdog },
          })
        }
      >
        <Text style={styles.primaryBtnText}>Finish press conference</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function MatchDayScreen({ route, navigation }) {
  const { matchId } = route.params || {};
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, compact, edge } = useScreenSize();
  // landscape: the scoreboard / controls column keeps clear of the rounded corner when it is the far side
  const panelEdge = edge.right ? { borderRightWidth: edge.right, borderRightColor: "transparent" } : null;
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  // A phone on its side: the pitch on the left as big as the height allows,
  // the scoreboard, controls and commentary in a column beside it
  const side = compact ? landscapeMatchLayout(winW, winH - (insets.top || 0) - (insets.bottom || 0)) : null;
  const width = side ? side.pitchW : Math.min(winW, 820);
  const pitchH = side ? side.pitchH : Math.round(width * 0.6);
  // Overlays on the pitch line up with it: centred in portrait, flush in the landscape column
  const padX = side ? 0 : Math.max(0, (winW - width) / 2);

  const match = state.matches.find((m) => m.id === matchId);
  const homeTeam = teamById(state, match?.homeTeam);
  // Weather and light for this fixture (utils/matchConditions.js): fixed per fixture
  const conditions = useMemo(
    () => matchConditions(state, match, homeTeam),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match?.id, match?.week, match?.kickoff, homeTeam?.id, state.stadium?.roof],
  );
  const awayTeam = teamById(state, match?.awayTeam);
  const userSide = match?.homeTeam === state.playerTeam ? "home" : "away";
  const oppSide = userSide === "home" ? "away" : "home";
  const kits = useMemo(() => kitColors(homeTeam, awayTeam), [homeTeam?.id, awayTeam?.id]);

  const [postScrolled, setPostScrolled] = useState(false); // the report has scrolled under the status bar
  const [stage, setStage] = useState(match?.played ? "post" : "pre");
  const [preMentality, setPreMentality] = useState(
    (userSide === "home" ? homeTeam : awayTeam)?.mentality || "neutral",
  );
  const [tab, setTab] = useState("Commentary");
  const [preTalk, setPreTalk] = useState(() => TALKS_GIVEN.get(matchId) || null);
  const preTalkBoost = useRef(preTalk?.boost || 0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Highlight mode: "full" or "key" (choreographer HIGHLIGHT_MODES), remembered on the device (utils/matchPrefs)
  const [highlights, setHighlights] = useState(cachedHighlightMode);
  // Key mode, between key moments: the clock fast-forwards and the pitch is
  // hidden (its render loop stopped) behind FastForwardView. Any other match
  // view (e.g. the stands camera) should hide while this is true as well.
  const [fastForwarding, setFastForwarding] = useState(false);
  const [ffInfo, setFfInfo] = useState(null); // { zone, comment } for FastForwardView, updated ~3×/s
  const [camera, setCamera] = useState("wide");
  // Pitch / Stands: watch from a seat in the ground (remembered for the session)
  const [standsView, setStandsView] = useStandsView();
  const [display, setDisplay] = useState({ minute: 0, period: "PRE", home: 0, away: 0, commentary: 0, v: 0 });
  const [halfTime, setHalfTime] = useState(false);
  const [finishing, setFinishing] = useState(null); // the career as it was before the result went in
  const [trophy, setTrophy] = useState(null); // { name, kind, look } being lifted (utils/trophyDay.js)
  const [selectedOut, setSelectedOut] = useState(null);
  const [talkDone, setTalkDone] = useState(null);
  // Penalty shootout on the pitch: { shown: kicks revealed, current: { n, side, name } | null, done: winning side | null }
  const [pens, setPens] = useState(null);

  const engineRef = useRef(null);
  const pitchRef = useRef(null);
  const loopRunning = useRef(false);
  const mounted = useRef(true);
  const pausedRef = useRef(false);
  const highlightsRef = useRef(highlights);
  const ffRef = useRef(false);
  const speedRef = useRef(1);
  const halfTimeRef = useRef(false);
  const finishedRef = useRef(false);
  const rosterRef = useRef({});

  pausedRef.current = paused;
  highlightsRef.current = highlights;
  speedRef.current = speed;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // This week's games that kick off before this one are over by now (results,
  // table, the opponents' legs) — before the team sheet is drawn up (engine/earlyKickoffs.js)
  useEffect(() => {
    if (match && !match.played) dispatch({ type: SIM_EARLY_KICKOFFS });
  }, [matchId]);

  // The highlight mode last picked (an old saved "extended" / "ext" reads as Full)
  useEffect(() => {
    loadHighlightMode().then((m) => {
      if (mounted.current) setHighlights(m);
    });
  }, []);
  const toggleHighlights = useCallback(() => {
    setHighlights((h) => {
      const next = nextHighlightMode(h);
      saveHighlightMode(next);
      return next;
    });
  }, []);

  // No autosave work while the match is being played: compressing a big save
  // in slices on the JS thread made the live pitch stutter. It runs after the
  // final whistle (or at once if the app is sent to the background).
  useEffect(() => {
    if (stage !== "live") return undefined;
    return holdSaves();
  }, [stage]);

  // Block Android back during a live match
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => stage === "live");
    return () => sub.remove();
  }, [stage]);

  // ── Stadium look & club boosts ──
  // On neutral ground (a final, a tournament) nobody is at home: isUserHome is "at our own ground"
  const neutral = useMemo(() => (match ? neutralVenue(state, match) : null), [match?.id, state.realNames]);
  const isUserHome = userSide === "home" && !neutral;
  const venueName = match?.venue // a neutral tournament venue (utils/tournaments.js)
    ? match.venue
    : neutral
    ? neutral.label
    : isUserHome
    ? state.stadium?.name || `${homeTeam?.name} Stadium`
    : `${homeTeam?.name} Stadium`;
  // Your ground: the seats in its stands (what the gate is counted against).
  // A neutral tournament venue: a host city's ground. Other clubs' grounds scale with their standing.
  const capacity = match?.venue
    ? venueCapacity(match.venue)
    : neutral?.capacity
    ? neutral.capacity
    : isUserHome
    ? getStadiumCapacity(state.stadium) || 20000 + getFacilityLevel(state.facilities, "stadium") * 8000
    : estimateCapacity(homeTeam);

  const freshLook = useMemo(() => {
    const clamp01 = (v) => Math.max(0.05, Math.min(1, v));
    const jitter = (hashStr(match?.id) % 1000) / 1000;
    const awayRep = awayTeam?.reputation ?? 60;
    const awayFill = clamp01(0.35 + (awayRep - 50) / 70 + jitter * 0.15);
    if (isUserHome && state.stadium) {
      // The ground you built: stands, roofs, lights, sponsor boards — and the pitch as it really is
      const base = getMatchLook(state.stadium, { staff: state.staff, sponsors: state.sponsors });
      const c = state.pitch?.condition;
      const withPitch = c == null ? base : { ...base, pitchQuality: c >= 80 ? 4 : c >= 62 ? 3 : c >= 42 ? 2 : 1 };
      // The crowd you actually pull fills the stands
      let fill = 0.85;
      try {
        const att = computeAttendance(state, match)?.attendance;
        const seats = getStadiumCapacity(state.stadium) || capacity;
        if (att != null && seats > 0) fill = clamp01(att / seats);
      } catch (e) {
        fill = 0.85;
      }
      const model = userGroundModel(base, state.stadium, { fill, awayFill, homeColor: homeTeam?.teamColor });
      if (Object.keys(model.stands).length) return { ...withPitch, model };
    }
    // Neutral ground: a big one in nobody's colours, half of it ours and half theirs
    if (neutral) {
      const crowd = clamp01(neutralCrowd(state, match, capacity) / capacity);
      const model = generatedGroundModel(
        { id: `venue|${neutral.label}`, name: neutral.name, reputation: 88, teamColor: "#4A5568", teamAwayColor: "#C3CBD8" },
        { capacity, fill: crowd, awayFill: crowd, split: true },
      );
      return { floodlights: model.floodlights, pitchQuality: 3, model };
    }
    // Everyone else: a ground of their own, generated from the club (same every visit)
    const rep = homeTeam?.reputation ?? 60;
    const fill = clamp01(0.58 + (rep - 55) / 110 + (awayRep - 60) / 200 + (match?.isCup ? 0.08 : 0) + (jitter - 0.5) * 0.12);
    const model = generatedGroundModel(homeTeam, { capacity, fill, awayFill });
    return {
      floodlights: model.floodlights,
      pitchQuality: rep >= 85 ? 3 : 2,
      model,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUserHome, neutral, state.stadium, homeTeam?.id, homeTeam?.reputation, awayTeam?.id, capacity, match?.id]);
  // The result going in moves the career on (the pitch wears, builders finish): not under the trophy party
  const lookRef = useRef(freshLook);
  if (!finishing) lookRef.current = freshLook;
  const look = lookRef.current;

  const standNames = useMemo(
    () => (isUserHome ? Object.fromEntries(["north", "east", "south", "west"].map((k) => [k, standDisplayName(state, k, null)]).filter(([, v]) => v)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isUserHome, state.sponsors],
  );

  const createEngine = useCallback(() => {
    const coach = state.staff?.headCoach?.rating || 0;
    const assistant = state.staff?.assistantManager?.rating || 0;
    const pressBoost = state.dynamics?.pressDone === match.id ? state.dynamics?.pressBoost || 0 : 0;
    // Win bonus (Club Office budget) lifts effort a little, with diminishing returns
    const userBoost = coach * 0.03 + assistant * 0.015 + getTrainingMatchBoost(state.training) + preTalkBoost.current + pressBoost + winBonusBoost(state);
    const medical = getFacilityLevel(state.facilities, "medicalCentre");
    // Home advantage from the crowd you actually pull, its noise, the pitch and the dressing rooms
    let homeEdge = neutral ? 0 : 0.4;
    if (isUserHome) {
      try {
        homeEdge = homeAdvantage(state, match).total;
      } catch (e) {
        homeEdge = Math.max(0, Math.min(2.2, (capacity - 20000) / 30000));
      }
    }
    const userTeam = userSide === "home" ? homeTeam : awayTeam;
    const eng = createLiveMatch({
      match,
      homeTeam: userSide === "home" ? { ...userTeam, mentality: preMentality, tactics: { ...teamTactics(userTeam), mentality: preMentality } } : homeTeam,
      awayTeam: userSide === "away" ? { ...userTeam, mentality: preMentality, tactics: { ...teamTactics(userTeam), mentality: preMentality } } : awayTeam,
      playerTeamId: state.playerTeam,
      boosts: { [userSide]: { strength: userBoost + matchEdge(state), injuryMult: Math.max(0.5, 1 - (medical - 1) * 0.05) * (isUserHome ? pitchInjuryMult(state) : 1) * diff(state, "knocks"), drainMult: Math.max(0.8, 1 - (state.staff?.fitnessCoach?.rating || 0) * 0.002) * diff(state, "legs") } },
      aiSkill: diff(state, "aiSkill"),
      homeEdge,
      seed: (Date.now() ^ (match.week * 7919)) >>> 0,
      conditions,
    });
    const roster = {};
    [homeTeam, awayTeam].forEach((t) => t?.players.forEach((p) => (roster[p.id] = p)));
    rosterRef.current = roster;
    if (preTalk) {
      const userName = (userSide === "home" ? homeTeam : awayTeam)?.name;
      eng.commentary.push({
        minute: 0,
        period: "PRE",
        text: `${userName}'s team talk: ${preTalk.reaction}`,
        kind: "tactic",
        side: userSide,
      });
    }
    // Remember the XI (with slots) and bench each side kicked off with, for the full report
    eng._kickoffLineups = snapshotLineups(eng);
    return eng;
  }, [state, match, homeTeam, awayTeam, userSide, preMentality, isUserHome, neutral, capacity, preTalk, conditions]);

  const makeCtx = useCallback((eng, period) => ({
    dirs: { home: attackDir("home", period), away: attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: rosterRef.current,
    bench: { home: eng.home.bench, away: eng.away.bench },
    names: { home: eng.home.name, away: eng.away.name },
    // Off-ball running pace in the conditions (snow, standing water, heat)
    pace: conditions?.effects?.move || 1,
    ball: pitchRef.current?.getBall() || { x: 52.5, y: 34, z: 0 },
    positions: pitchRef.current?.getPositions() || {},
    // Where the tunnel, the benches and the fans are at this ground; the teams walk out before the first kick-off
    places: pitchRef.current?.getPlaces?.(),
    walkout: true,
  }), []);

  const bump = useCallback(() => setDisplay((d) => ({ ...d, v: d.v + 1 })), []);

  // The shootout scoreboard follows the pitch: a taker steps up, the kick goes in or not (frame cues)
  const onPitchCue = useCallback((cue) => {
    if (!cue || !cue.pens) return;
    setPens((p) => {
      const cur = p || { shown: 0, current: null, done: null };
      if (cue.pens === "start") return { shown: 0, current: null, done: null };
      if (cue.pens === "up") return { ...cur, current: { n: cue.n, side: cue.side, name: cue.name } };
      if (cue.pens === "kick") return { ...cur, shown: Math.max(cur.shown, (cue.n ?? 0) + 1), current: { n: cue.n, side: cue.side, name: cue.name } };
      if (cue.pens === "end") return { ...cur, current: null, done: cue.side || null };
      return cur;
    });
  }, []);

  // The mail this match brings is listed on the full-time screen (MatchMail)
  const mailBefore = useRef(null);
  const stateRefMail = useRef(state.mailbox);
  stateRefMail.current = state.mailbox;
  // Leaving after full time (any button, or a swipe back): the ad, if one is due
  useEffect(() => () => void (finishedRef.current && setTimeout(showAdIfDue, 400)), []);

  const stateNow = useRef(state);
  stateNow.current = state;
  const finishMatch = useCallback((watched) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const eng = engineRef.current;
    const result = withKickoffLineups(buildMatchResult(eng), eng);
    mailBefore.current = new Set((stateRefMail.current || []).map((m) => m.id));
    noteGameFinished();
    // Watched to the end: if it won something, the trophy is lifted before the full-time screen
    if (watched === true && pitchRef.current) setFinishing(stateNow.current);
    else setStage("post");
    dispatch({ type: gameActions.FINALIZE_MATCHDAY, payload: result });
  }, [dispatch]);

  useEffect(() => {
    if (!finishing || trophy) return undefined;
    const eng = engineRef.current;
    let won = null;
    try {
      won = eng && trophyWon(finishing, state, match);
    } catch (e) {
      won = null; // never in the way of the result
    }
    if (won && pitchRef.current) {
      setTrophy(won);
      return undefined;
    }
    // (the result may reach us a render later than the full-time whistle)
    if (state !== finishing) return void setStage("post");
    const id = setTimeout(() => setStage("post"), 1500);
    return () => clearTimeout(id);
  }, [finishing, state, trophy]);

  // The presentation on the pitch (engine/scenes.js trophyScene); the button on it skips to the end
  useEffect(() => {
    if (!trophy) return;
    const eng = engineRef.current, mine = eng[userSide];
    ffRef.current = false;
    setFastForwarding(false);
    const ctx = makeCtx(eng, eng.period === "FT" ? "2H" : eng.period);
    const extras = (mine.bench || []).map((id) => rosterRef.current[id]).filter(Boolean);
    const script = buildTrophyScript({ side: userSide, captain: mine.captain, name: trophy.name, look: trophy.look, colors: [kits[userSide]], extras }, ctx);
    Promise.resolve(pitchRef.current ? pitchRef.current.play(script, ctx) : null).then(() => mounted.current && setStage("post"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trophy]);

  // Short of players (utils/forfeit.js): the 3-0 goes straight to the finalizer
  const squadCheck = forfeitCheck(state, match);
  const forfeitMatch = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    mailBefore.current = new Set((state.mailbox || []).map((m) => m.id));
    dispatch({ type: gameActions.FINALIZE_MATCHDAY, payload: forfeitResult(state, match) });
    setStage("post");
  };

  const runLoop = useCallback(async () => {
    if (loopRunning.current) return;
    loopRunning.current = true;
    const eng = engineRef.current;
    let momentIdx = eng.moments.length;
    const queue = [];
    const stepEngine = () => {
      stepMinute(eng);
      const cEnd = eng.commentary.length;
      while (momentIdx < eng.moments.length) {
        const mo = eng.moments[momentIdx++];
        // (a shootout's moments carry their own, one kick's line each)
        if (mo.commentaryEnd == null) mo.commentaryEnd = cEnd;
        mo.momentum = eng.momentum;
        queue.push(mo);
      }
    };
    const leaveFastForward = (mo) => {
      if (!ffRef.current) return;
      ffRef.current = false;
      // The pitch comes back with the teams in shape around the ball, for the lead-in
      const z = ballZoneFor(mo);
      pitchRef.current?.resume?.(makeCtx(eng, mo.period), z ? { side: z.side, ax: Math.min(z.ax, 60) } : {});
      setFastForwarding(false);
    };
    while (mounted.current && !finishedRef.current) {
      if (pausedRef.current || halfTimeRef.current) {
        await sleep(120);
        continue;
      }
      while (momentIdx < eng.moments.length) queue.push(eng.moments[momentIdx++]);
      if (!queue.length) {
        if (eng.period === "FT") {
          finishMatch(true);
          break;
        }
        // The breaks: half time, and before extra time (once each)
        if ((eng.period === "HT" || eng.period === "ETB") && eng._breakShown !== eng.period) {
          eng._breakShown = eng.period;
          if (eng.period === "ETB") setTalkDone(null);
          halfTimeRef.current = true;
          setHalfTime(true);
          continue;
        }
        stepEngine();
        continue;
      }
      const keyMode = highlightsRef.current === "key";
      // Key mode looks one moment ahead, so the pitch is back for a lead-in
      // before a key moment (never past a half: half time still waits for the
      // queue to empty)
      if (keyMode && queue.length < 2 && ["1H", "2H", "ET1", "ET2"].includes(eng.period)) {
        stepEngine();
        continue;
      }
      const mo = queue.shift();
      if (keyMode && keyModeAction(mo, queue[0] || null) === "ff") {
        // Fast-forward: no pitch, one light update per moment (~3 a second)
        if (!ffRef.current) {
          ffRef.current = true;
          setFastForwarding(true);
        }
        const z = ballZoneFor(mo);
        const dir = z ? attackDir(z.side, mo.period) : 1;
        const cEnd = mo.commentaryEnd || eng.commentary.length;
        const last = eng.commentary[cEnd - 1];
        setFfInfo({
          zone: z ? { side: z.side, x: (dir > 0 ? z.ax : PITCH_L - z.ax) / PITCH_L } : null,
          comment: last && last.kind !== "whistle" ? last.text : null,
        });
        setDisplay((d) => ({
          ...d,
          minute: mo.minute,
          period: mo.period,
          commentary: Math.max(d.commentary, cEnd),
          momentum: mo.momentum ?? eng.momentum,
        }));
        await sleep(fastForwardMs(mo));
        continue;
      }
      leaveFastForward(mo);
      setDisplay((d) => ({
        ...d,
        minute: mo.minute,
        period: mo.period,
      }));
      // Full mode plays every minute on the pitch in full; Key mode plays its
      // key moments in full and the lead-in before each briefly, as the
      // possession it was (choreographer buildFlowScript). The commentary and
      // the momentum bar catch up when the pitch has shown it, never while
      // the players stand still.
      // (the next moment lets a corner / free-kick taker start walking over early)
      const ctx = { ...makeCtx(eng, mo.period), next: queue[0] || null };
      const script = scriptForMoment(mo, highlightsRef.current, ctx);
      if (pitchRef.current) await pitchRef.current.play(script, ctx);
      else await sleep(110 / speedRef.current);
      if (!mounted.current) break;
      // The scoreboard never lags the pitch (the cues normally got there first)
      if (mo.kind === "shootout_start") onPitchCue({ pens: "up", n: 0, side: eng.shootout?.first, name: eng.shootout?.kicks?.[0]?.name });
      if (mo.kind === "shootout_kick") onPitchCue({ pens: "kick", n: mo.n, side: mo.side, name: mo.takerName });
      if (mo.kind === "shootout_end") onPitchCue({ pens: "end", side: mo.side });
      setDisplay((d) => ({
        ...d,
        commentary: Math.max(d.commentary, mo.commentaryEnd || eng.commentary.length),
        momentum: mo.momentum ?? eng.momentum,
      }));
    }
    loopRunning.current = false;
  }, [finishMatch, makeCtx, onPitchCue]);

  const kickOff = useCallback(() => {
    const userTeam = userSide === "home" ? homeTeam : awayTeam;
    if (userTeam && userTeam.mentality !== preMentality) {
      dispatch({ type: gameActions.UPDATE_TACTICS, payload: { teamId: userTeam.id, mentality: preMentality, tactics: { mentality: preMentality } } });
    }
    engineRef.current = createEngine();
    finishedRef.current = false;
    ffRef.current = false;
    setFastForwarding(false);
    setPens(null);
    setDisplay({ minute: 0, period: "1H", home: 0, away: 0, commentary: 0, v: 0 });
    setStage("live");
    setTimeout(() => {
      const eng = engineRef.current;
      if (pitchRef.current) pitchRef.current.reset(makeCtx(eng, "1H"));
      runLoop();
    }, 50);
  }, [createEngine, makeCtx, runLoop, userSide, homeTeam, awayTeam, preMentality, dispatch]);

  const instantResult = useCallback(() => {
    // Over already (the trophy is out there): on to the full-time screen
    if (finishing) return void (pitchRef.current?.skipScene?.() || setStage("post"));
    const eng = engineRef.current || createEngine();
    engineRef.current = eng;
    finishedRef.current = false;
    simulateToEnd(eng);
    setDisplay((d) => ({ ...d, home: eng.score.home, away: eng.score.away, minute: eng.minute, period: "FT", commentary: eng.commentary.length, momentum: eng.momentum }));
    finishMatch();
  }, [createEngine, finishMatch, finishing]);

  // Fans who have seen enough go home; at full time the beaten side's stands empty (utils/crowdMood.js)
  const gone = useMemo(() => {
    const score = { home: display.home, away: display.away };
    const winner = trophy ? userSide : null;
    return stage === "live" ? crowdGone(score, display.minute || 0, winner) : null;
  }, [display.home, display.away, display.minute, stage, trophy, userSide]);
  const goneBefore = useRef(null);
  useEffect(() => {
    const eng = engineRef.current;
    const line = gone && !trophy && eng ? leavingLine(goneBefore.current, gone, { home: homeTeam?.shortName || homeTeam?.name, away: awayTeam?.shortName || awayTeam?.name }) : null;
    goneBefore.current = gone;
    if (line) eng.commentary.push({ minute: display.minute || 0, period: display.period, text: line, kind: "info" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  const onGoalShown = useCallback((side) => {
    setDisplay((d) => ({ ...d, [side]: d[side] + 1 }));
  }, []);

  const resumeSecondHalf = useCallback((talk) => {
    const eng = engineRef.current;
    if (eng && talk) {
      const s = eng[userSide];
      const diff = eng.score[userSide] - eng.score[oppSide];
      const effect =
        talk === "praise" ? (diff >= 0 ? 1.2 : -0.6)
        : talk === "demand" ? (diff < 0 ? 1.5 : diff === 0 ? 0.6 : -0.4)
        : talk === "calm" ? (diff > 0 ? 0.9 : 0.2) : 0;
      s.strengthBoost += effect;
      setTalkDone({ talk, effect });
      const label = { praise: "praises his players", demand: "demands more from his players", calm: "urges calm" }[talk];
      eng.commentary.push({ minute: eng.aet ? 90 : 45, period: eng.period, text: `${s.name}'s manager ${label} ${eng.aet ? "before extra time" : "at the break"}.`, kind: "tactic", side: userSide });
    }
    halfTimeRef.current = false;
    setHalfTime(false);
    setDisplay((d) => ({ ...d, commentary: engineRef.current?.commentary.length || d.commentary }));
  }, [userSide, oppSide]);

  const doSub = useCallback((inId) => {
    const eng = engineRef.current;
    if (!eng || !selectedOut) return;
    if (makeSubstitution(eng, userSide, selectedOut, inId, "tactical")) {
      setSelectedOut(null);
      bump();
    }
  }, [selectedOut, userSide, bump]);

  const changeTactic = useCallback((patch) => {
    const eng = engineRef.current;
    if (!eng) return;
    setTactics(eng, userSide, patch);
    setDisplay((d) => ({ ...d, commentary: eng.commentary.length, v: d.v + 1 }));
  }, [userSide]);

  const doShout = useCallback((id) => {
    const eng = engineRef.current;
    if (!eng) return;
    applyShout(eng, userSide, id);
    setDisplay((d) => ({ ...d, commentary: eng.commentary.length, v: d.v + 1 }));
  }, [userSide]);

  const changeMentality = useCallback((m) => {
    const eng = engineRef.current;
    if (!eng) return;
    setMentality(eng, userSide, m);
    setDisplay((d) => ({ ...d, commentary: eng.commentary.length, v: d.v + 1 }));
  }, [userSide]);

  if (!match || !homeTeam || !awayTeam) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.dim}>Match not found</Text>
        <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.secondaryBtnText}>Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ════════════════════════ SHORT OF PLAYERS ════════════════════════
  // Fewer than 13 fit players (utils/forfeit.js): no kick-off, only a way to find more or the 3-0
  if (stage === "pre" && squadCheck.due) {
    const mine = userSide === "home" ? homeTeam : awayTeam;
    const out = (mine?.players || []).filter((p) => p.injured > 0 || p.suspended > 0).sort((a, b) => (b.overall || 0) - (a.overall || 0));
    const ways = [
      { key: "academy", icon: "school", label: "Promote from the academy", go: () => navigation.navigate("Academy") },
      { key: "transfers", icon: "swap-horizontal", label: "Sign or borrow players", go: () => navigation.navigate("Main", { screen: "Transfers" }) },
    ];
    return (
      <View style={styles.container} testID="forfeit-screen">
        <LinearGradient colors={[theme.gradients.hero[0], theme.colors.primary]} style={[styles.preHeader, { paddingTop: insets.top + 10 }, gradientEdge(headerEdge, 14)]}>
          <View style={styles.preTopRow}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.preTitle}>
              <Text style={[styles.kicker, styles.preKicker]} numberOfLines={1}>{(match.isCup ? `${match.competition} · ${match.round}` : `${state.leagueData?.leagueName || "League"} · Matchweek ${match.week}`).toUpperCase()}</Text>
              <Text style={[styles.venue, { textAlign: "center" }]} numberOfLines={1}>{homeTeam?.name} v {awayTeam?.name}</Text>
            </View>
            <View style={{ width: 40 }} />
          </View>
        </LinearGradient>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 140 }}>
          <View style={[styles.card, { borderColor: theme.alpha("#F0526B", 0.6) }]}>
            <Text style={[styles.section, { marginTop: 0, color: "#F0526B" }]}>Not enough players</Text>
            <Text style={styles.dim} testID="forfeit-why">
              {squadCheck.available} fit player{squadCheck.available === 1 ? "" : "s"}, {squadCheck.need} needed ({squadCheck.injured} injured, {squadCheck.suspended} suspended). Find {squadCheck.short} more before kick-off, or the match goes down as a 3-0 defeat.
            </Text>
            <Text style={[styles.dim, { marginTop: 6 }]} testID="forfeit-cost">
              {match.isFriendly
                ? "A forfeited friendly costs a little squad morale, nothing else."
                : `Forfeiting costs ${formatMoney(squadCheck.fine)} in fines, board confidence and squad morale. No gate money is taken.`}
            </Text>
          </View>
          <Text style={styles.section}>Find players</Text>
          <View style={styles.chipRow}>
            {ways.map((w) => (
              <TouchableOpacity key={w.key} testID={`forfeit-${w.key}`} style={styles.chip} onPress={w.go}>
                <Ionicons name={w.icon} size={14} color={theme.colors.accent} />
                <Text style={styles.chipText}>{w.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.section}>Unavailable</Text>
          <View style={styles.card}>
            {out.map((p) => (
              <View key={p.id} style={styles.lineupRow}>
                <Text style={[styles.posTag, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={24} />
                <Text style={styles.lineupName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.dim}>{p.injured > 0 ? `Injured, ${p.injured} match${p.injured === 1 ? "" : "es"}` : `Suspended, ${p.suspended} match${p.suspended === 1 ? "" : "es"}`}</Text>
              </View>
            ))}
            {!out.length ? <Text style={styles.dim}>Nobody is injured or suspended: the squad is simply too small.</Text> : null}
          </View>
        </ScrollView>
        <View style={[styles.preFooter, { paddingBottom: insets.bottom + 12 }, headerEdge]}>
          <TouchableOpacity testID="forfeit-match" style={[styles.primaryBtn, { backgroundColor: "#C62F47" }]} onPress={forfeitMatch}>
            <Ionicons name="flag" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Forfeit 3-0</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ════════════════════════ PRE-MATCH ════════════════════════
  if (stage === "pre") {
    const userTeam = userSide === "home" ? homeTeam : awayTeam;
    const oppTeam = userSide === "home" ? awayTeam : homeTeam;
    const previewEng = createLiveMatch({
      match,
      homeTeam: userSide === "home" ? { ...homeTeam, mentality: preMentality, tactics: { ...teamTactics(homeTeam), mentality: preMentality } } : homeTeam,
      awayTeam: userSide === "away" ? { ...awayTeam, mentality: preMentality, tactics: { ...teamTactics(awayTeam), mentality: preMentality } } : awayTeam,
      playerTeamId: state.playerTeam,
      seed: 1,
      conditions,
      // (the career's difficulty is in the odds too)
      boosts: { [userSide]: { strength: matchEdge(state) } },
      aiSkill: diff(state, "aiSkill"),
    });
    const odds = estimateOdds(previewEng);
    const myLineup = getMatchLineup(userTeam);
    const oppLineup = getMatchLineup(oppTeam);
    const avg = (arr) => Math.round(arr.reduce((s, p) => s + (p.overall || 0), 0) / Math.max(1, arr.length));
    const dangerMen = [...oppLineup.starters].sort((a, b) => b.overall - a.overall).slice(0, 3);
    const userWin = userSide === "home" ? odds.home : odds.away;
    const userLoss = userSide === "home" ? odds.away : odds.home;
    // When the chosen mentality moves the odds against intuition, the assistant says why
    const mentalityNote = mentalityOddsNote(previewEng, userSide);

    // The assistant's read of the odds, and what playing at home is worth
    const wxBadge = conditions ? weatherBadge(conditions) : null;
    const wxNotes = conditions ? conditionNotes(conditions) : [];
    const preNotes = (
      <>
        {conditions ? (
          <View style={styles.wxCard} testID="pre-conditions">
            <View style={styles.wxIcon}>
              <Ionicons name={wxBadge.icon} size={18} color={theme.colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.wxTitle} numberOfLines={1}>
                {wxBadge.name} · {conditions.temp}°C · {(PHASES[conditions.phase] || PHASES.afternoon).name} kick-off {kickoffLabel(conditions.kickoff)}
                {!lightAt(conditions, 0).lights && lightAt(conditions, 95).lights ? " · lights on in the 2nd half" : ""}
              </Text>
              {wxNotes.length ? (
                <Text style={styles.wxNote} testID="pre-conditions-notes">
                  {wxNotes.join(" ")}
                </Text>
              ) : (
                <Text style={styles.wxNote}>Good conditions for football: nothing to plan around.</Text>
              )}
            </View>
          </View>
        ) : null}
        <Text style={styles.assistant}>
          <Ionicons name="chatbubble-ellipses" size={11} color={theme.colors.accent} />{"  "}
          {userWin > 0.6
            ? `Assistant: "We're clear favourites. Don't get complacent."`
            : userLoss > 0.5
              ? `Assistant: "Tough one. A compact shape could frustrate them."`
              : `Assistant: "This is finely balanced — small details will decide it."`}
        </Text>
        {isUserHome && (() => {
          let ha = null;
          try {
            ha = homeAdvantage(state, match);
          } catch (e) {
            ha = null;
          }
          return ha ? (
            <Text style={[styles.assistant, { marginTop: 4 }]} testID="home-advantage">
              <Ionicons name="home" size={11} color={theme.colors.gold} />{"  "}
              Home advantage +{ha.total.toFixed(1)}: {ha.parts.filter((p) => Math.abs(p.value) >= 0.05).map((p) => `${p.label.toLowerCase()} ${p.value >= 0 ? "+" : ""}${p.value.toFixed(1)}`).join(" · ")}
            </Text>
          ) : null;
        })()}
      </>
    );

    return (
      <View style={styles.container}>
        {compact ? (
          // A phone on its side: one slim row (back · home · competition + odds · away) so
          // the mentality, team talk and line-up below get the height
          <LinearGradient colors={[theme.gradients.hero[0], theme.colors.primary]} style={[styles.preSlim, { paddingTop: insets.top + 6 }, gradientEdge(headerEdge, 12)]} testID="pre-header-slim">
            <TouchableOpacity style={styles.iconBtnSm} onPress={() => navigation.goBack()}>
              <Ionicons name="chevron-back" size={20} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            {[homeTeam, awayTeam].map((t, i) => {
              const cs = competitionStanding(state, match, t.id);
              const team = (
                <View key={t.id} style={[styles.preSlimSide, i === 1 && { flexDirection: "row-reverse" }]}>
                  <TeamBadge teamName={t.name} teamColor={i === 0 ? kits.home : kits.away} logoUrl={t.teamLogoUrl} size={34} />
                  <View style={{ flex: 1, alignItems: i === 0 ? "flex-start" : "flex-end" }}>
                    <Text style={styles.preSlimName} numberOfLines={1}>{t.name}</Text>
                    <Text style={styles.preSlimMeta} numberOfLines={1} testID={`pre-standing-${i}`}>{cs?.primary || "—"} · OVR {avg(getMatchLineup(t).starters)}</Text>
                  </View>
                </View>
              );
              if (i === 0) return team;
              return [
                <View key="mid" style={styles.preSlimMid}>
                  <Text style={[styles.kicker, styles.preKicker, match.isCup && { color: theme.colors.gold }]} numberOfLines={1}>{match.isCup ? `${match.competition} · ${match.round}`.toUpperCase() : `${(state.leagueData?.leagueName || "LEAGUE").toUpperCase()} · MW ${match.week}`}</Text>
                  <View style={[styles.oddsBar, { marginTop: 4 }]}>
                    <View style={{ flex: odds.home, backgroundColor: theme.legible(kits.home) }} />
                    <View style={{ flex: odds.draw, backgroundColor: "#3A4660" }} />
                    <View style={{ flex: odds.away, backgroundColor: theme.legible(kits.away) }} />
                  </View>
                  <View style={styles.oddsLabels}>
                    <Text style={styles.oddsText}>{Math.round(odds.home * 100)}%</Text>
                    <Text style={styles.oddsText}>{Math.round(odds.draw * 100)}% D</Text>
                    <Text style={styles.oddsText}>{Math.round(odds.away * 100)}%</Text>
                  </View>
                </View>,
                team,
              ];
            })}
          </LinearGradient>
        ) : (
          <LinearGradient colors={[theme.gradients.hero[0], theme.colors.primary]} style={[styles.preHeader, { paddingTop: insets.top + 10 }, gradientEdge(headerEdge, 14)]}>
            <View style={styles.preTopRow}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
                <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
              </TouchableOpacity>
              <View style={styles.preTitle}>
                <Text style={[styles.kicker, styles.preKicker, match.isCup && { color: theme.colors.gold }]} numberOfLines={2}>{match.isCup ? `${match.competition} · ${match.round}`.toUpperCase() : `${(state.leagueData?.leagueName || "LEAGUE").toUpperCase()} · MATCHWEEK ${match.week}`}</Text>
                <Text style={[styles.venue, { textAlign: "center" }]} numberOfLines={1}>{venueName} · {capacity.toLocaleString()} capacity</Text>
              </View>
              <View style={{ width: 40, alignItems: "flex-end" }}>
                <CompetitionLogo name={match.isCup ? match.competition : state.leagueData?.leagueName} size={36} fallback={null} />
              </View>
            </View>

            <View style={styles.matchup}>
              {[homeTeam, awayTeam].map((t, i) => (
                <View key={t.id} style={styles.matchupSide}>
                  <TeamBadge teamName={t.name} teamColor={i === 0 ? kits.home : kits.away} logoUrl={t.teamLogoUrl} size={62} />
                  <Text style={styles.matchupName} numberOfLines={2}>{t.name}</Text>
                  {(() => {
                    // Standing in THIS competition: league table, European league phase, or the cup run
                    const cs = competitionStanding(state, match, t.id);
                    return (
                      <>
                        <Text style={styles.matchupMeta} testID={`pre-standing-${i}`}>{cs?.primary || "—"} · OVR {avg(getMatchLineup(t).starters)}</Text>
                        {cs?.secondary ? <Text style={styles.matchupSub} numberOfLines={1}>{cs.secondary}</Text> : null}
                      </>
                    );
                  })()}
                  <FormPills form={formOf(state.matches, t.id)} />
                </View>
              ))}
              <View style={styles.vsBubble}><Text style={styles.vsText}>VS</Text></View>
            </View>

            <View style={styles.oddsWrap}>
              <View style={styles.oddsBar}>
                <View style={{ flex: odds.home, backgroundColor: theme.legible(kits.home) }} />
                <View style={{ flex: odds.draw, backgroundColor: "#3A4660" }} />
                <View style={{ flex: odds.away, backgroundColor: theme.legible(kits.away) }} />
              </View>
              <View style={styles.oddsLabels}>
                <Text style={styles.oddsText}>{Math.round(odds.home * 100)}% {neutral ? homeTeam.shortName || "Win" : "Home"}</Text>
                <Text style={styles.oddsText}>{Math.round(odds.draw * 100)}% Draw</Text>
                <Text style={styles.oddsText}>{Math.round(odds.away * 100)}% {neutral ? awayTeam.shortName || "Win" : "Away"}</Text>
              </View>
              {preNotes}
            </View>
          </LinearGradient>
        )}

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 140 }}>
          {compact ? (
            // The slim header leaves out the venue, the assistant's read and home advantage: they open the page instead
            <View style={[styles.card, { marginBottom: 6 }]} testID="pre-notes">
              <Text style={styles.venue} numberOfLines={1}>{venueName} · {capacity.toLocaleString()} capacity</Text>
              {preNotes}
            </View>
          ) : null}
          {match.isCup && (() => {
            // What kind of cup match this is: a league-phase game, one leg of two, or a one-off knock-out
            const myId = userSide === "home" ? homeTeam.id : awayTeam.id;
            const oppId = userSide === "home" ? awayTeam.id : homeTeam.id;
            const fl = match.firstLeg;
            let title = "Knock-out match";
            let body = "One match decides it. " + levelRule(match);
            if (match.isFriendly) {
              title = "Friendly";
              body = "Doesn't count for the table, stats or awards — a run-out for minutes, sharpness and your shape. No extra time or penalties.";
            } else if (match.isTournament) {
              // Summer tournaments: one match each time, never two legs
              const comp = match.competition || "the tournament";
              if (match.stage === "group") {
                title = "Group stage match";
                body = `Three points for a win, one for a draw. A draw is a draw: no extra time or penalties. The top of each group go through to the knockout rounds of ${comp}.`;
              } else if (match.isFinal) {
                title = "The final";
                body = `One match for the trophy. ${levelRule(match)}`;
              } else {
                title = `${match.round || "Knock-out match"}`;
                body = `One match, winner goes through. ${levelRule(match)}`;
              }
            } else if (match.isEuro && match.euroStage === "md") {
              title = "League phase match";
              body = "Three points for a win, one for a draw. The top 8 go straight to the Round of 16, 9th–24th into the knockout play-offs.";
            } else if (match.seedThrough) {
              // Play-offs without penalties: the club that finished higher goes through
              const mine = String(match.seedThrough) === String(myId);
              title = fl ? "Second leg" : `${match.round || "Play-off"}`;
              body = `${fl ? `First leg: ${fl[myId]}-${fl[oppId]} to ${fl[myId] > fl[oppId] ? "us" : fl[myId] < fl[oppId] ? "them" : "nobody"}. ` : ""}${match.extraTime ? "Extra time if it's level after 90 minutes, but no" : "No"} penalties: if it ends level${fl ? " on aggregate" : ""}, ${mine ? "we go" : "they go"} through as the higher-placed club.`;
            } else if (match.noShootout) {
              title = "First leg";
              body = "Half of a two-legged match: no extra time or penalties tonight — the result carries into the second leg.";
            } else if (fl && fl[myId] != null && fl[oppId] != null) {
              title = "Second leg";
              body = `First leg: ${fl[myId]}-${fl[oppId]} to ${fl[myId] > fl[oppId] ? "us" : fl[myId] < fl[oppId] ? "them" : "nobody"}. ${levelRule(match, "If it's level on aggregate after 90 minutes")}`;
            } else if (match.round === "Final") {
              title = "Cup final";
              body = `One match for the trophy. ${levelRule(match)}`;
            }
            return (
              <View style={[styles.card, { borderColor: theme.alpha(theme.colors.gold, 0.5), marginBottom: 6 }]} testID="cup-banner">
                <Text style={[styles.section, { marginTop: 0, color: theme.colors.gold }]}>{title}</Text>
                <Text style={styles.dim}>{body}</Text>
              </View>
            );
          })()}
          {squadCheck.close ? (
            <View style={[styles.card, { borderColor: theme.alpha("#F5B942", 0.5), marginBottom: 6 }]} testID="forfeit-warning">
              <Text style={[styles.section, { marginTop: 0, color: "#F5B942" }]}>Thin squad</Text>
              <Text style={styles.dim}>{squadCheck.available} fit players. Below {squadCheck.need} the next match is forfeited 3-0, with a fine.</Text>
            </View>
          ) : null}
          <PressConference match={match} state={state} dispatch={dispatch} underdog={userLoss > 0.45} />
          <Text style={styles.section}>Match Mentality</Text>
          <View style={styles.chipRow}>
            {MENTALITIES.map((m) => (
              <TouchableOpacity key={m.id} testID={`pre-mentality-${m.id}`} style={[styles.chip, preMentality === m.id && styles.chipActive]} onPress={() => setPreMentality(m.id)}>
                <Ionicons name={m.icon} size={14} color={preMentality === m.id ? theme.colors.accent : theme.colors.textSecondary} />
                <Text style={[styles.chipText, preMentality === m.id && { color: theme.colors.accent }]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {mentalityNote ? (
            <Text style={[styles.assistant, { marginTop: 6 }]} testID="mentality-odds-note">
              <Ionicons name="chatbubble-ellipses" size={11} color={theme.colors.gold} />{"  "}
              Assistant: "{mentalityNote.text}"
            </Text>
          ) : null}

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Pre-match team talk</Text>
            {preTalk && (
              <Text style={[styles.dim, { marginBottom: 2 }]} testID="pre-talk-locked">
                <Ionicons name="lock-closed" size={11} color={theme.colors.textSecondary} /> Talk given
              </Text>
            )}
          </View>
          <View style={styles.chipRow}>
            {PRE_TALKS.map((t) => {
              const chosen = preTalk?.talk === t.id;
              const locked = !!preTalk && !chosen;
              return (
                <TouchableOpacity
                  key={t.id}
                  testID={`pre-talk-${t.id}`}
                  disabled={!!preTalk}
                  accessibilityState={{ disabled: !!preTalk, selected: chosen }}
                  style={[styles.chip, chosen && styles.chipActive, locked && { opacity: 0.35 }]}
                  onPress={() => {
                    // One talk per match — once the players have heard it, it's done
                    if (preTalk) return;
                    const effect = preMatchTalkEffect(t.id, { winProb: userWin, lossProb: userLoss, isHome: isUserHome });
                    preTalkBoost.current = effect.boost;
                    TALKS_GIVEN.set(matchId, effect);
                    setPreTalk(effect);
                  }}
                >
                  <Ionicons name={chosen ? "checkmark-circle" : t.icon} size={14} color={chosen ? theme.colors.accent : theme.colors.textSecondary} />
                  <Text style={[styles.chipText, chosen && { color: theme.colors.accent }]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {preTalk && (
            <View style={{ marginTop: 6 }} testID="pre-talk-reaction">
              <Text style={styles.dim}>{preTalk.reaction}</Text>
              <Text
                testID="pre-talk-effect"
                style={[styles.dim, { marginTop: 2, fontWeight: "700", color: preTalk.boost > 0 ? "#22C55E" : preTalk.boost < 0 ? "#F0526B" : theme.colors.textSecondary }]}
              >
                {preTalk.summary}
              </Text>
            </View>
          )}

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Your Starting XI · {myLineup.formation}</Text>
            <TouchableOpacity onPress={() => navigation.navigate("Tactics")}>
              <Text style={styles.link}>Edit lineup</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.card}>
            {myLineup.starters.map((p) => (
              <View key={p.id} style={styles.lineupRow}>
                <Text style={[styles.posTag, { color: FIT_COLOR[fitLevel({ ...p, position: p.naturalPosition, overall: p.baseOverall }, p.role)] }]}>{p.role || p.position}</Text>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={24} />
                <Text style={styles.lineupName} numberOfLines={1}>{p.name}</Text>
                <View style={styles.fitTrack}>
                  <View style={[styles.fitFill, { width: `${p.fitness ?? 100}%`, backgroundColor: (p.fitness ?? 100) > 75 ? "#22C55E" : (p.fitness ?? 100) > 55 ? "#F5B942" : "#F0526B" }]} />
                </View>
                <RatingToday p={p} />
              </View>
            ))}
          </View>

          <Text style={styles.section}>Danger Men</Text>
          <View style={styles.card}>
            {dangerMen.map((p) => (
              <View key={p.id} style={styles.lineupRow}>
                <Text style={[styles.posTag, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={24} />
                <Text style={styles.lineupName} numberOfLines={1}>{p.name}</Text>
                <Text style={[styles.ovr, { color: theme.getOverallColor(p.overall) }]}>{p.overall}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={[styles.preFooter, { paddingBottom: insets.bottom + 12 }, headerEdge]}>
          <TouchableOpacity testID="instant-result" style={styles.secondaryBtn} onPress={instantResult}>
            <Ionicons name="flash-outline" size={16} color={theme.colors.textPrimary} />
            <Text style={styles.secondaryBtnText}>Instant Result</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="kick-off" style={styles.primaryBtn} onPress={kickOff}>
            <Ionicons name="football" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Kick Off</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ════════════════════════ POST-MATCH ════════════════════════
  if (stage === "post") {
    const fm = state.matches.find((m) => m.id === matchId);
    const events = fm?.events || [];
    const goals = events.filter((e) => e.type === "goal");
    const ratings = events.filter((e) => e.type === "match_rating");
    const motm = [...ratings].sort((a, b) => b.rating - a.rating)[0];
    const myRatings = ratings.filter((r) => r.teamId === state.playerTeam).sort((a, b) => b.rating - a.rating);
    const summary = state.lastMatchSummary;
    // (a simulated friendly / quick-simmed match can carry no stats, or only some of them)
    const rawMs = fm?.matchStats;
    const ms = Array.isArray(rawMs?.possession)
      ? { ...rawMs, shots: rawMs.shots || [0, 0], shotsOnTarget: rawMs.shotsOnTarget || [0, 0], corners: rawMs.corners || [0, 0], fouls: rawMs.fouls || [0, 0] }
      : null;
    const weekResults = state.matches.filter((m) => m.week === match.week && m.id !== matchId && m.played);
    const myGoals = userSide === "home" ? fm?.homeScore : fm?.awayScore;
    const theirGoals = userSide === "home" ? fm?.awayScore : fm?.homeScore;
    const so = fm?.shootout;
    const wonPens = so && (userSide === "home" ? so.home > so.away : so.away > so.home);
    const forfeited = fm?.forfeit != null;
    const outcome = forfeited ? "FORFEITED" : so
      ? `${wonPens ? "WON" : "LOST"} ${userSide === "home" ? so.home : so.away}-${userSide === "home" ? so.away : so.home} ON PENALTIES`
      : myGoals > theirGoals ? "VICTORY" : myGoals === theirGoals ? "DRAW" : "DEFEAT";
    const outcomeColor = so ? (wonPens ? "#22C55E" : "#F0526B") : myGoals > theirGoals ? "#22C55E" : myGoals === theirGoals ? "#F5B942" : "#F0526B";

    return (
      <View style={styles.container}>
        <StatusScrim on={postScrolled} />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 120 }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const on = e.nativeEvent.contentOffset.y > 12;
            setPostScrolled((was) => (was === on ? was : on));
          }}
        >
          <LinearGradient colors={[theme.alpha(outcomeColor, 0.25), theme.colors.primary]} style={[styles.postHero, { paddingTop: insets.top + 18 }, gradientEdge(headerEdge, 16)]}>
            <Text style={[styles.outcome, { color: outcomeColor }]} testID="post-outcome">{outcome}</Text>
            <View style={styles.finalRow}>
              <View style={styles.finalSide}>
                <TeamBadge teamName={homeTeam.name} teamColor={kits.home} logoUrl={homeTeam.teamLogoUrl} size={54} />
                <Text style={styles.finalName} numberOfLines={1}>{homeTeam.shortName || homeTeam.name}</Text>
              </View>
              <Text style={styles.finalScore} testID="final-score">{fm?.homeScore ?? 0} – {fm?.awayScore ?? 0}</Text>
              <View style={styles.finalSide}>
                <TeamBadge teamName={awayTeam.name} teamColor={kits.away} logoUrl={awayTeam.teamLogoUrl} size={54} />
                <Text style={styles.finalName} numberOfLines={1}>{awayTeam.shortName || awayTeam.name}</Text>
              </View>
            </View>
            <View style={styles.scorersRow}>
              <View style={{ flex: 1 }}>
                {groupGoals(goals.filter((g) => g.teamId === homeTeam.id)).map((g) => (
                  <Text key={g.key} style={styles.scorer} testID="post-scorer">⚽ {g.name} {g.minutes}</Text>
                ))}
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                {groupGoals(goals.filter((g) => g.teamId === awayTeam.id)).map((g) => (
                  <Text key={g.key} style={[styles.scorer, { textAlign: "right" }]} testID="post-scorer">{g.name} {g.minutes} ⚽</Text>
                ))}
              </View>
            </View>
            {so?.kicks?.length ? (
              <View style={styles.postPens} testID="post-pens">
                <Text style={styles.postPensTitle}>PENALTY SHOOTOUT · {so.home}-{so.away}</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {["home", "away"].map((sd) => (
                    <View key={sd} style={{ flex: 1, alignItems: sd === "home" ? "flex-start" : "flex-end" }}>
                      {so.kicks.filter((k) => k.side === sd).map((k, i) => (
                        <Text key={i} style={[styles.postPensKick, sd === "away" && { textAlign: "right" }]} numberOfLines={1}>
                          {sd === "home" ? `${k.scored ? "✓" : "✗"} ${k.name}` : `${k.name} ${k.scored ? "✓" : "✗"}`}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </LinearGradient>

          <View style={{ paddingHorizontal: 14 }}>
            <MatchMail mails={mailBefore.current ? (state.mailbox || []).filter((m) => !mailBefore.current.has(m.id)) : []} navigation={navigation} />
            {motm && (
              <View style={[styles.card, styles.motm]}>
                <Ionicons name="star" size={18} color={theme.colors.gold} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.kicker}>PLAYER OF THE MATCH</Text>
                  <Text style={styles.motmName}>{motm.player}</Text>
                </View>
                <View style={[styles.ratingPill, { backgroundColor: theme.getRatingColor(motm.rating) }]}>
                  <Text style={styles.ratingPillText}>{motm.rating.toFixed(1)}</Text>
                </View>
              </View>
            )}

            {summary && summary.matchId === matchId && (
              <View style={styles.boardRow}>
                <View style={styles.boardCard}>
                  <Text style={styles.kicker}>BOARD CONFIDENCE</Text>
                  <Text style={[styles.boardValue, { color: summary.trustChange >= 0 ? "#22C55E" : "#F0526B" }]}>
                    {summary.trustChange >= 0 ? "+" : ""}{summary.trustChange}
                  </Text>
                </View>
                <View style={styles.boardCard}>
                  <Text style={styles.kicker}>LEAGUE POSITION</Text>
                  <Text style={styles.boardValue}>
                    {summary.posAfter}
                    {summary.posBefore && summary.posBefore !== summary.posAfter ? (
                      <Text style={{ fontSize: 13, color: summary.posAfter < summary.posBefore ? "#22C55E" : "#F0526B" }}>
                        {"  "}{summary.posAfter < summary.posBefore ? "▲" : "▼"}{Math.abs(summary.posBefore - summary.posAfter)}
                      </Text>
                    ) : null}
                  </Text>
                </View>
              </View>
            )}
            {forfeited ? (
              <View style={styles.card} testID="post-forfeit">
                <Text style={styles.dim}>
                  Fewer than {squadCheck.need} fit players, so nobody played.{summary?.matchId === matchId && summary.fine ? ` Fine: ${formatMoney(summary.fine)}. Squad morale ${summary.morale}.` : ""}
                </Text>
              </View>
            ) : null}

            {ms && (
              <>
                <Text style={styles.section}>Match Stats</Text>
                <View style={styles.card}>
                  <StatBar label="Possession %" home={ms.possession[0]} away={ms.possession[1]} homeColor={kits.home} awayColor={kits.away} />
                  <StatBar label="Shots" home={ms.shots[0]} away={ms.shots[1]} homeColor={kits.home} awayColor={kits.away} />
                  <StatBar label="On Target" home={ms.shotsOnTarget[0]} away={ms.shotsOnTarget[1]} homeColor={kits.home} awayColor={kits.away} />
                  {ms.xg && <StatBar label="xG" home={ms.xg[0]} away={ms.xg[1]} homeColor={kits.home} awayColor={kits.away} fmt={(v) => Number(v).toFixed(2)} />}
                  <StatBar label="Corners" home={ms.corners[0]} away={ms.corners[1]} homeColor={kits.home} awayColor={kits.away} />
                  <StatBar label="Fouls" home={ms.fouls[0]} away={ms.fouls[1]} homeColor={kits.home} awayColor={kits.away} />
                </View>
              </>
            )}

            {!forfeited && <Text style={styles.section}>Player Ratings</Text>}
            <View style={forfeited ? { display: "none" } : styles.card}>
              {myRatings.map((r) => {
                const g = goals.filter((x) => x.playerId === r.playerId).length;
                const a = goals.filter((x) => x.assistId === r.playerId).length;
                const contrib = [g > 0 ? `⚽${g > 1 ? ` ×${g}` : ""}` : null, a > 0 ? `🅰️${a > 1 ? ` ×${a}` : ""}` : null].filter(Boolean).join(" • ");
                return (
                  <View key={r.playerId} style={styles.lineupRow}>
                    <PlayerFace name={r.player} playerId={r.playerId} faceUrl={rosterRef.current[r.playerId]?.playerFaceUrl || state.teams.flatMap((t) => t.players).find((p) => p.id === r.playerId)?.playerFaceUrl} size={26} />
                    <Text style={styles.lineupName} numberOfLines={1}>{r.player}</Text>
                    {contrib ? <Text style={styles.contrib} testID="post-contrib">{contrib}</Text> : null}
                    <View style={[styles.ratingPill, { backgroundColor: theme.getRatingColor(r.rating) }]}>
                      <Text style={styles.ratingPillText}>{r.rating.toFixed(1)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {weekResults.length > 0 && (
              <>
                <Text style={styles.section}>Other Results</Text>
                <View style={styles.card}>
                  {weekResults.map((m) => {
                    const h = teamById(state, m.homeTeam);
                    const a = teamById(state, m.awayTeam);
                    return (
                      <View key={m.id} style={styles.resultRow}>
                        <Text style={[styles.resultTeam, { textAlign: "right" }]} numberOfLines={1}>{h?.name}</Text>
                        <Text style={styles.resultScore}>{m.homeScore} - {m.awayScore}</Text>
                        <Text style={styles.resultTeam} numberOfLines={1}>{a?.name}</Text>
                      </View>
                    );
                  })}
                </View>
              </>
            )}
          </View>
        </ScrollView>
        <View style={[styles.preFooter, { paddingBottom: insets.bottom + 12 }, headerEdge]}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.replace("MatchDetail", { matchId })}>
            <Ionicons name="stats-chart" size={16} color={theme.colors.textPrimary} />
            <Text style={styles.secondaryBtnText}>Full Report</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="post-continue" style={styles.primaryBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.primaryBtnText}>Continue</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ════════════════════════ LIVE ════════════════════════
  const eng = engineRef.current;
  const comm = eng ? eng.commentary.slice(0, display.commentary).slice(-60).reverse() : [];
  const st = eng?.stats;
  const poss = eng ? Math.round((eng.possession.home / Math.max(1, eng.possession.home + eng.possession.away)) * 100) : 50;
  const periodCap = PERIOD_CAP[display.period] || 90;
  const clock =
    ["HT", "FT", "PENS"].includes(display.period) ? display.period : `${Math.min(display.minute, periodCap)}'${display.minute > periodCap ? `+${display.minute - periodCap}` : ""}`;
  const shownGoals = eng ? eng.events.filter((e) => e.type === "goal") : [];
  const visibleGoalsHome = shownGoals.filter((g) => g.teamId === homeTeam.id).slice(0, display.home);
  const visibleGoalsAway = shownGoals.filter((g) => g.teamId === awayTeam.id).slice(0, display.away);
  const mySide = eng?.[userSide];
  // What the pitch has shown so far, not the engine's minute (it runs ahead)
  const momentum = display.momentum || 0;

  const scoreboardEl = (
    <>
      <View style={[styles.scoreboard, { paddingTop: (side ? 0 : insets.top) + 6 }]}>
        <View style={styles.sbSide}>
          <TeamBadge teamName={homeTeam.name} teamColor={kits.home} logoUrl={homeTeam.teamLogoUrl} size={30} />
          <Text style={styles.sbName} numberOfLines={side ? 2 : 1}>{sbLabel(homeTeam)}</Text>
        </View>
        <View style={styles.sbCenter}>
          <Text style={styles.sbScore} testID="live-score">{display.home} - {display.away}</Text>
          {pens && eng?.shootout ? (
            <Text style={styles.sbPens} testID="live-pens-score">
              ({shootoutTally(eng.shootout, pens.shown).home} - {shootoutTally(eng.shootout, pens.shown).away} pens)
            </Text>
          ) : null}
          <View style={styles.sbClock}>
            {display.period !== "HT" && display.period !== "FT" && <View style={styles.liveDot} />}
            <Text style={styles.sbClockText} testID="live-clock">{clock}</Text>
          </View>
          {conditions ? (
            <View style={styles.sbWx} testID="live-weather">
              <Ionicons name={weatherBadge(conditions, display.minute || 0).icon} size={10} color={theme.colors.textSecondary} />
              <Text style={styles.sbWxText}>{conditions.temp}°</Text>
            </View>
          ) : null}
        </View>
        <View style={[styles.sbSide, { justifyContent: "flex-end" }]}>
          <Text style={[styles.sbName, { textAlign: "right" }]} numberOfLines={side ? 2 : 1}>{sbLabel(awayTeam)}</Text>
          <TeamBadge teamName={awayTeam.name} teamColor={kits.away} logoUrl={awayTeam.teamLogoUrl} size={30} />
        </View>
      </View>
      {(visibleGoalsHome.length > 0 || visibleGoalsAway.length > 0) && (
        <View style={styles.goalStrip}>
          <Text style={[styles.goalStripText, { textAlign: "left" }, !visibleGoalsAway.length && { flex: 4 }]} numberOfLines={2}>{groupGoals(visibleGoalsHome).map((g) => `${g.name} ${g.minutes}`).join(" · ")}</Text>
          <Text style={[styles.goalStripText, { textAlign: "right" }, !visibleGoalsHome.length && { flex: 4 }]} numberOfLines={2}>{groupGoals(visibleGoalsAway).map((g) => `${g.name} ${g.minutes}`).join(" · ")}</Text>
        </View>
      )}
    </>
  );
  // The big screens at the ground (3D view); the clock there moves in fives, so they are rarely redrawn
  const boardMin = Math.floor((display.minute || 0) / 5) * 5;
  const boardScore = { home: teamCode(homeTeam), away: teamCode(awayTeam), h: display.home, a: display.away, awayColor: kits.away, clock: display.period === "HT" ? "HALF TIME" : display.period === "FT" ? "FULL TIME" : `${boardMin}'` };
  const pitchEl = (
    <>
      <View style={{ alignItems: "center" }}>
        <MatchPitch
          ref={pitchRef}
          width={width}
          height={pitchH}
          look={look}
          homeColor={kits.home}
          awayColor={kits.away}
          homeKit={kits.homeKit}
          awayKit={kits.awayKit}
          paused={paused || halfTime}
          speed={speed}
          camera={standsView ? "stands" : camera}
          standNames={standNames}
          conditions={conditions}
          minute={display.minute || 0}
          onGoalShown={onGoalShown}
          onCue={onPitchCue}
          gone={gone}
          clubName={neutral ? "" : homeTeam.name}
          score={boardScore}
          active={!fastForwarding}
        />
        {pens && eng?.shootout && !fastForwarding ? (
          <ShootoutHud
            so={eng.shootout}
            pens={pens}
            homeName={teamCode(homeTeam)}
            awayName={teamCode(awayTeam)}
            homeColor={kits.home}
            awayColor={kits.away}
            fullName={{ home: homeTeam.name, away: awayTeam.name }}
            style={{ position: "absolute", top: 6, left: padX + 8, right: padX + 8 }}
          />
        ) : null}
        {/* Pitch / Stands switch — hidden with the pitch while fast-forwarding */}
        {!fastForwarding && (
          <PitchStandsToggle value={standsView} onChange={setStandsView} style={{ position: "absolute", [pens ? "bottom" : "top"]: 8, right: padX + 8 }} />
        )}
        {/* Key mode between key moments: a simplified view stands in for the pitch (kept mounted, render loop stopped) */}
        {fastForwarding && (
          <View style={{ position: "absolute", top: 0, left: padX }}>
            <FastForwardView
              width={width}
              height={pitchH}
              clock={clock}
              homeName={homeTeam.shortName || homeTeam.name}
              awayName={awayTeam.shortName || awayTeam.name}
              homeColor={kits.home}
              awayColor={kits.away}
              homeScore={display.home}
              awayScore={display.away}
              zone={ffInfo?.zone || null}
              possHome={poss}
              comment={ffInfo?.comment || null}
              paused={paused}
            />
          </View>
        )}
      </View>

      <View style={styles.momentumWrap}>
        <View style={styles.momentumTrack}>
          <View style={[styles.momentumFill, { backgroundColor: theme.legible(momentum >= 0 ? kits.home : kits.away), left: momentum >= 0 ? "50%" : `${50 + momentum / 2}%`, width: `${Math.abs(momentum) / 2}%` }]} />
          <View style={styles.momentumMid} />
        </View>
        <Text style={styles.momentumLabel}>MOMENTUM</Text>
      </View>
    </>
  );
  const panelEl = (
    <>
      <View style={[styles.controls, side && styles.controlsWrap]}>
        <TouchableOpacity testID="pause-btn" style={styles.ctrlBtn} onPress={() => setPaused((p) => !p)}>
          <Ionicons name={paused ? "play" : "pause"} size={16} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.segment}>
          {[1, 2, 4].map((s) => (
            <TouchableOpacity key={s} testID={`speed-${s}`} style={[styles.segBtn, speed === s && styles.segBtnActive]} onPress={() => setSpeed(s)}>
              <Text style={[styles.segText, speed === s && styles.segTextActive]}>{s}×</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          testID="mode-btn"
          style={[styles.pillBtn, highlights === "key" && styles.pillBtnActive]}
          onPress={toggleHighlights}
          accessibilityLabel={highlights === "key" ? "Key moments only: tap to watch the full match" : "Full match: tap for key moments only"}
        >
          <Ionicons name={highlights === "key" ? "flash" : "film"} size={12} color={highlights === "key" ? theme.colors.accent : theme.colors.textSecondary} />
          <Text style={[styles.pillText, highlights === "key" && { color: theme.colors.accent }]}>
            {HIGHLIGHT_LABEL[highlights] || "Full"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="camera-btn"
          style={[styles.pillBtn, camera !== "wide" && styles.pillBtnActive]}
          onPress={() => setCamera(nextCamera)}
        >
          <Ionicons name={camera === "top" ? "grid" : "videocam"} size={13} color={camera !== "wide" ? theme.colors.accent : theme.colors.textSecondary} />
          <Text style={[styles.pillText, camera !== "wide" && { color: theme.colors.accent }]}>{CAMERA_LABEL[camera]}</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="skip-btn" style={styles.pillBtn} onPress={() => {
          const e = engineRef.current;
          if (!e) return;
          simulateToEnd(e);
          setDisplay((d) => ({ ...d, home: e.score.home, away: e.score.away, minute: e.minute, period: "FT", commentary: e.commentary.length, momentum: e.momentum }));
          halfTimeRef.current = false;
          setHalfTime(false);
          finishMatch();
        }}>
          <Ionicons name="play-skip-forward" size={13} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t} testID={`tab-${t}`} style={[styles.tab, tab === t && styles.tabActive]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 30 }}>
        {tab === "Commentary" && (
          comm.length === 0 ? (
            <Text style={styles.dim}>Waiting for kick-off…</Text>
          ) : (
            comm.map((c, i) => {
              const ic = COMMENT_ICON[c.kind] || COMMENT_ICON.info;
              const big = c.kind === "goal" || c.kind === "red" || c.kind === "penalty";
              return (
                <View key={`${c.minute}-${i}-${c.text.length}`} style={[styles.commRow, big && styles.commRowBig, big && { borderLeftColor: ic.color }]}>
                  <Text style={styles.commMin}>{fmtMin(c)}</Text>
                  <Ionicons name={ic.icon} size={12} color={ic.color} style={{ marginTop: 2 }} />
                  <Text style={[styles.commText, big && { color: theme.colors.textPrimary, fontWeight: "700" }]}>{c.text}</Text>
                </View>
              );
            })
          )
        )}

        {tab === "Stats" && st && (
          <View style={styles.card}>
            <StatBar label="Possession %" home={poss} away={100 - poss} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="Shots" home={st.shots[0]} away={st.shots[1]} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="On Target" home={st.shotsOnTarget[0]} away={st.shotsOnTarget[1]} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="xG" home={st.xg[0]} away={st.xg[1]} homeColor={kits.home} awayColor={kits.away} fmt={(v) => Number(v).toFixed(2)} />
            <StatBar label="Corners" home={st.corners[0]} away={st.corners[1]} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="Fouls" home={st.fouls[0]} away={st.fouls[1]} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="Yellow Cards" home={st.yellowCards[0]} away={st.yellowCards[1]} homeColor={kits.home} awayColor={kits.away} />
            <StatBar label="Offsides" home={st.offsides[0]} away={st.offsides[1]} homeColor={kits.home} awayColor={kits.away} />
          </View>
        )}

        {tab === "Squad" && mySide && (
          <View>
            <Text style={styles.dim}>
              Subs used {mySide.subsUsed}/{mySide.maxSubs}. {selectedOut ? "Now pick a replacement from the bench." : "Tap a player on the pitch to replace him."}
            </Text>
            <TouchableOpacity
              testID="auto-sub-toggle"
              style={styles.toggleRow}
              onPress={() => {
                mySide.autoSub = !mySide.autoSub;
                bump();
              }}
            >
              <Ionicons name="person-circle" size={16} color={theme.colors.textSecondary} />
              <Text style={[styles.lineupName, { fontSize: 12 }]}>Assistant makes fatigue subs</Text>
              <View style={[styles.toggleTrack, mySide.autoSub && { backgroundColor: theme.colors.accent }]}>
                <View style={[styles.toggleKnob, mySide.autoSub && { alignSelf: "flex-end" }]} />
              </View>
            </TouchableOpacity>
            <Text style={styles.section}>On the pitch</Text>
            <View style={styles.card}>
              {mySide.onPitch.map((p) => {
                const fit = Math.round(mySide.fitness[p.id] ?? 100);
                const sel = selectedOut === p.id;
                const booked = mySide.yellows[p.id];
                return (
                  <TouchableOpacity key={p.id} testID={`onpitch-${p.id}`} style={[styles.lineupRow, sel && styles.rowSelected]} onPress={() => setSelectedOut(sel ? null : p.id)} disabled={mySide.subsUsed >= mySide.maxSubs}>
                    <Text style={[styles.posTag, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                    <Text style={styles.lineupName} numberOfLines={1}>{p.name}</Text>
                    {booked ? <View style={styles.yellowMini} /> : null}
                    {mySide.injured.includes(p.id) ? <Ionicons name="medkit" size={12} color="#FF5C7A" /> : null}
                    <View style={styles.fitTrack}>
                      <View style={[styles.fitFill, { width: `${fit}%`, backgroundColor: fit > 75 ? "#22C55E" : fit > 55 ? "#F5B942" : "#F0526B" }]} />
                    </View>
                    <Text style={styles.fitText}>{fit}%</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.section}>Bench</Text>
            <View style={styles.card}>
              {mySide.bench.length === 0 && <Text style={styles.dim}>No substitutes left.</Text>}
              {mySide.bench.map((p) => (
                <TouchableOpacity key={p.id} testID={`bench-${p.id}`} style={[styles.lineupRow, !selectedOut && { opacity: 0.55 }]} onPress={() => doSub(p.id)} disabled={!selectedOut}>
                  <Text style={[styles.posTag, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                  <Text style={styles.lineupName} numberOfLines={1}>{p.name}</Text>
                  <RatingToday p={p} fitness={mySide.fitness[p.id]} />
                  {selectedOut ? <Ionicons name="swap-vertical" size={16} color={theme.colors.accent} /> : null}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {tab === "Tactics" && mySide && (
          <View>
            <Text style={styles.section}>Touchline shouts</Text>
            <View style={styles.chipRow}>
              {SHOUTS.map((sh) => (
                <TouchableOpacity
                  key={sh.id}
                  testID={`shout-${sh.id}`}
                  style={[styles.chip, mySide.shout?.id === sh.id && styles.chipActive]}
                  onPress={() => doShout(sh.id)}
                >
                  <Ionicons name={sh.icon} size={14} color={mySide.shout?.id === sh.id ? theme.colors.accent : theme.colors.textSecondary} />
                  <Text style={[styles.chipText, mySide.shout?.id === sh.id && { color: theme.colors.accent }]}>{sh.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.dim, { marginTop: 6 }]}>
              {mySide.shout
                ? `"${SHOUTS.find((x) => x.id === mySide.shout.id)?.label}" is in effect until ${mySide.shout.until}' (${mySide.shout.delta >= 0 ? "+" : ""}${mySide.shout.delta.toFixed(1)} team rating).`
                : "Shouts change the players' mood for about ten minutes. Read the scoreline: demanding more when you're winning, or calming a losing side, can backfire."}
            </Text>
            <Text style={styles.section}>Mentality</Text>
            <View style={styles.chipRow}>
              {MENTALITIES.map((m) => (
                <TouchableOpacity key={m.id} testID={`live-mentality-${m.id}`} style={[styles.chip, mySide.mentality === m.id && styles.chipActive]} onPress={() => changeMentality(m.id)}>
                  <Ionicons name={m.icon} size={14} color={mySide.mentality === m.id ? theme.colors.accent : theme.colors.textSecondary} />
                  <Text style={[styles.chipText, mySide.mentality === m.id && { color: theme.colors.accent }]}>{m.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.dim, { marginTop: 10 }]}>
              Attacking creates more chances but leaves you exposed and tires players faster. Defensive concedes fewer chances but creates less.
            </Text>
            {Object.entries(SLIDERS).map(([key, def]) => {
              const cur = mySide.tactics?.[key] ?? 2;
              return (
                <View key={key} style={{ marginTop: 12 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={styles.liveTacLabel}>{def.label}</Text>
                    <Text style={styles.liveTacValue}>{def.steps[cur]}</Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 5, marginTop: 6 }}>
                    {def.steps.map((label, i) => (
                      <TouchableOpacity
                        key={label}
                        testID={`live-${key}-${i}`}
                        style={[styles.liveStep, i <= cur && { backgroundColor: theme.colors.accent }]}
                        onPress={() => changeTactic({ [key]: i })}
                      />
                    ))}
                  </View>
                </View>
              );
            })}
            {Object.entries(TOGGLES).map(([key, def]) => (
              <TouchableOpacity key={key} testID={`live-toggle-${key}`} style={styles.toggleRow} onPress={() => changeTactic({ [key]: !mySide.tactics?.[key] })}>
                <Ionicons name={def.icon} size={15} color={theme.colors.textSecondary} />
                <Text style={[styles.lineupName, { fontSize: 12 }]}>{def.label}</Text>
                <View style={[styles.toggleTrack, mySide.tactics?.[key] && { backgroundColor: theme.colors.accent }]}>
                  <View style={[styles.toggleKnob, mySide.tactics?.[key] && { alignSelf: "flex-end" }]} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </>
  );

  // One tree for both orientations: turning the phone mid-match only restyles
  // it. (Swapping trees remounted MatchPitch: the players vanished and the
  // match stalled waiting on the old pitch's script.) Each slot keeps its place:
  // [scoreboard in portrait | pitch | panel (+ scoreboard in landscape)].
  return (
    <View style={styles.container}>
      <View style={side ? [styles.landRow, { paddingTop: insets.top || 0 }] : styles.portCol} testID={side ? "live-landscape" : "live-portrait"}>
        {side ? null : scoreboardEl}
        <View style={side ? { width: side.pitchW, justifyContent: "center" } : null} testID="live-pitch-slot">{pitchEl}</View>
        <View style={side ? [styles.landSide, panelEdge] : styles.portPanel}>
          {side ? scoreboardEl : null}
          {panelEl}
        </View>
      </View>

      {halfTime && eng && (
        <View style={styles.htOverlay} testID="halftime-panel">
          <View style={styles.htCard}>
            {/* Scrolls when the screen is short (a phone on its side) */}
            <ScrollView showsVerticalScrollIndicator={false} style={{ alignSelf: "stretch" }} contentContainerStyle={{ alignItems: "center" }} bounces={false}>
            <Text style={styles.kicker}>{eng.aet ? "EXTRA TIME" : "HALF TIME"}</Text>
            <Text style={styles.htScore}>{homeTeam.shortName || homeTeam.name} {eng.score.home} – {eng.score.away} {awayTeam.shortName || awayTeam.name}</Text>
            <View style={{ width: "100%", marginTop: 8 }}>
              <StatBar label="Possession %" home={poss} away={100 - poss} homeColor={kits.home} awayColor={kits.away} />
              <StatBar label="Shots" home={st.shots[0]} away={st.shots[1]} homeColor={kits.home} awayColor={kits.away} />
              <StatBar label="xG" home={st.xg[0]} away={st.xg[1]} homeColor={kits.home} awayColor={kits.away} fmt={(v) => Number(v).toFixed(2)} />
            </View>
            <Text style={[styles.section, { alignSelf: "flex-start" }]}>Team Talk</Text>
            <View style={styles.talkRow}>
              {[
                { id: "praise", label: "Praise", icon: "thumbs-up" },
                { id: "demand", label: "Demand more", icon: "megaphone" },
                { id: "calm", label: "Stay calm", icon: "water" },
              ].map((t) => (
                <TouchableOpacity key={t.id} testID={`talk-${t.id}`} style={styles.talkBtn} onPress={() => resumeSecondHalf(t.id)}>
                  <Ionicons name={t.icon} size={16} color={theme.colors.accent} />
                  <Text style={styles.talkText}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* No flex here: inside this column card `flex` collapsed the button to its padding (a bare green bar) */}
            <TouchableOpacity testID="second-half" style={styles.advanceBtn} onPress={() => resumeSecondHalf(null)} accessibilityLabel={eng.aet ? "Start extra time" : "Advance to the second half"}>
              <Text style={styles.primaryBtnText}>{eng.aet ? "Start extra time" : "Advance"}</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={[styles.dim, { marginTop: 6, textAlign: "center" }]}>{eng.aet ? "Two halves of 15 minutes, with one more substitution. Pick a team talk above, or start without one." : "Pick a team talk above, or advance to the second half without one."}</Text>
            </ScrollView>
          </View>
        </View>
      )}
      {talkDone && !halfTime && (display.minute < 50 || (eng?.aet && display.minute < 95)) && (
        <View pointerEvents="none" style={styles.toast}>
          <Text style={styles.toastText}>
            {talkDone.effect > 0 ? "The players respond well to your team talk." : "The team talk didn't land — the players look flat."}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  dim: { fontSize: 12, color: theme.colors.textTertiary, lineHeight: 17 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  link: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  // pre
  preHeader: { paddingHorizontal: 14, paddingBottom: 14 },
  preSlim: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 8 },
  iconBtnSm: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  preSlimSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  preSlimName: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  preSlimMeta: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 1 },
  preSlimMid: { width: 210, flexShrink: 1 },
  preTopRow: { flexDirection: "row", alignItems: "center" },
  // Back button (40) on the left, a 40-wide spacer on the right: the title sits dead centre of the screen
  preTitle: { flex: 1, alignItems: "center", paddingHorizontal: 6 },
  preKicker: { alignSelf: "stretch", textAlign: "center", lineHeight: 14 },
  venue: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  matchup: { flexDirection: "row", marginTop: 16, alignItems: "flex-start" },
  matchupSide: { flex: 1, alignItems: "center" },
  matchupName: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 8, textAlign: "center" },
  matchupMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, textAlign: "center" },
  matchupSub: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1, textAlign: "center" },
  vsBubble: { position: "absolute", left: "50%", top: 18, marginLeft: -18, width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.surfaceSecondary, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.colors.borderStrong },
  vsText: { fontSize: 11, fontWeight: "900", color: theme.colors.textSecondary },
  formPill: { width: 18, height: 18, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  pressAnswer: { flexDirection: "row", alignItems: "center", marginTop: 6, paddingVertical: 9, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface },
  pressSubmit: { marginTop: 12, alignItems: "center", paddingVertical: 11, borderRadius: 12, backgroundColor: theme.colors.accent },
  formPillText: { fontSize: 9, fontWeight: "900", color: "#06140D" },
  oddsWrap: { marginTop: 16 },
  oddsBar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", gap: 2 },
  oddsLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 5 },
  oddsText: { fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary },
  assistant: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 10, fontStyle: "italic" },
  wxCard: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  wxIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,201,74,0.12)" },
  wxTitle: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  wxNote: { fontSize: 10.5, color: theme.colors.textSecondary, marginTop: 2, lineHeight: 14 },
  sbWx: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 },
  sbWxText: { fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  chipRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipActive: { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
  chipText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  card: { backgroundColor: theme.colors.cardBackground, borderRadius: theme.borderRadius.md, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  lineupRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 8 },
  liveTacLabel: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  liveTacValue: { fontSize: 11, fontWeight: "900", color: theme.colors.accent },
  liveStep: { flex: 1, height: 22, borderRadius: 6, backgroundColor: theme.colors.surfaceTertiary },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  toggleTrack: { width: 34, height: 20, borderRadius: 10, padding: 2, backgroundColor: theme.colors.surfaceTertiary },
  toggleKnob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF" },
  rowSelected: { backgroundColor: theme.colors.accentSoft },
  posTag: { width: 30, fontSize: 10, fontWeight: "900" },
  lineupName: { flex: 1, fontSize: 13, fontWeight: "600", color: theme.colors.textPrimary },
  fitTrack: { width: 46, height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fitFill: { height: "100%", borderRadius: 2 },
  fitText: { width: 32, fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, textAlign: "right" },
  ovr: { width: 26, fontSize: 13, fontWeight: "900", textAlign: "right" },
  ovrDrop: { fontSize: 9, fontWeight: "900", color: theme.colors.rose },
  yellowMini: { width: 7, height: 10, borderRadius: 1, backgroundColor: "#FFD23F" },
  preFooter: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingTop: 12, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  primaryBtn: { flex: 1.4, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryBtnText: { fontSize: 15, fontWeight: "900", color: "#FFFFFF" },
  secondaryBtn: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong },
  secondaryBtnText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  // live
  scoreboard: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 8, backgroundColor: theme.colors.secondary },
  sbSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  sbName: { flex: 1, fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: 0.5 },
  sbCenter: { alignItems: "center", paddingHorizontal: 8 },
  sbScore: { fontSize: 28, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.5 },
  sbPens: { fontSize: 10, fontWeight: "900", color: "#FFB020", marginTop: -2 },
  postPens: { marginTop: 12, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 10, padding: 10 },
  postPensTitle: { color: "#FFB020", fontSize: 11, fontWeight: "900", letterSpacing: 1, textAlign: "center", marginBottom: 6 },
  postPensKick: { color: theme.colors.textPrimary, fontSize: 12, fontWeight: "600", marginVertical: 1 },
  sbClock: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  sbClockText: { fontSize: 11, fontWeight: "900", color: theme.colors.accent },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.live },
  goalStrip: { flexDirection: "row", paddingHorizontal: 12, paddingBottom: 6, backgroundColor: theme.colors.secondary, gap: 12 },
  goalStripText: { flex: 1, fontSize: 10, color: theme.colors.textSecondary },
  momentumWrap: { paddingHorizontal: 12, paddingTop: 8, alignItems: "center" },
  momentumTrack: { width: "100%", height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  momentumFill: { position: "absolute", top: 0, bottom: 0 },
  momentumMid: { position: "absolute", left: "50%", top: -2, bottom: -2, width: 2, marginLeft: -1, backgroundColor: theme.colors.textTertiary },
  momentumLabel: { fontSize: 8, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary, marginTop: 3 },
  controls: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingTop: 6 },
  ctrlBtn: { width: 34, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  segment: { flexDirection: "row", padding: 2, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  segBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6 },
  segBtnActive: { backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary },
  segTextActive: { color: theme.colors.accent },
  pillBtn: { height: 30, paddingHorizontal: 8, borderRadius: 8, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent" },
  pillBtnActive: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  pillText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  tabs: { flexDirection: "row", marginTop: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flex: 1, alignItems: "center", paddingVertical: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: theme.colors.accent },
  tabText: { fontSize: 12, fontWeight: "700", color: theme.colors.textTertiary },
  tabTextActive: { color: theme.colors.accent },
  commRow: { flexDirection: "row", gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderLeftWidth: 2, borderLeftColor: "transparent" },
  commRowBig: { backgroundColor: theme.colors.surface, borderRadius: 6, marginVertical: 2 },
  commMin: { width: 30, fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary },
  commText: { flex: 1, fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  statRow: { paddingVertical: 6 },
  statHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  statVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, minWidth: 30 },
  statLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  statTrack: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden" },
  landRow: { flex: 1, flexDirection: "row" },
  portCol: { flex: 1 },
  portPanel: { flex: 1 },
  controlsWrap: { flexWrap: "wrap", rowGap: 6 },
  landSide: { flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.colors.cardBorder },
  htOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(7,7,7,0.82)", alignItems: "center", justifyContent: "center", padding: 18 },
  htCard: { width: "100%", maxWidth: 420, maxHeight: "100%", padding: 18, borderRadius: theme.borderRadius.lg, backgroundColor: theme.colors.cardBackground, alignItems: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong },
  htScore: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 6, textAlign: "center" },
  talkRow: { flexDirection: "row", gap: 8, alignSelf: "stretch" },
  talkBtn: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong },
  talkText: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  advanceBtn: { alignSelf: "stretch", flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 12, paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.accent },
  toast: { position: "absolute", left: 16, right: 16, bottom: 30, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceTertiary },
  toastText: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary, textAlign: "center" },
  // post
  postHero: { alignItems: "center", paddingHorizontal: 16, paddingBottom: 18 },
  outcome: { fontSize: 13, fontWeight: "900", letterSpacing: 3 },
  finalRow: { flexDirection: "row", alignItems: "center", marginTop: 12, width: "100%" },
  finalSide: { flex: 1, alignItems: "center", gap: 6 },
  finalName: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  finalScore: { fontSize: 44, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -1 },
  scorersRow: { flexDirection: "row", width: "100%", marginTop: 10, gap: 10 },
  scorer: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  motm: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, borderColor: theme.alpha(theme.colors.gold, 0.5) },
  motmName: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  ratingPill: { minWidth: 38, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, alignItems: "center" },
  ratingPillText: { fontSize: 12, fontWeight: "900", color: "#06140D" },
  contrib: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  boardRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  boardCard: { flex: 1, padding: 12, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  boardValue: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 4 },
  resultRow: { flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 8 },
  resultTeam: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  resultScore: { width: 46, textAlign: "center", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
});
