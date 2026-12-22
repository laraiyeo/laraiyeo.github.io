/**
 * StaffRenew.js — the staff card bubble and the contract-renewal picker,
 * shared by the Club Office staff tab, the Staff screen and the mail sheet
 * ("contracts ended" mail, interview reports).
 *
 *   <StaffBubble member role right />       icon · role · name · stars
 *   <RenewPicker state member onOffer />    pay rise (+5 / +7.5 / +10%), length,
 *                                           new wage, fee, chance they sign
 *
 * The numbers come from staffSystem.js (renewOffer / renewChance / renewBlock),
 * the same functions the reducer uses, so what the picker shows is what happens.
 */
import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { STAFF_ROLES, halfStars, formatMoney } from "../utils/clubSystems";
import { RENEW_RAISES, RENEW_YEARS, raiseLabel, renewOffer, renewChance, renewBlock, acceptLabel } from "../utils/staffSystem";

const C = theme.colors;
const alpha = (hex, a) => (theme.alpha ? theme.alpha(hex, a) : hex);

/** 0–5 stars in half steps. */
export function HalfStars({ value = 0, size = 12, color = C.gold }) {
  const icons = [];
  for (let i = 0; i < 5; i++) {
    const v = value - i;
    icons.push(<Ionicons key={i} name={v >= 1 ? "star" : v >= 0.5 ? "star-half" : "star-outline"} size={size} color={v >= 0.5 ? color : C.textMuted} />);
  }
  return <View style={{ flexDirection: "row", gap: 1 }}>{icons}</View>;
}

/** Staff card head: role icon on the left, role and name, stars on the right. */
export function StaffBubble({ member: m, role, right, sub, style, testID }) {
  const r = role || m?.role || Object.keys(STAFF_ROLES).find((k) => STAFF_ROLES[k]?.name === m?.roleName);
  const def = STAFF_ROLES[r] || { name: m?.roleName || r || "Staff", icon: "person", color: C.sky };
  const stars = m?.stars ?? halfStars(m?.rating || 0);
  return (
    <View style={[s.bubbleHead, style]} testID={testID}>
      <View style={[s.roleIcon, { backgroundColor: alpha(def.color, 0.15) }]}>
        <Ionicons name={def.icon} size={18} color={def.color} />
      </View>
      <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
        <Text style={[s.roleName, { color: def.color }]} numberOfLines={1}>{def.name}</Text>
        <Text style={s.memberName} numberOfLines={1}>{m?.name || "Unnamed"}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right !== undefined ? right : m?.rating ? <HalfStars value={stars} size={13} /> : null}
    </View>
  );
}

const chanceTone = (p) => (p >= 0.8 ? C.win : p >= 0.55 ? C.success : p >= 0.3 ? C.draw : C.loss);

/**
 * Pick a pay rise and a length, then offer. `onOffer(raise, years)` dispatches.
 * `expired`: the contract already ran out (slightly harder to keep them).
 */
