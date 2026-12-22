import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing, Image, Platform, useWindowDimensions } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Rect, Ellipse, Circle, G, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { FaceHead, faceTraits } from "../components/GeneratedFace";
import UTCard from "./UTCard";
import { cardRating, RARITY_STYLE, styleKey, WALKOUT_STEPS, clubInitials, crestFontSize } from "./utCore";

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

// Club crest: at most 3 initials (clubInitials), sized to fit the inner circle on one line
const CREST_INNER = 98;
const CREST_BORDER = 2;

// The generated face's head (100×100 space) is scaled onto the body's neck
const HEAD_SCALE = 0.64;
const HEAD_TRANSFORM = `translate(${60 - 50 * HEAD_SCALE} ${33 - 42 * HEAD_SCALE}) scale(${HEAD_SCALE})`;
const SHADOW = "#04060B";

/**
 * Full-body kit figure drawn as ONE svg: the generated face's head sits on a
 * neck under the shirt collar (no avatar circle or background). With
 * `silhouette` everything is drawn dark, for the backlit tunnel walk.
 */
export function PlayerFigure({ card, kit, height = 260, silhouette = false, rim = "#FFFFFF" }) {
  const w = height * 0.5;
  const seed = card.pid || card.name;
  const skin = silhouette ? SHADOW : faceTraits(seed).skin;
  const c = (col) => (silhouette ? SHADOW : col);
  const num = String(((faceTraits(seed).hash >>> 20) % 23) + 1);
  return (
    <Svg width={w} height={height} viewBox="0 0 120 240">
      {!silhouette && (
        <Defs>
          <SvgGradient id="woShade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" stopOpacity="0.28" />
            <Stop offset="0.45" stopColor="#000000" stopOpacity="0" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0.32" />
          </SvgGradient>
        </Defs>
      )}
      {!silhouette && <Ellipse cx="60" cy="234" rx="38" ry="5" fill="rgba(0,0,0,0.45)" />}
      {/* legs */}
      <Rect x="40" y="146" width="15" height="52" rx="6" fill={skin} />
      <Rect x="65" y="146" width="15" height="52" rx="6" fill={skin} />
      {/* socks */}
      <Rect x="39" y="186" width="17" height="38" rx="5" fill={c(kit.socks)} />
      <Rect x="64" y="186" width="17" height="38" rx="5" fill={c(kit.socks)} />
      {!silhouette && <Rect x="39" y="190" width="17" height="4" fill="rgba(255,255,255,0.35)" />}
      {!silhouette && <Rect x="64" y="190" width="17" height="4" fill="rgba(255,255,255,0.35)" />}
      {/* boots */}
      <Path d="M36 222 L57 222 L58 232 L32 232 Q31 225 36 222 Z" fill={c(kit.boots)} />
      <Path d="M63 222 L84 222 Q89 225 88 232 L62 232 Z" fill={c(kit.boots)} />
      {/* arms */}
      <Rect x="16" y="86" width="13" height="54" rx="6" fill={skin} />
      <Rect x="91" y="86" width="13" height="54" rx="6" fill={skin} />
      <Circle cx="22.5" cy="142" r="6.5" fill={skin} />
      <Circle cx="97.5" cy="142" r="6.5" fill={skin} />
      {/* neck: runs under the collar so the head joins the body */}
      <Path d="M52.5 38 L67.5 38 L68 60 Q60 64 52 60 Z" fill={skin} />
      {!silhouette && <Path d="M53 50 Q60 55 67 50 L67.5 56 Q60 60 52.5 56 Z" fill="rgba(0,0,0,0.16)" />}
      {/* shorts */}
      <Path d="M34 126 L86 126 L90 162 L64 164 L60 150 L56 164 L30 162 Z" fill={c(kit.shorts)} />
      {/* shirt + sleeves */}
      <Path
        d="M44 56 Q60 64 76 56 L98 66 L108 96 L92 102 L88 90 L88 132 L32 132 L32 90 L28 102 L12 96 L22 66 Z"
        fill={c(kit.shirt)}
        stroke={rim}
        strokeOpacity={silhouette ? 0.9 : 0.35}
        strokeWidth={silhouette ? 1.6 : 1}
      />
      {!silhouette && (
        <G>
          <Path d="M44 56 Q60 64 76 56 L98 66 L108 96 L92 102 L88 90 L88 132 L32 132 L32 90 L28 102 L12 96 L22 66 Z" fill="url(#woShade)" />
          <Path d="M50 57 Q60 66 70 57" fill="none" stroke={kit.trim} strokeWidth="3" />
          <Path d="M32 128 L88 128" stroke={kit.trim} strokeWidth="3" />
          <Path d="M22 66 L12 96 M98 66 L108 96" stroke={kit.trim} strokeWidth="2" opacity="0.7" />
          <Circle cx="74" cy="80" r="5" fill={kit.trim} opacity="0.9" />
          <Path d="M44 80 L50 80" stroke={kit.trim} strokeWidth="2" opacity="0.7" />
          <Path d="M66 148 L70 160" stroke="rgba(0,0,0,0.12)" strokeWidth="1.5" />
        </G>
      )}
      {/* shorts number */}
      {!silhouette && <SvgNumber value={num} color={kit.shirt} />}
      {/* head */}
      {silhouette ? (
        <SilhouetteHead seed={seed} />
      ) : (
        <FaceHead seed={seed} transform={HEAD_TRANSFORM} />
      )}
    </Svg>
  );
}

