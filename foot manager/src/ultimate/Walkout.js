import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing, Image, Platform, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path, Rect, Ellipse, Circle, G } from "react-native-svg";
import GeneratedFace from "../components/GeneratedFace";
import UTCard from "./UTCard";
import { cardRating, RARITY_STYLE, styleKey } from "./utCore";

const useNative = Platform.OS !== "web";

const NATION_ISO = {
  Spain: "es", Brazil: "br", Argentina: "ar", France: "fr", England: "gb-eng", Germany: "de", Italy: "it", Portugal: "pt",
  Netherlands: "nl", Belgium: "be", Denmark: "dk", Uruguay: "uy", Sweden: "se", "Türkiye": "tr", Turkey: "tr", "United States": "us",
  Colombia: "co", Norway: "no", Switzerland: "ch", Croatia: "hr", Czechia: "cz", "Czech Republic": "cz", Austria: "at", Morocco: "ma",
  Nigeria: "ng", Scotland: "gb-sct", Senegal: "sn", "Côte d'Ivoire": "ci", "Ivory Coast": "ci", Poland: "pl", Serbia: "rs", Japan: "jp",
  Greece: "gr", "Korea Republic": "kr", "South Korea": "kr", Paraguay: "py", Chile: "cl", Ghana: "gh", Ukraine: "ua", "Republic of Ireland": "ie",
  Ireland: "ie", Ecuador: "ec", Romania: "ro", Algeria: "dz", Cameroon: "cm", Mali: "ml", Peru: "pe", "Congo DR": "cd", "DR Congo": "cd",
  "Bosnia and Herzegovina": "ba", Slovakia: "sk", Wales: "gb-wls", Albania: "al", Hungary: "hu", Kosovo: "xk", Canada: "ca", Australia: "au",
  "Saudi Arabia": "sa", Slovenia: "si", Georgia: "ge", Venezuela: "ve", Guinea: "gn", Finland: "fi", Mexico: "mx", Tunisia: "tn", Israel: "il",
  Angola: "ao", Suriname: "sr", Russia: "ru", "Northern Ireland": "gb-nir", Jamaica: "jm", Iceland: "is", "Guinea-Bissau": "gw", "China PR": "cn",
  China: "cn", "Cabo Verde": "cv", "Cape Verde": "cv", "Burkina Faso": "bf", Montenegro: "me", Indonesia: "id", Gambia: "gm", "New Zealand": "nz",
  Haiti: "ht", Egypt: "eg", Bulgaria: "bg", "United Arab Emirates": "ae", Togo: "tg", Syria: "sy", "North Macedonia": "mk", Honduras: "hn",
  Cyprus: "cy", "South Africa": "za", Panama: "pa", Gabon: "ga", "Dominican Republic": "do", Zimbabwe: "zw", Zambia: "zm", Madagascar: "mg",
  Libya: "ly", Iran: "ir", Comoros: "km", "Central African Republic": "cf", Uzbekistan: "uz", Philippines: "ph", Mozambique: "mz", Malaysia: "my",
  Luxembourg: "lu", Liberia: "lr", Kenya: "ke", Jordan: "jo", Estonia: "ee", "Equatorial Guinea": "gq", "Costa Rica": "cr", Congo: "cg",
  Bolivia: "bo", Benin: "bj", Armenia: "am", Tanzania: "tz", Qatar: "qa", Belarus: "by", Lithuania: "lt", Latvia: "lv", Moldova: "md",
  Azerbaijan: "az", Kazakhstan: "kz", "Faroe Islands": "fo", "Curacao": "cw", "Curaçao": "cw", Iraq: "iq", "Sierra Leone": "sl", Uganda: "ug",
};
export const nationIso = (nat) => NATION_ISO[nat] || null;

// Same hash/palette as GeneratedFace so arms and legs match the generated head
const SKIN = ["#F5D0B5", "#E8B894", "#D49A6A", "#B97A4E", "#8D5A3B", "#5E3A24"];
function hashSeed(seed) {
  const s = String(seed ?? "x");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const initials = (name) =>
  String(name || "?")
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^[A-Z]/.test(w))
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "FC";

