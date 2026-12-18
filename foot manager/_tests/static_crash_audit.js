// Static crash audit: mechanical checks a node render sweep can't catch.
//  1. every navigation target (navigate/push/replace/reset, nested {screen})
//     is a route registered in App.js (stack or tab)
//  2. every named/default import of a project module exists (AST, follows
//     export * / re-exports); named imports from react-native,
//     react-native-svg, reanimated and gesture-handler exist in the package
//  3. no bare strings/numbers as children of View-like host elements
//     ("Text strings must be rendered within a <Text> component" — a native
//     red screen / crash, fine on web), incl. `{n.length && <X/>}`
//  4. Rules of Hooks: no hook call after an early return, inside a condition,
//     loop or nested callback of a component / custom hook
//  5. Animated interpolate inputRange literals are non-decreasing
//  6. no import cycle whose members use each other's bindings at module-eval
//  7. gameActions.X / clubActions.X exist; literal dispatch types have a reducer case
//  8. stands camera / chart / pitch geometry stays finite on degenerate input
//     (NaN in an SVG path closes the app on Android; NaN transform on iOS)
// Only files reachable from App.js are audited (dead files are listed).
// Run: node _tests/static_crash_audit.js
const fs = require("fs"); const path = require("path");
const parser = require("@babel/parser"); const traverse = require("@babel/traverse").default;
const root = path.join(__dirname, "..");
const parse = (src, f) => parser.parse(src, { sourceType: "module", plugins: ["jsx", "flow", "classProperties", "optionalChaining", "nullishCoalescingOperator"], errorRecovery: true, sourceFilename: f });
const asts = new Map();
const ast = (f) => { if (!asts.has(f)) asts.set(f, parse(fs.readFileSync(path.join(root, f), "utf8"), f)); return asts.get(f); };
const resolve = (from, spec) => { for (const c of [spec + ".js", spec + "/index.js", spec]) { const p = path.join(path.dirname(from), c); if (fs.existsSync(path.join(root, p)) && fs.statSync(path.join(root, p)).isFile()) return p; } return null; };
// Only the code the app actually ships: files reachable from App.js
// (static imports, require() and import()); dead files are listed, not audited.
const files = [];
(function reach(f) {
  if (files.includes(f)) return; files.push(f);
  traverse(ast(f), {
    ImportDeclaration(p) { const t = p.node.source.value.startsWith(".") && resolve(f, p.node.source.value); if (t && t.endsWith(".js")) reach(t); },
    ExportAllDeclaration(p) { const t = resolve(f, p.node.source.value); if (t) reach(t); },
    ExportNamedDeclaration(p) { const s = p.node.source?.value; const t = s && s.startsWith(".") && resolve(f, s); if (t) reach(t); },
    CallExpression(p) { const c = p.node.callee; const a = p.node.arguments[0]; if ((c.name === "require" || c.type === "Import") && a?.type === "StringLiteral" && a.value.startsWith(".")) { const t = resolve(f, a.value); if (t && t.endsWith(".js")) reach(t); } },
  });
})("App.js");
const problems = [];
const bad = (kind, f, node, msg) => problems.push(`${kind} ${f.replace(/\\/g, "/")}:${node?.loc?.start?.line ?? "?"} ${msg}`);

