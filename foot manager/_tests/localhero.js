// Local Hero systems: grading, contractors, events & PA, loans & grants, budgets,
// hiring by interview, letters & promises, pitch, followers, promotion gate.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const GB = h.req("src/utils/groundBuilder.js");
const GR = h.req("src/utils/grading.js");
const CO = h.req("src/utils/construction.js");
const EV = h.req("src/utils/events.js");
const FI = h.req("src/utils/finance.js");
const BU = h.req("src/utils/budgets.js");
const LE = h.req("src/utils/letters.js");
const FA = h.req("src/utils/fans.js");
const W = h.req("src/utils/world.js");
const FC = h.req("src/utils/clubForecasts.js");
const CS = h.req("src/utils/clubSystems.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const budget = (s) => team(s).budget;
const setBudget = (s, b) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: b } : t)) });
const cap = (s) => CS.getStadiumCapacity(s.stadium);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
function scanNaN(obj, path = "", out = []) {
  if (out.length > 5) return out;
  if (typeof obj === "number" && !Number.isFinite(obj)) out.push(path);
  else if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) scanNaN(v, `${path}.${k}`, out);
  return out;
}
let mismatches = 0;
function step(s, fn, label) {
  const ids = new Set(s.finances.map((f) => f.id));
  const b0 = budget(s);
  const n = fn(s);
  const added = n.finances.filter((f) => !ids.has(f.id)).reduce((a, f) => a + f.amount, 0);
  if (Math.round(budget(n) - b0) !== Math.round(added)) {
    mismatches++;
    if (mismatches <= 3) console.log(`  ledger mismatch (${label}): budget ${budget(n) - b0} vs entries ${added}`);
  }
  // Answered letters leave the inbox after three weeks; remember them as they pass.
  for (const m of n.mailbox || []) if (m.answered && m.outcome) answeredSeen.set(m.id, m);
  return n;
}
const answeredSeen = new Map();
const week = (s) => step(s, (x) => h.playWeek(x).s, `week ${s.currentWeek}`);

