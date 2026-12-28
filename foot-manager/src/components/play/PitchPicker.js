/**
 * PitchPicker — a position chosen on the pitch itself, attacking up the
 * screen: when a player is made, and when he learns another position later.
 */
import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { PITCH_ROLES } from "../../playercareer/pcData";

/**
 * value: the role that's his now · note(role) → { text, off, known } under each
 * spot (what it costs, or that he knows it) · roles: which of them are on offer.
 */
export default function PitchPicker({ value, onPick, note, roles = PITCH_ROLES, testID }) {
  return (
    <View style={s.pitch} testID={testID}>
      {[0, 2, 4].map((i) => <View key={i} style={[s.stripe, { top: `${i * 20}%` }]} />)}
      <View style={s.circle} /><View style={s.half} />
      <View style={[s.box, { top: 0, borderTopWidth: 0 }]} /><View style={[s.box, { bottom: 0, borderBottomWidth: 0 }]} />
      <View style={[s.small, { top: 0, borderTopWidth: 0 }]} /><View style={[s.small, { bottom: 0, borderBottomWidth: 0 }]} />
      {roles.map((r) => {
        const on = r.id === value, n = note?.(r.id) || {};
        return (
          <TouchableOpacity key={r.id} testID={`role-${r.id}`} accessibilityLabel={`${r.label}${n.text ? `, ${n.text}` : ""}`} accessibilityState={{ selected: on, disabled: !!n.off }} disabled={!!n.off && !on} hitSlop={4} onPress={() => !on && onPick(r.id)}
            style={[s.spot, note && s.tallSpot, { left: `${r.x}%`, top: `${100 - r.y}%` }, n.known && s.known, on && s.spotOn, n.off && !on && { opacity: 0.55 }]}>
            <Text style={[s.text, on && { color: "#111111" }]} asWritten>{r.id}</Text>
            {n.text ? <Text style={[s.note, n.known && { color: "#8FF0B0" }, on && { color: "#3A2A00" }]} numberOfLines={1} asWritten>{n.text}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const LINE = "rgba(255,255,255,0.35)";
const s = trackStyles({
  pitch: { alignSelf: "center", width: "100%", maxWidth: 330, aspectRatio: 0.86, borderRadius: 14, overflow: "hidden", backgroundColor: "#1F6B3A", borderWidth: 2, borderColor: LINE },
  stripe: { position: "absolute", left: 0, right: 0, height: "20%", backgroundColor: "rgba(255,255,255,0.045)" },
  half: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: LINE },
  circle: { position: "absolute", left: "50%", top: "50%", width: 74, height: 74, marginLeft: -37, marginTop: -37, borderRadius: 37, borderWidth: 1.5, borderColor: LINE },
  box: { position: "absolute", left: "24%", right: "24%", height: "15%", borderWidth: 1.5, borderColor: LINE },
  small: { position: "absolute", left: "38%", right: "38%", height: "6%", borderWidth: 1.5, borderColor: LINE },
  spot: { position: "absolute", width: 44, height: 34, marginLeft: -22, marginTop: -17, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(8,20,12,0.72)", borderWidth: 1, borderColor: "rgba(255,255,255,0.4)" },
  tallSpot: { width: 50, height: 40, marginLeft: -25, marginTop: -20 },
  known: { borderColor: "#8FF0B0" },
  spotOn: { backgroundColor: theme.colors.gold, borderColor: "#FFFFFF" },
  text: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  note: { color: "rgba(255,255,255,0.8)", fontSize: 9.5, fontWeight: "800" },
});