// ---------- 1. navigation targets ----------
const routes = new Set(); const tabRoutes = new Set();
traverse(ast("App.js"), { JSXOpeningElement(p) {
  const n = p.node.name; if (n.type !== "JSXMemberExpression" || n.property.name !== "Screen") return;
  const a = p.node.attributes.find((x) => x.name?.name === "name"); if (a?.value?.type !== "StringLiteral") return;
  routes.add(a.value.value); if (n.object.name === "Tab") tabRoutes.add(a.value.value);
} });
const literals = (node) => {
  if (!node) return [];
  if (node.type === "StringLiteral") return [node.value];
  if (node.type === "ConditionalExpression") return [...literals(node.consequent), ...literals(node.alternate)];
  if (node.type === "LogicalExpression") return [...literals(node.left), ...literals(node.right)];
  return [];
};
const objProp = (obj, key) => obj?.type === "ObjectExpression" ? obj.properties.find((p) => (p.key?.name || p.key?.value) === key)?.value : null;
const checkRoute = (f, node, name, nested) => {
  if (!routes.has(name)) bad("NAV", f, node, `navigates to unregistered route "${name}"`);
  if (nested) for (const s of literals(objProp(nested, "screen"))) if (!tabRoutes.has(s)) bad("NAV", f, node, `nested screen "${s}" is not a tab`);
};
for (const f of files) traverse(ast(f), { CallExpression(p) {
  const c = p.node.callee; if (c.type !== "MemberExpression" && c.type !== "OptionalMemberExpression") return;
  const m = c.property.name; const [a0, a1] = p.node.arguments;
  if (!/nav/i.test(p.get("callee.object").toString())) return;
  if (["navigate", "push", "replace"].includes(m)) {
    if (a0?.type === "ObjectExpression") { for (const n of literals(objProp(a0, "name"))) checkRoute(f, p.node, n, objProp(a0, "params")); return; }
    for (const n of literals(a0)) checkRoute(f, p.node, n, a1);
  } else if (m === "reset" && a0?.type === "ObjectExpression") {
    const r = objProp(a0, "routes"); for (const el of r?.elements || []) for (const n of literals(objProp(el, "name"))) checkRoute(f, p.node, n, objProp(el, "params"));
  } else if (m === "jumpTo") for (const n of literals(a0)) if (!tabRoutes.has(n)) bad("NAV", f, p.node, `jumpTo non-tab "${n}"`);
}, ObjectProperty(p) {
  // mail / card actions: { navigate: "Route", params } handed to navigation.navigate
  if ((p.node.key.name || p.node.key.value) === "navigate") for (const n of literals(p.node.value)) checkRoute(f, p.node, n, null);
} });
let navChecks = 0;
for (const f of files) traverse(ast(f), { CallExpression(p) { const c = p.node.callee; if (/^(navigate|push|replace|reset)$/.test(c.property?.name || "") && /nav/i.test(p.get("callee.object").toString?.() || "")) navChecks++; } });

// ---------- 2. imports ----------
const exportsCache = new Map();
const patternNames = (n) => !n ? [] : n.type === "Identifier" ? [n.name] : n.type === "ObjectPattern" ? n.properties.flatMap((p) => patternNames(p.value || p.argument)) : n.type === "ArrayPattern" ? n.elements.flatMap(patternNames) : n.type === "AssignmentPattern" ? patternNames(n.left) : n.type === "RestElement" ? patternNames(n.argument) : [];
function exportsOf(f, seen = new Set()) {
  if (exportsCache.has(f)) return exportsCache.get(f);
  if (seen.has(f)) return { names: new Set(), def: false }; seen.add(f);
  const out = { names: new Set(), def: false };
  for (const st of ast(f).program.body) {
    if (st.type === "ExportDefaultDeclaration") out.def = true;
    else if (st.type === "ExportNamedDeclaration") {
      const d = st.declaration;
      if (d?.declarations) for (const v of d.declarations) { patternNames(v.id).forEach((n) => out.names.add(n)); }
      else if (d?.id) out.names.add(d.id.name);
      for (const s of st.specifiers || []) { const n = s.exported.name ?? s.exported.value; if (n === "default") out.def = true; else out.names.add(n); }
    } else if (st.type === "ExportAllDeclaration") { const t = resolve(f, st.source.value); if (t) for (const n of exportsOf(t, seen).names) out.names.add(n); }
  }
  exportsCache.set(f, out); return out;
}
// package names: what the package entry exposes (react-native getters; svg/reanimated/gesture-handler typings)
const pkgText = {};
const pkgHas = (pkg, name) => {
  if (!(pkg in pkgText)) {
    const cands = { "react-native": ["node_modules/react-native/index.js"],
      "react-native-svg": ["node_modules/react-native-svg/lib/typescript/index.d.ts", "node_modules/react-native-svg/lib/typescript/ReactNativeSVG.d.ts", "node_modules/react-native-svg/lib/typescript/elements.d.ts"],
      "react-native-reanimated": ["node_modules/react-native-reanimated/lib/typescript/index.d.ts"],
      "react-native-gesture-handler": ["node_modules/react-native-gesture-handler/lib/typescript/index.d.ts"] }[pkg];
    pkgText[pkg] = cands ? cands.filter((c) => fs.existsSync(path.join(root, c))).map((c) => fs.readFileSync(path.join(root, c), "utf8")).join("\n") : null;
  }
  const t = pkgText[pkg]; if (!t) return true;
  return new RegExp(pkg === "react-native" ? `get ${name}\\(` : `\\b${name}\\b`).test(t);
};
for (const f of files) for (const st of ast(f).program.body) {
  if (st.type !== "ImportDeclaration" || st.importKind === "type") continue;
  const src = st.source.value;
  if (src.startsWith(".")) {
    const t = resolve(f, src); if (!t) { bad("IMPORT", f, st, `unresolved ${src}`); continue; }
    if (!t.endsWith(".js")) continue;
    const ex = exportsOf(t);
    for (const s of st.specifiers) {
      if (s.type === "ImportDefaultSpecifier" && !ex.def) bad("IMPORT", f, st, `no default export in ${src}`);
      if (s.type === "ImportSpecifier") { const n = s.imported.name ?? s.imported.value; if (n === "default" ? !ex.def : !ex.names.has(n)) bad("IMPORT", f, st, `"${n}" is not exported by ${src}`); }
    }
  } else for (const s of st.specifiers) if (s.type === "ImportSpecifier" && !pkgHas(src, s.imported.name)) bad("IMPORT", f, st, `"${s.imported.name}" is not exported by ${src}`);
}

