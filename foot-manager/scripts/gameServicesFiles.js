/**
 * gameServicesFiles.js: writes store/games/ from src/data/achievements.js.
 *
 *   node scripts/gameServicesFiles.js
 *
 *   apple/achievements/<id>.jpg, apple/leaderboards/<id>.jpg   1024 x 1024 (JPEG: Apple refuses transparency)
 *   google/achievements/<id>.jpg, google/leaderboards/<id>.jpg  512 x 512
 *   google/achievements_import.zip   for Play Console → Achievements → Import achievements
 *   LIST.md                          every text and figure, to copy or to check against
 *
 * Needs Chrome or Edge (it draws the pictures). Run it again after a change to the list.
 */
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), { spawn } = require("child_process");
const root = path.join(__dirname, ".."), out = path.join(root, "store/games");
const babel = require("@babel/core");

/** The list, straight from the game. */
function load() {
  const file = path.join(root, "src/data/achievements.js");
  const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { presets: ["babel-preset-expo"], babelrc: false, configFile: false, filename: file, caller: { name: "script", platform: "web" } });
  const m = { exports: {} };
  new Function("module", "exports", "require", code)(m, m.exports, require);
  return m.exports;
}

// ── Pictures ─────────────────────────────────────────────────────────────────
const RING = (points) => (points >= 40 ? ["#FFE08A", "#C98A00"] : points >= 20 ? ["#F4F7FB", "#8E9AA8"] : ["#F0B27A", "#8A4B1C"]);

function page(items) {
  const icons = path.join(root, "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons");
  const font = fs.readFileSync(path.join(icons, "Fonts/Ionicons.ttf")).toString("base64");
  const glyphs = JSON.parse(fs.readFileSync(path.join(icons, "glyphmaps/Ionicons.json"), "utf8"));
  const list = items.map((x) => ({ ...x, glyph: glyphs[x.icon] }));
  return `<!doctype html><meta charset="utf-8"><body><script>
const items=${JSON.stringify(list)};
const mix=(hex,to,k)=>{const n=parseInt(hex.slice(1),16),t=parseInt(to.slice(1),16);return "#"+[16,8,0].map(s=>Math.round(((n>>s)&255)*(1-k)+((t>>s)&255)*k).toString(16).padStart(2,"0")).join("")};
(async()=>{const f=new FontFace("I","url(data:font/ttf;base64,${font})");await f.load();document.fonts.add(f);
for(const it of items){const S=it.size,c=document.createElement("canvas");c.width=c.height=S;const x=c.getContext("2d",{alpha:false}),m=S/2;
// The stores cut the picture to a circle: everything that matters is inside it, the colour goes to the corners
let g=x.createLinearGradient(0,0,S,S);g.addColorStop(0,mix(it.color,"#ffffff",.12));g.addColorStop(1,mix(it.color,"#000000",.62));x.fillStyle=g;x.fillRect(0,0,S,S);
g=x.createLinearGradient(S*.1,S*.1,S*.9,S*.9);g.addColorStop(0,it.ring[0]);g.addColorStop(1,it.ring[1]);x.strokeStyle=g;x.lineWidth=S*.035;x.beginPath();x.arc(m,m,S*.425,0,7);x.stroke();
g=x.createRadialGradient(m,S*.36,S*.04,m,m,S*.4);g.addColorStop(0,mix(it.color,"#ffffff",.2));g.addColorStop(1,mix(it.color,"#000000",.5));x.fillStyle=g;x.beginPath();x.arc(m,m,S*.39,0,7);x.fill();
x.font=S*.42+"px I";x.textAlign="center";x.textBaseline="alphabetic";const t=String.fromCodePoint(it.glyph),b=x.measureText(t);
const cx=m-(b.actualBoundingBoxRight-b.actualBoundingBoxLeft)/2,cy=m+(b.actualBoundingBoxAscent-b.actualBoundingBoxDescent)/2;
x.shadowColor="rgba(0,0,0,.45)";x.shadowBlur=S*.03;x.shadowOffsetY=S*.012;x.fillStyle="#fff";x.fillText(t,cx,cy);
await fetch("/"+encodeURIComponent(it.key),{method:"POST",body:await new Promise(r=>c.toBlob(r,"image/jpeg",.93))})}})();
</script>`;
}