/**
 * The backlit head: exactly the outline FaceHead draws (head, ears, hair) in
 * solid shadow, with no rim stroke. It used to be a stroked ellipse, which
 * left a visible ring around the real head while the silhouette faded out.
 */
function SilhouetteHead({ seed }) {
  const { hairStyle } = faceTraits(seed);
  const HAIR = {
    0: "M30 38 Q32 18 50 18 Q68 18 70 38 Q66 28 50 27 Q34 28 30 38 Z",
    1: "M29 40 Q28 15 50 15 Q72 15 71 40 Q68 26 50 25 Q32 26 29 40 Z",
    2: "M29 40 Q27 14 52 11 Q76 14 71 40 Q66 22 54 24 Q44 20 29 40 Z",
    3: "M28 36 Q30 14 50 14 Q70 14 72 36 Q60 26 50 26 Q40 26 28 36 Z",
  };
  return (
    <G transform={HEAD_TRANSFORM}>
      {hairStyle === 3 && <Circle cx="50" cy="38" r="27" fill={SHADOW} />}
      <Ellipse cx="50" cy="42" rx="20" ry="23" fill={SHADOW} />
      <Ellipse cx="30" cy="44" rx="3.5" ry="5" fill={SHADOW} />
      <Ellipse cx="70" cy="44" rx="3.5" ry="5" fill={SHADOW} />
      {HAIR[hairStyle] ? <Path d={HAIR[hairStyle]} fill={SHADOW} /> : null}
    </G>
  );
}

// Tiny shorts number built from strokes (Text in SVG renders inconsistently on web/native)
const DIGITS = {
  0: "M0 0 H4 V7 H0 Z", 1: "M2 0 V7", 2: "M0 0 H4 V3.5 H0 V7 H4", 3: "M0 0 H4 V7 H0 M0 3.5 H4", 4: "M0 0 V3.5 H4 M4 0 V7",
  5: "M4 0 H0 V3.5 H4 V7 H0", 6: "M4 0 H0 V7 H4 V3.5 H0", 7: "M0 0 H4 V7", 8: "M0 0 H4 V7 H0 Z M0 3.5 H4", 9: "M4 3.5 H0 V0 H4 V7 H0",
};
function SvgNumber({ value, color }) {
  return (
    <G>
      {String(value).split("").map((d, i, all) => (
        <Path key={i} d={DIGITS[d]} transform={`translate(${40 + i * 6 - (all.length - 1) * 1} 142)`} fill="none" stroke={color} strokeWidth="1.4" opacity="0.9" />
      ))}
    </G>
  );
}

