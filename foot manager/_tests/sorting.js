// Shared sort semantics (utils/sorting.js) and every list helper that now
// takes a direction: tap the active key → reverse; tap another key → its
// natural direction; stable ties; missing values last; SortControl shows the
// direction on the active chip.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  return origResolve.call(this, req, parent, ...rest);
};
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const S = h.req("src/utils/sorting.js");
const TI = h.req("src/utils/teamInsights.js");
const AI = h.req("src/utils/academyInsights.js");
const SC = h.req("src/utils/scouting.js");
const RT = h.req("src/utils/recentTransfers.js");
const SCtl = h.req("src/components/SortControl.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const idsOf = (l) => l.map((x) => x.id).join(",");

(async () => {
  console.log("== toggle semantics");
  const specs = [{ key: "ovr", dir: "desc" }, { key: "name", dir: "asc" }, { key: "fee", dir: "asc" }];
  let st = { key: "ovr", dir: "desc" };
  st = S.nextSort(st, "ovr", specs);
  ok(st.key === "ovr" && st.dir === "asc", "tapping the active key flips desc → asc");
  st = S.nextSort(st, "ovr", specs);
  ok(st.dir === "desc", "…and back");
  st = S.nextSort({ key: "ovr", dir: "asc" }, "name", specs);
  ok(st.key === "name" && st.dir === "asc", "a new key starts in its natural direction (name A→Z)");
  st = S.nextSort({ key: "name", dir: "desc" }, "fee", specs);
  ok(st.dir === "asc", "spec direction wins (fee cheapest first)");
  ok(S.nextSort({ key: "fee", dir: "asc" }, "ovr", specs).dir === "desc", "switching back to OVR resets to high→low");
  ok(S.nextSort(null, "age").dir === "asc", "no current sort: natural direction");

  console.log("== defaults per key");
  const want = { name: "asc", club: "asc", age: "asc", contract: "asc", level: "asc", ovr: "desc", overall: "desc", potential: "desc", value: "desc", wage: "desc", fee: "desc", date: "desc", form: "desc", fitness: "desc" };
  for (const [k, d] of Object.entries(want)) ok(S.naturalDir(k) === d, `default ${k} → ${d} (got ${S.naturalDir(k)})`);
  ok(S.naturalDir("whatever") === "desc" && S.naturalDir("whatever", null, "asc") === "asc", "unknown key → fallback");
  ok(S.naturalDir("age", { age: { dir: "desc" } }) === "desc", "map specs override defaults");
  ok(S.naturalDir("p", [{ id: "p", dir: "desc" }]) === "desc", "option lists keyed by id work");

  console.log("== asc / desc correctness, stable ties, blanks last");
  const L = [
    { id: "a", name: "Zed", ovr: 70, age: 25 },
    { id: "b", name: "amy", ovr: 80, age: 19 },
    { id: "c", name: "Bob", ovr: 70, age: 31 },
    { id: "d", name: "Éric", ovr: null, age: 22 },
    { id: "e", name: "cat", ovr: 80, age: 19 },
  ];
  const acc = { ovr: (p) => p.ovr, name: (p) => p.name, age: { get: (p) => p.age, then: (x, y) => (y.ovr || 0) - (x.ovr || 0) } };
  ok(idsOf(S.sortBy(L, "ovr", "desc", acc)) === "b,e,a,c,d", "OVR desc; ties keep input order; null last");
  ok(idsOf(S.sortBy(L, "ovr", "asc", acc)) === "a,c,b,e,d", "OVR asc; ties keep input order; null still last");
  ok(idsOf(S.sortBy(L, "name", "asc", acc)) === "b,c,e,d,a", "names A→Z, case and accents ignored");
  ok(idsOf(S.sortBy(L, "name", "desc", acc)) === "a,d,e,c,b", "names Z→A");
  ok(idsOf(S.sortBy(L, "age", "asc", acc)) === "b,e,d,a,c", "age young→old");
  ok(idsOf(S.sortBy(L, "age", "desc", acc)) === "c,a,d,b,e", "age old→young; 'then' tie-break unchanged by direction");
  ok(S.sortBy(L, "nope", "asc", acc) !== L && idsOf(S.sortBy(L, "nope", "asc", acc)) === idsOf(L), "unknown key: unsorted copy");
  ok(idsOf(L) === "a,b,c,d,e", "input untouched");
  ok(S.sortBy(null, "ovr", "asc", acc).length === 0, "null list");
  const big = Array.from({ length: 200 }, (_, i) => ({ id: i, v: i % 3 }));
  const sb = S.sortBy(big, "v", "desc", { v: (x) => x.v });
  ok(sb.every((x, i) => i === 0 || sb[i - 1].v > x.v || (sb[i - 1].v === x.v && sb[i - 1].id < x.id)), "stable on a large list");
  ok(S.sortBy([{ v: 2 }, { v: 10 }, { v: 1 }], "v", "asc", { v: (x) => String(x.v) }).map((x) => x.v).join() === "1,2,10", "numeric-aware strings");
  const cmp = (a, b) => b.ovr - a.ovr;
  ok(S.directed(cmp, "desc", "desc") === cmp && S.directed(cmp, "asc", "desc")({ ovr: 1 }, { ovr: 2 }) < 0, "directed() reverses a natural comparator");

  console.log("== stored sort preferences (old saves)");
  ok(JSON.stringify(S.normalizeSort("age", { defaultKey: "ovr", defaultDir: "desc", keys: ["ovr", "age"] })) === '{"key":"age","dir":"asc"}', "bare key string (pre-direction) loads");
  ok(JSON.stringify(S.normalizeSort({ key: "age", dir: "desc" }, { defaultKey: "ovr", keys: ["ovr", "age"] })) === '{"key":"age","dir":"desc"}', "{key, dir} loads");
  ok(JSON.stringify(S.normalizeSort(undefined, { defaultKey: "ovr", defaultDir: "desc" })) === '{"key":"ovr","dir":"desc"}', "missing → default");
  ok(JSON.stringify(S.normalizeSort({ key: "gone", dir: "sideways" }, { defaultKey: "ovr", defaultDir: "desc", keys: ["ovr"] })) === '{"key":"ovr","dir":"desc"}', "junk → default");

  console.log("== accessibility labels");
  ok(S.sortA11yLabel("Age", "age", false, "asc") === "Sort by Age", "inactive chip");
  ok(/ascending/.test(S.sortA11yLabel("Age", "age", true, "asc")) && /youngest first/.test(S.sortA11yLabel("Age", "age", true, "asc")), "active chip says direction");
  ok(/descending/.test(S.sortA11yLabel("Name", "name", true, "desc")) && /Z to A/.test(S.sortA11yLabel("Name", "name", true, "desc")), "name desc = Z to A");

  console.log("== SortControl renders the direction on the active chip only");
  const quiet = console.error;
  console.error = () => {}; // react-dom warns about the stubbed native props
  const opts = [{ key: "ovr", label: "OVR", dir: "desc" }, { key: "age", label: "Age", dir: "asc" }];
  const html = renderToStaticMarkup(React.createElement(SCtl.SortControl, { options: opts, sortKey: "age", dir: "asc", onSort: () => {}, testID: "t" }));
  ok((html.match(/arrow-up/g) || []).length === 1 && !/arrow-down/.test(html), "one up arrow for ascending");
  ok(/Sorted by Age, ascending/.test(html) && /Sort by OVR/.test(html), "accessible labels");
  const html2 = renderToStaticMarkup(React.createElement(SCtl.SortControl, { options: opts, sortKey: "ovr", dir: "desc", onSort: () => {} }));
  ok((html2.match(/arrow-down/g) || []).length === 1, "down arrow for descending");
  const btn = renderToStaticMarkup(React.createElement(SCtl.SortDirButton, { dir: "desc", sortKey: "value", onPress: () => {} }));
  ok(/arrow-down/.test(btn) && /high to low/.test(btn), "direction button for dropdown-style sorts");
  // useSort's initial state
  let hook = null;
  const Probe = () => { hook = SCtl.useSort("ovr", undefined, opts); return null; };
  renderToStaticMarkup(React.createElement(Probe));
  ok(hook.key === "ovr" && hook.dir === "desc" && typeof hook.onSort === "function", "useSort starts at the key's natural direction");
  console.error = quiet;

  console.log("== list helpers take a direction");
  const P = (o) => ({ position: "MID", overall: 70, age: 25, value: 1e6, wage: 1e4, contract: 2, ...o });
  const squad = [P({ id: "a", overall: 75, age: 30 }), P({ id: "b", overall: 80, age: 20 }), P({ id: "c", overall: 70, age: 20, position: "DEF" }), P({ id: "d", overall: 75, age: 24, position: "GK" })];
  ok(idsOf(TI.sortSquad(squad, { sort: "ovr" })) === "b,d,a,c", "Sell & Loan: OVR default high→low (ties GK→FWD)");
  ok(idsOf(TI.sortSquad(squad, { sort: "ovr", dir: "asc" })) === "c,d,a,b", "Sell & Loan: OVR low→high, ties unchanged");
  ok(idsOf(TI.sortSquad(squad, { sort: "age" })) === "b,c,d,a", "Sell & Loan: age youngest first (ties best OVR)");
  ok(idsOf(TI.sortSquad(squad, { sort: "age", dir: "desc" })) === "a,d,b,c", "Sell & Loan: age oldest first");
  ok(TI.SQUAD_SORTS.contract.dir === "asc" && TI.SQUAD_SORTS.value.dir === "desc", "Sell & Loan natural directions");
  const pros = [
    { id: 1, overall: 50, potential: 80, age: 16, academyStartStats: { overall: 45 } },
    { id: 2, overall: 55, potential: 85, age: 17, academyStartStats: { overall: 54 } },
    { id: 3, overall: 52, potential: 70, age: 15, academyStartStats: { overall: 40 } },
  ];
  const potOrder = idsOf(AI.sortProspects(pros));
  ok(idsOf(AI.sortProspects(pros, { dir: "asc" })) === potOrder.split(",").reverse().join(), "Academy: potential reversible");
  ok(idsOf(AI.sortProspects(pros, { sort: "age", dir: "asc" })) === "3,1,2" && idsOf(AI.sortProspects(pros, { sort: "age" })) === "2,1,3", "Academy: age both ways");
  ok(idsOf(AI.sortProspects(pros, { sort: "growth", dir: "asc" })) === "2,1,3", "Academy: growth ascending");
  const RS = [{ key: "date", dir: "desc" }];
  ok(RT.RECENT_SORTS.every((r) => S.isDir(r.dir)) && RS.length, "Recent transfers sorts carry a direction");

  console.log("== transfer market (scouted bands) both ways");
  const s = await h.career("Premier League", "Tottenham");
  const market = s.teams.filter((x) => x.id !== s.playerTeam).flatMap((x) => x.players).slice(0, 120);
  for (const key of ["overall", "value", "age"]) {
    const nat = SC.sortMarket(market, key, s);
    const same = SC.sortMarket(market, key, s, SC.MARKET_SORT_DIRS[key]);
    const rev = SC.sortMarket(market, key, s, SC.MARKET_SORT_DIRS[key] === "asc" ? "desc" : "asc");
    ok(idsOf(nat) === idsOf(same), `${key}: default = natural direction`);
    const v = key === "overall" ? (p) => SC.ratingRange(p, s).mid : key === "value" ? (p) => SC.valuationRange(p, s).mid : (p) => p.age;
    const nv = nat.map(v);
    const rv = rev.map(v);
    const up = (a) => a.every((x, i) => i === 0 || a[i - 1] <= x);
    const down = (a) => a.every((x, i) => i === 0 || a[i - 1] >= x);
    ok(SC.MARKET_SORT_DIRS[key] === "asc" ? up(nv) && down(rv) : down(nv) && up(rv), `${key}: reversed order is the opposite direction`);
  }
  ok(SC.MARKET_SORT_DIRS.overall === "desc" && SC.MARKET_SORT_DIRS.value === "asc" && SC.MARKET_SORT_DIRS.age === "asc", "market natural directions");

  console.log("== recent transfers both ways");
  const st2 = {
    playerTeam: 1,
    currentSeason: 2,
    teams: [{ id: 1, name: "Me", players: [] }],
    transferHistory: [
      { playerName: "A", playerId: "a", amount: 5e6, season: 1, week: 3, type: "IN", fromTeamName: "X", toTeamId: 1 },
      { playerName: "B", playerId: "b", amount: 9e6, season: 2, week: 1, type: "IN", fromTeamName: "X", toTeamId: 1 },
      { playerName: "C", playerId: "c", amount: 5e6, season: 2, week: 5, type: "IN", fromTeamName: "X", toTeamId: 1 },
    ],
  };
  const names = (o) => RT.recentTransferRows(st2, { weeks: Infinity, ...o }).map((r) => r.playerName).join("");
  ok(names({}) === "CBA", "date newest first by default");
  ok(names({ dir: "asc" }) === "ABC", "date oldest first");
  ok(names({ sort: "fee" }) === "BCA", "fee biggest first (tie newest first)");
  ok(names({ sort: "fee", dir: "asc" }) === "CAB", "fee smallest first (tie still newest first)");

  console.log(fails ? `sorting: ${fails} failure(s)` : "sorting: all passed");
  process.exit(fails ? 1 : 0);
})();
