import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing, Image, AccessibilityInfo, useWindowDimensions } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { faceTraits } from "../components/GeneratedFace";
import UTCard from "./UTCard";
import Figure, { figureMotion } from "./walkout/Figure";
import { CELEBRATIONS, celebrationFor, spotOf } from "./walkout/motion";
import { useNative, useLoop, Soft, Beams, Smoke, Crowd, Flames, Confetti, Burst, Tunnel, Flag, Letters, CountUp, Shine, PositionPitch } from "./walkout/Fx";
import { cardRating, RARITY_STYLE, styleKey, WALKOUT_STEPS, clubInitials, crestFontSize } from "./utCore";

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

const STEP = Object.fromEntries(WALKOUT_STEPS.map((s, i) => [s.key, i]));
const LAST = WALKOUT_STEPS.length - 1;
const WALK_MS = WALKOUT_STEPS[STEP.walk].ms;
const STRIDE_MS = 920; // two steps

const useVal = (v = 0) => useRef(new Animated.Value(v)).current;

/**
 * One beat of the build-up. It comes at the camera out of the dark, drifts a
 * little closer while it is read, and flies past as the next one arrives.
 */
function Beat({ on, from = 0, testID, children }) {
  const [there, setThere] = useState(on);
  const inn = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (on) {
      setThere(true);
      inn.setValue(0);
      out.setValue(0);
      drift.setValue(0);
      const a = Animated.parallel([
        Animated.spring(inn, { toValue: 1, friction: 7.5, tension: 46, useNativeDriver: useNative }),
        Animated.timing(drift, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: useNative }),
      ]);
      a.start();
      return () => a.stop();
    }
    if (!there) return undefined;
    const a = Animated.timing(out, { toValue: 1, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: useNative });
    a.start();
    const t = setTimeout(() => setThere(false), 300);
    return () => {
      a.stop();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  if (!on && !there) return null;
  return (
    <View style={styles.beat} pointerEvents="none">
      <Animated.View style={{ alignItems: "center", opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [1, 2.3] }) }] }}>
        <Animated.View
          testID={testID}
          style={{
            alignItems: "center",
            opacity: inn.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateX: inn.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
              { scale: Animated.multiply(inn.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] })) },
            ],
          }}
        >
          {children}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/**
 * The walkout of a big card. The floodlights come on one after another, a
 * flare goes up; his flag flies, his place on the pitch lights up, his club's
 * crest spins in; then he walks out of the tunnel, a shadow against the light
 * until he steps into it, the flames go up, he celebrates in his own way and
 * his card lands beside him. Tap moves on one beat; Skip goes to the card.
 */
