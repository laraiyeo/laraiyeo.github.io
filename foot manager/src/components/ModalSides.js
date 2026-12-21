/**
 * A pop-up's content inside the same side margins as the app.
 *
 * A Modal draws over the whole window, outside the root's side padding
 * (App.js SideInsets), so in landscape a bottom sheet ran under the notch and
 * off the rounded edge on the other side. Wrap a Modal's children in this: the
 * notch side keeps its inset and the other side the edge space
 * (orientation.sideInsets / edgeInset). The strips are dimmed like a pop-up's backdrop
 * (`solid` for an opaque, full-screen pop-up).
 *
 * The structure never changes with the orientation (portrait strips are 0
 * wide), so turning the phone doesn't remount the pop-up's content.
 */
import React from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sideInsets, edgeInset } from "../utils/orientation";
import { useNotchSide } from "../utils/notchSide";
import { theme } from "../styles/theme";

export const MODAL_DIM = "rgba(0,0,0,0.6)";

export default function ModalSides({ children, solid = false }) {
  const insets = useSafeAreaInsets();
  const notch = useNotchSide();
  // the notch side's inset, and on the other side the edge space (a sheet's
  // buttons sit at the bottom corner, under the curve)
  const s = sideInsets(insets, notch, Platform.OS);
  const e = edgeInset(insets, notch, Platform.OS);
  const side = { left: s.left + e.left, right: s.right + e.right };
  const strip = { backgroundColor: solid ? theme.colors.primary : MODAL_DIM };
  return (
    <View style={{ flex: 1, flexDirection: "row" }} testID="modal-sides">
      <View style={[strip, { width: side.left }]} />
      <View style={{ flex: 1 }}>{children}</View>
      <View style={[strip, { width: side.right }]} />
    </View>
  );
}
