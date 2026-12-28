import React, { useEffect, useMemo, useRef, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, Image, Easing, ScrollView, Platform, useWindowDimensions } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import UTCard from "./UTCard";
import Walkout from "./Walkout";
import { nationIso } from "./Walkout";
import { cardRating, quickSellValue, isWalkoutCard, revealOrder, RARITY_STYLE, styleKey, CLUB_LIMIT, cardBackLabel } from "./utCore";

const useNative = Platform.OS !== "web";
// UTCard "lg" proportions
const CARD_RATIO = 216 / 156;

/**
 * The face-down side of a card, in the pack's colours. "ULTIMATE" / "TEAM"
 * sit on two lines sized from the card width (cardBackLabel), so even the
 * 38px backs in the strip never break a word; tiny backs show "UT".
 */
function CardBack({ width, height, colors }) {
  const radius = width * 0.12;
  const label = cardBackLabel(width);
  return (
    <LinearGradient colors={colors || ["#FFE27A", "#8C6510"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.back, { width, height, borderRadius: radius }]}>
      {[-0.3, 0, 0.3, 0.6].map((x) => (
        <View key={x} style={[styles.backStripe, { left: width * x, height: height * 1.6, width: width * 0.12 }]} />
      ))}
      <View style={[styles.backInner, { borderRadius: radius * 0.75, gap: Math.max(2, Math.min(8, width * 0.04)) }]}>
        <View style={[styles.backEmblem, { width: width * 0.42, height: width * 0.42, borderRadius: width * 0.21 }]}>
          <Ionicons asWritten name="football" size={width * 0.22} color="rgba(255,255,255,0.95)" />
        </View>
        <View style={{ alignItems: "center", alignSelf: "stretch" }} testID="card-back-label">
          {label.lines.map((line) => (
            <Text asWritten
              key={line}
              style={[styles.backText, { fontSize: label.fontSize, lineHeight: Math.ceil(label.fontSize * 1.15), letterSpacing: label.letterSpacing }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
            >
              {line}
            </Text>
          ))}
        </View>
      </View>
    </LinearGradient>
  );
}

let deals = 0;
/** Fresh animation values for one card on the stack (`up`: already face up). */
const dealValues = (up = false) => {
  const v = () => new Animated.Value(up ? 1 : 0);
  return { id: ++deals, up, flip: v(), out: new Animated.Value(0), pop: v(), enter: v() };
};

/**
 * Pack opening, Pokémon-TCG style: shake the pack → the cards come out as a
 * face-down stack (weakest first, best last). Tap the top card to flip it;
 * tap again to move on. A walkout-worthy card (83+ / special) plays its own
 * walkout instead of flipping, then returns to the stack face-up. "Reveal
 * all" plays every remaining walkout in turn. After the last card the full
 * summary grid shows with mark-dupes / send-to-club.
 *
 * Club cap: `room` is the free club space when the pack was opened. If the
 * cards kept would overflow it, "Send to club" stays locked until enough are
 * marked to quick sell — or "Decide in Club" leaves the overflow in the
 * unassigned pile (it blocks new cards until it's dealt with there).
 */
export default function PackOpening({ visible, pack, cards, ownedPids, onFinish, room = null, clubBefore = null, clubLogo = null }) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [phase, setPhase] = useState("pack");
  const [sellSet, setSellSet] = useState(new Set());
  const [idx, setIdx] = useState(0);
  const [faceUp, setFaceUp] = useState(false);
  // { card, queue: [cards still to walk out], then: "reveal" | "grid" }
  const [walk, setWalk] = useState(null);
  const busy = useRef(false);
  const shake = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  // The card on top of the stack has its own values and its own view: setting
  // values back to 0 on a view the native side had animated off the screen
  // didn't bring it back on Android, and the pack was stuck at card 2
  const [deal, setDeal] = useState(() => dealValues());
  const { flip, out, pop, enter } = deal;

  const order = useMemo(() => revealOrder(cards), [cards]);
  const top = order[idx] || null;
  const cardW = Math.round(Math.min(230, winW * 0.6, (winH * 0.46) / CARD_RATIO));
  const cardH = Math.round(cardW * CARD_RATIO);

  useEffect(() => {
    if (!visible) return undefined;
    setPhase("pack");
    setSellSet(new Set());
    setIdx(0);
    setFaceUp(false);
    setWalk(null);
    shake.setValue(0);
    glow.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: useNative }),
        Animated.timing(shake, { toValue: -1, duration: 90, useNativeDriver: useNative }),
        Animated.timing(shake, { toValue: 0, duration: 90, useNativeDriver: useNative }),
        Animated.delay(700),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, shake, glow]);

  // The walkouts' flags and crests are fetched while the pack is still closed
  useEffect(() => {
    (cards || []).filter(isWalkoutCard).forEach((c) => {
      const iso = nationIso(c.nat);
      [iso && `https://flagcdn.com/w320/${iso}.png`, clubLogo?.(c.clubId)].filter(Boolean).forEach((u) => Image.prefetch?.(u)?.catch?.(() => {}));
    });
  }, [cards, clubLogo]);

  // A new pack must never be priced with the previous pack's selection
  useEffect(() => {
    setSellSet(new Set());
  }, [cards]);

  const showGrid = () => {
    setWalk(null);
    setPhase("grid");
    reveal.setValue(0);
    Animated.timing(reveal, { toValue: 1, duration: 450, useNativeDriver: useNative }).start();
  };

  // Deal the next card onto the top of the stack
  const dealIn = () => setDeal(dealValues());
  useEffect(() => {
    if (phase !== "reveal" || deal.up) return undefined;
    const a = Animated.spring(deal.enter, { toValue: 1, friction: 8, tension: 70, useNativeDriver: useNative });
    a.start();
    return () => a.stop();
  }, [deal, phase]);

  const open = () => {
    shake.stopAnimation();
    Animated.timing(glow, { toValue: 1, duration: 500, easing: Easing.out(Easing.quad), useNativeDriver: useNative }).start(() => {
      if (!order.length) return showGrid();
      setIdx(0);
      setFaceUp(false);
      setPhase("reveal");
      dealIn();
    });
  };

  const flipTop = () => {
    busy.current = true;
    Animated.sequence([
      Animated.timing(flip, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.cubic), useNativeDriver: useNative }),
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: useNative }),
    ]).start(() => {
      busy.current = false;
      setFaceUp(true);
    });
  };

  const next = () => {
    busy.current = true;
    Animated.timing(out, { toValue: 1, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: useNative }).start(() => {
      busy.current = false;
      if (idx + 1 >= order.length) return showGrid();
      setIdx(idx + 1);
      setFaceUp(false);
      dealIn();
    });
  };

  const tapTop = () => {
    if (busy.current || !top) return;
    if (faceUp) return next();
    if (isWalkoutCard(top)) {
      setWalk({ card: top, queue: [], then: "reveal" });
      setPhase("walkout");
      return;
    }
    flipTop();
  };

  // Skip the flips but still give every remaining walkout card its walkout
  const revealAll = () => {
    if (busy.current) return;
    const rest = order.slice(faceUp ? idx + 1 : idx);
    const queue = rest.filter(isWalkoutCard);
    if (!queue.length) return showGrid();
    setWalk({ card: queue[0], queue: queue.slice(1), then: "grid" });
    setPhase("walkout");
  };

  const walkDone = () => {
    if (!walk) return showGrid();
    if (walk.queue.length) {
      setWalk({ ...walk, card: walk.queue[0], queue: walk.queue.slice(1) });
      return;
    }
    if (walk.then === "grid") return showGrid();
    // Back to the stack with the walked-out card face up
    setWalk(null);
    setDeal(dealValues(true));
    setFaceUp(true);
    setPhase("reveal");
  };

  if (!visible || !cards) return null;
  const dupes = cards.filter((c) => ownedPids?.has(c.pid));
  const toggleSell = (uid) =>
    setSellSet((prev) => {
      const n = new Set(prev);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });
  const selling = cards.filter((c) => c && sellSet.has(c.uid));
  const sellValue = selling.reduce((s, c) => s + quickSellValue(c), 0);
  const kept = cards.filter((c) => c && !sellSet.has(c.uid));
  const over = room == null ? 0 : Math.max(0, kept.length - room);
  // The weakest kept cards are the ones left without a place (best cards move in first)
  const noRoom = new Set(over ? [...kept].sort((a, b) => cardRating(a) - cardRating(b)).slice(0, over).map((c) => c.uid) : []);
  const markToFit = () => setSellSet((prev) => new Set([...prev, ...noRoom]));
  const walkTotal = order.filter(isWalkoutCard).length;
  const walkIndex = walk ? order.filter(isWalkoutCard).indexOf(walk.card) + 1 : 0;

  const revealed = order.slice(0, idx + (faceUp ? 1 : 0));
  const remaining = order.length - idx;
  const topDup = top && ownedPids?.has(top.pid);
  const topStyle = top ? RARITY_STYLE[styleKey(top)] || RARITY_STYLE.gold : null;
  const isLast = idx + 1 >= order.length;

  const flipBack = {
    opacity: flip.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [1, 1, 0, 0] }),
    transform: [{ perspective: 1200 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }],
  };
  const flipFront = {
    opacity: flip.interpolate({ inputRange: [0, 0.499, 0.5, 1], outputRange: [0, 0, 1, 1] }),
    transform: [{ perspective: 1200 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ["-180deg", "0deg"] }) }],
  };
  const topMotion = {
    opacity: Animated.multiply(enter.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), out.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] })),
    transform: [
      { translateX: out.interpolate({ inputRange: [0, 1], outputRange: [0, -winW * 0.9] }) },
      { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
      { rotate: out.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-18deg"] }) },
      { scale: pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.07, 1.03] }) },
    ],
  };

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={() => onFinish(cards, new Set())}>
      <LinearGradient colors={["#0A0A0A", "#0B1630", "#0A0A0A"]} style={[styles.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        {phase === "pack" && (
          <TouchableOpacity testID="pack-open" activeOpacity={0.9} onPress={open} style={{ alignItems: "center" }}>
            <Animated.View
              style={{
                transform: [
                  { rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: ["-4deg", "4deg"] }) },
                  { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) },
                ],
                opacity: glow.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              }}
            >
              <LinearGradient colors={pack?.color || ["#FFE27A", "#8C6510"]} style={styles.pack}>
                <Ionicons asWritten name="albums" size={48} color="rgba(255,255,255,0.9)" />
                <Text asWritten style={styles.packName}>{pack?.name}</Text>
                <Text asWritten style={styles.packItems}>{cards.length} items</Text>
              </LinearGradient>
            </Animated.View>
            <Text asWritten style={styles.tapText}>Tap to open</Text>
          </TouchableOpacity>
        )}

        {phase === "reveal" && top && (
          <View style={styles.revealWrap} testID="pack-reveal">
            <View style={styles.revealHead}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text asWritten style={styles.revealTitle} numberOfLines={1}>{pack?.name}</Text>
                <Text asWritten style={styles.revealSub} testID="pack-reveal-count">
                  Card {idx + 1} of {order.length}
                  {walkTotal ? ` · ${walkTotal} walkout${walkTotal > 1 ? "s" : ""} inside` : ""}
                </Text>
              </View>
              <TouchableOpacity testID="pack-reveal-all" style={styles.revealAll} onPress={revealAll} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text asWritten style={styles.revealAllText}>Reveal all ›</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.stage, { width: cardW + 30, height: cardH + 30 }]}>
              {/* the rest of the face-down stack peeks out behind the top card */}
              {[...Array(Math.min(3, Math.max(0, remaining - 1)))].map((_, i, all) => {
                const d = all.length - i;
                return (
                  <View key={`${idx}-${d}`} style={[styles.stackCard, { top: 15 + d * 5, left: 15 + d * 3, transform: [{ rotate: `${d * 2.5}deg` }] }]} pointerEvents="none">
                    <CardBack width={cardW} height={cardH} colors={pack?.color} />
                  </View>
                );
              })}
              <Animated.View key={deal.id} style={[styles.stackCard, { top: 15, left: 15 }, topMotion]}>
                <TouchableOpacity testID="pack-reveal-card" activeOpacity={1} onPress={tapTop} style={{ width: cardW, height: cardH }}>
                  <Animated.View style={[styles.face, flipBack]} pointerEvents="none">
                    <CardBack width={cardW} height={cardH} colors={pack?.color} />
                  </Animated.View>
                  <Animated.View style={[styles.face, flipFront]} pointerEvents="none">
                    <UTCard card={top} size="lg" width={cardW} />
                  </Animated.View>
                </TouchableOpacity>
              </Animated.View>
            </View>

            <View style={styles.revealInfo}>
              {faceUp ? (
                <>
                  <Text asWritten style={[styles.rarity, { color: topStyle?.colors?.[0] || "#FFFFFF" }]}>
                    {(topStyle?.label || "").toUpperCase()} · {cardRating(top)}
                  </Text>
                  <Text asWritten style={styles.revealName} numberOfLines={1}>{top.name}</Text>
                  <Text asWritten style={topDup ? styles.dupTag : styles.newTag}>{topDup ? "DUPLICATE" : "NEW"}</Text>
                  <Text asWritten style={styles.tapText}>{isLast ? "Tap to see all your cards" : "Tap for the next card"}</Text>
                </>
              ) : (
                <Text asWritten style={styles.tapText}>Tap the card to flip it</Text>
              )}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={{ gap: 6, paddingHorizontal: 4 }}>
              {order.map((c, i) => (
                <View key={c.uid} style={{ opacity: i < revealed.length ? 1 : 0.35 }}>
                  {i < revealed.length ? <UTCard card={c} size="xs" width={38} /> : <CardBack width={38} height={52} colors={pack?.color} />}
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {phase === "walkout" && walk?.card && (
          <Walkout key={walk.card.uid} card={walk.card} logoUrl={clubLogo ? clubLogo(walk.card.clubId) : null} onDone={walkDone} counter={walkTotal > 1 ? `${walkIndex}/${walkTotal}` : null} />
        )}

        {phase === "grid" && (
          <Animated.View style={[{ flex: 1, width: "100%" }, { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }] }]}>
            <Text asWritten style={styles.gridTitle}>{pack?.name}</Text>
            <Text asWritten style={styles.gridSub}>Tap cards to mark them for quick sell{dupes.length ? ` · ${dupes.length} duplicate${dupes.length > 1 ? "s" : ""}` : ""}</Text>
            {room != null && (
              <Text asWritten style={[styles.gridSub, { marginTop: -6 }, over > 0 && { color: "#F5B942", fontWeight: "800" }]} testID="pack-capacity">
                Club {Math.min(CLUB_LIMIT, (clubBefore ?? CLUB_LIMIT - room) + Math.min(kept.length, room))}/{CLUB_LIMIT}
                {over > 0 ? ` · ${over} card${over > 1 ? "s" : ""} over the limit` : ` · ${Math.max(0, room - kept.length)} free after this pack`}
              </Text>
            )}
            <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.grid} testID="pack-grid">
              {cards.map((c) => (
                <TouchableOpacity key={c.uid} testID="pack-card" onPress={() => toggleSell(c.uid)} style={{ alignItems: "center" }}>
                  <UTCard card={c} size="md" dim={sellSet.has(c.uid)} />
                  {sellSet.has(c.uid) ? (
                    <Text asWritten style={styles.sellTag}>SELL {quickSellValue(c)}</Text>
                  ) : noRoom.has(c.uid) ? (
                    <Text asWritten style={styles.noRoomTag}>NO ROOM</Text>
                  ) : ownedPids?.has(c.pid) ? (
                    <Text asWritten style={styles.dupTag}>DUPLICATE</Text>
                  ) : (
                    <Text asWritten style={styles.newTag}>NEW</Text>
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
            {over > 0 && (
              <View style={styles.overBox} testID="pack-over-limit">
                <Text asWritten style={styles.overText}>
                  Your club holds {CLUB_LIMIT} cards. Quick sell {over} more to send this pack to your club, or decide in the Club tab (sell, list or combine players there) — until then the extra card{over > 1 ? "s wait" : " waits"} unassigned and no new packs or market buys are possible.
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                  <TouchableOpacity testID="pack-fit" style={styles.overBtn} onPress={markToFit}>
                    <Text asWritten style={styles.overBtnText}>Mark {over} weakest to sell</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="pack-later" style={[styles.overBtn, { backgroundColor: "rgba(255,255,255,0.1)" }]} onPress={() => onFinish(cards, new Set(selling.map((c) => c.uid)))}>
                    <Text asWritten style={[styles.overBtnText, { color: "#FFFFFF" }]}>Decide in Club ›</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            <View style={styles.actions}>
              <TouchableOpacity
                testID="pack-mark-dupes"
                style={styles.secondary}
                onPress={() => setSellSet(new Set(cards.filter((c) => ownedPids?.has(c.pid) || cardRating(c) < 65).map((c) => c.uid)))}
              >
                <Text asWritten style={styles.secondaryText}>Mark dupes & bronze</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="pack-done"
                disabled={over > 0}
                style={[styles.primary, over > 0 && { opacity: 0.4 }]}
                onPress={() => onFinish(cards, new Set(selling.map((c) => c.uid)))}
              >
                <Text asWritten style={styles.primaryText}>
                  {over > 0 ? `${over} over the limit` : selling.length ? `Keep ${cards.length - selling.length} · Sell ${sellValue}` : "Send all to club"}
                </Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </LinearGradient>
    </Modal>
  );
}

const styles = trackStyles({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 50, paddingBottom: 30, paddingHorizontal: 12 },
  pack: { width: 180, height: 250, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 2, borderColor: "rgba(255,255,255,0.5)" },
  packName: { fontSize: 18, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  packItems: { fontSize: 12, fontWeight: "800", color: "rgba(255,255,255,0.8)" },
  tapText: { marginTop: 18, fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.7)", textAlign: "center" },
  revealWrap: { flex: 1, width: "100%", alignItems: "center", justifyContent: "space-between" },
  revealHead: { width: "100%", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  revealTitle: { fontSize: 17, fontWeight: "900", color: "#FFFFFF" },
  revealSub: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.6)", marginTop: 2 },
  revealAll: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", backgroundColor: "rgba(0,0,0,0.35)" },
  revealAllText: { fontSize: 11, fontWeight: "900", letterSpacing: 1, color: "#FFFFFF" },
  stage: { position: "relative" },
  stackCard: { position: "absolute" },
  face: { position: "absolute", top: 0, left: 0, backfaceVisibility: "hidden" },
  back: { overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.55)" },
  backStripe: { position: "absolute", top: "-30%", backgroundColor: "rgba(255,255,255,0.08)", transform: [{ rotate: "25deg" }] },
  backInner: { position: "absolute", top: "7%", left: "7%", right: "7%", bottom: "7%", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  backEmblem: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)", borderWidth: 2, borderColor: "rgba(255,255,255,0.6)" },
  backText: { fontWeight: "900", color: "rgba(255,255,255,0.9)", textAlign: "center", includeFontPadding: false },
  revealInfo: { alignItems: "center", minHeight: 96, justifyContent: "flex-start" },
  rarity: { fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  revealName: { fontSize: 20, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  strip: { flexGrow: 0, maxWidth: "100%" },
  gridTitle: { fontSize: 18, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  gridSub: { fontSize: 11, color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: 2, marginBottom: 10 },
  // Cards sit centred on the screen rather than hugging the top of the list
  grid: { flexGrow: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", alignContent: "center", gap: 10, paddingVertical: 12 },
  sellTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#FF5C7A" },
  dupTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#F5B942" },
  newTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#00E08A" },
  noRoomTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#FF9F43" },
  overBox: { marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "#F5B942", backgroundColor: "rgba(245,185,66,0.1)" },
  overText: { fontSize: 11, lineHeight: 15, color: "rgba(255,255,255,0.85)" },
  overBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: "#F5B942" },
  overBtnText: { fontSize: 11.5, fontWeight: "900", color: "#111111" },
  // Keep the buttons clear of the home indicator / browser chrome
  actions: { flexDirection: "row", gap: 8, paddingTop: 14, paddingBottom: 18, marginBottom: 6 },
  secondary: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  secondaryText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  primary: { flex: 1.3, paddingVertical: 13, borderRadius: 12, alignItems: "center", backgroundColor: "#00E08A" },
  primaryText: { fontSize: 12.5, fontWeight: "900", color: "#FFFFFF" },
});
