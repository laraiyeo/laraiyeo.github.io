import React, { useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { gameActions, recentForm } from "../utils/gameState";
import { theme } from "../styles/theme";
import { matchdayProjection, defaultTicketing } from "../utils/ticketing";
import { getStadiumCapacity, getStadiumRevenueMultiplier, getFacilityLevel, formatMoney } from "../utils/clubSystems";
import { leagueWealth } from "../utils/objectives";
import { standingPosition } from "../utils/standings";

function Stepper({ value, onChange, steps, prefix = "$", testID }) {
  return (
    <View style={styles.stepper} testID={testID}>
      {steps.map((st) => (
        <TouchableOpacity key={`m${st}`} style={styles.stepBtn} onPress={() => onChange(Math.max(1, value - st))}>
          <Text style={styles.stepText}>−{st}</Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.stepValue}>{prefix}{value}</Text>
      {[...steps].reverse().map((st) => (
        <TouchableOpacity key={`p${st}`} style={styles.stepBtn} onPress={() => onChange(Math.min(500, value + st))}>
          <Text style={styles.stepText}>+{st}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function TicketingPanel() {
  const { state, dispatch } = useGame();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const ticketing = state.ticketing || defaultTicketing();

  const base = useMemo(() => {
    const stadiumLevel = getFacilityLevel(state.facilities, "stadium");
    // The seats in the stands: what the gate is counted against (fans.js)
    const capacity = getStadiumCapacity(state.stadium) || 20000 + stadiumLevel * 8000;
    const pos = standingPosition(state.league, state.playerTeam) || 10;
    return {
      capacity,
      reputation: team?.reputation ?? 60,
      revenueMult: getStadiumRevenueMultiplier(state.stadium) * (1 + (stadiumLevel - 1) * 0.04),
      wealth: leagueWealth(state.teams),
      leaguePosition: pos,
      totalTeams: state.teams.length,
      form: recentForm(state),
    };
  }, [state, team]);

  const proj = matchdayProjection({ ...base, ticketing });
  const auto = matchdayProjection({ ...base, ticketing: defaultTicketing() });
  const set = (patch) => dispatch({ type: gameActions.SET_TICKETING, payload: patch });

  const bestPrice = () => {
    let best = { price: proj.autoPrice, total: 0 };
    for (let p = Math.round(proj.autoPrice * 0.5); p <= proj.autoPrice * 2.5; p++) {
      const r = matchdayProjection({ ...base, ticketing: { ...ticketing, mode: "manual", price: p } });
      if (r.ticketRevenue > best.total) best = { price: p, total: r.ticketRevenue };
    }
    set({ mode: "manual", price: best.price });
  };

  const moodColor = { Delighted: "#22C55E", Happy: "#4DA3FF", Grumbling: "#F5B942", Furious: "#F0526B" }[proj.fanMood];
  const diff = proj.total - auto.total;

  return (
    <View testID="ticketing-panel">
      <View style={[styles.hero]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>PROJECTED HOME GATE</Text>
          <Text style={styles.big}>{proj.attendance.toLocaleString()}</Text>
          <Text style={styles.dim}>of {proj.capacity.toLocaleString()} seats{proj.soldOut ? " · SOLD OUT" : ""}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.kicker}>PER HOME GAME</Text>
          <Text style={[styles.big, { color: theme.colors.success }]}>{formatMoney(proj.total)}</Text>
          <Text style={[styles.dim, { color: diff >= 0 ? "#22C55E" : "#F0526B" }]}>
            {diff === 0 ? "Going rate" : `${diff > 0 ? "+" : ""}${formatMoney(diff)} vs going rate`}
          </Text>
        </View>
      </View>
      <View style={styles.fillTrack}>
        <View style={[styles.fillBar, { width: `${Math.round(proj.fill * 100)}%` }]} />
      </View>
      <View style={styles.moodRow}>
        <Ionicons name="people" size={14} color={moodColor} />
        <Text style={[styles.mood, { color: moodColor }]}>Fans: {proj.fanMood}</Text>
        <Text style={styles.dim}>Demand {Math.round(proj.demand * 100)}% of capacity</Text>
      </View>

      <Text style={styles.section}>Ticket price</Text>
      <View style={styles.card}>
        <View style={styles.segment}>
          {["auto", "manual"].map((m) => (
            <TouchableOpacity
              key={m}
              testID={`ticket-mode-${m}`}
              style={[styles.seg, ticketing.mode === m && styles.segOn]}
              onPress={() => set(m === "manual" ? { mode: "manual", price: ticketing.price || proj.autoPrice } : { mode: "auto" })}
            >
              <Text style={[styles.segText, ticketing.mode === m && { color: theme.colors.accent }]}>{m === "auto" ? `Auto ($${proj.autoPrice})` : "Set my own"}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {ticketing.mode === "manual" ? (
          <>
            <Stepper testID="ticket-stepper" value={proj.price} steps={[5, 1]} onChange={(v) => set({ mode: "manual", price: v })} />
            <View style={styles.presetRow}>
              {[
                ["Cheap", 0.75],
                ["Going rate", 1],
                ["Premium", 1.3],
              ].map(([label, f]) => (
                <TouchableOpacity key={label} style={styles.preset} onPress={() => set({ mode: "manual", price: Math.max(1, Math.round(proj.autoPrice * f)) })}>
                  <Text style={styles.presetText}>{label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity testID="ticket-best" style={[styles.preset, { borderColor: theme.colors.accent }]} onPress={bestPrice}>
                <Text style={[styles.presetText, { color: theme.colors.accent }]}>Max revenue</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <Text style={styles.dim}>The commercial team sets a league-appropriate price (${proj.autoPrice}) based on your league's finances and your club's reputation.</Text>
        )}
        <Text style={[styles.dim, { marginTop: 8 }]}>Tickets: {formatMoney(proj.ticketRevenue)} per home game. Higher prices earn more per fan but empty seats; a sold-out ground can charge more.</Text>
      </View>

      <Text style={styles.section}>Food & drink</Text>
      <View style={styles.card}>
        <View style={styles.segment}>
          {["auto", "manual"].map((m) => (
            <TouchableOpacity
              key={m}
              testID={`conc-mode-${m}`}
              style={[styles.seg, ticketing.concessionMode === m && styles.segOn]}
              onPress={() => set(m === "manual" ? { concessionMode: "manual", concessionPrice: ticketing.concessionPrice || proj.autoConcession } : { concessionMode: "auto" })}
            >
              <Text style={[styles.segText, ticketing.concessionMode === m && { color: theme.colors.accent }]}>{m === "auto" ? `Auto ($${proj.autoConcession})` : "Set my own"}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {ticketing.concessionMode === "manual" && (
          <Stepper testID="conc-stepper" value={proj.concessionPrice} steps={[1]} onChange={(v) => set({ concessionMode: "manual", concessionPrice: v })} />
        )}
        <Text style={[styles.dim, { marginTop: 8 }]}>Pies & pints: {formatMoney(proj.concessionRevenue)} per home game. Fans buy less when prices climb above ${proj.autoConcession}.</Text>
      </View>
    </View>
  );
}

const styles = trackStyles({
  hero: { flexDirection: "row", padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  kicker: { fontSize: 9, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary },
  big: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16 },
  fillTrack: { height: 6, borderRadius: 3, marginTop: 10, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fillBar: { height: "100%", backgroundColor: theme.colors.sky },
  moodRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  mood: { fontSize: 12, fontWeight: "800", flex: 1 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  card: { padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  segment: { flexDirection: "row", gap: 8, marginBottom: 10 },
  seg: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  segOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  stepBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  stepText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  stepValue: { minWidth: 72, textAlign: "center", fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  preset: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.cardBorder },
  presetText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
});
