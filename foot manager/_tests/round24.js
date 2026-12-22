// Round 24:
//  • The Club World Cup is a club competition: on a player's Career tab its
//    games go in his club's season row (with the league and cups) and its
//    medals in that season's honours for the club — not rows of their own.
//    (Tournament sides are "cwc_<club id>": intlStats.tourClubId.)
//  • Loan-out fees follow the player: his value or, when that lags, what his
//    OVR / age / potential say (customSquad.playerValue), more for a young
//    player with growing to do, and more from a bigger club.
//  • The Team Management pop-ups (loan offers, loan terms, sell) scroll in
//    portrait: a plain card over a tap-to-close backdrop.
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const IS = h.req("src/utils/intlStats.js");
const CS = h.req("src/utils/careerStats.js");
const L = h.req("src/utils/loans.js");
const CQ = h.req("src/utils/customSquad.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

(async () => {
  console.log("== the Club World Cup sits in the club's season");
  {
    ok(IS.tourClubId("cwc_12") === "12" && IS.tourClubId("cwc_x_auckland") === "cwc_x_auckland" && IS.tourClubId("nat_ENG") === "nat_ENG" && IS.tourClubId(7) === "7", "tourClubId: cwc_<club> → the club; invented clubs and national sides unchanged");
    // A player with a season-2 league line at club 12, then the Club World Cup as that club ("cwc_12")
    const p = {
      id: "p1",
      name: "A",
      position: "MID",
      teamId: "12",
      compStats: { 2: [{ t: "12", k: "L", n: "Premier League", ap: 20, g: 5, a: 3, rs: 1400, rc: 20, cs: 0, gc: 0, mp: 1700 }] },
      statistics: { 2: { appearances: 20, goals: 5, assists: 3 } },
      teamHistory: [{ teamId: "12", teamName: "London Red", startSeason: 1 }],
    };
    const cwc = { tid: "CWC_2029", key: "CWC", kind: "clubs", name: "World Club Championship 2029", season: 2, teamId: "cwc_12", ap: 4, g: 2, a: 1, rs: 30, cs: 0, gc: 0, mp: 360, motm: 1 };
    const nat = { tid: "WC_2026", key: "WC", kind: "nations", name: "World Championship 2026", season: 2, teamId: "nat_BEL", ap: 3, g: 1, a: 0, rs: 21, cs: 0, gc: 0, mp: 270 };
    const tb = IS.careerTables(p, { tours: [nat, cwc], national: [nat] });
    const s2 = tb.seasonRows.filter((r) => r.season === 2);
    ok(s2.length === 1 && String(s2[0].teamId) === "12", `one season-2 row, the club's (${s2.map((r) => `${r.key}:${r.teamId}`).join(", ")})`);
    ok(s2[0]?.comps.map((c) => c.n).join(" | ") === "Premier League | World Club Championship 2029", "…with the league and the Club World Cup in its dropdown");
    ok(s2[0]?.totals.ap === 24 && s2[0]?.totals.g === 7, `…totals include it (${s2[0]?.totals.ap} apps, ${s2[0]?.totals.g} goals)`);
    ok(tb.natSeasons.length === 1 && tb.natSeasons[0].totals.ap === 3, "the World Cup stays in Country Stats");
    // Before the club's own season-2 games: the row is still the club's (not "cwc_12")
    const early = IS.careerTables({ ...p, compStats: {}, statistics: {} }, { tours: [cwc], national: [] });
    ok(early.seasonRows.length === 1 && String(early.seasonRows[0].teamId) === "12", "before his club's season starts: still a row for the club");

    // Honours: the medal joins the club's season-2 group
    const ps = src("src/screens/PlayerScreen.js");
    ok(/const clubId = tourClubId\(h\.teamId\);/.test(ps) && /teamId: clubId, clubTour: true/.test(ps), "PlayerScreen: Club World Cup medals are filed under the club");
    ok(/const tHon = g\.awards\[0\]\?\.tid && !g\.awards\.some\(\(a\) => a\.clubTour \|\| !a\.tid\) \? g\.awards\[0\] : null;/.test(ps), "…and the group shows the club, not the tournament side");
    const medal = { tid: "CWC_2029", season: 2, teamId: "12", clubTour: true, award: "t_CWC_winner", name: "World Club Championship 2029 winner", rank: 1 };
    const league = { award: "league_champion", season: 2, teamId: "12", rank: 1 };
    const groups = CS.honoursBySeason({ ...p, awards: [league, medal] });
    ok(groups.length === 1 && groups[0].awards.length === 2, `one honours group for the club's season 2 (${groups.map((g) => g.key).join(", ")})`);
  }

  console.log("== loan-out fees follow the player");
  {
    const vet = { overall: 83, age: 29, potential: 83, position: "MID", value: 31_000_000 };
    const kid = { overall: 65, age: 21, potential: 78, position: "FWD", value: 1_800_000 };
    const gem = { overall: 59, age: 17, potential: 79, position: "MID", value: 600_000 };
    ok(L.loanWorth(vet) >= vet.value * 0.2, `an established player: at least a fifth of his value a season (${(L.loanWorth(vet) / 1e6).toFixed(2)}M of ${vet.value / 1e6}M)`);
    const lag = { ...kid, value: 400_000 }; // a database value well behind his rating and promise
    const prof = CQ.playerValue(lag);
    ok(prof > lag.value && L.loanWorth(lag) >= prof * L.LOAN_OUT_SHARE && L.loanWorth(lag) === L.loanWorth({ ...lag, value: prof }), `a young player whose value lags his profile: priced on the profile (${(L.loanWorth(lag) / 1e6).toFixed(2)}M; value ${lag.value / 1e6}M, profile ${(prof / 1e6).toFixed(1)}M)`);
    ok(L.loanWorth(kid) > kid.value * 0.25, `…well above the old fifth of his value (${(L.loanWorth(kid) / 1e6).toFixed(2)}M vs ${(kid.value * 0.2 / 1e6).toFixed(2)}M)`);
    ok(L.loanWorth({ ...gem }) > L.loanWorth({ ...gem, potential: 59 }), "growth to do costs more (potential)");
    ok(L.loanWorth(vet, 84) > L.loanWorth(vet, 70), `a bigger club pays more (${(L.loanWorth(vet, 84) / 1e6).toFixed(2)}M vs ${(L.loanWorth(vet, 70) / 1e6).toFixed(2)}M)`);
    ok(L.loanFeeGuide(kid) === L.loanWorth(kid), "the Fair / High fee terms use the same worth");

    // Offers in a real career land around the worth
    let s = await h.worldCareer("ENG1", "Tottenham", false);
    s = h.playWeek(s, { keepJob: true }).s;
    const me = s.teams.find((t) => t.id === s.playerTeam);
    const pl = [...me.players].filter((x) => x.position !== "GK" && x.age <= 22).sort((a, b) => b.potential - b.overall - (a.potential - a.overall))[0] || me.players[5];
    let st = h.req("src/utils/gameState.js").gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: pl.id, terms: { weeks: 3, length: "season" } } });
    for (let i = 0; i < 3; i++) st = L.loansOutWeek({ ...st, currentWeek: st.currentWeek + 1 });
    const offers = (st.loanedPlayers || []).find((x) => String(x.playerId) === String(pl.id))?.offers || [];
    const guide = L.loanFeeGuide(pl);
    ok(offers.length > 0 && offers.every((o) => o.fee >= guide * (o.weeks / 38) * 0.45), `${pl.name} (${pl.overall}/${pl.potential}, ${pl.age}, value ${(pl.value / 1e6).toFixed(1)}M): offers ${offers.map((o) => `${(o.fee / 1e6).toFixed(2)}M`).join(" ")} around a ${(guide / 1e6).toFixed(2)}M season`);
    ok(offers.every((o) => o.fee > (pl.value || 0) * 0.2 * (o.weeks / 38) * 0.3 * 1.5), "…clearly above what the old fee model paid");
  }

  console.log("== the loan pop-ups scroll in portrait");
  {
    const tm = src("src/screens/TeamManagementScreen.js");
    const cards = tm.match(/<Pressable style=\{StyleSheet\.absoluteFill\} onPress=\{\(\) => set\w+\(null\)\} \/>\s*<View style=\{\[styles\.modalContainer, styles\.modalSheet\]\}>\{(\w+)\}<\/View>/g) || [];
    ok(cards.length === 3, `sell, loan terms and loan offers: a plain card over a tap-to-close backdrop (${cards.length})`);
    ok(!/onPress=\{\(e\) => e\.stopPropagation\(\)\}/.test(tm), "no Pressable card left to grab the drag");
    ok(/modalSheet: \{ maxHeight: "88%" \}/.test(tm) && /sheetScroll: \{ flexGrow: 0, flexShrink: 1 \}/.test(tm), "the card fits the screen and its list takes the rest (and scrolls)");
    ok(/style=\{styles\.sheetScroll\} testID="loan-offers-scroll"/.test(tm) && !/maxHeight: 340/.test(tm), "the offers list scrolls (no fixed 340 cap)");
  }

  console.log(fails ? `\n${fails} check(s) FAILED` : "\nall round 24 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
