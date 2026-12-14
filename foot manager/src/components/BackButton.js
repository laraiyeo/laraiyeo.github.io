import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Floating back chevron for stack screens whose own header has none. */
export function BackButton({ navigation }) {
  const insets = useSafeAreaInsets();
  if (!navigation?.canGoBack()) return null;
  return (
    <TouchableOpacity
      testID="screen-back"
      onPress={() => navigation.goBack()}
      style={[styles.btn, { top: insets.top + 8 }]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

export function withBackButton(Screen) {
  const Wrapped = (props) => (
    <View style={{ flex: 1 }}>
      <Screen {...props} />
      <BackButton navigation={props.navigation} />
    </View>
  );
  Wrapped.displayName = `WithBack(${Screen.displayName || Screen.name || "Screen"})`;
  return Wrapped;
}

const styles = StyleSheet.create({
  btn: {
    position: "absolute",
    left: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    zIndex: 50,
  },
});
