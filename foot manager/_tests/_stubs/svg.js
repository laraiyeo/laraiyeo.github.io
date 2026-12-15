// Minimal react-native-svg stand-in for node tests.
const host = (name) => name;
module.exports = {
  __esModule: true,
  default: host("Svg"),
  Svg: host("Svg"), Defs: host("Defs"), LinearGradient: host("LinearGradient"), Stop: host("Stop"),
  Path: host("Path"), Circle: host("Circle"), Line: host("Line"), Text: host("SvgText"), Rect: host("Rect"), G: host("G"),
};
