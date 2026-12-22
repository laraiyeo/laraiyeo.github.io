// Dynamic crash sweep: mounts every routed screen with the real GameProvider
// (react-dom/client on the tiny fake DOM in _dom.js, inside act) on several
// careers, presses every control it can find (onPress / onLongPress / switches
// / text inputs / drags / modal close / scroll), follows navigations to the
// screens they open, and fails on:
//   • any error thrown by a handler, a render, an effect, a timer or a promise
//   • errors React reports (boundaries) and errors errorLog records (reducer)
//   • navigate() to a route App.js doesn't register
//   • device-only crashes: raw text outside <Text>, NaN / Infinity / undefined
//     in numeric style props, transforms and react-native-svg geometry
// Duplicate list keys are listed as warnings (they don't crash).
//   node _tests/crash_sweep.js            all scenarios, quick budgets (~1.5 min)
//   SWEEP_FULL=1 …                         full budgets per screen (~7 min)
//   SWEEP=fresh,world node _tests/crash_sweep.js   some of them
//   SWEEP_SCREENS=Home,Squad …             only these start screens
//   SWEEP_SUMMARY=1 / SWEEP_DEBUG=1 / SWEEP_COVERAGE=1   per-screen counts / details / never-rendered components
//   SWEEP_VERBOSE=1 …                      every action as it runs
// Deterministic: fake timers / frames / Date, seeded Math.random.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");
const { doc, container: newContainer } = require("./_dom.js");
// Same transform as h.js, keeping line numbers (findings point at real source lines)
{
  const babel = require("@babel/core");
  const orig = Module._extensions[".js"];
  const crypto = require("crypto");
  const cacheDir = path.join(require("os").tmpdir(), "fm-crash-sweep-babel");
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
  } catch {
    // no cache: compile every time
  }
  const presetVersion = require("babel-preset-expo/package.json").version;
  Module._extensions[".js"] = function (mod, f) {
    if (f.includes("node_modules")) return orig(mod, f);
    const src = fs.readFileSync(f, "utf8");
    const key = path.join(cacheDir, crypto.createHash("sha1").update(`${presetVersion}|${f}|${src}`).digest("hex") + ".js");
    let code = null;
    try {
      code = fs.readFileSync(key, "utf8");
    } catch {
      code = babel.transformSync(src, { presets: ["babel-preset-expo"], babelrc: false, configFile: false, filename: f, retainLines: true }).code;
      try {
        fs.writeFileSync(key, code);
      } catch {
        // read-only tmp: fine
      }
    }
    mod._compile(code, f);
  };
}

const T0 = Date.now();
const realLog = console.log;
const wall = () => realTimers.DateNow();
const VERBOSE = !!process.env.SWEEP_VERBOSE;
// (React dev builds tag every element with console.createTask when it exists: slow, and nothing here reads it)
delete console.createTask;
const React = require("react");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require("react-dom/client");
const { act } = React;

