/**
 * TournamentHomeScreen — the Home tab during a summer tournament
 * (utils/tournaments.js):
 *   pick   → the country picker: a globe (World Cup, Club World Cup) or a map
 *            of the continent, with a strip of flags underneath; select on
 *            either, then "Lead <nation>".
 *   squad  → name the 22 (the squad builder in selection mode: the nation's
 *            players, "My club" filter, no Create tab, no prices).
 *   play / done → the tournament hub: next match, the group, the bracket, top
 *            scorers, the champion and awards at the end.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { gradientEdge } from "../../utils/orientation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";
import WorldMap from "../../components/tournament/WorldMap";
import NationSlider from "../../components/tournament/NationSlider";
import GroupTable from "../../components/tournament/GroupTable";
import SideMark from "../../components/tournament/SideMark";
import BracketView from "../../components/BracketView";
import SquadBuilder from "../customTeam/SquadBuilder";
import { CONFEDS, TOURNAMENTS } from "../../data/tournamentData";
import {
  TOURNAMENT_ACTIONS,
  SQUAD_SIZE,
  groupTables,
  bracketRounds,
  topScorers,
  userMatchNow,
  formatLine,
  groupLetter,
  TOURNAMENT_AWARD_DEFS,
  wholeSquad,
  clubTournamentSquad,
} from "../../utils/tournaments";
import { loadSquadPool, startTournamentFlow, autoPick } from "../../utils/tournamentFlow";
import UnlockSheet, { coinText } from "../../components/UnlockSheet";
import { useUnlocks } from "../../utils/unlocks";
import { flagEmoji } from "../../utils/flags";

const str = (v) => (v == null ? "" : String(v));

/** Pick the side the manager's club players come from most (nations; of those that are `open`), or his club. */
export function defaultPick(T, state, open = () => true) {
  if (T.userId) return T.userId;
  if (T.kind === "clubs") return (T.entrants.find((e) => e.mine) || T.entrants[0])?.id || null;
  const me = (state.teams || []).find((t) => t.id === state.playerTeam);
  const count = {};
  for (const p of me?.players || []) count[p.nationality] = (count[p.nationality] || 0) + 1;
  const best = T.entrants.filter(open).sort((a, b) => (count[b.nation] || 0) - (count[a.nation] || 0) || b.rating - a.rating)[0];
  return best?.id || null;
}

/** My club's players in a side's pool. */
export function myPlayersFor(state, entrant) {
  const me = (state.teams || []).find((t) => t.id === state.playerTeam);
  if (!me || !entrant) return [];
  if (entrant.clubId) return entrant.clubId === str(state.playerTeam) ? me.players : [];
  return me.players.filter((p) => p.nationality === entrant.nation);
}

// (a phone on its side: slimmer, no kicker)
function Hero({ T, children, compact = false }) {
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  return (
    <LinearGradient colors={[theme.alpha ? theme.alpha(T.color || "#1C2942", 0.45) : "#16213A", theme.colors.primary]} style={[styles.hero, compact && styles.heroCompact, gradientEdge(headerEdge, 16)]}>
      {!compact && <Text style={styles.kicker}>{T.kind === "clubs" ? "CLUB TOURNAMENT" : "INTERNATIONAL TOURNAMENT"} · SUMMER {T.year}</Text>}
      <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]} testID="tournament-title">{T.name}</Text>
      <Text style={styles.heroSub}>
        {T.hosts?.length ? `Hosts: ${T.hosts.join(", ")} · ` : ""}
        {formatLine(T.key)}
      </Text>
      {children}
    </LinearGradient>
  );
}

// ── 1. The country picker ────────────────────────────────────────────────────