// ---------- 3. bare text in View-like hosts ----------
const VIEWISH = new Set(["View", "ScrollView", "TouchableOpacity", "TouchableHighlight", "TouchableWithoutFeedback", "Pressable", "SafeAreaView", "KeyboardAvoidingView", "LinearGradient", "Modal", "Animated.View", "Animated.ScrollView", "Svg", "G", "Defs", "FlatList", "ImageBackground"]);
const elName = (n) => n.type === "JSXIdentifier" ? n.name : n.type === "JSXMemberExpression" ? `${elName(n.object)}.${n.property.name}` : "";
const textish = (e) => {
  if (!e) return null;
  switch (e.type) {
    case "StringLiteral": return e.value.trim() ? `"${e.value.slice(0, 20)}"` : "empty string";
    case "TemplateLiteral": return "template string";
    case "NumericLiteral": return "number";
    case "ConditionalExpression": return textish(e.consequent) || textish(e.alternate);
    case "LogicalExpression":
      if (e.operator === "&&") {
        const l = e.left; // `{arr.length && <X/>}` renders a bare 0
        if (l.type === "MemberExpression" && l.property.name === "length") return "`.length &&` (renders 0)";
        return textish(e.right);
      }
      return textish(e.right) || (e.left.type === "StringLiteral" || e.left.type === "TemplateLiteral" ? "string" : null);
    case "BinaryExpression": return ["+", "-", "*", "/"].includes(e.operator) ? "arithmetic/concat" : null;
    case "CallExpression": { const c = e.callee; const m = c.property?.name || c.name; return ["toFixed", "toString", "toLocaleString", "join", "fmtMoney", "formatMoney", "String"].includes(m) ? `${m}()` : null; }
    default: return null;
  }
};
for (const f of files) traverse(ast(f), { JSXElement(p) {
  const name = elName(p.node.openingElement.name); if (!VIEWISH.has(name)) return;
  for (const ch of p.node.children) {
    if (ch.type === "JSXText") { if (ch.value.trim()) bad("TEXT", f, ch, `bare text "${ch.value.trim().slice(0, 30)}" inside <${name}>`); }
    else if (ch.type === "JSXExpressionContainer") { const t = textish(ch.expression); if (t) bad("TEXT", f, ch, `${t} child of <${name}>`); }
  }
} });