/** Width and height of a JPEG. */
function sizeOf(jpg) {
  for (let p = 2; p < jpg.length; p += 2 + jpg.readUInt16BE(p + 2)) if (jpg[p + 1] >= 0xc0 && jpg[p + 1] <= 0xc2) return [jpg.readUInt16BE(p + 7), jpg.readUInt16BE(p + 5)];
  return [0, 0];
}
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Draws them all in a browser window nobody sees; the page sends each picture back here. */
async function draw(items) {
  const found = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((f) => f && fs.existsSync(f));
  if (!found) throw new Error("Chrome or Edge is needed. Set CHROME to its path.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm_icons_")), pics = {};
  let done;
  const all = new Promise((r) => (done = r));
  const server = http.createServer((req, res) => {
    if (req.method !== "POST") return res.setHeader("content-type", "text/html").end(page(items));
    const parts = [];
    req.on("data", (d) => parts.push(d)).on("end", () => {
      pics[decodeURIComponent(req.url.slice(1))] = Buffer.concat(parts);
      res.end();
      if (Object.keys(pics).length === items.length) done();
    });
    return undefined;
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = spawn(found, ["--headless=new", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${path.join(dir, "profile")}`, `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" });
  const gone = new Promise((r) => browser.on("exit", r));
  await Promise.race([all, gone, new Promise((r) => setTimeout(r, 90000))]);
  browser.kill();
  server.closeAllConnections();
  server.close();
  await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { /* the browser is still closing: the system clears its temp folder */ }
  const lost = items.filter((x) => !pics[x.key]);
  if (lost.length) throw new Error(`Not drawn: ${lost.map((x) => x.key)}`);
  return pics;
}

// ── Google's import file ─────────────────────────────────────────────────────
/** A zip of plain (stored) files: Google wants them all at the top, without folders. */
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), sum = crc(data);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(sum, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(sum, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows) => Buffer.from(rows.map((r) => r.map(cell).join(",")).join("\n") + "\n");

async function main() {
  const { ACHIEVEMENTS, ACHIEVEMENT_GROUPS, LEADERBOARDS, TOTAL_POINTS } = load();
  const kinds = [["achievements", ACHIEVEMENTS.map((a) => ({ id: a.id, icon: a.icon, color: a.color, ring: RING(a.points) }))], ["leaderboards", LEADERBOARDS.map((l) => ({ id: l.id, icon: l.icon, color: l.color, ring: ["#F4F7FB", "#8E9AA8"] }))]];
  const items = [["apple", 1024], ["google", 512]].flatMap(([store, size]) => kinds.flatMap(([kind, list]) => list.map((x) => ({ ...x, size, key: `${store}.${kind}.${x.id}` }))));
  const pics = await draw(items);
  for (const it of items) {
    const [store, kind, id] = it.key.split("."), dir = path.join(out, store, kind);
    if (sizeOf(pics[it.key]).some((n) => n !== it.size)) throw new Error(`${it.key} came out at ${sizeOf(pics[it.key])}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jpg`), pics[it.key]);
  }
  const meta = ACHIEVEMENTS.map((a, i) => [a.name, a.how, a.steps ? "True" : "False", a.steps ? a.goal : "", "Revealed", a.points, i + 1]);
  fs.writeFileSync(path.join(out, "google/achievements_import.zip"), zip([
    ["AchievementsMetadata.csv", csv(meta)],
    ["AchievementsIconsMappings.csv", csv(ACHIEVEMENTS.map((a) => [a.name, `${a.id}.jpg`]))],
    ...ACHIEVEMENTS.map((a) => [`${a.id}.jpg`, pics[`google.achievements.${a.id}`]]),
  ]));
  const md = [
    "# Achievements and leaderboards",
    "", "Written by `node scripts/gameServicesFiles.js` from `src/data/achievements.js`: change it there, not here.",
    "", `${ACHIEVEMENTS.length} achievements, ${TOTAL_POINTS} points. None is hidden, and each can be earned once. The picture of each is \`<id>.jpg\`.`,
    ...ACHIEVEMENT_GROUPS.flatMap((g) => ["", `## ${g.title}`, "", "| ID (Apple) | Name | Before it is earned | After | Points | Steps (Google) |", "|---|---|---|---|---|---|", ...g.list.map((a) => `| \`${a.id}\` | ${a.name} | ${a.how} | ${a.done} | ${a.points} | ${a.steps ? a.goal : "–"} |`)]),
    "", "## Leaderboards", "", "All of them: whole numbers, higher is better, the best score counts.", "",
    "| ID (Apple) | Name | Suffix, one / more | Lowest | Highest |", "|---|---|---|---|---|",
    ...LEADERBOARDS.map((l) => `| \`${l.id}\` | ${l.name} | ${l.unit[0]} / ${l.unit[1]} | 0 | ${l.max} |`), "",
  ];
  fs.writeFileSync(path.join(out, "LIST.md"), md.join("\n"));
  console.log(`${items.length} pictures, the import file and LIST.md are in store/games`);
}
module.exports = { load };
if (require.main === module) main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
