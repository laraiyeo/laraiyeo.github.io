/**
 * ThemedAlert — Alert.alert in the game's own colours on Android.
 *
 * Android draws native alerts in the phone's style (white with teal buttons in
 * dark mode). installThemedAlert() sends every Alert.alert to <AlertHost />, a
 * dialog mounted once at the app's root; the calls themselves don't change.
 *   • one at a time: a second alert waits for the first;
 *   • Back (or a tap outside) closes it as on Android: only when the caller
 *     allows it with { cancelable: true }, or when it has a cancel button, or
 *     a single button, which it then presses.
 * iPhones keep the system alert, which follows the mode the app sets
 * (Appearance, below). The browser build has its own version (utils/webAlert.js).
 */
import React, { useEffect, useState } from "react";
import { Alert, Appearance, Modal, Platform, Pressable, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { theme, trackStyles } from "../styles/theme";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import ModalSides from "./ModalSides";

let queue = [];
let notify = null;

export function pushAlert(title, message, buttons, options) {
  const list = Array.isArray(buttons) && buttons.length ? buttons.filter(Boolean) : [{ text: "OK" }];
  queue = [...queue, { id: Date.now() + Math.random(), title, message, buttons: list, options: options || {} }];
  notify?.();
}

export function installThemedAlert() {
  if (Platform.OS !== "android" || Alert.__fmPatched) return;
  Alert.__fmPatched = true;
  const native = Alert.alert;
  // (before the host is mounted, e.g. a start-up error, the native one still works)
  Alert.alert = (...args) => (notify ? pushAlert(...args) : native.apply(Alert, args));
}

/** iPhone system alerts follow the app's own dark / light mode. */
export function useSystemAlertMode(mode) {
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    try {
      Appearance.setColorScheme?.(mode === "light" ? "light" : "dark");
    } catch (e) {
      // (older systems: the alert keeps the phone's mode)
    }
  }, [mode]);
}

export default function AlertHost() {
  const [, tick] = useState(0);
  useEffect(() => {
    notify = () => tick((n) => n + 1);
    return () => {
      notify = null;
    };
  }, []);
  const a = queue[0];
  if (!a) return null;

  const close = (then) => {
    queue = queue.slice(1);
    tick((n) => n + 1);
    // After the dialog has gone, so a button may open another one or navigate
    if (then) setTimeout(then, 0);
  };
  const cancel = a.buttons.find((b) => b.style === "cancel");
  const dismiss = () => {
    if (a.options.cancelable) return close(a.options.onDismiss);
    if (cancel) return close(cancel.onPress);
    if (a.buttons.length === 1) close(a.buttons[0].onPress);
  };
  // Two short answers sit side by side; more or longer ones are stacked, cancel last
  const row = a.buttons.length <= 2 && a.buttons.every((b) => String(b.text || "").length <= 16);
  const shown = row ? a.buttons : [...a.buttons.filter((b) => b !== cancel), ...(cancel ? [cancel] : [])];
  const lead = a.buttons.filter((b) => b !== cancel && b.style !== "destructive").slice(-1)[0];

  return (
    <Modal transparent visible animationType="fade" onRequestClose={dismiss} statusBarTranslucent navigationBarTranslucent supportedOrientations={MODAL_ORIENTATIONS}><ModalSides>
      <Pressable style={styles.shade} onPress={dismiss}>
        <Pressable style={styles.box} onPress={() => {}} testID="app-alert" accessibilityViewIsModal accessibilityRole="alert">
          <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
            {a.title ? <Text style={styles.title}>{a.title}</Text> : null}
            {a.message ? <Text style={styles.message}>{a.message}</Text> : null}
          </ScrollView>
          <View style={[styles.buttons, row && styles.buttonsRow]}>
            {shown.map((b, i) => {
              const danger = b.style === "destructive";
              const main = b === lead;
              return (
                <TouchableOpacity
                  key={`${b.text}-${i}`}
                  testID={`app-alert-${i}`}
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  style={[styles.btn, row && { flex: 1 }, main && styles.btnMain, danger && styles.btnDanger]}
                  onPress={() => close(b.onPress)}
                >
                  <Text style={[styles.btnText, main && { color: "#FFFFFF" }, danger && { color: theme.colors.error }]}>{b.text || "OK"}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </ModalSides></Modal>
  );
}

const styles = trackStyles({
  shade: { flex: 1, alignItems: "center", justifyContent: "center", padding: 26, backgroundColor: "rgba(0,0,0,0.62)" },
  box: { width: "100%", maxWidth: 420, maxHeight: "86%", padding: 20, borderRadius: 20, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  message: { marginTop: 8, fontSize: 14, lineHeight: 21, color: theme.colors.textSecondary },
  buttons: { marginTop: 18, gap: 8 },
  buttonsRow: { flexDirection: "row" },
  btn: { alignItems: "center", justifyContent: "center", minHeight: 46, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  btnMain: { backgroundColor: theme.colors.accent },
  btnDanger: { backgroundColor: theme.alpha(theme.colors.error, 0.16) },
  btnText: { fontSize: 14, fontWeight: "800", textAlign: "center", color: theme.colors.textPrimary },
});
