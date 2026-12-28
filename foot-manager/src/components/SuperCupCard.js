import React from "react";
import { View, Text, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "./CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";
import BracketView from "./BracketView";
import { superCupBracketRounds, superCupWinners, superCupFormatText, tieScore } from "../utils/superCups";
import { matchWhen } from "../utils/schedule";

/**
 * A super cup (superCups.js): entrants and why they're in, the semi-finals /
 * final, the winner and the roll of honour. `teamOf(id)` → { name, color, logo }.
 */
export default function SuperCupCard({ state, cupKey, teamOf, testID = "super-cup" }) {
  const world = state?.world;
  const cup = world?.superCups?.list?.[cupKey];
  const past = superCupWinners(world, cupKey, 8);
  if (!cup && !past.length) return null;
  const me = String(state.playerTeam);
  // The manager's next tie in it (a fixture in his calendar)
  const myMatch = (state.matches || []).find((m) => m.isSuperCup && m.superKey === cupKey && m.season === state.currentSeason && !m.played && (String(m.homeTeam) === me || String(m.awayTeam) === me));
  const status = !cup
    ? "Not played this season"
    : cup.winner
      ? `Winners: ${teamOf(cup.winner).name}${cup.final?.hg != null ? ` (${tieScore(cup.final)} v ${teamOf(cup.runnerUp).name})` : ""}`
      : cup.timing === "pre"
        ? "Pre-season curtain-raiser"
        : cup.semis && !cup.final
          ? "Semi-finals to come mid-season"
          : "Final to come mid-season";
  return (
    <View testID={testID}>
      <Text style={styles.section}>{cup?.name || "Super Cup"}</Text>
      <View style={styles.card}>
        <View style={styles.headRow}>
          <CompetitionLogo name={cup?.name} size={24} icon={cup?.winner ? "trophy" : "shield-outline"} color={cup?.winner ? theme.colors.gold : theme.colors.textTertiary} />
          <Text style={[styles.status, cup?.winner && String(cup.winner) === me && { color: theme.colors.gold }]} numberOfLines={2}>
            {status}
          </Text>
        </View>
        {cup && <Text style={styles.dim}>{superCupFormatText(cup)}</Text>}
        {myMatch && (
          <Text style={[styles.dim, { color: theme.colors.accent, fontWeight: "800" }]}>
            Your {myMatch.round?.toLowerCase() || "match"}: {matchWhen(myMatch, state.currentSeason)}
          </Text>
        )}
        {cup && (
          <View style={{ marginTop: 6, gap: 4 }}>
            {cup.seeds.map((id) => {
              const t = teamOf(id);
              const mine = String(id) === me;
              return (
                <View key={id} style={styles.entrant} testID="super-cup-entrant">
                  <TeamBadge teamName={t.name} teamColor={t.color} logoUrl={t.logo} size={18} />
                  <Text style={[styles.name, mine && { color: theme.colors.accent }]} numberOfLines={1}>
                    {t.name}
                  </Text>
                  <Text style={styles.reason} numberOfLines={1}>
                    {cup.reasons?.[id] || ""}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
        {cup && (cup.semis || cup.final?.hg != null) && (
          <View style={{ marginTop: 8 }}>
            <BracketView rounds={superCupBracketRounds(cup)} team={teamOf} highlightId={state.playerTeam} />
          </View>
        )}
      </View>
      {past.length > 0 && (
        <>
          <Text style={styles.section}>Past winners</Text>
          <View style={styles.card} testID={`${testID}-winners`}>
            {past.map((h) => (
              <Text key={h.season} style={[styles.hist, String(h.winner) === me && { color: theme.colors.gold }]} numberOfLines={1}>
                Season {h.season}: {teamOf(h.winner).name}
                {h.runnerUp ? ` ${h.score} ${teamOf(h.runnerUp).name}` : ""}
              </Text>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = trackStyles({
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 4 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  status: { flex: 1, fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  entrant: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  reason: { fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, maxWidth: "55%" },
  hist: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 18 },
});
