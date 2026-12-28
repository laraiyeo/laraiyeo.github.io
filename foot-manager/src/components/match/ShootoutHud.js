import React from "react";
import { View, Text } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";

/** Three letters for a tight spot: the club's short name if it is one, else its initials ("Tottenham" → TOT). */
export function teamCode(t) {
  const sn = String(t?.shortName || "").trim();
  if (sn && sn.length <= 4) return sn.toUpperCase();
  return String(t?.name || "???").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
}

/** Score of a shootout after its first `shown` kicks. */
export function shootoutTally(so, shown) {
  const t = { home: 0, away: 0 };
  (so?.kicks || []).slice(0, shown).forEach((k) => {
    if (k.scored) t[k.side]++;
  });
  return t;
}

/**
 * The shootout scoreboard over the pitch: each side's kicks so far (✓ / ✗,
 * open circles for the five still to come), the running score and who is
 * stepping up now — or who has won it.
 */
export default function ShootoutHud({ so, pens, homeName, awayName, homeColor, awayColor, fullName, style }) {
  const shown = (so?.kicks || []).slice(0, pens.shown);
  const tally = shootoutTally(so, pens.shown);
  const row = (side) => {
    const ks = shown.filter((k) => k.side === side);
    const slots = Math.max(5, ks.length);
    return Array.from({ length: slots }, (_, i) => {
      const k = ks[i];
      const bg = k ? (k.scored ? "#22C55E" : "#F0526B") : "transparent";
      return (
        <View key={i} testID={k ? `pens-dot-${side}-${k.scored ? "in" : "out"}` : undefined} style={[hud.dot, { backgroundColor: bg, borderColor: k ? bg : "rgba(255,255,255,0.45)" }]}>
          {k ? <Text style={hud.dotMark}>{k.scored ? "✓" : "✕"}</Text> : null}
        </View>
      );
    });
  };
  const cur = pens.current;
  const lastShown = shown[shown.length - 1];
  const showingResult = cur && lastShown && lastShown.n === cur.n;
  let line;
  if (pens.done) line = `${fullName[pens.done]} win ${Math.max(tally.home, tally.away)}-${Math.min(tally.home, tally.away)} on penalties`;
  else if (cur && showingResult) line = `${cur.name} · ${lastShown.scored ? "scores" : lastShown.saved ? "saved!" : "misses!"}`;
  else if (cur) line = `Taking: ${cur.name} (${fullName[cur.side]})${so.kicks[cur.n]?.sd ? " · sudden death" : ""}`;
  else line = "Penalty shootout";
  return (
    <View pointerEvents="none" style={[hud.wrap, style]} testID="shootout-hud">
      <View style={hud.row}>
        <View style={[hud.chip, { backgroundColor: homeColor }]} />
        <Text style={hud.name} numberOfLines={1}>{homeName}</Text>
        <View style={hud.dots}>{row("home")}</View>
        <Text style={hud.score} testID="pens-tally">{tally.home} - {tally.away}</Text>
        <View style={[hud.dots, { justifyContent: "flex-end" }]}>{row("away")}</View>
        <Text style={[hud.name, { textAlign: "right" }]} numberOfLines={1}>{awayName}</Text>
        <View style={[hud.chip, { backgroundColor: awayColor }]} />
      </View>
      <Text style={hud.taker} numberOfLines={1} testID="pens-taker">{line}</Text>
    </View>
  );
}

const hud = trackStyles({
  wrap: { backgroundColor: "rgba(14,14,14,0.82)", borderRadius: 10, paddingVertical: 5, paddingHorizontal: 8, borderWidth: 1, borderColor: "rgba(255,176,32,0.5)" },
  row: { flexDirection: "row", alignItems: "center" },
  chip: { width: 4, height: 16, borderRadius: 2 },
  name: { color: "#fff", fontSize: 11, fontWeight: "900", width: 34, marginHorizontal: 4 },
  dots: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 2 },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.2, alignItems: "center", justifyContent: "center" },
  dotMark: { color: "#06140D", fontSize: 7, fontWeight: "900", lineHeight: 9 },
  score: { color: "#FFB020", fontSize: 16, fontWeight: "900", marginHorizontal: 6, minWidth: 40, textAlign: "center" },
  taker: { color: "#E6ECF5", fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 3 },
});
