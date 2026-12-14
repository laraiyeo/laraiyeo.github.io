const { req, q } = require("./h");
(async () => {
  const U = req("src/ultimate/utCore.js"); const E = req("src/engine/liveMatchEngine.js");
  const rows = await q("SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves FROM players WHERE overall >= 50 AND team_id IS NOT NULL");
  const pool = U.indexPool(rows);
  console.log("pool", rows.length, "bronze", pool.byTier.bronze.length, "silver", pool.byTier.silver.length, "gold", pool.byTier.gold.length, "82+", pool.hi.length);
  for (const id of ["bronze","silver","gold","premium_gold","rare_players","mega"]) {
    let sum = 0, best = 0, n = 200, inf = 0;
    for (let i=0;i<n;i++) { const c = U.openPack(pool, id, i*7919+1); sum += c.reduce((a,x)=>a+U.cardRating(x),0)/c.length; best += U.cardRating(c[0]); inf += c.filter(x=>x.special).length; }
    console.log(id.padEnd(13), "avg", (sum/n).toFixed(1), "best", (best/n).toFixed(1), "informs/pack", (inf/n).toFixed(2), "qs", U.quickSellValue(U.openPack(pool,id,5)[0]));
  }
  const starter = U.starterCards(pool, 42); const cards = {}; starter.forEach(c => cards[c.uid] = c);
  const st = { cards, squad: U.autoSquad(cards, "4-3-3") };
  const xi = U.xiFromSquad(st);
  console.log("starter XI", xi.map(e => `${e.role}:${e.card?.name}(${e.card?.ovr}${U.inPosition(e.card, e.role)?"":"*"})`).join(" "));
  console.log("strength", JSON.stringify(U.teamStrength(st)).slice(0, 80));
  // simulate a rivals season at division 10 and 5
  for (const div of [10, 7, 4]) {
    let w=0,d=0,l=0;
    for (let i=0;i<60;i++) {
      const opp = U.makeOpponent(pool, div, i*31+div);
      const home = U.toEngineTeam({ id: "ut_me", name: "Me", formation: st.squad.formation, xiCards: xi.map(e=>e.card), color: "#0f0" });
      const away = U.toEngineTeam({ id: "ut_opp", name: opp.name, formation: opp.formation, xiCards: opp.cards });
      const m = E.createLiveMatch({ match: { id: "u", week: 1 }, homeTeam: home, awayTeam: away, playerTeamId: "ut_me", homeEdge: -1, seed: i+1 });
      E.simulateToEnd(m); if (m.score.home>m.score.away) w++; else if (m.score.home===m.score.away) d++; else l++;
    }
    console.log("div", div, "opp~", U.divisionInfo(div).ovr, "W/D/L", w, d, l);
  }
  // SBC auto fill
  const big = {}; for (let i=0;i<8;i++) U.openPack(pool, "gold", i).forEach(c=>big[c.uid]=c); U.openPack(pool,"bronze",3).forEach(c=>big[c.uid]=c); for (let i=0;i<3;i++) U.openPack(pool,"bronze",10+i).forEach(c=>big[c.uid]=c);
  for (const sbc of U.SBCS) { const pick = U.autoFillSbc(sbc, big); const chk = U.checkSbc(sbc, pick); console.log("sbc", sbc.id.padEnd(15), chk.ok, chk.checks.map(c=>c.label+"="+c.value).join(", ")); }
  const mk = U.makeMarket(pool, 99, 72); console.log("market", mk.slice(0,4).map(l => `${l.card.name} ${l.card.ovr} $${l.price}`).join(" | "));
})();
