import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import MatchPitch from "../components/match/MatchPitch";
import { createLiveMatch, stepMinute, simulateToEnd } from "../engine/liveMatchEngine";
import { buildScript, attackDir, shouldShowMoment } from "../engine/choreographer";
import { makeOpponent, toEngineTeam, teamStrength, xiFromSquad, divisionLabel, cardRating, nextFixture, standings, ordinal, SEASON_GAMES } from "./utCore";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const USER_ID = "ut_me";
const OPP_ID = "ut_opp";

function matchReward(division, gf, ga) {
  const base = 400 + (10 - division) * 110;
  const res = gf > ga ? 1 : gf === ga ? 0.5 : 0.25;
  return Math.round(base * res + gf * 60 + (ga === 0 ? 100 : 0));
}

export default function UTMatchScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const { ut, dispatch, pool } = useUT();
  const [seed] = useState(() => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  // Frozen at mount: the league moves on to the next round once the result is recorded
  const [fixture, setFixture] = useState(() => (ut ? { division: ut.division, ...(nextFixture(ut.league) || {}) } : null));
  useEffect(() => {
    if (!fixture && ut) setFixture({ division: ut.division, ...(nextFixture(ut.league) || {}) });
  }, [fixture, ut]);
  const opp = useMemo(() => {
    if (!pool || !fixture) return null;
    const club = fixture.team;
    if (!club) return makeOpponent(pool, fixture.division, seed);
    return { ...makeOpponent(pool, fixture.division, club.seed, club.rating), name: club.name, color: club.color, clubId: club.id };
  }, [pool, fixture, seed]);
  const division = fixture?.division ?? ut?.division ?? 10;
  const [stage, setStage] = useState("pre");
  const [speed, setSpeed] = useState(2);
  const [camera, setCamera] = useState("wide");
  const [display, setDisplay] = useState({ minute: 0, home: 0, away: 0, period: "1H", feed: [] });
  const [final, setFinal] = useState(null);
  const engineRef = useRef(null);
  const pitchRef = useRef(null);
  const mounted = useRef(true);
  const done = useRef(false);
  const rosterRef = useRef({});

  useEffect(() => () => (mounted.current = false), []);

  const strength = ut ? teamStrength(ut) : null;
  const width = Math.min(winW, 820);
  const pitchH = Math.round(width * 0.6);

  const buildEngine = useCallback(() => {
    const xi = xiFromSquad(ut);
    const home = toEngineTeam({
      id: USER_ID,
      name: ut.clubName,
      formation: ut.squad.formation,
      xiCards: xi.map((e) => e.card),
      benchCards: ut.squad.bench.map((u) => ut.cards[u]),
      color: "#00E08A",
    });
    const away = toEngineTeam({ id: OPP_ID, name: opp.name, formation: opp.formation, xiCards: opp.cards, color: opp.color });
    const roster = {};
    [...home.players, ...away.players].forEach((p) => (roster[p.id] = p));
    rosterRef.current = roster;
    const chemBoost = (strength.chem / 33) * 4 - 1.5;
    return createLiveMatch({
      match: { id: `ut_${seed}`, week: 1 },
      homeTeam: home,
      awayTeam: away,
      playerTeamId: USER_ID,
      boosts: { home: { strength: chemBoost } },
      homeEdge: -1,
      seed,
    });
  }, [ut, opp, strength, seed]);

  const finish = useCallback(
    (eng) => {
      if (done.current) return;
      done.current = true;
      const gf = eng.score.home;
      const ga = eng.score.away;
      const reward = matchReward(division, gf, ga);
      const goals = eng.events.filter((e) => e.type === "goal");
      setFinal({ gf, ga, reward, goals, stats: eng.stats });
      dispatch({ type: "MATCH_RESULT", gf, ga, reward, opponent: opp.name });
      setStage("post");
    },
    [division, opp, dispatch],
  );

  const ctxFor = (eng, period) => ({
    dirs: { home: attackDir("home", period), away: attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: rosterRef.current,
    ball: pitchRef.current?.getBall() || { x: 52.5, y: 34, z: 0 },
    positions: pitchRef.current?.getPositions() || {},
  });

  const watch = async () => {
    const eng = buildEngine();
    engineRef.current = eng;
    setStage("live");
    await sleep(60);
    if (pitchRef.current) pitchRef.current.reset(ctxFor(eng, "1H"));
    let idx = 0;
    while (mounted.current && eng.period !== "FT" && !done.current) {
      stepMinute(eng);
      while (idx < eng.moments.length && mounted.current && !done.current) {
        const mo = eng.moments[idx++];
        setDisplay((d) => ({ ...d, minute: mo.minute, period: mo.period, feed: eng.commentary.slice(-6).reverse() }));
        if (!shouldShowMoment(mo, "key")) continue;
        if (pitchRef.current) await pitchRef.current.play(buildScript(mo, ctxFor(eng, mo.period)), ctxFor(eng, mo.period));
      }
      await sleep(25 / speedRef.current);
    }
    if (mounted.current) finish(eng);
  };
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const quickSim = () => {
    const eng = buildEngine();
    simulateToEnd(eng);
    finish(eng);
  };

  if (!ut || !opp) return <View style={styles.container} />;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} testID="utm-back">
        <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      <View style={{ flex: 1, alignItems: "center" }}>
        <Text style={styles.title} numberOfLines={1}>Division Rivals · {divisionLabel(division)}</Text>
        {fixture?.round ? <Text style={styles.round} testID="utm-round">Round {fixture.round} of {SEASON_GAMES}</Text> : null}
      </View>
      <View style={{ width: 38 }} />
    </View>
  );

  if (stage === "pre") {
    const oppPos = opp.clubId ? standings(ut.league).find((r) => r.id === opp.clubId)?.pos : null;
    return (
      <View style={styles.container}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <LinearGradient colors={["#1B2A4A", "#0B1220"]} style={styles.matchup}>
            <View style={styles.side}>
              <Text style={styles.sideName} numberOfLines={1}>{ut.clubName}</Text>
              <Text style={styles.sideRating}>{strength.rating}</Text>
              <Text style={styles.dim}>Chem {strength.chem}/33</Text>
            </View>
            <Text style={styles.vs}>VS</Text>
            <View style={styles.side}>
              <Text style={styles.sideName} numberOfLines={1}>{opp.name}</Text>
              <Text style={styles.sideRating}>{opp.rating}</Text>
              <Text style={styles.dim}>
                {opp.formation}
                {oppPos ? ` · ${ordinal(oppPos)}` : ""}
              </Text>
            </View>
          </LinearGradient>
          <Text style={styles.section}>Their key players</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...opp.cards].sort((a, b) => cardRating(b) - cardRating(a)).slice(0, 5).map((c) => (
              <UTCard key={c.uid} card={c} size="sm" />
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
            <TouchableOpacity testID="utm-quick" style={styles.secondary} onPress={quickSim}>
              <Ionicons name="flash" size={16} color="#FFFFFF" />
              <Text style={styles.secondaryText}>Quick sim</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="utm-watch" style={styles.primary} onPress={watch}>
              <Ionicons name="videocam" size={16} color="#04120C" />
              <Text style={styles.primaryText}>Watch highlights</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.dim}>Win: up to {matchReward(division, 2, 0).toLocaleString()} coins · chemistry boosts your team on the pitch.</Text>
        </ScrollView>
      </View>
    );
  }

  if (stage === "live") {
    const eng = engineRef.current;
    return (
      <View style={styles.container}>
        {header}
        <View style={styles.scoreboard}>
          <Text style={styles.sbTeam} numberOfLines={1}>{ut.clubName}</Text>
          <View style={styles.sbScore}>
            <Text style={styles.sbScoreText} testID="utm-score">{display.home} - {display.away}</Text>
            <Text style={styles.sbClock}>{display.period === "HT" ? "HT" : `${Math.min(display.minute, 90)}'`}</Text>
          </View>
          <Text style={[styles.sbTeam, { textAlign: "right" }]} numberOfLines={1}>{opp.name}</Text>
        </View>
        <View style={{ alignItems: "center" }}>
          <MatchPitch
            ref={pitchRef}
            width={width}
            height={pitchH}
            look={{ seatColor: "#3A2A66", standHeight: 6, tiers: 2, roof: true, floodlights: 4, pitchQuality: 3 }}
            homeColor="#00E08A"
            awayColor={opp.color}
            paused={false}
            speed={speed}
            camera={camera}
            onGoalShown={(side) => setDisplay((d) => ({ ...d, [side]: d[side] + 1 }))}
          />
        </View>
        <View style={styles.controls}>
          {[1, 2, 4].map((s) => (
            <TouchableOpacity key={s} testID={`utm-speed-${s}`} style={[styles.ctrl, speed === s && styles.ctrlOn]} onPress={() => setSpeed(s)}>
              <Text style={[styles.ctrlText, speed === s && { color: theme.colors.accent }]}>{s}×</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity testID="utm-camera" style={[styles.ctrl, camera !== "wide" && styles.ctrlOn]} onPress={() => setCamera((c) => (c === "wide" ? "broadcast" : c === "broadcast" ? "top" : "wide"))}>
            <Text style={[styles.ctrlText, camera !== "wide" && { color: theme.colors.accent }]}>{camera === "wide" ? "Wide" : camera === "broadcast" ? "TV" : "2D"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="utm-skip"
            style={[styles.ctrl, { marginLeft: "auto" }]}
            onPress={() => {
              if (!eng) return;
              simulateToEnd(eng);
              finish(eng);
            }}
          >
            <Ionicons name="play-skip-forward" size={14} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 12 }}>
          {display.feed.map((c, i) => (
            <Text key={`${c.minute}-${i}`} style={[styles.feed, c.kind === "goal" && { color: theme.colors.accent, fontWeight: "800" }]}>
              {c.minute}' {c.text}
            </Text>
          ))}
        </ScrollView>
      </View>
    );
  }

  // post
  const seasonDone = !!ut.seasonEnd && fixture?.round === SEASON_GAMES;
  const myPos = seasonDone ? ut.seasonEnd.position : standings(ut.league).find((r) => r.user)?.pos;
  const postLine = seasonDone
    ? `Season complete — finished ${ordinal(myPos)} in ${divisionLabel(division)} · ${ut.seasonEnd.outcome}`
    : `${divisionLabel(division)} · ${myPos ? ordinal(myPos) : "–"} after round ${fixture?.round || ut.season.games} · ${ut.season.pts} pts`;
  const won = final.gf > final.ga;
  const drew = final.gf === final.ga;
  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <LinearGradient colors={[won ? "#0E4D2C" : drew ? "#4D400E" : "#4D0E1C", "#0B1220"]} style={styles.result}>
          <Text style={styles.resultLabel} testID="utm-result">{won ? "VICTORY" : drew ? "DRAW" : "DEFEAT"}</Text>
          <Text style={styles.resultScore}>{final.gf} – {final.ga}</Text>
          <Text style={styles.dimLight}>vs {opp.name}</Text>
          <View style={styles.reward}>
            <Ionicons name="logo-bitcoin" size={14} color={theme.colors.gold} />
            <Text style={styles.rewardText}>+{final.reward.toLocaleString()} coins</Text>
          </View>
        </LinearGradient>
        {final.goals.map((g, i) => (
          <Text key={i} style={styles.feed}>
            ⚽ {g.minute}' {g.player} ({g.teamId === USER_ID ? ut.clubName : opp.name})
          </Text>
        ))}
        <Text style={styles.dim}>
          Shots {final.stats.shots[0]}–{final.stats.shots[1]} · on target {final.stats.shotsOnTarget[0]}–{final.stats.shotsOnTarget[1]} · corners {final.stats.corners[0]}–{final.stats.corners[1]}
        </Text>
        <Text style={styles.dim}>
          {postLine}
        </Text>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
          <TouchableOpacity testID="utm-done" style={styles.secondary} onPress={() => navigation.goBack()}>
            <Text style={styles.secondaryText}>Back to hub</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="utm-again" style={styles.primary} onPress={() => navigation.replace("UTMatch")}>
            <Ionicons name="refresh" size={16} color="#04120C" />
            <Text style={styles.primaryText}>Next match</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 10, backgroundColor: "#1A0F33" },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  title: { fontSize: 15, fontWeight: "900", color: "#FFFFFF" },
  round: { fontSize: 10, fontWeight: "800", letterSpacing: 1, color: theme.colors.accent, marginTop: 1 },
  matchup: { flexDirection: "row", alignItems: "center", padding: 16, borderRadius: 16 },
  side: { flex: 1, alignItems: "center" },
  sideName: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  sideRating: { fontSize: 34, fontWeight: "900", color: theme.colors.gold },
  vs: { fontSize: 13, fontWeight: "900", color: "rgba(255,255,255,0.5)" },
  dim: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6, lineHeight: 16 },
  dimLight: { fontSize: 12, color: "rgba(255,255,255,0.7)" },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  primary: { flex: 1.3, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 13, fontWeight: "900", color: "#04120C" },
  secondary: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  secondaryText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  scoreboard: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#0B1220" },
  sbTeam: { flex: 1, fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  sbScore: { alignItems: "center", paddingHorizontal: 12 },
  sbScoreText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  sbClock: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  controls: { flexDirection: "row", gap: 6, padding: 10 },
  ctrl: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  ctrlOn: { borderColor: theme.colors.accent },
  ctrlText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  feed: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 5 },
  result: { alignItems: "center", padding: 20, borderRadius: 16, marginBottom: 12 },
  resultLabel: { fontSize: 14, fontWeight: "900", letterSpacing: 3, color: "#FFFFFF" },
  resultScore: { fontSize: 48, fontWeight: "900", color: "#FFFFFF" },
  reward: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.35)" },
  rewardText: { fontSize: 14, fontWeight: "900", color: theme.colors.gold },
});
