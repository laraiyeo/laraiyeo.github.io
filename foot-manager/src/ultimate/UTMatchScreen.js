import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { noteGameFinished, showAdIfDue } from "../services/ads";
import { landscapeMatchLayout } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import Coin from "./Coin";
import GeneratedCrest from "../components/GeneratedCrest";
import CrestBadge from "../components/crest/CrestBadge";
import { changeKit, utColor, utCrest } from "./utIdentity";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import MatchPitch, { CAMERA_LABEL, nextCamera } from "../components/match/MatchPitch";
import { createLiveMatch, stepMinute, simulateToEnd, buildMatchResult } from "../engine/liveMatchEngine";
import { buildScript, buildTrophyScript, attackDir, shouldShowMoment } from "../engine/choreographer";
import { groupGoals } from "../utils/matchContext";
import { trophyLook } from "../engine/scenes";
import ShootoutHud, { teamCode } from "../components/match/ShootoutHud";
import { cupNext, cupReward, CUP_NAME, CUP_ROUNDS, draftNext, draftBench, DRAFT_NAME, DRAFT_ROUNDS, DRAFT_REWARDS } from "./utModes";
import { crowdGone } from "../utils/crowdMood";
import {
  makeOpponent,
  toEngineTeam,
  teamStrength,
  xiFromSquad,
  divisionLabel,
  cardRating,
  nextFixture,
  standings,
  ordinal,
  SEASON_GAMES,
  matchReward,
  matchRewardBreakdown,
  utMatchRatings,
  positionZone,
  PACK_BY_ID,
  seasonForm,
} from "./utCore";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const USER_ID = "ut_me";
const OPP_ID = "ut_opp";
const RES_COLOR = { w: "#22C55E", d: "#F5B942", l: "#F0526B" };
const ratingColor = (r) => (r >= 8 ? "#22C55E" : r >= 7 ? "#9BE15D" : r >= 6 ? "#F5B942" : "#F0526B");
/** One row a scorer: { player, minutes: "12', 45' (P.)", assists: "Y. Name" | "" }. */
const byScorer = (goals) => groupGoals(goals.map((g) => ({ ...g, playerId: g.pid })), { short: false }).map((r) => ({ key: r.key, player: r.name, minutes: r.minutes, assists: [...new Set(goals.filter((g) => (g.pid != null ? `id:${g.pid}` : `n:${g.player}`) === r.key.replace(/:og$/, "") && g.assist).map((g) => g.assist))].join(", ") }));

