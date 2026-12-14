const babel = require("@babel/core"); const fs = require("fs"); const path = require("path");
const files = ["App.js"]; (function walk(d){ for (const f of fs.readdirSync(d)) { const p = path.join(d,f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith(".js")) files.push(p); } })("src");
const resolve = (from, spec) => { for (const c of [spec + ".js", spec + "/index.js", spec]) { const p = path.join(path.dirname(from), c); if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; } return null; };
let issues = 0;
for (const f of files) {
  const s = fs.readFileSync(f, "utf8");
  try { babel.transformSync(s, { filename: f, presets: ["babel-preset-expo"], babelrc:false, configFile:false }); } catch (e) { issues++; console.log("COMPILE", f, e.message.split("\n")[0]); }
  for (const m of s.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["'](\.[^"']+)["']/g)) {
    const target = resolve(f, m[3]); if (!target) { console.log("UNRESOLVED", f, m[3]); issues++; continue; }
    const t = fs.readFileSync(target, "utf8");
    if (m[1] && !/export default/.test(t)) { console.log("NO DEFAULT", f, m[3]); issues++; }
    for (const n of (m[2] || "").split(",").map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      const re = new RegExp(`export\\s+(const|let|function|class|async function)\\s+${n}\\b|export\\s*\\{[^}]*\\b${n}\\b`);
      if (!re.test(t)) { console.log("MISSING", n, "in", target, "from", f); issues++; }
    }
  }
}
console.log(files.length, "files, issues", issues);