function CountryPicker({ T, state, dispatch, navigation }) {
  const { width, height, compact, split } = useScreenSize();
  const clubs = T.kind === "clubs";
  // Nations are opened with coins, all but the five weakest (utils/unlocks.js). Clubs never are
  const { nationOpen, nationPrice } = useUnlocks();
  const priceOf = (e) => (clubs || nationOpen(e.nation, T.entrants) ? 0 : nationPrice(e.nation, T.entrants));
  const [ask, setAsk] = useState(null);
  // (until he taps one: the suggestion, which follows what is open)
  const [tapped, setSel] = useState(null);
  const sel = T.entrants.some((e) => e.id === tapped) ? tapped : defaultPick(T, state, (e) => !priceOf(e));
  const [mapBusy, setMapBusy] = useState(false); // the page holds still while the globe is turned
  const prices = T.entrants.map(priceOf).join();
  const items = useMemo(
    () => T.entrants.map((e) => ({ id: e.id, nation: e.nation, label: e.name, color: e.color, rating: e.rating, host: e.host, mine: e.mine, logo: e.logo, price: priceOf(e) })),
    [T.entrants, prices], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lead = (id) => dispatch({ type: TOURNAMENT_ACTIONS.PICK, payload: { id } });
  const entrant = T.entrants.find((e) => e.id === sel);
  const ranked = useMemo(() => [...T.entrants].sort((a, b) => b.rating - a.rating), [T.entrants]);
  const rank = entrant ? ranked.findIndex((e) => e.id === entrant.id) + 1 : 0;
  const mine = myPlayersFor(state, entrant);
  // A wide screen: the map on the left (sized to its pane and, the globe, to the height), the rest beside it
  const PICK_LEFT_FLEX = 1.1;
  const mapW = Math.min(split ? paneWidths(width, { leftFlex: PICK_LEFT_FLEX }).left - 8 : width, 560);
  const region = TOURNAMENTS[T.key]?.region || "WORLD";
  const mapH = region === "WORLD" ? Math.min(mapW, 400, split ? Math.max(240, height - 120) : 400) : undefined;

  const skip = () =>
    Alert.alert(`Skip the ${T.short || T.name}?`, "The tournament will be played without you and your club season starts straight away.", [
      { text: "Stay", style: "cancel" },
      { text: "Skip it", style: "destructive", onPress: () => dispatch({ type: TOURNAMENT_ACTIONS.CLOSE }) },
    ]);

  const heroEl = (
    <Hero T={T} compact={compact}>
      <Text style={[styles.heroAsk, compact && styles.heroAskCompact]}>Which {clubs ? "club" : "nation"} will you lead?</Text>
    </Hero>
  );
  const mapEl = (
    <View style={{ alignItems: "center" }}>
      <WorldMap region={region} items={items} selectedId={sel} onSelect={setSel} onGesture={setMapBusy} width={mapW} height={mapH} />
      <Text style={styles.mapHint}>{region === "WORLD" ? "Drag to turn the globe · tap a country to pick it" : "Tap a country to pick it"}</Text>
    </View>
  );
  const sliderEl = <NationSlider items={items} selectedId={sel} onSelect={setSel} clubs={clubs} />;
  const infoEl = entrant ? (
        <View style={styles.infoCard} testID="picker-info">
          <View style={styles.infoHead}>
            <SideMark side={entrant} clubs={clubs} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoName}>{entrant.name}</Text>
              <Text style={styles.infoMeta}>
                {clubs ? `${entrant.country || entrant.nation} · ` : ""}
                {CONFEDS[entrant.confed]?.name || entrant.confed}
                {entrant.host ? " · Hosts" : ""}
              </Text>
            </View>
            <View style={styles.rankPill}>
              <Text style={styles.rankNum}>#{rank}</Text>
              <Text style={styles.rankOf}>of {T.entrants.length}</Text>
            </View>
          </View>
          <View style={styles.infoStats}>
            <Stat label="Strength" value={Math.round(entrant.rating)} />
            <Stat label={clubs ? "Your club" : "Your players"} value={clubs ? (entrant.mine ? "Yes" : "No") : mine.length} />
            <Stat label="Squad" value={`${SQUAD_SIZE} players`} />
          </View>
          {!clubs && mine.length > 0 && (
            <Text style={styles.infoNote} numberOfLines={2}>
              From your club: {mine.slice(0, 5).map((p) => p.name).join(", ")}
              {mine.length > 5 ? ` +${mine.length - 5}` : ""}
            </Text>
          )}
          {priceOf(entrant) ? (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => setAsk({ kind: "nation", name: entrant.nation, flag: flagEmoji(entrant.nation), entrants: T.entrants })} testID="picker-unlock">
              <Ionicons name="lock-closed" size={15} color="#FFFFFF" />
              <Text style={styles.primaryText}>Unlock for {coinText(priceOf(entrant))} coins</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => lead(entrant.id)} testID="picker-confirm">
              <Text style={styles.primaryText}>Lead {entrant.name}</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
  ) : null;
  const skipEl = (
    <TouchableOpacity style={styles.linkRow} onPress={skip} testID="picker-quit">
      <Ionicons name="exit-outline" size={15} color={theme.colors.textTertiary} />
      <Text style={styles.linkText}>Skip the tournament and go back to the club</Text>
    </TouchableOpacity>
  );

  const sheetEl = <UnlockSheet what={ask} onClose={() => setAsk(null)} navigation={navigation} />;

  if (split) {
    return (
      <View style={{ flex: 1 }} testID="tournament-picker">
        {sheetEl}
        <SplitPanes
          testID="picker-split"
          leftFlex={PICK_LEFT_FLEX}
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 8 }} scrollEnabled={!mapBusy}>
              {mapEl}
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              {heroEl}
              {sliderEl}
              {infoEl}
              {skipEl}
            </ScrollView>
          }
        />
      </View>
    );
  }
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }} scrollEnabled={!mapBusy} testID="tournament-picker">
      {sheetEl}
      {heroEl}
      {mapEl}
      {sliderEl}
      {infoEl}
      {skipEl}
    </ScrollView>
  );
}

