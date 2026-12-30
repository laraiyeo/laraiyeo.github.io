import React, { memo, useMemo, useRef, useSyncExternalStore } from "react";
import { View, Text, StyleSheet, Animated, PanResponder, Easing, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { LinearGradient } from "expo-linear-gradient";
import { PlayerFace, TeamBadge } from "../components/UI";
import { RARITY_STYLE, styleKey, cardRating } from "./utCore";
import { lastName } from "../utils/playerName";

// Faces take ~42-46% of the card width so there is always clear space
// between the headshot and the rating/position column on its left.
const SIZES = {
  pitch: { w: 56, h: 64, ovr: 12, name: 7.5, face: 25, stats: false, compact: true },
  xs: { w: 52, h: 72, ovr: 13, name: 7.5, face: 22, stats: false },
  sm: { w: 66, h: 92, ovr: 16, name: 8.5, face: 29, stats: false },
  md: { w: 98, h: 136, ovr: 22, name: 10.5, face: 44, stats: true },
  lg: { w: 156, h: 216, ovr: 34, name: 15, face: 72, stats: true },
};

// Every club's look (UTContext): { looks: { team id → { logo, color } }, real }.
// The real crest shows only with the licence code; without it, while it loads or
// when there is none, the club has the made-up one drawn from its name and colour
let now = { looks: null, real: false };
const watchers = new Set();
export function setCardLooks(looks, real) {
  if (looks === now.looks && !!real === now.real) return;
  now = { looks, real: !!real };
  watchers.forEach((fn) => fn());
}
const watchLooks = (fn) => {
  watchers.add(fn);
  return () => watchers.delete(fn);
};
/** { logo, color } of a card's club, as it may be shown now. */
export function useClubLook(clubId) {
  const { looks, real } = useSyncExternalStore(watchLooks, () => now, () => now), look = looks?.[String(clubId)];
  return { logo: (real && look?.logo) || null, color: look?.color || null };
}
export function CardCrest({ card, size, style, testID = "card-crest" }) {
  const { logo, color } = useClubLook(card.clubId);
  return (
    <View testID={testID} style={style}>
      <TeamBadge teamName={card.club} teamColor={color} logoUrl={logo} size={size} />
    </View>
  );
}

const NAT_ABBR = (n) => (n || "").slice(0, 3).toUpperCase();

/**
 * FUT-style player card. `width` scales every dimension of the chosen size
 * proportionally; "pitch" is a short variant for the squad field view.
 * Memoised: club grids, the ladder strip and pack summaries render dozens of
 * these (each with a generated SVG face) and their parents re-render often.
 */
function UTCard({ card, size = "sm", width, chem, dim, selected, testID }) {
  if (!card) return null;
  const base = SIZES[size] || SIZES.sm;
  const k = width ? width / base.w : 1;
  const S = { ...base, w: base.w * k, h: base.h * k, ovr: base.ovr * k, name: base.name * k, face: Math.round(base.face * k) };
  // Six stats from about 64 px wide; narrower cards get a bigger face instead,
  // so the lower half is never empty
  if (!base.compact && !base.stats) {
    if (S.w >= 64) S.stats = true;
    else S.face = Math.round(S.face * 1.3);
  }
  const small = !base.stats, big = size === "lg";
  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  const ovr = cardRating(card);
  const surname = lastName(card.name);
  const pos = (card.roles || card.pos).split(",")[0].trim();
  const radius = S.w * 0.12;
  const pad = Math.max(2, 5 * k * (S.compact ? 0.7 : 1));
  const dot = Math.max(3, 5 * k);
  const chemDots =
    chem != null ? (
      <View style={[styles.chemRow, { gap: 2 * k }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: i < chem ? "#00E08A" : "rgba(0,0,0,0.25)" }} />
        ))}
      </View>
    ) : null;

  if (S.compact) {
    return (
      <View testID={testID} style={[{ width: S.w, height: S.h }, dim && { opacity: 0.45 }, selected && styles.selected]}>
        <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, { borderRadius: radius, padding: pad }]}>
          {card.rare || card.special ? <View style={[styles.shine, { borderRadius: radius }]} /> : null}
          <View style={styles.compactTop}>
            <View style={{ alignItems: "center" }}>
              <Text asWritten style={[styles.ovr, { fontSize: S.ovr, color: st.text, lineHeight: S.ovr * 1.1 }]}>{ovr}</Text>
              <Text asWritten style={[styles.pos, { fontSize: S.ovr * 0.5, color: st.text, marginTop: 0 }]}>{pos}</Text>
            </View>
            <View style={{ flex: 1, alignItems: "center", marginLeft: S.w * 0.04 }}>
              <PlayerFace name={card.name} faceUrl={null} playerId={card.pid} size={S.face} />
            </View>
          </View>
          <Text asWritten style={[styles.name, { fontSize: S.name, color: st.text, marginTop: 1 }]} numberOfLines={1}>{surname}</Text>
          <View style={[styles.footer, { justifyContent: "center" }]}>{chemDots}</View>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View testID={testID} style={[{ width: S.w, height: S.h }, dim && { opacity: 0.45 }, selected && styles.selected]}>
      <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, { borderRadius: radius, padding: pad }]}>
        {card.rare || card.special ? <View style={[styles.shine, { borderRadius: radius }]} /> : null}
        <View style={styles.topRow}>
          <View style={{ alignItems: "center" }}>
            <Text asWritten style={[styles.ovr, { fontSize: S.ovr, color: st.text }]}>{ovr}</Text>
            <Text asWritten style={[styles.pos, { fontSize: S.ovr * 0.42, color: st.text }]}>{pos}</Text>
            {!small && <Text asWritten style={[styles.nat, { fontSize: S.ovr * 0.34, color: st.text }]}>{NAT_ABBR(card.nat)}</Text>}
            {card.club && big ? <CardCrest card={card} size={Math.round(S.ovr * 0.86)} style={{ marginTop: 1 }} /> : null}
            {small && card.level > 0 ? <Text asWritten style={[styles.level, { fontSize: S.ovr * 0.34, color: st.text }]}>{"★".repeat(card.level)}</Text> : null}
          </View>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", marginLeft: S.w * 0.05, marginTop: S.h * 0.03 }}>
            <View>
              <PlayerFace name={card.name} faceUrl={null} playerId={card.pid} size={S.face} />
              {/* On the smaller cards the crest sits on the corner of the face: under the rating it would push the name off the card */}
              {card.club && !big && S.w >= 44 ? <CardCrest card={card} size={Math.round(S.face * 0.44)} style={{ position: "absolute", right: -S.face * 0.1, bottom: -S.face * 0.08 }} /> : null}
            </View>
          </View>
        </View>
        <Text asWritten style={[styles.name, { fontSize: S.name, color: st.text }]} numberOfLines={1}>{surname}</Text>
        {S.stats ? (
          <View style={styles.stats}>
            {(card.gk || [
              ["PAC", card.pac],
              ["SHO", card.sho],
              ["PAS", card.pas],
              ["DRI", card.dri],
              ["DEF", card.def],
              ["PHY", card.phy],
            ]).map(([key, v]) => (
              <View key={key} style={styles.stat}>
                <Text asWritten style={[styles.statVal, { fontSize: S.name * 0.95, color: st.text }]}>{Math.min(99, v + (card.level || 0))}</Text>
                <Text asWritten style={[styles.statKey, { fontSize: S.name * 0.62, color: st.text }]}>{key}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.footer}>
          {!small && card.level > 0 ? <Text asWritten style={[styles.level, { fontSize: S.name * 0.75, color: st.text }]}>{"★".repeat(card.level)}</Text> : <View />}
          {chemDots}
        </View>
        {size === "lg" && <Text asWritten style={[styles.club, { color: st.text, fontSize: 9 * k }]} numberOfLines={1}>{card.club} · {card.league}</Text>}
      </LinearGradient>
    </View>
  );
}

/**
 * A card you can grab and tilt, like a pulled card in a TCG app: dragging
 * moves it a little and tilts it in 3D towards the finger, a glare band
 * slides across the face, and it springs back when released.
 * `onDragChange(true|false)` lets a parent ScrollView stop scrolling meanwhile.
 */
export function TiltCard({ card, width = 180, onDragChange, testID }) {
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  // 0 at rest → 1 while the card is held. The glare's opacity hangs off this
  // one value only, so on release it fades out monotonically while the card
  // springs back (no flicker from the spring's overshoot through zero).
  const glow = useRef(new Animated.Value(0)).current;
  const lim = width * 0.6;
  const height = width * TILT_RATIO;
  const cb = useRef(onDragChange);
  cb.current = onDragChange;
  const responder = useMemo(() => {
    // Rubber band: the further you pull, the less it follows
    const band = (d) => lim * Math.tanh(d / lim);
    // On web, toggling the ScrollView's scrollEnabled swaps its overflow
    // style (scrollbar appears/disappears → the card jumps). The card blocks
    // browser panning itself with touchAction: "none" instead.
    const lock = (on) => {
      if (Platform.OS !== "web") cb.current?.(on);
    };
    const release = () => {
      lock(false);
      Animated.parallel([
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, speed: 12, bounciness: 6, useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0, duration: 360, easing: Easing.out(Easing.quad), useNativeDriver: false }),
      ]).start();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        pan.stopAnimation();
        glow.stopAnimation();
        Animated.timing(glow, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
        lock(true);
      },
      onPanResponderMove: (_, g) => pan.setValue({ x: band(g.dx), y: band(g.dy) }),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
  }, [pan, glow, lim]);
  if (!card) return null;
  const clamp = { extrapolate: "clamp" };
  const radius = width * 0.12;
  // The light sheet is twice the card in each direction and slides at most
  // ±GLARE_TRAVEL of the card size, so it always covers every corner.
  const sheetW = width * 2;
  const sheetH = height * 2;
  return (
    <View style={[styles.tiltWrap, { width: width + 40, height: height + 40 }]} testID={testID} {...responder.panHandlers}>
      {/* No drop-shadow layer behind the card: a dark box that moves opposite to
          the tilt peeks out past the foreshortened / translated card face (plus
          its blurred box-shadow on web and iOS) and read as a dark overlay
          sweeping in while dragging. Only light is drawn on top of the card. */}
      {/* Card + light share this one transformed box (perspective first), so the
          glare inherits exactly the same 3D rotation as the card face. */}
      <Animated.View
        testID={testID ? `${testID}-tilt` : undefined}
        style={{
          width,
          height,
          borderRadius: radius,
          backfaceVisibility: "hidden",
          transform: [
            { perspective: 700 },
            { translateX: Animated.multiply(pan.x, 0.3) },
            { translateY: Animated.multiply(pan.y, 0.3) },
            { rotateX: pan.y.interpolate({ inputRange: [-lim, lim], outputRange: ["20deg", "-20deg"], ...clamp }) },
            { rotateY: pan.x.interpolate({ inputRange: [-lim, lim], outputRange: ["-22deg", "22deg"], ...clamp }) },
            { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
          ],
        }}
      >
        <UTCard card={card} size="lg" width={width} />
        {/* light: always mounted, clipped to the card's exact bounds + radius */}
        <View pointerEvents="none" testID={testID ? `${testID}-glare` : undefined} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
          {/* even wash over the whole face while held */}
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#FFFFFF", opacity: Animated.multiply(glow, 0.1) }]} />
          {/* diagonal glare band that follows the finger (left/top rather than a
              transform, so web never promotes it to a layer that escapes the clip) */}
          <Animated.View
            style={{
              position: "absolute",
              width: sheetW,
              height: sheetH,
              left: pan.x.interpolate({ inputRange: [-lim, lim], outputRange: [-width / 2 - width * GLARE_TRAVEL, -width / 2 + width * GLARE_TRAVEL], ...clamp }),
              top: pan.y.interpolate({ inputRange: [-lim, lim], outputRange: [-height / 2 - height * GLARE_TRAVEL, -height / 2 + height * GLARE_TRAVEL], ...clamp }),
              opacity: glow,
            }}
          >
            <LinearGradient
              colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.06)", "rgba(255,255,255,0.5)", "rgba(255,255,255,0.06)", "rgba(255,255,255,0)"]}
              locations={[0, 0.36, 0.5, 0.64, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

export default memo(UTCard);

/** UTCard "lg" height / width. */
export const TILT_RATIO = 216 / 156;
/** Max glare slide as a share of the card size (must stay < 0.5 so the 2× sheet covers the card). */
export const GLARE_TRAVEL = 0.42;

const styles = trackStyles({
  // Web: no text selection while dragging, and the browser must not pan the page under the finger
  tiltWrap: { alignItems: "center", justifyContent: "center", ...(Platform.OS === "web" ? { userSelect: "none", touchAction: "none", cursor: "grab" } : null) },
  card: { flex: 1, padding: 5, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  shine: { position: "absolute", top: -10, left: -30, width: "60%", height: "140%", backgroundColor: "rgba(255,255,255,0.14)", transform: [{ rotate: "20deg" }] },
  selected: { transform: [{ scale: 1.04 }], shadowColor: "#00E08A", shadowOpacity: 0.9, shadowRadius: 8, elevation: 8 },
  topRow: { flexDirection: "row" },
  compactTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  ovr: { fontWeight: "900", lineHeight: undefined },
  pos: { fontWeight: "900", marginTop: -2 },
  nat: { fontWeight: "800", opacity: 0.8 },
  name: { textAlign: "center", fontWeight: "900", marginTop: 2 },
  stats: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 2 },
  stat: { width: "33%", alignItems: "center" },
  statVal: { fontWeight: "900", includeFontPadding: false },
  statKey: { fontWeight: "700", opacity: 0.8, marginTop: -2, includeFontPadding: false },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: "auto" },
  level: { fontWeight: "900" },
  chemRow: { flexDirection: "row" },
  club: { fontSize: 9, fontWeight: "700", textAlign: "center", opacity: 0.85 },
});
