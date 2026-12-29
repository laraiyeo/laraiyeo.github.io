import React, { useEffect, useMemo, useRef, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, TouchableOpacity, FlatList, Alert, Modal, Animated } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import { cardRating, todayKey, PACK_BY_ID, divisionLabel } from "./utCore";
import {
  LADDER_RUNGS,
  LADDER_TOP,
  LADDER_ATTEMPTS,
  LADDER_REPEAT_SHARE,
  LADDER_MINUTES,
  ladderStatus,
  ladderReward,
  ladderOpponentRating,
  ladderOpponentSeed,
  ladderOpponentCached,
  simulate3v3,
  ladderWinChanceCached,
  trioStrength,
  autoTrio,
} from "./utLadder";
import ModalSides from "../components/ModalSides";

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);
const WIN = "#22C55E";
// Club strip: UTCard "xs" is 52 wide; 6px gap. Only the cards on screen (plus a
// small window) are mounted — each carries an SVG face, and a full 75-card
// club used to be built in one go every time the Modes tab opened.
const STRIP_ITEM = 52 + 6;
const stripLayout = (_, index) => ({ length: STRIP_ITEM, offset: STRIP_ITEM * index, index });
const stripKey = (c) => c.uid;
const LOSS = "#F0526B";

/** Ten-minute 3v3 played out on a clock: goals pop in as the minutes tick. */
function LadderMatchModal({ match, clubName, onClose }) {
  const [t, setT] = useState(0);
  const pop = useRef(new Animated.Value(1)).current;
  const goals = match?.sim.goals || [];
  const end = match ? Math.max(LADDER_MINUTES, ...goals.map((g) => g.minute)) + 0.2 : 0;
  const done = t >= end;

  useEffect(() => {
    if (!match) return undefined;
    setT(0);
    const id = setInterval(() => setT((x) => (x >= end ? x : Math.min(end, x + 0.14))), 55);
    return () => clearInterval(id);
  }, [match, end]);

  const shown = goals.filter((g) => g.minute <= t);
  const hg = shown.filter((g) => g.mine).length;
  const ag = shown.length - hg;
  useEffect(() => {
    if (!shown.length) return;
    pop.setValue(1.35);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 90, useNativeDriver: false }).start();
  }, [shown.length, pop]);

  if (!match) return null;
  const golden = t > LADDER_MINUTES;
  const clock = golden ? "GOLDEN GOAL" : `${Math.min(LADDER_MINUTES, Math.floor(t))}'`;
  const win = match.sim.win;
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={() => done && onClose()}><ModalSides>
      <View style={styles.backdrop}>
        <LinearGradient colors={["#1B2B52", "#121212"]} style={styles.matchCard} testID="ladder-match">
          <Text style={styles.kicker}>3V3 LADDER · RUNG {match.rung}</Text>
          <View style={styles.scoreRow}>
            <Text style={styles.teamName} numberOfLines={1}>{clubName}</Text>
            <Animated.Text style={[styles.score, { transform: [{ scale: pop }] }]} testID="ladder-score">
              {hg} – {ag}
            </Animated.Text>
            <Text style={[styles.teamName, { textAlign: "right" }]} numberOfLines={1}>{match.opp.name}</Text>
          </View>
          <Text style={[styles.clock, golden && { color: theme.colors.gold }]}>{clock}</Text>
          <View style={styles.trios}>
            <View style={styles.trio}>{match.mine.map((c) => <UTCard key={c.uid} card={c} size="xs" />)}</View>
            <View style={styles.trio}>{match.opp.cards.map((c) => <UTCard key={c.uid} card={c} size="xs" />)}</View>
          </View>
          <View style={styles.feed}>
            {shown.map((g, i) => (
              <Text key={i} style={[styles.feedLine, { textAlign: g.mine ? "left" : "right", color: g.mine ? theme.colors.accent : "#FFB4C0" }]} numberOfLines={1}>
                {g.mine ? `⚽ ${g.player}${g.assist ? ` (${g.assist})` : ""} ${g.golden ? "GG" : `${g.minute}'`}` : `${g.golden ? "GG" : `${g.minute}'`} ${g.player} ⚽`}
              </Text>
            ))}
            {!shown.length && <Text style={[styles.feedLine, { textAlign: "center", color: "rgba(255,255,255,0.5)" }]}>Kick-off…</Text>}
          </View>
          {done ? (
            <View style={[styles.result, { borderColor: win ? WIN : LOSS }]} testID="ladder-result">
              <Text style={[styles.resultTitle, { color: win ? WIN : LOSS }]}>
                {win ? (match.cleared ? "LADDER CLEARED!" : `RUNG ${match.rung} CLEARED`) : "KNOCKED OFF THE LADDER"}
              </Text>
              {win ? (
                <Text style={styles.resultText}>
                  +{match.reward.coins.toLocaleString()} coins{match.reward.pack ? ` + ${PACK_BY_ID[match.reward.pack]?.name}` : ""}
                  {match.reward.repeat ? ` (already reached today: ${Math.round(LADDER_REPEAT_SHARE * 100)}%)` : ""}
                  {match.cleared ? " · run complete" : ` · streak ${match.rung}`}
                </Text>
              ) : (
                <Text style={styles.resultText}>Streak back to 0. Everything you won on the way up is yours to keep.</Text>
              )}
              <TouchableOpacity style={styles.primary} onPress={onClose} testID="ladder-continue">
                <Text style={styles.primaryText}>Continue</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.skip} onPress={() => setT(end)} testID="ladder-skip">
              <Text style={styles.skipText}>Skip to result</Text>
              <Ionicons name="play-forward" size={13} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </LinearGradient>
      </View>
    </ModalSides></Modal>
  );
}