function Stat({ label, value }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// ── 2. The 22 ────────────────────────────────────────────────────────────────

function SquadPicker({ T, state, dispatch }) {
  const insets = useSafeAreaInsets();
  const [pool, setPool] = useState(null);
  const [starting, setStarting] = useState(false);
  const entrant = T.entrants.find((e) => e.id === T.userId);
  useEffect(() => {
    let live = true;
    setPool(null);
    loadSquadPool(state).then((p) => live && setPool(p));
    return () => {
      live = false;
    };
  }, [T.id, T.userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selection = useMemo(() => {
    if (!pool) return null;
    const gen = pool.filter((p) => p.generated).length;
    const clubs = T.kind === "clubs";
    return {
      pool,
      size: SQUAD_SIZE,
      title: `${entrant?.name || ""} · your ${SQUAD_SIZE}`,
      subtitle: T.name,
      allLabel: "All players",
      mineLabel: clubs ? "First team" : "My club",
      note: gen ? `${gen} generated to fill the squad` : `pick ${SQUAD_SIZE}`,
      autoPick: (p, squad) => autoPick(p, squad),
    };
  }, [pool, T.id, T.userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (starting || !selection) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]} testID="tournament-loading">
        <ActivityIndicator color={theme.colors.accent} />
        <Text style={styles.loadingText}>{starting ? "Making the draw…" : `Scouting ${entrant?.name || ""} players…`}</Text>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingTop: insets.top }} testID="tournament-squad">
      <SquadBuilder
        selection={selection}
        onBack={T?.auto ? undefined : () => dispatch({ type: TOURNAMENT_ACTIONS.UNPICK })}
        onComplete={async ({ players }) => {
          setStarting(true);
          try {
            await startTournamentFlow(state, dispatch, players);
          } catch (e) {
            console.warn("Tournament start failed:", e);
            setStarting(false);
          }
        }}
      />
    </View>
  );
}

// ── 2b. The Club World Cup: the whole club squad travels ─────────────────────

