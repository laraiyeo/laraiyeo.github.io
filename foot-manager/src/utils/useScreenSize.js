/** useScreenSize: the window size screens lay out in (see orientation.js). */
import { useMemo } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sideInsets, edgeInset, edgeBorders, isLandscape, isShortLandscape, isSplit, headerTop } from "./orientation";
import { useNotchSide } from "./notchSide";

/**
 * Window size for layout:
 *   width       inside the side insets the root pads (only the notch side on iOS)
 *   height, windowWidth
 *   landscape   wider than tall
 *   compact     a phone on its side (short: slim headers, side-by-side match)
 *   split       wide enough for two panes (orientation.isSplit)
 *   headerTop   a sticky header's top padding (orientation.headerTop, extra 12)
 *   side        { left, right } the screens are padded by
 *   edge        { left, right } extra space for header / footer buttons on the
 *               side away from the notch (orientation.edgeInset)
 *   insets
 */
export function useScreenSize() {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const notch = useNotchSide();
  const side = sideInsets(insets, notch, Platform.OS);
  const width = Math.max(0, win.width - side.left - side.right);
  const landscape = isLandscape(win);
  const compact = isShortLandscape(win);
  return {
    width,
    height: win.height,
    windowWidth: win.width,
    landscape,
    compact,
    split: isSplit(width, landscape),
    headerTop: headerTop(insets.top, compact),
    side,
    edge: edgeInset(insets, notch, Platform.OS),
    insets,
  };
}

/** A sticky header's top padding with a custom `extra` (default 12). */
export function useHeaderTop(extra = 12) {
  const { insets, compact } = useScreenSize();
  return headerTop(insets.top, compact, extra);
}

/**
 * Style for a header / footer bar: in landscape its buttons keep clear of the
 * rounded corner on the side away from the notch (transparent side borders, so
 * the bar's background still runs to the edge). null in portrait.
 */
export function useHeaderEdge() {
  const insets = useSafeAreaInsets();
  const notch = useNotchSide();
  const e = edgeInset(insets, notch, Platform.OS);
  const style = useMemo(() => edgeBorders(e), [e.left, e.right]);
  return style;
}
