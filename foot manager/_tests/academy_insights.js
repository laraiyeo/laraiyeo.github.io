// Youth Academy insights (utils/academyInsights.js): potential stars, growth
// since joining + the capped season history, academy shape, intake timing,
// graduates (and where they are now) and the Head of Youth card.
const h = require("./h");
const { req, career, playWeek, nextSeason } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const I = req("src/utils/academyInsights.js");
  const A = req("src/utils/academy.js");

  console.log("== potential stars and tiers");
  ok(I.potentialStars({ proPotential: 90 }) === 5 && I.potentialStars({ proPotential: 70 }) === 2.5 && I.potentialStars({ proPotential: 40 }) === 0.5, "50 → ½★, 70 → 2½★, 90 → 5★, clamped");
  ok(I.potentialStars({ academyPotential: 63 }) === I.potentialStars({ proPotential: 70 }), "no pro potential → academy potential + 7");
  ok(I.prospectTier({ proPotential: 92 }).key === "wonderkid" && I.prospectTier({ proPotential: 52 }).key === "long", "tiers");
  const kids = A.generateAcademyPlayers(60, 5);
  ok(kids.every((p) => I.potentialStars(p) >= 0.5 && I.potentialStars(p) <= 5 && I.potentialStars(p) * 2 === Math.round(I.potentialStars(p) * 2)), "every generated kid gets a half-step 0.5-5 star rating");

  console.log("== development progress");
  const p = { overall: 50, academyPotential: 70, academyStartStats: { overall: 40 }, joinedSeason: 2, seasonProgress: [{ week: 1, overall: 47 }, { week: 2, overall: 48 }, { week: 3, overall: 50 }] };
  const d = I.devProgress(p, 4);
  ok(d.start === 40 && d.gain === 10 && d.remaining === 20 && Math.abs(d.filled - 1 / 3) < 1e-9, "gain, remaining and share of the way to potential");
  ok(d.seasons === 2 && d.recent === 3, "seasons in the academy and recent weekly gain");
  ok(I.devProgress({ overall: 45 }, 1).gain === 0 && I.devProgress({ overall: 45 }, 1).seasons === null, "old saves without start stats: no crash, no gain");
  ok(I.devProgress({ overall: 70, academyPotential: 70, academyStartStats: { overall: 70 } }).filled === 1, "already at potential → full");

  console.log("== capped season history and the growth line");
  let hist = [];
  for (let s = 1; s <= 9; s++) hist = I.pushOvrHistory(hist, s, 40 + s);
  ok(hist.length === I.OVR_HISTORY_CAP && hist[0].season === 9 - I.OVR_HISTORY_CAP + 1 && hist[hist.length - 1].overall === 49, `history capped at ${I.OVR_HISTORY_CAP}, oldest dropped`);
  ok(I.pushOvrHistory([{ season: 3, overall: 40 }], 3, 44).length === 1, "same season replaced, not duplicated");
  ok(I.pushOvrHistory(undefined, 1, 40.6)[0].overall === 41, "starts from nothing (old saves), rounded");
  const series = I.progressSeries({ ...p, ovrHistory: [{ season: 2, overall: 43 }, { season: 3, overall: 46 }] }, 16);
  ok(series[0].value === 40 && series[0].label === "S2" && series[1].label === "S2" && series[series.length - 1].value === 50, "join point, season ends, then this season's weeks");
  const long = I.progressSeries({ overall: 60, academyStartStats: { overall: 40 }, seasonProgress: Array.from({ length: 40 }, (_, i) => ({ week: i + 1, overall: 40 + i / 2 })) }, 12);
  ok(long.length === 12 && long[long.length - 1].label === "W40", "long seasons thinned, last week kept");
  ok(I.progressSeries({ overall: 44 }).length === 1, "no history: just today's OVR");

  console.log("== shape of the academy");
  const ac = [
    { position: "GK", age: 14 }, { position: "DEF", age: 15 }, { position: "DEF", age: 17 }, { position: "MID", age: 18, overall: 60, name: "Old" },
    { position: "MID", age: 16 }, { position: "FWD", age: 13 }, { position: "DEF", age: 16 }, { position: "MID", age: 12 },
  ];
  const mix = I.positionMix(ac);
  ok(mix.reduce((s, m) => s + m.count, 0) === ac.length, "every kid counted once by position");
  ok(mix.find((m) => m.pos === "FWD").short && !mix.find((m) => m.pos === "DEF").short, "light on forwards flagged");
  const am = I.ageMix(ac);
  ok(am.ages.reduce((s, a) => s + a.count, 0) === ac.length, "every kid counted once by age (under-13s in the first bar)");
  ok(am.eligible.length === 2 && am.leaving.length === 1 && am.leaving[0].name === "Old", `an 18-year-old leaves at the next intake (leave age ${A.ACADEMY_LEAVE_AGE})`);

  console.log("== facility, intake timing, Head of Youth");
  const st = { facilities: { youthAcademy: { level: 4 } }, currentWeek: 10, currentSeason: 2, matches: [{ week: 38 }, { week: 40, isCup: true }] };
  const fi = I.facilityInfo(st, 12);
  ok(fi.level === 4 && fi.capacity === A.academyCapacity(4) && fi.free === fi.capacity - 12, `facility level/capacity (${fi.capacity})`);
  const ni = I.nextIntake(st);
  ok(ni.seasonLength === 38 && ni.weeksLeft === 29 && ni.nextSeason === 3, "weeks to the intake ignore cup weeks");
  ok(I.nextIntake({ ...st, currentWeek: 39 }).weeksLeft === 0, "season over: intake is next");
  ok(I.headOfYouth({ staff: {} }) === null, "no Head of Youth → null");
  const hoy = I.headOfYouth({ staff: { youthCoach: { name: "Ana Silva", rating: 85, sub: { development: 4, trials: 3.5 }, contract: 2 } } });
  ok(hoy.stars > 3 && hoy.development === 4 && hoy.trials === 3.5 && hoy.contract === 2, "Head of Youth card data");

  console.log("== sorting / filtering prospects");
  const ps = [
    { id: 1, position: "GK", age: 17, overall: 50, proPotential: 80, locked: true },
    { id: 2, position: "MID", age: 14, overall: 40, proPotential: 88 },
    { id: 3, position: "MID", age: 16, overall: 55, proPotential: 60, academyStartStats: { overall: 40 } },
  ];
  ok(I.sortProspects(ps).map((x) => x.id).join() === "2,1,3", "default: best potential first");
  ok(I.sortProspects(ps, { sort: "growth" })[0].id === 3, "growth sort");
  ok(I.sortProspects(ps, { filter: "READY" }).length === 1 && I.sortProspects(ps, { filter: "LOCKED" })[0].id === 1 && I.sortProspects(ps, { filter: "MID" }).length === 2, "filters");

  console.log("== graduates: real career, promote, sell, season rollover");
  let s = await career();
  const team = () => s.teams.find((t) => t.id === s.playerTeam);
  const kid = { ...team().academyPlayers[0], age: 17 };
  // Promote the way the Academy screen does
  const senior = {
    ...kid, isAcademy: false, locked: false,
    academyGraduate: I.graduateTag(team(), s.currentSeason, s.currentWeek, kid.overall),
    teamId: s.playerTeam, teamHistory: [{ teamId: s.playerTeam, teamName: team().name, startSeason: s.currentSeason, startWeek: s.currentWeek }],
  };
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: [...t.players, senior], academyPlayers: t.academyPlayers.slice(1) } : t)) };
  // An older save's graduate (no tag): academy start stats + career began here
  const oldGrad = { ...team().academyPlayers[0], id: "old_grad", isAcademy: false, teamHistory: [{ teamId: s.playerTeam, startSeason: 1 }] };
  const other = s.teams.find((t) => t.id !== s.playerTeam);
  s = { ...s, teams: s.teams.map((t) => (t.id === other.id ? { ...t, players: [...t.players, { ...oldGrad, teamHistory: [...oldGrad.teamHistory, { teamId: other.id, startSeason: 1 }] }] } : t)) };
  let g = I.academyGraduates(s);
  ok(g.length === 2, `both graduates found (${g.length})`);
  ok(g.find((x) => x.player.id === senior.id).atClub && g.find((x) => x.player.id === "old_grad").team.id === other.id, "where they are now: our squad / sold to another club");
  ok(!g.some((x) => team().academyPlayers.some((a) => a.id === x.player.id)), "kids still in the academy are not graduates");
  ok(I.academyGraduates(s, other.id).length === 0, "graduates belong to the club that produced them");
  const T = req("src/utils/teamInsights.js");
  ok(T.registration(team().players, { clubId: s.playerTeam }).graduates === 1, "Team Management counts the graduate as homegrown");

  // Season rollover writes the capped OVR history for academy kids
  for (let i = 0; i < 60; i++) { const r = playWeek(s); s = r.s; if (r.ended) break; }
  const before = team().academyPlayers.map((p) => ({ id: p.id, overall: p.overall }));
  const season = s.currentSeason;
  s = await nextSeason(s);
  const after = team().academyPlayers.filter((p) => before.some((b) => b.id === p.id));
  ok(after.length > 0 && after.every((p) => (p.ovrHistory || []).some((h) => h.season === season && h.overall === before.find((b) => b.id === p.id).overall)), `season ${season} end OVR recorded for ${after.length} kids still in the academy`);
  ok(after.every((p) => !(p.seasonProgress || []).length), "weekly progress still resets each season");
  const gAfter = I.academyGraduates(s);
  ok(gAfter.some((x) => x.player.id === senior.id), "graduate still tracked after the season rollover");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
