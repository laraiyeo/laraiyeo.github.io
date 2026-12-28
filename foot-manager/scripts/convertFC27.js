/**
 * convertFC27.js — a SoFIFA FC 27 export in the column layout the game's
 * database builder reads (the FC 26 CSV's), as assets/FC27_20261124.csv.
 *
 *   node scripts/convertFC27.js <folder with the three downloads>
 *
 * The folder holds (none need a login; not kept in the repo):
 *   sofifa27.csv  https://raw.githubusercontent.com/FabianZettl/fcfl-stats-converter/main/flconv/data/sofifa-base-2026-11-24.csv
 *   de_en.json    …/flconv/data/countries_de_en.json   (country names, the export is in German)
 *   ea27.csv      https://raw.githubusercontent.com/LakshmiKanth11/EA_FC_ANALYSIS/main/EA_FC_PLAYERS_DATASET_AND_%20DASHBOARD/data/players.csv
 * The ratings belong to SoFIFA / EA: fine for a personal build, check the
 * terms before shipping them in a store release (as for the FC 26 file).
 *
 * What the export lacks is worked out here:
 *   • club and league ids: the FC 26 club of the same name, else the FC 26
 *     club most of its players were at when the names share a word, else a new
 *     id (800000+). A club's league is the one EA lists its players in.
 *   • ratings per position: weights fitted on FC 26 (rating ~ attributes).
 */
const fs = require("fs");
const path = require("path");
const DIR = process.argv[2];
if (!DIR) throw new Error("Usage: node scripts/convertFC27.js <folder>");
const A = (f) => path.join(__dirname, "..", "assets", f);

function parse(text, sep) {
  const rows = [];
  let row = [], cur = "", q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') text[i + 1] === '"' ? ((cur += '"'), i++) : (q = false);
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) row.push(cur.trim()), (cur = "");
    else if (c === "\n") row.push(cur.trim()), rows.push(row), (row = []), (cur = "");
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) row.push(cur.trim()), rows.push(row);
  const h = rows.shift();
  return rows.filter((r) => r.length > 10).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ""])));
}
const old = parse(fs.readFileSync(A("FC26_20250921.csv"), "utf8"), ",");
const src = parse(fs.readFileSync(path.join(DIR, "sofifa27.csv"), "utf8"), ";");
const ea = parse(fs.readFileSync(path.join(DIR, "ea27.csv"), "utf8"), ",").filter((r) => !/Women/.test(r.gender));
const deEn = JSON.parse(fs.readFileSync(path.join(DIR, "de_en.json"), "utf8"));
const oldById = new Map(old.map((r) => [r.player_id, r]));
const eaById = new Map(ea.map((r) => [r.player_id, r]));
const header = Object.keys(old[0]);

const int = (v) => parseInt(String(v).replace(/^[^\d-]+/, ""), 10) || 0; // "66-2" → 66
const money = (v) => {
  const m = /([\d.,]+)\s*([MK]?)/i.exec(String(v));
  return m ? Math.round(parseFloat(m[1].replace(",", ".")) * ({ M: 1e6, K: 1e3 }[m[2].toUpperCase()] || 1)) : 0;
};
// The export's German position codes (LF / RF are the wingers, Links-/Rechtsaußen)
const POS_EN = { TW: "GK", IV: "CB", LIV: "LCB", RIV: "RCB", LV: "LB", RV: "RB", LAV: "LWB", RAV: "RWB", ZDM: "CDM", LDM: "LDM", RDM: "RDM", ZM: "CM", LZM: "LCM", RZM: "RCM", ZOM: "CAM", LOM: "LAM", ROM: "RAM", LM: "LM", RM: "RM", LF: "LW", RF: "RW", MS: "CF", ST: "ST", LS: "LS", RS: "RS", AW: "SUB", RES: "RES" };
const position = (code) => {
  if (code && !POS_EN[code]) throw new Error("Unknown position code: " + code);
  return POS_EN[code] || "";
};
const tally = () => new Map();
const add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0] || [];

// ── Clubs ──
const words = (n) =>
  n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !/^(afc|club|calcio|real|city|united|sporting|deportivo|atletico|racing|and|the|\d+)$/.test(w));