export function RenewPicker({ state, member: m, onOffer, onCancel, budget, expired = false, submitLabel, testID = "renew" }) {
  const firstOpen = RENEW_RAISES.find((r) => !renewBlock(state, m, r));
  const [picked, setRaise] = useState(firstOpen ?? RENEW_RAISES[RENEW_RAISES.length - 1]);
  const [years, setYears] = useState(Math.max(1, Math.min(3, m?.idealContract || 2)));
  if (!m) return null;
  const allBlocked = firstOpen == null;
  // A rise they have just turned down moves the pick up to the next one still open
  const raise = renewBlock(state, m, picked) && firstOpen != null ? firstOpen : picked;
  const offer = renewOffer(m, raise, years);
  const p = renewChance(state, m, raise, years, { expired });
  const blocked = renewBlock(state, m, raise);
  const money = budget == null ? Infinity : budget;
  const short = money < offer.fee;
  const refusedAt = m.renewTalks?.season === state?.currentSeason ? m.renewTalks.refusedAt : null;

  return (
    <View style={s.picker} testID={`${testID}-picker`}>
      {refusedAt != null ? (
        <View style={s.refused}>
          <Ionicons name="close-circle" size={13} color={C.loss} />
          <Text style={s.refusedText}>
            {allBlocked ? "Turned down every rise: they won't sign this season" : `Turned down ${raiseLabel(refusedAt)}: offer more`}
          </Text>
        </View>
      ) : null}

      <Text style={s.label}>PAY RISE</Text>
      <View style={s.chipRow}>
        {RENEW_RAISES.map((r) => {
          const on = r === raise;
          const no = !!renewBlock(state, m, r);
          const o = renewOffer(m, r, years);
          const pc = renewChance(state, m, r, years, { expired });
          return (
            <TouchableOpacity
              key={r}
              testID={`${testID}-raise-${Math.round(r * 1000)}`}
              disabled={no}
              activeOpacity={0.8}
              onPress={() => setRaise(r)}
              style={[s.chip, on && s.chipOn, no && s.chipOff]}
            >
              <Text style={[s.chipBig, on && { color: C.accent }, no && { color: C.textTertiary }]}>{raiseLabel(r)}</Text>
              <Text style={s.chipSub} numberOfLines={1}>{formatMoney(o.wage)}/wk</Text>
              <Text style={[s.chipTiny, { color: no ? C.loss : chanceTone(pc) }]} numberOfLines={1}>
                {no ? "Turned down" : `${Math.round(pc * 100)}% · ${acceptLabel(pc).replace("Could go either way", "Maybe")}`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[s.label, { marginTop: 10 }]}>LENGTH</Text>
      <View style={s.chipRow}>
        {RENEW_YEARS.map((y) => {
          const on = y === years;
          return (
            <TouchableOpacity key={y} testID={`${testID}-years-${y}`} activeOpacity={0.8} onPress={() => setYears(y)} style={[s.chip, s.chipSmall, on && s.chipOn]}>
              <Text style={[s.chipBig, { fontSize: 13 }, on && { color: C.accent }]}>{y} yr{y > 1 ? "s" : ""}</Text>
              {m.idealContract === y ? <Text style={s.chipTiny}>Their ideal</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={s.summary}>
        <View style={{ flex: 1 }}>
          <Text style={s.sumMain}>
            {formatMoney(offer.wage)}/wk <Text style={s.sumDim}>(now {formatMoney(offer.current)})</Text>
          </Text>
          <Text style={s.sumDim}>
            Signing fee {formatMoney(offer.fee)} · {years} yr{years > 1 ? "s" : ""}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[s.sumMain, { color: chanceTone(p) }]}>{Math.round(p * 100)}%</Text>
          <Text style={s.sumDim}>chance they sign</Text>
        </View>
      </View>

      <View style={s.btnRow}>
        {onCancel ? (
          <TouchableOpacity style={[s.btn, s.btnGhost]} onPress={onCancel} testID={`${testID}-cancel`}>
            <Text style={[s.btnText, { color: C.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[s.btn, { flex: 2, backgroundColor: blocked || short || allBlocked ? C.surfaceTertiary : C.accent }]}
          disabled={!!blocked || short || allBlocked}
          onPress={() => onOffer && onOffer(raise, years)}
          testID={`${testID}-offer`}
        >
          <Text style={[s.btnText, { color: blocked || short || allBlocked ? C.textTertiary : "#FFFFFF" }]} numberOfLines={1}>
            {short ? `Needs ${formatMoney(offer.fee)}` : submitLabel || `Offer ${raiseLabel(raise)} · ${years} yr${years > 1 ? "s" : ""}`}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = trackStyles({
  bubbleHead: { flexDirection: "row", alignItems: "center" },
  roleIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  roleName: { fontSize: 10, fontWeight: "900", letterSpacing: 0.6, textTransform: "uppercase" },
  memberName: { fontSize: 14.5, fontWeight: "800", color: C.textPrimary, marginTop: 1 },
  sub: { fontSize: 11, color: C.textTertiary, marginTop: 1 },
  picker: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary },
  label: { fontSize: 9, fontWeight: "900", letterSpacing: 0.8, color: C.textTertiary, marginBottom: 6 },
  chipRow: { flexDirection: "row", gap: 6 },
  chip: { flex: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.surface },
  chipSmall: { paddingVertical: 7 },
  chipOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  chipOff: { opacity: 0.55 },
  chipBig: { fontSize: 15, fontWeight: "900", color: C.textPrimary },
  chipSub: { fontSize: 10.5, fontWeight: "700", color: C.textSecondary, marginTop: 2 },
  chipTiny: { fontSize: 9, fontWeight: "800", color: C.textTertiary, marginTop: 2 },
  summary: { flexDirection: "row", alignItems: "center", marginTop: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  sumMain: { fontSize: 14, fontWeight: "900", color: C.textPrimary },
  sumDim: { fontSize: 10.5, fontWeight: "600", color: C.textTertiary, marginTop: 1 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnGhost: { borderWidth: 1, borderColor: C.cardBorder },
  btnText: { fontSize: 13, fontWeight: "800" },
  refused: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8, padding: 7, borderRadius: 8, backgroundColor: alpha(C.loss || "#F0526B", 0.12) },
  refusedText: { flex: 1, fontSize: 11, fontWeight: "700", color: C.loss },
});