export default function LadderView() {
  const { ut, dispatch, pool, showCard } = useUT();
  const day = todayKey();
  const st = ladderStatus(ut.ladder, day);
  const valid = (list) => (Array.isArray(list) && list.length === 3 && list.every((u) => ut.cards[u]) ? list : null);
  const [trio, setTrio] = useState(() => valid(ut.ladder?.run?.trio) || valid(ut.ladder?.lastTrio) || autoTrio(ut.cards));
  const [match, setMatch] = useState(null);
  const picked = trio.filter((u) => ut.cards[u]);
  const trioCards = picked.map((u) => ut.cards[u]);
  const rung = Math.min(LADDER_TOP, st.nextRung);
  const oppRating = ladderOpponentRating(ut.division, rung);
  const oppSeed = ladderOpponentSeed(st);
  const opp = useMemo(() => {
    const o = ladderOpponentCached(pool, oppRating, oppSeed);
    return o && { ...o, cards: o.cards.map(showCard) };
  }, [pool, oppRating, oppSeed, showCard]);
  const trioKey = picked.join("|");
  const chance = useMemo(
    () => (trioCards.length === 3 && opp ? ladderWinChanceCached(trioCards, opp.cards, 160) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trioKey, opp, ut.cards],
  );
  const clubList = useMemo(() => Object.values(ut.cards).filter(Boolean).sort((a, b) => cardRating(b) - cardRating(a)), [ut.cards]);

  const toggle = (uid) => {
    if (picked.includes(uid)) setTrio(picked.filter((u) => u !== uid));
    else if (picked.length < 3) setTrio([...picked, uid]);
    else setTrio([...picked.slice(0, 2), uid]);
  };

  const play = () => {
    if (!opp) return;
    if (trioCards.length !== 3) {
      Alert.alert("Pick your three", "Choose 3 players from your club for the 3v3.");
      return;
    }
    if (!st.canPlay) {
      Alert.alert("No attempts left", `You've used all ${LADDER_ATTEMPTS} ladder runs today. They reset at midnight.`);
      return;
    }
    const sim = simulate3v3(trioCards, opp.cards, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    const reward = sim.win ? ladderReward(rung, st.best, ut.division) : null;
    // Banked immediately: closing the app mid-animation can't re-roll a loss
    dispatch({ type: "LADDER_PLAY", day, trio: picked, gf: sim.gf, ga: sim.ga, goals: sim.goals, opponent: { name: opp.name, color: opp.color, rating: opp.rating }, at: Date.now() });
    setMatch({ sim, opp, mine: trioCards, rung, reward, cleared: sim.win && rung >= LADDER_TOP });
  };

  const giveUp = () =>
    Alert.alert("End this run?", `You keep everything won so far. The attempt stays used (${st.left} left today).`, [
      { text: "Keep going", style: "cancel" },
      { text: "End run", style: "destructive", onPress: () => dispatch({ type: "LADDER_END", day }) },
    ]);

  const rungs = [...LADDER_RUNGS].reverse();
  return (
    <View testID="ut-ladder">
      <LinearGradient colors={["#0F3D3A", "#101A30"]} style={[styles.hero]}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>MINI CHALLENGE</Text>
            <Text style={styles.heroTitle}>3v3 Ladder</Text>
            <Text style={styles.heroDim}>Win to climb, every rung pays out. Lose and the streak resets.</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.streak} testID="ladder-streak">{st.run.active ? st.run.streak : 0}</Text>
            <Text style={styles.heroDim}>STREAK</Text>
          </View>
        </View>
        <View style={styles.attempts} testID="ladder-attempts">
          {Array.from({ length: LADDER_ATTEMPTS }).map((_, i) => (
            <View key={i} style={[styles.attemptDot, i < st.used && styles.attemptUsed, st.run.active && i === st.used - 1 && styles.attemptLive]} />
          ))}
          <Text style={styles.heroDim}>
            {st.left} of {LADDER_ATTEMPTS} runs left today · best today: {st.best ? `rung ${st.best}` : "–"} · won today {fmt(st.earned)}
          </Text>
        </View>
      </LinearGradient>

      <Text style={styles.section}>The ladder · {divisionLabel(ut.division)}</Text>
      <View style={styles.card}>
        {rungs.map((r) => {
          const reward = ladderReward(r.rung, st.best, ut.division);
          const cleared = st.run.active && r.rung <= st.run.streak;
          const next = r.rung === st.nextRung && st.canPlay;
          return (
            <View key={r.rung} style={[styles.rungRow, next && styles.rungNext]} testID={`ladder-rung-${r.rung}`}>
              <View style={[styles.rungBadge, cleared && { backgroundColor: WIN, borderColor: WIN }, next && { borderColor: theme.colors.accent }]}>
                {cleared ? <Ionicons name="checkmark" size={13} color="#111111" /> : <Text style={styles.rungNum}>{r.rung}</Text>}
              </View>
              <Text style={styles.rungOpp}>vs {ladderOpponentRating(ut.division, r.rung)} rated</Text>
              {r.rung <= st.best && <Text style={styles.repeatTag}>REACHED TODAY</Text>}
              <View style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6 }}>
                {reward.pack ? (
                  <View style={styles.packTag}>
                    <Ionicons name="albums" size={10} color={theme.colors.gold} />
                    <Text style={styles.packTagText}>{PACK_BY_ID[reward.pack]?.name}</Text>
                  </View>
                ) : null}
                <Text style={[styles.rungCoins, reward.repeat && { color: theme.colors.textTertiary }]}>+{fmt(reward.coins)}</Text>
              </View>
            </View>
          );
        })}
        <Text style={styles.dim}>
          Rungs you've already reached today pay {Math.round(LADDER_REPEAT_SHARE * 100)}% (no pack) on later runs. Attempts and rewards reset at midnight. Higher Rivals divisions face tougher trios for bigger payouts.
        </Text>
      </View>

      <Text style={styles.section}>Your three</Text>
      <View style={styles.card}>
        <View style={styles.pickRow}>
          {[0, 1, 2].map((i) =>
            trioCards[i] ? (
              <TouchableOpacity key={i} onPress={() => toggle(trioCards[i].uid)} testID={`ladder-slot-${i}`}>
                <UTCard card={trioCards[i]} size="sm" />
              </TouchableOpacity>
            ) : (
              <View key={i} style={styles.emptySlot}>
                <Ionicons name="add" size={20} color={theme.colors.textTertiary} />
              </View>
            ),
          )}
          <View style={{ flex: 1, alignItems: "flex-end", gap: 6 }}>
            <Text style={styles.metaVal}>{trioCards.length === 3 ? Math.round(trioStrength(trioCards)) : "–"}</Text>
            <Text style={styles.metaLabel}>3V3 RATING</Text>
            <TouchableOpacity style={styles.smallBtn} onPress={() => setTrio(autoTrio(ut.cards))} testID="ladder-auto">
              <Ionicons name="flash" size={12} color={theme.colors.accent} />
              <Text style={styles.smallBtnText}>Auto pick</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.dim}>Tap a card below to add it, tap a picked card to drop it. A defender + midfielder + forward earns a balance bonus.</Text>
        <FlatList showsVerticalScrollIndicator={false}
          horizontal
          data={clubList}
          keyExtractor={stripKey}
          extraData={trioKey}
          getItemLayout={stripLayout}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 8 }}
          testID="ladder-club-strip"
          renderItem={({ item: c }) => (
            <TouchableOpacity style={{ width: STRIP_ITEM }} onPress={() => toggle(c.uid)} testID="ladder-club-card">
              <UTCard card={c} size="xs" selected={picked.includes(c.uid)} />
            </TouchableOpacity>
          )}
        />
      </View>

      {opp && st.canPlay && (
        <>
          <Text style={styles.section}>Next · rung {rung}</Text>
          <View style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 10 }]} testID="ladder-opponent">
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: opp.color }} />
                <Text style={styles.oppName} numberOfLines={1}>{opp.name}</Text>
              </View>
              <Text style={styles.dim}>Rated ~{opp.rating}{chance != null ? ` · win chance ~${Math.round(chance * 100)}%` : ""}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 4 }}>{opp.cards.map((c) => <UTCard key={c.uid} card={c} size="xs" />)}</View>
          </View>
        </>
      )}

      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <TouchableOpacity testID="ladder-play" style={[styles.playBtn, (!st.canPlay || trioCards.length !== 3) && { opacity: 0.45 }]} onPress={play}>
          <Ionicons name="football" size={16} color="#FFFFFF" />
          <Text style={styles.playText}>{!st.canPlay ? "Come back tomorrow" : st.run.active ? `Play rung ${rung}` : `Start run · ${st.left} left`}</Text>
        </TouchableOpacity>
        {st.run.active && (
          <TouchableOpacity testID="ladder-end" style={styles.endBtn} onPress={giveUp}>
            <Text style={styles.endText}>End run</Text>
          </TouchableOpacity>
        )}
      </View>

      {(ut.ladder?.log || []).length > 0 && (
        <>
          <Text style={styles.section}>Recent ladder games</Text>
          <View style={styles.card}>
            {ut.ladder.log.slice(0, 8).map((l, i) => (
              <View key={i} style={styles.logRow}>
                <View style={[styles.logRes, { backgroundColor: l.win ? WIN : LOSS }]}>
                  <Text style={styles.logResText}>{l.win ? "W" : "L"}</Text>
                </View>
                <Text style={styles.logText} numberOfLines={1}>
                  Rung {l.rung} · {l.gf}–{l.ga} vs {l.opponent}
                </Text>
                <Text style={[styles.logText, { marginLeft: "auto", color: l.coins ? theme.colors.gold : theme.colors.textTertiary }]}>
                  {l.coins ? `+${fmt(l.coins)}${l.repeat ? " (25%)" : ""}${l.pack ? " + pack" : ""}` : "streak lost"}
                </Text>
              </View>
            ))}
            <Text style={styles.dim}>
              All time: {st.totals.runs} runs · {st.totals.wins}W {st.totals.losses}L · best streak {st.totals.bestStreak} · {st.totals.clears} clears · {fmt(st.totals.coins)} coins won
            </Text>
          </View>
        </>
      )}

      <LadderMatchModal match={match} clubName={ut.clubName} onClose={() => setMatch(null)} />
    </View>
  );
}