const norm = (n) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const oldClubs = new Map(); // name → row of ids
for (const r of old) if (r.club_name && !oldClubs.has(r.club_name)) oldClubs.set(r.club_name, { id: r.club_team_id, name: r.club_name, lid: r.league_id });
const oldByNorm = new Map([...oldClubs.values()].map((c) => [norm(c.name), c]));
const srcClubs = new Map(); // Verein → { n, from: tally of old clubs, ea: tally of EA leagues }
for (const r of src) {
  const c = r.Verein;
  if (!c || c === "N/A") continue;
  if (!srcClubs.has(c)) srcClubs.set(c, { n: 0, from: tally(), ea: tally() });
  const x = srcClubs.get(c);
  x.n++;
  const o = oldById.get(r.ID);
  if (o?.club_name) add(x.from, o.club_name);
  const e = eaById.get(r.ID);
  if (e?.league) add(x.ea, e.league);
}
const NATIONS = new Set([...Object.values(deEn), ...old.map((r) => r.nationality_name), "Türkiye", "Congo DR", "Korea Republic", "Republic of Ireland"]);
const taken = new Set();
const clubs = new Map();
for (const [name] of srcClubs) {
  const o = oldClubs.get(name) || oldByNorm.get(norm(name));
  if (o) clubs.set(name, { ...o }), taken.add(o.id);
}
const fresh = [];
for (const [name, x] of srcClubs) {
  if (clubs.has(name) || NATIONS.has(name)) continue; // (a national squad isn't a club)
  const [from, n] = top(x.from);
  const o = oldClubs.get(from);
  const share = o && words(name).some((w) => words(o.name).includes(w));
  if (o && !taken.has(o.id) && n >= 5 && share) clubs.set(name, { ...o }), taken.add(o.id);
  else fresh.push(name);
}
const usedIds = new Set();
for (const name of fresh.sort()) {
  let h = 2166136261;
  for (const ch of norm(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let id = 800000 + ((h >>> 0) % 90000);
  while (usedIds.has(id)) id++;
  usedIds.add(id);
  clubs.set(name, { id: String(id), name, lid: null, fresh: true });
}

// ── Leagues ── (EA's league → the FC 26 league most of its clubs were in)
const leagueInfo = new Map();
for (const r of old) if (r.league_id && !leagueInfo.has(r.league_id)) leagueInfo.set(r.league_id, { name: r.league_name, level: r.league_level });
leagueInfo.set("341", { name: "Liga MX", level: "1" });
const eaToOld = new Map();
for (const [name, x] of srcClubs) {
  const [l] = top(x.ea);
  const c = clubs.get(name);
  if (!l || !c?.lid) continue;
  if (!eaToOld.has(l)) eaToOld.set(l, tally());
  add(eaToOld.get(l), c.lid);
}
for (const [name, c] of clubs) {
  const [l] = top(srcClubs.get(name).ea);
  // A South American cup isn't a league: the club stays in its own country's
  let lid = l === "Liga BBVA MX" ? "341" : l && !/CONMEBOL/.test(l) ? top(eaToOld.get(l) || tally())[0] : c.lid;
  if (/^(Red Bull Bragantino|Mirassol|Santos)$/.test(name)) lid = "7";
  c.lid = lid || c.lid;
}

// ── Ratings per position ──
const ATT = ["attacking_crossing", "attacking_finishing", "attacking_heading_accuracy", "attacking_short_passing", "attacking_volleys", "skill_dribbling", "skill_curve", "skill_fk_accuracy", "skill_long_passing", "skill_ball_control", "movement_acceleration", "movement_sprint_speed", "movement_agility", "movement_reactions", "movement_balance", "power_shot_power", "power_jumping", "power_stamina", "power_strength", "power_long_shots", "mentality_aggression", "mentality_interceptions", "mentality_positioning", "mentality_vision", "mentality_penalties", "mentality_composure", "defending_marking_awareness", "defending_standing_tackle", "defending_sliding_tackle"];
const GK = ["goalkeeping_diving", "goalkeeping_handling", "goalkeeping_kicking", "goalkeeping_positioning", "goalkeeping_reflexes"];
const DE = ["Flanken", "Abschluss", "Kopfball-Präzision", "Kurzpässe", "Volleys", "Dribbling", "Effet", "Freistoß-Präzision", "Lange Pässe", "Ballkontrolle", "Beschleunigung", "Sprintgeschwindigkeit", "Beweglichkeit", "Reaktionen", "Balance", "Schusskraft", "Sprungkraft", "Ausdauer", "Stärke", "Fernschüsse", "Aggressivität", "Abfangen", "Stellungssp.", "Übersicht", "Elfmeter", "Ruhe", "Defensives Bewusstsein", "Faire Zweikämpfe", "Grätsche"];
const DE_GK = ["TH Flugparaden", "TH Fangsicherheit", "TH Abschlag", "TH Stellungsspiel", "TH Reflexe"];
for (const k of [...DE, ...DE_GK, "Tempo / Hechten", "Wert", "Lohn"]) if (!(k in src[0])) throw new Error("Column missing: " + k);
const POS = { st: ["ls", "st", "rs"], lw: ["lw", "rw"], cf: ["lf", "cf", "rf"], cam: ["lam", "cam", "ram"], lm: ["lm", "rm"], cm: ["lcm", "cm", "rcm"], lwb: ["lwb", "rwb"], cdm: ["ldm", "cdm", "rdm"], lb: ["lb", "rb"], cb: ["lcb", "cb", "rcb"], gk: ["gk"] };
/** Least squares with an intercept (normal equations, a touch of ridge). */
function fit(X, y) {
  const n = X[0].length + 1;
  const M = Array.from({ length: n }, () => new Float64Array(n + 1));
  X.forEach((x, r) => {
    const v = [1, ...x];
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) M[i][j] += v[i] * v[j];
      M[i][n] += v[i] * y[r];
    }
  });
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) M[i][j] = M[j][i];
    M[i][i] += 1e-3;
  }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = M[r][i] / M[i][i];
      if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const isGk = (r) => /^GK/.test(r.player_positions);
