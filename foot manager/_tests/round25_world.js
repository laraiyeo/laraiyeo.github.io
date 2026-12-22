// Round 25 (world side):
//  • Every computer-run club brings through a youth intake each summer:
//    top flights 6 a club (17–18, wonderkids to top prospects), middle
//    divisions 3 (17–18, good prospects to squad players), the lowest
//    division 1 (17, a squad player). The career's league gets them for real
//    (squads trimmed to AI_SQUAD_CAP), the rest of the world gets the same
//    youngsters drawn from a seed and listed on the transfer market; a club
//    promoted into the league brings its youngsters with it (aiYouth.js).
//  • Clubs from other leagues and countries approach the manager's staff,
//    not only league rivals (staffSystem.poachSuitor), and only for staff
//    who'd still be good at their level (staffRelativity).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const Y = h.req("src/utils/aiYouth.js");
const AI = h.req("src/utils/academyInsights.js");
const SS = h.req("src/utils/staffSystem.js");
const SR = h.req("src/utils/staffRelativity.js");
const LT = h.req("src/utils/letters.js");
const AT = h.req("src/utils/aiTransfers.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root || path.join(__dirname, ".."), p), "utf8");
const yth = (t, season) => (t.players || []).filter((p) => /^yth_/.test(String(p.id)) && (season == null || p.youthIntake?.season === season));
// A senior's ceiling is his potential (academyInsights.prospectTier reads it as the pro potential)
const tier = (p) => AI.prospectTier({ proPotential: p.potential });
// No line cut below its minimum (some database squads start short of forwards: never fewer than before)
const lineOk = (t, was) => ["GK", "DEF", "MID", "FWD"].every((pos) => {
  const n = (x) => (x?.players || []).filter((p) => p.position === pos).length;
  return n(t) >= Math.min(AT.MIN_PER_POSITION[pos], was ? n(was) : AT.MIN_PER_POSITION[pos]);
});

(async () => {
  console.log("== the intake follows the division");
  let s = await h.worldCareer("ENG1", "Tottenham", false);
  {
    ok(Y.tierBand(s.world, "ENG1") === "top" && Y.tierBand(s.world, "ENG2") === "mid" && Y.tierBand(s.world, "ENG3") === "last", "Premier League top, Championship middle, League One last");
    ok(Y.tierBand(null, "x", 1) === "top" && Y.tierBand(null, "x", 2) === "mid", "no world: by the league's level");
    const club = { id: "77", name: "Test FC", rating: 78, nationality: "England" };
    const a = Y.youthIntakeFor(club, 2, "top");
    const b = Y.youthIntakeFor(club, 2, "top");
    ok(JSON.stringify(a) === JSON.stringify(b), "drawn from a seed: the same youngsters every time");
    ok(a.length >= 6 && a.every((p) => p.age >= 17 && p.age <= 18 && p.potential >= 78 && p.potential <= 93), `top flight: ${a.length} aged 17–18, potential 78–93 (${a.map((p) => `${p.overall}/${p.potential}`).join(" ")})`);
    ok(a.every((p) => ["wonderkid", "top"].includes(tier(p).key)), `…all wonderkids or top prospects (${a.map((p) => tier(p).label).join(", ")})`);
    ok(new Set(a.map((p) => p.position)).size === 4 && a.filter((p) => p.position === "GK").length === 1, "…a balanced six (a keeper, two of each outfield line)");
    ok(a.every((p) => p.value > 0 && p.wage > 0 && p.contract === 3 && p.originalPositions && p.nationality && p.name), "…full players: value, wage, contract, roles, nationality, name");
    const big = Array.from({ length: 30 }, (_, i) => Y.youthIntakeFor({ ...club, id: `b${i}`, rating: 84 }, 2, "top").length);
    ok(big.every((n) => n === 6 || n === 7) && big.includes(7), "the biggest clubs sometimes take in a seventh");
    const mid = Array.from({ length: 20 }, (_, i) => Y.youthIntakeFor({ ...club, id: `m${i}`, rating: 68 }, 2, "mid")).flat();
    ok(mid.length === 60 && mid.every((p) => p.age >= 17 && p.age <= 18 && ["good", "squad"].includes(tier(p).key)), `middle division: 3 a club, 17–18, good prospects / squad players (${[...new Set(mid.map((p) => tier(p).label))].join(", ")})`);
    const last = Array.from({ length: 20 }, (_, i) => Y.youthIntakeFor({ ...club, id: `l${i}`, rating: 62 }, 2, "last")).flat();
    ok(last.length === 20 && last.every((p) => p.age === 17 && tier(p).key === "squad"), "lowest division: 1 a club, aged 17, a squad player");
    const tops = Array.from({ length: 40 }, (_, i) => Y.youthIntakeFor({ ...club, id: `t${i}` }, 2, "top")).flat();
    const wk = tops.filter((p) => tier(p).key === "wonderkid").length / tops.length;
    ok(wk > 0.15 && wk < 0.5, `wonderkids are the minority of a top-flight intake (${Math.round(wk * 100)}%)`);
  }

  console.log("== the summer: the league's clubs promote their intakes");
  const before = s;
  let s2 = await h.nextSeason(s);
  {
    const ai = s2.teams.filter((t) => !t.guest && t.id !== s2.playerTeam);
    const mine = s2.teams.find((t) => t.id === s2.playerTeam);
    ok(ai.every((t) => yth(t, 2).length >= 6), `every AI club has 6+ new youngsters (${ai.map((t) => yth(t, 2).length).join(",")})`);
    ok(yth(mine).length === 0, "…not the manager's club (it has its own academy)");
    ok(ai.every((t) => t.players.length <= Math.max(Y.AI_SQUAD_CAP, before.teams.find((x) => x.id === t.id)?.players.length || 0)), `squads stay within the cap (${ai.map((t) => t.players.length).join(",")})`);
    ok(ai.every((t) => t.players.length <= Y.AI_SQUAD_CAP + 7 && lineOk(t, before.teams.find((x) => x.id === t.id))), "…and no line is cut below its minimum");
    const mail = s2.mailbox.find((m) => m.data?.kind === "aiYouth");
    ok(!!mail && /new faces/.test(mail.subject) && mail.data.count === ai.reduce((n, t) => n + yth(t, 2).length, 0), `a mail about the intakes: "${mail?.subject}"`);
    const cut = (s2.freeAgents || []).filter((p) => p.released?.squadCut);
    ok(cut.every((p) => (p.overall || 0) >= Y.RELEASE_POOL_MIN_OVR && p.teamId == null), `squad cuts worth a contract are free agents (${cut.length})`);
    const dbCut = cut.filter((p) => /^\d+$/.test(String(p.id)));
    ok(dbCut.every((p) => (s2.retiredIds || []).includes(String(p.id))), "…and the database market stops listing them at the old club");
    // They develop like everyone else: the yearly aging moves them
    const Ag = h.req("src/utils/aging.js");
    const t0 = ai[0];
    const aged = Ag.ageWorld({ ...s2, teams: [t0] }, { year: 2030, rng: () => 0.5 }).teams[0];
    const grew = yth(aged, 2).filter((p) => p.overall > yth(t0, 2).find((x) => x.id === p.id).overall).length;
    ok(grew >= 4 && yth(aged, 2).every((p) => p.age === yth(t0, 2).find((x) => x.id === p.id).age + 1), `they age and grow with the yearly aging (${grew}/${yth(t0, 2).length} improved)`);
  }

  console.log("== the rest of the world's intakes are on the market");
  {
    const wm = Y.worldYouthMarket(s2, {});
    const userClubs = new Set(s2.teams.map((t) => String(t.id)));
    ok(wm.length > 1500, `world youngsters listed (${wm.length})`);
    ok(wm.every((p) => !userClubs.has(String(p.teamId)) && p.teamName && p.youthIntake?.season === 2), "…at their clubs abroad / in other divisions, not the career's league");
    const byClub = {};
    wm.forEach((p) => (byClub[p.teamId] = (byClub[p.teamId] || 0) + 1));
    const eng2 = (s2.world.leagues.ENG2?.teams || []).map(String).filter((id) => byClub[id]);
    const eng3 = (s2.world.leagues.ENG3?.teams || []).map(String).filter((id) => byClub[id]);
    ok(eng2.length > 10 && eng2.every((id) => byClub[id] === 3), `Championship clubs: 3 each (${eng2.length} clubs)`);
    ok(eng3.length > 10 && eng3.every((id) => byClub[id] === 1), `League One clubs: 1 each (${eng3.length} clubs)`);
    const again = Y.worldYouthMarket({ ...s2 }, {});
    ok(again.length === wm.length && again[0].id === wm[0].id && again[0].overall === wm[0].overall, "the same players every time the market loads");
    const taken = new Set([wm[0].id]);
    ok(!Y.worldYouthMarket(s2, { taken }).some((p) => p.id === wm[0].id), "a youngster already in the career isn't listed again");
    const later = Y.worldYouthMarket({ ...s2, lastAgedYear: (s2.lastAgedYear || 2026) + 1 }, {});
    const p0 = later.find((p) => p.id === wm[0].id);
    ok(p0 && p0.age === wm[0].age + 1 && p0.overall >= wm[0].overall, `…a New Year later he's a year older (${wm[0].age}→${p0?.age}, ${wm[0].overall}→${p0?.overall})`);
    const ts = src("src/screens/TransferScreen.js");
    ok(/worldYouthMarket\(state, \{ taken: careerTakenIds\(state\), realNames, dbName: dbTeamName \}\)/.test(ts), "TransferScreen lists them with the regens");
    // The market can take it: filter + sort the whole lot quickly
    const big = [...Array.from({ length: 20000 }, (_, i) => ({ id: `d${i}`, name: `P ${i}`, overall: 40 + (i % 50), age: 17 + (i % 20), position: "MID", value: i * 1000 })), ...wm];
    const t0 = Date.now();
    for (let k = 0; k < 5; k++) big.filter((p) => p.overall >= 60 && p.age <= 23).sort((a, b) => b.value - a.value);
    ok((Date.now() - t0) / 5 < 60, `filtering + sorting ${big.length} players: ${((Date.now() - t0) / 5).toFixed(1)} ms`);
  }

  console.log("== a club coming up brings its youngsters");
  {
    const s3 = await h.nextSeason(s2);
    const inc = s3.teams.filter((t) => !s2.teams.some((x) => x.id === t.id) && !t.guest);
    const brought = inc.map((t) => yth(t, 2).length);
    ok(inc.length > 0 && brought.every((n) => n >= 1), `promoted clubs arrive with last summer's intake (${inc.map((t, i) => `${t.name}: ${brought[i]}`).join(", ")})`);
    const ids = new Set(Y.worldYouthMarket(s2, {}).map((p) => p.id));
    // (its own intake: since the pre-season round a promoted club may also have bought a league club's youngster)
    ok(inc.every((t) => yth(t, 2).filter((p) => String(p.youthIntake?.clubId) === String(t.id)).every((p) => ids.has(p.id))), "…the same players the market listed");
    ok(inc.every((t) => yth(t, 3).length >= 6), "…and this summer's top-flight intake on top");
    ok(s3.teams.filter((t) => !t.guest && t.id !== s3.playerTeam).every((t) => t.players.length <= Y.AI_SQUAD_CAP + 7 && lineOk(t, s2.teams.find((x) => x.id === t.id))), "squads still sane");
  }

  console.log("== smaller divisions");
  {
    let c = await h.worldCareer("ENG3", "", false);
    c = await h.nextSeason(c);
    const ai = c.teams.filter((t) => !t.guest && t.id !== c.playerTeam);
    ok(ai.every((t) => yth(t, 2).length === 1 && yth(t, 2)[0].age === 17), `League One: one 17-year-old each (${ai.length} clubs)`);
    let d = await h.worldCareer("ENG2", "", false);
    d = await h.nextSeason(d);
    const ai2 = d.teams.filter((t) => !t.guest && t.id !== d.playerTeam);
    ok(ai2.every((t) => yth(t, 2).length === 3), "Championship: three each");
  }

  console.log("== clubs from other leagues approach your staff");
  {
    const st = s2;
    const roles = Object.keys(st.staff || {});
    const role = roles[0];
    const base = { ...(st.staff?.[role] || { name: "Pat Coach", wage: 5000 }), role };
    const strength = SR.leagueStrengthFor(st);
    // A coach who'd be a 5★ here: good enough for other top flights
    const star = { ...base, ability: SR.toAbility(95, strength), rating: 95 };
    const picks = Array.from({ length: 60 }, (_, i) => SS.poachSuitor(st, star, { rep: 75, roll: (tag) => ((i * 7919 + tag.length * 104729) % 1000) / 1000 }));
    const away = picks.filter((x) => x.from);
    ok(away.length > 20 && picks.some((x) => !x.from), `league rivals and clubs from other leagues both come calling (${away.length}/60 from elsewhere)`);
    ok(away.some((x) => x.from.abroad) && away.every((x) => x.from.key !== st.world.userLeague && x.club && x.clubId), `…including clubs abroad (${[...new Set(away.map((x) => x.from.country))].slice(0, 6).join(", ")})`);
    ok(away.every((x) => x.from.stars >= SS.POACH_MIN_STARS_THERE), "…only from leagues where they'd still be a 2½★+");
    ok(picks.every((x) => x.wageMult >= 1.35 && x.wageMult <= 1.7), "a bigger club offers more: 35–70% over their wage");
    // A coach who's only decent here: the top flights abroad don't ask
    const plain = { ...base, ability: SR.toAbility(62, strength), rating: 62 };
    const p2 = Array.from({ length: 40 }, (_, i) => SS.poachSuitor(st, plain, { rep: 75, roll: (tag) => ((i * 7919 + tag.length * 104729) % 1000) / 1000 }));
    ok(p2.every((x) => !x.from || x.from.stars >= SS.POACH_MIN_STARS_THERE), "a modest coach: never a club where they'd be out of their depth");
    // No world: the old league-rival behaviour
    const nw = SS.poachSuitor({ ...st, world: null }, star, { rep: 75, roll: () => 0.3 });
    ok(!nw.from && nw.wageMult === 1.35 && st.teams.some((t) => t.name === nw.club), "no world: a league rival, as before");
    // The letter names the league and country; the accept / refuse choices are unchanged
    const x = away.find((y) => y.from.abroad) || away[0];
    const poach = { role, id: base.id ?? null, name: base.name, club: x.club, from: x.from, current: 5000, wage: 7000, promiseTime: false, member: null };
    const { letter } = LT.pickLetter(st, { poach });
    ok(letter && letter.subject === `${x.club} want ${base.name}` && letter.body.includes(x.from.league) && (!x.from.abroad || letter.body.includes(x.from.country)), `the letter: "${letter?.body.split("\n")[0]}"`);
    ok(letter.data.from?.key === x.from.key && letter.choices.map((c) => c.label).join("/") === "Match it/Wish them well", "…with the same Match it / Wish them well choice");
    const cr = src("src/utils/clubReducer.js");
    ok(/poachSuitor\(s, m, \{ rep, roll:/.test(cr) && /wage: niceMoney\(m\.wage \* suitor\.wageMult\)/.test(cr), "the weekly staff tick uses it");
    ok(/d\.from\?\.league \? <Fact label=\{d\.from\.abroad \? "From abroad" : "From"\}/.test(src("src/components/MailDetail.js")), "the mail shows where the offer is from");
  }

  console.log(fails ? `\n${fails} check(s) FAILED` : "\nall round 25 world checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
