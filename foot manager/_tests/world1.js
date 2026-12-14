const { req, q, playWeek } = require("./h");
const W = req("src/utils/world.js");
const D = req("src/data/worldLeagues.js");
(async () => {
  // round robin sanity
  for (const n of [12, 18, 20, 23, 24, 30]) {
    const seen = new Map(); let ok = true; const R = W.totalRounds(n);
    for (let r = 0; r < R; r++) { const used = new Set(); for (const [a,b] of W.roundPairs(n, r)) { if (used.has(a)||used.has(b)) ok=false; used.add(a); used.add(b); const k=a+">"+b; seen.set(k,(seen.get(k)||0)+1);} }
    const pairsOk = seen.size === n*(n-1) && [...seen.values()].every(v=>v===1);
    console.log("rr", n, R, ok && pairsOk);
  }
  const all = await q("SELECT team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count FROM teams");
  for (const t of D.ALL_TIERS) { const rows = W.resolveTierRows(t, all); console.log(t.key, t.name, rows.length, "/", t.size, rows.filter(r=>r.generated).length ? `(gen ${rows.filter(r=>r.generated).length})` : "", rows.slice(0,3).map(r=>r.display_name).join(", ")); }
})().catch(e=>console.log(e.stack));