/** Full-body kit figure (SVG body, generated face as the head). */
function PlayerFigure({ card, kit, height = 260 }) {
  const w = height * 0.5;
  const skin = SKIN[hashSeed(card.pid || card.name) % SKIN.length];
  const head = height * 0.25;
  return (
    <View style={{ width: w, height }}>
      <Svg width={w} height={height} viewBox="0 0 120 240">
        <Ellipse cx="60" cy="234" rx="38" ry="5" fill="rgba(0,0,0,0.45)" />
        <G>
          {/* legs */}
          <Rect x="40" y="146" width="15" height="52" rx="6" fill={skin} />
          <Rect x="65" y="146" width="15" height="52" rx="6" fill={skin} />
          {/* socks */}
          <Rect x="39" y="186" width="17" height="38" rx="5" fill={kit.socks} />
          <Rect x="64" y="186" width="17" height="38" rx="5" fill={kit.socks} />
          <Rect x="39" y="190" width="17" height="4" fill="rgba(255,255,255,0.35)" />
          <Rect x="64" y="190" width="17" height="4" fill="rgba(255,255,255,0.35)" />
          {/* boots */}
          <Path d="M36 222 L57 222 L58 232 L32 232 Q31 225 36 222 Z" fill={kit.boots} />
          <Path d="M63 222 L84 222 Q89 225 88 232 L62 232 Z" fill={kit.boots} />
          {/* arms */}
          <Rect x="16" y="86" width="13" height="54" rx="6" fill={skin} />
          <Rect x="91" y="86" width="13" height="54" rx="6" fill={skin} />
          <Circle cx="22.5" cy="142" r="6.5" fill={skin} />
          <Circle cx="97.5" cy="142" r="6.5" fill={skin} />
          {/* shorts */}
          <Path d="M34 126 L86 126 L90 162 L64 164 L60 150 L56 164 L30 162 Z" fill={kit.shorts} />
          {/* shirt + sleeves */}
          <Path d="M44 56 Q60 64 76 56 L98 66 L108 96 L92 102 L88 90 L88 132 L32 132 L32 90 L28 102 L12 96 L22 66 Z" fill={kit.shirt} />
          <Path d="M50 57 Q60 66 70 57" fill="none" stroke={kit.trim} strokeWidth="3" />
          <Path d="M32 128 L88 128" stroke={kit.trim} strokeWidth="3" />
          <Path d="M60 64 L60 132" stroke="rgba(0,0,0,0.08)" strokeWidth="10" />
          <Circle cx="74" cy="80" r="5" fill={kit.trim} opacity="0.9" />
        </G>
      </Svg>
      <View style={[styles.head, { width: head, height: head, borderRadius: head / 2, left: (w - head) / 2, top: height * 0.02, borderColor: kit.trim }]}>
        <GeneratedFace seed={card.pid || card.name} size={head - 4} shirtColor={kit.shirt} />
      </View>
    </View>
  );
}

const STEP_MS = [1100, 1500, 1300, 1500];

/**
 * FUT-style walkout: stadium lights in the rarity colour, then nation →
 * position → club reveals, then the player walks out beside his card.
 */
