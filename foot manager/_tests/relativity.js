// Relativity: sponsor offers follow league money, reputation and fan base;
// staff stars are relative to the club's league (a 5★ League One coach is a
// 3★ in the Championship and a 5★ again after relegation), effects use the
// relative stars, and old saves' staff are converted once.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const SP = h.req("src/utils/sponsors.js");
const REL = h.req("src/utils/staffRelativity.js");
const SS = h.req("src/utils/staffSystem.js");
const CS = h.req("src/utils/clubSystems.js");
const SC = h.req("src/utils/scouting.js");
const AI = h.req("src/utils/academyInsights.js");
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const noop = (s) => R(s, { type: "RELATIVITY_TEST_NOOP" });
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const withRep = (s, rep) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, reputation: rep } : t)) });
const withFans = (s, base) => ({ ...s, fans: { ...s.fans, base } });
const inLeague = (s, key) => ({ ...s, world: { ...s.world, userLeague: key } });
const member = (role, rating, extra = {}) => ({ id: `t_${role}`, role, name: `Test ${role}`, rating, wage: 5000, contract: 2, morale: 65, ...extra });

(async () => {
  // ── Sponsors ─────────────────────────────────────────────────────────────
  const top = await h.worldCareer("ENG1", "", true);
  const unit = (s) => SP.sponsorUnit(s);
  {
    const s = { ...top, league: [] }; // no table position effect
    const u = [0.19, 0.5, 1.0].map((m) => unit({ ...s, _moneyScale: m }));
    ok(u[0] < u[1] && u[1] < u[2], `unit rises with league money: ${u.map(Math.round).join(" < ")}`);
    const r = [55, 70, 85].map((rep) => unit(withRep(s, rep)));
    ok(r[0] < r[1] && r[1] < r[2], `unit rises with reputation: ${r.map(Math.round).join(" < ")}`);
    const f = [10_000, 40_000, 90_000].map((b) => unit(withFans(s, b)));
    ok(f[0] < f[1] && f[1] < f[2], `unit rises with fan base: ${f.map(Math.round).join(" < ")}`);
    const smallTop = unit(withFans(withRep({ ...s, _moneyScale: 1.0 }, 70), 40_000));
    const giantTop = unit(withFans(withRep({ ...s, _moneyScale: 1.0 }, 88), 95_000));
    const giantLow = unit(withFans(withRep({ ...s, _moneyScale: 0.5 }, 80), 70_000));
    ok(smallTop < giantTop, `small top-flight club (${Math.round(smallTop)}) < giant of the same league (${Math.round(giantTop)})`);
    ok(smallTop > giantLow, `small top-flight club (${Math.round(smallTop)}) > giant a division down (${Math.round(giantLow)})`);
    const tiny = unit(withFans(withRep({ ...s, _moneyScale: 0.01 }, 1), 1));
    const huge = unit(withFans(withRep({ ...s, _moneyScale: 9 }, 200), 1e9));
    ok(tiny >= 1_500 && huge < 1_000_000, `bounded: ${Math.round(tiny)} … ${Math.round(huge)}`);
    const b = SP.sponsorBasis(s);
    ok(/league/.test(b.text) && /reputation/.test(b.text) && /fan base/.test(b.text), `basis line: "${b.text}"`);
  }
  // Real leagues: a Premier League club is offered more than a League One club
  const low = await h.worldCareer("ENG3", "", true);
  ok(unit(top) > unit(low) * 2, `ENG1 club unit ${Math.round(unit(top))} ≫ ENG3 club unit ${Math.round(unit(low))}`);
  // Offers carry their basis; signed deals keep the agreed amount
  {
    const offers = top.sponsorOffers || [];
    ok(offers.length > 0 && offers.every((o) => o.basis && o.basis.league > 0), `fresh offers carry a basis (${offers.length})`);
    const o = offers.find((x) => x.slot === "shirt");
    let s = R(top, { type: "SIGN_SPONSOR_OFFER", payload: { offerId: o.id } });
    const deal = s.sponsors.find((d) => d.slot === "shirt");
    ok(deal && deal.amount === o.amount, `shirt deal signed at ${o.amount}`);
    s = noop(withRep(withFans({ ...s, _moneyScale: 0.2 }, 5_000), 40));
    ok(s.sponsors.find((d) => d.slot === "shirt").amount === o.amount, "a signed deal keeps its amount when league/rep/fans fall");
    // Old offers (priced before the basis existed) are re-priced once
    const old = { ...top, sponsorOffers: top.sponsorOffers.map((x) => ({ ...x, basis: undefined, amount: 9_999_999 })) };
    const s2 = noop(old);
    ok(s2.sponsorOffers.length > 0 && s2.sponsorOffers.every((x) => x.basis && x.amount !== 9_999_999), "old unpriced offers are replaced with basis-priced ones");
    ok(noop(s2) === s2, "nothing changes on the next action (stable)");
  }

  // ── Staff ────────────────────────────────────────────────────────────────
  ok(REL.toRating(REL.toAbility(95, 64.5), 64.5) === 95, "rating → ability → rating round-trips");
  let s = await h.worldCareer("ENG3", "", true);
  ok(s.staffLeague && s.staffLeague.key === "ENG3" && s.staffLeague.seen.ENG2 > s.staffLeague.seen.ENG3, `league strengths: ENG3 ${s.staffLeague?.seen?.ENG3}, ENG2 ${s.staffLeague?.seen?.ENG2}, ENG1 ${s.staffLeague?.seen?.ENG1}`);
  ok(Object.values(s.staff).every((m) => Number.isFinite(m.ability) && m.relLeague === "ENG3"), "starter staff have an absolute ability");
  ok((s.staffMarket || []).every((c) => Number.isFinite(c.ability) && c.relLeague === "ENG3"), "market candidates have an absolute ability");
  // A 5★ physio, scout and youth coach in League One
  const star = (role) => {
    const e = SS.enrichCandidate(member(role, 95), () => 0.5);
    return { ...e, morale: 65 };
  };
  s = noop({ ...s, staff: { ...s.staff, physio: star("physio"), scout: star("scout"), youthCoach: star("youthCoach"), commercialManager: star("commercialManager") } });
  const p1 = s.staff.physio;
  ok(p1.rating === 95 && CS.halfStars(p1.rating) === 5 && CS.staffStars(p1.rating) === 5, `5★ in League One (rating ${p1.rating})`);
  const eff1 = { injury: SS.staffEffects(s).find((e) => e.key === "injury").value, eye: SC.scoutEye(s), width: SC.baseRatingWidth(s), youth: AI.youthEyeStars(s), acc: CS.getScoutAccuracy(s), every: SP.dealEveryWeeks(s), prep: SS.getMatchPrepBoost(s) };

  // Mid-reducer (league already changed, sync not run yet): the helper is relative already
  const raw = inLeague(s, "ENG2");
  ok(REL.staffRating(raw, "physio") < 80 && raw.staff.physio.rating === 95, `helper reads the new league before the sync (${REL.staffRating(raw, "physio")})`);

  // Promotion to the Championship
  const up = noop(raw);
  const p2 = up.staff.physio;
  ok(p2.ability === p1.ability, `absolute ability kept (${p1.ability})`);
  ok(p2.rating < p1.rating && CS.halfStars(p2.rating) === 3, `promoted: ${CS.halfStars(p1.rating)}★ → ${CS.halfStars(p2.rating)}★ (rating ${p2.rating})`);
  ok(CS.staffStars(p2.rating) === 3, "whole stars 5 → 3");
  ok(up.staff.scout.sub.eye < s.staff.scout.sub.eye, `scout's Eye sub-skill follows (${s.staff.scout.sub.eye} → ${up.staff.scout.sub.eye})`);
  const eff2 = { injury: SS.staffEffects(up).find((e) => e.key === "injury").value, eye: SC.scoutEye(up), width: SC.baseRatingWidth(up), youth: AI.youthEyeStars(up), acc: CS.getScoutAccuracy(up), every: SP.dealEveryWeeks(up) };
  ok(parseInt(eff2.injury, 10) < parseInt(eff1.injury, 10), `physio effect drops: ${eff1.injury} → ${eff2.injury}`);
  ok(eff2.eye < eff1.eye && eff2.width > eff1.width, `scouting reads widen: eye ${eff1.eye} → ${eff2.eye}, ±${eff1.width} → ±${eff2.width}`);
  ok(eff2.youth < eff1.youth, `Head of Youth eye drops: ${eff1.youth} → ${eff2.youth}`);
  ok(eff2.acc < eff1.acc, `scout accuracy drops: ${eff1.acc.toFixed(2)} → ${eff2.acc.toFixed(2)}`);
  ok(eff2.every >= eff1.every, `sponsor offers come no faster: every ${eff1.every} → ${eff2.every} weeks`);
  ok(SS.effectiveStaffStars(up.staff.physio, up) === 3, "effectiveStaffStars = 3 in the Championship");
  const v = SS.memberView(up.staff.physio, "physio", up);
  ok(v.stars === 3 && v.league && /Championship/.test(v.league.text) && /League One/.test(v.league.text), `detail view: "${v.league && v.league.text}"`);
  const mkt1 = (s.staffMarket || []).map((c) => c.rating);
  const mkt2 = (up.staffMarket || []).map((c) => c.rating);
  ok(mkt2.length === mkt1.length && mkt2.every((r, i) => r <= mkt1[i]), "market candidates re-rated for the new league (never higher)");
  ok(noop(up) === up, "no change on the next action once in step");

  // A course in the Championship raises the absolute ability
  const before = up.staff.physio;
  const coursed = R({ ...up, teams: up.teams.map((t) => (t.id === up.playerTeam ? { ...t, budget: 1e9 } : t)) }, { type: "STAFF_COURSE", payload: { role: "physio" } });
  const gain = coursed.staff.physio.rating - before.rating;
  ok(gain > 0 && Math.abs(coursed.staff.physio.ability - (before.ability + gain)) < 0.11, `course: +${gain} rating → ability ${before.ability} → ${coursed.staff.physio.ability}`);

  // Relegation back to League One: stars come back
  const down = noop(inLeague(up, "ENG3"));
  ok(down.staff.physio.rating === 95 && CS.halfStars(down.staff.physio.rating) === 5, `relegated: back to ${CS.halfStars(down.staff.physio.rating)}★ (rating ${down.staff.physio.rating})`);
  ok(down.staff.scout.sub.eye === s.staff.scout.sub.eye, "sub-skills come back exactly");
  ok(SC.baseRatingWidth(down) === eff1.width && SS.getMatchPrepBoost(down) === eff1.prep, "effects back to the League One figures");
  // And the Premier League: a 5★ League One physio is nearly nobody
  const epl = noop(inLeague(s, "ENG1"));
  ok(CS.halfStars(epl.staff.physio.rating) <= 1, `in the Premier League: ${CS.halfStars(epl.staff.physio.rating)}★`);

  // ── Market by league ─────────────────────────────────────────────────────
  {
    const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const topM = top.staffMarket || [];
    const lowM = (await h.worldCareer("ENG3", "", true)).staffMarket || [];
    ok(avg(topM.map((c) => c.ability)) > avg(lowM.map((c) => c.ability)) + 20, `top-league market is stronger in absolute terms (${avg(topM.map((c) => c.ability)).toFixed(1)} vs ${avg(lowM.map((c) => c.ability)).toFixed(1)})`);
    ok(avg(topM.map((c) => c.wage)) > avg(lowM.map((c) => c.wage)) * 2, `…and priced accordingly (avg wage ${Math.round(avg(topM.map((c) => c.wage)))} vs ${Math.round(avg(lowM.map((c) => c.wage)))})`);
  }

  // ── Old saves ────────────────────────────────────────────────────────────
  {
    const strip = (m) => {
      const { ability, relLeague, relStrength, homeLeague, starOff, ...rest } = m;
      return rest;
    };
    const champ = await h.worldCareer("ENG2", "", true);
    const old = { ...champ, staffLeague: undefined, staff: { ...Object.fromEntries(Object.entries(champ.staff).map(([k, m]) => [k, strip(m)])), physio: member("physio", 73) }, staffMarket: champ.staffMarket.map(strip) };
    const loaded = R(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: JSON.parse(JSON.stringify(old)) });
    const p = loaded.staff.physio;
    ok(loaded.staffLeague?.key === "ENG2" && Number.isFinite(p.ability) && p.relLeague === "ENG2", "LOAD_GAME converts old staff once");
    ok(p.rating === 73 && CS.halfStars(p.rating) === 3, `old save: stored 3★ kept as 3★ in the Championship (rating ${p.rating})`);
    const rel = noop(inLeague(loaded, "ENG3"));
    ok(CS.halfStars(rel.staff.physio.rating) === 5, `old-save physio relegated to League One: ${CS.halfStars(rel.staff.physio.rating)}★`);
    // No world (very old saves / database careers) still works
    const plain = await h.career("Premier League", "Tottenham");
    ok(plain.staffLeague && Number.isFinite(plain.staffLeague.strength) && Object.values(plain.staff).every((m) => Number.isFinite(m.ability)), `database career without a world: strength ${plain.staffLeague?.strength}`);
  }

  console.log(fails ? `\n${fails} RELATIVITY CHECK(S) FAILED` : "\nALL RELATIVITY CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