export default function Walkout({ card, onDone, counter = null, logoUrl = null }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [flagFailed, setFlagFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [calm, setCalm] = useState(false); // the phone's "reduce motion" setting
  const showLogo = !!logoUrl && !logoFailed;
  const lights = useVal();
  const rise = useVal();
  const burst = useVal(1);
  const shake = useVal(1);
  const fire = useVal();
  const excited = useVal();
  const party = useVal();
  const crest = useVal();
  const walk = useVal(); // the way out of the tunnel, 0 → 1
  const walking = useVal(); // how much his legs go
  const joy = useVal();
  const hop = useVal();
  const reveal = useVal();
  const land = useVal();
  const stride = useLoop(STRIDE_MS);
  const breath = useLoop(620, { yoyo: true, easing: Easing.inOut(Easing.sin) });
  const glow = useLoop(1500, { yoyo: true, easing: Easing.inOut(Easing.sin) });

  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  const color = card.special === "inform" ? "#F4D27A" : st.colors[0];
  const kit = { shirt: st.colors[0], shorts: st.colors[1], socks: st.colors[0], boots: "#111418", trim: card.special ? st.text : st.colors[1] };
  const iso = nationIso(card.nat);
  const pos = String(card.roles || card.pos).split(",")[0].trim() || card.pos;
  const ovr = cardRating(card);
  const low = winH < 480; // a phone on its side
  const narrow = winW < 520;
  const figH = Math.min(winH * (low ? 0.6 : 0.5), narrow ? 290 : 380);
  const cardW = narrow ? Math.min(158, winW * 0.42) : low ? 132 : 184;
  const gap = narrow ? 0 : 26;
  const stage = step >= STEP.walk;
  const crestText = clubInitials(card.club);
  const crestSize = crestFontSize(crestText, CREST_INNER - CREST_BORDER * 2 - 8);
  const pose = useMemo(() => celebrationFor(card, faceTraits(card.pid || card.name).hash), [card]);
  const motion = useMemo(() => figureMotion({ step: stride, walk: walking, joy, breath }, pose), [stride, walking, joy, breath, pose]);

  useEffect(() => {
    let live = true;
    AccessibilityInfo?.isReduceMotionEnabled?.()
      ?.then?.((on) => live && setCalm(!!on))
      ?.catch?.(() => {});
    return () => {
      live = false;
    };
  }, []);

  const to = (v, toValue, duration, easing = Easing.out(Easing.quad), delay = 0) => Animated.timing(v, { toValue, duration, easing, delay, useNativeDriver: useNative });
  const boom = () => {
    burst.setValue(0);
    shake.setValue(0);
    to(burst, 1, 1300, Easing.out(Easing.quad)).start();
    to(shake, 1, 620, Easing.linear).start();
  };

  useEffect(() => {
    const running = [];
    const timers = [];
    const run = (...list) => list.forEach((a) => (running.push(a), a.start()));
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const key = WALKOUT_STEPS[step]?.key;
    if (key === "intro") {
      lights.setValue(0);
      rise.setValue(0);
      run(to(lights, 1, 1150, Easing.linear), to(rise, 1, 620, Easing.in(Easing.quad), 720), to(excited, 0.45, 1200));
      later(boom, 1340);
      run(Animated.sequence([to(fire, 1, 260, undefined, 1340), to(fire, 0, 700, Easing.in(Easing.quad), 420)]));
    } else {
      lights.setValue(1);
      rise.setValue(1);
    }
    if (key === "club") {
      crest.setValue(0);
      run(Animated.spring(crest, { toValue: 1, friction: 6, tension: 22, useNativeDriver: useNative }));
    }
    if (key === "walk") {
      walk.setValue(0);
      reveal.setValue(0);
      joy.setValue(0);
      walking.setValue(1);
      // Out at his own pace, slowing into the light
      run(to(walk, 1, WALK_MS, Easing.bezier(0.3, 0.1, 0.35, 1)), to(excited, 1, WALK_MS), to(walking, 0, 420, Easing.inOut(Easing.quad), WALK_MS - 430));
      later(() => run(to(fire, 1, 240)), WALK_MS * 0.62);
    }
    if (key === "card") {
      // (also when Skip came straight here: whatever is left of the walk goes by quickly)
      run(to(walk, 1, 340), to(walking, 0, 260), to(excited, 1, 300), to(party, 1, 700, undefined, 500));
      run(Animated.spring(joy, { toValue: 1, friction: 6.5, tension: 60, delay: 180, useNativeDriver: useNative }));
      const hops = CELEBRATIONS[pose].hops;
      if (hops)
        run(
          Animated.sequence([
            Animated.delay(200),
            ...Array.from({ length: hops * 2 }, (_, i) => to(hop, i % 2 ? 0 : 1 - (i / 2) * 0.35, 230, i % 2 ? Easing.in(Easing.quad) : Easing.out(Easing.quad))),
          ]),
        );
      reveal.setValue(0);
      land.setValue(0);
      run(Animated.spring(reveal, { toValue: 1, friction: 7.5, tension: 30, delay: 420, useNativeDriver: useNative }), to(land, 1, 500, undefined, 700));
      later(boom, 760);
      run(Animated.sequence([to(fire, 1, 200), to(fire, 0.55, 900, undefined, 1500)]));
    }
    const ms = WALKOUT_STEPS[step]?.ms;
    if (ms) later(() => setStep((s) => Math.min(LAST, s + 1)), ms);
    return () => {
      timers.forEach(clearTimeout);
      running.forEach((a) => a.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const advance = () => (step < LAST ? setStep(step + 1) : onDone());
  const skip = () => (step < LAST ? setStep(LAST) : onDone());

  const jolt = calm ? 0 : 1;
  const shaken = [0, 0.1, 0.22, 0.36, 0.52, 0.7, 1];
  const horizon = winH * 0.45;
  const reach = Math.min(winW, winH) * 0.44;
  // He starts in the middle of the stage and makes room as the card lands
  const centreShift = (cardW + gap) / 2;
  const figW = figH * 0.5;

  return (
    <TouchableOpacity testID="walkout" activeOpacity={1} style={StyleSheet.absoluteFill} onPress={advance}>
      <LinearGradient colors={["#04070F", "#0A1122", "#020308"]} style={StyleSheet.absoluteFill} />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: shake.interpolate({ inputRange: shaken, outputRange: [0, 9, -8, 6, -4, 2, 0].map((v) => v * jolt) }) },
              { translateY: shake.interpolate({ inputRange: shaken, outputRange: [0, -6, 7, -4, 3, -1, 0].map((v) => v * jolt) }) },
            ],
          },
        ]}
      >
        {/* the glow over the pitch, breathing with the crowd */}
        <Animated.View style={{ position: "absolute", left: winW / 2 - reach * 1.7, top: horizon - reach * 1.7, opacity: Animated.multiply(lights, glow.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.36] })), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.12] }) }] }}>
          <Soft size={reach * 3.4} color={color} id="wgl" />
        </Animated.View>
        <Beams w={winW} h={winH} color={color} lights={lights} />
        <Smoke w={winW} h={winH} color={color} lights={lights} />
        {stage ? <Tunnel w={winW} h={winH} color={color} v={walk} /> : null}
        <Flames w={winW} h={winH} fire={fire} base={low ? 30 : 60} />

        {/* the flare goes up from the pitch, trailing light, and bursts */}
        {step === 0 ? (
          <Animated.View
            style={{
              position: "absolute",
              left: winW / 2 - 36,
              top: horizon - 36,
              opacity: Animated.multiply(rise.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 1, 1] }), burst.interpolate({ inputRange: [0, 0.05, 0.98, 1], outputRange: [1, 0, 0, 1] })),
              transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [winH * 0.5, 0] }) }],
            }}
          >
            <Soft size={72} color="#FFFFFF" id="wfr" mid={0.7} />
            <LinearGradient colors={["#FFFFFFCC", `${color}66`, "transparent"]} style={styles.trail} />
          </Animated.View>
        ) : null}
        <Burst v={burst} x={winW / 2} y={horizon} reach={reach} color={color} />

        <Beat on={step === STEP.intro}>
          <View style={{ marginTop: winH * 0.34 }}>
            <Letters text={(st.label || "").toUpperCase()} style={[styles.walkHint, { color }]} delay={1350} />
          </View>
        </Beat>
        <Beat on={step === STEP.nation} from={-winW * 0.6} testID="walkout-nation">
          {iso && !flagFailed ? <Flag uri={`https://flagcdn.com/w320/${iso}.png`} width={low ? 168 : 222} height={low ? 112 : 148} onError={() => setFlagFailed(true)} /> : null}
          <Letters text={card.nat || "—"} style={styles.walkBig} delay={260} />
          <Text asWritten style={styles.walkLabel}>NATION</Text>
        </Beat>
        <Beat on={step === STEP.position} testID="walkout-position">
          <PositionPitch width={Math.min(winW * 0.82, low ? 260 : 340)} spot={spotOf(pos)} color={color} />
          <Letters text={pos} style={[styles.walkHuge, low && styles.walkHugeLow, { color }]} delay={200} />
          <Text asWritten style={styles.walkLabel}>POSITION</Text>
        </Beat>
        <Beat on={step === STEP.club} from={winW * 0.6} testID="walkout-club">
          <Animated.View style={{ transform: [{ perspective: 700 }, { rotateY: crest.interpolate({ inputRange: [0, 1], outputRange: ["900deg", "0deg"] }) }] }}>
            <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.crest}>
              <View style={[styles.crestInner, { borderColor: st.text }, showLogo && styles.crestLogoWrap]}>
                {showLogo ? (
                  <Image testID="walkout-crest-logo" source={{ uri: logoUrl }} style={styles.crestLogo} resizeMode="contain" onError={() => setLogoFailed(true)} />
                ) : (
                  <Text asWritten
                    testID="walkout-crest-text"
                    style={[styles.crestText, { color: st.text, fontSize: crestSize, letterSpacing: crestSize * 0.03 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.5}
                  >
                    {crestText}
                  </Text>
                )}
              </View>
              <Shine width={130} height={130} radius={65} every={1500} />
            </LinearGradient>
          </Animated.View>
          <Letters text={card.club || "Free agent"} style={styles.walkBig} delay={300} />
          <Text asWritten style={styles.walkLabel}>{(card.league || "CLUB").toUpperCase()}</Text>
        </Beat>

        {stage && (
          <View style={styles.beat}>
            <View style={{ alignItems: "center", marginTop: low ? 14 : 0 }} testID="walkout-final">
              <Animated.View style={{ height: low ? 46 : 76, justifyContent: "flex-end", opacity: land, transform: [{ scale: Animated.multiply(land.interpolate({ inputRange: [0, 0.6, 1], outputRange: [2.4, 0.94, 1] }), glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] })) }] }}>
                {step === LAST ? <CountUp to={ovr} style={[styles.flashRating, low && styles.flashRatingLow, { color }]} /> : null}
              </Animated.View>
              <View style={[styles.finalRow, { gap }]}>
                <Animated.View
                  testID="walkout-figure"
                  style={{
                    width: figW,
                    height: figH,
                    opacity: walk.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 1, 1] }),
                    transform: [
                      { translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [centreShift, 0] }) },
                      { translateY: Animated.add(walk.interpolate({ inputRange: [0, 1], outputRange: [-figH * 0.1, 0] }), hop.interpolate({ inputRange: [0, 1], outputRange: [0, -figH * 0.12] })) },
                      { scale: walk.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0.24, 0.42, 0.74, 1] }) },
                    ],
                  }}
                >
                  {/* the light he stands in, and his shadow in it */}
                  <Animated.View style={{ position: "absolute", left: figW / 2 - figH * 0.42, top: figH * 0.9, opacity: walk.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.4, 0.8] }) }}>
                    <Soft size={figH * 0.84} height={figH * 0.17} color={color} id="wft" mid={0.5} />
                  </Animated.View>
                  <Animated.View style={{ position: "absolute", left: figW / 2 - figH * 0.2, top: figH * 0.945, transform: [{ scale: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) }] }}>
                    <Soft size={figH * 0.4} height={figH * 0.06} color="#000000" id="wsd" mid={0.8} />
                  </Animated.View>
                  <Figure card={card} kit={kit} height={figH} rim={color} m={motion} />
                  {/* against the light he is only a shadow, until he steps out of the tunnel */}
                  {step === STEP.walk ? (
                    <Animated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { opacity: walk.interpolate({ inputRange: [0, 0.6, 0.86, 1], outputRange: [1, 1, 0, 0] }) }]}>
                      <Figure card={card} kit={kit} height={figH} rim={color} m={motion} silhouette />
                    </Animated.View>
                  ) : null}
                </Animated.View>
                <Animated.View
                  testID="walkout-card"
                  style={{
                    opacity: reveal.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1] }),
                    transform: [
                      { perspective: 900 },
                      { translateY: Animated.add(reveal.interpolate({ inputRange: [0, 1], outputRange: [-winH * 0.6, 0] }), Animated.multiply(land, glow.interpolate({ inputRange: [0, 1], outputRange: [3, -4] }))) },
                      { rotateY: reveal.interpolate({ inputRange: [0, 1], outputRange: ["-720deg", "0deg"] }) },
                      { rotateZ: reveal.interpolate({ inputRange: [0, 1], outputRange: ["-14deg", "3deg"] }) },
                      { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) },
                    ],
                  }}
                >
                  <UTCard card={card} size="lg" width={cardW} />
                  {step === LAST ? <Shine width={cardW} height={cardW * 1.42} radius={12} every={3200} /> : null}
                </Animated.View>
              </View>
              <View style={{ minHeight: low ? 28 : 42, marginTop: low ? 4 : 12 }}>{step === LAST ? <Letters text={card.name} style={[styles.walkName, low && { fontSize: 18 }]} delay={760} /> : null}</View>
              <Animated.Text asWritten style={[styles.tapText, low && { marginTop: 2 }, { opacity: land }]}>Tap to continue</Animated.Text>
            </View>
          </View>
        )}
        {step === LAST ? <Confetti w={winW} h={winH} on={party} colors={[color, "#FFFFFF", st.colors[1], color]} count={card.special && card.special !== "inform" ? 44 : 30} /> : null}
        <Crowd w={winW} h={winH} lights={lights} excited={excited} />
      </Animated.View>
      {counter ? (
        <View style={[styles.counter, { top: insets.top + 14 }]} pointerEvents="none" testID="walkout-counter">
          <Text asWritten style={styles.skipText}>WALKOUT {counter}</Text>
        </View>
      ) : null}
      <TouchableOpacity testID="walkout-skip" onPress={skip} style={[styles.skipBtn, { top: insets.top + 14 }]} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text asWritten style={styles.skipText}>{step < LAST ? "SKIP ›" : "CONTINUE ›"}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = trackStyles({
  beat: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  trail: { position: "absolute", left: 32, top: 40, width: 8, height: 170, borderRadius: 4 },
  walkHint: { fontSize: 19, fontWeight: "900", letterSpacing: 5 },
  walkBig: { fontSize: 34, fontWeight: "900", color: "#FFFFFF", textAlign: "center", letterSpacing: 1, marginTop: 10, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 8 },
  walkHuge: { fontSize: 96, lineHeight: 108, fontWeight: "900", letterSpacing: 2, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 10 },
  walkHugeLow: { fontSize: 60, lineHeight: 68 },
  walkLabel: { marginTop: 6, fontSize: 12, fontWeight: "900", letterSpacing: 4, color: "rgba(255,255,255,0.6)" },
  crest: { width: 130, height: 130, borderRadius: 65, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "rgba(255,255,255,0.7)" },
  crestInner: { width: CREST_INNER, height: CREST_INNER, borderRadius: CREST_INNER / 2, borderWidth: CREST_BORDER, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  crestText: { fontWeight: "900", textAlign: "center", includeFontPadding: false },
  crestLogoWrap: { backgroundColor: "#FFFFFF" },
  crestLogo: { width: CREST_INNER - 22, height: CREST_INNER - 22 },
  flashRating: { fontSize: 64, lineHeight: 72, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 12 },
  flashRatingLow: { fontSize: 38, lineHeight: 44 },
  finalRow: { flexDirection: "row", alignItems: "center" },
  walkName: { fontSize: 24, fontWeight: "900", color: "#FFFFFF" },
  tapText: { marginTop: 8, fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.7)" },
  skipBtn: { position: "absolute", top: 18, right: 18, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", backgroundColor: "rgba(0,0,0,0.45)" },
  skipText: { fontSize: 12, fontWeight: "900", letterSpacing: 2, color: "#FFFFFF" },
  counter: { position: "absolute", left: 18, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.45)" },
});