function ClubSquadStart({ T, state, dispatch }) {
  const insets = useSafeAreaInsets();
  const [starting, setStarting] = useState(false);
  const entrant = T.entrants.find((e) => e.id === T.userId);
  const squad = useMemo(() => clubTournamentSquad(state), [state.teams, state.playerTeam]); // eslint-disable-line react-hooks/exhaustive-deps
  const byPos = useMemo(() => {
    const out = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    squad.forEach((it) => {
      const k = it.player?.position;
      if (out[k] != null) out[k] += 1;
    });
    return out;
  }, [squad]);
  const start = async () => {
    setStarting(true);
    try {
      await startTournamentFlow(state, dispatch, []);
    } catch (e) {
      console.warn("Tournament start failed:", e);
      setStarting(false);
    }
  };
  if (starting) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]} testID="tournament-loading">
        <ActivityIndicator color={theme.colors.accent} />
        <Text style={styles.loadingText}>Making the draw…</Text>
      </View>
    );
  }
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top, paddingBottom: 40 }} testID="tournament-club-squad">
      <View style={[styles.hero]}>
        <Text style={styles.kicker}>{T.name.toUpperCase()}</Text>
        <Text style={styles.heroTitle}>{entrant?.name}</Text>
        <Text style={styles.heroSub}>Like a European campaign, the whole squad travels — there are no 22 to name.</Text>
      </View>
      <View style={styles.infoCard}>
        <View style={styles.infoStats}>
          <Stat label="Squad" value={`${squad.length} players`} />
          <Stat label="GK" value={String(byPos.GK)} />
          <Stat label="DEF" value={String(byPos.DEF)} />
          <Stat label="MID" value={String(byPos.MID)} />
          <Stat label="FWD" value={String(byPos.FWD)} />
        </View>
        <Text style={styles.infoNote}>Players out on loan stay where they are. Line-ups and tactics are set before each match, as in the season.</Text>
        <TouchableOpacity testID="tournament-club-start" style={[styles.primaryBtn, squad.length < 11 && { opacity: 0.5 }]} disabled={squad.length < 11} onPress={start}>
          <Ionicons name="football" size={16} color="#FFFFFF" />
          <Text style={styles.primaryText}>Start the tournament</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

// ── 3. The hub ───────────────────────────────────────────────────────────────

export function teamOfT(T) {
  const byId = new Map([...(T.entrants || []).map((e) => [e.id, { ...e, short: e.code }]), ...(T.teams || []).map((t) => [t.id, { ...(T.entrants.find((e) => e.id === t.id) || {}), ...t, color: t.teamColor, logo: t.teamLogoUrl, short: t.shortName }])]);
  return (id) => byId.get(id) || null;
}

function MatchCard({ T, m, navigation, teamOf }) {
  const home = teamOf(m.homeTeam);
  const away = teamOf(m.awayTeam);
  const clubs = T.kind === "clubs";
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.nextCard}
      onPress={() => navigation.navigate("MatchDay", { matchId: m.id, tournament: true })}
      testID="tournament-next-match"
    >
      <Text style={styles.nextKicker}>NEXT MATCH · {m.round?.toUpperCase()}</Text>
      <View style={styles.nextRow}>
        <View style={styles.nextSide}>
          <SideMark side={home} clubs={clubs} size={40} />
          <Text style={styles.nextName} numberOfLines={1}>{home?.name}</Text>
        </View>
        <Text style={styles.nextV}>v</Text>
        <View style={styles.nextSide}>
          <SideMark side={away} clubs={clubs} size={40} />
          <Text style={styles.nextName} numberOfLines={1}>{away?.name}</Text>
        </View>
      </View>
      <Text style={styles.nextMeta}>
        {m.dateLabel ? `${m.dateLabel} · ` : ""}
        {m.venue || ""}
      </Text>
      <View style={styles.playBtn}>
        <Ionicons name="football" size={15} color="#111111" />
        <Text style={[styles.primaryText, { color: "#111111" }]}>Match Day</Text>
      </View>
    </TouchableOpacity>
  );
}

function Champion({ T, teamOf, dispatch }) {
  const r = T.result;
  if (!r) return null;
  const won = r.winner?.id === T.userId;
  const clubs = T.kind === "clubs";
  return (
    <View style={[styles.champ, won && { borderColor: theme.colors.gold }]} testID="tournament-champion">
      <Ionicons name="trophy" size={34} color={theme.colors.gold} />
      <Text style={styles.champKicker}>{won ? "CHAMPIONS!" : "WINNERS"}</Text>
      <View style={styles.champRow}>
        <SideMark side={teamOf(r.winner.id) || r.winner} clubs={clubs} size={30} />
        <Text style={styles.champName}>{r.winner.name}</Text>
      </View>
      <Text style={styles.champSub}>
        Final: {teamOf(r.final.home)?.name} {r.final.score} {teamOf(r.final.away)?.name}
      </Text>
      <Text style={styles.champSub}>Your {clubs ? "club" : "nation"}: {r.userResult}</Text>
      {(r.awards || []).length > 0 && (
        <View style={styles.awards}>
          {r.awards.map((a) => {
            const d = TOURNAMENT_AWARD_DEFS[a.key];
            return (
              <View key={a.key} style={styles.awardRow}>
                <Ionicons name={d.icon} size={16} color={d.color} />
                <Text style={styles.awardName}>{d.name}</Text>
                <Text style={styles.awardWho} numberOfLines={1}>
                  {a.name} <Text style={{ color: theme.colors.textTertiary }}>({a.teamName})</Text>
                </Text>
              </View>
            );
          })}
        </View>
      )}
      <TouchableOpacity style={[styles.primaryBtn, { alignSelf: "stretch" }]} onPress={() => dispatch({ type: TOURNAMENT_ACTIONS.CLOSE })} testID="tournament-back-to-club">
        <Text style={styles.primaryText}>Back to the club</Text>
        <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );
}