const styles = trackStyles({
  hero: { borderRadius: 16, padding: 14 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.6)" },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  heroDim: { fontSize: 10.5, color: "rgba(255,255,255,0.65)", marginTop: 2 },
  streak: { fontSize: 34, fontWeight: "900", color: theme.colors.accent },
  attempts: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10, flexWrap: "wrap" },
  attemptDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.colors.accent },
  attemptUsed: { backgroundColor: "rgba(255,255,255,0.18)" },
  attemptLive: { backgroundColor: theme.colors.gold },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  card: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 6 },
  rungRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 10 },
  rungNext: { backgroundColor: theme.colors.accentSoft },
  rungBadge: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: theme.colors.cardBorder, alignItems: "center", justifyContent: "center" },
  rungNum: { fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  rungOpp: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  rungCoins: { fontSize: 12.5, fontWeight: "900", color: theme.colors.gold, minWidth: 44, textAlign: "right" },
  repeatTag: { fontSize: 8.5, fontWeight: "900", color: theme.colors.textTertiary, letterSpacing: 0.6 },
  packTag: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.colors.goldSoft },
  packTagText: { fontSize: 9, fontWeight: "800", color: theme.colors.gold },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  emptySlot: { width: 66, height: 92, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: theme.colors.cardBorder, alignItems: "center", justifyContent: "center" },
  metaVal: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 9, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary },
  smallBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.accentSoft },
  smallBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  oppName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary, flexShrink: 1 },
  playBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 12, backgroundColor: theme.colors.accent },
  playText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  endBtn: { paddingHorizontal: 16, justifyContent: "center", borderRadius: 12, backgroundColor: theme.colors.roseSoft },
  endText: { fontSize: 13, fontWeight: "900", color: theme.colors.rose },
  logRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  logRes: { width: 20, height: 20, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  logResText: { fontSize: 10, fontWeight: "900", color: "#111111" },
  logText: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textPrimary, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center", padding: 16 },
  matchCard: { width: "100%", maxWidth: 440, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  teamName: { flex: 1, fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  score: { fontSize: 38, fontWeight: "900", color: "#FFFFFF", minWidth: 96, textAlign: "center" },
  clock: { textAlign: "center", fontSize: 13, fontWeight: "900", color: "rgba(255,255,255,0.75)", letterSpacing: 1 },
  trios: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  trio: { flexDirection: "row", gap: 4 },
  feed: { minHeight: 70, marginTop: 12, gap: 3 },
  feedLine: { fontSize: 12, fontWeight: "800" },
  result: { marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(0,0,0,0.25)" },
  resultTitle: { fontSize: 16, fontWeight: "900", textAlign: "center" },
  resultText: { fontSize: 12, color: "#FFFFFF", textAlign: "center", marginTop: 6, lineHeight: 17 },
  primary: { marginTop: 12, alignSelf: "center", paddingHorizontal: 28, paddingVertical: 11, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  skip: { marginTop: 12, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" },
  skipText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
});