(async () => {
  console.log("== top flight: graded for its own level");
  let s = await h.worldCareer("ENG1", "Tottenham");
  const g1 = GR.gradingStatus(s);
  ok(g1.stay.ok, `fresh top-flight ground meets its grading (${g1.stay.checks.filter((c) => !c.ok).map((c) => c.key)})`);
  ok(!g1.up, "no league above the top flight");
  ok(s.ground.plots.length === 72 && s.ground.v === 2, "9×9 ground");
  ok(s.budgets && s.pitch && s.calendar && s.fans.followers > 0, "new club state seeded");

  console.log("== third tier: a real club's ground is ready for the league above; a created one is short");
  let t = await h.worldCareer("ENG3", "");
  const g3 = GR.gradingStatus(t);
  ok(g3.stay.ok, `third-tier ground meets its own grading (${g3.stay.checks.filter((c) => !c.ok).map((c) => c.key)})`);
  ok(g3.up && g3.up.ok, `real club: ground already meets the Championship's grading (${g3.up?.checks.filter((c) => !c.ok).map((c) => c.key)})`);
  // A club the manager created starts at its own level and has to build up
  const CR = h.req("src/utils/clubReducer.js");
  t = CR.ensureClub({ ...t, stadium: null, ground: null, teams: t.teams.map((x) => (x.id === t.playerTeam ? { ...x, isCustom: true } : x)) }, { fresh: true });
  const g3c = GR.gradingStatus(t);
  ok(g3c.stay.ok, "created club: meets its own league's grading");
  ok(g3c.up && !g3c.up.ok && g3c.up.short >= 2, `created club: short for the Championship (${g3c.up?.short} short: ${g3c.up?.checks.filter((c) => !c.ok).map((c) => c.key)})`);
  const meter = GR.promotionMeter(t);
  ok(meter.filled >= 0 && meter.filled <= 5 && /short/.test(meter.label), `promotion meter: ${meter.filled}/5 "${meter.label}"`);

  console.log("== contractors: deposit, closure, stage payments, completion");
  s = setBudget(s, 900_000_000);
  const north = s.stadium.stands.north;
  const draft = { ...GB.normalizeStand(north), rows: north.rows.map((r, i) => (i === 0 ? Math.min(30, r + 3) : r)) };
  const q = GB.quoteStand(s.stadium, "north", draft);
  ok(q.cost > 0 && q.weeks > 0 && q.placesAfter > q.placesBefore && !q.errors.length, `quote ${q.cost} / ${q.weeks}wk / ${q.placesBefore}→${q.placesAfter}`);
  const quotes = CO.quotesFor(s, q);
  ok(quotes.length === 3 && quotes[0].price < quotes[1].price && quotes[2].weeks < quotes[1].weeks, "three builders: cheap/slow vs dear/quick");
  const cap0 = cap(s);
  const b0 = budget(s);
  s = step(s, (x) => R(x, { type: A.START_STAND_JOB, payload: { stand: "north", draft, builder: "premium" } }), "start job");
  const job = s.contracts.find((c) => c.kind === "stand");
  ok(!!job && job.status === "active", "contract opened");
  ok(b0 - budget(s) === Math.round(job.price * 0.2), `20% deposit (${b0 - budget(s)} of ${job.price})`);
  ok(cap(s) < cap0, `stand partly closed during works (${cap0} → ${cap(s)})`);
  ok(R(s, { type: A.START_STAND_JOB, payload: { stand: "north", draft, builder: "fair" } }) === s || s.contracts.filter((c) => c.kind === "stand").length === 1, "one job per stand");
  // A building through a contractor
  const free = s.ground.plots.find((p) => p.owned && !p.building);
  s = step(s, (x) => R(x, { type: A.BUILD_ON_PLOT, payload: { plotId: free.id, type: "statue", builder: "budget" } }), "statue");
  ok(s.ground.plots.find((p) => p.id === free.id).building?.work?.contractId, "statue under contract");
  for (let i = 0; i < 30 && s.contracts.some((c) => c.status === "active" || c.status === "stalled"); i++) s = week(s);
  const done = s.contracts.find((c) => c.id === job.id);
  ok(done?.status === "done", `stand job finished (${done?.status})`);
  ok(cap(s) > cap0, `capacity after works ${cap0} → ${cap(s)}`);
  ok(!s.stadium.stands.north.works, "works flag cleared");
  ok(GB.groundBuildings(s.ground).some((b) => b.type === "statue" && b.level === 1), "statue built");
  const paidForJob = s.finances.filter((f) => f.contractId === job.id).reduce((a, f) => a + f.amount, 0);
  ok(Math.abs(-paidForJob - job.price) <= 2, `all stage payments made (${-paidForJob} of ${job.price})`);

  console.log("== stalls when the bank can't pay, resumes when it can");
  const south = GB.normalizeStand(s.stadium.stands.south);
  const d2 = { ...south, rows: south.rows.map((r, i) => (i === 0 ? Math.min(30, r + 4) : r)) };
  s = R(s, { type: A.START_STAND_JOB, payload: { stand: "south", draft: d2, builder: "premium" } });
  const job2 = s.contracts.find((c) => c.target?.standKey === "south" && c.status === "active");
  const rich = budget(s);
  s = setBudget(s, -80_000_000);
  let stalled = false;
  for (let i = 0; i < 12 && !stalled; i++) { s = h.playWeek(s).s; stalled = s.contracts.find((c) => c.id === job2.id)?.status === "stalled"; }
  ok(stalled, "contract stalled without money");
  ok(s.mailbox.some((m) => /Work stopped/.test(m.subject)), "work-stopped mail");
  s = setBudget(s, rich);
  for (let i = 0; i < 20 && s.contracts.find((c) => c.id === job2.id)?.status !== "done"; i++) s = h.playWeek(s).s;
  ok(s.contracts.find((c) => c.id === job2.id)?.status === "done", "resumed and finished once funded");

  console.log("== events, helpers and the PA");
  const wk = s.currentWeek + 1;
  ok(EV.cantBook(s, "galaDinner", wk + 2) && /clubhouse/.test(EV.cantBook(s, "galaDinner", wk + 2)), `gala needs a members' club: "${EV.cantBook(s, "galaDinner", wk + 2)}"`);
  ok(/ahead/.test(EV.cantBook(s, "legendsMatch", s.currentWeek) || ""), "lead time enforced");
  s = step(s, (x) => R(x, { type: A.BOOK_EVENT, payload: { eventId: "quizNight", week: wk } }), "book quiz");
  ok(s.calendar.bookings.some((b) => b.eventId === "quizNight" && b.week === wk), "quiz booked");
  s = step(s, (x) => R(x, { type: A.BOOK_EVENT, payload: { eventId: "pubCollection", week: wk } }), "book pubs");
  ok(/full/.test(EV.cantBook(s, "bagPack", wk) || ""), "only two events a week");
  for (let i = 0; i < 3; i++) s = week(s);
  const hist = s.calendar.history.filter((x) => x.week === wk);
  ok(hist.length === 2 && hist.every((x) => x.money > 0), `events paid out (${hist.map((x) => `${x.name} ${x.money}`).join(", ")})`);
  ok(/Too soon|Already/.test(EV.cantBook(s, "quizNight", s.currentWeek + 1) || "") || s.currentWeek + 1 - wk >= 3, "cooldown after an event");
  const pa = s.staffMarket.find((c) => c.role === "pa") || s.staffMarket[0];
  s = step(s, (x) => R(x, { type: A.HIRE_STAFF, payload: { candidate: { ...pa, role: "pa" } } }), "hire PA");
  s = R(s, { type: A.SET_BUDGET, payload: { key: "events", preset: "decent" } });
  s = week(s);
  ok(s.calendar.bookings.some((b) => b.by === "pa"), "the PA books events on their own");
  ok(/fills one of each week's 2 slots/.test(EV.paSentence(s)), "PA sentence");
  for (let w = s.currentWeek; w < s.currentWeek + EV.CALENDAR_WEEKS; w++) {
    const n = s.calendar.bookings.filter((b) => b.status !== "cancelled" && b.season === s.currentSeason && b.week === w).length;
    ok(n <= EV.CHAIRMAN_SLOTS, `week ${w}: ${n} events, never more than ${EV.CHAIRMAN_SLOTS} (PA included)`);
    ok(s.calendar.bookings.filter((b) => b.by === "pa" && b.status !== "cancelled" && b.season === s.currentSeason && b.week === w).length <= EV.PA_SLOTS, `week ${w}: the PA leaves you a slot`);
  }

  console.log("== budgets, pitch and followers");
  s = R(s, { type: A.SET_BUDGET, payload: { key: "media", preset: "big" } });
  s = R(s, { type: A.SET_BUDGET, payload: { key: "winBonus", preset: "decent" } });
  const f0 = s.fans.followers;
  for (let i = 0; i < 4; i++) s = week(s);
  ok(s.finances.some((f) => f.type === "budgets"), "department budgets paid weekly");
  ok(s.fans.followers > f0, `followers grew ${f0} → ${s.fans.followers}`);
  ok(isNum(s.pitch.condition) && s.pitch.condition > 5 && s.pitch.condition <= 99, `pitch condition ${s.pitch.condition}`);
  for (const k of BU.BUDGET_KEYS) for (let i = 0; i < 4; i++) ok(typeof FC.budgetForecast(s, k, i) === "string" && FC.budgetForecast(s, k, i).length > 10, `forecast ${k}/${i}`);
  for (const role of Object.keys(CS.STAFF_ROLES)) ok(FC.staffSentence(s, role).length > 10, `staff sentence ${role}`);
  const ha = FA.homeAdvantage(s, FA.nextHomeMatch(s));
  ok(ha.total >= 0 && ha.total <= 2.4 && ha.parts.length === 4, `home advantage ${ha.total} (${ha.parts.map((p) => `${p.label} ${p.value}`).join(", ")})`);

  console.log("== loans and grants");
  const lb = budget(s);
  s = step(s, (x) => R(x, { type: A.TAKE_LOAN, payload: { product: "small" } }), "loan");
  const loan = s.loans[0];
  ok(loan && budget(s) - lb === loan.principal, "loan paid in");
  s = week(s);
  ok(s.loans[0].weeksLeft === loan.weeksLeft - 1, "repayment taken");
  s = step(s, (x) => R(x, { type: A.REPAY_LOAN, payload: { id: loan.id } }), "repay");
  ok(!s.loans.length, "loan cleared early");
  ok(FI.grantOdds(s, "ground").chance < 0.1, "no plan → the panel says no");
  s = R(s, { type: A.SET_GROUND_PLAN, payload: { plan: "expand" } });
  s = R(s, { type: A.APPLY_GRANT, payload: { id: "community" } });
  ok(s.grants.pending.length === 1, "grant application in");
  for (let i = 0; i < 3; i++) s = week(s);
  ok(s.grants.history.length >= 1 && !s.grants.pending.length, `grant decided (${s.grants.history.map((x) => (x.awarded ? `awarded ${x.amount}` : "refused"))})`);

  console.log("== hiring by interview");
  const cand = s.staffMarket.find((c) => !c.interviewed && !c.offer);
  s = R(s, { type: A.BOOK_INTERVIEW, payload: { candidateId: cand.id } });
  ok(s.staffMarket.find((c) => c.id === cand.id)?.interviewing, "interview booked");
  s = week(s);
  ok(s.staffMarket.find((c) => c.id === cand.id)?.interviewed, "interview reveals the truth");
  ok(s.mailbox.some((m) => m.subject.startsWith("Interview:")), "interview letter");
  s = R(s, { type: A.MAKE_STAFF_OFFER, payload: { candidateId: cand.id, offer: { wageMult: 1.2, contract: cand.idealContract, promise: cand.wants } } });
  ok(s.staffMarket.find((c) => c.id === cand.id)?.offer?.chance > 0.3, "offer made with a chance");
  s = week(s);
  ok(s.staff[cand.role]?.id === cand.id || !s.staffMarket.some((c) => c.id === cand.id), "answer came back (hired or gone)");

  console.log("== letters & promises");
  let L = LE.applyLetterEffect(s, { promise: { check: "toilets", weeks: 2, label: "More toilets", target: 999999 } }, (x) => x);
  ok(L.state.clubPromises.some((p) => p.status === "open"), "promise recorded");
  L.state.currentWeek += 3;
  const pr = LE.checkPromises(L.state);
  ok(pr.results.some((r) => !r.kept), "missed deadline breaks the promise");
  const kitState = LE.applyLetterEffect(s, { kit: "mower" }, (x, amt, type, d) => ({ ...x, teams: x.teams.map((t) => (t.id === x.playerTeam ? { ...t, budget: t.budget + amt } : t)) }));
  ok(kitState.state.pitch.kit.mower, "kit bought from a letter");
  const blocking = s.mailbox.filter((m) => m.requiresReply && !m.answered && m.season === s.currentSeason);
  ok(blocking.length <= 1, `never more than one blocking letter (${blocking.map((m) => `${m.subject} [w${m.week}]`).join(" | ")})`);
  for (const m of s.mailbox || []) if (m.answered && m.outcome) answeredSeen.set(m.id, m);
  const answered = [...answeredSeen.values()];
  ok(answered.length > 0, `answers record "what happened" (${answered.length})`);

  ok(scanNaN({ stadium: s.stadium, ground: s.ground, fans: s.fans, pitch: s.pitch, calendar: s.calendar, contracts: s.contracts, budget: budget(s) }).length === 0, "no NaN");
  ok(mismatches === 0, `budget matches the ledger (${mismatches} mismatches)`);

  console.log("== colours are free and instant");
  {
    let c = await h.worldCareer("ENG1", "");
    const st = c.stadium.stands.east;
    const paint = { ...st, seatColor: "#123456", seatColor2: "#ABCDEF", pattern: "checker", roofColor: "#654321" };
    const q = GB.quoteStand(c.stadium, "east", paint);
    ok(q.cosmeticOnly && q.cost === 0 && q.weeks === 0, `repaint quote is free (${q.cost}, ${q.weeks} wks)`);
    const b1 = budget(c);
    const n1 = (c.contracts || []).length;
    c = R(c, { type: A.START_STAND_JOB, payload: { stand: "east", draft: paint, builder: "fair" } });
    ok(c.stadium.stands.east.seatColor === "#123456" && c.stadium.stands.east.pattern === "checker", "seats repainted on the spot");
    ok(budget(c) === b1 && (c.contracts || []).length === n1, "no charge, no builder");
    // Mixed job: colours now, the rest under contract
    const mixed = { ...c.stadium.stands.west, rows: (c.stadium.stands.west.rows || [10]).map((r, i) => (i === 0 ? Math.max(4, r - 2) : r)), seatColor: "#00FF00" };
    const qm = GB.quoteStand(c.stadium, "west", mixed);
    ok(!qm.errors.length, `mixed quote valid (${qm.errors})`);
    if (!qm.errors.length) {
      c = R(c, { type: A.START_STAND_JOB, payload: { stand: "west", draft: mixed, builder: "fair" } });
      ok(c.stadium.stands.west.seatColor === "#00FF00", "mixed job: colours applied now");
      ok(c.contracts.some((x) => x.target?.standKey === "west" && x.status === "active"), "mixed job: rows under contract");
    }
  }

  console.log("== promotion gate");
  let p = await h.worldCareer("ENG2", "");
  const me = String(p.playerTeam);
  p = { ...p, league: p.league.map((e) => (String(e.teamId) === me ? { ...e, points: 999, played: 46 } : e)).sort((a, b) => b.points - a.points) };
  const planOk = W.planRollover(p);
  ok(planOk.moves.some((m) => m.dir === "up" && m.ids.map(String).includes(me)), "top of the table goes up when graded");
  const blockedState = { ...p, grading: { season: p.currentSeason, passedUp: false } };
  const planNo = W.planRollover(blockedState);
  ok(!planNo.moves.some((m) => m.dir === "up" && m.ids.map(String).includes(me)), "failed inspection: no promotion");
  ok(planNo.blocked.length === 1, "blocked recorded");

  console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL LOCAL HERO CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("EXCEPTION", e); process.exit(2); });
