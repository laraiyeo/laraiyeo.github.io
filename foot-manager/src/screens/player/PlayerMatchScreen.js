/**
 * PlayerMatchScreen — match day in a player career (the MatchDay route while
 * state.pc is on). Team news first; then the match itself, watched as a
 * manager's is and played whenever a moment falls to him
 * (components/play/HeroLive.js); the report at the end. The rules are in
 * playercareer/pcMatch.js.
 * params: { matchId } a club match · { nation: true } his country's next one
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { BADGE_DEFINITIONS } from "../../utils/badgeSystem";
import { gameActions } from "../../utils/gameState";
import { holdSaves } from "../../utils/saveSystem";
import { noteGameFinished, showAdIfDue } from "../../services/ads";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import { HeaderBackButton } from "../../components/BackButton";
import { PlayerFace, TeamBadge } from "../../components/UI";
import { groupGoals } from "../../utils/matchContext";
import { teamById } from "../../utils/teamLookup";
import { conditionsLabel, matchConditions, weatherBadge } from "../../utils/matchConditions";
import HeroLive from "../../components/play/HeroLive";
import ReplayStage, { replayWords } from "../../components/play/ReplayStage";
import { ReplayChip } from "../../components/match/YouPanel";
import { matchSetting } from "../../components/play/matchLook";
import { Btn, Effects, Gauge, pcStyles as P, rateColor, Row } from "../../components/play/bits";
import { createHeroMatch, dutiesOf, finishHero, heroDay, isBigMatch, simHero, pickAims, heroSide } from "../../playercareer/pcMatch";
import { nationTeams, nationTie } from "../../playercareer/pcNation";
import { MATCH_AIMS } from "../../playercareer/pcData";
import { count, form, money, myPlayer } from "../../playercareer/pcCore";
import { PC } from "../../playercareer/pcReducer";
import { asksFor, managerAsks, planFor } from "../../playercareer/pcTalk";

export default function PlayerMatchScreen({ route, navigation }) {
  const { state, dispatch } = useGame();
  const { nation, matchId } = route.params || {};
  const insets = React.useContext(SafeAreaInsetsContext) || { top: 0, bottom: 0, left: 0, right: 0 };
  const size = useScreenSize(), headerEdge = useHeaderEdge();
  const pc = state.pc;

  // What is being played, fixed when the screen opens
  const [game] = useState(() => {
    if (nation) {
      const tie = nationTie(state);
      if (!tie) return null;
      const teams = nationTeams(state, tie);
      return { tie, match: tie.match, day: tie.day, home: teams.home, away: teams.away, side: tie.home ? "home" : "away", big: tie.cup, title: tie.title, conditions: null, aims: [] };
    }
    const match = (state.matches || []).find((m) => m.id === matchId);
    if (!match) return null;
    const home = teamById(state, match.homeTeam), away = teamById(state, match.awayTeam);
    return { match, day: heroDay(state, match), home, away, side: heroSide(state, match), big: isBigMatch(state, match), title: match.isFriendly ? "Friendly" : match.isCup ? `${match.competition || "Cup"}${match.round ? ` · ${match.round}` : ""}` : state.leagueData?.leagueName || "League", conditions: matchConditions(state, match, home), aims: pickAims(state, match) };
  });
  const setting = useMemo(() => (game ? matchSetting(state, game.match, game.home, game.away, { nation: !!nation }) : null), [game]); // eslint-disable-line react-hooks/exhaustive-deps
  const [stage, setStage] = useState(game?.match?.played ? "gone" : "pre"); // pre | live | post
  const engine = useRef(null), over = useRef(false);

  useEffect(() => (stage === "live" ? holdSaves() : undefined), [stage]);
  useEffect(() => () => void (over.current && setTimeout(showAdIfDue, 400)), []);

  const finish = useCallback(() => {
    if (over.current) return;
    over.current = true;
    const f = finishHero(engine.current);
    engine.current.done = f;
    noteGameFinished();
    dispatch(nation ? { type: PC.NATION, payload: { result: f.result, hero: f.hero } } : { type: gameActions.FINALIZE_MATCHDAY, payload: { ...f.result, hero: f.hero } });
  }, [dispatch, nation]);

  const kickOff = (quick) => {
    if (engine.current || !game) return;
    engine.current = createHeroMatch(state, game.match, nation ? { teams: { home: game.home, away: game.away }, side: game.side, day: game.day, conditions: null, big: game.big, noAims: true } : { day: heroDay(state, game.match), conditions: game.conditions });
    if (quick) {
      simHero(engine.current);
      finish();
      setStage("post");
    } else setStage("live");
  };

  const m = engine.current;
  const onPost = useCallback(() => setStage("post"), []);

  if (!pc || !game || stage === "gone") {
    return (
      <View style={P.screen}>
        <View style={[st.bar, { paddingTop: size.headerTop }, headerEdge]}><HeaderBackButton navigation={navigation} /><Text style={st.barTitle}>Match</Text></View>
        <Text style={[P.p, { padding: 20 }]}>This match has been played.</Text>
      </View>
    );
  }

  const score = m ? m.score : { home: 0, away: 0 }, so = m?.shootout, periodText = !m ? "Kick-off" : so ? `${pens(so, "home")}-${pens(so, "away")} pens` : m.aet ? "AET" : "FT";
  const board = (
    <View style={[st.board, { paddingTop: 10 }]}>
      <Text style={st.comp} numberOfLines={1} asWritten>{game.title}</Text>
      <View style={st.boardRow}>
        <Club team={game.home} nation={nation} />
        <View style={{ alignItems: "center", minWidth: 92 }}>
          <Text style={st.score} asWritten testID="pm-score">{m ? `${score.home} - ${score.away}` : "v"}</Text>
          <Text style={st.minute} asWritten>{periodText}</Text>
        </View>
        <Club team={game.away} nation={nation} />
      </View>
      {m ? <Scorers m={m} /> : <Text style={st.venue} numberOfLines={1} asWritten>{setting.name}{game.conditions ? ` · ${conditionsLabel(game.conditions)}` : ""}</Text>}
    </View>
  );

  // ── Before ──
  if (stage === "pre") {
    const d = nation ? game.day : heroDay(state, game.match), me = myPlayer(state), slot = d.rested ? { label: "Rested", color: "#F59E0B" } : SLOT[d.slot], duties = d.slot === "out" ? {} : dutiesOf(state), badge = game.conditions ? weatherBadge(game.conditions) : null;
    const news = (
      <View style={{ gap: 12 }}>
        <View style={[P.card, { borderColor: theme.alpha(slot.color, 0.6) }]} testID="pm-day">
          <View style={P.across}>
            <PlayerFace name={pc.name} playerId={pc.heroId} size={54} />
            <View style={{ flex: 1 }}>
              <Text style={[st.slot, { color: slot.color }]}>{slot.label}</Text>
              <Text style={P.p}>{d.why}</Text>
              {d.slot === "bench" ? <Text style={P.dim}>{d.agreed === "second" ? "You come on at half-time." : d.agreed ? `You come on after about ${d.minute} minutes.` : d.minute ? "Stay warm: he likes to change things after the break." : "He may not need a change today."}</Text> : d.off ? <Text style={P.dim}>{d.off <= 46 ? "You come off at half-time." : `You come off after about ${d.off} minutes.`}</Text> : null}
            </View>
          </View>
          {d.rival && d.slot !== "out" ? <Text style={[P.dim, { marginTop: 6 }]}>{d.slot === "start" ? "Next in line for your place" : "Ahead of you today"}: {d.rival.name} ({d.rival.overall})</Text> : null}
        </View>
        <View style={P.card}>
          <Gauge icon="flash" label="Energy" value={me?.fitness ?? 100} />
          <Gauge icon="happy" label="Morale" value={me?.morale ?? 75} />
          <Gauge icon="pulse" label="Form" value={(form(pc) - 4) * 18} text={form(pc).toFixed(1)} />
          <Gauge icon="person" label="Manager" value={pc.manager} />
        </View>
        {nation ? null : <Talk state={state} match={game.match} onSay={(payload) => dispatch({ type: PC.TALK, payload: { matchId: game.match.id, ...payload } })} />}
      </View>
    );
    const plan = (
      <View style={{ gap: 12 }}>
        {game.aims.length && d.slot !== "out" ? (
          <View style={P.card} testID="pm-aims">
            <Text style={P.h}>What the manager wants today</Text>
            {game.aims.map((id) => MATCH_AIMS.find((a) => a.id === id)).filter(Boolean).map((a) => (
              <Row key={a.id} icon="ellipse-outline" color={theme.colors.accent} title={a.text} right={`+${a.xp} XP`} />
            ))}
          </View>
        ) : null}
        <View style={P.card}>
          <Text style={P.h}>Good to know</Text>
          {game.big ? <Text style={[P.p, { marginTop: 5 }]}>• A big one: more eyes, more followers, more XP.</Text> : null}
          {duties.pens || duties.fks || duties.corners ? <Text style={[P.p, { marginTop: 5 }]}>• You take the {[duties.pens && "penalties", duties.fks && "free kicks", duties.corners && "corners"].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1")}.</Text> : null}
          {pc.edge ? <Text style={[P.p, { marginTop: 5 }]}>• You've studied them this week: a little sharper today.</Text> : null}
          <Text style={[P.p, { marginTop: 5 }]}>• How often the ball finds you depends on your team, the opponent, your form and your energy.</Text>
          {badge?.icon && game.conditions?.weather === "heavyRain" ? <Text style={[P.p, { marginTop: 5 }]}>• The pitch is soaked: keepers will spill a few.</Text> : null}
        </View>
      </View>
    );
    return (
      <View style={P.screen} testID="player-match">
        <View style={[st.bar, { paddingTop: size.headerTop }, headerEdge]}>
          <HeaderBackButton navigation={navigation} />
          <Text style={st.barTitle}>Match day</Text>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
          {board}
          {size.split ? <View style={[P.body, { flexDirection: "row" }]}><View style={{ flex: 1 }}>{news}</View><View style={{ flex: 1 }}>{plan}</View></View> : <View style={P.body}>{news}{plan}</View>}
        </ScrollView>
        <View style={[st.foot, { paddingBottom: Math.max(insets.bottom, 10) }, headerEdge]}>
          <Btn testID="pm-sim" label={d.slot === "out" ? "Just the result" : "Let it play"} icon="play-forward" kind="quiet" style={{ flex: 1 }} onPress={() => kickOff(true)} />
          <Btn testID="pm-kickoff" label={d.slot === "out" ? "Watch it" : "Kick off"} icon="football" kind="gold" style={{ flex: 1.4 }} onPress={() => kickOff(false)} />
        </View>
      </View>
    );
  }

  // ── After ──
  if (stage === "post") return <Report m={m} pc={state.pc} board={board} size={size} insets={insets} headerEdge={headerEdge} navigation={navigation} nation={nation} game={game} setting={setting} />;

  // ── During ──
  return <HeroLive engine={m} state={state} game={game} setting={setting} size={size} insets={insets} headerEdge={headerEdge} nation={!!nation} pc={pc} finish={finish} onPost={onPost} />;
}

/** A word with the manager about today: what he wants, what you can ask for, and what was said. */
function Talk({ state, match, onSay }) {
  const [open, setOpen] = useState(false), plan = planFor(state, match), ask = managerAsks(state, match), asks = asksFor(state, match);
  if (plan)
    return (
      <View style={P.card} testID="pm-talk-said">
        <Text style={P.h}>The manager says</Text>
        <Text style={[P.p, { marginTop: 4 }]}>{plan.text}</Text>
        {plan.kind && plan.by === "me" ? <Btn small testID="pm-talk-back" label="I'll play after all" icon="arrow-undo" kind="quiet" onPress={() => onSay({ back: true })} style={{ marginTop: 8 }} /> : null}
      </View>
    );
  if (ask)
    return (
      <View style={[P.card, { borderColor: theme.colors.gold }]} testID="pm-talk-asks">
        <Text style={P.h}>{ask.title}</Text>
        <Text style={[P.p, { marginTop: 4 }]}>{ask.text}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Btn small testID="pm-talk-no" label="I want to play" kind="quiet" onPress={() => onSay({ yes: false })} style={{ flex: 1 }} />
          <Btn small testID="pm-talk-yes" label="Agreed" onPress={() => onSay({ yes: true })} style={{ flex: 1 }} />
        </View>
      </View>
    );
  if (!asks.length) return null;
  return (
    <View style={P.card}>
      <Row testID="pm-talk" icon="chatbubbles" title="Speak to the manager" text="Sit out, or play only part of it" chevron={!open} onPress={() => setOpen(!open)} />
      {open ? asks.map((a) => <Row key={a.id} testID={`pm-talk-${a.id}`} icon={a.icon} title={a.label} text={a.text} chevron onPress={() => onSay({ kind: a.id })} />) : null}
    </View>
  );
}

