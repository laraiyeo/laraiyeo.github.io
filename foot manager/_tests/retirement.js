// Retirement: from 34 a player may announce (at the New Year) that the season
// is his last, finishes it, and retires at the rollover. The manager gets a
// mail for the announcement and for the retirement; AI players retire too
// (no mail, the club signs a replacement). The retiree comes back as an
// 18-21-year-old regen with a lower overall in the free-agent pool that the
// transfer market lists.
const h = require("./h");
const { req, career } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

(async () => {
  const gs = req("src/utils/gameState.js");
  const AG = req("src/utils/aging.js");
  const R = req("src/utils/retirement.js");

  console.log("== retirement chance");
  ok(R.retirementChance(33, 60) === 0 && R.retirementChance(30, 50) === 0, "nobody under 34 retires");
  ok(R.retirementChance(34, 75) > 0 && R.retirementChance(36, 75) > R.retirementChance(34, 75) && R.retirementChance(38, 75) > R.retirementChance(36, 75), "the chance rises with age");
  ok(R.retirementChance(35, 86) < R.retirementChance(35, 66), "…and falls with overall");
  ok(R.retirementChance(40, 90) === 1, "everyone stops by 40");
  console.log(`  34/80 ${R.retirementChance(34, 80).toFixed(2)}, 35/72 ${R.retirementChance(35, 72).toFixed(2)}, 37/68 ${R.retirementChance(37, 68).toFixed(2)}`);

  console.log("== regens");
  const rng = seeded(11);
  const star = { id: "9", name: "Old Star", position: "FWD", nationality: "England", age: 37, overall: 76, potential: 91, pace: 60, shooting: 82, passing: 75, dribbling: 74, defending: 35, physical: 66, value: 2e6, wage: 9e4, statistics: { 1: { goals: 10 } }, awards: [{ key: "ballon" }] };
  const journeyman = { ...star, id: "8", name: "Journey Man", overall: 62, potential: 66 };
  const rs = Array.from({ length: 60 }, () => R.makeRegen(star, { year: 2027, season: 2, club: "Club", rng }));
  const rj = Array.from({ length: 60 }, () => R.makeRegen(journeyman, { year: 2027, season: 2, rng }));
  console.log(`  peak 91 → OVR ${Math.min(...rs.map((p) => p.overall))}-${Math.max(...rs.map((p) => p.overall))} (pot avg ${avg(rs.map((p) => p.potential)).toFixed(1)}); peak 66 → OVR ${Math.min(...rj.map((p) => p.overall))}-${Math.max(...rj.map((p) => p.overall))} (pot avg ${avg(rj.map((p) => p.potential)).toFixed(1)})`);
  ok([...rs, ...rj].every((p) => p.age >= 18 && p.age <= 21), "regens are 18-21");
  ok([...rs, ...rj].every((p) => p.overall >= 45 && p.overall <= 62), "regen overall 45-62");
  ok(avg(rs.map((p) => p.overall)) > avg(rj.map((p) => p.overall)) + 3 && avg(rs.map((p) => p.potential)) > avg(rj.map((p) => p.potential)) + 10, "a bigger peak gives a better regen, and potential follows the old peak");
  ok(rs.every((p) => p.potential > p.overall), "regens have room to grow");
  const r0 = rs[0];
  ok(r0.name === star.name && r0.position === "FWD" && r0.nationality === "England" && r0.id !== star.id && r0.formerOf?.id === "9", "same name/position/nationality, new id, linked to the old player");
  ok(!r0.statistics && !r0.awards && r0.teamId == null && r0.teamName === "Free agent", "a clean record, no club");

  console.log("== career: announcements at the New Year, retirement at the rollover");
  let s = await career();
  const me = (st) => st.teams.find((t) => t.id === st.playerTeam);
  const answer = (st) => {
    for (const mm of (st.mailbox || []).filter((x) => x.requiresReply && !x.answered && x.season === st.currentSeason))
      st = gs.gameReducer(st, { type: gs.gameActions.ANSWER_MAIL, payload: { id: mm.id, answer: mm.choices?.[0]?.label || "OK" } });
    return st;
  };
  const advance = (st) => gs.gameReducer(answer(st), { type: gs.gameActions.ADVANCE_WEEK });
  // Rig the ages: one of mine turns 40 (certain), one turns 34, one AI veteran turns 40
  const myVet = me(s).players[3];
  const myYoung = me(s).players.find((p) => p.age < 30 && p.id !== myVet.id);
  const ai = s.teams.find((t) => t.id !== s.playerTeam);
  const aiVet = ai.players[0];
  const aiSize = ai.players.length;
  s = {
    ...s,
    teams: s.teams.map((t) =>
      t.id === s.playerTeam
        ? { ...t, captain: myVet.id, players: t.players.map((p) => (p.id === myVet.id ? { ...p, age: 39 } : p)) }
        : t.id === ai.id
          ? { ...t, players: t.players.map((p) => (p.id === aiVet.id ? { ...p, age: 39 } : p)) }
          : t,
    ),
  };
  const w = AG.newYearWeek(1);
  s = { ...s, currentWeek: w - 1, matches: s.matches.map((x) => (x.week < w - 1 ? { ...x, played: true, homeScore: 0, awayScore: 0 } : x)) };
  const mailsBefore = (s.mailbox || []).length;
  s = advance(s);
  const flagged = s.teams.flatMap((t) => t.players.filter((p) => p.retiring).map((p) => ({ ...p, club: t.id })));
  console.log(`  New Year: ${flagged.length} players announce their retirement (ages ${[...new Set(flagged.map((p) => p.age))].sort().join(", ")})`);
  ok(flagged.every((p) => p.age >= 34), "only players of 34+ announce a retirement");
  const vetNow = me(s).players.find((p) => p.id === myVet.id);
  ok(vetNow?.age === 40 && vetNow.retiring?.year === 2026, "my 40-year-old announces his retirement");
  ok(s.teams.find((t) => t.id === ai.id).players.find((p) => p.id === aiVet.id)?.retiring, "AI veterans announce too");
  const intent = (s.mailbox || []).filter((m) => m.data?.kind === "retirement" && m.data.phase === "intent");
  const myFlagged = me(s).players.filter((p) => p.retiring);
  ok(intent.length === myFlagged.length && intent.some((m) => m.playerId === myVet.id), "a mail for each of my players announcing it (and none for AI players)");
  console.log(`  mail: "${intent[0]?.subject}" — ${intent[0]?.body.slice(0, 90)}…`);
  ok(!me(s).players.find((p) => p.id === myYoung.id)?.retiring, "a young player doesn't retire");
  // He finishes the season
  for (let i = 0; i < 3; i++) s = advance(s);
  ok(me(s).players.some((p) => p.id === myVet.id), "he is still in the squad for the rest of the season");

  const oldPlayers = Object.fromEntries(s.teams.flatMap((t) => t.players.map((p) => [p.id, p])));
  let n = await h.nextSeason(s);
  ok(!me(n).players.some((p) => p.id === myVet.id), "my veteran has retired at the rollover");
  ok(me(n).captain !== myVet.id, "…and he is no longer captain");
  ok(!n.teams.some((t) => t.players.some((p) => p.id === aiVet.id)), "the AI veteran has retired");
  // (the club he was at when he retired: an AI deal may have moved him during the season)
  const lastClub = s.teams.find((t) => t.players.some((p) => p.id === aiVet.id))?.id ?? ai.id;
  const aiAfter = n.teams.find((t) => t.id === lastClub);
  if (aiAfter) ok(aiAfter.players.some((p) => p.replacementFor === aiVet.id), "the AI club signed a replacement for him");
  const retiredMail = (n.mailbox || []).filter((m) => m.data?.kind === "retirement" && m.data.phase === "retired");
  ok(retiredMail.length === myFlagged.length && retiredMail.some((m) => m.playerId === myVet.id), "a mail when each of my players actually retires");
  console.log(`  mail: "${retiredMail[0]?.subject}" — ${retiredMail[0]?.body.replace(/\n+/g, " ").slice(0, 160)}…`);
  ok(n.teams.every((t) => t.players.every((p) => !p.retiring)), "nobody flagged is left in a squad");
  // A season away first: the regen waits, not in the pool yet
  ok(!(n.freeAgents || []).some((p) => p.formerOf?.id === myVet.id), "the season right after: no regen on the market yet");
  const waiting = (n.pendingRegens || []).find((p) => p.formerOf?.id === myVet.id);
  ok(!!waiting && waiting.formerOf.returnSeason === n.currentSeason + 1, `…he waits a season (back for season ${waiting?.formerOf?.returnSeason}, now season ${n.currentSeason})`);
  // One regen per retiree: the squad players who announced it, plus any veteran
  // an AI club released into the free pool during the season who retired from there
  {
    const regens = n.pendingRegens || [];
    const squadIds = new Set(flagged.filter((p) => !p.isLoan).map((p) => String(p.id)));
    const poolIds = new Set((s.freeAgents || []).map((p) => String(p.id)));
    const per = {};
    regens.forEach((r) => (per[String(r.formerOf?.id)] = (per[String(r.formerOf?.id)] || 0) + 1));
    ok([...squadIds].every((id) => per[id] === 1) && regens.every((r) => squadIds.has(String(r.formerOf?.id)) || poolIds.has(String(r.formerOf?.id))) && Object.values(per).every((c) => c === 1), `one waiting regen per retiree (${squadIds.size} from squads, ${regens.length - squadIds.size} from the free pool)`);
  }
  ok(/season \d+/.test(retiredMail.find((m) => m.playerId === myVet.id)?.body || "") && !/has since appeared/.test(retiredMail[0]?.body || ""), "the retirement mail says when he'll be back");
  ok((n.retiredIds || []).includes(String(myVet.id)) && (n.retiredIds || []).includes(String(aiVet.id)), "retired ids recorded (the database market drops them)");
  n = await h.nextSeason(n);
  const regen = (n.freeAgents || []).find((p) => p.formerOf?.id === myVet.id);
  console.log(`  season ${n.currentSeason}: free agents ${(n.freeAgents || []).length}; ${myVet.name} is back: ${regen ? `${regen.age}y ${regen.overall} OVR (pot ${regen.potential}) id ${regen.id}` : "missing"}`);
  ok(regen && regen.name === myVet.name && regen.age >= 18 && regen.age <= 21 && regen.overall < oldPlayers[myVet.id].overall && regen.overall <= 62, "a season later the retiree is back as a weaker 18-21-year-old regen");
  ok(!(n.pendingRegens || []).some((p) => p.formerOf?.id === myVet.id), "…and no longer waiting");
  ok((n.mailbox || []).some((m) => m.data?.phase === "regen" && m.data.formerId === myVet.id), "the manager hears his old player is back");
  ok(R.pruneFreeAgents({ ...n, currentSeason: n.currentSeason }).freeAgents.some((p) => p.id === regen.id), "the returned regen isn't pruned straight away");

  console.log("== the transfer market finds them");
  const market = R.marketFreeAgents(n);
  ok(market.some((p) => p.id === regen.id && p.teamName === "Free agent" && p.teamId == null), "the free agent is listed in the market");
  ok(R.retiredIdSet(n).has(String(myVet.id)), "and the old player is filtered from the database market");
  const budget = me(n).budget;
  let b = gs.gameReducer(n, { type: "BUY_PLAYER", payload: { playerId: regen.id, player: { ...market.find((p) => p.id === regen.id), contract: 3, wage: 4000 } } });
  ok(me(b).players.some((p) => p.id === regen.id && p.formerOf?.id === myVet.id) && !(b.freeAgents || []).some((p) => p.id === regen.id), "signing him moves him from the pool into the squad");
  ok(me(b).budget === budget - regen.value, "he costs his (modest) value");
  // Released veterans in the pool retire as well
  const vetFree = { ...regen, id: "fa_vet", regen: undefined, formerOf: undefined, age: 38, overall: 66, released: { season: n.currentSeason, club: "X" } };
  const rf = R.retireAtSeasonEnd({ ...n, freeAgents: [vetFree], pendingRegens: [] }, { rng: () => 0 });
  ok(!(rf.freeAgents || []).some((p) => p.id === "fa_vet") && (rf.pendingRegens || []).some((p) => p.formerOf?.id === "fa_vet"), "a 38-year-old free agent retires (and comes back later as a regen)");

  console.log("== saves stay bounded");
  const many = Array.from({ length: 120 }, (_, i) => ({ ...regen, id: `x${i}`, formerOf: { ...regen.formerOf, retiredSeason: 2 } }));
  const pruned = R.pruneFreeAgents({ currentSeason: 2, freeAgents: many });
  ok(pruned.freeAgents.length === R.FREE_AGENT_CAP, `free-agent pool capped at ${R.FREE_AGENT_CAP}`);
  ok(R.pruneFreeAgents({ currentSeason: 2 + R.FREE_AGENT_SEASONS, freeAgents: many.slice(0, 5) }).freeAgents.length === 0, "unsigned regens leave the pool after two seasons");
  ok(R.pruneFreeAgents({ currentSeason: 3 }) && gs.gameReducer(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: { ...JSON.parse(JSON.stringify(s)), freeAgents: undefined, retiredIds: undefined } }).teams.length > 0, "old saves without the new fields load");

  console.log(fails ? `\n${fails} FAILED` : "\nall retirement checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