function Hub({ T, state, dispatch, navigation }) {
  const { split, compact } = useScreenSize();
  const tables = useMemo(() => groupTables(T), [T]);
  const rounds = useMemo(() => bracketRounds(T), [T]);
  const scorers = useMemo(() => topScorers(T, 8), [T]);
  const teamOf = useMemo(() => teamOfT(T), [T]);
  const [allGroups, setAllGroups] = useState(false);
  const def = TOURNAMENTS[T.key];
  const myGroup = T.groups.findIndex((g) => g.includes(T.userId));
  const next = userMatchNow(T);
  const me = teamOf(T.userId);
  const clubs = T.kind === "clubs";
  const roundName = (T.rounds || []).find((r) => r.n === T.round)?.name || "";
  const thirdsGo = def.ko > def.groups * 2;
  const recent = (T.matches || []).filter((m) => m.played && (m.homeTeam === T.userId || m.awayTeam === T.userId)).sort((a, b) => b.week - a.week);

  // The hub in parts: on a wide screen, our side (next match, results, scorers,
  // links) on the left and the competition (groups, bracket) on the right
  const heroEl = (
    <Hero T={T} compact={compact}>
      <View style={styles.meRow}>
        <SideMark side={me} clubs={clubs} size={26} />
        <Text style={styles.meName}>{me?.name}</Text>
        <Text style={styles.meStatus}>
          {T.phase === "done" ? T.result?.userResult : T.userOut ? "Knocked out" : T.userBest || "Group stage"}
        </Text>
      </View>
      {T.phase === "play" && <Text style={styles.roundLine}>{roundName}</Text>}
    </Hero>
  );
  const ourEl = (
    <>
      {T.phase === "done" && <Champion T={T} teamOf={teamOf} dispatch={dispatch} />}
      {next && <MatchCard T={T} m={next} navigation={navigation} teamOf={teamOf} />}
      {T.phase === "play" && !next && (
        <View style={styles.simCard}>
          <Text style={styles.simText}>
            {T.userOut ? `We're out. ${roundName}: the others play on.` : `${roundName}: the other matches are still to be played.`}
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => dispatch({ type: TOURNAMENT_ACTIONS.SIM })} testID="tournament-sim">
            <Text style={styles.primaryText}>Play {roundName}</Text>
            <Ionicons name="play-forward" size={15} color="#FFFFFF" />
          </TouchableOpacity>
          {T.userOut && (
            <TouchableOpacity style={styles.linkRow} onPress={() => dispatch({ type: TOURNAMENT_ACTIONS.SIM, payload: { all: true } })} testID="tournament-sim-all">
              <Ionicons name="flash-outline" size={15} color={theme.colors.textTertiary} />
              <Text style={styles.linkText}>Simulate to the final</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {recent.length > 0 && (
        <>
          <Text style={styles.section}>Our results</Text>
          <View style={styles.card}>
            {recent.slice(0, 7).map((m) => {
              const home = m.homeTeam === T.userId;
              const my = home ? m.homeScore : m.awayScore;
              const th = home ? m.awayScore : m.homeScore;
              const res = my > th ? "W" : my < th ? "L" : m.shootout ? ((home ? m.shootout.home > m.shootout.away : m.shootout.away > m.shootout.home) ? "W" : "L") : "D";
              const opp = teamOf(home ? m.awayTeam : m.homeTeam);
              return (
                <TouchableOpacity key={m.id} style={styles.resRow} onPress={() => navigation.navigate("MatchDetail", { matchId: m.id })}>
                  <View style={[styles.resPill, { backgroundColor: res === "W" ? theme.colors.win : res === "L" ? theme.colors.loss : theme.colors.draw }]}>
                    <Text style={styles.resPillText}>{res}</Text>
                  </View>
                  <SideMark side={opp} clubs={clubs} size={18} />
                  <Text style={styles.resOpp} numberOfLines={1}>{opp?.name}</Text>
                  <Text style={styles.resScore}>
                    {my}-{th}
                    {m.shootout ? " (p)" : ""}
                  </Text>
                  <Text style={styles.resRound} numberOfLines={1}>{m.stage === "group" ? `MD${m.week}` : m.round}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </>
  );
  const groupsEl = (
    <>
      <View style={styles.sectionRow}>
        <Text style={styles.section}>{allGroups ? "Groups" : `Group ${groupLetter(Math.max(0, myGroup))}`}</Text>
        <TouchableOpacity onPress={() => setAllGroups(!allGroups)} testID="toggle-groups">
          <Text style={styles.sectionLink}>{allGroups ? "Our group" : `All ${tables.length} groups`}</Text>
        </TouchableOpacity>
      </View>
      {(allGroups ? tables.map((rows, i) => [rows, i]) : myGroup >= 0 ? [[tables[myGroup], myGroup]] : []).map(([rows, i]) => (
        <GroupTable key={i} T={T} index={i} rows={rows} highlightId={T.userId} thirdsGo={thirdsGo} />
      ))}
    </>
  );
  const koEl = (
    <>
      <Text style={styles.section}>Knockout</Text>
      <View style={styles.card}>
        <View style={{ padding: 10 }}>
          <BracketView rounds={rounds} team={teamOf} highlightId={T.userId} testID="tournament-bracket" />
        </View>
      </View>
    </>
  );
  const scorersEl = (
    <>
      {scorers.length > 0 && (
        <>
          <Text style={styles.section}>Golden Boot race</Text>
          <View style={styles.card} testID="tournament-scorers">
            {scorers.map((r, i) => (
              <View key={r.id} style={styles.scRow}>
                <Text style={styles.scPos}>{i + 1}</Text>
                <SideMark side={teamOf(r.t)} clubs={clubs} size={18} />
                <Text style={[styles.scName, r.t === T.userId && { color: theme.colors.gold }]} numberOfLines={1}>{r.n}</Text>
                <Text style={styles.scA}>{r.a}A</Text>
                <Text style={styles.scG}>{r.g}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </>
  );
  const linksEl = (
    <>
      <TouchableOpacity style={styles.linkCard} onPress={() => navigation.navigate("TournamentStats")} testID="tournament-stats-link">
        <Ionicons name="stats-chart" size={18} color={theme.colors.accent} />
        <Text style={styles.linkCardText}>Player stats</Text>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.linkCard} onPress={() => navigation.navigate("TournamentHistory", { key: T.key })} testID="tournament-history-link">
        <Ionicons name="ribbon" size={18} color={theme.colors.gold} />
        <Text style={styles.linkCardText}>Past winners</Text>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      {T.phase === "play" && (
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() =>
            Alert.alert("Leave the tournament?", "The rest of it will be simulated (your side too) and you go back to the club.", [
              { text: "Stay", style: "cancel" },
              { text: "Leave", style: "destructive", onPress: () => dispatch({ type: TOURNAMENT_ACTIONS.CLOSE }) },
            ])
          }
          testID="tournament-quit"
        >
          <Ionicons name="exit-outline" size={15} color={theme.colors.textTertiary} />
          <Text style={styles.linkText}>Leave early and go back to the club</Text>
        </TouchableOpacity>
      )}
    </>
  );

  if (split) {
    return (
      <View style={{ flex: 1 }} testID="tournament-hub">
        <SplitPanes
          testID="hub-split"
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              {heroEl}
              <View style={styles.body}>
                {ourEl}
                {scorersEl}
                {linksEl}
              </View>
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <View style={styles.body}>
                {groupsEl}
                {koEl}
              </View>
            </ScrollView>
          }
        />
      </View>
    );
  }
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }} testID="tournament-hub">
      {heroEl}

      <View style={styles.body}>
        {ourEl}

        {groupsEl}

        {koEl}

        {scorersEl}
        {linksEl}
      </View>
    </ScrollView>
  );
}

export default function TournamentHomeScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const T = state.tournament;
  if (!T) return <View style={styles.screen} />;
  if (T.phase === "squad") {
    return (
      <View style={styles.screen}>
        {wholeSquad(T) ? <ClubSquadStart T={T} state={state} dispatch={dispatch} /> : <SquadPicker T={T} state={state} dispatch={dispatch} />}
      </View>
    );
  }
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {T.phase === "pick" ? <CountryPicker T={T} state={state} dispatch={dispatch} navigation={navigation} /> : <Hub T={T} state={state} dispatch={dispatch} navigation={navigation} />}
    </View>
  );
}

const styles = trackStyles({
  mapHint: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6, textAlign: "center" },
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: theme.colors.primary },
  loadingText: { fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary },
  hero: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 },
  // A phone on its side: a slimmer hero
  heroCompact: { paddingTop: 8, paddingBottom: 10 },
  heroTitleCompact: { fontSize: 19, marginTop: 0 },
  heroAskCompact: { marginTop: 6 },
  kicker: { fontSize: 10, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.textTertiary },
  heroTitle: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 4 },
  heroSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  heroAsk: { fontSize: 14, fontWeight: "800", color: theme.colors.gold, marginTop: 10 },
  meRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  meName: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  meStatus: { marginLeft: "auto", fontSize: 11, fontWeight: "800", color: theme.colors.accent, textTransform: "uppercase", letterSpacing: 0.6 },
  roundLine: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary, marginTop: 6 },
  body: { paddingHorizontal: 14 },
  infoCard: { marginHorizontal: 14, marginTop: 10, padding: 14, borderRadius: 16, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, gap: 10 },
  infoHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  infoName: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  infoMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  rankPill: { alignItems: "center", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  rankNum: { fontSize: 15, fontWeight: "900", color: theme.colors.gold },
  rankOf: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary },
  infoStats: { flexDirection: "row", paddingVertical: 6, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  statValue: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  statLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
  infoNote: { fontSize: 12, color: theme.colors.textSecondary },
  primaryBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 44, borderRadius: 12, backgroundColor: theme.colors.accent, marginTop: 4 },
  primaryText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14 },
  linkText: { fontSize: 12, fontWeight: "700", color: theme.colors.textTertiary },
  section: { fontSize: 12, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, marginTop: 18, marginBottom: 8 },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  sectionLink: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  card: { borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  nextCard: { marginTop: 14, padding: 16, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.goldSoft, gap: 10 },
  nextKicker: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.gold, textAlign: "center" },
  nextRow: { flexDirection: "row", alignItems: "center" },
  nextSide: { flex: 1, alignItems: "center", gap: 6 },
  nextName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  nextV: { fontSize: 14, fontWeight: "900", color: theme.colors.textTertiary },
  nextMeta: { fontSize: 11, color: theme.colors.textSecondary, textAlign: "center" },
  playBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: theme.colors.gold },
  simCard: { marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  simText: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 6 },
  champ: { marginTop: 14, padding: 16, borderRadius: 18, alignItems: "center", gap: 6, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  champKicker: { fontSize: 11, fontWeight: "900", letterSpacing: 1.4, color: theme.colors.gold },
  champRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  champName: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  champSub: { fontSize: 12, color: theme.colors.textSecondary },
  awards: { alignSelf: "stretch", marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, gap: 6 },
  awardRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  awardName: { width: 120, fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  awardWho: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  resRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  resPill: { width: 20, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  resPillText: { fontSize: 11, fontWeight: "900", color: "#111111" },
  resOpp: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  resScore: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  resRound: { width: 92, textAlign: "right", fontSize: 11, color: theme.colors.textTertiary },
  scRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  scPos: { width: 16, fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary },
  scName: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  scA: { fontSize: 11, color: theme.colors.textTertiary, width: 28, textAlign: "right" },
  scG: { fontSize: 15, fontWeight: "900", color: theme.colors.gold, width: 24, textAlign: "right" },
  linkCard: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  linkCardText: { flex: 1, fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
});
