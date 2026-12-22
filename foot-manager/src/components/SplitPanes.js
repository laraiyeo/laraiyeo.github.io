/**
 * SplitPanes — two panes side by side (list | detail, pitch | bench, …) for
 * wide screens: a phone on its side, a tablet (useScreenSize().split).
 * Each pane is its own column (give it its own ScrollView / FlatList); a
 * hairline divides them.
 *
 *   <SplitPanes left={…} right={…} leftFlex={1.1} rightFlex={1} />
 *   <SplitPanes left={…} right={…} leftWidth={360} />   fixed left width
 */
import React from "react";
import { View, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { theme } from "../styles/theme";

export default function SplitPanes({ left, right, leftFlex = 1, rightFlex = 1, leftWidth = null, style, testID = "split-panes" }) {
  return (
    <View style={[styles.row, style]} testID={testID}>
      <View style={leftWidth ? { width: leftWidth } : { flexGrow: leftFlex, flexShrink: 1, flexBasis: 0, minWidth: 0 }} testID={`${testID}-left`}>
        {left}
      </View>
      <View style={styles.divider} />
      <View style={{ flexGrow: rightFlex, flexShrink: 1, flexBasis: 0, minWidth: 0 }} testID={`${testID}-right`}>
        {right}
      </View>
    </View>
  );
}

/**
 * Two columns of cards inside ONE vertical ScrollView (a dashboard on a wide
 * screen), at exact widths. Flex columns there size to their content on a
 * device (a long line of text made the first column the whole width and
 * pushed the second off the screen), so each column gets its pixel width.
 *   width: the space the two share (the scroll content less its padding)
 */
export function Columns({ width, gap = 12, left, right, colStyle, testID }) {
  const colW = Math.max(0, Math.floor((width - gap) / 2));
  return (
    <View style={{ width, flexDirection: "row", alignItems: "flex-start", gap }} testID={testID}>
      <View style={[{ width: colW }, colStyle]} testID={testID ? `${testID}-left` : undefined}>{left}</View>
      <View style={[{ width: colW }, colStyle]} testID={testID ? `${testID}-right` : undefined}>{right}</View>
    </View>
  );
}

/** Width of each pane for a total width (minus the divider), for content that sizes itself. */
export const paneWidths = (total, { leftFlex = 1, rightFlex = 1, leftWidth = null } = {}) => {
  const inner = Math.max(0, total - StyleSheet.hairlineWidth);
  const left = leftWidth != null ? leftWidth : (inner * leftFlex) / (leftFlex + rightFlex);
  return { left, right: inner - left };
};

const styles = trackStyles({
  row: { flex: 1, flexDirection: "row" },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: theme.colors.cardBorder },
});
