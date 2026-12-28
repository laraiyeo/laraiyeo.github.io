/**
 * Portrait and landscape.
 *
 * The app turns with the device (app.json "orientation": "default"). In
 * landscape a phone's notch / camera cut-out sits at a side: the app's root
 * (App.js, SideInsets) pads the left and right safe-area insets once, so
 * screens lay out inside that and size themselves with useScreenSize()'s
 * width (useScreenSize.js: the window minus those insets), not the raw
 * window width.
 *
 * A phone on its side is short (≈390 tall): screens with a fixed, non-scrolling
 * layout (the live match, the bottom bar) switch to a side-by-side layout when
 * isShortLandscape. A tablet in landscape has the height for the portrait one.
 */
// (No imports: modals import MODAL_ORIENTATIONS from here; the hook lives in useScreenSize.js)

/** Every orientation: React Native's <Modal> on iOS allows only portrait unless told otherwise. */
export const MODAL_ORIENTATIONS = ["portrait", "portrait-upside-down", "landscape", "landscape-left", "landscape-right"];

/** Below this height a landscape screen is a phone on its side. */
export const SHORT_HEIGHT = 600;

export const isLandscape = (win) => !!win && win.width > win.height;
export const isShortLandscape = (win) => isLandscape(win) && win.height < SHORT_HEIGHT;

/**
 * The space kept between header / footer controls and the edge away from the
 * notch in landscape: the screen's corners are rounded (about 40–55pt on a
 * notched iPhone), so a button in a top or bottom bar right at that edge sits
 * under the curve. The content itself runs to that edge.
 */
export const EDGE_PAD = 30;

/**
 * The side insets the app pads its screens by (left/right only: top and
 * bottom stay with each screen). On iOS in landscape both sides report the
 * notch's inset; with the notch side known (notchSide.js) only that side is
 * padded and the content runs to the other edge. Android reports the cut-out
 * side (and a side navigation bar) itself. Portrait has no side insets.
 */
export const sideInsets = (insets, notch = null, os = null) => {
  const left = Math.max(0, insets?.left || 0);
  const right = Math.max(0, insets?.right || 0);
  if (os === "ios" && left && right && (notch === "left" || notch === "right")) return notch === "left" ? { left, right: 0 } : { left: 0, right };
  return { left, right };
};

/**
 * The extra space header and footer bars keep on the side away from the notch
 * (EDGE_PAD in all, counting what sideInsets already pads there), so their
 * buttons clear the rounded corner. 0 in portrait and on a side that's padded.
 */
export const edgeInset = (insets, notch = null, os = null) => {
  const side = sideInsets(insets, notch, os);
  const landscape = notch === "left" || notch === "right" || (insets?.left || 0) > 0 || (insets?.right || 0) > 0;
  if (!landscape) return { left: 0, right: 0 };
  const far = notch === "left" ? "right" : notch === "right" ? "left" : side.left > side.right ? "right" : side.right > side.left ? "left" : null;
  if (!far) return { left: 0, right: 0 };
  const extra = Math.max(0, EDGE_PAD - side[far]);
  return far === "left" ? { left: extra, right: 0 } : { left: 0, right: extra };
};

/**
 * A header / footer bar's style for that space: transparent side borders, so
 * the bar's background still runs to the edge and its own padding is kept.
 */
export const edgeBorders = (edge) => {
  if (!edge || !(edge.left || edge.right)) return null;
  // only the side that needs it (a bar's own border on the other side stays)
  return edge.left ? { borderLeftWidth: edge.left, borderLeftColor: "transparent" } : { borderRightWidth: edge.right, borderRightColor: "transparent" };
};

/**
 * The same space for a bar painted with a gradient. A gradient isn't drawn under
 * a border, so there it is padding: `pad` is the bar's own side padding.
 */
export const gradientEdge = (border, pad = 0) => {
  if (!border) return null;
  return border.borderLeftWidth ? { paddingLeft: pad + border.borderLeftWidth } : { paddingRight: pad + border.borderRightWidth };
};

/** Width a screen can lay out in: the window less the side insets the root pads. */
export const contentWidth = (win, insets, notch = null, os = null) => {
  const s = sideInsets(insets, notch, os);
  return Math.max(0, (win?.width || 0) - s.left - s.right);
};

/** Wide enough for two panes side by side (list + detail, pitch + bench, …). */
export const SPLIT_MIN_WIDTH = 720;
/**
 * Split screen: a landscape screen at least SPLIT_MIN_WIDTH wide inside the
 * insets (most phones on their side, tablets), or any screen 900+ wide. A
 * small phone on its side (≈640–670) keeps the single column.
 */
export const isSplit = (width, landscape) => width >= SPLIT_MIN_WIDTH && (landscape || width >= 900);

/**
 * A sticky header's top padding: the status bar / notch inset plus `extra`
 * (in landscape the status bar is gone and the header slims to 6).
 */
export const headerTop = (insetsTop, compact, extra = 12) => Math.max(0, insetsTop || 0) + (compact ? Math.min(extra, 6) : extra);

/**
 * The live match in landscape: the pitch on the left at the biggest size
 * whose height still fits (ratio 0.6), the scoreboard, controls and
 * commentary in a column on the right (at least `minSide` wide).
 *   → { pitchW, pitchH, sideW }
 */
export function landscapeMatchLayout(width, height, { ratio = 0.6, reserve = 34, minSide = 300, maxPitch = 820 } = {}) {
  const byHeight = Math.max(0, height - reserve) / ratio;
  const byWidth = Math.max(0, width - minSide);
  const pitchW = Math.max(160, Math.floor(Math.min(byHeight, byWidth, maxPitch)));
  return { pitchW, pitchH: Math.round(pitchW * ratio), sideW: Math.max(0, width - pitchW) };
}
