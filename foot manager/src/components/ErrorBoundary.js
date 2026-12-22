/**
 * ErrorBoundary — catches render errors so one bad screen can't close the app.
 *
 *  <AppErrorBoundary navigationRef>  top level: full recovery screen (retry,
 *                                    return home, copy error); also shown for
 *                                    uncaught JS errors (errorLog.js)
 *  withScreenBoundary(Screen)        per screen: the rest of the app keeps
 *                                    working; retry or go back / home
 */
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, Share } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { logError, errorReport, onFatalError, installGlobalErrorHandler } from "../utils/errorLog";

// SportsHeart's dark neutrals and red (theme.js values: light mode retints them)
const C = {
  bg: "#121212",
  card: "#1E1E1E",
  border: "#363636",
  text: "#FAFAFA",
  dim: "#CCCCCC",
  accent: "#DC2626",
  warn: "#FF5C7A",
};

async function copyText(text) {
  try {
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return "Copied";
    }
    await Share.share({ message: text });
    return null;
  } catch {
    return "Could not copy";
  }
}

function Fallback({ title, error, info, actions, compact }) {
  const [note, setNote] = React.useState(null);
  const [showDetails, setShowDetails] = React.useState(false);
  const message = error?.message || String(error || "Unknown error");
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.card}>
        <Text style={styles.kicker}>SOMETHING WENT WRONG</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>Your career is safe: the last autosave is kept. You can try again or carry on from somewhere else.</Text>
        <TouchableOpacity onPress={() => setShowDetails((v) => !v)}>
          <Text style={styles.link}>{showDetails ? "Hide details" : "Show details"}</Text>
        </TouchableOpacity>
        {showDetails && (
          <ScrollView showsVerticalScrollIndicator={false} style={styles.details}>
            <Text style={styles.mono} selectable>
              {message}
              {"\n"}
              {String(error?.stack || "").split("\n").slice(0, 8).join("\n")}
            </Text>
          </ScrollView>
        )}
        <View style={styles.row}>
          {actions.map((a, i) => (
            <TouchableOpacity key={a.label} testID={a.testID} style={[styles.btn, i === 0 && styles.btnPrimary]} onPress={a.onPress}>
              <Text style={[styles.btnText, i === 0 && styles.btnTextPrimary]}>{a.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.btn}
            onPress={async () => setNote(await copyText(errorReport(error, info)))}
          >
            <Text style={styles.btnText}>Copy error</Text>
          </TouchableOpacity>
        </View>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    </View>
  );
}

/** Top-level boundary: wraps the whole navigation tree. */
export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null, key: 0, globalError: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    logError("render", error, info?.componentStack?.split("\n").filter(Boolean)[0]);
    this.setState({ info });
  }

  componentDidMount() {
    if (this.props.catchGlobal === false) return;
    installGlobalErrorHandler();
    // Uncaught errors outside rendering (timers, handlers) leave the screens
    // mounted: show the recovery card over them instead of closing the app.
    this.unsub = onFatalError((error) => this.setState({ globalError: error }));
  }

  componentWillUnmount() {
    this.unsub?.();
  }

  reset = () => this.setState((s) => ({ error: null, info: null, globalError: null, key: s.key + 1 }));

  goHome = () => {
    const nav = this.props.navigationRef;
    this.reset();
    // Navigate after the tree has been rebuilt
    setTimeout(() => {
      try {
        if (nav?.isReady?.()) nav.reset({ index: 0, routes: [{ name: "Main", params: { screen: "Home" } }] });
      } catch (e) {
        logError("render", e, "return home");
      }
    }, 0);
  };

  render() {
    if (this.state.error) {
      return (
        <Fallback
          title="The game hit an unexpected error"
          error={this.state.error}
          info={this.state.info}
          actions={[
            { label: "Retry", onPress: this.reset, testID: "error-retry" },
            { label: "Return home", onPress: this.goHome, testID: "error-home" },
          ]}
        />
      );
    }
    const ge = this.state.globalError;
    return (
      <View style={styles.fill}>
        <React.Fragment key={this.state.key}>{this.props.children}</React.Fragment>
        {ge ? (
          <View style={styles.overlay}>
            <Fallback
              title="Something failed in the background"
              error={ge}
              actions={[
                { label: "Continue", onPress: () => this.setState({ globalError: null }), testID: "error-continue" },
                { label: "Return home", onPress: this.goHome, testID: "error-home" },
              ]}
            />
          </View>
        ) : null}
      </View>
    );
  }
}

class ScreenBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null, key: 0 };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    logError("render", error, `${this.props.name}: ${info?.componentStack?.split("\n").filter(Boolean)[0] || ""}`);
    this.setState({ info });
  }

  reset = () => this.setState((s) => ({ error: null, info: null, key: s.key + 1 }));

  leave = () => {
    const nav = this.props.navigation;
    this.reset();
    try {
      if (nav?.canGoBack?.()) nav.goBack();
      else nav?.navigate?.("Main", { screen: "Home" });
    } catch (e) {
      logError("render", e, "leave screen");
    }
  };

  render() {
    if (this.state.error) {
      return (
        <Fallback
          compact
          title={`${this.props.name || "This screen"} couldn't be shown`}
          error={this.state.error}
          info={this.state.info}
          actions={[
            { label: "Retry", onPress: this.reset, testID: "screen-error-retry" },
            { label: this.props.navigation?.canGoBack?.() ? "Go back" : "Home", onPress: this.leave, testID: "screen-error-leave" },
          ]}
        />
      );
    }
    return <React.Fragment key={this.state.key}>{this.props.children}</React.Fragment>;
  }
}

const wrapped = new WeakMap();
/** Stable per-component wrapper (safe to call inline in navigator JSX). */
export function withScreenBoundary(Screen, name) {
  if (!Screen) return Screen;
  const hit = wrapped.get(Screen);
  if (hit) return hit;
  const label = name || Screen.displayName || Screen.name || "Screen";
  const Guarded = (props) => (
    <ScreenBoundary name={props.route?.name || label} navigation={props.navigation}>
      <Screen {...props} />
    </ScreenBoundary>
  );
  Guarded.displayName = `Guarded(${label})`;
  wrapped.set(Screen, Guarded);
  return Guarded;
}

const styles = trackStyles({
  fill: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(12,12,12,0.92)" },
  wrap: { flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", padding: 20 },
  wrapCompact: { paddingTop: 80 },
  card: { width: "100%", maxWidth: 480, backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 18 },
  kicker: { fontSize: 11, fontWeight: "800", letterSpacing: 2, color: C.warn },
  title: { fontSize: 19, fontWeight: "900", color: C.text, marginTop: 6 },
  body: { fontSize: 13, color: C.dim, marginTop: 8, lineHeight: 18 },
  link: { fontSize: 12, color: C.accent, fontWeight: "700", marginTop: 10 },
  details: { maxHeight: 180, marginTop: 8, backgroundColor: C.bg, borderRadius: 8, padding: 8 },
  mono: { fontSize: 11, color: C.dim, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  btnPrimary: { backgroundColor: C.accent, borderColor: C.accent },
  btnText: { fontSize: 13, fontWeight: "800", color: C.text },
  btnTextPrimary: { color: "#FFFFFF" },
  note: { fontSize: 12, color: C.dim, marginTop: 8 },
});
