/**
 * GuideScreen.js — "How to play" (data/guide.js): the chapters, a search, and
 * one chapter at a time with buttons to the screens it talks about. On a wide
 * screen the chapters stay beside the text.
 *
 * Route params: { chapter?: chapter id to open }
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { useGame } from "../context/GameContext";
import { pcOn } from "../playercareer/pcCore";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { GUIDE, searchGuide } from "../data/guide";
import { markGuideSeen } from "../components/GuideCard";

/** Text with the words before " → " or ":" of a point left as they are: plain text only. */
function Block({ b, career, player, navigation }) {
  return (
    <>
      {b.h ? <Text style={styles.h}>{b.h}</Text> : null}
      {b.p ? <Text style={styles.p}>{b.p}</Text> : null}
      {(b.list || []).map((t) => (
        <View key={t} style={styles.point}>
          <View style={styles.dot} />
          <Text style={styles.pointText}>{t}</Text>
        </View>
      ))}
      {(b.steps || []).map((t, i) => (
        <View key={t} style={styles.point}>
          <Text style={styles.num}>{i + 1}</Text>
          <Text style={styles.pointText}>{t}</Text>
        </View>
      ))}
      {b.table ? (
        <View style={styles.table}>
          {b.table.map(([a, c], i) => (
            <View key={a} style={[styles.tableRow, i > 0 && styles.line]}>
              <Text style={styles.tableKey}>{a}</Text>
              <Text style={styles.tableText}>{c}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {b.tip ? (
        <View style={styles.tip}>
          <Ionicons name="bulb" size={16} color={theme.colors.gold} />
          <Text style={styles.tipText}>{b.tip}</Text>
        </View>
      ) : null}
      {b.go && (b.go.always || (career && (!player || PLAYER_GO.has(b.go.screen)))) ? (
        <TouchableOpacity testID={`guide-go-${b.go.screen}`} style={styles.go} onPress={() => navigation.navigate(b.go.screen, b.go.params)}>
          <Text style={styles.goText}>{b.go.label}</Text>
          <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}
    </>
  );
}

function Chapter({ c, career, player, navigation, onOpen }) {
  const i = GUIDE.indexOf(c);
  const next = GUIDE[i + 1];
  return (
    <View testID={`guide-chapter-${c.id}`}>
      <View style={styles.chapterHead}>
        <View style={[styles.icon, { backgroundColor: `${c.color}26` }]}>
          <Ionicons name={c.icon} size={22} color={c.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.chapterTitle}>{c.title}</Text>
          <Text style={styles.chapterIntro}>{c.intro}</Text>
        </View>
      </View>
      {c.blocks.map((b, k) => (
        <Block key={k} b={b} career={career} player={player} navigation={navigation} />
      ))}
      {next ? (
        <TouchableOpacity testID="guide-next" style={styles.next} onPress={() => onOpen(next.id)}>
          <Text style={styles.nextKicker}>Next</Text>
          <Text style={styles.nextText}>{next.title}</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** Screens a footballer has too (the others are the manager's to run). */
const PLAYER_GO = new Set(["Schedule", "LeagueTable", "Coins", "UltimateTeam", "Settings"]);

export default function GuideScreen({ navigation, route }) {
  const { state } = useGame();
  const player = pcOn(state);
  const { insets, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge();
  const [open, setOpen] = useState(route?.params?.chapter || null);
  const [query, setQuery] = useState("");
  const scroller = useRef(null);
  const career = !!state.playerTeam;
  const found = useMemo(() => {
    const list = searchGuide(query);
    return player && !query ? [...list].sort((a, b) => (b.id === "player") - (a.id === "player")) : list; // (his own chapter first)
  }, [query, player]);
  const chapter = GUIDE.find((c) => c.id === open) || (split ? found[0] || GUIDE[0] : null);

  useEffect(() => {
    markGuideSeen();
  }, []);
  const show = (id) => {
    setOpen(id);
    scroller.current?.scrollTo?.({ y: 0, animated: false });
  };

  const listEl = (
    <>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={theme.colors.textTertiary} />
        <TextInput
          testID="guide-search"
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search the guide"
          placeholderTextColor={theme.colors.textTertiary}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query ? (
          <TouchableOpacity testID="guide-search-clear" onPress={() => setQuery("")} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Clear the search">
            <Ionicons name="close-circle" size={17} color={theme.colors.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {found.length ? (
        <View style={styles.card}>
          {found.map((c, i) => (
            <TouchableOpacity
              key={c.id}
              testID={`guide-open-${c.id}`}
              style={[styles.row, i > 0 && styles.line, split && chapter?.id === c.id && styles.rowOn]}
              activeOpacity={0.7}
              onPress={() => show(c.id)}
            >
              <View style={[styles.rowIcon, { backgroundColor: `${c.color}26` }]}>
                <Ionicons name={c.icon} size={17} color={c.color} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{c.title}</Text>
                <Text style={styles.rowText} numberOfLines={2}>{c.intro}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        <Text style={styles.none} testID="guide-none">Nothing about “{query.trim()}”. Try another word, such as loan, fitness or grading.</Text>
      )}
    </>
  );
  const pad = { paddingBottom: insets.bottom + 32 };
  const reading = !split && chapter;

  return (
    <View style={styles.container} testID="guide-screen">
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        {reading ? (
          <TouchableOpacity testID="guide-chapters" onPress={() => show(null)} style={styles.back} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="All chapters">
            <Ionicons name="chevron-back" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        ) : (
          <HeaderBackButton navigation={navigation} testID="guide-back" />
        )}
        <Text style={[styles.title, compact && { fontSize: 18 }]} numberOfLines={1}>{reading ? "Guide" : "How to play"}</Text>
      </View>
      {split ? (
        <SplitPanes
          testID="guide-split"
          left={
            <ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {listEl}
            </ScrollView>
          }
          right={
            <ScrollView ref={scroller} contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>
              <Chapter c={chapter} career={career} player={player} navigation={navigation} onOpen={show} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView ref={scroller} contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {chapter ? <Chapter c={chapter} career={career} player={player} navigation={navigation} onOpen={show} /> : listEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  back: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { flex: 1, fontSize: 22, fontWeight: "800", color: theme.colors.textPrimary },
  scroll: { padding: 14 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: theme.colors.surface, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, paddingHorizontal: 12, marginBottom: 12 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 11, fontSize: 14, color: theme.colors.textPrimary },
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 },
  rowOn: { backgroundColor: theme.colors.surfaceSecondary },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary },
  rowText: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1, lineHeight: 16 },
  none: { fontSize: 13.5, lineHeight: 20, color: theme.colors.textSecondary, textAlign: "center", paddingVertical: 24, paddingHorizontal: 12 },
  chapterHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  chapterTitle: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary },
  chapterIntro: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2, lineHeight: 18 },
  h: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 18, marginBottom: 2 },
  p: { fontSize: 14, lineHeight: 21, color: theme.colors.textSecondary, marginTop: 6 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 9 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.accent, marginTop: 7.5, marginHorizontal: 7 },
  num: { width: 20, height: 20, borderRadius: 10, overflow: "hidden", textAlign: "center", lineHeight: 20, fontSize: 11.5, fontWeight: "800", color: "#FFFFFF", backgroundColor: theme.colors.accent, marginTop: 1 },
  pointText: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 21, color: theme.colors.textPrimary },
  table: { backgroundColor: theme.colors.surface, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, marginTop: 10 },
  tableRow: { flexDirection: "row", gap: 12, paddingHorizontal: 12, paddingVertical: 9 },
  tableKey: { width: 104, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  tableText: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary },
  tip: { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: theme.alpha(theme.colors.gold, 0.12), borderRadius: 12, padding: 12, marginTop: 16 },
  tipText: { flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 19, color: theme.colors.textPrimary },
  go: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: theme.colors.accent, borderRadius: 12, paddingVertical: 12, marginTop: 12 },
  goText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  next: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 22, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  nextKicker: { fontSize: 12, color: theme.colors.textTertiary },
  nextText: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
});
