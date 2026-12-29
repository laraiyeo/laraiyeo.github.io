// node store/check.js: counts every text in listing.md against its store's limit, and measures every picture
const fs = require("fs"), path = require("path"), s = fs.readFileSync(path.join(__dirname, "listing.md"), "utf8").replace(/\r\n/g, "\n");
let bad = 0;
for (const [, name, max, text] of s.matchAll(/```([\w.]+?)\.(\d+)\n([\s\S]*?)\n```/g)) { const n = [...text].length, ok = n <= +max; bad += !ok; console.log(`${ok ? "ok  " : "LONG"} ${name}: ${n} of ${max}`); }
// folder: [how many, width, height, may be see-through]
const PICS = { iphone: [10, 1206, 2622], "iphone_6.9": [10, 1320, 2868], ipad: [10, 2064, 2752], "google/icon_512.png": [1, 512, 512, true], "google/feature_graphic_1024x500.png": [1, 1024, 500],
  google: [8, 1080, 1920], "google/spare": [2, 1080, 1920], google_tablet: [8, 1440, 2560], "google_tablet/spare": [2, 1440, 2560],
  "apple_header/header_3840x1646.png": [1, 3840, 1646], "apple_header/universal_5244x2950.png": [1, 5244, 2950], "apple_header/search_3840x2560.png": [1, 3840, 2560] };
for (const [at, [count, w, h, clear]] of Object.entries(PICS)) {
  const full = path.join(__dirname, at), files = at.endsWith(".png") ? [full] : fs.readdirSync(full).filter((f) => /^\d\d_.*\.png$/.test(f)).map((f) => path.join(full, f));
  // a PNG's header: width at byte 16, height at 20, colour type at 25 (4 and 6 carry transparency)
  const wrong = files.filter((f) => { const b = fs.readFileSync(f); return b.readUInt32BE(16) !== w || b.readUInt32BE(20) !== h || (!clear && [4, 6].includes(b[25])) || (at.startsWith("google") && b.length > (clear ? 1 << 20 : 8 << 20)); });
  const ok = files.length === count && !wrong.length; bad += !ok;
  console.log(`${ok ? "ok  " : "BAD "} ${at}: ${files.length} of ${count}, ${w} x ${h}${wrong.length ? " wrong: " + wrong.map((f) => path.basename(f)).join(", ") : ""}`);
}
process.exit(bad ? 1 : 0);
