import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { cupOverview, winnerOf, cupBracketRounds, entryRound } from "../utils/cup";
import BracketView from "../components/BracketView";
import { formatBonus } from "../utils/objectives";
import { teamById } from "../utils/teamLookup";
import { neutralVenue } from "../utils/venues";
import { CompStats } from "../components/WorldLeaguesView";
import SuperCupCard from "../components/SuperCupCard";
import { tierName } from "../utils/world";
import { countryTiers, TIER_BY_KEY, fictionalLeagueShort } from "../data/worldLeagues";

// Short name for lists, unless it is only a made-up code ("SHE" for Sheffield United): then the name
// Stats: every tie of the cup, the ones without the manager's league clubs played out (cupSim.js)
const CUP_SOURCE = { kind: "domestic" };
const LEAGUE_CUP_SOURCE = { kind: "domestic", slot: "leagueCup" };
const listName = (t) => (t?.shortName && !/^[A-Z]{2,4}$/.test(t.shortName) ? t.shortName : t?.name || "?");

/** The domestic cups (the national one and, where there is one, the league cup): every round's draw and results, prize money and past winners. */
export default function CupScreen({ navigation, route }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { split } = useScreenSize();
  const hasLeagueCup = state.leagueCup?.season === state.currentSeason;
  const [picked, setPicked] = useState(route?.params?.slot || "cup");
  const slot = picked === "leagueCup" && hasLeagueCup ? "leagueCup" : "cup";
  const ov = useMemo(() => cupOverview(state, slot), [state, slot]);
  const current = ov ? Math.max(0, ov.rounds.findIndex((r) => r.drawn && !r.done)) : 0;
  const [sel, setSel] = useState(null);
  const [view, setView] = useState("rounds");
  const [showByes, setShowByes] = useState(false);
  const ri = sel ?? (ov?.winner ? ov.rounds.length - 1 : current);
  // Entrants come from every division of the country: clubs outside the
  // manager's league are looked up in the world (or the guest squads)
  const team = (id) => teamById(state, id);
  const bracketTeam = (id) => {
    const t = team(id);
    return t ? { name: t.name, short: t.shortName, color: t.teamColor, logo: t.teamLogoUrl } : { name: "TBD" };
  };
  // "L1"-style tag for clubs from another division than the manager's
  const userLevel = TIER_BY_KEY[state.world?.userLeague]?.level;
  const divTag = (id) => {
    const lv = ov?.levels?.[String(id)];
    if (!lv || lv === userLevel) return "";
    const tier = countryTiers(TIER_BY_KEY[state.world?.userLeague]?.country).find((t) => t.level === lv);
    if (!tier) return `Div ${lv}`;
    return state.world?.realNames === false ? fictionalLeagueShort(tier) : tier.short || tierName(state.world, tier.key);
  };
  const statsTeam = (id) => {
    const t = team(id);
    return t ? { name: t.name, short: t.shortName, color: t.teamColor, logo: t.teamLogoUrl } : { name: "?" };
  };

  const myCountry = state.world?.meta?.[state.world?.userLeague]?.country || null;
  const inUefa = (state.world?.superCups?.list?.UEFA?.seeds || []).some((id) => String(id) === String(state.playerTeam));

  if (!ov) {
    return (
      <View style={styles.container}>
        <Header insets={insets} navigation={navigation} title="Cup" />
        <Text style={[styles.dim, { padding: 20 }]}>The cup draw hasn't been made yet. Press Continue to start the season.</Text>
      </View>
    );
  }

  const finals = (state.cupHistory || []).filter((h) => (h.slot || "cup") === slot).reverse();
  const round = ov.rounds[Math.min(ri, ov.rounds.length - 1)];
  // Where a neutral round is played: the one ground of a final, several for a round of ties
  const grounds = round.neutral ? [...new Set(round.ties.map((m) => neutralVenue(state, m)?.label).filter(Boolean))] : [];
  const roundVenue = grounds.length === 1 ? grounds[0] : "Neutral ground";
  const myTie = round.ties.find((m) => m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam);
  const status = ov.winner
    ? ov.winner === state.playerTeam
      ? { text: "Champions!", color: theme.colors.gold, icon: "trophy" }
      : { text: `${team(ov.winner)?.name} won the cup`, color: theme.colors.textSecondary, icon: "trophy-outline" }
    : ov.userExitRound
      ? { text: `Knocked out in the ${ov.userExitRound}`, color: "#F0526B", icon: "close-circle" }
      : (ov.rounds[current]?.byes || []).includes(state.playerTeam)
        ? { text: `We come in at the ${(current < (entryRound(ov, state.playerTeam)?.index ?? 0) ? entryRound(ov, state.playerTeam) : ov.rounds[current + 1])?.name || "next round"}`, color: "#22C55E", icon: "checkmark-circle" }
        : { text: `Still in it — ${ov.rounds[current]?.name}`, color: "#22C55E", icon: "checkmark-circle" };

  // The cup itself (status, rounds / bracket / stats) and what is around it
  // (prize money, past winners, super cups): one column, or side by side in
  // split screen (a phone on its side, a tablet)
  const main = (
      <>
        {hasLeagueCup && (
          <View style={[styles.segment, { marginTop: 0, marginBottom: 10 }]} testID="cup-picker">
            {[["cup", state.cup?.name], ["leagueCup", state.leagueCup?.name]].map(([k, name]) => (
              <TouchableOpacity
                key={k}
                testID={`cup-pick-${k}`}
                style={[styles.segBtn, slot === k && styles.segOn]}
                onPress={() => {
                  setPicked(k);
                  setSel(null);
                }}
              >
                <CompetitionLogo name={name} size={16} fallback={<Ionicons name="trophy" size={13} color={slot === k ? theme.colors.accent : theme.colors.textTertiary} />} />
                <Text style={[styles.chipText, slot === k && { color: theme.colors.accent }]} numberOfLines={1}>{name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={[styles.hero]} testID="cup-status">
          <CompetitionLogo name={ov.name} size={44} fallback={<Ionicons name={status.icon} size={26} color={status.color} />} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroText, { color: status.color }]}>{status.text}</Text>
            <Text style={styles.dim}>
              Season {ov.season} · {ov.entrants || ov.alive?.length || 0} clubs · {ov.rounds.length} rounds · TV fee {formatBonus(ov.tvFee)} · winners' bonus {formatBonus(ov.winnerBonus)}
            </Text>
          </View>
        </View>

        <View style={styles.segment}>
          {[
            ["rounds", "Rounds", "list"],
            ["bracket", "Bracket", "git-merge"],
            ["stats", "Stats", "stats-chart"],
          ].map(([k, label, icon]) => (
            <TouchableOpacity key={k} testID={`cup-view-${k}`} style={[styles.segBtn, view === k && styles.segOn]} onPress={() => setView(k)}>
              <Ionicons name={icon} size={13} color={view === k ? theme.colors.accent : theme.colors.textTertiary} />
              <Text style={[styles.chipText, view === k && { color: theme.colors.accent }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {view === "bracket" && (
          <View style={[styles.card, { marginTop: 4 }]} testID="cup-bracket">
            <BracketView rounds={cupBracketRounds(state, slot)} team={bracketTeam} highlightId={state.playerTeam} />
          </View>
        )}

        {view === "stats" && (
          <View style={{ marginTop: 8 }}>
            <CompStats state={state} source={slot === "leagueCup" ? LEAGUE_CUP_SOURCE : CUP_SOURCE} teamOf={statsTeam} testID="cup-stats" emptyText="No cup matches played yet." />
          </View>
        )}

        {view === "rounds" && (
        <>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 10 }}>
          {ov.rounds.map((r, i) => (
            <TouchableOpacity key={r.index} testID={`cup-round-${i}`} style={[styles.chip, ri === i && styles.chipOn, !r.drawn && { opacity: 0.5 }]} onPress={() => setSel(i)}>
              <Text style={[styles.chipText, ri === i && { color: theme.colors.accent }]}>{r.name}</Text>
              <Text style={styles.chipSub}>Wk {r.week}{r.week2 ? ` & ${r.week2}` : ""}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{round.name}</Text>
            <Text style={styles.dim}>Week {round.week}{round.week2 ? ` & ${round.week2}` : ""} · win {formatBonus(ov.prizes[ri])}</Text>
          </View>
          {(round.legs === 2 || round.neutral) && (
            <Text style={[styles.dim, { marginBottom: 4 }]} testID="cup-round-note">
              {[round.legs === 2 ? "Two legs" : "", round.neutral ? roundVenue : ""].filter(Boolean).join(" · ")}
            </Text>
          )}
          {!round.drawn && <Text style={styles.dim}>The draw is made after the previous round.</Text>}
          {round.drawn && !round.ties.length && <Text style={styles.dim}>No matches this round.</Text>}
          {myTie && (
            <Text style={[styles.dim, { color: theme.colors.accent, marginBottom: 6 }]}>
              Your match{round.tvMatchId === myTie.id ? " · live on TV 📺" : ""}
            </Text>
          )}
          {round.ties.map((m, ti) => {
            const back = round.legs === 2 ? round.second[ti] : null; // the second leg
            const w = winnerOf(back || m);
            const agg = back?.played ? [m.homeScore + back.awayScore, m.awayScore + back.homeScore] : null;
            const mine = m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam;
            return (
              <TouchableOpacity
                key={m.id}
                testID="cup-tie"
                style={[styles.tie, mine && styles.tieMine]}
                disabled={!m.played}
                onPress={() => navigation.navigate("MatchDetail", { matchId: (back?.played ? back : m).id })}
              >
                {[m.homeTeam, m.awayTeam].map((id, k) => (
                  <View key={id} style={[styles.side, k === 1 ? { flexDirection: "row-reverse", paddingLeft: 38 } : { paddingRight: 38 }]}>
                    <TeamBadge teamName={team(id)?.name} teamColor={team(id)?.teamColor} logoUrl={team(id)?.teamLogoUrl} size={20} />
                    <Text
                      style={[styles.teamName, k === 1 && { textAlign: "right" }, w != null && w !== id && { color: theme.colors.textTertiary }, id === state.playerTeam && { color: theme.colors.accent }]}
                      numberOfLines={1}
                    >
                      {listName(team(id))}
                    </Text>
                    {!!divTag(id) && (
                      <Text style={styles.divTag} numberOfLines={1}>
                        {divTag(id)}
                      </Text>
                    )}
                  </View>
                ))}
                <View style={styles.scoreBox}>
                  <Text style={styles.score}>{agg ? `${agg[0]} - ${agg[1]}` : m.played ? `${m.homeScore} - ${m.awayScore}` : "v"}</Text>
                  {!!back && m.played && <Text style={styles.pens}>{agg ? `${m.homeScore}-${m.awayScore}, ${back.awayScore}-${back.homeScore}` : "1st leg"}</Text>}
                  {!!back?.shootout && <Text style={styles.pens}>{back.shootout.away}-{back.shootout.home} pens</Text>}
                  {(m.aet && !m.shootout) || (back?.aet && !back.shootout) ? <Text style={styles.pens}>a.e.t.</Text> : null}
                  {m.shootout && <Text style={styles.pens}>{m.shootout.home}-{m.shootout.away} pens</Text>}
                  {round.tvMatchId === m.id && <Text style={styles.tv}>TV</Text>}
                </View>
              </TouchableOpacity>
            );
          })}
          {round.byes?.length > 0 && (
            <TouchableOpacity testID="cup-byes" onPress={() => setShowByes((v) => !v)} style={styles.byes} accessibilityRole="button">
              <Text style={[styles.dim, { flex: 1 }]}>
                {round.byes.length} {round.byes.length === 1 ? "club comes" : "clubs come"} in later{round.byes.includes(state.playerTeam) ? ", us among them" : ""}
                {showByes ? `: ${round.byes.map((id) => listName(team(id))).join(", ")}` : ""}
              </Text>
              <Ionicons name={showByes ? "chevron-up" : "chevron-down"} size={14} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>
        </>
        )}
      </>
  );

  const extras = (
      <>
        <Text style={[styles.section, split && { marginTop: 0 }]}>Prize money per round won</Text>
        <View style={styles.card}>
          {ov.rounds.map((r, i) => (
            <View key={r.index} style={styles.prizeRow}>
              <Text style={styles.prizeName}>{r.name}</Text>
              <Text style={styles.prizeVal}>{formatBonus(ov.prizes[i])}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.section}>Roll of honour</Text>
        <View style={styles.card}>
          {finals.length === 0 && <Text style={styles.dim}>No finals played yet.</Text>}
          {finals.map((h) => (
            <View key={h.season} style={styles.prizeRow}>
              <Text style={styles.prizeName}>Season {h.season}</Text>
              <Text style={[styles.prizeVal, h.winner === state.playerTeam && { color: theme.colors.gold }]} numberOfLines={1}>
                🏆 {h.winnerName} {h.score} {h.runnerUpName}
              </Text>
            </View>
          ))}
        </View>

        {/* The country's super cup (and the UEFA Super Cup when the club is in it) — superCups.js */}
        {!!myCountry && <SuperCupCard state={state} cupKey={myCountry} teamOf={bracketTeam} testID="cup-super-cup" />}
        {inUefa && <SuperCupCard state={state} cupKey="UEFA" teamOf={bracketTeam} testID="cup-uefa-super-cup" />}
      </>
  );

  return (
    <View style={styles.container}>
      <Header insets={insets} navigation={navigation} title={ov.name} />
      {split ? (
        <SplitPanes
          testID="cup-split"
          leftFlex={1.25}
          left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>{main}</ScrollView>}
          right={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>{extras}</ScrollView>}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {main}
          {extras}
        </ScrollView>
      )}
    </View>
  );
}

function Header({ insets, navigation, title }) {
  // A phone on its side: a slim bar (status bar / notch + 6)
  const { compact, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  return (
    <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
      <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="cup-back">
        <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>
      <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={compact ? 1 : undefined}>{title}</Text>
      {/* The draw room: replay this season's draws (cup rounds, Europe, super cups) */}
      <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.navigate("Draw")} testID="cup-draw-room" accessibilityLabel="Draw room">
        <Ionicons name="albums-outline" size={20} color={theme.colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = trackStyles({
  byes: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingVertical: 6 },
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleCompact: { fontSize: 17, flexShrink: 1 },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  hero: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  heroText: { fontSize: 16, fontWeight: "900" },
  segment: { flexDirection: "row", padding: 3, marginTop: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 7, borderRadius: 9 },
  segOn: { backgroundColor: theme.colors.cardBackground },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, alignItems: "center", backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipSub: { fontSize: 9, color: theme.colors.textTertiary, marginTop: 1 },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  cardTitle: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  tie: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  tieMine: { backgroundColor: theme.colors.accentSoft },
  side: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  teamName: { flex: 1, fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  scoreBox: { position: "absolute", left: 0, right: 0, alignItems: "center", pointerEvents: "none" },
  score: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, backgroundColor: theme.colors.surfaceSecondary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  pens: { fontSize: 9, fontWeight: "800", color: theme.colors.gold, marginTop: 1 },
  tv: { fontSize: 8, fontWeight: "900", color: theme.colors.sky },
  divTag: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, maxWidth: 70 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  prizeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6, gap: 10 },
  prizeName: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  prizeVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, flexShrink: 1, textAlign: "right" },
});