// ---------- 4. rules of hooks ----------
const isHookCall = (n) => { const c = n.callee; const nm = c.type === "Identifier" ? c.name : (c.type === "MemberExpression" && c.object.name === "React" ? c.property.name : null); return !!nm && /^use[A-Z0-9]/.test(nm); };
const fnName = (p) => { const n = p.node; if (n.id?.name) return n.id.name; const par = p.parentPath; if (par.isVariableDeclarator()) return par.node.id.name; if (par.isCallExpression() && /^(memo|forwardRef|React\.memo|React\.forwardRef)$/.test(par.get("callee").toString())) return fnName(par); if (par.isExportDefaultDeclaration()) return "DefaultExport"; return null; };
const isComponentOrHook = (p) => { const nm = fnName(p); return !!nm && (/^[A-Z]/.test(nm) || /^use[A-Z0-9]/.test(nm)); };
for (const f of files) traverse(ast(f), { "FunctionDeclaration|FunctionExpression|ArrowFunctionExpression"(fp) {
  if (!isComponentOrHook(fp)) return;
  const fnNode = fp.node;
  const returnLines = [];
  fp.traverse({ Function(q) { q.skip(); }, ReturnStatement(q) { returnLines.push(q.node.start); } });
  fp.traverse({
    Function(q) { // hooks inside nested callbacks (not nested components)
      if (isComponentOrHook(q)) { q.skip(); return; }
      q.traverse({ Function(r) { if (isComponentOrHook(r)) r.skip(); }, CallExpression(r) { if (isHookCall(r.node)) { let own = r.getFunctionParent(); while (own && !isComponentOrHook(own) && own.node !== fnNode) own = own.parentPath.getFunctionParent(); if (own?.node === fnNode) bad("HOOK", f, r.node, `${r.get("callee").toString()} inside a callback of ${fnName(fp)}`); } } });
      q.skip();
    },
    CallExpression(q) {
      if (!isHookCall(q.node)) return;
      const early = returnLines.find((s) => s < q.node.start);
      if (early !== undefined) { bad("HOOK", f, q.node, `${q.get("callee").toString()} after an early return in ${fnName(fp)}`); return; }
      let a = q.parentPath;
      while (a && a.node !== fnNode) {
        if (a.isIfStatement() || a.isConditionalExpression() || a.isLoop() || a.isSwitchCase() || (a.isLogicalExpression() && q.findParent((x) => x === a.get("right")))) { bad("HOOK", f, q.node, `${q.get("callee").toString()} called conditionally in ${fnName(fp)}`); break; }
        a = a.parentPath;
      }
    },
  });
} });

// ---------- 5. interpolate inputRange ----------
for (const f of files) traverse(ast(f), { ObjectProperty(p) {
  if ((p.node.key.name || p.node.key.value) !== "inputRange" || p.node.value.type !== "ArrayExpression") return;
  const v = p.node.value.elements.map((e) => e.type === "NumericLiteral" ? e.value : e.type === "UnaryExpression" && e.argument.type === "NumericLiteral" ? -e.argument.value : null);
  if (v.every((x) => x !== null)) for (let i = 1; i < v.length; i++) if (!(v[i] >= v[i - 1])) bad("ANIM", f, p.node, `inputRange not monotonic ${JSON.stringify(v)}`);
} });

// ---------- 6. import cycles used at module-eval time ----------
// (Metro, like node, hands a module in a cycle the other's half-built exports:
// a top-level `const X = { ...imported }` would read undefined on device.)
const deps = new Map(files.map((f) => [f, []]));
for (const f of files) for (const st of ast(f).program.body) {
  const s = (st.type === "ImportDeclaration" || st.type === "ExportAllDeclaration" || st.type === "ExportNamedDeclaration") && st.source?.value;
  const t = s && s.startsWith(".") && resolve(f, s); if (t && deps.has(t)) deps.get(f).push(t);
}
{
  let ix = 0; const stack = []; const on = new Set(); const I = new Map(); const L = new Map(); const sccs = [];
  const sc = (v) => { I.set(v, ix); L.set(v, ix++); stack.push(v); on.add(v);
    for (const w of deps.get(v)) { if (!I.has(w)) { sc(w); L.set(v, Math.min(L.get(v), L.get(w))); } else if (on.has(w)) L.set(v, Math.min(L.get(v), I.get(w))); }
    if (L.get(v) === I.get(v)) { const c = []; let w; do { w = stack.pop(); on.delete(w); c.push(w); } while (w !== v); if (c.length > 1) sccs.push(new Set(c)); } };
  for (const v of deps.keys()) if (!I.has(v)) sc(v);
  for (const scc of sccs) for (const f of scc) {
    const imported = new Map();
    for (const st of ast(f).program.body) if (st.type === "ImportDeclaration" && st.source.value.startsWith(".") && scc.has(resolve(f, st.source.value))) for (const sp of st.specifiers) imported.set(sp.local.name, st.source.value);
    if (imported.size) traverse(ast(f), { Identifier(p) {
      if (!imported.has(p.node.name) || !p.isReferencedIdentifier() || p.getFunctionParent() || p.parentPath.isExportSpecifier()) return;
      bad("CYCLE", f, p.node, `${p.node.name} (from ${imported.get(p.node.name)}, same import cycle) used at module-eval time`);
    } });
  }
}

