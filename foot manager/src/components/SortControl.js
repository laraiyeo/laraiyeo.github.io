/**
 * SortControl.js — the one sort UI: chips where tapping the active chip
 * reverses the order and the active chip shows which way it runs.
 * Semantics live in utils/sorting.js.
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { ASC, DESC, isDir, naturalDir, nextSort, flipDir, sortA11yLabel, dirHint } from "../utils/sorting";

const C = theme.colors;

/**
 * Sort state for a list. Tapping the active key flips the direction; a new
 * key starts in its natural direction (from `specs` or sorting.js defaults).
 * @returns { key, dir, sort: {key, dir}, onSort(key), setSort({key, dir}), flip() }
 */
export function useSort(defaultKey, defaultDir, specs) {
  const [sort, setSort] = useState(() => ({ key: defaultKey, dir: isDir(defaultDir) ? defaultDir : naturalDir(defaultKey, specs) }));
  // Stable handlers (useMemo rather than useCallback: same effect, fewer hooks for test stubs)
  const onSort = useMemo(() => (key) => setSort((cur) => nextSort(cur, key, specs)), [specs]);
  const flip = useMemo(() => () => setSort((cur) => ({ key: cur.key, dir: flipDir(cur.dir) })), []);
  return { key: sort.key, dir: sort.dir, sort, onSort, setSort, flip };
}

/** ▲/▼ marker for the active sort (arrow-up = ascending). */
export function SortArrow({ dir, color = C.accent, size = 11, style }) {
  return <Ionicons name={dir === ASC ? "arrow-up" : "arrow-down"} size={size} color={color} style={style} />;
}

/** Stand-alone direction toggle, for lists sorted by a picker/dropdown. */
export function SortDirButton({ dir, sortKey, onPress, color = C.accent, testID = "sort-dir", style }) {
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      style={[s.dirBtn, { borderColor: color }, style]}
      accessibilityRole="button"
      accessibilityLabel={`Sort ${dir === ASC ? "ascending" : "descending"}${sortKey ? ` (${dirHint(sortKey, dir)})` : ""}. Tap to reverse.`}
    >
      <SortArrow dir={dir} color={color} size={13} />
    </TouchableOpacity>
  );
}

/**
 * Horizontally scrolling sort chips.
 * options: [{ key, label, dir? }] (dir = the key's natural direction)
 */
export function SortControl({ options, sortKey, dir, onSort, color = C.accent, label = "SORT", testID = "sort", style, scroll = true }) {
  const chips = (options || []).map((o) => {
    const on = o.key === sortKey;
    return (
      <TouchableOpacity
        key={o.key}
        testID={`${testID}-${o.key}`}
        style={[s.chip, on && { backgroundColor: theme.alpha(color, 0.16), borderColor: color }]}
        onPress={() => onSort(o.key)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={sortA11yLabel(o.label, o.key, on, dir)}
      >
        <Text style={[s.chipText, on && { color }]}>{o.label}</Text>
        {on ? <SortArrow dir={dir} color={color} size={11} /> : null}
      </TouchableOpacity>
    );
  });
  const head = label ? <Text style={s.label}>{label}</Text> : null;
  if (!scroll)
    return (
      <View style={[s.row, s.wrap, style]} testID={testID}>
        {head}
        {chips}
      </View>
    );
  return (
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.row, style]} testID={testID}>
      {head}
      {chips}
    </ScrollView>
  );
}

export { ASC, DESC };

const s = trackStyles({
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  wrap: { flexWrap: "wrap" },
  label: { fontSize: 10, fontWeight: "800", color: C.textTertiary, marginRight: 2 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: C.surfaceSecondary,
    borderWidth: 1,
    borderColor: "transparent",
  },
  chipText: { fontSize: 11, fontWeight: "800", color: C.textSecondary },
  dirBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
});