// ─────────────────────────────────────────────────────────────────────────────
// Context the findings are filed under
const ctx = { scenario: "-", screen: "-", action: "mount" };
const findings = []; // { kind, scenario, screen, action, message, where }
const seenFinding = new Set();
let silent = false;
function report(kind, message, where = "") {
  const msg = String(message || "").split("\n")[0].slice(0, 300);
  const key = `${kind}|${ctx.screen}|${msg}|${where}`;
  if (seenFinding.has(key)) return;
  seenFinding.add(key);
  findings.push({ kind, scenario: ctx.scenario, screen: ctx.screen, action: ctx.action, message: msg, where });
  if (!silent && (VERBOSE || (kind !== "key" && kind !== "color"))) realLog(`  !! [${kind}] ${ctx.scenario} / ${ctx.screen} / ${ctx.action}: ${msg}${where ? `  @ ${where}` : ""}`);
}
const stackWhere = (e) => {
  const lines = String(e?.stack || "").split("\n").filter((l) => /[\\/](src|App\.js)/.test(l) && !/node_modules/.test(l));
  return lines.slice(0, 2).map((l) => l.trim().replace(/^at /, "").replace(/\(.*?foot manager[\\/]/, "(")).join(" ← ");
};

// ─────────────────────────────────────────────────────────────────────────────
// Device-crash checks on host props
const BAD_NUM = (v) => typeof v === "number" && !Number.isFinite(v);
const BAD_STR = (v) => typeof v === "string" && /NaN|Infinity|undefined/.test(v);
const STYLE_NUM = /^(width|height|min(Width|Height)|max(Width|Height)|top|left|right|bottom|start|end|margin\w*|padding\w*|border\w*Width|border\w*Radius|fontSize|lineHeight|letterSpacing|opacity|flex|flexGrow|flexShrink|flexBasis|zIndex|elevation|gap|rowGap|columnGap|aspectRatio|shadowOpacity|shadowRadius|textShadowRadius)$/;
let ownerName = () => "";
function flatStyle(st, out = {}) {
  if (!st) return out;
  if (Array.isArray(st)) {
    st.forEach((s) => flatStyle(s, out));
    return out;
  }
  if (typeof st === "object") Object.assign(out, st);
  return out;
}
const isAnimated = (v) => v && typeof v === "object" && v.__animated;
function checkStyle(host, style) {
  if (!style) return;
  const s = flatStyle(typeof style === "function" ? style({ pressed: false }) : style);
  for (const k in s) {
    const v = s[k];
    if (k === "transform") {
      if (Array.isArray(v))
        v.forEach((t) => {
          for (const tk in t || {}) {
            const tv = t[tk];
            if (isAnimated(tv)) continue;
            if (tv === undefined || tv === null || BAD_NUM(tv) || BAD_STR(tv)) report("native", `${host} style.transform ${tk} = ${tv}`, ownerName());
            else if (/^(rotate[XYZ]?|skew[XY])$/.test(tk) && !(typeof tv === "string" && /^-?[\d.]+(e-?\d+)?(deg|rad)$/.test(tv))) report("native", `${host} style.transform ${tk} = ${JSON.stringify(tv)} (needs "…deg" / "…rad")`, ownerName());
            else if (/^(scale[XY]?|perspective)$/.test(tk) && typeof tv !== "number") report("native", `${host} style.transform ${tk} = ${JSON.stringify(tv)} (needs a number)`, ownerName());
          }
        });
      else if (v != null && typeof v !== "string") report("native", `${host} style.transform is not an array (${typeof v})`, ownerName());
      continue;
    }
    if (isAnimated(v)) continue;
    if ((k === "shadowOffset" || k === "textShadowOffset") && v && ["width", "height"].some((d) => v[d] != null && !isAnimated(v[d]) && (typeof v[d] !== "number" || !Number.isFinite(v[d])))) report("native", `${host} style.${k} = ${JSON.stringify(v)}`, ownerName());
    if (BAD_NUM(v) || (STYLE_NUM.test(k) && BAD_STR(v))) report("native", `${host} style.${k} = ${v}`, ownerName());
    else if (STYLE_NUM.test(k) && k !== "aspectRatio" && typeof v === "string" && !/^-?\d*\.?\d+%$|^auto$/.test(v.trim())) report("native", `${host} style.${k} = "${v}" (not a number)`, ownerName());
    else if (COLOR_KEYS.test(k) && v != null && !validColor(v)) report("color", `${host} style.${k} = ${JSON.stringify(v)} (invalid colour)`, ownerName());
  }
}
const SVG_NUM = new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "strokeWidth", "opacity", "fillOpacity", "strokeOpacity", "stopOpacity", "offset", "fontSize", "rotation", "originX", "originY", "dx", "dy", "startOffset", "strokeDashoffset", "fx", "fy", "letterSpacing"]);
const SVG_STR = new Set(["d", "points", "viewBox", "transform", "strokeDasharray", "gradientTransform"]);
function checkSvg(host, props) {
  for (const k in props) {
    const v = props[k];
    if ((k === "fill" || k === "stroke" || k === "stopColor" || k === "color") && v != null && !validColor(v)) report("color", `<${host} ${k}=${JSON.stringify(v)}> (invalid colour)`, ownerName());
    if (SVG_NUM.has(k) && (BAD_NUM(v) || BAD_STR(v))) report("native", `<${host} ${k}=${v}>`, ownerName());
    else if (SVG_STR.has(k)) {
      if (BAD_NUM(v) || BAD_STR(v)) report("native", `<${host} ${k}="${String(v).slice(0, 60)}">`, ownerName());
      else if (Array.isArray(v) && v.some((x) => BAD_NUM(x) || x === undefined)) report("native", `<${host} ${k}=[…${v}]>`, ownerName());
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// react-native & friends as thin host components (each renders one DOM node with
// its children; the props stay on the component fiber where the sweep reads them)
const TEXT_HOSTS = new Set(["Text", "Animated.Text", "SvgText", "TSpan", "TextPath"]);
const hostMethods = {
  scrollTo() {}, scrollToEnd() {}, scrollToIndex() {}, scrollToOffset() {}, scrollToLocation() {}, flashScrollIndicators() {},
  focus() {}, blur() {}, clear() {}, isFocused: () => false, setNativeProps() {},
  measure(cb) { cb?.(0, 0, 390, 300, 0, 0); }, measureInWindow(cb) { cb?.(0, 0, 390, 300); }, measureLayout(_n, cb) { cb?.(0, 0, 390, 300); },
  getScrollResponder() { return this; }, getNativeScrollRef() { return this; },
};
function kidsArray(children) {
  const out = [];
  React.Children.forEach(children, (c) => out.push(c));
  return out;
}
function makeHost(name, opts = {}) {
  const C = React.forwardRef(function Host(props, ref) {
    React.useImperativeHandle(ref, () => hostMethods, []);
    if (opts.svg) checkSvg(name, props);
    checkStyle(name, props.style);
    checkAnimatedStyle(name, props.style);
    if (props.contentContainerStyle) checkStyle(name, props.contentContainerStyle);
    if (opts.gradient) checkGradient(props);
    for (const k in props) if (/^on[A-Z]/.test(k) && props[k]?.__nativeEvent && !name.startsWith("Animated.")) report("native", `native-driven Animated.event on a plain <${name}> ${k} (it isn't a function there)`, ownerName());
    let children = typeof props.children === "function" ? props.children({ pressed: false, hovered: false }) : props.children;
    if (opts.modal && props.visible === false) children = null;
    const cols = React.useRef(props.numColumns);
    if (opts.list) {
      if (cols.current !== props.numColumns) report("native", `Changing numColumns on the fly is not supported (${cols.current} → ${props.numColumns})`, ownerName());
      if (props.horizontal && props.numColumns > 1) report("native", "numColumns does not support horizontal", ownerName());
      children = renderList(props);
    }
    if (opts.sectionList) children = renderSectionList(props);
    if (!TEXT_HOSTS.has(name) && !opts.svg) {
      // RN throws for a raw string / number straight inside a view
      for (const c of kidsArray(children)) if (typeof c === "string" || typeof c === "number") report("native", `Text strings must be rendered within a <Text> component: "${String(c).slice(0, 40)}" in <${name}>`, ownerName());
    }
    const extra = [];
    if (props.ListHeaderComponent && !opts.list) extra.push(null);
    if (props.refreshControl) extra.push(React.createElement(React.Fragment, { key: "__rc" }, props.refreshControl));
    return React.createElement(`rn-${name.toLowerCase().replace(/\W/g, "-")}`, null, children, ...extra);
  });
  C.displayName = name;
  C.__rnHost = name;
  return C;
}
// Colours: what processColor accepts
const NAMED = new Set(["transparent", "black", "white", "red", "green", "blue", "yellow", "orange", "purple", "pink", "gray", "grey", "gold", "silver", "navy", "teal", "maroon", "lime", "aqua", "cyan", "magenta", "brown", "beige", "olive", "crimson", "indigo", "violet", "coral", "salmon", "khaki", "tomato", "orchid", "plum", "tan", "skyblue", "darkblue", "darkred", "darkgreen", "lightblue", "lightgreen", "lightgray", "lightgrey", "darkgray", "darkgrey", "whitesmoke", "royalblue", "steelblue", "firebrick", "forestgreen", "seagreen", "slategray", "dodgerblue", "deepskyblue", "midnightblue", "turquoise", "currentcolor", "none"]);
function validColor(c) {
  if (typeof c === "number") return Number.isFinite(c);
  if (typeof c !== "string") return false;
  const v = c.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v)) return true;
  const m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(v);
  if (m) return m[2].split(/[\s,/]+/).filter(Boolean).every((x) => /^-?\d*\.?\d+(e-?\d+)?%?$/.test(x));
  return NAMED.has(v) || /^url\(#/.test(v);
}
function checkGradient(p) {
  if (!Array.isArray(p.colors)) return report("native", `<LinearGradient colors=${JSON.stringify(p.colors)}> (colors.map is not a function)`, ownerName());
  if (p.colors.length < 2) report("native", `<LinearGradient> needs at least 2 colours, got ${JSON.stringify(p.colors)}`, ownerName());
  const bad = p.colors.filter((c) => !validColor(c));
  if (bad.length) report("native", `<LinearGradient> invalid colour(s) ${JSON.stringify(bad)} (processColor gives null on Android)`, ownerName());
  if (p.locations && (!Array.isArray(p.locations) || p.locations.some((x) => !Number.isFinite(x)))) report("native", `<LinearGradient locations=${JSON.stringify(p.locations)}>`, ownerName());
}
const COLOR_KEYS = /^(color|backgroundColor|border(Top|Bottom|Left|Right)?Color|shadowColor|textShadowColor|tintColor|overlayColor|textDecorationColor)$/;
const el = (x) => (x == null ? null : React.isValidElement(x) ? x : typeof x === "function" ? React.createElement(x) : x);
function renderList(props) {
  const data = Array.isArray(props.data) ? props.data : [];
  const items = data.map((item, index) => {
    const key = props.keyExtractor ? props.keyExtractor(item, index) : item?.key ?? item?.id ?? index;
    return React.createElement(React.Fragment, { key: String(key) }, props.renderItem ? props.renderItem({ item, index, separators: {} }) : null);
  });
  return [
    React.createElement(React.Fragment, { key: "__h" }, el(props.ListHeaderComponent)),
    ...(items.length ? items : [React.createElement(React.Fragment, { key: "__e" }, el(props.ListEmptyComponent))]),
    React.createElement(React.Fragment, { key: "__f" }, el(props.ListFooterComponent)),
  ];
}
function renderSectionList(props) {
  const out = [React.createElement(React.Fragment, { key: "__h" }, el(props.ListHeaderComponent))];
  (props.sections || []).forEach((section, si) => {
    out.push(React.createElement(React.Fragment, { key: `s${si}` }, props.renderSectionHeader ? props.renderSectionHeader({ section }) : null));
    (section.data || []).forEach((item, index) => out.push(React.createElement(React.Fragment, { key: `s${si}-${index}` }, (section.renderItem || props.renderItem)?.({ item, index, section, separators: {} }) ?? null)));
  });
  return out;
}

// Animated: values hold numbers, animations finish on the (fake) clock
class AnimatedValue {
  constructor(v = 0) {
    this.__animated = true;
    if (BAD_NUM(v)) report("native", `new Animated.Value(${v})`, ownerName());
    this._value = v;
    this._listeners = {};
  }
  setValue(v) { if (BAD_NUM(v)) report("native", `Animated.Value.setValue(${v})`, ownerName()); this._value = v; Object.values(this._listeners).forEach((f) => f({ value: v })); }
  setOffset() {} flattenOffset() {} extractOffset() {}
  addListener(f) { const id = String(Math.random()); this._listeners[id] = f; return id; }
  removeListener(id) { delete this._listeners[id]; } removeAllListeners() { this._listeners = {}; }
  stopAnimation(cb) { cb?.(this._value); } resetAnimation(cb) { cb?.(this._value); }
  interpolate(cfg) {
    if (cfg && (cfg.inputRange || []).some((x) => BAD_NUM(x) || x === undefined)) report("native", `Animated interpolate inputRange [${cfg.inputRange}]`, ownerName());
    if (cfg && (cfg.outputRange || []).some((x) => BAD_NUM(x) || x === undefined)) report("native", `Animated interpolate outputRange [${cfg.outputRange}]`, ownerName());
    // RN throws for these (AnimatedInterpolation invariants)
    const ir = cfg?.inputRange || [];
    if (ir.length < 2 || ir.length !== (cfg?.outputRange || []).length) report("native", `Animated interpolate: inputRange [${ir}] / outputRange [${cfg?.outputRange}] (need ≥ 2, same length)`, ownerName());
    else if (ir.some((x, i) => i && x < ir[i - 1])) report("native", `Animated interpolate: inputRange must be non-decreasing [${ir}]`, ownerName());
    const out = new AnimatedValue(0);
    out._parent = this;
    return out;
  }
  __getValue() { return this._value; }
}
class AnimatedValueXY {
  constructor(v = { x: 0, y: 0 }) { this.__animated = true; this.x = new AnimatedValue(v.x); this.y = new AnimatedValue(v.y); }
  setValue(v) { this.x.setValue(v.x); this.y.setValue(v.y); } setOffset() {} flattenOffset() {} extractOffset() {}
  stopAnimation(cb) { cb?.({ x: this.x._value, y: this.y._value }); } addListener() { return "1"; } removeListener() {} removeAllListeners() {}
  getLayout() { return { left: this.x, top: this.y }; } getTranslateTransform() { return [{ translateX: this.x }, { translateY: this.y }]; }
}
const anim = (value, cfg) => {
  let stopped = false;
  return {
    start(cb) {
      if (cfg && BAD_NUM(cfg.toValue)) report("native", `Animated toValue ${cfg.toValue}`, ownerName());
      if (value?.__animated) markDriver(value, !!cfg?.useNativeDriver);
      setTimeout(() => {
        if (stopped) return;
        if (value?.setValue && cfg && typeof cfg.toValue === "number") value.setValue(cfg.toValue);
        else if (value?.setValue && cfg?.toValue && typeof cfg.toValue === "object") value.setValue(cfg.toValue);
        cb?.({ finished: true });
      }, Math.max(0, cfg?.duration ?? 250) + (cfg?.delay || 0));
    },
    stop() { stopped = true; }, reset() {},
  };
};
// A value driven by the native driver can only feed transform / opacity, and
// can't be driven from JS afterwards (RN throws for both)
function markDriver(v, native) {
  const vals = v.x && v.y ? [v.x, v.y] : [v];
  for (const r of vals) {
    if (r._driver && r._driver !== (native ? "native" : "js")) report("native", "Animated value driven by both the native and the JS driver", ownerName());
    r._driver = native ? "native" : "js";
  }
}
const driverOf = (v) => {
  for (let x = v; x; x = x._parent) if (x._driver) return x._driver;
  return null;
};
const NATIVE_OK = new Set(["opacity", "transform", "shadowOpacity"]);
function checkAnimatedStyle(host, style) {
  if (!style) return;
  const s = flatStyle(typeof style === "function" ? style({ pressed: false }) : style);
  const animHost = host.startsWith("Animated.");
  for (const k in s) {
    const vals = k === "transform" && Array.isArray(s[k]) ? s[k].flatMap((t) => Object.values(t || {})) : [s[k]];
    for (const v of vals) {
      if (!isAnimated(v)) continue;
      if (!animHost) report("native", `Animated value in the style of a plain <${host}> (style.${k}): needs an Animated component`, ownerName());
      else if (driverOf(v) === "native" && !NATIVE_OK.has(k)) report("native", `Style property '${k}' is not supported by native animated module`, ownerName());
    }
  }
}
const group = (list) => ({
  start(cb) { (list || []).forEach((a) => a?.start?.()); setTimeout(() => cb?.({ finished: true }), 300); },
  stop() { (list || []).forEach((a) => a?.stop?.()); }, reset() {},
});
const easingFn = () => (t) => t;
const Easing = new Proxy({}, { get: (_, k) => (k === "linear" || k === "quad" || k === "cubic" || k === "sin" || k === "circle" || k === "exp" || k === "ease" ? (t) => t : () => easingFn()) });
const Animated = {
  Value: AnimatedValue, ValueXY: AnimatedValueXY,
  View: makeHost("Animated.View"), Text: makeHost("Animated.Text"), ScrollView: makeHost("Animated.ScrollView"), Image: makeHost("Animated.Image"), FlatList: makeHost("Animated.FlatList", { list: true }),
  createAnimatedComponent: (C) => C,
  timing: anim, spring: anim, decay: anim,
  parallel: group, sequence: group, stagger: (_d, list) => group(list),
  loop: (a) => ({ start() { a?.start?.(); }, stop() { a?.stop?.(); }, reset() {} }),
  delay: (ms) => anim(null, { duration: ms }),
  event: (map, cfg) => {
    if (cfg?.useNativeDriver) {
      // (the mapped values become native-driven; the event is an object only Animated components take)
      const walk = (o) => {
        if (isAnimated(o)) markDriver(o, true);
        else if (o && typeof o === "object") Object.values(o).forEach(walk);
      };
      walk(map);
      const fn = (...args) => cfg?.listener?.(...args);
      fn.__nativeEvent = true;
      return fn;
    }
    return (...args) => cfg?.listener?.(...args);
  },
  add: () => new AnimatedValue(0), multiply: () => new AnimatedValue(0), subtract: () => new AnimatedValue(0), divide: () => new AnimatedValue(0), modulo: () => new AnimatedValue(0), diffClamp: () => new AnimatedValue(0),
};
const PanResponder = {
  create(cfg) {
    const gs0 = { dx: 0, dy: 0, vx: 0, vy: 0, moveX: 0, moveY: 0, x0: 0, y0: 0, numberActiveTouches: 1, stateID: 1 };
    const call = (k) => (e, gs) => cfg?.[k]?.(e, gs || gs0);
    const panHandlers = {
      onStartShouldSetResponder: (e, gs) => (cfg?.onStartShouldSetPanResponder ? cfg.onStartShouldSetPanResponder(e, gs || gs0) : false),
      onMoveShouldSetResponder: (e, gs) => (cfg?.onMoveShouldSetPanResponder ? cfg.onMoveShouldSetPanResponder(e, gs || gs0) : false),
      onStartShouldSetResponderCapture: (e, gs) => (cfg?.onStartShouldSetPanResponderCapture ? cfg.onStartShouldSetPanResponderCapture(e, gs || gs0) : false),
      onMoveShouldSetResponderCapture: (e, gs) => (cfg?.onMoveShouldSetPanResponderCapture ? cfg.onMoveShouldSetPanResponderCapture(e, gs || gs0) : false),
      onResponderGrant: call("onPanResponderGrant"), onResponderMove: call("onPanResponderMove"), onResponderRelease: call("onPanResponderRelease"),
      onResponderTerminate: call("onPanResponderTerminate"), onResponderTerminationRequest: () => true,
    };
    panHandlers.onResponderGrant.__pan = true;
    return { panHandlers };
  },
};
const alerts = [];
// SWEEP_LANDSCAPE=1: a phone on its side (844×390, the notch at the left, the home bar below)
const LANDSCAPE = !!process.env.SWEEP_LANDSCAPE;
const PORTRAIT_WIN = { width: 390, height: 844, scale: 3, fontScale: 1 };
const LANDSCAPE_WIN = { width: 844, height: 390, scale: 3, fontScale: 1 };
const PORTRAIT_INSETS = { top: 24, bottom: 16, left: 0, right: 0 };
const LANDSCAPE_INSETS = { top: 0, bottom: 21, left: 47, right: 47 };
let WIN = LANDSCAPE ? LANDSCAPE_WIN : PORTRAIT_WIN;
let INSETS = LANDSCAPE ? LANDSCAPE_INSETS : PORTRAIT_INSETS;
// Turning the phone: every useWindowDimensions / useSafeAreaInsets re-renders (rotate())
const dimSubs = new Set();
const subscribeDims = (cb) => (dimSubs.add(cb), () => dimSubs.delete(cb));
const useDims = () => React.useSyncExternalStore(subscribeDims, () => WIN, () => WIN);
const useInsets = () => React.useSyncExternalStore(subscribeDims, () => INSETS, () => INSETS);
const orientationSubs = new Set();
const orientationNow = () => (WIN.width > WIN.height ? 4 : 1); // LANDSCAPE_RIGHT (notch left) / PORTRAIT_UP
function rotate(landscape) {
  WIN = landscape ? LANDSCAPE_WIN : PORTRAIT_WIN;
  INSETS = landscape ? LANDSCAPE_INSETS : PORTRAIT_INSETS;
  dimSubs.forEach((cb) => cb());
  orientationSubs.forEach((cb) => cb({ orientationInfo: { orientation: orientationNow() } }));
}
const SCREEN_ORIENTATION = {
  getOrientationAsync: async () => orientationNow(),
  addOrientationChangeListener: (cb) => (orientationSubs.add(cb), { remove: () => orientationSubs.delete(cb) }),
  removeOrientationChangeListener: () => {},
  Orientation: { UNKNOWN: 0, PORTRAIT_UP: 1, PORTRAIT_DOWN: 2, LANDSCAPE_LEFT: 3, LANDSCAPE_RIGHT: 4 },
};
const H = (n) => makeHost(n);
const RN = {
  View: H("View"), Text: H("Text"), TouchableOpacity: H("TouchableOpacity"), TouchableHighlight: H("TouchableHighlight"), TouchableWithoutFeedback: H("TouchableWithoutFeedback"),
  Pressable: H("Pressable"), ScrollView: H("ScrollView"), FlatList: makeHost("FlatList", { list: true }), SectionList: makeHost("SectionList", { sectionList: true }), Image: H("Image"), ImageBackground: H("ImageBackground"),
  Modal: makeHost("Modal", { modal: true }), Switch: H("Switch"), TextInput: H("TextInput"), ActivityIndicator: H("ActivityIndicator"), RefreshControl: H("RefreshControl"),
  KeyboardAvoidingView: H("KeyboardAvoidingView"), SafeAreaView: H("SafeAreaView"), StatusBar: H("StatusBar"),
  StyleSheet: { create: (o) => o, hairlineWidth: 0.5, absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, absoluteFillObject: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, flatten: (x) => flatStyle(x), compose: (a, b) => [a, b] },
  Platform: { OS: "android", Version: 34, select: (o) => (o.android !== undefined ? o.android : o.native !== undefined ? o.native : o.default), isTV: false },
  Dimensions: { get: () => WIN, addEventListener: () => ({ remove() {} }) },
  useWindowDimensions: useDims,
  useColorScheme: () => "dark",
  PixelRatio: { get: () => 3, getFontScale: () => 1, roundToNearestPixel: (x) => x, getPixelSizeForLayoutSize: (x) => x * 3 },
  Alert: { alert: (title, message, buttons, options) => alerts.push({ title, message, buttons, options }) },
  Share: { share: async (c) => { if (!c?.message && !c?.url) throw new Error("Share.share: message or url is required"); return { action: "dismissedAction" }; } },
  Linking: { openURL: async () => {}, canOpenURL: async () => true },
  Vibration: { vibrate() {}, cancel() {} },
  Keyboard: { dismiss() {}, addListener: () => ({ remove() {} }) },
  BackHandler: { addEventListener: () => ({ remove() {} }), exitApp() {} }, // (removeEventListener is gone in RN 0.77+)
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  InteractionManager: { runAfterInteractions: (cb) => { const id = setTimeout(() => (typeof cb === "function" ? cb() : cb?.gen?.()), 0); return { cancel: () => clearTimeout(id), then: (f) => f?.() }; }, createInteractionHandle: () => 1, clearInteractionHandle() {} },
  LayoutAnimation: { configureNext() {}, create: () => ({}), Presets: { easeInEaseOut: {}, linear: {}, spring: {} }, Types: {}, Properties: {} },
  UIManager: { setLayoutAnimationEnabledExperimental() {}, measure() {} },
  I18nManager: { isRTL: false, allowRTL() {}, forceRTL() {} },
  Animated, Easing, PanResponder,
  findNodeHandle: () => 1,
  NativeModules: {}, DeviceEventEmitter: { addListener: () => ({ remove() {} }) }, NativeEventEmitter: class { addListener() { return { remove() {} }; } },
};
const svgNames = ["Svg", "Defs", "LinearGradient", "RadialGradient", "Stop", "Path", "Circle", "Line", "Rect", "G", "ClipPath", "Polygon", "Polyline", "Ellipse", "Image", "Mask", "Pattern", "Use", "Symbol", "TSpan", "TextPath", "ForeignObject"];
const SVG = { __esModule: true };
svgNames.forEach((n) => (SVG[n] = makeHost(n === "Image" ? "SvgImage" : n, { svg: !["Svg", "Defs", "G", "ClipPath", "Mask", "Pattern", "Symbol", "ForeignObject"].includes(n) || n === "Svg" })));
SVG.Text = makeHost("SvgText", { svg: true });
SVG.default = SVG.Svg;
const icon = (n) => makeHost(n);
const ICONS = new Proxy({}, { get: (t, k) => (k === "__esModule" ? false : (t[k] = t[k] || icon(String(k)))) });

// Navigation (React Navigation): screens get the mock navigation in props and context
const NavigationContext = React.createContext(undefined);
const RouteContext = React.createContext(undefined);
const NAV = {
  NavigationContext, NavigationRouteContext: RouteContext,
  useNavigation: () => React.useContext(NavigationContext),
  useRoute: () => React.useContext(RouteContext),
  useIsFocused: () => true,
  useFocusEffect: (cb) => React.useEffect(() => { const c = cb(); return typeof c === "function" ? c : undefined; }, [cb]),
  NavigationContainer: ({ children }) => children,
  createNavigationContainerRef: () => ({ current: null, isReady: () => true, navigate() {}, addListener: () => () => {}, getCurrentRoute: () => null }),
  CommonActions: { navigate: (n, p) => ({ type: "NAVIGATE", payload: { name: n, params: p } }), reset: (s) => ({ type: "RESET", payload: s }), goBack: () => ({ type: "GO_BACK" }) },
  StackActions: { replace: (n, p) => ({ type: "REPLACE", payload: { name: n, params: p } }), push: (n, p) => ({ type: "PUSH", payload: { name: n, params: p } }), pop: () => ({ type: "POP" }), popToTop: () => ({ type: "POP_TO_TOP" }) },
  DarkTheme: { colors: {} }, DefaultTheme: { colors: {} },
};

// Device storage, files, database (sql.js over the bundled football.db)
const storage = new Map();
const ASYNC = {
  getItem: async (k) => (storage.has(k) ? storage.get(k) : null), setItem: async (k, v) => void storage.set(k, String(v)), removeItem: async (k) => void storage.delete(k),
  multiGet: async (ks) => ks.map((k) => [k, storage.has(k) ? storage.get(k) : null]), multiSet: async (ps) => ps.forEach(([k, v]) => storage.set(k, String(v))), multiRemove: async (ks) => ks.forEach((k) => storage.delete(k)),
  getAllKeys: async () => [...storage.keys()], clear: async () => storage.clear(), mergeItem: async () => {},
};
const FS = {
  documentDirectory: "file:///doc/", cacheDirectory: "file:///cache/", EncodingType: { UTF8: "utf8", Base64: "base64" },
  getInfoAsync: async (uri) => ({ exists: true, isDirectory: /\/$/.test(uri), uri, size: 1 }), makeDirectoryAsync: async () => {}, copyAsync: async () => {}, moveAsync: async () => {}, deleteAsync: async () => {},
  readDirectoryAsync: async () => [], downloadAsync: async (url, uri) => ({ status: 200, uri }), readAsStringAsync: async () => "", writeAsStringAsync: async () => {},
};
let sqlDb = null;
const SQLITE = {
  openDatabaseAsync: async () => {
    if (!sqlDb) {
      const SQL = await require("sql.js")();
      sqlDb = new SQL.Database(fs.readFileSync(path.join(h.root, "assets/data/football.db")));
    }
    return {
      prepareAsync: async (sql) => {
        const st = sqlDb.prepare(sql);
        return {
          executeAsync: async (params = []) => {
            if (params && params.length) st.bind(params);
            return {
              getAllAsync: async () => { const out = []; while (st.step()) out.push(st.getAsObject()); return out; },
              getFirstAsync: async () => (st.step() ? st.getAsObject() : null),
            };
          },
          finalizeAsync: async () => st.free(),
        };
      },
      closeAsync: async () => {},
      getAllAsync: async (sql) => { const st = sqlDb.prepare(sql); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; },
    };
  },
  deleteDatabaseAsync: async () => {},
};
const PICKED_LOGO = "file:///x/logo.png";
const PICKER = {
  MediaTypeOptions: { Images: "Images", All: "All" },
  getMediaLibraryPermissionsAsync: async () => ({ granted: true, status: "granted", accessPrivileges: "all" }),
  requestMediaLibraryPermissionsAsync: async () => ({ granted: true, status: "granted", accessPrivileges: "all" }),
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: PICKED_LOGO, width: 512, height: 512 }] }),
};
const SAFE = {
  useSafeAreaInsets: useInsets, useSafeAreaFrame: () => ({ x: 0, y: 0, width: WIN.width, height: WIN.height }),
  SafeAreaProvider: ({ children }) => children, SafeAreaView: H("SafeAreaView"), SafeAreaInsetsContext: React.createContext(INSETS), initialWindowMetrics: { insets: INSETS, frame: { x: 0, y: 0, ...WIN } },
};
const virtual = {
  "react-native": RN, "react-native-svg": SVG, "@expo/vector-icons": ICONS, "expo-linear-gradient": { LinearGradient: makeHost("LinearGradient", { gradient: true }) },
  "react-native-safe-area-context": SAFE, "@react-navigation/native": NAV,
  "@react-navigation/stack": { createStackNavigator: () => ({ Navigator: ({ children }) => children, Screen: () => null }) },
  "@react-navigation/bottom-tabs": { createBottomTabNavigator: () => ({ Navigator: ({ children }) => children, Screen: () => null }) },
  "@react-native-async-storage/async-storage": { __esModule: true, default: ASYNC, ...ASYNC },
  "expo-file-system/legacy": FS, "expo-file-system": FS, "expo-sqlite": SQLITE,
  "expo-asset": { Asset: { fromModule: () => ({ downloadAsync: async () => {}, localUri: "file:///asset.db", uri: "file:///asset.db" }), loadAsync: async () => [] } },
  "expo-screen-orientation": SCREEN_ORIENTATION, "expo-image-picker": PICKER, "expo-status-bar": { StatusBar: () => null }, "expo-font": { loadAsync: async () => {}, useFonts: () => [true] },
  "react-native-gesture-handler": {}, "react-native-reanimated": {}, "react-native-screens": { enableScreens() {} },
};
const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (Object.prototype.hasOwnProperty.call(virtual, request)) return virtual[request];
  if (/\.(db|png|jpe?g|gif|ttf|otf|wasm|mp3|wav)$/i.test(request)) return 1;
  return origLoad.call(this, request, parent, ...rest);
};

