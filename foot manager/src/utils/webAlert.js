import { Alert, Platform } from "react-native";

/**
 * react-native-web ships Alert.alert as a no-op, which silently breaks every
 * confirmation dialog in the browser build. Map it onto window.alert/confirm.
 */
export function installWebAlert() {
  if (Platform.OS !== "web" || typeof window === "undefined" || Alert.__fmPatched) return;
  Alert.__fmPatched = true;
  Alert.alert = (title, message, buttons) => {
    const text = [title, message].filter(Boolean).join("\n\n");
    const list = Array.isArray(buttons) && buttons.length ? buttons : [{ text: "OK" }];
    const cancel = list.find((b) => b.style === "cancel");
    const actions = list.filter((b) => b !== cancel);
    if (list.length === 1) {
      window.alert(text);
      list[0].onPress && list[0].onPress();
      return;
    }
    for (const b of actions) {
      const prompt = actions.length > 1 ? `${text}\n\n→ ${b.text}?` : text;
      if (window.confirm(prompt)) {
        b.onPress && b.onPress();
        return;
      }
    }
    cancel && cancel.onPress && cancel.onPress();
  };
}
