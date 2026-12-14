import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";
import { leagueTable, tierDestinations, totalRounds } from "../utils/world";
import { WORLD_COUNTRIES, SWAP } from "../data/worldLeagues";

/**
 * Every league in the world: pick a country + division to see its table,
 * the latest round of results and last season's champions/movers.
 */
export default function WorldLeaguesView({ state, initialKey }) {
  const world = state.world;
  const [key, setKey] = useState(initialKey || world?.userLeague);
  const meta = world?.meta?.[key];
  const country = meta?.country;
  const [showAll, setShowAll] = useState(true);

  const countries = useMemo(() => {
    const list = WORLD_COUNTRIES.map((c) => ({ country: c.country, flag: c.flag, keys: c.tiers.map((t) => t.key) }));
    if (world?.meta?.[world.userLeague]?.custom) list.unshift({ country: world.meta[world.userLeague].country, flag: "\u{1F30D}", keys: [world.userLeague] });
    return list;
  }, [world]);

  if (!world) {
    return (
      <View style={styles.empty}>
        <Ionicons name="globe-outline" size={36} color={theme.colors.textTertiary} />
        <Text style={styles.dim}>The world of leagues is being prepared…</Text>
      </View>
    );
  }

  const rows = leagueTable(state, key);
  const n = rows.length;
  const dest = tierDestinations(key, key === world.userLeague ? state.leagueData?.destinations : [], n);
  const zone = (pos) => dest.find((d) => pos >= d.position_start && pos <= d.position_end);
  const lg = world.leagues[key];
  const played = key === world.userLeague ? Math.max(0, ...rows.map((r) => r.p)) : lg?.played || 0;
  const rounds = totalRounds(n);
  const results = key === world.userLeague ? [] : lg?.results || [];
  const tname = (id) => world.teams[id]?.name || state.teams.find((t) => t.id === id)?.name || id;
  const team = (id) => world.teams[id] || {};
  const last = world.history?.[0];
  const countryKeys = countries.find((c) => c.country === country)?.keys || [key];

  return (
    <View style={{ paddingHorizontal: 12 }} testID="world-leagues">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
        {countries.map((c) => (
          <TouchableOpacity
            key={c.country}
            testID={`world-country-${c.country}`}
            style={[styles.chip, c.country === country && styles.chipOn]}
            onPress={() => setKey(c.keys.includes(world.userLeague) ? world.userLeague : c.keys[0])}
          >
            <Text style={{ fontSize: 14 }}>{c.flag}</Text>
            <Text style={[styles.chipText, c.country === country && styles.chipTextOn]}>{c.country}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.divRow}>
        {countryKeys.map((k) => (
          <TouchableOpacity key={k} testID={`world-div-${k}`} style={[styles.divChip, k === key && styles.chipOn]} onPress={() => setKey(k)}>
            <Text style={[styles.chipText, k === key && styles.chipTextOn]} numberOfLines={1}>
              {world.meta[k]?.name}
            </Text>
            {k === world.userLeague && <Ionicons name="star" size={10} color={theme.colors.gold} />}
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.headCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{meta?.name}</Text>
          <Text style={styles.dim}>
            {meta?.flag} {country} · Division {meta?.level} · {n} clubs · Round {Math.min(played, rounds)}/{rounds}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setShowAll((v) => !v)} style={styles.toggle}>
          <Text style={styles.toggleText}>{showAll ? "Short" : "Full"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.table}>
        <View style={[styles.row, styles.headRow]}>
          <Text style={[styles.pos, styles.hText]}>#</Text>
          <Text style={[styles.club, styles.hText]}>Club</Text>
          {showAll && ["W", "D", "L", "GD"].map((h) => <Text key={h} style={[styles.num, styles.hText]}>{h}</Text>)}
          <Text style={[styles.num, styles.hText]}>P</Text>
          <Text style={[styles.pts, styles.hText]}>Pts</Text>
        </View>
        {rows.map((r, i) => {
          const z = zone(i + 1);
          const mine = r.id === state.playerTeam;
          return (
            <View key={r.id} style={[styles.row, mine && styles.mine]} testID="world-row">
              <View style={[styles.zoneBar, { backgroundColor: z?.color || "transparent" }]} />
              <Text style={styles.pos}>{i + 1}</Text>
              <View style={[styles.club, { flexDirection: "row", alignItems: "center", gap: 6 }]}>
                <TeamBadge teamName={tname(r.id)} teamColor={team(r.id).color} logoUrl={team(r.id).logo} size={20} />
                <Text style={[styles.clubText, mine && { color: theme.colors.accent }]} numberOfLines={1}>
                  {tname(r.id)}
                </Text>
              </View>
              {showAll && (
                <>
                  <Text style={styles.num}>{r.w}</Text>
                  <Text style={styles.num}>{r.d}</Text>
                  <Text style={styles.num}>{r.l}</Text>
                  <Text style={styles.num}>{r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga}</Text>
                </>
              )}
              <Text style={styles.num}>{r.p}</Text>
              <Text style={styles.pts}>{r.pts}</Text>
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        {dest.map((d) => (
          <View key={`${d.destination}${d.position_start}`} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: d.color }]} />
            <Text style={styles.dim}>{d.destination || d.destination_name}</Text>
          </View>
        ))}
      </View>
      {meta && !meta.custom && (
        <Text style={styles.dim}>
          {meta.level > 1 ? `Top ${SWAP} promoted. ` : ""}
          {!meta.lowest ? `Bottom ${SWAP} relegated.` : meta.level === 1 ? "No relegation from this league." : "Lowest division — no relegation."}
        </Text>
      )}

      {results.length > 0 && (
        <>
          <Text style={styles.section}>Latest round</Text>
          <View style={styles.card}>
            {results.map((m, i) => (
              <View key={i} style={styles.resRow}>
                <Text style={[styles.resTeam, { textAlign: "right" }]} numberOfLines={1}>{tname(m.h)}</Text>
                <Text style={styles.score}>{m.hg} - {m.ag}</Text>
                <Text style={styles.resTeam} numberOfLines={1}>{tname(m.a)}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {last && (
        <>
          <Text style={styles.section}>Season {last.season} review</Text>
          <View style={styles.card}>
            {last.champions?.[key] && (
              <Text style={styles.histLine}>
                <Ionicons name="trophy" size={12} color={theme.colors.gold} /> Champions: {tname(last.champions[key])}
              </Text>
            )}
            {(last.moves || [])
              .filter((m) => m.to === key)
              .map((m) => (
                <Text key={`${m.from}${m.dir}`} style={styles.histLine}>
                  {m.dir === "up" ? "⬆ Promoted in" : "⬇ Relegated in"} from {world.meta[m.from]?.name}: {m.ids.map(tname).join(", ")}
                </Text>
              ))}
            {(last.moves || [])
              .filter((m) => m.from === key)
              .map((m) => (
                <Text key={`out${m.to}${m.dir}`} style={styles.histLine}>
                  {m.dir === "up" ? "⬆ Went up" : "⬇ Went down"} to {world.meta[m.to]?.name}: {m.ids.map(tname).join(", ")}
                </Text>
              ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", padding: 30, gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  divRow: { flexDirection: "row", gap: 6, marginBottom: 8 },
  divChip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  headCard: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  title: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2, lineHeight: 16 },
  toggle: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  toggleText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  table: { borderRadius: 12, overflow: "hidden", backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingRight: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  headRow: { backgroundColor: theme.colors.surfaceSecondary },
  hText: { fontSize: 10, fontWeight: "900", color: theme.colors.textTertiary },
  mine: { backgroundColor: theme.colors.accentSoft },
  zoneBar: { width: 3, alignSelf: "stretch", marginRight: 5 },
  pos: { width: 22, fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "center" },
  club: { flex: 1, minWidth: 0 },
  clubText: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  num: { width: 26, fontSize: 11, color: theme.colors.textSecondary, textAlign: "center" },
  pts: { width: 30, fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 4 },
  resRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  resTeam: { flex: 1, fontSize: 12, color: theme.colors.textPrimary },
  score: { width: 46, textAlign: "center", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  histLine: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 18 },
});
