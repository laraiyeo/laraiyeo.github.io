// Theme: SportsHeart red, dark and light mode (styles/theme.js), light-mode
// text (styles/lightText.js), the saved choice and the app icon
// (utils/themeMode.js, services/AppIconService.js), the Appearance setting,
// and the app.json / index.js wiring.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const React = require("react");
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  } else if (process.env.V) console.log("  ok", m);
};

// ── Stubs: react-native, storage, the icon module (records what it was asked)
const stubDir = path.join(__dirname, "_stubs");
const storage = new Map();
const iconCalls = [];
let currentIcon = "DEFAULT";
const origResolve = Module._resolveFilename;
const origLoad = Module._load;
const VIRTUAL = [
  "@react-native-async-storage/async-storage",
  "nixa-expo-dynamic-app-icon",
  "expo-constants",
  "react-native-safe-area-context",
];
Module._resolveFilename = function (r, parent, ...rest) {
  if (r === "react-native") return path.join(stubDir, "react-native.js");
  if (r === "react-native-svg") return path.join(stubDir, "svg.js");
  if (r === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (/components[\\/]UI$/.test(r)) return path.join(stubDir, "ui.js");
  if (VIRTUAL.includes(r) || /context[\\/]GameContext$/.test(r)) return r;
  return origResolve.call(this, r, parent, ...rest);
};
let gameState = null;
Module._load = function (r, parent, ...rest) {
  if (r === "@react-native-async-storage/async-storage")
    return {
      __esModule: true,
      default: {
        getItem: async (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: async (k, v) => void storage.set(k, v),
      },
    };
  if (r === "nixa-expo-dynamic-app-icon")
    return {
      setAppIcon: async (name, fallback) => (
        iconCalls.push([name, fallback]),
        (currentIcon = name),
        name
      ),
      getAppIcon: async () => currentIcon,
    };
  if (r === "expo-constants")
    return {
      __esModule: true,
      default: { executionEnvironment: "standalone" },
    };
  if (r === "react-native-safe-area-context")
    return {
      useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }),
    };
  if (/context[\\/]GameContext$/.test(r))
    return { useGame: () => ({ state: gameState, dispatch: () => {} }) };
  return origLoad.call(this, r, parent, ...rest);
};

const RN = require(path.join(stubDir, "react-native.js"));
const TH = h.req("src/styles/theme.js");
// (no runtime StyleSheet patch here: the screens' sheets are tracked in their source)
const LT = h.req("src/styles/lightText.js");
const TM = h.req("src/utils/themeMode.js");
const ICON = h.req("src/services/AppIconService.js");
const { theme } = TH;

