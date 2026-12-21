// Quick tab switching: tapping Transfers then another tab straight away must
// land on the new tab. Tabs don't use freezeOnBlur (a quick freeze/unfreeze
// could leave the frozen Transfers screen showing under the new tab); blurred
// tabs are still held still by HoldGameWhenBlurred. The market renders a light
// frame on the tap and builds itself right after (useAfterTransition).
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const src = (f) => fs.readFileSync(path.join(root, f), "utf8");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

const app = src("App.js");
const tabOpts = (app.match(/const TAB_OPTIONS = (\{[^}]*\})/) || [])[1] || "";
ok(tabOpts && !/freezeOnBlur/.test(tabOpts), `tabs don't freeze on blur (${tabOpts})`);
ok(/screenOptions=\{TAB_OPTIONS\}/.test(app), "the tab navigator uses TAB_OPTIONS");
ok(/const guard = \(Screen\) => withScreenBoundary\(holdWhenBlurred\(Screen\)/.test(app), "every tab is still held while blurred (HoldGameWhenBlurred)");
const gc = src("src/context/GameContext.js");
ok(/export function HoldGameWhenBlurred\(\{ active, children \}\)/.test(gc) && /if \(active \|\| !held\.current\) held\.current = game;/.test(gc), "a blurred tab keeps the game state it last saw");

const ts = src("src/screens/TransferScreen.js");
ok(/const TransferScreen = \(props\) => \{\s*(const [^\n]*= use\w+\([^\n]*\s*)*const ready = useAfterTransition\(\);\s*if \(ready\) return <TransferMarket \{\.\.\.props\} \/>;/.test(ts), "Transfers shows its frame first, then the market");
ok(/export default TransferScreen;/.test(ts) && /const TransferMarket = \(\{ navigation, route \}\) =>/.test(ts), "the market itself is unchanged behind the wrapper");

console.log(fails ? `\n${fails} FAILED` : "\nall tab switch checks passed");
process.exit(fails ? 1 : 0);