// ---------- 7. dispatched actions exist and are handled ----------
// gameActions.X / clubActions.X must be defined keys; string-literal types
// must be a case of some reducer (game, club or Ultimate Team).
// every `const xxxActions = { K: "V", ...other }` in the app, spreads followed
const actionObjs = new Map(); // name -> { keys: Map, spreads: [] }
for (const f of files) traverse(ast(f), { VariableDeclarator(p) {
  const n = p.node.id.name; if (!/Actions$/.test(n || "") || p.node.init?.type !== "ObjectExpression") return;
  const o = { keys: new Map(), spreads: [] };
  for (const pr of p.node.init.properties) if (pr.type === "SpreadElement") o.spreads.push(pr.argument.name); else if (pr.key) o.keys.set(pr.key.name || pr.key.value, pr.value?.value);
  actionObjs.set(n, o);
} });
const objKeys = (name, seen = new Set()) => { const o = actionObjs.get(name); const out = new Map(o?.keys || []); if (o && !seen.has(name)) { seen.add(name); for (const sp of o.spreads) for (const [k, v] of objKeys(sp, seen)) out.set(k, v); } return out; };
const GA = objKeys("gameActions"); const CA = objKeys("clubActions");
const caseTypes = new Set([...actionObjs.keys()].flatMap((n) => [...objKeys(n).values()]));
for (const f of files) traverse(ast(f), {
  SwitchCase(p) { const t = p.node.test; if (t?.type === "StringLiteral") caseTypes.add(t.value); },
  NewExpression(p) { if (p.node.callee.name === "Set") for (const e of p.node.arguments[0]?.elements || []) if (e.type === "StringLiteral") caseTypes.add(e.value); },
});
let actionChecks = 0;
for (const f of files) traverse(ast(f), {
  MemberExpression(p) {
    const o = p.node.object.name; if (o !== "gameActions" && o !== "clubActions" || p.node.computed) return;
    actionChecks++; const k = p.node.property.name; if (!(o === "gameActions" ? GA : CA).has(k)) bad("ACTION", f, p.node, `${o}.${k} is not defined (dispatches type undefined)`);
  },
  CallExpression(p) {
    const c = p.node.callee; const nm = c.name || c.property?.name; if (nm !== "dispatch") return;
    const t = objProp(p.node.arguments[0], "type"); if (t?.type !== "StringLiteral") return;
    actionChecks++; if (!caseTypes.has(t.value)) bad("ACTION", f, p.node, `dispatch type "${t.value}" is handled by no reducer`);
  },
});

