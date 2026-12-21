// Round 21 (issues_additions.txt):
//  • A player of another league signed after viewing him (scout report,
//    market) keeps exactly what his page showed: every season's league, cup
//    and European lines, this season's card and game log, and his clubs
//  • Auto pick picks the strongest XI by position rating: no formation or
//    line-up the manager can build shows a higher XI rating
//   node _tests/round21.js
const fs = require("fs");
const path = require("path");
const h = require("./h");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// Independent exact assignment (Hungarian, min cost; rows ≤ columns)
function hungarian(cost) {
  const n = cost.length;
  const m = cost[0].length;
  const INF = 1e18;
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}

(async () => {
  const F = h.req("src/utils/formations.js");
  const EO = h.req("src/utils/effectiveOverall.js");

  // ── 2. Auto pick ──────────────────────────────────────────────────────────
  console.log("== auto pick: the strongest XI by position rating");
  {
    const s = await h.career("Premier League", "Arsenal");
    let worse = 0, total = 0, famWorse = 0;
    const show = (p, slot) => EO.effectiveRating(F.positionRating(p, slot.role), p.fitness);
    for (const mode of ["fresh", "worn"]) {
      for (const t of s.teams) {
        // (worn: 76-100% — above the rest line, so nobody is rested on purpose)
        const players = t.players.map((p, i) => ({ ...p, fitness: mode === "fresh" ? 100 : 76 + ((i * 37) % 25) }));
        const pool = players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
        let best = -1;
        for (const f of F.FORMATION_LIST) {
          const slots = F.getFormationSlots(f);
          const a = hungarian(slots.map((sl) => pool.map((p) => -(show(p, sl) - ((sl.group === "GK") !== (p.position === "GK") ? 40 : 0)))));
          best = Math.max(best, F.lineupRating(slots.map((sl, i) => ({ slot: sl, player: pool[a[i]] })), { condition: true }));
        }
        const auto = F.lineupRating(F.autoPickFormation(players, {}).xi, { condition: true });
        // A club that knows one shape well still gets the strongest XI
        const fam = F.lineupRating(F.autoPickFormation(players, { "4-4-2": 100, "5-4-1": 100 }).xi, { condition: true });
        total++;
        if (auto < best) worse++;
        if (fam < best) famWorse++;
      }
    }
    ok(worse === 0, `auto pick's XI rating is the best any formation and line-up can show (${total - worse}/${total} squads)`);
    ok(famWorse === 0, `… even when the club knows another shape well (${total - famWorse}/${total})`);

    // Position rating, not overall: a 90 centre-back is no right-back
    const mk = (id, position, overall, pr, orig) => ({ id, name: `P${id}`, position, overall, fitness: 100, positionRatings: pr, originalPositions: orig });
    const prOf = (base) => Object.fromEntries(["LS","ST","RS","LW","LF","CF","RF","RW","LAM","CAM","RAM","LM","LCM","CM","RCM","RM","LWB","LDM","CDM","RDM","RWB","LB","LCB","CB","RCB","RB","GK"].map((k) => [k, base[k] ?? base._ ?? 40]));
    const squad = [
      mk(1, "GK", 80, prOf({ GK: 80, _: 25 }), "GK"),
      mk(2, "DEF", 90, prOf({ CB: 90, LCB: 90, RCB: 90, LB: 70, RB: 70, LWB: 68, RWB: 68, _: 60 }), "CB"),
      mk(3, "DEF", 84, prOf({ CB: 84, LCB: 84, RCB: 84, LB: 66, RB: 66, _: 55 }), "CB"),
      mk(4, "DEF", 83, prOf({ CB: 83, LCB: 83, RCB: 83, LB: 65, RB: 65, _: 55 }), "CB"),
      mk(5, "DEF", 78, prOf({ RB: 78, LB: 76, RWB: 79, LWB: 77, CB: 74, LCB: 74, RCB: 74, _: 60 }), "RB"),
      mk(6, "DEF", 77, prOf({ LB: 77, RB: 75, LWB: 78, RWB: 76, CB: 72, LCB: 72, RCB: 72, _: 60 }), "LB"),
      mk(7, "MID", 82, prOf({ CM: 82, LCM: 82, RCM: 82, CDM: 80, LDM: 80, RDM: 80, CAM: 80, LAM: 80, RAM: 80, LM: 78, RM: 78, _: 60 }), "CM"),
      mk(8, "MID", 81, prOf({ CM: 81, LCM: 81, RCM: 81, CDM: 81, LDM: 81, RDM: 81, CAM: 76, LAM: 76, RAM: 76, LM: 74, RM: 74, _: 60 }), "CDM"),
      mk(9, "MID", 80, prOf({ CAM: 80, LAM: 80, RAM: 80, CM: 78, LCM: 78, RCM: 78, LM: 77, RM: 77, CF: 78, _: 60 }), "CAM"),
      mk(10, "FWD", 85, prOf({ ST: 85, LS: 85, RS: 85, CF: 84, LW: 80, RW: 80, _: 60 }), "ST"),
      mk(11, "FWD", 82, prOf({ LW: 82, RW: 81, LM: 80, RM: 80, ST: 76, LS: 76, RS: 76, _: 60 }), "LW"),
      mk(12, "FWD", 80, prOf({ RW: 80, LW: 78, RM: 79, LM: 77, ST: 74, LS: 74, RS: 74, _: 60 }), "RW"),
      mk(13, "GK", 70, prOf({ GK: 70, _: 20 }), "GK"),
    ];
    const pick = F.autoPickXI(squad, "4-3-3");
    const at = (role) => pick.find((e) => e.slot.role === role)?.player?.id;
    ok(at("RB") === 5 && at("LB") === 6, `4-3-3: the full-backs play full-back (RB ${at("RB")}, LB ${at("LB")}), not the 90 centre-back`);
    ok([2, 3, 4].filter((id) => pick.some((e) => e.player?.id === id && /CB$/.test(e.slot.role))).length === 2, "… the two best centre-backs in the middle");
    // No swap between two starters or a starter and anyone else raises the XI
    const score = (xi) => xi.reduce((n, e) => n + (e.player ? F.positionRating(e.player, e.slot.role) : 0), 0);
    let better = false;
    const base = score(pick);
    for (let i = 0; i < pick.length; i++) {
      for (const p of squad) {
        const xi = pick.map((e) => ({ ...e }));
        const j = xi.findIndex((e) => e.player?.id === p.id);
        if (j === i) continue;
        if (j >= 0) xi[j].player = xi[i].player;
        xi[i].player = p;
        if (score(xi) > base) better = true;
      }
    }
    ok(!better, `no swap improves the picked XI (position ratings ${base})`);
    // Equal ratings: the natural fit plays there
    const twin = [...squad.slice(0, 12).map((p) => (p.id === 5 ? { ...p, positionRatings: { ...p.positionRatings, LB: 78 } } : p.id === 6 ? { ...p, positionRatings: { ...p.positionRatings, RB: 77 } } : p))];
    const tp = F.autoPickXI(twin, "4-3-3");
    ok(tp.find((e) => e.slot.role === "RB")?.player?.id === 5, "equal ratings: the natural right-back plays right-back");
    // Fewer than eleven: everyone placed, keeper in goal
    const few = F.autoPickXI(squad.slice(0, 7), "4-4-2");
    ok(few.filter((e) => e.player).length === 7 && few.find((e) => e.slot.role === "GK")?.player?.id === 1, "seven fit players: all seven placed, the keeper in goal");
    ok(/shownFirst: true/.test(src("src/utils/formations.js")) && /bestAssignment\(/.test(src("src/utils/formations.js")), "exact assignment; familiarity only between shapes that rate the same");
  }

  // ── 1. A world player signed: his page doesn't change ─────────────────────
  console.log("== signing a player of another league keeps his record");
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");
  const CU = h.req("src/utils/cupSim.js");
  const CS = h.req("src/utils/careerStats.js");
  const gs = h.req("src/utils/gameState.js");
  let s = await h.worldCareer("ENG1", "Man");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  WP.setWorldContext(s);
  // (the board keeps faith: a sacking would stop the season here)
  const trusted = (x) => ({ ...x, managerTrust: Math.max(80, x.managerTrust ?? 80), jobReview: null });
  for (let i = 0; i < 60; i++) {
    const r = h.playWeek(trusted(s));
    s = r.s;
    if (r.ended) break;
  }
  s = await h.nextSeason(s);
  WP.setWorldContext(s);
  for (let i = 0; i < 16; i++) s = h.playWeek(trusted(s)).s;
  WP.setWorldContext(s);
  const season = s.currentSeason;
  console.log(`(season ${season}, week ${s.currentWeek})`);
  ok(season === 2 && s.currentWeek > 10 && !s.sacked, "into the second season");
  const pool = WS.worldPool();
  const asPlayer = (row) => gs.convertDbPlayerToGamePlayer({ ...WP.ageDbRow(row), team_id: row.team_id });
  const euro = new Set();
  for (const c of Object.values(s.world.europe?.comps || {})) for (const x of c.order || []) euro.add(String(x));
  const inCareer = (id) => (s.teams || []).some((t) => t.players?.some((x) => String(x.id) === String(id)));
  let p = null;
  for (const row of pool.rows) {
    if (row.overall < 80 || row.position === "GK") continue;
    const pp = asPlayer(row);
    if (inCareer(pp.id)) continue;
    if (!WS.worldClubsThisSeason(s, pp).some((c) => euro.has(String(c)))) continue;
    if (!(WS.worldSimPlayer(s, pp).statistics?.[season]?.appearances > 6)) continue;
    p = pp;
    break;
  }
  ok(!!p, `a regular of a European club abroad: ${p?.name}`);
  if (p) {
    // What his page shows (PlayerScreen: worldSimPlayer + past ties + this season's ties)
    const shown = (pl) => {
      const b = CU.withPastCompGames(s, WS.worldSimPlayer(s, pl));
      return CU.withCompGames(s, b, WS.worldClubsThisSeason(s, pl));
    };
    const before = shown(p);
    const rowsOf = (pl) => CS.careerSeasonRows(pl).map((r) => `${r.season}|${r.teamId}|` + r.comps.map((c) => `${c.k}:${c.n}:${c.ap}:${c.g}:${c.a}`).sort().join(","));
    const want = rowsOf(before.player);
    const cardB = before.player.statistics[season];
    const logB = WS.worldGameLog(s, before.player).length + before.games.length;
    const histB = WS.worldSimPlayer(s, p).teamHistory;

    const s2 = gs.gameReducer({ ...s, budget: 1e10 }, { type: "BUY_PLAYER", payload: { player: { ...p }, fee: p.value } });
    const signed = s2.teams.find((t) => t.id === s2.playerTeam).players.find((x) => String(x.id) === String(p.id));
    ok(!!signed, "signed");
    // His page now (a career player: his own aggregate + the kept lines)
    const after = CU.withCompGames(s2, signed, [signed.teamId]).player;
    const got = rowsOf(after);
    ok(JSON.stringify(got) === JSON.stringify(want), `Season Stats unchanged (${want.length} rows: ${want.slice(0, 2).join(" / ")})`);
    if (JSON.stringify(got) !== JSON.stringify(want)) console.log("   before", want, "\n   after ", got);
    const card = CS.seasonCardWithFormer(after, season);
    ok(card && card.appearances === cardB.appearances && card.goals === cardB.goals && card.assists === cardB.assists, `season card unchanged (${cardB.appearances} apps, ${cardB.goals} goals, ${cardB.assists} assists)`);
    ok(card && card.yellowCards === cardB.yellowCards && card.redCards === cardB.redCards, `… cards too (${cardB.yellowCards} yellow, ${cardB.redCards} red)`);
    ok(signed.formerLog?.season === season && signed.formerLog.games.length === logB, `game log keeps his ${logB} games at the old club`);
    const histA = (signed.teamHistory || []).slice(0, histB.length).map((e) => `${e.teamId}@${e.startSeason}.${e.startWeek}`);
    ok(JSON.stringify(histA) === JSON.stringify(histB.map((e) => `${e.teamId}@${e.startSeason}.${e.startWeek}`)) && String(signed.teamHistory[signed.teamHistory.length - 1].teamId) === String(s2.playerTeam), `clubs unchanged, then us (${(signed.teamHistory || []).map((e) => e.teamName).join(" → ")})`);
    // He plays for us: no "Other matches" copy of his old club's games
    let s3 = s2;
    for (let i = 0; i < 2; i++) s3 = h.playWeek(s3).s;
    const later = s3.teams.find((t) => t.id === s3.playerTeam).players.find((x) => String(x.id) === String(p.id));
    const rows = CS.careerSeasonRows(later).filter((r) => r.season === season);
    ok(rows.every((r) => r.comps.every((c) => c.k !== "X")), `after two weeks with us: no "Other matches" line (${rows.map((r) => r.comps.map((c) => `${c.n} ${c.ap}`).join(", ")).join(" | ")})`);
    const card3 = CS.seasonCardWithFormer(later, season);
    ok(card3.appearances >= cardB.appearances && card3.appearances === cardB.appearances + (later.statistics?.[season]?.appearances || 0), `season card adds our games to his old club's (${card3.appearances})`);
    ok(/seasonCardWithFormer\(player, state\.currentSeason\)/.test(src("src/screens/PlayerScreen.js")) && /player\.formerLog/.test(src("src/screens/PlayerScreen.js")), "the player screen shows the kept card and games");
  }

  // A player the world moved: his clubs follow the moves
  const moved = (s.world.moves || []).find((x) => !x.loan && x.to != null && pool.byId.has(String(x.id)) && !inCareer(x.id));
  if (moved) {
    const mp = asPlayer(pool.byId.get(String(moved.id)));
    const th = WS.worldTeamHistory(s, mp) || [];
    const last = th[th.length - 1];
    const clubs = WS.worldClubsThisSeason(s, mp);
    ok(last && String(last.teamId) === String(clubs[clubs.length - 1]) && !last.endSeason, `a moved player's clubs end at his club now (${th.map((e) => `${e.teamName} ${e.startSeason}.${e.startWeek}`).join(" → ")})`);
    ok(th.some((e) => e.startSeason === moved.s && e.startWeek === moved.w), `… the move dated when it happened (season ${moved.s}, week ${moved.w})`);
  } else ok(true, "(no world move to check)");

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
