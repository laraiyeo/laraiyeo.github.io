// Unlicensed names: "<place> <colour>" clubs that never contain the real
// club's distinctive name, unique across the world, deterministic; generated
// player names; generic league/cup/competition names. Licensed path untouched.
const { req, q, worldCareer } = require("./h");
let fails = 0;
const ok = (c, m) => { console.log(c ? "  ok  " : "  FAIL", m); if (!c) fails++; };
(async () => {
  const F = req("src/utils/fictional.js");
  const W = req("src/utils/world.js");
  const D = req("src/data/worldLeagues.js");
  const CO = req("src/utils/competitions.js");
  ok(F.fakeTeamName("Tottenham Hotspur") === "London White", `Tottenham → ${F.fakeTeamName("Tottenham Hotspur")}`);
  ok(F.fakeTeamName("Arsenal") === "London Red", `Arsenal → ${F.fakeTeamName("Arsenal")}`);
  ok(F.fakeTeamName("Coventry City", "#99CCFF") === "Coventry Sky", `Coventry City → ${F.fakeTeamName("Coventry City", "#99CCFF")}`);
  ok(F.fakeTeamName("Real Madrid Castilla") === "Madrid White B", `reserve side → ${F.fakeTeamName("Real Madrid Castilla")}`);
  ok(F.fakeTeamName("Liverpool") === F.fakeTeamName("Liverpool"), "deterministic");
  const p1 = F.fakePlayerName("B. Saka", "England");
  ok(p1 !== "B. Saka" && /^[A-Z]\. \S+/.test(p1) && !/saka/i.test(p1), `B. Saka → ${p1}`);
  const row = F.fictionalizePlayerRow({ short_name: "H. Kane", long_name: "Harry Edward Kane", nationality: "England", team_id: 1 }, { 1: "Munich Red" });
  ok(row.long_name.endsWith(row.short_name.split(" ")[1]) && row.long_name[0] === row.short_name[0], `short/long agree: ${row.short_name} / ${row.long_name}`);
  ok(!/kane/i.test(row.long_name) && row.team_name === "Munich Red", "no real surname, club follows the map");

  const all = await q("SELECT team_id, team_name, display_name, short_name, team_color, team_away_color, league_id, league_name, avg_overall FROM teams");
  const taken = new Set();
  let leaks = [];
  const dupes = [];
  const STOP = new Set(["fc", "city", "united", "real", "club", "sporting", "athletic", "de", "la", "al", "san", "st", "west", "north", "south", "east", "new", "york", "inter", "racing", "deportivo", "atletico", "union", "dynamo", "red", "blue", "white", "green", "black", "young", "boys", "ac", "as", "us", "cd", "ud", "sc", "sv", "if", "fk", "bk", "sk", "nacional", "central", "independiente", "olympique"]);
  for (const t of D.ALL_TIERS) {
    const rows = F.fictionalizeTeamRows(W.resolveTierRows(t, all), taken);
    const names = rows.map((r) => r.display_name);
    if (new Set(names).size !== names.length) dupes.push(t.key);
    rows.forEach((r) => {
      // Distinctive real words (nicknames, brands) must not survive — town names may
      const realWords = r.real_name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !STOP.has(w));
      const fake = r.display_name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      const curatedBrand = ["arsenal", "tottenham", "hotspur", "chelsea", "everton", "liverpool", "juventus", "barcelona", "bayern", "borussia", "ajax", "feyenoord", "benfica", "galatasaray", "fenerbahce", "celtic", "rangers", "palmeiras", "flamengo", "boca", "river", "villa", "palace", "forest", "wolves", "hertha", "schalke", "lazio", "fiorentina", "napoli", "atalanta"];
      for (const w of realWords) if (curatedBrand.includes(w) && fake.includes(w)) leaks.push(`${r.real_name} → ${r.display_name}`);
    });
  }
  ok(!dupes.length, `club names unique in every division ${dupes.join(",")}`);
  ok(!leaks.length, `no famous club name survives ${leaks.slice(0, 5).join("; ")}`);
  ok(D.fictionalLeagueName("ENG1") === "English First Division", `league name: ${D.fictionalLeagueName("ENG1")}`);
  ok(CO.compDisplayName("UEFA Champions League", false) === "European Champions Cup", `competition: ${CO.compDisplayName("UEFA Champions League", false)}`);
  ok(CO.compDisplayName("UEFA Champions League", true) === "UEFA Champions League", "licensed competition name unchanged");

  // Unlicensed career: every name the game shows is fictional
  const s = await worldCareer("ENG1", "Tottenham", false);
  const me = s.teams.find((t) => t.id === s.playerTeam);
  ok(me.name === "London White", `own club: ${me.name}`);
  ok(new Set(s.teams.map((t) => t.name)).size === s.teams.length, "league names unique");
  ok(s.world.meta.ENG1.name === "English First Division" && W.tierName(s.world, "ENG2") === "English Second Division", "world division names generic");
  ok(Object.values(s.world.europe.comps).every((c) => !/UEFA|Champions League|Europa|Conference/.test(c.full + c.name)), `European comps: ${Object.values(s.world.europe.comps).map((c) => c.full).join(", ")}`);
  ok(Object.values(s.world.cups.list).every((c) => /National Cup$/.test(c.name)), "nations cups generic");
  const worldNames = Object.values(s.world.teams).map((t) => t.name);
  ok(new Set(worldNames).size === worldNames.length, `world club names unique (${worldNames.length})`);
  const realHits = me.players.filter((p) => /\b(kane|son|maddison|romero|vicario|kulusevski|richarlison)\b/i.test(p.name));
  ok(realHits.length === 0, `squad names generated: ${me.players.slice(0, 4).map((p) => p.name).join(", ")}`);
  // Licensed career keeps everything real
  const r = await worldCareer("ENG1", "Tottenham", true);
  ok(/Tottenham/.test(r.teams.find((t) => t.id === r.playerTeam).name), "licensed: real club name");
  ok(r.world.meta.ENG1.name === "Premier League" && r.world.europe.comps.UCL.full === "UEFA Champions League", "licensed: real league and competition names");
  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