const SLOT = { start: { label: "Starting", color: "#22C55E" }, bench: { label: "On the bench", color: "#F59E0B" }, out: { label: "Not in the squad", color: "#F0526B" } };
const pens = (so, side) => so[side] ?? 0;
function Club({ team, nation }) {
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 4 }}>
      <TeamBadge teamName={team?.name} teamColor={team?.teamColor} logoUrl={team?.teamLogoUrl} size={44} nation={nation ? team?.name : undefined} />
      <Text style={st.club} numberOfLines={1} asWritten>{team?.displayName || team?.name}</Text>
    </View>
  );
}
function Scorers({ m }) {
  // (each man on a line of his own, with all his goals on it)
  const of = (side) => groupGoals(m.events.filter((e) => e.type === "goal" && e.teamId === m[side].teamId), { short: false });
  const a = of("home"), b = of("away");
  if (!a.length && !b.length) return null;
  const list = (rows, right) => <View style={{ flex: 1 }}>{rows.map((g) => <Text key={g.key} testID="pm-post-scorer" style={[st.scorers, right && { textAlign: "right" }]} asWritten>{g.name} {g.minutes}</Text>)}</View>;
  return (
    <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
      {list(a, true)}
      <Ionicons name="football" size={11} color="rgba(255,255,255,0.6)" />
      {list(b, false)}
    </View>
  );
}

