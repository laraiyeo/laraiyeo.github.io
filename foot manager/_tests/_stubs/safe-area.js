// Minimal react-native-safe-area-context stand-in for node render tests:
// no notch, no home bar (the real module needs native code).
const ZERO = { top: 0, bottom: 0, left: 0, right: 0 };
module.exports = {
  useSafeAreaInsets: () => ZERO,
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  SafeAreaProvider: ({ children }) => children,
  SafeAreaView: "SafeAreaView",
  initialWindowMetrics: { insets: ZERO, frame: { x: 0, y: 0, width: 390, height: 844 } },
};
