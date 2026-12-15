// Man of the match: every played fixture credits exactly one persistent `motm` stat.
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const totalMotm = (s) =>
  s.teams.reduce((n, t) => n + t.players.reduce((m, p) =>
    m + Object.values(p.statistics || {}).reduce((k, st) => k + (st?.motm || 0), 0), 0), 0);
const ratedPlayed = (s) =>
  s.matches.filter((m) => m.played && (m.events || []).some((e) => e.type === "match_rating"));

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  ok(totalMotm(s) === 0, "no MOTM before a ball is kicked");

  for (let w = 1; w <= 2; w++) {
    console.log(`== week ${w}`);
    const beforeIds = new Set(ratedPlayed(s).map((m) => m.id));
    const before = totalMotm(s);
    s = h.playWeek(s).s;
    const fresh = ratedPlayed(s).filter((m) => !beforeIds.has(m.id));
    ok(fresh.length > 0, "some rated matches were played");
    ok(totalMotm(s) - before === fresh.length, `one MOTM per match (+${totalMotm(s) - before} for ${fresh.length} matches)`);
    for (const m of fresh) {
      const ratings = m.events.filter((e) => e.type === "match_rating");
      const flagged = ratings.filter((e) => e.motm);
      ok(flagged.length === 1, `match ${m.id} flags exactly one MOTM (${flagged.length})`);
      const top = Math.max(...ratings.map((e) => e.rating));
      ok(flagged[0] && flagged[0].rating === top, `match ${m.id} MOTM is the top-rated player`);
    }
    console.log(`  ${fresh.length} matches, MOTM total ${totalMotm(s)}`);
  }

  console.log(fails ? `\n${fails} MOTM CHECK(S) FAILED` : "\nALL MOTM CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