// Owner of the host being rendered (for "where" in findings)
const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
ownerName = () => {
  try {
    const f = internals?.A?.getOwner?.();
    const names = [];
    for (let o = f; o && names.length < 3; o = o._debugOwner) {
      const n = o.type?.displayName || o.type?.name;
      if (n && !o.type?.__rnHost && n !== "Host") names.push(n);
    }
    return names.join(" < ");
  } catch {
    return "";
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Fake clock: timers, animation frames, Date.now / performance.now; seeded Math.random
const realTimers = { setTimeout, clearTimeout, setInterval, clearInterval, DateNow: Date.now, perfNow: performance.now.bind(performance), random: Math.random };
let fakeNow = 0;
let timerSeq = 1;
const timers = new Map(); // id → { at, fn, args, interval }
let timerEpoch = 0; // timers from a previous mount never fire
// Dates follow the fake timeline from the start. While careers are built on
// real timers (`tickingDate`), every Date.now() moves it on 1 ms, so ids and
// timestamps are the same on every run.
const BASE = Date.UTC(2026, 9, 3, 12, 0, 0);
let tickingDate = true;
const RealDate = Date;
global.Date = class extends RealDate {
  constructor(...a) {
    if (a.length) super(...a);
    else super(global.Date.now());
  }
  static now() {
    if (tickingDate) fakeNow += 1;
    return BASE + fakeNow;
  }
};
function installFakeClock() {
  tickingDate = false;
  global.setTimeout = (fn, ms = 0, ...args) => { const id = timerSeq++; timers.set(id, { at: fakeNow + Math.max(0, +ms || 0), fn, args, epoch: timerEpoch }); return id; };
  global.clearTimeout = (id) => void timers.delete(id);
  global.setInterval = (fn, ms = 0, ...args) => { const id = timerSeq++; timers.set(id, { at: fakeNow + Math.max(1, +ms || 1), fn, args, interval: Math.max(1, +ms || 1), epoch: timerEpoch }); return id; };
  global.clearInterval = global.clearTimeout;
  global.requestAnimationFrame = (fn) => { const id = timerSeq++; timers.set(id, { at: fakeNow + 16, fn, args: null, raf: true, epoch: timerEpoch }); return id; };
  global.cancelAnimationFrame = global.clearTimeout;
  window.requestAnimationFrame = global.requestAnimationFrame;
  window.cancelAnimationFrame = global.cancelAnimationFrame;
  performance.now = () => fakeNow;
}
let seed = 1;
const seedRandom = (s) => (seed = s >>> 0 || 1);
Math.random = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const microtasks = () => new Promise((r) => setImmediate(r));
/** Run the fake clock forward ms (timers and frames in order), inside act. */
async function advance(ms) {
  lastProgress = wall();
  const end = fakeNow + ms;
  let runs = 0;
  await act(async () => {
    for (;;) {
      await microtasks();
      let next = null;
      for (const [id, t] of timers) if (t.epoch === timerEpoch && t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
      if (!next || ++runs > 4000) break;
      const [id, t] = next;
      fakeNow = Math.max(fakeNow, t.at);
      if (t.interval) t.at = fakeNow + t.interval;
      else timers.delete(id);
      try {
        t.fn(...(t.raf ? [fakeNow] : t.args || []));
      } catch (e) {
        report("timer", `${e?.name || "Error"}: ${e?.message || e}`, stackWhere(e));
      }
    }
    fakeNow = Math.max(fakeNow, end);
    await microtasks();
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Errors React and the app report
const IGNORE_CONSOLE = /not wrapped in act|act\(\.\.\.\)|was not wrapped|Cannot update a component .* while rendering a different|hasn't mounted yet|Database|football\.db|SQLite|is using incorrect casing|unrecognized in this browser|React does not recognize|Invalid DOM property|Unknown event handler|non-boolean attribute|The tag <|cannot appear as a child|Failed to create custom team|UT load failed|useLayoutEffect does nothing on the server|A component is changing|Received NaN for the `\w+` attribute/;
const quiet = { log: console.log, warn: console.warn, error: console.error, info: console.info };
let collectConsole = false;
const fmtArgs = (a) => a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : typeof x === "string" ? x : (() => { try { return JSON.stringify(x)?.slice(0, 120); } catch { return String(x); } })())).join(" ");
function sprintf(a) {
  if (typeof a[0] !== "string") return fmtArgs(a);
  let i = 1;
  const s = a[0].replace(/%[sdoOifc]/g, () => (i < a.length ? String(a[i++] instanceof Error ? a[i - 1].message : a[i - 1]) : ""));
  return [s, ...a.slice(i).map((x) => (typeof x === "string" ? x : ""))].join(" ");
}
function installConsole() {
  console.error = (...a) => {
    if (!collectConsole) return;
    const m = sprintf(a);
    if (IGNORE_CONSOLE.test(m) || /The above error occurred/.test(m)) return;
    if (/same key|unique "key"|unique key/.test(m)) return report("key", m.replace(/\s+/g, " ").slice(0, 200));
    if (/Maximum update depth|Too many re-renders/.test(m)) return report("render-loop", m);
    report("console.error", m.replace(/\s+/g, " "));
  };
  console.warn = (...a) => {
    const m = sprintf(a);
    if (/^\[(reducer|render|global|fatal)\]/.test(m)) return; // read from errorLog
    if (VERBOSE) quiet.warn("   warn:", m.slice(0, 200));
  };
  console.log = (...a) => { if (VERBOSE) quiet.log("   log:", fmtArgs(a).slice(0, 200)); };
  console.info = () => {};
}
process.on("unhandledRejection", (e) => report("promise", `${e?.name || "Error"}: ${e?.message || e}`, stackWhere(e)));
process.on("uncaughtException", (e) => report("uncaught", `${e?.name || "Error"}: ${e?.message || e}`, stackWhere(e)));

// ─────────────────────────────────────────────────────────────────────────────
// Routes App.js registers
const appSrc = fs.readFileSync(path.join(h.root, "App.js"), "utf8");
const ROUTES = new Set([...appSrc.matchAll(/<(?:Stack|Tab)\.Screen\s+name="(\w+)"/g)].map((m) => m[1]));
const TAB_ROUTES = new Set([...appSrc.matchAll(/<Tab\.Screen\s+name="(\w+)"/g)].map((m) => m[1]));
const routeComponent = {}; // route name → module path
{
  const imports = Object.fromEntries([...appSrc.matchAll(/import (\w+) from "\.\/(src\/[\w/]+)"/g)].map((m) => [m[1], `${m[2]}.js`]));
  const alias = Object.fromEntries([...appSrc.matchAll(/const (\w+) = (\w+);/g)].map((m) => [m[1], m[2]]));
  for (const m of appSrc.matchAll(/<(?:Stack|Tab)\.Screen\s+name="(\w+)"\s+component=\{(?:guard\()?(\w+)\)?\}/gs)) {
    const comp = alias[m[2]] || m[2];
    if (imports[comp]) routeComponent[m[1]] = imports[comp];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// App modules (loaded through h.req once the stubs are in)
installConsole();
// As index.js does: StyleSheet.create remembers theme colours (dark / light
// switch from Settings), and the mode is set before any screen loads
// (SWEEP_THEME=light runs the whole sweep in light mode)
const TH = h.req("src/styles/theme.js");
TH.installStyleTracking();
{
  const RNs = RN;
  h.req("src/styles/lightText.js").installLightModeText({ Text: RNs.Text, AnimatedText: RNs.Animated?.Text, flatten: RNs.StyleSheet?.flatten, React });
}
if (process.env.SWEEP_THEME) {
  TH.applyThemeMode(process.env.SWEEP_THEME);
  // the sweep presses the Appearance toggle too: keep the audited mode pinned
  const TM = h.req("src/utils/themeMode.js");
  const pinned = process.env.SWEEP_THEME;
  for (const k of ["setThemeMode", "toggleThemeMode"]) {
    try { Object.defineProperty(TM, k, { configurable: true, writable: true, value: async () => pinned }); } catch {}
  }
}
const gs = h.req("src/utils/gameState.js");
const A = gs.gameActions;
const EL = h.req("src/utils/errorLog.js");
const GC = h.req("src/context/GameContext.js");
const UT = h.req("src/ultimate/UTContext.js");
const RandomEventModal = h.req("src/components/RandomEventModal.js").default;
const SackedModal = h.req("src/components/SackedModal.js").default;
const JobCentre = h.req("src/components/jobCentre.js");
const ToastManager = h.req("src/components/ToastManager.js").default;
const FMTabBar = h.req("src/components/FMTabBar.js").default;
const SS = h.req("src/utils/saveSystem.js");
SS.autoSave = async () => true;
if (process.env.SWEEP_DEBUG) quiet.log("autoSave stubbed:", String(SS.autoSave).includes("true"));
const screens = {};
const screenFor = (name) => {
  if (!routeComponent[name]) return null;
  if (!screens[name]) screens[name] = h.req(routeComponent[name]).default;
  return screens[name];
};
const seenLog = new WeakSet();
EL.getErrorLog().forEach((e) => seenLog.add(e));
function readErrorLog() {
  for (const e of EL.getErrorLog()) {
    if (seenLog.has(e)) continue;
    seenLog.add(e);
    if (e.source === "render") continue; // the boundary reported it with its stack
    report(e.source === "reducer" ? "reducer" : e.source, `${e.message}${e.extra ? ` (action ${e.extra})` : ""}`, String(e.stack || "").split("\n").filter((l) => /[\\/]src[\\/]/.test(l)).slice(0, 2).map((l) => l.trim().replace(/^at /, "").replace(/\(.*?foot manager[\\/]/, "(")).join(" ← "));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// The mounted app: GameProvider + UTProvider + one screen + the global modals
class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(e, info) {
    const comp = String(info?.componentStack || "").split("\n").map((l) => l.trim().replace(/^at /, "").split(" ")[0]).filter((n) => n && !/^(Host|rn-|Boundary)/.test(n)).slice(0, 3).join(" < ");
    report("render", `${e?.name || "Error"}: ${e?.message || e}`, `${stackWhere(e) || ""}${comp ? ` [${comp}]` : ""}`);
    this.props.onCrash?.();
  }
  render() { return this.state.err ? null : this.props.children; }
}
const navLog = [];
let game = null; // { state, dispatch } from the live provider
function Probe() {
  const g = GC.useGame();
  const loaded = game?.loaded;
  game = g;
  game.loaded = loaded;
  return null;
}
const navRefStub = { current: null, isReady: () => true, navigate: (n, p) => onNavigate("navigate", n, p, "navigationRef"), addListener: () => () => {}, getCurrentRoute: () => ({ name: ctx.screen }) };
let host = null; // { root, container, setScreen }
function ScreenHost({ api }) {
  // The screen lives on api (not in state): ScreenHost keeps it even if it's remounted
  const [, force] = React.useState(0);
  api.setScreen = (next) => {
    api.screen = typeof next === "function" ? next(api.screen) : next;
    api.forceRender?.();
  };
  api.forceRender = () => force((x) => x + 1);
  const screen = api.screen;
  if (!screen) return null;
  const C = screenFor(screen.name);
  const route = { key: `${screen.name}-${screen.key}`, name: screen.name, params: screen.params };
  const nav = api.nav;
  return React.createElement(
    NavigationContext.Provider, { value: nav },
    React.createElement(RouteContext.Provider, { value: route },
      React.createElement(Boundary, { key: screen.key, onCrash: () => (api.crashed = true) },
        React.createElement(GC.HoldGameWhenBlurred, { active: true },
          React.createElement(C, { navigation: nav, route }),
          TAB_ROUTES.has(screen.name) ? React.createElement(FMTabBar, tabBarProps(screen.name, nav)) : null))),
  );
}
const tabBarProps = (name, navigation) => {
  const routes = [...TAB_ROUTES].map((n) => ({ key: n, name: n }));
  return { state: { routes, index: Math.max(0, routes.findIndex((r) => r.name === name)) }, descriptors: Object.fromEntries(routes.map((r) => [r.key, { options: {} }])), navigation };
};
function makeNav(api) {
  const listeners = {};
  const nav = {
    navigate: (n, p) => (typeof n === "object" && n ? onNavigate("navigate", n.name, n.params) : onNavigate("navigate", n, p)),
    push: (n, p) => onNavigate("push", n, p),
    replace: (n, p) => onNavigate("replace", n, p),
    jumpTo: (n, p) => onNavigate("jumpTo", n, p),
    goBack: () => {
      const evt = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, data: { action: { type: "GO_BACK" } } };
      (listeners.beforeRemove || []).forEach((f) => f(evt));
      navLog.push({ type: "goBack", from: ctx.screen, prevented: evt.defaultPrevented });
    },
    pop: () => navLog.push({ type: "pop", from: ctx.screen }), popToTop: () => navLog.push({ type: "popToTop", from: ctx.screen }),
    reset: (st) => {
      const all = [];
      const walk = (x) => (x?.routes || []).forEach((r) => { all.push(r); walk(r.state); });
      walk(st);
      all.slice(0, -1).forEach((r) => !ROUTES.has(r.name) && report("nav", `reset() to a route App.js doesn't register: "${r.name}"`));
      const r = all[all.length - 1];
      if (r) onNavigate("reset", r.name, r.params);
    },
    dispatch: (action) => {
      const a = typeof action === "function" ? action({ routes: [], index: 0 }) : action;
      if (a?.type === "GO_BACK" || a?.type === "POP") navLog.push({ type: "goBack", from: ctx.screen });
      else if (a?.payload?.name) onNavigate(a.type.toLowerCase(), a.payload.name, a.payload.params);
    },
    setParams: (p) => { api.setScreen((s) => (s ? { ...s, params: { ...(s.params || {}), ...p } } : s)); },
    setOptions() {},
    addListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return () => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); }; },
    removeListener: (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
    emit: () => ({ defaultPrevented: false }),
    // (the sweep plays the events a real stack sends once a card is in)
    __emit: (ev, data) => (listeners[ev] || []).slice().forEach((fn) => fn({ data, preventDefault() {}, defaultPrevented: false })),
    canGoBack: () => true, isFocused: () => true,
    getParent: () => nav, getId: () => undefined,
    getState: () => ({ type: "stack", index: 0, routes: [{ name: ctx.screen, key: ctx.screen }], routeNames: [...ROUTES] }),
  };
  return nav;
}
let queueTarget = null; // set per scenario: (name, params) => void
function onNavigate(type, name, params, via) {
  let target = name;
  let p = params;
  // Nested: navigate("Main", { screen: "Squad", params })
  if (name === "Main" && params?.screen) {
    target = params.screen;
    p = params.params;
  }
  navLog.push({ type, from: ctx.screen, to: target, params: p, via });
  if (typeof target !== "string" || !ROUTES.has(target)) {
    report("nav", `${type}("${typeof name === "object" ? JSON.stringify(name) : name}") — no such route in App.js`);
    return;
  }
  if (target === "Main") target = "Home";
  queueTarget?.(target, p, game?.state);
}
async function mountApp() {
  const api = {};
  api.nav = makeNav(api);
  const container = newContainer();
  const root = createRoot(container, {
    onUncaughtError: (e, info) => report("render", `${e?.name || "Error"}: ${e?.message || e}`, stackWhere(e)),
    onRecoverableError: (e) => report("recoverable", `${e?.message || e}`),
  });
  timerEpoch++;
  timers.clear();
  await act(async () =>
    root.render(
      React.createElement(GC.GameProvider, null,
        React.createElement(Probe),
        React.createElement(UT.UTProvider, null,
          React.createElement(ScreenHost, { api }),
          React.createElement(Boundary, null,
            React.createElement(RandomEventModal),
            React.createElement(SackedModal, { navigationRef: navRefStub }),
            React.createElement(ToastManager, { navigationRef: navRefStub })))),
    ),
  );
  for (let i = 0; i < 20 && !game; i++) await advance(10);
  host = { root, container, api };
  return host;
}
async function unmountApp() {
  if (!host) return;
  await act(async () => host.root.unmount());
  host.container.parentNode?.removeChild(host.container);
  host = null;
  game = null;
  timerEpoch++;
  timers.clear();
}

// ─────────────────────────────────────────────────────────────────────────────
// Reading the committed tree
function rootFiber() {
  const k = Object.keys(host.container).find((x) => x.startsWith("__reactContainer$"));
  const f = host.container[k];
  return f?.stateNode?.current || f; // the FiberRoot knows which tree is current
}
function* fibers(start) {
  const stack = [start];
  while (stack.length) {
    const f = stack.pop();
    if (!f) continue;
    yield f;
    if (f.sibling) stack.push(f.sibling);
    if (f.child) stack.push(f.child);
  }
}
function textOf(f, max = 60) {
  let s = "";
  for (const x of fibers(f.child)) {
    if (x.tag === 6) s += String(x.memoizedProps) + " ";
    // (a lone string child is set as textContent: no text fiber)
    else if (x.tag === 5 && (typeof x.memoizedProps?.children === "string" || typeof x.memoizedProps?.children === "number")) s += String(x.memoizedProps.children) + " ";
    if (s.length > max) break;
  }
  return s.replace(/\s+/g, " ").trim().slice(0, max);
}
function iconOf(f) {
  for (const x of fibers(f.child)) if (x.type?.__rnHost && x.memoizedProps?.name && typeof x.memoizedProps.name === "string") return `icon:${x.memoizedProps.name}`;
  return "";
}
/**
 * Where an element was written: the component that created it plus the child
 * positions down to it, keyed list items counted as one ("*"), so the rows of
 * a list share a site and distinct buttons don't. (Cheaper than the dev
 * element stacks, which have to be formatted.)
 */
const nameOf = (t) => (typeof t === "function" ? t.displayName || t.name : t?.displayName || t?.render?.name || t?.type?.name || "");
function siteOf(f) {
  const owner = f._debugOwner;
  const segs = [];
  for (let x = f; x && x !== owner && segs.length < 40; x = x.return) segs.push(x.key != null ? "*" : x.index);
  return `${nameOf(owner?.type) || "root"}/${f.type.__rnHost}/${segs.join(".")}`;
}
const evt = (extra = {}) => ({ nativeEvent: { locationX: 40, locationY: 20, pageX: 120, pageY: 300, timestamp: fakeNow, touches: [], changedTouches: [], identifier: 1, ...extra }, stopPropagation() {}, preventDefault() {}, persist() {}, target: 1, currentTarget: 1 });
const PRESS_PROPS = ["onPress", "onLongPress", "onPressIn", "onPressOut"];
const TEXTIN_PROPS = ["onSubmitEditing", "onEndEditing", "onBlur", "onFocus"];
const SCROLL_PROPS = ["onScroll", "onMomentumScrollEnd", "onScrollEndDrag", "onScrollBeginDrag", "onEndReached", "onRefresh"];
const MODAL_PROPS = ["onRequestClose", "onDismiss", "onShow"];
const laidOut = new WeakSet();
// Wipes and resets go last, so they don't end the exploration of what they wipe
const LATE = /delete|reset|wipe|retire|resign|quit|sack|terminate|new career|new game|clear all|start over|abandon/i;
/** Every action the committed tree offers: { sig, site, label, run } */
function collectActions() {
  const out = [];
  const rf = rootFiber();
  if (!rf) return out;
  for (const f of fibers(rf)) {
    const hn = f.type?.__rnHost;
    if (!hn) continue;
    const p = f.memoizedProps || {};
    const label = () => p.testID || p.accessibilityLabel || textOf(f) || iconOf(f) || p.placeholder || hn;
    const site = siteOf(f);
    const add = (prop, run, lbl) => out.push({ site: `${site}|${prop}`, sig: `${site}|${prop}|${lbl}`, label: `${hn}.${prop} "${lbl}"`, run, late: LATE.test(lbl) });
    if (p.disabled === true || p.editable === false) continue;
    for (const k of PRESS_PROPS) if (typeof p[k] === "function") { const l = label(); add(k, () => p[k](evt()), l); }
    if (hn === "Switch" && typeof p.onValueChange === "function") add("onValueChange", () => p.onValueChange(!p.value), label());
    else if (typeof p.onValueChange === "function") add("onValueChange", () => p.onValueChange(p.maximumValue ?? 1), label());
    if (hn === "TextInput") {
      const numeric = /numeric|number|decimal|phone/.test(p.keyboardType || "");
      if (typeof p.onChangeText === "function") {
        const l = p.testID || p.accessibilityLabel || "TextInput";
        add("onChangeText", () => p.onChangeText(numeric ? "12" : "Ab 12"), l);
        add("onChangeText(empty)", () => p.onChangeText(""), l);
        add("onChangeText(long)", () => p.onChangeText(numeric ? "99999999999" : "Zz-é ".repeat(12)), l);
      }
      if (typeof p.onChange === "function") add("onChange", () => p.onChange(evt({ text: "12" })), label());
      for (const k of TEXTIN_PROPS) if (typeof p[k] === "function") add(k, () => p[k](evt({ text: "12" })), label());
    }
    if (typeof p.onSelectionChange === "function") add("onSelectionChange", () => p.onSelectionChange(evt({ selection: { start: 0, end: 0 } })), label());
    if (hn === "Modal" && p.visible !== false) for (const k of MODAL_PROPS) if (typeof p[k] === "function") add(k, () => p[k](), label());
    for (const k of SCROLL_PROPS)
      if (typeof p[k] === "function")
        add(k, () => p[k](k === "onEndReached" || k === "onRefresh" ? { distanceFromEnd: 10 } : evt({ contentOffset: { x: 390, y: 600 }, contentSize: { width: 1200, height: 3000 }, layoutMeasurement: { width: 390, height: 800 }, velocity: { x: 0, y: 0 } })), p.testID || hn);
    if (typeof p.onContentSizeChange === "function") add("onContentSizeChange", () => p.onContentSizeChange(1200, 3000), p.testID || hn);
    if (typeof p.onResponderGrant === "function" || typeof p.onStartShouldSetResponder === "function") {
      add("drag", () => drag(p), label());
    }
  }
  return out;
}
/** A touch-drag through the responder props (PanResponder handlers take a gesture state). */
async function drag(p) {
  const g = (dx, dy) => ({ dx, dy, vx: dx / 100, vy: dy / 100, moveX: 120 + dx, moveY: 300 + dy, x0: 120, y0: 300, numberActiveTouches: 1, stateID: 1 });
  const e = (dx, dy) => evt({ locationX: 40 + dx, locationY: 20 + dy, pageX: 120 + dx, pageY: 300 + dy, touches: [{ pageX: 120 + dx, pageY: 300 + dy, locationX: 40 + dx, locationY: 20 + dy }] });
  const want = p.onStartShouldSetResponder?.(e(0, 0), g(0, 0)) || p.onMoveShouldSetResponder?.(e(30, 12), g(30, 12));
  if (!want && !p.onResponderGrant) return;
  p.onResponderGrant?.(e(0, 0), g(0, 0));
  p.onResponderMove?.(e(30, 12), g(30, 12));
  p.onResponderMove?.(e(80, 40), g(80, 40));
  p.onResponderRelease?.(e(80, 40), g(80, 40));
}
/** onLayout for every host not laid out yet (screens that measure before drawing). */
function fireLayouts() {
  const rf = rootFiber();
  if (!rf) return;
  for (const f of fibers(rf)) {
    const fn = f.type?.__rnHost && f.memoizedProps?.onLayout;
    if (typeof fn !== "function" || laidOut.has(fn)) continue;
    laidOut.add(fn);
    const w = flatStyle(f.memoizedProps.style).width;
    try {
      fn({ nativeEvent: { layout: { x: 0, y: 0, width: typeof w === "number" ? w : 360, height: 280 } } });
    } catch (e) {
      report("handler", `onLayout: ${e?.name}: ${e?.message}`, stackWhere(e));
    }
  }
}
/** Raw text outside <Text> anywhere in the committed tree. */
const COVERAGE = !!process.env.SWEEP_COVERAGE;
const rendered = new Set(); // component names seen (SWEEP_COVERAGE)
// ── Readability (SWEEP_CONTRAST=1): text too close to the colour behind it,
// and surfaces still in the old navy design. Listed at the end, not failures.
const CONTRAST = !!process.env.SWEEP_CONTRAST;
const contrastFindings = new Map();
const lumOf = (c) => {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const contrastRatio = (a, b) => {
  const x = lumOf(a);
  const y = lumOf(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const blendOver = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
const ownerOf = (f) => {
  for (let o = f.return; o; o = o.return) if (typeof o.type === "function" && !o.type.__rnHost) return o.type.displayName || o.type.name || "?";
  return "?";
};
/** What's behind a fiber: the nearest solid background (translucent ones blended over it), or null over a picture / drawing. */
let backdropFrom = "";
function backdropOf(f) {
  const layers = [];
  backdropFrom = "screen";
  for (let p = f; p; p = p.return) {
    const n = p.type?.__rnHost;
    if (!n) continue;
    if (/^(Svg|Image|ImageBackground|Rect|Path|G|Circle|Polygon|Ellipse)$/.test(n)) return null;
    const props = p.memoizedProps || {};
    let c = null;
    if (n === "LinearGradient" && Array.isArray(props.colors)) c = TH.parseColor(String(props.colors[0]));
    else c = TH.parseColor(String(flatStyle(props.style).backgroundColor ?? ""));
    if (!c || c.a <= 0.02) continue;
    if (c.a >= 0.95) {
      backdropFrom = `${n === "LinearGradient" ? "gradient " : ""}${props.testID || ownerOf(p)}`;
      let out = { ...c, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) out = blendOver(layers[i], out);
      return out;
    }
    layers.push(c);
  }
  let out = { ...TH.parseColor(TH.theme.colors.primary), a: 1 };
  for (let i = layers.length - 1; i >= 0; i--) out = blendOver(layers[i], out);
  return out;
}
const hexOf = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
function checkContrast(rf) {
  for (const f of fibers(rf)) {
    const n = f.type?.__rnHost;
    if (!n) continue;
    const props = f.memoizedProps || {};
    const st = flatStyle(props.style);
    if (n === "Text" || n === "Animated.Text") {
      // Its own words only (nested <Text> is checked on its own)
      const own = (Array.isArray(props.children) ? props.children : [props.children]).filter((x) => typeof x === "string" || typeof x === "number").join("").trim();
      if (!/[A-Za-z0-9]/.test(own)) continue;
      if (st.opacity != null && st.opacity < 0.5) continue;
      let colour = st.color;
      for (let p = f.return; colour == null && p; p = p.return) if (p.type?.__rnHost === "Text" || p.type?.__rnHost === "Animated.Text") colour = flatStyle(p.memoizedProps?.style).color;
      const c = TH.parseColor(String(colour ?? "#000000"));
      if (!c || c.a < 0.35) continue;
      const bg = backdropOf(f);
      if (!bg) continue;
      const fg = blendOver(c, bg);
      const r = contrastRatio(fg, bg);
      if (r < 2.2) {
        const k = `text|${ctx.screen}|${ownerOf(f)}|${hexOf(fg)}|${hexOf(bg)}`;
        if (!contrastFindings.has(k)) contrastFindings.set(k, { kind: "text", screen: ctx.screen, owner: ownerOf(f), fg: hexOf(fg), bg: hexOf(bg), ratio: r.toFixed(2), sample: own.slice(0, 30), raw: String(colour), via: `${st.fontSize || "?"}px over ${backdropFrom}${process.env.SWEEP_VERBOSE ? ` · ${JSON.stringify(st).slice(0, 160)}` : ""}` });
      }
    } else {
      const c = TH.parseColor(String(st.backgroundColor ?? ""));
      if (!c || c.a < 0.6) continue;
      // Navy: blue hue, dark, saturated (the old design's surfaces)
      const mx = Math.max(c.r, c.g, c.b) / 255;
      const mn = Math.min(c.r, c.g, c.b) / 255;
      const l = (mx + mn) / 2;
      const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
      if (c.b > c.r + 12 && c.b >= c.g && l < 0.24 && s > 0.25) {
        const k = `navy|${ctx.screen}|${ownerOf(f)}|${hexOf(c)}`;
        if (!contrastFindings.has(k)) contrastFindings.set(k, { kind: "navy", screen: ctx.screen, owner: ownerOf(f), fg: hexOf(c), raw: String(st.backgroundColor) });
      }
    }
  }
}
function checkTree() {
  const rf = rootFiber();
  if (!rf) return;
  if (CONTRAST) checkContrast(rf);
  for (const f of fibers(rf)) {
    if (COVERAGE && typeof f.type === "function") rendered.add(f.type.displayName || f.type.name);
    else if (COVERAGE && f.type?.type) rendered.add(f.type.type.displayName || f.type.type.name || f.type.displayName);
    else if (COVERAGE && f.type?.render) rendered.add(f.type.render.displayName || f.type.render.name || f.type.displayName);
    if (f.tag !== 6) continue;
    let p = f.return;
    while (p && !(p.type && p.type.__rnHost)) p = p.return;
    if (!p) continue;
    if (!TEXT_HOSTS.has(p.type.__rnHost)) {
      const names = [];
      for (let o = f.return; o && names.length < 3; o = o.return) if (typeof o.type === "function" && !o.type.__rnHost) names.push(o.type.displayName || o.type.name);
      report("native", `Text strings must be rendered within a <Text> component: "${String(f.memoizedProps).slice(0, 40)}" in <${p.type.__rnHost}>`, names.join(" < "));
    }
  }
}
/**
 * Run a handler inside act. A promise it returns is not awaited (it may be
 * waiting on the fake clock, which only moves in advance()); a rejection is
 * filed under the action that started it.
 */
async function fire(fn) {
  const at = { ...ctx };
  await act(async () => {
    let r;
    try {
      r = fn();
    } catch (e) {
      report("handler", `${e?.name || "Error"}: ${e?.message || e}`, stackWhere(e));
      return;
    }
    if (r && typeof r.then === "function")
      r.then(null, (e) => {
        const now = { ...ctx };
        Object.assign(ctx, at);
        report("handler", `${e?.name || "Error"}: ${e?.message || e} (async)`, stackWhere(e));
        Object.assign(ctx, now);
      });
  });
}
/** Answer the alerts a press raised: a different (non-cancel) button each time the same alert comes up. */
const alertSeen = new Map();
async function answerAlerts() {
  for (let guard = 0; alerts.length && guard < 6; guard++) {
    const a = alerts.shift();
    const btns = (a.buttons || []).filter((b) => b && typeof b.onPress === "function");
    if (!btns.length) continue;
    const pick = btns.filter((b) => b.style !== "cancel");
    const list = pick.length ? pick : btns;
    const n = alertSeen.get(a.title) || 0;
    alertSeen.set(a.title, n + 1);
    const b = list[n % list.length];
    const prev = ctx.action;
    ctx.action = `${prev} → alert "${a.title}" [${b.text}]`;
    await fire(() => b.onPress());
    await advance(40);
    ctx.action = prev;
  }
  alerts.length = 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Exploring one screen
let base = null; // the loaded career for the scenario
async function loadBase(from = null) {
  seedRandom(12345);
  await act(async () => game.dispatch({ type: A.LOAD_GAME, payload: from || base }));
  await advance(30);
  game.loaded = game.state;
}
async function showScreen(name, params, key) {
  host.api.crashed = false;
  host.api.setScreen(null);
  await advance(1);
  ctx.screen = name;
  ctx.action = "mount";
  seedRandom(777 + key);
  await act(async () => host.api.setScreen({ name, params, key }));
  await fire(() => { host.api.nav.__emit("focus"); host.api.nav.__emit("transitionEnd", { closing: false }); });
  await advance(60);
  for (let i = 0; i < 3; i++) {
    fireLayouts();
    await advance(20);
  }
}
const stats = { screens: 0, actions: 0, mounts: 0 };
let lastProgress = wall();
async function explore(name, params, { maxActions = 120, perSite = 8, key = 1, extra = null, from = null } = {}) {
  ctx.screen = name;
  if (!screenFor(name)) {
    report("nav", `route "${name}" has no component`);
    return;
  }
  stats.screens++;
  await loadBase(from);
  await showScreen(name, params, key);
  stats.mounts++;
  readErrorLog();
  checkTree();
  if (process.env.SWEEP_DEBUG) {
    quiet.log(`   [${name}] game=${!!game?.state?.playerTeam} crashed=${host.api.crashed} text: ${textOf(rootFiber(), 400)}`);
    const names = [];
    for (const f of fibers(rootFiber())) { names.push(typeof f.type === "string" ? f.type : f.type?.displayName || f.type?.name || f.tag); if (names.length > 40) break; }
    quiet.log("   fibers:", names.join(" "));
  }
  if (extra) await extra();
  const pressed = new Set();
  const perSiteCount = new Map();
  const firstSeen = new Map(); // sig → the step it first showed up at
  // Presses that changed nothing (a Next before the name is typed, a Save
  // before anything changed) get one more go once everything else is done
  const inert = new Set();
  const retried = new Set();
  let lastPress = null;
  let lastPrint = "";
  let done = 0;
  let remounts = 0;
  while (done < maxActions) {
    if (host.api.crashed) {
      if (++remounts > 6) break;
      await loadBase(from);
      await showScreen(name, params, key + 100 * remounts);
      stats.mounts++;
    }
    const acts = collectActions();
    const print = `${acts.length}|${textOf(rootFiber(), 4000)}`;
    if (lastPress && print === lastPrint) inert.add(lastPress.sig);
    // Depth first: what the last press brought up (a tab's content, a modal) before the rest
    const open = (a) => !pressed.has(a.sig) && (perSiteCount.get(a.site) || 0) < perSite;
    acts.forEach((a) => !firstSeen.has(a.sig) && firstSeen.set(a.sig, done));
    let next = null;
    // (ties: bottom of the screen first, so the tabs / header at the top go last)
    for (const a of acts) if (open(a) && (!next || (next.late && !a.late) || (next.late === a.late && firstSeen.get(a.sig) >= firstSeen.get(next.sig)))) next = a;
    if (!next) {
      next = acts.find((a) => inert.has(a.sig) && !retried.has(a.sig)) || null;
      if (next) retried.add(next.sig);
    }
    if (!next) {
      if (process.env.SWEEP_DEBUG) quiet.log(`   [${name}] done: ${acts.length} actions in the tree, ${acts.filter((a) => !pressed.has(a.sig)).length} not pressed`, acts.filter((a) => !pressed.has(a.sig) || process.env.SWEEP_DEBUG === "2").slice(0, 60).map((a) => a.site + " " + a.label));
      break;
    }
    if (!pressed.has(next.sig)) perSiteCount.set(next.site, (perSiteCount.get(next.site) || 0) + 1);
    pressed.add(next.sig);
    lastPress = next;
    lastPrint = print;
    done++;
    stats.actions++;
    lastProgress = wall();
    ctx.action = next.label;
    if (VERBOSE) quiet.log(`   · ${name}: ${next.label}`);
    await fire(next.run);
    await advance(40);
    await answerAlerts();
    fireLayouts();
    await advance(10);
    readErrorLog();
    checkTree();
    if (process.env.SWEEP_DEBUG) { const nm = []; for (const f of fibers(rootFiber())) { nm.push(typeof f.type === "string" ? f.type : f.type?.displayName || f.type?.name || f.tag); if (nm.length > 14) break; } quiet.log(`     after ${next.label}: crashed=${host.api.crashed} text=${textOf(rootFiber(), 200)}`); }
    if (!game?.state?.playerTeam && base.playerTeam) {
      // "Delete all data" and the like: start the screen again from the career
      await loadBase(from);
      await showScreen(name, params, key + 1000 + done);
    }
  }
  ctx.action = "-";
  if (process.env.SWEEP_SUMMARY) quiet.log(`   ${name.padEnd(16)} ${String(done).padStart(4)} actions${done >= maxActions ? " (max)" : ""} ${paramKey(params).slice(0, 60)}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Careers
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
async function withEuro(s) {
  const EF = h.req("src/utils/europeFlow.js");
  const ids = s.world ? EF.euroSquadsNeeded(s) : [];
  if (!ids.length) return s;
  const dbIds = ids.map((id) => s.world.teams[id]?.dbId).filter((x) => x != null);
  const rows = dbIds.length ? await h.q(`SELECT * FROM players WHERE team_id IN (${dbIds.join(",")})`) : [];
  return gs.gameReducer(s, { type: A.SET_EURO_SQUADS, payload: { ids, rows } });
}
async function playWeeks(s, n) {
  const EK = h.req("src/engine/earlyKickoffs.js");
  for (let i = 0; i < n; i++) {
    s = await withEuro(s);
    s = EK.simEarlyKickoffs(s, { gameReducer: gs.gameReducer, gameActions: A });
    // (the auto-played careers keep the board happy: the sacked state has a scenario of its own)
    s = { ...s, managerTrust: Math.max(s.managerTrust ?? 65, 75), jobReview: null };
    const r = h.playWeek(s);
    s = r.s;
    if (r.ended) return { s, ended: true };
  }
  return { s, ended: false };
}
/** Stop on the manager's next match (pre-match on the Match Day screen). */
function toNextMatch(s) {
  const WF = h.req("src/utils/weekFlow.js");
  for (let g = 0; g < 8; g++) {
    const a = WF.getContinueAction(s);
    if (a.type === "match") return { s, matchId: a.matchId };
    if (a.type === "insolvency") s = h.resolveInsolvency(s);
    else if (a.type === "event") s = gs.gameReducer(s, { type: A.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: h.openChoice(s, s.pendingEvent?.choices, "event") } });
    else if (a.type === "mail") { const ml = s.mailbox.find((m) => m.id === a.mailId); s = gs.gameReducer(s, { type: A.ANSWER_MAIL, payload: { id: a.mailId, answer: ml?.choices?.[h.openChoice(s, ml?.choices, "mail")]?.label || "OK" } }); }
    else if (a.type === "advance") s = gs.gameReducer(s, { type: A.ADVANCE_WEEK });
    else break;
  }
  const m = s.matches.find((x) => !x.played && (x.homeTeam === s.playerTeam || x.awayTeam === s.playerTeam));
  return { s, matchId: m?.id };
}
/** A loan out, a loan in and a sale, so those screens/mails have something to show. */
function withLoansAndTransfers(s) {
  const L = h.req("src/utils/loans.js");
  const team = mine(s);
  const p = [...team.players].sort((a, b) => a.overall - b.overall).find((x) => L.loanSuitors(s, x).length);
  if (p) {
    s = gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } });
    const borrower = s.teams.find((t) => t.id !== s.playerTeam && !t.guest);
    const offer = { id: "lo_sweep", teamId: borrower.id, teamName: borrower.name, teamColor: "", teamLogoUrl: "", length: "season", endWeek: null, weeks: 30, fee: 100000, wageShare: 1, abs: 0, status: "pending" };
    s = { ...s, loanedPlayers: (s.loanedPlayers || []).map((l) => (String(l.playerId) === String(p.id) ? { ...l, offers: [offer] } : l)) };
    s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: "lo_sweep", accept: true } });
  }
  return s;
}
/** What an old save looks like: fields added in recent rounds are missing. */
function asOldSave(s) {
  const o = JSON.parse(JSON.stringify(s));
  ["careerResults", "staffLeague", "matchPrefs", "friendlies", "scoutMissions", "dynamics", "pitch", "fans", "ticketing", "seasonObjectives", "headToHead", "recentTransfers", "mailSettings", "totw"].forEach((k) => delete o[k]);
  for (const k of Object.keys(o.staff || {})) {
    const m = o.staff[k];
    if (m && typeof m === "object") {
      delete m.ability;
      delete m.relative;
      delete m.history;
    }
  }
  (o.staffMarket || []).forEach((m) => { delete m.ability; delete m.relative; });
  (o.sponsorOffers || []).forEach((x) => delete x.basis);
  (o.sponsors || []).forEach((x) => delete x.basis);
  (o.loanedPlayers || []).forEach((l) => { delete l.startOverall; delete l.startBadges; });
  o.teams.forEach((t) => {
    delete t.crest;
    delete t.kits;
    (t.players || []).forEach((p) => {
      if (p.loanOut) { delete p.loanOut.startOverall; delete p.loanOut.startBadges; }
      delete p.ovrHistory;
    });
  });
  (o.mailbox || []).forEach((m) => { if (m.data) { delete m.data.progress; delete m.data.basis; } });
  return o;
}
/** Save → load the way the app does it (JSON through the save system). */
function throughSave(s) {
  try {
    return SS.deserializeState(SS.serializeState(s));
  } catch (e) {
    report("save", `save/load round trip: ${e.message}`, stackWhere(e));
    return JSON.parse(JSON.stringify(s));
  }
}
async function customCareer(withImage) {
  const CS = h.req("src/utils/customSquad.js");
  const W = h.req("src/utils/world.js");
  const D = h.req("src/data/worldLeagues.js");
  const CR = h.req("src/utils/crest.js");
  const K = h.req("src/utils/kits.js");
  const LS = h.req("src/screens/customTeam/lookSeed.js");
  const COLS = "team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count";
  const all = await h.q(`SELECT ${COLS} FROM teams`);
  const key = "ENG1";
  const rows = W.resolveTierRows(D.TIER_BY_KEY[key], all);
  const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
  const dbPlayers = await h.q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`);
  const low = CS.lowestRatedTeam(rows, dbPlayers);
  const pool = dbPlayers.filter((p) => String(p.team_id) !== String(low.team_id)).sort((a, b) => a.overall - b.overall);
  const pickRows = [pool.find((p) => p.position === "GK"), ...pool.filter((p) => p.position !== "GK").slice(40, 56)].filter(Boolean);
  const picks = pickRows.map((p) => CS.marketPick(gs.convertDbPlayerToGamePlayer(p)));
  const made = CS.createCustomPlayer({ name: "Sweep Lad", role: "ST", overall: 68 }, { id: LS.lookSeed({ skin: 1 }, CS.newCreateSalt()) });
  const squad = CS.finalizeSquad([...picks, made], 2e9, 20e6);
  const crest = withImage ? null : CR.crestForClub({ presetId: CR.CREST_PRESETS[2]?.id, crest: null, filledFor: null }, { name: "Sweep Town", short: "SWT" });
  const kits = K.normalizeKits(withImage ? K.deriveKits({ primary: "#C8102E", secondary: "#FFFFFF" }, "Sweep Town") : K.kitsFromCrest(crest, "Sweep Town"));
  const customTeam = {
    team_id: low.team_id, team_name: "Sweep Town", display_name: "Sweep Town", short_name: "SWT", symbolic_name: "SWT",
    team_color: kits.home.primary, team_away_color: kits.away.primary, team_logo_url: withImage ? PICKED_LOGO : "", league_id: key, league_name: D.TIER_BY_KEY[key].name,
    avg_overall: CS.squadAverageOverall(squad.players), player_count: squad.players.length, isCustom: true, customIcon: null, customLogoUri: withImage ? PICKED_LOGO : "",
    crest, kits, starting_budget: squad.startingBudget,
  };
  return gs.gameReducer(gs.initialGameState, { type: A.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: key, league_name: D.TIER_BY_KEY[key].name, league_level: 1, country: "England", destinations: W.tierDestinations(key, [], rows.length) },
    selectedTeam: customTeam,
    dbTeams: rows.map((r) => (String(r.team_id) === String(low.team_id) ? { ...r, ...customTeam, generated: false } : r)),
    dbPlayers: dbPlayers.filter((p) => String(p.team_id) !== String(low.team_id) && !squad.players.some((q) => q.id === String(p.player_id))),
    worldTeams: all, realNames: true,
    customTeamOverride: { teamId: low.team_id, team: customTeam, players: squad.players },
  } });
}

// ─────────────────────────────────────────────────────────────────────────────
// A scenario: every start screen, then every screen a press navigated to
const START = ["Home", "Squad", "Fixtures", "Transfers", "Club", "Tactics", "Settings", "Mailbox", "Finances", "Academy", "TeamManagement", "Facilities", "Stadium", "Staff", "Sponsors", "Clubhouse", "Office", "Scout", "LeagueTable", "Training", "ClubOverview", "Objectives", "Awards", "Cup", "HeadToHead", "ManagerCareer", "ChangeClub", "Friendlies", "Dynamics", "ClubLook", "UltimateTeam"];
const paramKey = (p) => JSON.stringify(p || {}, (k, v) => (v && typeof v === "object" && !Array.isArray(v) && k && (v.id != null || v.team_id != null) ? `#${v.id ?? v.team_id}` : Array.isArray(v) && v.length > 6 ? `[${v.length}]` : v)).slice(0, 200);
// Screens reached by a press that deserve a longer look than the default follow-up budget
const FOLLOW_BUDGET = { CustomTeam: 160, LeagueSelect: 60, MatchDay: 60, PlayerDetail: 45, UTMatch: 60 };
// Default run (npm test) is a quicker pass; SWEEP_FULL=1 gives every screen the full budgets
const FULL = !!process.env.SWEEP_FULL;
const DEPTH = FULL ? 1 : 0.65;
const budget = (n) => Math.max(8, Math.round(n * DEPTH));
async function runScenario(name, state, { start = START, extraStarts = [], maxActions = 110, followMax = 2, followActions = 45, mailKinds = true } = {}) {
  const t0 = wall();
  if (!FULL) followMax = Math.min(followMax, 1);
  ctx.scenario = name;
  ctx.screen = "-";
  quiet.log(`\n== ${name}: week ${state.currentWeek}, season ${state.currentSeason}, ${mine(state)?.name}`);
  base = throughSave(state);
  await mountApp();
  const queue = [];
  const visited = new Map(); // route → set of param keys
  queueTarget = (target, params, from = null) => {
    const k = paramKey(params);
    const seen = visited.get(target) || new Set();
    if (seen.has(k) || seen.size >= followMax + (start.includes(target) ? 1 : 0)) return;
    seen.add(k);
    visited.set(target, seen);
    queue.push({ name: target, params, from: from && from !== game?.loaded ? from : null });
  };
  const only = process.env.SWEEP_SCREENS ? new Set(process.env.SWEEP_SCREENS.split(",")) : null;
  if (only) {
    start = start.filter((s) => only.has(s));
    extraStarts = extraStarts.filter((s) => only.has(s.name));
  }
  if (process.env.SWEEP_EXTRA) start = [...start, ...process.env.SWEEP_EXTRA.split(",")];
  for (const s of start) queueTarget(s, undefined);
  for (const s of extraStarts) queueTarget(s.name, s.params);
  // Every kind of mail the career has, opened in the mailbox (MailDetail has one layout per kind)
  if (mailKinds && !only) {
    const byKind = new Map();
    for (const m of state.mailbox || []) {
      const k = m.data?.kind || `type:${m.type || m.category || "-"}`;
      if (!byKind.has(k)) byKind.set(k, m.id);
    }
    for (const [k, id] of byKind) queue.push({ name: "Mailbox", params: { mailId: id }, max: FULL ? 14 : 10, why: k });
  }
  if (!selfTested) await selfTest();
  let n = 0;
  while (queue.length) {
    const item = queue.shift();
    const first = n < start.length + extraStarts.length;
    n++;
    collectConsole = true;
    await explore(item.name, item.params, { from: item.from, maxActions: item.max || budget(first ? maxActions : Math.max(followActions, FOLLOW_BUDGET[item.name] || 0)), key: n * 10 });
    collectConsole = false;
  }
  await unmountApp();
  queueTarget = null;
  quiet.log(`   ${n} screen visits in ${((wall() - t0) / 1000).toFixed(1)} s`);
}

/**
 * Press Continue (FMTabBar) again and again: match days are played (instant
 * result) and left, must-answer mail is answered, events and the sacking
 * modal are resolved, the season end is accepted. Crosses whatever the
 * career runs into (windows, cup rounds, awards, the rollover).
 */
async function playThrough(state, label, continues) {
  ctx.scenario = label;
  const t0 = wall();
  quiet.log(`\n== ${label}: from week ${state.currentWeek}, season ${state.currentSeason}`);
  base = throughSave(state);
  await mountApp();
  collectConsole = true;
  await loadBase();
  const find = (pred) => [...fibers(rootFiber())].find((x) => x.type?.__rnHost && typeof x.memoizedProps?.onPress === "function" && !x.memoizedProps.disabled && pred(x.memoizedProps, x));
  const tap = async (fib, what) => {
    if (!fib) return false;
    ctx.action = what || fib.memoizedProps.testID || textOf(fib, 40);
    stats.actions++;
    await fire(() => fib.memoizedProps.onPress(evt()));
    await advance(400);
    await answerAlerts();
    fireLayouts();
    await advance(50);
    checkTree();
    readErrorLog();
    return true;
  };
  const show = async (name, params) => {
    await showScreen(name, params, ++stats.mounts);
    readErrorLog();
    checkTree();
  };
  const fromComp = (name) => (p, fib) => {
    for (let x = fib; x; x = x.return) if (nameOf(x.type) === name) return true;
    return false;
  };
  await show("Home");
  let stuck = 0;
  let lastKey = "";
  const seasonStart = game.state.currentSeason;
  for (let i = 0; i < continues; i++) {
    const st = game.state;
    if (!st?.playerTeam) break;
    const key = `${st.currentSeason}/${st.currentWeek}/${(st.matches || []).filter((m) => m.played).length}/${JSON.stringify(h.req("src/utils/weekFlow.js").getContinueAction(st))}`;
    stuck = key === lastKey ? stuck + 1 : 0;
    lastKey = key;
    if (stuck > 4) {
      report("sweep", `play-through stuck at season ${st.currentSeason} week ${st.currentWeek} (${JSON.stringify(h.req("src/utils/weekFlow.js").getContinueAction(st))})`);
      break;
    }
    // Modals first: a random event, the sacking
    if (st.pendingEvent && (await tap(find(fromComp("RandomEventModal")), "event choice"))) continue;
    // In the red at the season's end (InsolvencyModal): quick sales, or move on
    if (st.insolvency) {
      await fire(() => h.req("src/components/InsolvencyModal.js").openInsolvency());
      await advance(60);
      if (await tap(find((p) => /^insolvency-sell-/.test(p.testID || "")), "quick sale")) continue;
      if (await tap(find((p) => p.testID === "insolvency-leave"), "move on")) await tap(find((p) => p.testID === "insolvency-leave-confirm"), "move on: confirm");
      continue;
    }
    if (st.sacked) {
      // The Job Centre opens from the Continue button (components/jobCentre.js)
      await fire(() => JobCentre.openJobCentre());
      await advance(60);
      if (await tap(find((p) => /^job-\d|^job-[^acl]/.test(p.testID || "") && p.testID !== "job-cancel" && p.testID !== "job-later"), "job offer")) await tap(find((p) => p.testID === "job-accept"), "job-accept");
      continue;
    }
    navLog.length = 0;
    const cont = find((p) => p.testID === "continue-btn");
    if (!cont) {
      if (ctx.screen !== "Home") await show("Home");
      else {
        report("sweep", "no Continue button on Home");
        break;
      }
      continue;
    }
    await tap(cont, `continue (${h.req("src/utils/weekFlow.js").getContinueAction(st).type})`);
    const go = navLog.find((n) => n.to);
    if (go?.to === "MatchDay") {
      await show("MatchDay", go.params);
      await tap(find((p) => p.testID === "instant-result"), "instant-result");
      await advance(300);
      await tap(find((p) => p.testID === "post-continue"), "post-continue");
      await show("Home");
    } else if (go?.to === "Mailbox") {
      await show("Mailbox", go.params);
      await tap(find((p) => /^mail-reply-0$/.test(p.testID || "")), "mail-reply-0");
      await show("Home");
    } else if (go && go.to !== "Home") {
      await show(go.to, go.params);
      await show("Home");
    }
  }
  const end = game.state;
  quiet.log(`   ${label}: reached season ${end.currentSeason} week ${end.currentWeek} in ${((wall() - t0) / 1000).toFixed(1)} s`);
  if (end.currentSeason === seasonStart && continues > 30) report("sweep", "the play-through never reached the next season");
  collectConsole = false;
  await unmountApp();
}

// The sweep checks itself once: a screen with one of each crash it looks for
let selfTested = false;
async function selfTest() {
  selfTested = true;
  const Svg = SVG.Svg;
  screens.__SelfTest = function SelfTest() {
    const [n, setN] = React.useState(0);
    React.useEffect(() => { if (n === 2) setTimeout(() => { throw new Error("selftest timer"); }, 5); }, [n]);
    if (n === 3) throw new Error("selftest render");
    return React.createElement(RN.View, { style: { width: n === 1 ? NaN : 10 } },
      "raw text",
      React.createElement(Svg, null, React.createElement(SVG.Path, { d: "M0 0 L NaN 4" })),
      React.createElement(RN.TouchableOpacity, { testID: "st-throw", onPress: () => { throw new Error("selftest handler"); } }),
      React.createElement(RN.TouchableOpacity, { testID: "st-nan", onPress: () => setN(1) }),
      React.createElement(RN.TouchableOpacity, { testID: "st-timer", onPress: () => setN(2) }),
      React.createElement(RN.TouchableOpacity, { testID: "st-render", onPress: () => setN(3) }),
      React.createElement(RN.TouchableOpacity, { testID: "st-nav", onPress: () => host.api.nav.navigate("NoSuchScreen") }),
      React.createElement(RN.TouchableOpacity, { testID: "st-reducer", onPress: () => game.dispatch({ type: A.LOAD_GAME, payload: null }) }));
  };
  routeComponent.__SelfTest = "(self test)";
  const before = findings.length;
  silent = true;
  const q = queueTarget;
  queueTarget = null;
  const kept = base;
  base = { ...base, sacked: null, pendingEvent: null }; // (no modal over the test screen)
  await explore("__SelfTest", undefined, { maxActions: 12 });
  base = kept;
  queueTarget = q;
  const got = findings.splice(before);
  silent = false;
  const has = (kind, re) => got.some((f) => f.kind === kind && re.test(f.message));
  const want = [["native", /Text strings/], ["native", /style\.width = NaN/], ["native", /<Path d=/], ["handler", /selftest handler/], ["timer", /selftest timer/], ["render", /selftest render/], ["nav", /NoSuchScreen/], ["reducer", /./]];
  const missing = want.filter(([k, re]) => !has(k, re));
  stats.screens--;
  if (missing.length) {
    realLog("SELF TEST FAILED: the sweep did not see", missing.map(([k, re]) => `${k} ${re}`).join(", "), got);
    process.exit(2);
  }
  realLog(`   self test: all ${want.length} crash kinds detected`);
}

// Match Day: pre-match buttons, kick-off, then the live controls on the fake clock
async function matchDayRun(state, matchId, label) {
  ctx.scenario = label;
  base = throughSave(state);
  await mountApp();
  ctx.screen = "MatchDay";
  collectConsole = true;
  await loadBase();
  await showScreen("MatchDay", { matchId }, 1);
  const pressed = new Set();
  const press = async (testID, prop = "onPress") => {
    const f = [...fibers(rootFiber())].find((x) => x.type?.__rnHost && x.memoizedProps?.testID === testID && typeof x.memoizedProps[prop] === "function" && !x.memoizedProps.disabled);
    ctx.action = `${testID}.${prop}`;
    if (!f) return false;
    pressed.add(testID.replace(/-[\w]+$/, "-*"));
    stats.actions++;
    await fire(() => f.memoizedProps[prop](evt()));
    await advance(120);
    await answerAlerts();
    fireLayouts();
    checkTree();
    readErrorLog();
    return true;
  };
  const pressAll = async (re, prop = "onPress") => {
    const ids = [...new Set([...fibers(rootFiber())].filter((x) => x.type?.__rnHost && re.test(x.memoizedProps?.testID || "") && typeof x.memoizedProps[prop] === "function").map((x) => x.memoizedProps.testID))];
    for (const id of ids) await press(id, prop);
    return ids.length;
  };
  const byText = async (re) => {
    const f = [...fibers(rootFiber())].find((x) => x.type?.__rnHost && typeof x.memoizedProps?.onPress === "function" && re.test(textOf(x, 80) + " " + (x.memoizedProps.accessibilityLabel || "")));
    ctx.action = `"${re.source}"`;
    if (!f) return false;
    await fire(() => f.memoizedProps.onPress(evt()));
    await advance(120);
    fireLayouts();
    checkTree();
    readErrorLog();
    return true;
  };
  // Pre-match
  await pressAll(/^pre-mentality-/);
  await pressAll(/^pre-talk-/);
  await pressAll(/^press-/);
  const kicked = await press("kick-off");
  if (!kicked) report("sweep", "no kick-off button on the match day screen");
  await advance(500);
  // Turn the phone mid-match (and back): the pitch must stay mounted with its
  // players on it and the match must carry on (it used to remount: players gone, match stalled)
  {
    const all = () => [...fibers(rootFiber())];
    const pitchFiber = () => all().find((x) => x.type?.__rnHost && x.memoizedProps?.testID === "match-pitch");
    const sprites = () => all().filter((x) => x.type?.__rnHost && /^sprite-/.test(x.memoizedProps?.testID || "")).length;
    const clockText = () => {
      const f = all().find((x) => x.type?.__rnHost && x.memoizedProps?.testID === "live-clock");
      return f ? textOf(f, 20) : "";
    };
    const commentary = () => all().filter((x) => x.type?.__rnHost && x.memoizedProps?.testID === "comm-row").length;
    await advance(4000);
    for (const toLandscape of [!LANDSCAPE, LANDSCAPE]) {
      ctx.action = `rotate to ${toLandscape ? "landscape" : "portrait"} mid-match`;
      const before = pitchFiber();
      const clock0 = clockText();
      const shown0 = sprites();
      await fire(() => rotate(toLandscape));
      await advance(200);
      fireLayouts();
      checkTree();
      const after = pitchFiber();
      if (!before || !after || (after !== before && after !== before.alternate)) report("sweep", `turning the phone mid-match remounted the pitch (${toLandscape ? "to landscape" : "to portrait"})`);
      const layoutId = toLandscape ? "live-landscape" : "live-portrait";
      if (!all().some((x) => x.memoizedProps?.testID === layoutId)) report("sweep", `after turning the phone the live match isn't in its ${toLandscape ? "landscape" : "portrait"} layout`);
      if (shown0 >= 20 && sprites() < 20) report("sweep", `turning the phone mid-match: the players vanished (${shown0} → ${sprites()} on the pitch)`);
      // A match minute takes ~9 s at the default speed (longer around a goal or a
      // stoppage): the clock must move within 30 s
      let waited = 0;
      while (clockText() === clock0 && waited < 30000) {
        await advance(3000);
        waited += 3000;
      }
      if (clockText() === clock0) report("sweep", `turning the phone mid-match: the match stopped (clock stuck at ${clock0} for ${waited / 1000} s)`);
      quiet.log(`   rotate ${toLandscape ? "→ landscape" : "→ portrait"}: pitch kept ${after === before || after === before?.alternate}, players ${shown0} → ${sprites()}, clock ${clock0} → ${clockText()} (${waited / 1000} s)`);
    }
  }
  // Live controls: highlight mode, pitch/stands, seats, camera, speeds, tabs, pause
  const live = [/^mode-btn$/, /^camera-btn$/, /^speed-/, /^tab-/, /^live-mentality-/, /^live-toggle-/, /^shout-/, /^auto-sub-toggle$/];
  for (let round = 0; round < 2; round++) {
    for (const re of live) {
      await pressAll(re);
      await advance(400);
    }
    // Pitch / Stands toggle and the seat arrows, with the match running
    await press("view-stands");
    await advance(1200);
    for (let k = 0; k < 3; k++) {
      await press("stands-next");
      await advance(600);
    }
    await press("stands-prev");
    await advance(600);
    await pressAll(/^camera-btn$/);
    await advance(1200);
    if (round === 0) await press("view-pitch");
    await advance(800);
  }
  // A substitution
  const onp = [...fibers(rootFiber())].find((x) => /^onpitch-/.test(x.memoizedProps?.testID || ""));
  if (onp) {
    await press(onp.memoizedProps.testID);
    const b = [...fibers(rootFiber())].find((x) => /^bench-/.test(x.memoizedProps?.testID || ""));
    if (b) await press(b.memoizedProps.testID);
  }
  await press("pause-btn");
  await advance(500);
  await press("pause-btn");
  // Play on a while at top speed (half time, key-mode fast-forward, stands)
  await pressAll(/^speed-/);
  for (let i = 0; i < 40; i++) {
    await advance(1500);
    if (await press("second-half")) await pressAll(/^talk-/);
    if ([...fibers(rootFiber())].some((x) => x.memoizedProps?.testID === "post-continue")) break;
  }
  // Skip to the end if still going, then the post-match screen
  await press("skip-btn");
  await advance(2000);
  await answerAlerts();
  await press("instant-result");
  await advance(500);
  const post = [...fibers(rootFiber())].some((x) => x.memoizedProps?.testID === "post-continue");
  ctx.action = "post-match";
  if (!post) report("sweep", "the match never reached the post-match screen");
  for (const id of ["kick-off", "mode-btn", "camera-btn", "view-stands", "stands-next", "view-pitch", "pause-btn"]) if (!pressed.has(id) && !pressed.has(id.replace(/-[\w]+$/, "-*"))) report("sweep", `match day: no "${id}" to press`);
  quiet.log(`   match day: pressed ${[...pressed].join(" ")}${post ? "; full time reached" : ""}`);
  const acts = collectActions();
  for (const a of acts.slice(0, 40)) {
    ctx.action = a.label;
    await fire(a.run);
    await advance(60);
    await answerAlerts();
    checkTree();
    readErrorLog();
  }
  collectConsole = false;
  await unmountApp();
}

// ─────────────────────────────────────────────────────────────────────────────
async function sweepMain() {
  const want = (process.env.SWEEP || "fresh,world,matchday,weather,custom,oldsave,sacked,playthrough,seasonend,rollover").split(",");
  const tBuild = wall();
  // (a) fresh database career, Premier League, week 1
  const fresh = await h.career("Premier League", "Tottenham");
  // (b) world career a few weeks in, with a loan, mail, results
  let world = await h.worldCareer("ENG1", "Tottenham", true);
  world = (await playWeeks(world, 5)).s;
  world = withLoansAndTransfers(world);
  world = (await playWeeks(world, 2)).s;
  const wm = toNextMatch(world);
  world = wm.s;
  await SQLITE.openDatabaseAsync(); // (sql.js compiles its wasm on a real thread: before the fake clock)
  // A stuck await (a promise nothing will ever resolve) would end node silently: say where instead
  realTimers.setInterval(() => {
    if (wall() - lastProgress > 60000) {
      realLog(`\nSTUCK for 60 s at ${ctx.scenario} / ${ctx.screen} / ${ctx.action}`);
      process.exit(3);
    }
  }, 5000);
  quiet.log(`careers built in ${((wall() - tBuild) / 1000).toFixed(1)} s`);
  installFakeClock();

  const playedMatch = (s) => [...s.matches].reverse().find((m) => m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam));
  const someone = (s) => {
    const t = mine(s);
    const p = t.players[0];
    const other = s.teams.find((x) => x.id !== s.playerTeam && x.players?.length);
    return [
      { name: "PlayerDetail", params: { player: p, team: t } },
      { name: "PlayerDetail", params: { player: other.players[0], team: other } },
      { name: "HeadToHead", params: { oppId: other.id } },
      { name: "Friendlies", params: { oppId: other.id } },
    ];
  };

  if (want.includes("fresh")) await runScenario("fresh PL career, week 1", fresh, { extraStarts: [...someone(fresh), { name: "LeagueSelect" }, { name: "CustomTeam", params: { leagueId: fresh.leagueData?.id, leagueName: "Premier League" } }] });
  if (want.includes("world")) {
    const pm = playedMatch(world);
    await runScenario("world career, week " + world.currentWeek, world, {
      extraStarts: [...someone(world), ...(pm ? [{ name: "MatchDetail", params: { matchId: pm.id } }] : []), { name: "MatchDay", params: { matchId: wm.matchId } }],
    });
  }
  if (want.includes("matchday") && wm.matchId) await matchDayRun(world, wm.matchId, "match day (world career)");
  // The same match in rain, snow and fog at night (weather layer, sky, kits in the stands)
  if (want.includes("weather") && wm.matchId)
    for (const weather of ["heavyRain", "snow", "fog"]) {
      const ws = { ...world, matches: world.matches.map((m) => (m.id === wm.matchId ? { ...m, weather, kickoff: 1200 } : m)) };
      await matchDayRun(ws, wm.matchId, `match day (${weather}, night)`);
    }
  if (want.includes("custom")) {
    const CUSTOM_SCREENS = ["Home", "Squad", "Fixtures", "Club", "ClubLook", "LeagueTable", "Stadium", "Clubhouse", "Office", "Tactics", "Transfers", "Cup", "HeadToHead", "Friendlies", "Mailbox", "Finances"];
    for (const img of [true, false]) {
      let c = await customCareer(img);
      c = (await playWeeks(c, 3)).s;
      const cm = toNextMatch(c);
      c = cm.s;
      await runScenario(`custom team (${img ? "image logo" : "designed crest"}), week ${c.currentWeek}`, c, {
        start: CUSTOM_SCREENS, maxActions: 70, followMax: 1, followActions: 30,
        extraStarts: [...someone(c).slice(0, 1), { name: "MatchDay", params: { matchId: cm.matchId } }],
      });
      if (img && want.includes("matchday") && cm.matchId) await matchDayRun(c, cm.matchId, "match day (custom team, image logo)");
    }
  }
  if (want.includes("oldsave")) {
    const old = asOldSave(world);
    await runScenario("old save (recent fields removed)", old, { maxActions: 60, followMax: 1, followActions: 25, extraStarts: someone(world).slice(0, 1) });
  }
  if (want.includes("sacked")) {
    // The board has had enough: the job-offers modal over every screen
    const JS = h.req("src/utils/jobSecurity.js");
    const sacked = JS.checkJobSecurity({ ...world, managerTrust: 0 });
    if (!sacked.sacked) report("sweep", "could not build a sacked career");
    else await runScenario("sacked", sacked, { start: ["Home", "Squad", "Mailbox"], maxActions: 40, followMax: 1, followActions: 15, mailKinds: false });
  }
  if (want.some((w) => ["rollover", "seasonend", "playthrough"].includes(w))) {
    const tR = wall();
    realClock(() => {});
    let r = await h.worldCareer("ENG1", "Arsenal", true);
    let end = false;
    let late = null;
    for (let i = 0; i < 60 && !end; i++) {
      ({ s: r, ended: end } = await playWeeks(r, 1));
      if (!late && r.currentWeek >= 34) late = toNextMatch(r).s;
    }
    const seasonEnd = r;
    r = await h.nextSeason(r);
    r = (await playWeeks(r, 1)).s;
    fakeClock();
    quiet.log(`season played and rolled over in ${((wall() - tR) / 1000).toFixed(1)} s`);
    if (want.includes("playthrough") && late) await playThrough(late, "play-through: Continue to the next season", 34);
    if (want.includes("seasonend"))
      await runScenario(`season end, week ${seasonEnd.currentWeek}`, seasonEnd, {
        start: ["Home", "Awards", "ClubOverview", "LeagueTable", "Objectives", "Cup", "Squad"], maxActions: 50, followMax: 1, followActions: 20,
      });
    if (want.includes("rollover"))
    await runScenario(`after rollover, season ${r.currentSeason}`, r, {
      start: ["Home", "Squad", "Fixtures", "Transfers", "Club", "Awards", "ClubOverview", "LeagueTable", "Mailbox", "Objectives", "Academy", "Staff", "Sponsors", "Finances", "Cup", "HeadToHead", "ManagerCareer", "Office"],
      maxActions: 60, followMax: 1, followActions: 25,
    });
  }

  // ── Report
  Object.assign(console, quiet);
  if (COVERAGE) {
    const files = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.js$/.test(e.name) && !/\.web\.js$/.test(e.name) && files.push(path.join(d, e.name))));
    ["src/screens", "src/components", "src/ultimate"].forEach((d) => walk(path.join(h.root, d)));
    const never = [];
    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const names = new Set([...src.matchAll(/(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:function\s+([A-Z]\w+)\s*\(|const\s+([A-Z]\w+)\s*=\s*(?:memo\(|React\.memo\(|forwardRef\(|\(\{|\(props|\(\)\s*=>))/g)].map((m) => m[1] || m[2]));
      const miss = [...names].filter((n) => !rendered.has(n));
      if (miss.length) never.push(`${path.relative(h.root, file)}: ${miss.join(", ")}`);
    }
    console.log(`\ncomponents never rendered:\n  ${never.join("\n  ")}`);
  }
  Object.assign(console, quiet);
  if (CONTRAST) {
    const list = [...contrastFindings.values()];
    const byOwner = new Map();
    for (const f of list) {
      const k = `${f.kind}|${f.owner}|${f.fg}|${f.bg || ""}`;
      const e = byOwner.get(k) || { ...f, screens: new Set() };
      e.screens.add(f.screen);
      byOwner.set(k, e);
    }
    console.log(`\nreadability (${TH.getThemeMode()} mode): ${byOwner.size} finding(s)`);
    [...byOwner.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.owner.localeCompare(b.owner)).forEach((f) =>
      console.log(f.kind === "text" ? `  [text ${f.ratio}] ${f.owner}: ${f.fg} (${f.raw}) on ${f.bg} [${f.via}] "${f.sample}"  — ${[...f.screens].slice(0, 3).join(", ")}` : `  [navy] ${f.owner}: ${f.fg} (${f.raw})  — ${[...f.screens].slice(0, 3).join(", ")}`),
    );
  }
  const WARN = new Set(["key", "color"]);
  const crashes = findings.filter((f) => !WARN.has(f.kind));
  const keys = findings.filter((f) => WARN.has(f.kind));
  console.log(`\n${stats.screens} screen visits, ${stats.mounts} mounts, ${stats.actions} actions in ${((wall() - T0) / 1000).toFixed(1)} s`);
  if (keys.length) {
    console.log(`\nwarnings (duplicate keys, invalid colours: ${keys.length}):`);
    keys.forEach((f) => console.log(`  [${f.kind}] ${f.screen}: ${f.message}${f.where ? `  @ ${f.where}` : ""}`));
  }
  if (crashes.length) {
    console.log(`\nCRASHES (${crashes.length}):`);
    crashes.forEach((f) => console.log(`  [${f.kind}] ${f.scenario} / ${f.screen} / ${f.action}\n      ${f.message}${f.where ? `\n      at ${f.where}` : ""}`));
    process.exit(1);
  }
  console.log("\nno crashes found");
  process.exit(0);
}
if (require.main === module)
  sweepMain().catch((e) => {
    Object.assign(console, quiet);
    console.error(e);
    process.exit(1);
  });
// The harness for other UI tests (ui_playthrough.js): required, nothing runs
module.exports = {
  React, act, RN, h, gs, A, ctx, findings, report, quiet, realLog, realTimers, wall, stats, alerts, navLog, storage, SQLITE, ROUTES, TAB_ROUTES, IGNORE_CONSOLE,
  mountApp, unmountApp, showScreen, loadBase, explore, collectActions, fibers, rootFiber, textOf, fire, advance, answerAlerts, fireLayouts, checkTree, readErrorLog,
  screenFor, evt, nameOf, siteOf, seedRandom, installFakeClock, realClock, fakeClock, playWeeks, withEuro, toNextMatch, throughSave, mine, selfTest, sprintf,
  get game() { return game; }, get host() { return host; }, get base() { return base; }, set base(v) { base = v; },
  get queueTarget() { return queueTarget; }, set queueTarget(v) { queueTarget = v; },
  get collectConsole() { return collectConsole; }, set collectConsole(v) { collectConsole = v; },
  get silent() { return silent; }, set silent(v) { silent = v; },
  touchProgress() { lastProgress = wall(); }, get lastProgress() { return lastProgress; },
};

// Switching the fake clock off while a career is simulated (the engine is fine either way; this keeps it fast)
function realClock() {
  Object.assign(global, { setTimeout: realTimers.setTimeout, clearTimeout: realTimers.clearTimeout, setInterval: realTimers.setInterval, clearInterval: realTimers.clearInterval });
  tickingDate = true;
}
function fakeClock() {
  installFakeClock();
}