export default function Walkout({ card, onDone }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(0)).current;
  const walk = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const [flagFailed, setFlagFailed] = useState(false);

  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  const color = card.special === "inform" ? "#F4D27A" : st.colors[0];
  const kit = { shirt: st.colors[0], shorts: st.colors[1], socks: st.colors[0], boots: "#111418", trim: card.special ? st.text : st.colors[1] };
  const iso = nationIso(card.nat);
  const pos = String(card.roles || card.pos).split(",")[0].trim();
  const ovr = cardRating(card);
  const narrow = winW < 520;
  const figH = Math.min(winH * 0.48, narrow ? 250 : 320);

  useEffect(() => {
    const loops = [
      Animated.loop(
        Animated.sequence([
          Animated.timing(sweep, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
          Animated.timing(sweep, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }),
          Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }),
        ]),
      ),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [sweep, pulse]);

  useEffect(() => {
    zoom.setValue(0);
    Animated.spring(zoom, { toValue: 1, friction: 7, tension: 50, useNativeDriver: useNative }).start();
    if (step < 4) {
      const t = setTimeout(() => setStep((s) => s + 1), STEP_MS[step]);
      return () => clearTimeout(t);
    }
    walk.setValue(0);
    slide.setValue(0);
    Animated.parallel([
      Animated.timing(walk, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }),
      Animated.sequence([Animated.delay(700), Animated.spring(slide, { toValue: 1, friction: 8, tension: 45, useNativeDriver: useNative })]),
    ]).start();
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 260, useNativeDriver: useNative }),
        Animated.timing(bob, { toValue: 0, duration: 260, useNativeDriver: useNative }),
      ]),
      { iterations: 3 },
    );
    const flashLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(flash, { toValue: 1, duration: 320, useNativeDriver: useNative }),
        Animated.timing(flash, { toValue: 0.25, duration: 420, useNativeDriver: useNative }),
      ]),
    );
    bobLoop.start();
    flashLoop.start();
    return () => {
      bobLoop.stop();
      flashLoop.stop();
    };
  }, [step, zoom, walk, slide, bob, flash]);

  const zoomStyle = {
    opacity: zoom.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
    transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [2.8, 1] }) }],
  };
  const beamLen = Math.max(winH, winW) * 1.1;
  const beams = [-38, -18, 0, 18, 38];

  return (
    <TouchableOpacity testID="walkout" activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => (step < 4 ? setStep(4) : onDone())}>
      <LinearGradient colors={["#010204", "#060B18", "#02040A"]} style={StyleSheet.absoluteFill} />
      {/* floodlights */}
      {[0.12, 0.88].map((x) => (
        <Animated.View key={x} style={[styles.flood, { left: winW * x - 40, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.95] }) }]}>
          <View style={[styles.floodCore, { shadowColor: color }]} />
        </Animated.View>
      ))}
      {/* light beams from the tunnel */}
      <View style={[styles.pivot, { left: winW / 2, top: winH * 0.92 }]} pointerEvents="none">
        {beams.map((a, i) => (
          <Animated.View
            key={a}
            style={{
              position: "absolute",
              left: -28,
              top: -beamLen,
              width: 56,
              height: beamLen * 2,
              opacity: step >= 4 ? 0.55 : 0.8,
              transform: [{ rotate: sweep.interpolate({ inputRange: [0, 1], outputRange: [`${a - (i % 2 ? 9 : -9)}deg`, `${a + (i % 2 ? 9 : -9)}deg`] }) }],
            }}
          >
            <LinearGradient colors={["transparent", `${color}55`, `${color}CC`, "transparent"]} locations={[0, 0.3, 0.5, 0.5]} style={{ flex: 1, borderRadius: 28 }} />
          </Animated.View>
        ))}
      </View>
      {/* flare */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.flare,
          {
            backgroundColor: color,
            left: winW / 2 - 160,
            top: winH * 0.45 - 160,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.3] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) }],
          },
        ]}
      />
      <LinearGradient colors={["transparent", "rgba(0,0,0,0.85)"]} style={[styles.crowd, { height: winH * 0.22 }]} pointerEvents="none" />

      <View style={styles.center} pointerEvents="none">
        {step === 0 && (
          <Animated.View style={[{ alignItems: "center" }, zoomStyle]}>
            <Text style={[styles.walkHint, { color }]}>WALKOUT</Text>
          </Animated.View>
        )}
        {step === 1 && (
          <Animated.View style={[{ alignItems: "center" }, zoomStyle]} testID="walkout-nation">
            {iso && !flagFailed ? (
              <Image source={{ uri: `https://flagcdn.com/w160/${iso}.png` }} style={styles.flag} resizeMode="contain" onError={() => setFlagFailed(true)} />
            ) : null}
            <Text style={styles.walkBig}>{card.nat || "—"}</Text>
            <Text style={styles.walkLabel}>NATION</Text>
          </Animated.View>
        )}
        {step === 2 && (
          <Animated.View style={[{ alignItems: "center" }, zoomStyle]} testID="walkout-position">
            <Text style={[styles.walkHuge, { color }]}>{pos}</Text>
            <Text style={styles.walkLabel}>POSITION</Text>
          </Animated.View>
        )}
        {step === 3 && (
          <Animated.View style={[{ alignItems: "center" }, zoomStyle]} testID="walkout-club">
            <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.crest}>
              <View style={[styles.crestInner, { borderColor: st.text }]}>
                <Text style={[styles.crestText, { color: st.text }]}>{initials(card.club)}</Text>
              </View>
            </LinearGradient>
            <Text style={styles.walkBig} numberOfLines={2}>{card.club || "Free agent"}</Text>
            <Text style={styles.walkLabel}>{(card.league || "CLUB").toUpperCase()}</Text>
          </Animated.View>
        )}
        {step >= 4 && (
          <View style={{ alignItems: "center" }} testID="walkout-final">
            <Animated.Text style={[styles.flashRating, { color, opacity: flash, transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.08] }) }] }]}>
              {ovr}
            </Animated.Text>
            <View style={[styles.finalRow, narrow && { gap: 4 }]}>
              <Animated.View
                testID="walkout-figure"
                style={{
                  opacity: walk.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
                  transform: [
                    { translateY: Animated.add(walk.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }), bob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] })) },
                    { scale: walk.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) },
                    { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ["-2deg", "2deg"] }) },
                  ],
                }}
              >
                <PlayerFigure card={card} kit={kit} height={figH} />
              </Animated.View>
              <Animated.View
                style={{
                  opacity: slide,
                  transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [winW * 0.6, 0] }) }, { scale: slide.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
                }}
              >
                <UTCard card={card} size="lg" width={narrow ? Math.min(150, winW * 0.42) : 170} />
              </Animated.View>
            </View>
            <Text style={styles.walkName}>{card.name}</Text>
            <Text style={styles.tapText}>Tap to continue</Text>
          </View>
        )}
      </View>
      {step < 4 && <Text style={styles.skip}>Tap to skip</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pivot: { position: "absolute", width: 0, height: 0 },
  flood: { position: "absolute", top: 30, width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  floodCore: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 30, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  flare: { position: "absolute", width: 320, height: 320, borderRadius: 160 },
  crowd: { position: "absolute", left: 0, right: 0, bottom: 0 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  walkHint: { fontSize: 30, fontWeight: "900", letterSpacing: 8 },
  walkBig: { fontSize: 34, fontWeight: "900", color: "#FFFFFF", textAlign: "center", letterSpacing: 1, marginTop: 10, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 8 },
  walkHuge: { fontSize: 96, fontWeight: "900", letterSpacing: 2, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 10 },
  walkLabel: { marginTop: 6, fontSize: 12, fontWeight: "900", letterSpacing: 4, color: "rgba(255,255,255,0.6)" },
  flag: { width: 160, height: 107, borderRadius: 6 },
  crest: { width: 130, height: 130, borderRadius: 65, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "rgba(255,255,255,0.7)" },
  crestInner: { width: 98, height: 98, borderRadius: 49, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  crestText: { fontSize: 34, fontWeight: "900", letterSpacing: 1 },
  head: { position: "absolute", borderWidth: 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#1C2942" },
  flashRating: { fontSize: 64, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 12 },
  finalRow: { flexDirection: "row", alignItems: "flex-end", gap: 16 },
  walkName: { marginTop: 12, fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  tapText: { marginTop: 10, fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.7)" },
  skip: { position: "absolute", bottom: 40, alignSelf: "center", fontSize: 12, fontWeight: "800", color: "rgba(255,255,255,0.5)" },
});