/** Two-sided stat bar: user's share on the left in accent, the opponent's on the right. */
function StatBar({ label, home, away, mine, color, fmtVal = (v) => v }) {
  const total = (Number(home) || 0) + (Number(away) || 0);
  const share = total > 0 ? (Number(home) || 0) / total : 0.5;
  return (
    <View style={styles.statRow}>
      <View style={styles.statHead}>
        <Text style={[styles.statVal, home > away && { color: theme.legible(mine || theme.colors.accent) }]}>{fmtVal(home)}</Text>
        <Text style={styles.statLabel}>{label}</Text>
        <Text style={[styles.statVal, away > home && { color: theme.legible(color) }]}>{fmtVal(away)}</Text>
      </View>
      <View style={styles.statTrack}>
        <View style={{ flex: Math.max(0.001, share), backgroundColor: theme.legible(mine || theme.colors.accent), borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }} />
        <View style={{ width: 2 }} />
        <View style={{ flex: Math.max(0.001, 1 - share), backgroundColor: theme.legible(color), borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
      </View>
    </View>
  );
}

// Gold on a panel that is dark in both modes
const PANEL_GOLD = "#FFC94A";

/**
 * The game to play: the next Rivals round, or a tie of the Ultimate Cup / a
 * Draft run (route param `event`: "cup" | "draft"). Null when there is none.
 */
function fixtureOf(ut, event) {
  if (!ut) return null;
  if (event === "cup") {
    const n = cupNext(ut.cup?.run);
    return n && { event, division: ut.cup.run.division, index: n.round, label: `${CUP_NAME} · ${n.name}`, team: n.team, final: n.round === CUP_ROUNDS.length - 1, trophy: CUP_NAME };
  }
  if (event === "draft") {
    const run = ut.draft?.run, n = draftNext(run);
    return n && { event, division: ut.division, index: n.round, label: `Draft · ${n.name}`, team: n.team, final: n.round === DRAFT_ROUNDS.length - 1, trophy: DRAFT_NAME, run };
  }
  return { division: ut.division, ...(nextFixture(ut.league) || {}) };
}

/** A drafted team in the shape of a club, for the squad helpers. */
function draftClub(run, pool) {
  const bench = draftBench(pool, run), cards = {};
  [...Object.values(run.picks), ...bench].forEach((c) => (cards[c.uid] = c));
  return { cards, squad: { formation: run.formation, xi: Array.from({ length: 11 }, (_, i) => run.picks[i]?.uid || null), bench: bench.map((c) => c.uid) } };
}

export default function UTMatchScreen({ navigation, route }) {
  const event = route?.params?.event || null;
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, compact, edge } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { ut, dispatch, pool, showCard } = useUT();
  const [seed] = useState(() => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  // Frozen at mount: the league moves on to the next round once the result is recorded
  const [fixture, setFixture] = useState(() => fixtureOf(ut, event));
  useEffect(() => {
    if (!fixture && ut) setFixture(fixtureOf(ut, event));
  }, [fixture, ut, event]);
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
  const [pens, setPens] = useState(null); // what the pitch has shown of a shootout
  const engineRef = useRef(null);
  const pitchRef = useRef(null);
  const mounted = useRef(true);
  const done = useRef(false);
  const rosterRef = useRef({});

  useEffect(() => () => (mounted.current = false), []);

  // Your club, or the team you drafted
  const club = useMemo(() => (fixture?.run && pool ? draftClub(fixture.run, pool) : ut), [fixture?.run, pool, ut]);
  const strength = club ? teamStrength(club) : null;
  // A phone on its side: the pitch on the left, scoreboard, controls and feed beside it
  const side = compact ? landscapeMatchLayout(winW, winH - (insets.top || 0) - (insets.bottom || 0), { reserve: 64 }) : null; // the header (~56) sits above the row
  const width = side ? side.pitchW : Math.min(winW, 820);
  const pitchH = side ? side.pitchH : Math.round(width * 0.6);

  const buildEngine = useCallback(() => {
    const xi = xiFromSquad(club);
    const home = toEngineTeam({
      id: USER_ID,
      name: ut.clubName,
      formation: club.squad.formation,
      xiCards: xi.map((e) => showCard(e.card)),
      benchCards: club.squad.bench.map((u) => showCard(club.cards[u])),
      color: utColor(ut),
    });
    const away = toEngineTeam({ id: OPP_ID, name: opp.name, formation: opp.formation, xiCards: opp.cards.map(showCard), color: changeKit(utColor(ut), opp.color) });
    const roster = {};
    [...home.players, ...away.players].forEach((p) => (roster[p.id] = p));
    rosterRef.current = roster;
    const chemBoost = (strength.chem / 33) * 4 - 1.5;
    return createLiveMatch({
      match: { id: `ut_${seed}`, week: 1, ...(event ? { isCup: true } : {}) }, // level in a knockout: penalties
      homeTeam: home,
      awayTeam: away,
      playerTeamId: USER_ID,
      boosts: { home: { strength: chemBoost } },
      homeEdge: -1,
      seed,
    });
  }, [ut, club, opp, strength, seed, event, showCard]);

  // Leaving after full time (either button, or a swipe back): the ad, if one is due
  useEffect(() => () => void (done.current && setTimeout(showAdIfDue, 400)), []);

  const utRef = useRef(ut);
  utRef.current = ut;

  const finish = useCallback(
    (eng, hold = false) => {
      if (done.current) return;
      done.current = true;
      noteGameFinished("ultimate");
      const cur = utRef.current;
      const gf = eng.score.home;
      const ga = eng.score.away;
      const pk = eng.shootout ? { me: eng.shootout.home, opp: eng.shootout.away } : null;
      const through = pk ? pk.me > pk.opp : gf > ga;
      // A cup round pays when it's won, a draft when the run ends
      const wins = event === "draft" ? fixture.index + (through ? 1 : 0) : 0;
      const prize = event === "cup" ? (through ? cupReward(fixture.index, division) : { coins: 0, pack: null }) : event === "draft" ? (!through || fixture.final ? DRAFT_REWARDS[wins] : { coins: 0, pack: null }) : null;
      const breakdown = prize ? { event, base: 0, result: prize.coins, goals: 0, cleanSheet: 0, total: prize.coins, pack: prize.pack } : matchRewardBreakdown(division, gf, ga);
      const reward = breakdown.total;
      const result = buildMatchResult(eng);
      const goals = eng.events
        .filter((e) => e.type === "goal")
        .map((e) => ({ minute: e.minute, added: e.added || 0, player: e.player || "?", assist: e.assist || null, mine: e.teamId === USER_ID, how: e.how || null, pid: e.playerId || null, aid: e.assistId || null }));
      // Everyone who played: the XI plus anyone who came off the bench
      const roster = rosterRef.current;
      const appeared = (side) => {
        const s = eng[side];
        const subs = eng.events.filter((e) => e.type === "substitution" && e.teamId === s.teamId).map((e) => e.playerInId);
        return [...s.lineupIds, ...subs]
          .filter((id, i, all) => id && all.indexOf(id) === i && roster[id])
          .map((id) => ({ id, name: roster[id].name, pos: roster[id].position, ovr: roster[id].overall, sub: !s.lineupIds.includes(id) }));
      };
      const myRatings = utMatchRatings({ events: eng.events, players: appeared("home"), teamId: USER_ID, gf, ga });
      const oppRatings = utMatchRatings({ events: eng.events, players: appeared("away"), teamId: OPP_ID, gf: ga, ga: gf });
      const best = [...myRatings.map((r) => ({ ...r, mine: true })), ...oppRatings.map((r) => ({ ...r, mine: false }))].sort((a, b) => b.rating - a.rating)[0] || null;
      const motm = best ? { id: best.id, name: best.name, rating: best.rating, pos: best.pos, mine: best.mine, goals: best.goals, assists: best.assists } : null;
      const ms = result.matchStats;
      const stats = {
        possession: ms.possession,
        shots: ms.shots,
        shotsOnTarget: ms.shotsOnTarget,
        xg: ms.xg,
        corners: ms.corners,
        fouls: ms.fouls,
        saves: ms.saves,
        yellowCards: ms.yellowCards,
        redCards: ms.redCards,
        offsides: ms.offsides,
      };
      const before = {
        position: cur ? standings(cur.league).find((r) => r.user)?.pos || 0 : 0,
        pts: cur?.season?.pts || 0,
        daily: (cur?.daily?.list || []).map((o) => ({ type: o.type, label: o.label, progress: o.progress, target: o.target, reward: o.reward, claimed: o.claimed })),
      };
      setFinal({ gf, ga, pens: pk, through, reward, breakdown, goals, stats, myRatings, motm, before });
      const played = myRatings.map((r) => ({ id: r.id, rating: r.rating }));
      if (event) dispatch({ type: event === "cup" ? "CUP_RESULT" : "DRAFT_RESULT", gf, ga, pens: pk, goals, motm, appeared: played, at: Date.now() });
      else dispatch({ type: "MATCH_RESULT", gf, ga, reward, opponent: opp.name, opponentColor: opp.color, breakdown, goals, motm, stats, appeared: played });
      if (!hold) setStage("post");
    },
    [division, opp, dispatch, event, fixture],
  );

  const ctxFor = (eng, period) => ({
    dirs: { home: attackDir("home", period), away: attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: rosterRef.current,
    bench: { home: eng.home.bench, away: eng.away.bench },
    ball: pitchRef.current?.getBall() || { x: 52.5, y: 34, z: 0 },
    positions: pitchRef.current?.getPositions() || {},
    names: { home: eng.home.name, away: eng.away.name },
    places: pitchRef.current?.getPlaces?.(),
    walkout: true,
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
        // (they walk out and warm up first)
        const out = mo.kind === "kickoff" && mo.period === "1H";
        setDisplay((d) => ({ ...d, minute: mo.minute, period: mo.period, feed: out ? [{ minute: 0, text: "Here come the teams." }] : eng.commentary.slice(-6).reverse() }));
        if (!shouldShowMoment(mo, "key")) continue;
        if (pitchRef.current) await pitchRef.current.play(buildScript(mo, ctxFor(eng, mo.period)), ctxFor(eng, mo.period));
      }
      await sleep(25 / speedRef.current);
    }
    if (!mounted.current || done.current) return;
    // The last one won: banked first, then the trophy goes up
    const won = eng.shootout ? eng.shootout.home > eng.shootout.away : eng.score.home > eng.score.away;
    const lift = !!(fixture.final && won && pitchRef.current);
    finish(eng, lift);
    if (!lift) return;
    const ctx = ctxFor(eng, "2H"), extras = (eng.home.bench || []).map((id) => rosterRef.current[id]).filter(Boolean);
    await pitchRef.current.play(buildTrophyScript({ side: "home", captain: eng.home.captain, name: fixture.trophy, look: trophyLook(fixture.trophy, "cup"), colors: [utColor(ut)], extras }, ctx), ctx);
    if (mounted.current) setStage("post");
  };
  const onCue = (cue) => {
    if (!cue?.pens) return;
    setPens((p) => {
      const cur = p || { shown: 0, current: null, done: null };
      if (cue.pens === "up") return { ...cur, current: { n: cue.n, side: cue.side, name: cue.name } };
      if (cue.pens === "kick") return { ...cur, shown: Math.max(cur.shown, (cue.n ?? 0) + 1), current: { n: cue.n, side: cue.side, name: cue.name } };
      return cue.pens === "end" ? { ...cur, current: null, done: cue.side || null } : { shown: 0, current: null, done: null };
    });
  };
  const gone = useMemo(() => crowdGone(display, display.minute), [display.home, display.away, display.minute]);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const quickSim = () => {
    const eng = buildEngine();
    simulateToEnd(eng);
    finish(eng);
  };

  if (!ut || !opp) return <View style={styles.container} />;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }, headerEdge]}>
      <StatusBar style="light" />
      <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} testID="utm-back">
        <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      <View style={{ flex: 1, alignItems: "center" }}>
        <Text style={styles.title} numberOfLines={1}>{fixture?.label || `Division Rivals · ${divisionLabel(division)}`}</Text>
        {event ? <Text style={styles.round} testID="utm-event">Win or go out · level at 90: penalties</Text> : null}
        {!event && fixture?.round ? <Text style={styles.round} testID="utm-round">Round {fixture.round} of {SEASON_GAMES}</Text> : null}
      </View>
      <View style={{ width: 38 }} />
    </View>
  );

  if (stage === "pre") {
    const oppPos = !event && opp.clubId ? standings(ut.league).find((r) => r.id === opp.clubId)?.pos : null;
    return (
      <View style={styles.container}>
        {header}
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <LinearGradient colors={["#1B2A4A", "#121212"]} style={styles.matchup}>
            <View style={styles.side}>
              <CrestBadge spec={utCrest(ut)} size={46} style={{ marginBottom: 6 }} />
              <Text asWritten style={styles.sideName} numberOfLines={1}>{ut.clubName}</Text>
              <Text asWritten style={[styles.sideRating, { color: PANEL_GOLD }]}>{strength.rating}</Text>
              <Text asWritten style={styles.dim}>Chem {strength.chem}/33</Text>
            </View>
            <Text asWritten style={styles.vs}>VS</Text>
            <View style={styles.side}>
              <View style={{ marginBottom: 6 }}>
                <GeneratedCrest name={opp.name} color={opp.color} size={46} />
              </View>
              <Text asWritten style={styles.sideName} numberOfLines={1}>{opp.name}</Text>
              <Text asWritten style={[styles.sideRating, { color: PANEL_GOLD }]}>{opp.rating}</Text>
              <Text asWritten style={styles.dim}>
                {opp.formation}
                {oppPos ? ` · ${ordinal(oppPos)}` : ""}
              </Text>
            </View>
          </LinearGradient>
          <Text style={styles.section}>Their key players</Text>
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...opp.cards].sort((a, b) => cardRating(b) - cardRating(a)).slice(0, 5).map((c) => (
              <UTCard key={c.uid} card={c} size="sm" />
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
            <TouchableOpacity testID="utm-quick" style={styles.secondary} onPress={quickSim}>
              <Ionicons name="flash" size={16} color={theme.colors.textPrimary} />
              <Text style={styles.secondaryText}>Quick sim</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="utm-watch" style={styles.primary} onPress={watch}>
              <Ionicons name="videocam" size={16} color="#FFFFFF" />
              <Text style={styles.primaryText}>Watch highlights</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.dim}>
            {event === "cup"
              ? `Win: ${cupReward(fixture.index, division).coins.toLocaleString()} coins${fixture.final ? `, a ${PACK_BY_ID[cupReward(fixture.index, division).pack]?.name} and the trophy` : " and a place in the next round"}.`
              : event === "draft"
              ? `${fixture.index} ${fixture.index === 1 ? "win" : "wins"} so far. Win this and the run is worth ${DRAFT_REWARDS[fixture.index + 1].coins.toLocaleString()} coins + ${PACK_BY_ID[DRAFT_REWARDS[fixture.index + 1].pack]?.name}.`
              : `Win: up to ${matchReward(division, 2, 0).toLocaleString()} coins · chemistry boosts your team on the pitch.`}
          </Text>
        </ScrollView>
      </View>
    );
  }

  if (stage === "live") {
    const eng = engineRef.current;
    const scoreboardEl = (
      <>
        <View style={styles.scoreboard}>
          <Text style={styles.sbTeam} numberOfLines={1}>{ut.clubName}</Text>
          <View style={styles.sbScore}>
            <Text style={styles.sbScoreText} testID="utm-score">{display.home} - {display.away}</Text>
            <Text style={styles.sbClock}>{display.period === "HT" ? "HT" : `${Math.min(display.minute, 90)}'`}</Text>
          </View>
          <Text style={[styles.sbTeam, { textAlign: "right" }]} numberOfLines={1}>{opp.name}</Text>
        </View>
      </>
    );
    const panelEl = (
      <>
        <View style={styles.controls}>
          {[1, 2, 4].map((s) => (
            <TouchableOpacity key={s} testID={`utm-speed-${s}`} style={[styles.ctrl, speed === s && styles.ctrlOn]} onPress={() => setSpeed(s)}>
              <Text style={[styles.ctrlText, speed === s && { color: theme.colors.accent }]}>{s}×</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity testID="utm-camera" style={[styles.ctrl, camera !== "wide" && styles.ctrlOn]} onPress={() => setCamera(nextCamera)}>
            <Text style={[styles.ctrlText, camera !== "wide" && { color: theme.colors.accent }]}>{CAMERA_LABEL[camera]}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="utm-skip"
            style={[styles.ctrl, { marginLeft: "auto" }]}
            onPress={() => {
              if (!eng) return;
              // (already over: the trophy is out)
              if (done.current) return void (pitchRef.current?.skipScene?.() || setStage("post"));
              simulateToEnd(eng);
              finish(eng);
            }}
          >
            <Ionicons name="play-skip-forward" size={14} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 12 }}>
          {display.feed.map((c, i) => (
            <Text key={`${c.minute}-${i}`} style={[styles.feed, c.kind === "goal" && { color: theme.colors.accent, fontWeight: "800" }]}>
              {c.minute}' {c.text}
            </Text>
          ))}
        </ScrollView>
      </>
    );
    return (
      <View style={styles.container}>
        {header}
        {/* One tree for both orientations (turning the phone mid-match must not remount the pitch) */}
        <View style={side ? { flex: 1, flexDirection: "row" } : { flex: 1 }} testID={side ? "utm-landscape" : "utm-portrait"}>
          {side ? null : scoreboardEl}
          <View style={side ? { width: side.pitchW, justifyContent: "center" } : null}>
        <View style={{ alignItems: "center" }}>
          <MatchPitch
            ref={pitchRef}
            width={width}
            height={pitchH}
            look={{ seatColor: "#3A2A66", standHeight: 6, tiers: 2, roof: true, floodlights: 4, pitchQuality: 3, arena: true }}
            homeColor={utColor(ut)}
            awayColor={changeKit(utColor(ut), opp.color)}
            paused={false}
            speed={speed}
            camera={camera}
            clubName={ut.clubName}
            gone={gone}
            onCue={onCue}
            onGoalShown={(side) => setDisplay((d) => ({ ...d, [side]: d[side] + 1 }))}
          />
          {pens && eng?.shootout ? (
            <ShootoutHud so={eng.shootout} pens={pens} homeName={teamCode({ name: ut.clubName })} awayName={teamCode(opp)} homeColor={utColor(ut)} awayColor={changeKit(utColor(ut), opp.color)} fullName={{ home: ut.clubName, away: opp.name }} style={{ position: "absolute", top: 6, left: 8, right: 8 }} />
          ) : null}
        </View>
          </View>
          <View style={[{ flex: 1 }, side && edge.right ? { borderRightWidth: edge.right, borderRightColor: "transparent" } : null]}>
            {side ? scoreboardEl : null}
            {panelEl}
          </View>
        </View>
      </View>
    );
  }

  // post
  const seasonDone = !event && !!ut.seasonEnd && fixture?.round === SEASON_GAMES;
  const myPos = seasonDone ? ut.seasonEnd.position : standings(ut.league).find((r) => r.user)?.pos;
  const postLine = seasonDone
    ? `Season complete — finished ${ordinal(myPos)} in ${divisionLabel(division)} · ${ut.seasonEnd.outcome}`
    : `${divisionLabel(division)} · ${myPos ? ordinal(myPos) : "–"} after round ${fixture?.round || ut.season.games} · ${ut.season.pts} pts`;
  const won = event ? final.through : final.gf > final.ga;
  const drew = !event && final.gf === final.ga;
  const again = event ? !!fixtureOf(ut, event) : true; // still in it
  const st = final.stats;
  const myColor = utColor(ut);
  const oppColor = changeKit(myColor, opp.color); // what they wore
  const lr = (!event && ut.lastResult) || {};
  const sales = lr.sales;
  const salesCoins = (sales?.sold || []).reduce((s, x) => s + (x.net || 0), 0);
  const posBefore = final.before.position;
  const posAfter = lr.position || myPos || 0;
  const moved = posBefore && posAfter ? posBefore - posAfter : 0;
  const zone = posAfter ? positionZone(posAfter, division) : null;
  const myGoals = byScorer(final.goals.filter((g) => g.mine));
  const theirGoals = byScorer(final.goals.filter((g) => !g.mine));
  // Objectives this match moved forward (compared with the snapshot taken at full time)
  const progressed = (ut.daily?.list || [])
    .map((o) => {
      const was = final.before.daily.find((d) => d.type === o.type);
      return was && o.progress > was.progress ? { ...o, gained: o.progress - was.progress, done: o.progress >= o.target && !was.claimed && was.progress < was.target } : null;
    })
    .filter(Boolean);
  const form = (ut.form?.length ? ut.form : [...seasonForm(ut.league)].reverse()).slice(0, 6);
  const seasonBonus = seasonDone ? ut.seasonEnd.bonus || 0 : 0;
  const totalCoins = final.reward + salesCoins + seasonBonus;
  const resColor = won ? RES_COLOR.w : drew ? RES_COLOR.d : RES_COLOR.l;
  return (
    <View style={styles.container}>
      {header}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <LinearGradient colors={[won ? "#0E4D2C" : drew ? "#4D400E" : "#4D0E1C", "#121212"]} style={styles.result}>
          <Text asWritten style={styles.resultLabel} testID="utm-result">{event ? (won ? (fixture.final ? "WINNERS!" : "THROUGH") : "KNOCKED OUT") : won ? "VICTORY" : drew ? "DRAW" : "DEFEAT"}</Text>
          <View style={styles.scoreLine}>
            <View style={styles.scoreSide}>
              <CrestBadge spec={utCrest(ut)} size={30} />
              <Text asWritten style={styles.scoreTeam} numberOfLines={2}>{ut.clubName}</Text>
            </View>
            <Text asWritten style={styles.resultScore}>{final.gf} – {final.ga}</Text>
            <View style={styles.scoreSide}>
              <View style={[styles.teamDot, { backgroundColor: oppColor }]} />
              <Text asWritten style={styles.scoreTeam} numberOfLines={2}>{opp.name}</Text>
            </View>
          </View>
          {final.pens ? <Text asWritten style={styles.dimLight} testID="utm-pens">{final.pens.me}–{final.pens.opp} on penalties</Text> : null}
          {final.goals.length > 0 && (
            <View style={styles.scorers} testID="utm-scorers">
              <View style={{ flex: 1 }}>
                {myGoals.map((g) => (
                  <Text asWritten key={g.key} style={styles.scorer}>
                    ⚽ {g.player} {g.minutes}
                    {g.assists ? <Text asWritten style={styles.assist}>{`\n   assist ${g.assists}`}</Text> : null}
                  </Text>
                ))}
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                {theirGoals.map((g) => (
                  <Text asWritten key={g.key} style={[styles.scorer, { textAlign: "right" }]}>
                    {g.player} {g.minutes} ⚽
                    {g.assists ? <Text asWritten style={styles.assist}>{`\n${g.assists} assist   `}</Text> : null}
                  </Text>
                ))}
              </View>
            </View>
          )}
          <View style={styles.reward}>
            <Coin size={14} />
            <Text asWritten style={[styles.rewardText, { color: PANEL_GOLD }]}>+{totalCoins.toLocaleString()} coins</Text>
          </View>
        </LinearGradient>

        {final.motm && (
          <View style={styles.motm} testID="utm-motm">
            <Ionicons name="star" size={20} color={theme.colors.gold} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.kicker}>MAN OF THE MATCH</Text>
              <Text style={styles.motmName} numberOfLines={1}>{final.motm.name}</Text>
              <Text style={styles.dimTight}>
                {final.motm.mine ? ut.clubName : opp.name} · {final.motm.pos}
                {final.motm.goals ? ` · ${final.motm.goals} goal${final.motm.goals > 1 ? "s" : ""}` : ""}
                {final.motm.assists ? ` · ${final.motm.assists} assist${final.motm.assists > 1 ? "s" : ""}` : ""}
              </Text>
            </View>
            <View style={[styles.ratingPill, { backgroundColor: ratingColor(final.motm.rating) }]}>
              <Text style={styles.ratingPillText}>{final.motm.rating.toFixed(1)}</Text>
            </View>
          </View>
        )}

        <Text style={styles.section}>Match stats</Text>
        <View style={styles.panel} testID="utm-stats">
          <StatBar label="Possession %" home={st.possession[0]} away={st.possession[1]} mine={myColor} color={oppColor} />
          <StatBar label="Expected goals (xG)" home={st.xg[0]} away={st.xg[1]} mine={myColor} color={oppColor} fmtVal={(v) => Number(v || 0).toFixed(2)} />
          <StatBar label="Shots" home={st.shots[0]} away={st.shots[1]} mine={myColor} color={oppColor} />
          <StatBar label="On target" home={st.shotsOnTarget[0]} away={st.shotsOnTarget[1]} mine={myColor} color={oppColor} />
          <StatBar label="Corners" home={st.corners[0]} away={st.corners[1]} mine={myColor} color={oppColor} />
          <StatBar label="Saves" home={st.saves[0]} away={st.saves[1]} mine={myColor} color={oppColor} />
          <StatBar label="Fouls" home={st.fouls[0]} away={st.fouls[1]} mine={myColor} color={oppColor} />
          <StatBar label="Offsides" home={st.offsides[0]} away={st.offsides[1]} mine={myColor} color={oppColor} />
          {st.yellowCards[0] + st.yellowCards[1] + st.redCards[0] + st.redCards[1] > 0 && (
            <StatBar label="Cards (yellow + red)" home={st.yellowCards[0] + st.redCards[0]} away={st.yellowCards[1] + st.redCards[1]} mine={myColor} color={oppColor} />
          )}
        </View>

        <Text style={styles.section}>Player ratings</Text>
        <View style={styles.panel} testID="utm-ratings">
          {final.myRatings.map((p) => (
            <View key={p.id} style={styles.rateRow}>
              <Text style={styles.ratePos}>{p.pos}</Text>
              <Text style={styles.rateName} numberOfLines={1}>
                {p.name}
                {p.sub ? <Text style={styles.dimTight}> (sub)</Text> : null}
              </Text>
              {p.goals > 0 && <Text style={styles.rateIcon}>{"⚽".repeat(Math.min(3, p.goals))}</Text>}
              {p.assists > 0 && <Text style={styles.rateAssist}>{p.assists}A</Text>}
              {final.motm?.mine && final.motm.id === p.id && <Ionicons name="star" size={12} color={theme.colors.gold} />}
              <View style={[styles.ratingPill, { backgroundColor: ratingColor(p.rating) }]}>
                <Text style={styles.ratingPillText}>{p.rating.toFixed(1)}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.section}>Rewards</Text>
        {event ? (
          <View style={styles.panel} testID="utm-rewards">
            <View style={styles.rewardRow}>
              <Text style={styles.rewardLabel}>
                {event === "cup"
                  ? won ? `${CUP_ROUNDS[fixture.index].name} won` : `Out in the ${CUP_ROUNDS[fixture.index].name.toLowerCase()}`
                  : again ? `${fixture.index + 1} ${fixture.index ? "wins" : "win"}: paid when the run ends` : `Draft over · ${fixture.index + (won ? 1 : 0)} of ${DRAFT_ROUNDS.length} won`}
                {final.breakdown.pack ? ` + ${PACK_BY_ID[final.breakdown.pack]?.name}` : ""}
              </Text>
              <Text style={styles.rewardVal}>+{final.reward.toLocaleString()}</Text>
            </View>
          </View>
        ) : (
        <View style={styles.panel} testID="utm-rewards">
          <View style={styles.rewardRow}>
            <Text style={styles.rewardLabel}>{won ? "Win" : drew ? "Draw" : "Loss"} · {won ? "100" : drew ? "50" : "25"}% of the {divisionLabel(division)} match fee ({final.breakdown.base.toLocaleString()})</Text>
            <Text style={styles.rewardVal}>+{final.breakdown.result.toLocaleString()}</Text>
          </View>
          <View style={styles.rewardRow}>
            <Text style={styles.rewardLabel}>Goals scored · {final.gf} × 60</Text>
            <Text style={styles.rewardVal}>+{final.breakdown.goals.toLocaleString()}</Text>
          </View>
          <View style={styles.rewardRow}>
            <Text style={styles.rewardLabel}>Clean sheet bonus</Text>
            <Text style={[styles.rewardVal, !final.breakdown.cleanSheet && { color: theme.colors.textTertiary }]}>{final.breakdown.cleanSheet ? "+100" : "—"}</Text>
          </View>
          {(sales?.sold || []).map((s, i) => (
            <View key={`s${i}`} style={styles.rewardRow}>
              <Text style={styles.rewardLabel}>Transfer list: sold {s.name} ({s.ovr}) for {s.price.toLocaleString()}, 5% tax</Text>
              <Text style={styles.rewardVal}>+{s.net.toLocaleString()}</Text>
            </View>
          ))}
          {(sales?.expired || []).map((n, i) => (
            <View key={`e${i}`} style={styles.rewardRow}>
              <Text style={styles.rewardLabel}>Transfer list: {n} didn't sell and is back in your club</Text>
              <Text style={[styles.rewardVal, { color: theme.colors.textTertiary }]}>—</Text>
            </View>
          ))}
          {seasonDone && (
            <View style={styles.rewardRow}>
              <Text style={styles.rewardLabel}>Season reward · {ordinal(ut.seasonEnd.position)} place + {PACK_BY_ID[ut.seasonEnd.pack]?.name || "pack"}</Text>
              <Text style={styles.rewardVal}>+{seasonBonus.toLocaleString()}</Text>
            </View>
          )}
          <View style={[styles.rewardRow, styles.rewardTotal]}>
            <Text style={[styles.rewardLabel, { fontWeight: "900", color: theme.colors.textPrimary }]}>Total</Text>
            <Text style={[styles.rewardVal, { fontSize: 15 }]}>+{totalCoins.toLocaleString()}</Text>
          </View>
        </View>
        )}

        {event ? null : (
        <>
        <Text style={styles.section}>Division progress</Text>
        <View style={styles.panel} testID="utm-progress">
          <View style={styles.progressRow}>
            <View style={{ alignItems: "center" }}>
              <Text style={styles.posBig}>{posBefore ? ordinal(posBefore) : "–"}</Text>
              <Text style={styles.metaLabel}>BEFORE</Text>
            </View>
            <Ionicons
              name={moved > 0 ? "arrow-up-circle" : moved < 0 ? "arrow-down-circle" : "remove-circle"}
              size={26}
              color={moved > 0 ? RES_COLOR.w : moved < 0 ? RES_COLOR.l : theme.colors.textTertiary}
            />
            <View style={{ alignItems: "center" }}>
              <Text style={[styles.posBig, zone === "promotion" && { color: RES_COLOR.w }, zone === "relegation" && { color: RES_COLOR.l }]}>{posAfter ? ordinal(posAfter) : "–"}</Text>
              <Text style={styles.metaLabel}>NOW</Text>
            </View>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={styles.ptsBig}>{seasonDone ? ut.seasonEnd.pts : ut.season.pts} pts</Text>
              <Text style={styles.dimTight}>{moved > 0 ? `Up ${moved} place${moved > 1 ? "s" : ""}` : moved < 0 ? `Down ${-moved} place${moved < -1 ? "s" : ""}` : "No change"}</Text>
            </View>
          </View>
          <Text style={[styles.dim, { marginTop: 8 }]}>
            {postLine}
            {!seasonDone && zone === "promotion" ? " · in the promotion places" : ""}
            {!seasonDone && zone === "relegation" ? " · in the relegation zone" : ""}
          </Text>
          {form.length > 0 && (
            <View style={styles.formRow}>
              <Text style={[styles.metaLabel, { marginRight: 4 }]}>FORM</Text>
              {[...form].reverse().map((f, i) => (
                <View key={i} style={[styles.formChip, { backgroundColor: RES_COLOR[f.res] || "#555" }]}>
                  <Text style={styles.formChipText}>{(f.res || "?").toUpperCase()}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        </>
        )}

        {progressed.length > 0 && (
          <>
            <Text style={styles.section}>Objectives progressed</Text>
            <View style={styles.panel} testID="utm-objectives">
              {progressed.map((o) => (
                <View key={o.type} style={styles.objRow}>
                  <Ionicons name={o.progress >= o.target ? "checkmark-circle" : "trending-up"} size={16} color={o.progress >= o.target ? RES_COLOR.w : theme.colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.objLabel}>{o.label}</Text>
                    <View style={styles.objTrack}>
                      <View style={[styles.objFill, { width: `${Math.min(100, (o.progress / o.target) * 100)}%` }]} />
                    </View>
                  </View>
                  <Text style={styles.objVal}>
                    +{o.gained} · {o.progress}/{o.target}
                    {o.done ? `\nClaim ${o.reward.toLocaleString()} on Home` : ""}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}
        <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
          <TouchableOpacity testID="utm-done" style={styles.secondary} onPress={() => navigation.goBack()}>
            <Text style={styles.secondaryText}>Back to hub</Text>
          </TouchableOpacity>
          {again ? (
            <TouchableOpacity testID="utm-again" style={styles.primary} onPress={() => navigation.replace("UTMatch", event ? { event } : undefined)}>
              <Ionicons name="refresh" size={16} color="#FFFFFF" />
              <Text style={styles.primaryText}>{event === "cup" ? "Next round" : "Next match"}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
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
  primaryText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  secondary: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  secondaryText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  // (Ultimate Team's own dark look in both modes)
  scoreboard: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#120C22" },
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
  resultScore: { fontSize: 44, fontWeight: "900", color: "#FFFFFF", paddingHorizontal: 10 },
  scoreLine: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", marginTop: 4 },
  scoreSide: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  teamDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.6)" },
  scoreTeam: { fontSize: 12.5, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  scorers: { flexDirection: "row", alignSelf: "stretch", gap: 12, marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.2)" },
  scorer: { fontSize: 11.5, fontWeight: "700", color: "rgba(255,255,255,0.9)", marginBottom: 4 },
  assist: { fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.55)" },
  motm: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: theme.alpha(theme.colors.gold, 0.1), borderWidth: 1, borderColor: theme.alpha(theme.colors.gold, 0.5) },
  kicker: { fontSize: 9.5, fontWeight: "900", letterSpacing: 1.4, color: theme.colors.gold },
  motmName: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 1 },
  dimTight: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 15 },
  ratingPill: { minWidth: 38, alignItems: "center", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 7 },
  ratingPillText: { fontSize: 12, fontWeight: "900", color: "#111111" },
  panel: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  statRow: { marginBottom: 9 },
  statHead: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  statVal: { width: 44, fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  statLabel: { flex: 1, fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary, textAlign: "center" },
  statTrack: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: theme.colors.surfaceSecondary },
  rateRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  ratePos: { width: 34, fontSize: 10, fontWeight: "900", color: theme.colors.textTertiary },
  rateName: { flex: 1, fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  rateIcon: { fontSize: 11 },
  rateAssist: { fontSize: 10, fontWeight: "900", color: theme.colors.sky },
  rewardRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  rewardLabel: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  rewardVal: { fontSize: 13, fontWeight: "900", color: theme.colors.gold },
  rewardTotal: { marginTop: 4, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  posBig: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 8.5, fontWeight: "900", letterSpacing: 0.8, color: theme.colors.textTertiary },
  ptsBig: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  formRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10 },
  formChip: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  formChipText: { fontSize: 10.5, fontWeight: "900", color: "#111111" },
  objRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  objLabel: { fontSize: 12.5, fontWeight: "700", color: theme.colors.textPrimary },
  objTrack: { height: 4, borderRadius: 2, marginTop: 5, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  objFill: { height: "100%", backgroundColor: theme.colors.accent },
  objVal: { fontSize: 11, fontWeight: "900", color: theme.colors.accent, textAlign: "right" },
  reward: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.35)" },
  rewardText: { fontSize: 14, fontWeight: "900", color: theme.colors.gold },
});
