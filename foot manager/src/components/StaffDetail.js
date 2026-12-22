/**
 * StaffDetail — the in-depth look at someone already on the staff (tap them in
 * the Club Office's Staff tab or on the Staff screen). It shows the same things
 * a hiring candidate's card does on the Hiring tab (their skills, character,
 * background and how they come across), as the truth, plus their deal, mood
 * and time at the club. Data comes from staffSystem.memberView.
 *
 * Also exports StaffStars: the half-star display (a range shows solid gold up
 * to `lo` and lighter gold to `hi`) used across the Club Office.
 */
import React from "react";
import { View, Text, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { STAFF_ROLES, formatMoney } from "../utils/clubSystems";
import { memberView } from "../utils/staffSystem";

const C = theme.colors;

export function StaffStars({ lo = 0, hi = lo, size = 14, color = C.gold }) {
  const icons = [];
  for (let i = 0; i < 5; i++) {
    const solid = Math.max(0, Math.min(1, lo - i));
    const maybe = Math.max(solid, Math.min(1, hi - i));
    icons.push(
      <View key={i} style={{ width: size, height: size, marginRight: 1 }}>
        <Ionicons name="star" size={size} color={C.surfaceTertiary} style={{ position: "absolute", left: 0, top: 0 }} />
        <Ionicons name="star-outline" size={size} color={C.textMuted} style={{ position: "absolute", left: 0, top: 0 }} />
        {maybe > 0 && (
          <View style={{ position: "absolute", left: 0, top: 0, width: size * maybe, height: size, overflow: "hidden" }}>
            <Ionicons name="star" size={size} color={theme.alpha(color, 0.38)} />
          </View>
        )}
        {solid > 0 && (
          <View style={{ position: "absolute", left: 0, top: 0, width: size * solid, height: size, overflow: "hidden" }}>
            <Ionicons name="star" size={size} color={color} />
          </View>
        )}
      </View>,
    );
  }
  return <View style={{ flexDirection: "row", alignItems: "center" }}>{icons}</View>;
}

export const starText = (v) => {
  if (!v) return "0";
  const whole = Math.floor(v);
  return `${whole || ""}${v - whole >= 0.5 ? "½" : ""}`;
};
// "1 star", "½ star", "1½ stars", "3 stars"
export const starsLabel = (v) => `${starText(v)} ${v > 0 && v <= 1 ? "star" : "stars"}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const moodColor = (m) => (m >= 70 ? C.success : m >= 45 ? C.gold : C.error);

function Fact({ label, value, sub, color }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, color && { color }]} numberOfLines={2}>
        {value}
      </Text>
      {sub ? (
        <Text style={styles.tiny} numberOfLines={3}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** In-depth stats for a hired staff member. `member` is state.staff[role]. */
export function StaffMemberDetail({ member, role, state, testID }) {
  let v = null;
  try {
    v = memberView(member, role, state);
  } catch (e) {
    v = null;
  }
  if (!v) return null;
  const def = STAFF_ROLES[v.role] || { color: C.accent, name: "Staff" };
  let effect = "";
  try {
    effect = typeof def.effect === "function" ? def.effect(v.rating) : "";
  } catch (e) {
    effect = "";
  }
  const tenure = v.seasons == null ? "—" : v.seasons === 0 ? (v.inherited ? "Here when you arrived" : "Joined this season") : `${plural(v.seasons, "season")}`;

  return (
    <View style={styles.detail} testID={testID}>
      {v.flavour ? (
        <View style={styles.quote}>
          <Ionicons name="chatbox-ellipses-outline" size={14} color={C.textSecondary} />
          <Text style={styles.quoteText}>{v.flavour}</Text>
        </View>
      ) : null}

      <View style={[styles.subRow, { marginTop: v.flavour ? 10 : 0 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.subLabel}>Overall</Text>
          <Text style={styles.tiny}>
            Rated {v.rating}
            {v.unsettled ? ` · unsettled, working at ${starsLabel(v.effStars)}` : ""}
          </Text>
          {v.league?.text ? (
            <Text style={styles.tiny} testID={testID ? `${testID}-league` : undefined}>
              Stars are relative to the league: {v.league.text}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <StaffStars lo={v.stars} size={13} />
          <Text style={styles.tiny}>{starsLabel(v.stars)}</Text>
        </View>
      </View>
      <View style={{ marginTop: 8, gap: 8 }}>
        {v.subs.map((s) => (
          <View key={s.key} style={styles.subRow} testID={testID ? `${testID}-sub-${s.key}` : undefined}>
            <View style={{ flex: 1 }}>
              <Text style={styles.subLabel}>{s.label}</Text>
              <Text style={styles.tiny}>{s.desc}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <StaffStars lo={s.value || 0} size={12} color={def.color} />
              <Text style={styles.tiny}>{starText(s.value)}</Text>
            </View>
          </View>
        ))}
      </View>

      {effect ? (
        <View style={[styles.note, { borderColor: theme.alpha(def.color, 0.35) }]}>
          <Ionicons name="sparkles-outline" size={13} color={def.color} />
          <Text style={[styles.noteText, { color: def.color }]}>{effect}</Text>
        </View>
      ) : null}

      <View style={styles.factGrid}>
        <Fact label="Character" value={v.character || "Unknown"} sub={v.characterDesc} />
        <Fact label="Background" value={v.background || "Not on file"} sub={v.age ? `Age ${v.age}` : null} />
        <Fact label="Contract" value={v.contract ? `${plural(v.contract, "year")} left` : "Ending"} sub={`${formatMoney(v.wage)}/wk${v.idealContract ? ` · would like ${plural(v.idealContract, "season")}` : ""}`} color={v.contract ? null : C.amber} />
        <Fact label="Mood" value={`${v.mood} (${Math.round(v.morale)})`} sub={v.unsettled ? "Unsettled staff work a star below themselves" : "Happy enough in the job"} color={moodColor(v.morale)} />
        <Fact label="At the club" value={tenure} sub={v.inherited && v.seasons ? "Inherited when you arrived" : null} />
        <Fact label={v.promise ? (v.promise.broken ? "Promise broken" : "You promised") : "What they want"} value={v.promise ? v.promise.label : v.wants || "Nothing in particular"} sub={v.promise ? v.promise.desc : null} color={v.promise?.broken ? C.error : null} />
      </View>
    </View>
  );
}

const styles = trackStyles({
  detail: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  quote: { flexDirection: "row", gap: 8, padding: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary },
  quoteText: { flex: 1, fontSize: 12.5, fontStyle: "italic", color: C.textPrimary, lineHeight: 18 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  subLabel: { fontSize: 12.5, fontWeight: "700", color: C.textPrimary },
  tiny: { fontSize: 10.5, color: C.textTertiary, lineHeight: 14, marginTop: 1 },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 10, padding: 10, borderRadius: theme.borderRadius.sm, borderWidth: 1 },
  noteText: { flex: 1, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  factGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  fact: { flexGrow: 1, flexBasis: 140, padding: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary },
  factLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8, color: C.textTertiary, textTransform: "uppercase" },
  factValue: { fontSize: 13, fontWeight: "800", color: C.textPrimary, marginTop: 3 },
});