// ---------- 8. geometry with degenerate inputs stays finite ----------
// A NaN in an SVG path / points string makes react-native-svg's Android
// PathParser throw (the app closes); a NaN translate/scale on a view throws on
// iOS (CALayer position contains NaN). A render sweep sees one game state;
// these feed the pure geometry the edge cases (empty data, one point, zero
// size, a ball without coordinates) that only some careers reach.
let geoChecks = 0;
{
  const Module = require("module"); const stubDir = path.join(__dirname, "_stubs"); const orig = Module._resolveFilename;
  const STUB = { "react-native": "react-native.js", "react-native-svg": "svg.js", "@expo/vector-icons": "icons.js" };
  Module._resolveFilename = function (r, ...rest) { return STUB[r] ? path.join(stubDir, STUB[r]) : orig.call(this, r, ...rest); };
  const { req } = require("./h.js");
  const finite = (v, where, d = 0) => {
    if (d > 7 || v == null) return; geoChecks++;
    if (typeof v === "number") { if (!Number.isFinite(v)) bad("GEOM", "_tests/static_crash_audit.js", null, `${where} = ${v}`); return; }
    if (typeof v === "string") { if (/NaN|Infinity|undefined/.test(v)) bad("GEOM", "_tests/static_crash_audit.js", null, `${where} = "${v.slice(0, 40)}"`); return; }
    if (typeof v === "function") return;
    if (Array.isArray(v)) { v.slice(0, 300).forEach((x, i) => finite(x, `${where}[${i}]`, d + 1)); return; }
    if (typeof v === "object") for (const k of Object.keys(v)) if (k !== "P" && k !== "model") finite(v[k], `${where}.${k}`, d + 1);
  };
  const once = new Set(); const report = (k, fn) => { const before = problems.length; fn(); if (problems.length > before) { const extra = problems.splice(before); if (!once.has(k)) { once.add(k); problems.push(extra[0] + (extra.length > 1 ? ` (+${extra.length - 1} more)` : "")); } } };
  try {
    const C = req("src/components/stands/standsCamera.js"); const M = req("src/components/match/stadiumModel.js");
    const models = { legacy: M.legacyLookModel({}), generated: M.generatedGroundModel({ id: 7, name: "X", reputation: 70, teamColor: "#C8102E" }, { capacity: 30000 }), none: { stands: {}, corners: {} }, missing: undefined };
    for (const [mn, model] of Object.entries(models)) for (const seat of C.availableSeats(model)) for (const [W, H] of [[0, 0], [360, 220], [820, 500]]) report(`stands ${mn}`, () => {
      const cam = C.buildSeatCamera(model, seat.id, W, H);
      finite({ cw: cam.cw, ch: cam.ch, f: cam.f }, `stands ${mn}/${seat.id}/${W}x${H} camera`);
      finite(C.buildBackdrop(model, cam, {}), `stands ${mn}/${seat.id}/${W}x${H} backdrop`);
      for (const ball of [undefined, { x: 52.5, y: 34, z: 0 }, { x: -30, y: 90, z: 20 }, { x: undefined, y: undefined }, { x: NaN, y: 1 }]) {
        const fs0 = { init: false };
        C.stepFollow(fs0, C.followTarget(cam, ball), 0); C.stepFollow(fs0, C.followTarget(cam, ball), 0.05);
        finite(C.followTransform(cam, fs0, W, H), `stands ${mn}/${seat.id}/${W}x${H} transform (ball ${JSON.stringify(ball)})`);
      }
    });
    const Ch = req("src/components/Charts.js"); const Mo = req("src/engine/momentum.js"); const PL = req("src/utils/pitchLayout.js");
    for (const pts of [[], [{ value: 5 }], [{ value: 5 }, { value: 5 }], [{ value: NaN }, { value: undefined }, { value: null }]]) for (const width of [0, 1, 320]) for (const [min, max] of [[0, 20], [5, 5], [20, 0]])
      report("lineChart", () => finite(Ch.lineChartGeometry(pts, { width, height: 160, min, max }), `lineChartGeometry(${JSON.stringify(pts)}, w${width}, ${min}..${max})`));
    for (const sweep of [null, {}, { rows: [] }, { rows: [{ price: 10, crowd: 0, takings: 0 }] }, { lo: 5, hi: 5, rows: [{ price: 5 }] }, { rows: [{ price: 12 }], auto: undefined }]) for (const width of [0, 320])
      report("priceSweep", () => finite(Ch.priceSweepGeometry(sweep, { width, price: 10 }), `priceSweepGeometry(${JSON.stringify(sweep)}, w${width})`));
    for (const ev of [[], [{ minute: 0, type: "goal", team: 1 }], [{ minute: 130, type: "shot", team: 2 }, { type: "goal" }]])
      report("momentum", () => finite(Mo.buildMomentum(ev, { homeId: 1, awayId: 2 }), `buildMomentum(${JSON.stringify(ev)})`));
    for (const W of [0, 1, 360, 900]) for (const slots of [[], [{ x: 50, y: 5 }], [{}, { x: 10, y: 30 }, { x: 90, y: 30 }]])
      report("pitchLayout", () => finite(PL.pitchSlotLayout(W, slots), `pitchSlotLayout(${W}, ${JSON.stringify(slots)})`));
  } catch (e) {
    bad("GEOM", "_tests/static_crash_audit.js", null, `geometry check threw: ${e.message}`);
  } finally {
    Module._resolveFilename = orig;
  }
}

const all = []; (function walk(d) { for (const f of fs.readdirSync(path.join(root, d))) { const p = path.join(d, f); if (fs.statSync(path.join(root, p)).isDirectory()) walk(p); else if (p.endsWith(".js") && !p.endsWith(".web.js")) all.push(p); } })("src");
const dead = all.filter((f) => !files.includes(f));
if (dead.length) console.log("(not reachable from App.js, not audited: " + dead.map((f) => path.basename(f)).join(", ") + ")");
for (const x of problems) console.log(x);
console.log(`static crash audit: ${files.length} files, ${routes.size} routes, ${navChecks} navigation calls, ${actionChecks} action refs, ${geoChecks} geometry values, ${problems.length} problem(s)`);
if (problems.length) process.exitCode = 1;