/** The dressing room afterwards: his rating, what he did, what it was worth. */
function Report({ m, pc, board, size, insets, headerEdge, navigation, nation, game, setting }) {
  const [replay, setReplay] = useState(null); // a goal of his, once more
  const f = m.done, h = f.hero, last = pc?.last?.matchId === h.matchId ? pc.last : null, s = h.stats, gk = pc?.role === "GK";
  const left = (
    <View style={{ gap: 12 }}>
      <View style={P.card} testID="pm-report">
        <View style={P.across}>
          <PlayerFace name={pc?.name} playerId={pc?.heroId} size={54} />
          <View style={{ flex: 1 }}>
            <Text style={st.slot}>{h.motm ? "Man of the match" : !h.played ? "Didn't play" : h.rating >= 7.5 ? "Excellent" : h.rating >= 6.7 ? "A good shift" : h.rating >= 6 ? "Steady" : "One to forget"}</Text>
            <Text style={P.p}>{h.played ? `${h.minutes} minutes${h.started ? "" : " off the bench"}${nation ? ` for ${pc.nationality}` : ""}` : h.why}</Text>
          </View>
          {h.played ? <View style={[st.rating, { backgroundColor: rateColor(h.rating) }]}><Text style={[st.ratingText, { fontSize: 20 }]}>{h.rating.toFixed(1)}</Text></View> : null}
        </View>
        {h.played ? (
          <View style={[P.wrap, { marginTop: 10 }]}>
            {(gk ? [["Saves", s.saves], ["Conceded", s.conceded], ["Chances faced", s.chances]] : [["Goals", s.goals], ["Assists", s.assists], ["Shots", s.shots], ["Key passes", s.keyPasses], ["Men beaten", s.dribbles], ["Balls won", s.won]]).map(([l, v]) => (
              <View key={l} style={[st.stat, { flexBasis: "30%" }]}><Text style={st.statValue}>{v}</Text><Text style={st.statLabel}>{l}</Text></View>
            ))}
          </View>
        ) : null}
      </View>
      {last ? (
        <View style={P.card} testID="pm-gains">
          <Text style={P.h}>What it was worth</Text>
          <Effects lines={[{ label: "XP", value: `+${last.xp}` }, last.fans ? { label: "Followers", value: `${last.fans > 0 ? "+" : "-"}${count(Math.abs(last.fans))}`, good: last.fans > 0 } : null, last.bonus ? { label: "Bonus", value: `+${money(last.bonus)}` } : null, last.manager ? { label: "Manager", value: `${last.manager > 0 ? "+" : ""}${last.manager}`, good: last.manager > 0 } : null].filter(Boolean)} />
          {last.ups ? <Text style={[P.p, { marginTop: 6, color: theme.colors.success, fontWeight: "800" }]}>Level up! You're now level {pc.level}, with {pc.points} points to spend.</Text> : null}
          {(last.badges || []).map((b) => <Text key={b.id} style={[P.p, { marginTop: 6, fontWeight: "800", color: theme.colors.textPrimary }]}>{BADGE_DEFINITIONS[b.id]?.icon} {b.level[0].toUpperCase()}{b.level.slice(1)} badge: {BADGE_DEFINITIONS[b.id]?.name}</Text>)}
          {(last.aims || []).map((a) => (
            <View key={a.id} style={[P.across, { paddingVertical: 3, marginTop: 3 }]}>
              <Ionicons name={a.done ? "checkmark-circle" : "close-circle"} size={16} color={a.done ? theme.colors.success : theme.colors.textTertiary} />
              <Text style={[P.p, { flex: 1 }]}>{a.text}</Text>
              {a.done ? <Text style={[P.p, { color: theme.colors.success, fontWeight: "900" }]}>+{a.xp}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
  const right = (
    <View style={P.card}>
      <Text style={P.h}>{h.history.length ? "Your moments" : "The match"}</Text>
      {h.history.length
        ? h.history.map((x, i) => (
          <View key={i} style={st.line}>
            <Text style={st.lineMin}>{x.minute}'</Text>
            <Text style={[P.p, { flex: 1 }]}><Text style={[P.strong, { color: { goal: theme.colors.success, win: theme.colors.success, bad: theme.colors.error }[x.tone] || theme.colors.textPrimary }]}>{x.title} </Text>{String(x.text || "").replace(/^(GOAL|PENALTY|SAVED|MISSED)! /, "")}</Text>
            {m.clips?.has(x) ? <View><ReplayChip onPress={() => setReplay(m.clips.get(x))} /></View> : null}
          </View>
        ))
        : [...m.commentary].filter((c) => ["goal", "red", "penalty"].includes(c.kind)).slice(-10).map((c, i) => (
          <View key={i} style={st.line}><Text style={st.lineMin}>{c.minute}'</Text><Text style={[P.p, { flex: 1 }]}>{c.text}</Text></View>
        ))}
    </View>
  );
  return (
    <View style={P.screen} testID="player-match">
      <View style={[st.bar, { paddingTop: size.headerTop }, headerEdge]}><Text style={st.barTitle}>Full time</Text></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
        {board}
        {size.split ? <View style={[P.body, { flexDirection: "row" }]}><View style={{ flex: 1 }}>{left}</View><View style={{ flex: 1 }}>{right}</View></View> : <View style={P.body}>{left}{right}</View>}
      </ScrollView>
      <View style={[st.foot, { paddingBottom: Math.max(insets.bottom, 10) }, headerEdge]}>
        <Btn testID="pm-done" label="Continue" icon="checkmark" style={{ flex: 1 }} onPress={() => navigation.goBack()} />
      </View>
      {replay ? (
        <ReplayStage
          clip={replay.clip} words={replayWords(replay.clip, replay.minute)} width={size.windowWidth - size.side.left - size.side.right} height={size.height} landscape={size.landscape} edge={size.edge} insets={insets} topPad={Math.max(insets.top, 6) + 8}
          look={setting.look} clubName={game.home?.name} kits={setting.kits} conditions={game.conditions} minute={replay.minute} onDone={() => setReplay(null)} doneLabel="Close"
        />
      ) : null}
    </View>
  );
}

const st = trackStyles({
  bar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  barTitle: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  board: { paddingHorizontal: 14, paddingBottom: 12, backgroundColor: "#16181D" },
  comp: { color: "rgba(255,255,255,0.65)", fontSize: 11, fontWeight: "800", textAlign: "center", marginBottom: 6 },
  boardRow: { flexDirection: "row", alignItems: "center" },
  club: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "800", textAlign: "center" },
  score: { color: "#FFFFFF", fontSize: 30, fontWeight: "900", fontVariant: ["tabular-nums"] },
  minute: { color: "#FFC94A", fontSize: 12, fontWeight: "900" },
  venue: { color: "rgba(255,255,255,0.6)", fontSize: 11, textAlign: "center", marginTop: 8 },
  scorers: { color: "rgba(255,255,255,0.8)", fontSize: 10.5, lineHeight: 14 },
  slot: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  foot: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 10, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  rating: { minWidth: 44, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, alignItems: "center" },
  ratingText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  stat: { flexGrow: 1, minWidth: 54, alignItems: "center", paddingVertical: 6, paddingHorizontal: 4, borderRadius: 9, backgroundColor: theme.colors.surfaceSecondary },
  statValue: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  statLabel: { fontSize: 9.5, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  line: { flexDirection: "row", gap: 8, paddingVertical: 4 },
  lineMin: { width: 30, fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary, textAlign: "right", lineHeight: 17 },
});
