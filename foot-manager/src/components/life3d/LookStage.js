/**
 * LookStage — a turning picture of him in his clothes ({ outfit, look }) or of
 * a car ({ car, paint }); a finger turns it. Nothing where there's no 3D: the
 * lists beside it say it all in words and colours.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, StyleSheet, View } from "react-native";
import { trackStyles } from "../../styles/theme";
import { glView } from "../world3d/glView";
import GlStage, { useShowing } from "./GlStage";
import { LookView } from "./lookView";

export default function LookStage({ show, height = 250, testID = "look-stage" }) {
  const live = useRef(show), view = useRef(null), last = useRef(0), [off, setOff] = useState(false), { focused } = useShowing();
  live.current = show;
  const make = useCallback((ctx, o) => { const v = new LookView(ctx, o); v.setWorld(live.current); if (o.kept) v.yaw = o.kept.yaw; return v; }, []);
  useEffect(() => { view.current?.setWorld(show); }, [show]);
  const hands = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > Math.abs(g.dy), onPanResponderTerminationRequest: () => true,
    onPanResponderGrant: () => (last.current = 0),
    onPanResponderMove: (e, g) => { view.current?.lookBy(g.dx - last.current); last.current = g.dx; },
  }), []);
  // (freed while another screen is on top: a phone has room for only so many canvases)
  if (off || !glView() || !focused) return off || !glView() ? null : <View style={[s.box, { height }]} />;
  return (
    <View style={[s.box, { height }, Platform.OS === "web" ? { cursor: "grab", touchAction: "pan-y" } : null]} testID={testID}>
      <GlStage make={make} onView={(v) => (view.current = v)} onFail={() => setOff(true)} back="#10151F" testID={`${testID}-3d`} />
      <View style={StyleSheet.absoluteFill} collapsable={false} {...hands.panHandlers} />
    </View>
  );
}
const s = trackStyles({ box: { borderRadius: 14, overflow: "hidden", backgroundColor: "#10151F" } });
