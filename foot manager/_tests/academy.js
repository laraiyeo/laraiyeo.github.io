// Academy intake: size grows with the Youth Academy level (max 30), varies
// with club reputation / youth budget / Head of Youth, and the manager's
// intake policy (keep all vs auto-release unlocked players).
const h = require("./h");
const { req, career } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const r1 = (v) => Math.round(v * 10) / 10;

(async () => {
  const A = req("src/utils/academy.js");
  const gs = req("src/utils/gameState.js");

  console.log("== capacity and intake ceiling grow with the academy level");
  const caps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((l) => A.academyCapacity(l));
  console.log(`  capacity by level: ${caps.join(" ")}`);
  ok(caps[0] === 10 && caps[9] === 30 && caps.every((c, i) => i === 0 || c >= caps[i - 1]), "10 at Lv 1 → 30 at Lv 10, never shrinking");
  ok(A.academyCapacity(15) === 30 && A.academyCapacity(undefined) === 10, "clamped: max 30, old saves without a level get 10");

  console.log("== intake size varies with club, youth budget and Head of Youth");
  const rolls = (ctx, n = 600) => Array.from({ length: n }, () => A.rollIntakeSize(ctx));
  const small = { level: 5, reputation: 55, youthBudget: 0, youthCoachRating: 0 };
  const big = { level: 5, reputation: 92, youthBudget: 3, youthCoachRating: 92 };
  const top = { level: 10, reputation: 95, youthBudget: 3, youthCoachRating: 95 };
  const rs = rolls(small);
  const rb = rolls(big);
  const rt = rolls(top);
  const o = A.intakeOutlook(small);
  console.log(`  Lv5 small club/no budget/no HoY: ${Math.min(...rs)}-${Math.max(...rs)} avg ${r1(avg(rs))} (outlook ${o.min}-${o.max} of ${o.ceiling})`);
  console.log(`  Lv5 big club/big budget/5★ HoY: ${Math.min(...rb)}-${Math.max(...rb)} avg ${r1(avg(rb))}`);
  console.log(`  Lv10 everything maxed: ${Math.min(...rt)}-${Math.max(...rt)} avg ${r1(avg(rt))}; share at max ${r1((rt.filter((x) => x === 30).length / rt.length) * 100)}%`);
  ok(avg(rb) > avg(rs) + 4, "a big club with backing gets clearly bigger intakes");
  ok(Math.max(...rs) < A.academyCapacity(5), "a small club rarely if ever fills the ceiling");
  ok(new Set(rs).size >= 3 && new Set(rb).size >= 3, "intake size is random, not a fixed number");
  ok(Math.max(...rt) <= 30 && avg(rt) >= 20 && avg(rt) < 30, "Lv 10 + everything maxed: up to 30, but not always 30");
  ok(rs.every((x) => x >= o.min && x <= o.max), "rolls stay within the outlook range shown on the Academy screen");
  ok(A.intakeOutlook({ ...small, youthBudget: 3 }).expected > A.intakeOutlook(small).expected, "youth budget raises the expected intake");
  ok(A.intakeOutlook({ ...small, youthCoachRating: 85 }).expected > A.intakeOutlook(small).expected, "Head of Youth raises the expected intake");

  console.log("== generateAcademyPlayers supports 30-player intakes");
  const thirty = A.generateAcademyPlayers(30, 10);
  const pos = (p) => thirty.filter((x) => x.position === p).length;
  console.log(`  30 prospects: GK ${pos("GK")} DEF ${pos("DEF")} MID ${pos("MID")} FWD ${pos("FWD")}`);
  ok(thirty.length === 30 && pos("GK") >= 3 && new Set(thirty.map((p) => p.id)).size === 30, "30 unique prospects with a balanced spread");

  console.log("== intake policy");
  const kid = (id, extra = {}) => ({ id, name: id, position: "MID", age: 15, overall: 40, ...extra });
  const existing = [kid("a", { locked: true }), kid("b"), kid("c"), kid("old", { age: 19 }), kid("old2", { age: 20, locked: true })];
  const ctx = { level: 1, reputation: 90, youthBudget: 3, youthCoachRating: 90 };
  const keep = A.runAcademyIntake(existing, { ctx, mode: "keep", rng: () => 0.99 });
  ok(keep.agedOut.length === 2 && !keep.academyPlayers.some((p) => p.age >= 19), "players aged 19+ leave the academy (even if locked)");
  ok(keep.academyPlayers.length <= 10 && ["a", "b", "c"].every((id) => keep.academyPlayers.some((p) => p.id === id)), "keep all: existing kids stay, total within capacity");
  ok(keep.turnedAway === keep.rolled - keep.newPlayers.length, `keep all: overflow is turned away (rolled ${keep.rolled}, joined ${keep.newPlayers.length}, turned away ${keep.turnedAway})`);
  const rel = A.runAcademyIntake(existing, { ctx, mode: "release", rng: () => 0.5 });
  ok(rel.released.map((p) => p.id).sort().join() === "b,c" && rel.academyPlayers.some((p) => p.id === "a"), "auto-release: unlocked players go, locked ones stay");
  ok(rel.newPlayers.length === Math.min(rel.rolled, 10 - 1), "auto-release frees the room for the full intake");

  console.log("== through the reducer: season rollover");
  let s = await career();
  const me = (st) => st.teams.find((t) => t.id === st.playerTeam);
  const start = me(s).academyPlayers || [];
  console.log(`  new career: ${start.length} academy players`);
  ok(start.length >= 3 && start.length <= 10, "a new career starts with a variable first intake (3-10)");
  ok(gs.gameReducer(s, { type: gs.gameActions.SET_ACADEMY_SETTINGS, payload: { intakeMode: "release" } }).academySettings.intakeMode === "release", "SET_ACADEMY_SETTINGS stores the policy");
  ok(A.intakeMode({}) === "keep", "old saves (no academySettings) keep everyone, as before");

  const runSeason = (mode, level) => {
    let st = { ...s, facilities: { ...(s.facilities || {}), youthAcademy: { level } }, academySettings: { intakeMode: mode } };
    const acad = (me(st).academyPlayers || []).map((p, i) => ({ ...p, locked: i < 2 }));
    st = { ...st, teams: st.teams.map((t) => (t.id === st.playerTeam ? { ...t, academyPlayers: acad } : t)) };
    const before = acad;
    const next = gs.gameReducer(st, { type: gs.gameActions.ADVANCE_SEASON, payload: { incomingPlayers: [] } });
    const after = me(next).academyPlayers || [];
    const mail = (next.mailbox || []).find((m) => m.data?.kind === "academyIntake" && m.season === next.currentSeason);
    return { before, after, mail, next };
  };
  const K = runSeason("keep", 10);
  const keptOld = K.before.filter((p) => p.age + 1 < A.ACADEMY_LEAVE_AGE);
  console.log(`  keep all, Lv10: ${K.before.length} → ${K.after.length} (new ${K.mail?.data?.count}); mail: ${K.mail?.body?.slice(0, 110)}…`);
  ok(keptOld.every((p) => K.after.some((x) => x.id === p.id && x.age === p.age + 1)), "academy players age a year at the rollover and stay");
  ok(K.mail && K.mail.data.count === K.after.length - keptOld.length && K.mail.data.prospects.length === Math.min(3, K.mail.data.count), "intake mail data matches the new players (top three prospects)");
  ok(K.after.length <= 30, "never more than 30 in the academy");
  const R = runSeason("release", 3);
  console.log(`  auto-release, Lv3: ${R.before.length} → ${R.after.length}; released ${R.mail?.data?.released}`);
  ok(R.before.slice(0, 2).every((p) => R.after.some((x) => x.id === p.id)) && R.before.slice(2).every((p) => !R.after.some((x) => x.id === p.id)), "auto-release through the reducer: only the locked two remain from last year");
  ok(R.after.length <= A.academyCapacity(3), "auto-release respects the capacity");

  console.log(fails ? `\n${fails} FAILED` : "\nall academy checks passed");
  process.exit(fails ? 1 : 0);
})();