const STEP = Object.fromEntries(WALKOUT_STEPS.map((s, i) => [s.key, i]));
const LAST = WALKOUT_STEPS.length - 1;
const SPARKS = Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2);

/**
 * EA FC-style walkout: a dark stadium, light beams and a flare in the rarity
 * colour, then the nation flag → position → club crest beats, then the
 * player walks out of the tunnel (backlit silhouette that steps into the
 * light) and his card lands beside him. Tap moves on one beat; Skip jumps to
 * the card.
 */
export default function Walkout({ card, onDone, counter = null, logoUrl = null }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [flagFailed, setFlagFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = !!logoUrl && !logoFailed;
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const lights = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(0)).current;
  const walk = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;

  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  const color = card.special === "inform" ? "#F4D27A" : st.colors[0];
  const kit = { shirt: st.colors[0], shorts: st.colors[1], socks: st.colors[0], boots: "#111418", trim: card.special ? st.text : st.colors[1] };
  const iso = nationIso(card.nat);
  const pos = String(card.roles || card.pos).split(",")[0].trim() || card.pos;
  const ovr = cardRating(card);
  const narrow = winW < 520;
  const figH = Math.min(winH * 0.5, narrow ? 260 : 330);
  const cardW = narrow ? Math.min(150, winW * 0.42) : 170;
  const gap = narrow ? 6 : 18;
  const stage = step >= STEP.walk;
  const crest = clubInitials(card.club);
  const crestSize = crestFontSize(crest, CREST_INNER - CREST_BORDER * 2 - 8);

  // Ambient: beams sweep, floodlights pulse; the stage starts dark and lights up
  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);
    const loops = [
      Animated.loop(
        Animated.sequence([
          Animated.timing(sweep, { toValue: 1, duration: 2600, easing: ease, useNativeDriver: useNative }),
          Animated.timing(sweep, { toValue: 0, duration: 2600, easing: ease, useNativeDriver: useNative }),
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

  const fireBurst = () => {
    burst.setValue(0);
    Animated.timing(burst, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: useNative }).start();
  };

  useEffect(() => {
    const running = [];
    const run = (a) => {
      running.push(a);
      a.start();
      return a;
    };
    let timer = null;
    const key = WALKOUT_STEPS[step]?.key;
    if (key === "intro") {
      lights.setValue(0);
      rise.setValue(0);
      run(
        Animated.sequence([
          Animated.timing(lights, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: useNative }),
          Animated.timing(rise, { toValue: 1, duration: 550, easing: Easing.in(Easing.quad), useNativeDriver: useNative }),
        ]),
      );
      timer = setTimeout(fireBurst, 1250);
    } else {
      lights.setValue(1);
      rise.setValue(1);
    }
    if (step < STEP.walk) {
      beat.setValue(0);
      run(Animated.spring(beat, { toValue: 1, friction: 7, tension: 50, useNativeDriver: useNative }));
    }
    if (key === "walk") {
      walk.setValue(0);
      reveal.setValue(0);
      run(Animated.timing(walk, { toValue: 1, duration: 2000, easing: Easing.inOut(Easing.quad), useNativeDriver: useNative }));
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(bob, { toValue: 1, duration: 250, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
            Animated.timing(bob, { toValue: 0, duration: 250, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
          ]),
          { iterations: 4 },
        ),
      );
    }
    if (key === "card") {
      // Finish the walk quickly (also when Skip jumped straight here), then land the card
      run(
        Animated.parallel([
          Animated.timing(walk, { toValue: 1, duration: 300, useNativeDriver: useNative }),
          Animated.timing(bob, { toValue: 0, duration: 150, useNativeDriver: useNative }),
          Animated.sequence([Animated.delay(200), Animated.spring(reveal, { toValue: 1, friction: 8, tension: 50, useNativeDriver: useNative })]),
        ]),
      );
      timer = setTimeout(fireBurst, 380);
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(flash, { toValue: 1, duration: 320, useNativeDriver: useNative }),
            Animated.timing(flash, { toValue: 0.35, duration: 520, useNativeDriver: useNative }),
          ]),
        ),
      );
    }
    const ms = WALKOUT_STEPS[step]?.ms;
    const next = ms ? setTimeout(() => setStep((s) => Math.min(LAST, s + 1)), ms) : null;
    return () => {
      clearTimeout(timer);
      clearTimeout(next);
      running.forEach((a) => a.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const advance = () => (step < LAST ? setStep(step + 1) : onDone());
  const skip = () => (step < LAST ? setStep(LAST) : onDone());

  const beatStyle = {
    opacity: beat.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
    transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [2.6, 1] }) }],
  };
  const beamLen = Math.max(winH, winW) * 1.1;
  const beams = [-40, -22, -8, 8, 22, 40];
  const spark = Math.min(winW, winH) * 0.42;
  // Figure starts centred in the stage row, then slides left as the card lands
  const centreShift = (cardW + gap) / 2;

  return (
    <TouchableOpacity testID="walkout" activeOpacity={1} style={StyleSheet.absoluteFill} onPress={advance}>
      <LinearGradient colors={["#000000", "#050914", "#010204"]} style={StyleSheet.absoluteFill} />
      {/* stage lights come up out of the dark */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: lights }]} pointerEvents="none">
        {[0.12, 0.88].map((x) => (
          <Animated.View key={x} style={[styles.flood, { left: winW * x - 40, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.95] }) }]}>
            <View style={[styles.floodCore, { shadowColor: color }]} />
          </Animated.View>
        ))}
        <View style={[styles.pivot, { left: winW / 2, top: winH * 0.92 }]}>
          {beams.map((a, i) => (
            <Animated.View
              key={a}
              style={{
                position: "absolute",
                left: -26,
                top: -beamLen,
                width: 52,
                height: beamLen * 2,
                opacity: stage ? 0.5 : 0.85,
                transform: [{ rotate: sweep.interpolate({ inputRange: [0, 1], outputRange: [`${a - (i % 2 ? 10 : -10)}deg`, `${a + (i % 2 ? 10 : -10)}deg`] }) }],
              }}
            >
              <LinearGradient colors={["transparent", `${color}44`, `${color}DD`, "transparent"]} locations={[0, 0.3, 0.5, 0.5]} style={{ flex: 1, borderRadius: 26 }} />
            </Animated.View>
          ))}
        </View>
        <Animated.View
          style={[
            styles.glow,
            {
              backgroundColor: color,
              left: winW / 2 - 170,
              top: winH * 0.45 - 170,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.26] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) }],
            },
          ]}
        />
      </Animated.View>
      {/* the flare: a ball of light rises from the tunnel and bursts */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.flareBall,
          {
            left: winW / 2 - 22,
            top: winH * 0.45 - 22,
            backgroundColor: "#FFFFFF",
            shadowColor: color,
            opacity: step === 0 ? Animated.multiply(rise.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 1] }), burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [1, 0, 0] })) : 0,
            transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [winH * 0.45, 0] }) }],
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.streak,
          {
            top: winH * 0.45 - 2,
            left: winW * 0.05,
            width: winW * 0.9,
            shadowColor: color,
            opacity: burst.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 0] }),
            transform: [{ scaleX: burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.05, 1, 1.2] }) }],
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.burstRing,
          {
            borderColor: color,
            left: winW / 2 - 60,
            top: winH * 0.45 - 60,
            opacity: burst.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.9, 0] }),
            transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.2, 4] }) }],
          },
        ]}
      />
      {SPARKS.map((a, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            styles.spark,
            {
              backgroundColor: i % 3 ? color : "#FFFFFF",
              left: winW / 2 - 3,
              top: winH * 0.45 - 3,
              opacity: burst.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 0.6, 0] }),
              transform: [
                { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * spark * (0.7 + (i % 4) * 0.12)] }) },
                { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * spark * (0.7 + (i % 4) * 0.12) + spark * 0.25] }) },
              ],
            },
          ]}
        />
      ))}
      <LinearGradient colors={["transparent", "rgba(0,0,0,0.88)"]} style={[styles.crowd, { height: winH * 0.24 }]} pointerEvents="none" />

      <View style={styles.center} pointerEvents="none">
        {step === STEP.intro && (
          <Animated.View style={[{ alignItems: "center", marginTop: winH * 0.3 }, beatStyle]}>
            <Text style={[styles.walkHint, { color }]}>{(st.label || "").toUpperCase()}</Text>
          </Animated.View>
        )}
        {step === STEP.nation && (
          <Animated.View style={[{ alignItems: "center" }, beatStyle]} testID="walkout-nation">
            {iso && !flagFailed ? (
              <View style={[styles.flagWrap, { shadowColor: color }]}>
                <Image source={{ uri: `https://flagcdn.com/w320/${iso}.png` }} style={styles.flag} resizeMode="cover" onError={() => setFlagFailed(true)} />
              </View>
            ) : null}
            <Text style={styles.walkBig}>{card.nat || "—"}</Text>
            <Text style={styles.walkLabel}>NATION</Text>
          </Animated.View>
        )}
        {step === STEP.position && (
          <Animated.View style={[{ alignItems: "center" }, beatStyle]} testID="walkout-position">
            <Text style={[styles.walkHuge, { color }]}>{pos}</Text>
            <Text style={styles.walkLabel}>POSITION</Text>
          </Animated.View>
        )}
        {step === STEP.club && (
          <Animated.View style={[{ alignItems: "center" }, beatStyle]} testID="walkout-club">
            <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.crest}>
              <View style={[styles.crestInner, { borderColor: st.text }, showLogo && styles.crestLogoWrap]}>
                {showLogo ? (
                  <Image testID="walkout-crest-logo" source={{ uri: logoUrl }} style={styles.crestLogo} resizeMode="contain" onError={() => setLogoFailed(true)} />
                ) : (
                <Text
                  testID="walkout-crest-text"
                  style={[styles.crestText, { color: st.text, fontSize: crestSize, letterSpacing: crestSize * 0.03 }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.5}
                >
                  {crest}
                </Text>
                )}
              </View>
            </LinearGradient>
            <Text style={styles.walkBig} numberOfLines={2}>{card.club || "Free agent"}</Text>
            <Text style={styles.walkLabel}>{(card.league || "CLUB").toUpperCase()}</Text>
          </Animated.View>
        )}
        {stage && (
          <View style={{ alignItems: "center" }} testID="walkout-final">
            <Animated.Text
              style={[
                styles.flashRating,
                { color, opacity: Animated.multiply(reveal, flash), transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }] },
              ]}
            >
              {ovr}
            </Animated.Text>
            <View style={[styles.finalRow, { gap }]}>
              <Animated.View
                testID="walkout-figure"
                style={{
                  opacity: walk.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1] }),
                  transform: [
                    { translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [centreShift, 0] }) },
                    { translateY: Animated.add(walk.interpolate({ inputRange: [0, 1], outputRange: [-figH * 0.22, 0] }), bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] })) },
                    { scale: walk.interpolate({ inputRange: [0, 1], outputRange: [0.32, 1] }) },
                    { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ["-1.5deg", "1.5deg"] }) },
                  ],
                }}
              >
                {/* tunnel light behind him */}
                <Animated.View
                  style={[
                    styles.tunnel,
                    { width: figH * 0.42, height: figH * 0.95, left: figH * 0.04, top: figH * 0.02, opacity: walk.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.95, 0.5, 0] }) },
                  ]}
                >
                  <LinearGradient colors={["#FFFFFF", `${color}AA`, "transparent"]} style={{ flex: 1, borderRadius: figH * 0.2 }} />
                </Animated.View>
                <PlayerFigure card={card} kit={kit} height={figH} rim={color} />
                {/* backlit silhouette fades as he steps into the light */}
                <Animated.View style={[StyleSheet.absoluteFill, { opacity: walk.interpolate({ inputRange: [0, 0.55, 0.9], outputRange: [1, 0.6, 0] }) }]}>
                  <PlayerFigure card={card} kit={kit} height={figH} rim={color} silhouette />
                </Animated.View>
              </Animated.View>
              <Animated.View
                testID="walkout-card"
                style={{
                  opacity: reveal,
                  transform: [{ translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [winW * 0.5, 0] }) }, { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
                }}
              >
                <UTCard card={card} size="lg" width={cardW} />
              </Animated.View>
            </View>
            <Animated.Text style={[styles.walkName, { opacity: reveal }]}>{card.name}</Animated.Text>
            <Animated.Text style={[styles.tapText, { opacity: reveal }]}>Tap to continue</Animated.Text>
          </View>
        )}
      </View>
      {counter ? (
        <View style={[styles.counter, { top: insets.top + 14 }]} pointerEvents="none" testID="walkout-counter">
          <Text style={styles.skipText}>WALKOUT {counter}</Text>
        </View>
      ) : null}
      <TouchableOpacity testID="walkout-skip" onPress={skip} style={[styles.skipBtn, { top: insets.top + 14 }]} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={styles.skipText}>{step < LAST ? "SKIP ›" : "CONTINUE ›"}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = trackStyles({
  pivot: { position: "absolute", width: 0, height: 0 },
  flood: { position: "absolute", top: 30, width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  floodCore: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 30, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  glow: { position: "absolute", width: 340, height: 340, borderRadius: 170 },
  flareBall: { position: "absolute", width: 44, height: 44, borderRadius: 22, shadowOpacity: 1, shadowRadius: 28, shadowOffset: { width: 0, height: 0 }, elevation: 16 },
  streak: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 14, shadowOffset: { width: 0, height: 0 } },
  burstRing: { position: "absolute", width: 120, height: 120, borderRadius: 60, borderWidth: 3 },
  spark: { position: "absolute", width: 6, height: 6, borderRadius: 3 },
  crowd: { position: "absolute", left: 0, right: 0, bottom: 0 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  walkHint: { fontSize: 14, fontWeight: "900", letterSpacing: 6, opacity: 0.85 },
  walkBig: { fontSize: 34, fontWeight: "900", color: "#FFFFFF", textAlign: "center", letterSpacing: 1, marginTop: 12, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 8 },
  walkHuge: { fontSize: 104, fontWeight: "900", letterSpacing: 2, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 10 },
  walkLabel: { marginTop: 6, fontSize: 12, fontWeight: "900", letterSpacing: 4, color: "rgba(255,255,255,0.6)" },
  flagWrap: { borderRadius: 8, overflow: "hidden", shadowOpacity: 0.9, shadowRadius: 24, shadowOffset: { width: 0, height: 0 }, elevation: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.4)" },
  flag: { width: 200, height: 133 },
  crest: { width: 130, height: 130, borderRadius: 65, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "rgba(255,255,255,0.7)" },
  crestInner: { width: CREST_INNER, height: CREST_INNER, borderRadius: CREST_INNER / 2, borderWidth: CREST_BORDER, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  crestText: { fontWeight: "900", textAlign: "center", includeFontPadding: false },
  crestLogoWrap: { backgroundColor: "#FFFFFF" },
  crestLogo: { width: CREST_INNER - 22, height: CREST_INNER - 22 },
  tunnel: { position: "absolute" },
  flashRating: { fontSize: 64, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 12 },
  finalRow: { flexDirection: "row", alignItems: "flex-end" },
  walkName: { marginTop: 12, fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  tapText: { marginTop: 10, fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.7)" },
  skipBtn: { position: "absolute", top: 18, right: 18, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", backgroundColor: "rgba(0,0,0,0.45)" },
  skipText: { fontSize: 12, fontWeight: "900", letterSpacing: 2, color: "#FFFFFF" },
  counter: { position: "absolute", left: 18, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.45)" },
});
