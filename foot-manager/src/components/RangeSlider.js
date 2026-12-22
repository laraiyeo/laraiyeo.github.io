/**
 * RangeSlider.js — a two-thumb slider over a fixed number of steps.
 *
 * No slider library ships with the app, so this is a small PanResponder one:
 * drag either thumb (they cannot cross), or tap the track to move the nearer
 * thumb there. Works in indices; the caller maps them to values.
 *
 * @param steps     number of positions (>= 2)
 * @param low/high  current thumb indices
 * @param onChange  ([low, high]) => void, called while dragging
 */
import React, { useRef, useState } from "react";
import { View, PanResponder, Pressable, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { theme } from "../styles/theme";

const TOUCH = 40; // touch box of a thumb (also the track's inset at each end)
const KNOB = 22;

export default function RangeSlider({ steps, low, high, onChange, color = theme.colors.accent, testID }) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(null);
  const n = Math.max(2, steps | 0);
  const track = Math.max(1, width - TOUCH);
  const posOf = (i) => (Math.max(0, Math.min(n - 1, i)) / (n - 1)) * track;

  // Latest props for the responders, which are created once.
  const live = useRef(null);
  live.current = { low, high, n, track, onChange };
  const start = useRef(0);

  const idxAt = (x) => {
    const L = live.current;
    return Math.max(0, Math.min(L.n - 1, Math.round((x / L.track) * (L.n - 1))));
  };

  const makePan = (which) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        const L = live.current;
        start.current = ((which === "lo" ? L.low : L.high) / (L.n - 1)) * L.track;
        setActive(which);
      },
      onPanResponderMove: (_, g) => {
        const L = live.current;
        let i = idxAt(start.current + g.dx);
        if (which === "lo") {
          i = Math.min(i, L.high);
          if (i !== L.low) L.onChange?.([i, L.high]);
        } else {
          i = Math.max(i, L.low);
          if (i !== L.high) L.onChange?.([L.low, i]);
        }
      },
      onPanResponderRelease: () => setActive(null),
      onPanResponderTerminate: () => setActive(null),
    });
  const loPan = useRef(makePan("lo")).current;
  const hiPan = useRef(makePan("hi")).current;

  const tapTrack = (e) => {
    const i = idxAt(e.nativeEvent.locationX - TOUCH / 2);
    // Move whichever thumb is nearer; ties go to the one that can move there
    if (Math.abs(i - low) < Math.abs(i - high) || (i < low)) onChange?.([Math.min(i, high), high]);
    else onChange?.([low, Math.max(i, low)]);
  };

  // When both thumbs share the right end, the low one must sit on top or
  // neither could move (the high one cannot pass the low one).
  const loOnTop = low === high && low > (n - 1) / 2;
  const left = posOf(low);
  const right = posOf(high);

  const thumb = (which, pan, x) => (
    <View
      key={which}
      {...pan.panHandlers}
      testID={testID ? `${testID}-${which}` : undefined}
      style={[styles.touch, { left: x, zIndex: (which === "lo") === loOnTop ? 3 : 2 }]}
    >
      <View
        style={[
          styles.knob,
          { borderColor: color },
          active === which && { transform: [{ scale: 1.15 }], backgroundColor: color },
        ]}
      />
    </View>
  );

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))} testID={testID}>
      <Pressable style={styles.trackHit} onPress={tapTrack}>
        <View style={styles.track} />
      </Pressable>
      {width > 0 && (
        <>
          <View pointerEvents="none" style={[styles.fill, { left: TOUCH / 2 + left, width: Math.max(0, right - left), backgroundColor: color }]} />
          {thumb("lo", loPan, left)}
          {thumb("hi", hiPan, right)}
        </>
      )}
    </View>
  );
}

const styles = trackStyles({
  wrap: { height: TOUCH, justifyContent: "center", alignSelf: "stretch" },
  trackHit: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: TOUCH / 2 },
  track: { height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary },
  fill: { position: "absolute", top: TOUCH / 2 - 2, height: 4, borderRadius: 2 },
  touch: { position: "absolute", top: 0, width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: theme.colors.textPrimary,
    borderWidth: 3,
  },
});