const lum = (c) => {
  const f = (v) =>
    (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const contrast = (a, b) => {
  const x = lum(TH.parseColor(a));
  const y = lum(TH.parseColor(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const key = (v) => {
  const c = TH.parseColor(v);
  return c ? `${c.r},${c.g},${c.b}` : null;
};

(async () => {
  console.log("== SportsHeart red");
  ok(
    TH.SPORTSHEART_RED.primary === "#dc2626" ||
      TH.SPORTSHEART_RED.primary.toUpperCase() === "#DC2626",
    `brand red is SportsHeart's (${TH.SPORTSHEART_RED.primary})`,
  );
  const dark = TH.themeColorsFor("dark");
  const light = TH.themeColorsFor("light");
  ok(
    dark.accent.toUpperCase() === "#DC2626" &&
      light.accent.toUpperCase() === "#DC2626",
    "accent is red in both modes",
  );
  ok(
    dark.primary === "#121212" &&
      dark.surface === "#1E1E1E" &&
      light.primary === "#F5F5F5",
    "SportsHeart neutrals (#121212 / #1E1E1E, light #F5F5F5)",
  );
  ok(
    JSON.stringify(Object.keys(dark).sort()) ===
      JSON.stringify(Object.keys(light).sort()),
    "both modes have the same tokens",
  );
  ok(
    !Object.values(dark).some((v) => /00E08A|00B36E/i.test(String(v))),
    "no emerald left in the tokens",
  );

  // A colour must say which token it is: same value in one mode → same value in the other
  const pairs = (from, to) => {
    const m = new Map();
    let clash = null;
    for (const k of Object.keys(from)) {
      const a = key(from[k]);
      const b = key(to[k]);
      if (!a || !b || a === b) continue; // (fixed in both modes: not tracked)
      if (m.has(a) && m.get(a) !== b) clash = `${k} (${from[k]})`;
      m.set(a, b);
    }
    return clash;
  };
  ok(
    !pairs(dark, light),
    `dark → light is unambiguous (${pairs(dark, light) || "ok"})`,
  );
  ok(
    !pairs(light, dark),
    `light → dark is unambiguous (${pairs(light, dark) || "ok"})`,
  );
  ok(
    contrast(light.textPrimary, light.surface) > 12 &&
      contrast(dark.textPrimary, dark.surface) > 12,
    "body text reads in both modes",
  );
  ok(
    contrast(light.textSecondary, light.surface) > 4.5 &&
      contrast(dark.textSecondary, dark.surface) > 4.5,
    "secondary text reads in both modes",
  );
  ok(contrast("#FFFFFF", dark.accent) > 4.4, "white on the red button");
  ok(
    contrast(light.gold, light.surface) > contrast(dark.gold, light.surface),
    "game colours are deeper in light mode",
  );

  console.log("== switching mode retints what's already built");
  ok(TH.getThemeMode() === "dark", "starts in dark mode");
  const sheet = TH.trackStyles({
    card: {
      backgroundColor: theme.colors.surface,
      borderColor: "rgba(255,255,255,0.08)",
    },
    title: { color: theme.colors.textPrimary },
    soft: { backgroundColor: theme.alpha(theme.colors.accent, 0.2) },
    kept: { color: "#C8C8C8", backgroundColor: "#111111" },
    legacy: { backgroundColor: "#00E08A", color: "rgba(0,224,138,0.5)" },
  });
  ok(
    sheet.legacy.backgroundColor.toUpperCase() === "#DC2626" &&
      /rgba\(220, ?38, ?38, ?0\.5\)/.test(sheet.legacy.color),
    `old emerald becomes red, alpha kept (${sheet.legacy.color})`,
  );
  const MAP = TH.themed({
    W: theme.colors.win,
    L: theme.colors.loss,
    nested: { ok: { color: theme.colors.textSecondary } },
  });
  const heroBefore = theme.gradients.hero;
  // React Native deep-freezes every style object it is handed in development:
  // these have "been on screen"
  const deepFreeze = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
  const cardBefore = sheet.card;
  Object.keys(sheet).forEach((k) => deepFreeze(sheet[k]));
  deepFreeze(MAP.nested);
  deepFreeze(theme.gradients.hero);
  deepFreeze(theme.typography.h1);
  const seen = [];
  const off = TH.onThemeChange((m) => seen.push(m));
  ok(TH.applyThemeMode("light") === true, "applyThemeMode('light') switches");
  ok(TH.applyThemeMode("light") === false, "…and again is a no-op");
  ok(seen.join() === "light", "listeners told once");
  ok(
    sheet.card.backgroundColor === light.surface &&
      sheet.title.color === light.textPrimary,
    "StyleSheet entries follow the mode, even frozen ones (React Native in development)",
  );
  ok(sheet.card !== cardBefore && Object.isFrozen(cardBefore) && cardBefore.backgroundColor === dark.surface, "…as new objects (the frozen one is left as it was)");
  ok(
    /rgba\(0, ?0, ?0,/.test(sheet.card.borderColor),
    `faint white borders turn to faint black (${sheet.card.borderColor})`,
  );
  ok(
    TH.parseColor(sheet.soft.backgroundColor).a > 0.19 &&
      key(sheet.soft.backgroundColor) === key(light.accent),
    "an alpha of a token keeps its alpha",
  );
  ok(
    sheet.kept.color === "#C8C8C8" && sheet.kept.backgroundColor === "#111111",
    "non-token colours stay as they are",
  );
  ok(
    MAP.W === light.win && MAP.nested.ok.color === light.textSecondary,
    "themed() maps follow the mode (nested too)",
  );
  ok(
    theme.colors.primary === light.primary &&
      theme.gradients.hero !== heroBefore &&
      theme.gradients.hero[0] === "#FEFEFE",
    "theme.colors updated in place, gradients as new arrays",
  );
  ok(theme.typography.h1.color === light.textPrimary, "typography follows");
  ok(
    TH.tone(TH.themeColorsFor("dark").gold) === light.gold,
    "tone() deepens a game colour on light",
  );
  const navyLight = theme.legible("#132257");
  const whiteLight = theme.legible("#FFFFFF");
  ok(
    navyLight === "#132257" && contrast(whiteLight, light.surface) >= 3,
    `legible(): a white kit name darkened on light (${whiteLight})`,
  );
  TH.applyThemeMode("dark");
  const navyDark = theme.legible("#132257");
  ok(
    contrast(navyDark, dark.surface) >= 3 &&
      theme.legible("#FFFFFF") === "#FFFFFF",
    `legible(): a navy kit name lightened on dark (${navyDark})`,
  );
  ok(
    sheet.card.backgroundColor === dark.surface &&
      sheet.card.borderColor.replace(/\s/g, "") === "rgba(255,255,255,0.08)",
    "…and back to dark exactly",
  );
  ok(
    MAP.L === dark.loss && theme.typography.h1.color === dark.textPrimary,
    "maps and typography back to dark",
  );
  off();

  console.log("== light-mode text");
  const r1 = LT.readableOnLight("#FFC94A");
  ok(
    contrast(r1, "#FFFFFF") >= 3,
    `bright gold text deepened on white (${r1}, ${contrast(r1, "#FFFFFF").toFixed(2)}:1)`,
  );
  ok(
    LT.readableOnLight("#999999") === "#999999" &&
      LT.readableOnLight("#FFFFFF") === "#FFFFFF",
    "greys and white untouched",
  );
  ok(
    LT.readableOnLight("#B91C1C").toUpperCase() === "#B91C1C",
    "already readable colours untouched",
  );

  console.log("== saved choice and the app icon");
  ok(TM.THEME_MODE_KEY === "fm.themeMode", "saved under fm.themeMode");
  ok(
    ICON.iconNameFor(true) === "icon_dark" &&
      ICON.iconNameFor(false) === "icon_light",
    "icon names like SportsHeart's (icon_dark / icon_light)",
  );
  ok((await TM.loadThemeMode()) === "dark", "nothing saved → dark");
  ok(
    iconCalls.length === 0,
    "dark on the default (dark) icon: no icon change (iOS alerts on every change)",
  );
  ok(
    (await TM.setThemeMode("light")) === "light" &&
      TH.getThemeMode() === "light",
    "setThemeMode('light')",
  );
  ok(storage.get("fm.themeMode") === "light", "choice saved");
  ok(
    iconCalls.length === 1 &&
      iconCalls[0][0] === "icon_light" &&
      iconCalls[0][1] === "DEFAULT",
    `icon → icon_light (${JSON.stringify(iconCalls)})`,
  );
  await TM.setThemeMode("light");
  ok(iconCalls.length === 1, "same mode again: icon not re-set");
  TH.applyThemeMode("dark");
  ok(
    (await TM.loadThemeMode()) === "light" && TH.getThemeMode() === "light",
    "the saved mode is applied on load",
  );
  await TM.toggleThemeMode();
  ok(
    TH.getThemeMode() === "dark" &&
      storage.get("fm.themeMode") === "dark" &&
      iconCalls[iconCalls.length - 1][0] === "icon_dark",
    "toggle back → dark, saved, icon_dark icon",
  );
  ok(
    TM.THEME_MODES.map((m) => m.key).join() === "dark,light",
    "two modes offered",
  );

  console.log("== Appearance in Settings");
  Module._resolveFilename = origResolve;
  Module._load = origLoad;
  let s = await h.worldCareer("ENG1", "Tottenham", true);
  gameState = s;
  const render = (fresh = true) => {
    const file = path.join(h.root, "src/screens/SettingsScreen.js");
    if (fresh) delete require.cache[file];
    const err = console.error;
    console.error = () => {};
    Module._resolveFilename = function (r, parent, ...rest) {
      if (r === "react-native") return path.join(stubDir, "react-native.js");
      if (r === "react-native-svg") return path.join(stubDir, "svg.js");
      if (r === "@expo/vector-icons") return path.join(stubDir, "icons.js");
      if (/components[\\/]UI$/.test(r)) return path.join(stubDir, "ui.js");
      if (
        r === "react-native-safe-area-context" ||
        r === "@react-native-async-storage/async-storage" ||
        /context[\\/]GameContext$/.test(r)
      )
        return r;
      return origResolve.call(this, r, parent, ...rest);
    };
    Module._load = function (r, parent, ...rest) {
      if (r === "react-native-safe-area-context")
        return {
          useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }),
        };
      if (r === "@react-native-async-storage/async-storage")
        return {
          __esModule: true,
          default: { getItem: async () => null, setItem: async () => {} },
        };
      if (/utils[\\/]worldFlow$/.test(r))
        return { startNextSeason: () => null };
      if (/context[\\/]GameContext$/.test(r))
        return { useGame: () => ({ state: gameState, dispatch: () => {} }) };
      return origLoad.call(this, r, parent, ...rest);
    };
    try {
      const { renderToStaticMarkup } = require("react-dom/server");
      const S = h.req("src/screens/SettingsScreen.js").default;
      return renderToStaticMarkup(
        React.createElement(S, {
          navigation: {
            canGoBack: () => true,
            goBack: () => {},
            navigate: () => {},
            reset: () => {},
            setOptions: () => {},
          },
          route: { params: {} },
        }),
      );
    } catch (e) {
      return `render error: ${e.message}`;
    } finally {
      console.error = err;
      Module._resolveFilename = origResolve;
      Module._load = origLoad;
    }
  };
  const html = render();
  ok(!/^render error/.test(html), `Settings renders (${html.slice(0, 120)})`);
  ok(
    /settings-appearance/.test(html) &&
      /settings-theme-dark/.test(html) &&
      /settings-theme-light/.test(html),
    "Appearance: Dark and Light options",
  );
  TH.applyThemeMode("light");
  const htmlLight = render(false); // same module, built in dark mode: a live switch
  ok(
    !/^render error/.test(htmlLight) && /settings-theme-light/.test(htmlLight),
    "Settings renders in light mode",
  );
  // Its StyleSheet (built in dark mode) now shows light surfaces and text
  const bgDark = (v) => new RegExp(`background-color:\\s*${v}`, "i");
  ok(bgDark(light.surface).test(htmlLight) && !bgDark(dark.surface).test(htmlLight), "Settings' StyleSheet cards turn light (no dark surfaces left)");
  ok(new RegExp(`color:\\s*${light.textPrimary}`, "i").test(htmlLight), "…with dark text");
  ok(/settings-theme-icon-dark/.test(html) && /settings-theme-icon-light/.test(html), "the Dark and Light bubbles show an app icon each");
  ok(/preview-dark\.png$/.test(ICON.ICON_PREVIEWS.dark.uri) && /preview-light\.png$/.test(ICON.ICON_PREVIEWS.light.uri) && fs.existsSync(ICON.ICON_PREVIEWS.dark.uri) && fs.existsSync(ICON.ICON_PREVIEWS.light.uri), "…the dark and light icon images");
  TH.applyThemeMode("dark");

  console.log("== every screen's StyleSheet follows the mode (trackStyles in the source)");
  {
    const left = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const f = path.join(d, e.name);
      if (e.isDirectory()) return walk(f);
      if (!f.endsWith(".js") || /styles[\\/]theme\.js$/.test(f)) return;
      const src = fs.readFileSync(f, "utf8");
      // module level: not indented
      src.split(/\r?\n/).forEach((l, i) => { if (/^(const|let|var|export const) \w+ = StyleSheet\.create\(/.test(l)) left.push(`${path.relative(h.root, f)}:${i + 1}`); });
    });
    walk(path.join(h.root, "src"));
    ok(left.length === 0, `no module-level StyleSheet.create left: use trackStyles from styles/theme (${left.slice(0, 5).join(", ") || "none"})`);
  }

  console.log("== wiring");
  const root = h.root;
  const appJson = JSON.parse(
    fs.readFileSync(path.join(root, "app.json"), "utf8"),
  ).expo;
  const plugin = (appJson.plugins || []).find(
    (p) => (Array.isArray(p) ? p[0] : p) === "nixa-expo-dynamic-app-icon",
  );
  ok(
    !!plugin && plugin[1] && plugin[1].icon_dark && plugin[1].icon_light,
    "app.json: dynamic icon plugin with icon_dark and icon_light",
  );
  for (const n of ["icon_dark", "icon_light"]) {
    const img = plugin && plugin[1][n] && plugin[1][n].image;
    ok(
      !!img && fs.existsSync(path.join(root, img)),
      `${n} icon file exists (${img})`,
    );
  }
  ok(
    appJson.userInterfaceStyle === "automatic",
    "userInterfaceStyle automatic",
  );
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  ok(
    pkg.main === "index.js" && pkg.dependencies["nixa-expo-dynamic-app-icon"],
    "package.json: index.js entry and the icon module",
  );
  const idx = fs.readFileSync(path.join(root, "index.js"), "utf8");
  ok(
    idx.indexOf("installStyleTracking()") > -1 &&
      idx.indexOf("installStyleTracking()") < idx.indexOf('require("./App")'),
    "index.js tracks styles before the app loads",
  );
  ok(/loadThemeMode/.test(idx), "index.js loads the saved mode first");
  const app = fs.readFileSync(path.join(root, "App.js"), "utf8");
  ok(
    /key=\{mode\}/.test(app) && /initialState=\{lastNavState\}/.test(app),
    "App remounts navigation on a switch, on the same screen",
  );

  Module._resolveFilename = origResolve;
  Module._load = origLoad;
  console.log(fails ? `\n${fails} FAILED` : "\nall theme checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.log("CRASH", e.stack);
  process.exit(1);
});
