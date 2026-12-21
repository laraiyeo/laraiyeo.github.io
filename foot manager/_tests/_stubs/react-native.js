// Minimal react-native stand-in for rendering views in node tests.
const host = (name) => name;
module.exports = {
  View: host("View"), Text: host("Text"), TouchableOpacity: host("TouchableOpacity"), Pressable: host("Pressable"),
  ScrollView: host("ScrollView"), FlatList: host("FlatList"), Image: host("Image"), Modal: host("Modal"), Switch: host("Switch"),
  TextInput: host("TextInput"), ActivityIndicator: host("ActivityIndicator"),
  StyleSheet: { create: (o) => o, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {}, flatten: (x) => x },
  Platform: { OS: "ios", select: (o) => o.ios ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  Alert: { alert: () => {} },
  Animated: { View: host("Animated.View"), Value: function () { this.setValue = () => {}; } },
};