const weights = {};
for (const p of Object.keys(POS)) {
  const pool = old.filter((r) => (p === "gk" ? isGk(r) : !isGk(r)) && r[p]);
  const cols = p === "gk" ? [...GK, "movement_reactions"] : ATT;
  const X = pool.map((r) => cols.map((c) => int(r[c])));
  const y = pool.map((r) => int(r[p]));
  const w = fit(X, y);
  const err = X.reduce((s, x, i) => s + Math.abs(Math.round(x.reduce((t, v, j) => t + v * w[j + 1], w[0])) - y[i]), 0) / y.length;
  weights[p] = { cols, w };
  console.log(`  ${p.toUpperCase().padEnd(3)} fitted on ${pool.length}, mean error ${err.toFixed(2)}`);
}

// ── Rows ──
const NATION_FIX = { Türkiye: "Turkey", "Ivory Coast": "Côte d'Ivoire", "South Korea": "Korea Republic", "DR Congo": "Congo DR", Ireland: "Republic of Ireland", "United States of America": "United States", "Czech Republic": "Czechia", "Cape Verde Islands": "Cabo Verde", "The Gambia": "Gambia", "Curaçao": "Curacao", "Korea DPR": "Korea DPR", "São Tomé e Príncipe": "São Tomé and Príncipe" };
const oldNations = new Set(old.map((r) => r.nationality_name));
const oddNations = tally();
const out = [];
let dropped = 0;
for (const s of src) {
  const c = clubs.get(s.Verein);
  if (!c?.lid) {
    dropped++;
    continue;
  }
  const o = oldById.get(s.ID);
  const e = eaById.get(s.ID);
  const r = Object.fromEntries(header.map((h) => [h, ""]));
  const ovr = int(s.Gesamtbewertung);
  const age = int(s.Alter);
  let nat = deEn[s["Nationalität"]] || s["Nationalität"];
  for (const n of [e?.nationality, o?.nationality_name]) if (!oldNations.has(nat) && oldNations.has(n)) nat = n;
  nat = oldNations.has(nat) ? nat : oldNations.has(NATION_FIX[nat]) ? NATION_FIX[nat] : nat;
  if (!oldNations.has(nat)) add(oddNations, nat);
  Object.assign(r, {
    player_id: s.ID,
    player_url: s.Link,
    fifa_version: "27",
    fifa_update_date: "2026-11-24",
    short_name: o?.short_name || s.Name,
    long_name: o?.long_name || s["Vollständiger Name"],
    player_positions: s.Positionen.split(",").map((x) => position(x.trim())).join(", "),
    overall: ovr,
    // The export lists an old career-high as some veterans' potential
    potential: age >= 30 ? ovr : Math.max(ovr, int(s.Potenzial)),
    value_eur: money(s.Wert),
    wage_eur: money(s.Lohn),
    age,
    dob: o?.dob || "",
    height_cm: int(s["Größe"]),
    weight_kg: int(s.Gewicht),
    league_id: c.lid,
    league_name: leagueInfo.get(c.lid)?.name || "",
    league_level: leagueInfo.get(c.lid)?.level || "1",
    club_team_id: c.id,
    club_name: c.name,
    club_position: position(s["Club position"]),
    club_jersey_number: int(s["Club kit number"]),
    club_contract_valid_until_year: (/(\d{4})\s*$/.exec(s.Vertrag) || [])[1] || "",
    nationality_name: nat,
    nationality_id: o?.nationality_id || "",
    preferred_foot: /Links/.test(s["Starker Fuß"]) ? "Left" : "Right",
    weak_foot: int(s["Schwacher Fuß"]),
    skill_moves: int(s.Spezialbewegungen),
    international_reputation: int(s["Internationale Reputation"]),
    body_type: s["Körperbau"],
    release_clause_eur: money(s.Freigabeklausel) || "",
    player_tags: o?.player_tags || "",
    player_traits: (e?.playstyles || "").replace(/\s*\+/g, " +") || o?.player_traits || "",
    player_face_url: `https://cdn.sofifa.net/players/${s.ID.padStart(6, "0").replace(/^(\d{3})(\d{3})$/, "$1/$2")}/27_120.png`,
    pace: int(s["Tempo / Hechten"]),
    shooting: int(s["Schießen / Fangsicherheit"]),
    passing: int(s["Passen / Abschlag"]),
    dribbling: int(s["Dribbling / Reflexe"]),
    defending: int(s["Defensiv / Tempo"]),
    physic: int(s["Physis / Position"]),
  });
  ATT.forEach((k, i) => (r[k] = int(s[DE[i]])));
  GK.forEach((k, i) => (r[k] = int(s[DE_GK[i]])));
  if (isGk(r)) for (const k of ["pace", "shooting", "passing", "dribbling", "defending", "physic"]) r[k] = o && isGk(o) ? o[k] : "";
  for (const [p, cols] of Object.entries(POS)) {
    if ((p === "gk") !== isGk(r) && p !== "gk") continue;
    const { cols: f, w } = weights[p];
    let v = Math.round(f.reduce((t, k, i) => t + r[k] * w[i + 1], w[0]));
    if (p === "gk" && !isGk(r)) v = Math.round((r.goalkeeping_diving + r.goalkeeping_handling + r.goalkeeping_positioning + r.goalkeeping_reflexes) / 4) + 5;
    // His own positions never rate above his overall
    for (const k of cols) r[k] = Math.max(1, Math.min(99, v));
  }
  out.push(r);
}
const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
fs.writeFileSync(A("FC27_20261124.csv"), [header.join(","), ...out.map((r) => header.map((h) => esc(r[h])).join(","))].join("\n") + "\n");

console.log(`${out.length} players at ${clubs.size} clubs written (${dropped} without a club left out)`);
const by = new Map();
for (const c of clubs.values()) (by.get(c.lid) || by.set(c.lid, []).get(c.lid)).push(c);
if (process.argv.includes("--report")) {
  for (const [l, list] of [...by].sort((a, b) => b[1].length - a[1].length)) console.log(`${l} ${leagueInfo.get(l)?.name || "?"} (${list.length}): ${list.map((c) => c.name + (c.fresh ? "*" : "")).join(", ")}`);
  console.log("Nations not in FC 26:", [...oddNations].map((x) => x.join(" ")).join(", "));
}
