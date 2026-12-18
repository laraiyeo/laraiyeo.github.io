// UI round 8 (fixes from the round-8 UI playthrough):
//  1. a/an from the role name ("Hire an attacking coach"), "1 star" not "1 stars".
//  2. Fans: a result against a European / cup guest names the opponent.
//  3. Awards: no season chip with only the live race; a score-ranked award
//     shows the score it's ranked by (so the list reads in order).
//  4. Schedule: "jump to next game" scrolls to the row and flashes it.
//  5. Ground map: re-centre only works (and is only enabled) once the view moved.
//  6. Home: the cup card ignores European ties; no "1st · 0 pts" before a ball
//     is kicked; final wording once the season's over.
//  7. Academy: "turns 19" for one player.
//  8. Treasurer: "Not enough data yet" in week 1, not "clears about $0".
//  9. Finances: one compact money format for summaries, full only in the ledger.
// 10. Friendlies: a/an in injury mail; a quick result stores a full stat sheet.
// 11. Ground grading: real clubs start graded for the division above; a
//     created club doesn't and is warned (Home banner + mail).
// 12. Mail: one badge mail per match (digest); a home gate rides in the match report.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const fake = (name, exports) => {
  const file = path.join(stubDir, `__virtual_${name}.js`);
  require.cache[file] = { id: file, filename: file, loaded: true, exports, children: [], paths: [] };
  return file;
};
const ctx = { state: {}, dispatch: () => {} };
const FAKE_CTX = fake("gamecontext8", { useGame: () => ctx });
const FAKE_GRADIENT = fake("lineargradient8", { LinearGradient: "LinearGradient" });
const FAKE_SAFE = fake("safearea8", { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) });
// (the awards screen fetches European stars through worldFlow → the sqlite database)
const FAKE_WORLDFLOW = fake("worldflow8", { ensureAwardStars: () => {} });
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (req === "expo-linear-gradient") return FAKE_GRADIENT;
  if (req === "react-native-safe-area-context") return FAKE_SAFE;
  if (/context[\\/]GameContext$/.test(req)) return FAKE_CTX;
  if (req === "../utils/worldFlow" && /AwardsScreen/.test(parent?.filename || "")) return FAKE_WORLDFLOW;
  if (/components[\\/]UI$/.test(req) || req === "./UI") return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

// Expand an element tree (plain function components, no hooks) and collect its text.
function texts(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el === "boolean") return out;
  if (Array.isArray(el)) {
    el.forEach((x) => texts(x, out, depth + 1));
    return out;
  }
  if (typeof el !== "object") {
    out.push(String(el));
    return out;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return texts(type(props || {}), out, depth + 1);
  if (props?.testID) out.push(`#${props.testID}`);
  texts(props?.children, out, depth + 1);
  texts(props?.right, out, depth + 1);
  return out;
}
function hosts(el, out = [], depth = 0) {
  if (depth > 80 || el == null || typeof el !== "object") return out;
  if (Array.isArray(el)) {
    el.forEach((x) => hosts(x, out, depth + 1));
    return out;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return hosts(type(props || {}), out, depth + 1);
  out.push(el);
  hosts(props?.children, out, depth + 1);
  return out;
}
const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.flat(5).filter((x) => x && typeof x === "object")) : st || {});

// Real renders (hooks and all) through react-dom on the fake DOM
const DOM = require("./_dom.js");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { createRoot } = require("react-dom/client");
const propsOf = (n) => {
  const k = Object.keys(n || {}).find((x) => x.startsWith("__reactProps$"));
  return k ? n[k] : null;
};
function allNodes(n, out = []) {
  out.push(n);
  (n.childNodes || []).forEach((c) => allNodes(c, out));
  return out;
}
async function mount(el) {
  const container = DOM.container();
  const root = createRoot(container);
  await React.act(async () => root.render(el));
  const find = (id) => allNodes(container).find((n) => propsOf(n)?.testID === id);
  return {
    container,
    root,
    text: () => container.textContent,
    find,
    press: async (id) => {
      const n = find(id);
      if (!n) return false;
      await React.act(async () => propsOf(n).onPress?.());
      return true;
    },
    unmount: () => React.act(async () => root.unmount()),
  };
}

(async () => {
  const quiet = { error: console.error, warn: console.warn };
  console.error = () => {};
  console.warn = () => {};
  const gs = h.req("src/utils/gameState.js");
  const A = gs.gameActions;
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
  const base = await h.career("Premier League", "Tottenham");

  // ── 1. a/an, stars ──
  {
    const G = h.req("src/utils/grammar.js");
    ok(G.aOrAn("attacking coach") === "an attacking coach" && G.aOrAn("youth coach") === "a youth coach", "aOrAn: an attacking coach, a youth coach");
    ok(G.aOrAn("ankle sprain") === "an ankle sprain" && G.aOrAn("hamstring strain") === "a hamstring strain", "aOrAn: an ankle sprain, a hamstring strain");
    ok(G.article("European tie") === "a" && G.article("18-year-old") === "an" && G.article("hour") === "an", "article: a European, an 18-year-old, an hour");
    ok(/Hire \{aOrAn\(def\.name\.toLowerCase\(\)\)\}/.test(src("src/screens/StaffScreen.js")), "Staff screen: \"Hire {a/an} …\" from the role name");
    const SD = h.req("src/components/StaffDetail.js");
    ok(SD.starsLabel(1) === "1 star" && SD.starsLabel(0.5) === "½ star", `starsLabel: "1 star", "½ star"`);
    ok(SD.starsLabel(1.5) === "1½ stars" && SD.starsLabel(3) === "3 stars" && SD.starsLabel(0) === "0 stars", `starsLabel: "1½ stars", "3 stars", "0 stars"`);
    ok(!/\{starText\([^)]*\)\} stars/.test(src("src/components/StaffDetail.js")) && !/\{starText\([^)]*\)\} stars/.test(src("src/screens/ScoutScreen.js")), "no hard-coded \"{n} stars\" left (staff detail, scout)");
  }

  // ── 2. Fans: the opponent's name for a guest ──
  {
    const FA = h.req("src/utils/fans.js");
    const me = base.playerTeam;
    const s = {
      ...base,
      euroTeams: [{ id: "euro_juve", name: "Juventus", players: [] }],
      matches: [...base.matches, { id: "e1", week: 1, homeTeam: me, awayTeam: "euro_juve", homeScore: 3, awayScore: 0, played: true, isEuro: true, isCup: true, competition: "Champions League" }],
    };
    const fans = FA.weeklyFans(s, 1);
    const line = (fans.drivers || []).find((d) => /^Win 3-0/.test(d.label));
    ok(line && /vs Juventus/.test(line.label), `fans: a win over a European guest names them ("${line?.label}")`);
    ok(/teamById\(state, m\.homeTeam === team\.id/.test(src("src/utils/fans.js")), "fans: opponent looked up with teamById (cup / European guests)");
  }

  // ── 3. Awards ──
  {
    const AW = h.req("src/utils/awards.js");
    const AS = h.req("src/screens/AwardsScreen.js");
    ok(AS.awardScoreUnit("youngPlayer") === "SCORE" && AS.awardScoreUnit("bestDefender") === "SCORE" && AS.awardScoreUnit("goldenBall") === "PTS" && AS.awardScoreUnit("goldenBoot") === null, "score-ranked awards show their score (Young Player, Defender), Golden Ball its PTS");
    let s = base;
    for (let i = 0; i < 8; i++) s = h.playWeek(s).s;
    const yp = AW.computeSeasonAwards(s).youngPlayer || [];
    ok(yp.length >= 2, `young player race has contenders (${yp.length})`);
    ok(yp.every((e, i) => i === 0 || yp[i - 1].value >= e.value), `young player list is in order of the shown score (${yp.map((e) => e.value).join(", ")})`);
    // One season (the live race): no chip row; with a finished season: chips
    ctx.state = { ...s, awardsHistory: [] };
    let v = await mount(React.createElement(AS.default, { navigation: { goBack() {}, navigate() {} } }));
    ok(!v.find("awards-season-live"), "awards: no season chip with only the live race");
    ok(!!v.find("award-youngPlayer-rankedby") && /Ranked by score/.test(v.text()), "awards: Young Player says what it's ranked by");
    ok(/SCORE/.test(v.text()), "awards: the score is shown next to each Young Player / Defender");
    await v.unmount();
    ctx.state = { ...s, awardsHistory: [{ season: 0, leagueName: "Premier League", awards: {} }] };
    v = await mount(React.createElement(AS.default, { navigation: { goBack() {}, navigate() {} } }));
    ok(!!v.find("awards-season-live") && !!v.find("awards-season-0"), "awards: chips appear once there's a season to switch to");
    await v.unmount();
  }

  // ── 4. Schedule: jump to the next game ──
  {
    const SC = h.req("src/screens/ScheduleScreen.js");
    let t = SC.jumpTarget({ rowY: 900, rowH: 60, scrollY: 0, viewH: 600 });
    ok(t.y === 892 && !t.visible, `off-screen row: scroll to it (y ${t.y})`);
    t = SC.jumpTarget({ rowY: 200, rowH: 60, scrollY: 100, viewH: 600 });
    ok(t.y === null && t.visible, "row already on screen: no scroll (just the flash)");
    t = SC.jumpTarget({ rowY: 80, rowH: 60, scrollY: 300, viewH: 600 });
    ok(t.y === 72, "row above the view: scroll up to it");
    ok(SC.jumpTarget({ rowY: null }).y === null, "unknown row: nothing");

    const W = h.req("src/utils/weekFlow.js");
    ctx.state = base;
    const next = W.getNextFixture(base);
    let scrolled = [];
    const v = await mount(React.createElement(SC.default, { navigation: { goBack() {}, navigate() {} } }));
    // Lay out the list: the scroll view (viewport), the next game's month, card and row
    const list = v.find("schedule-list");
    const lp = propsOf(list);
    list.scrollTo = (o) => scrolled.push(o);
    // The stub ScrollView is a host element: the screen's ref is the DOM node
    const row = v.find(`schedule-row-${next.id}`);
    ok(!!row, "the next game has a row");
    await React.act(async () => {
      lp.onLayout?.({ nativeEvent: { layout: { height: 600 } } });
      lp.onScroll?.({ nativeEvent: { contentOffset: { y: 0 } } });
      const card = row.parentNode;
      const month = card.parentNode;
      propsOf(month).onLayout?.({ nativeEvent: { layout: { y: 14 } } });
      propsOf(card).onLayout?.({ nativeEvent: { layout: { y: 30 } } });
      propsOf(row).onLayout?.({ nativeEvent: { layout: { y: 1200, height: 60 } } });
      await new Promise((r) => setTimeout(r, 20));
    });
    ok(scrolled.some((o) => o.y === 14 + 30 + 1200 - 8), `opens with the next game's row in view (scrollTo ${JSON.stringify(scrolled[scrolled.length - 1])})`);
    scrolled = [];
    await React.act(async () => lp.onScroll?.({ nativeEvent: { contentOffset: { y: 0 } } }));
    ok(await v.press("schedule-jump-next"), "jump button pressed");
    ok(scrolled.some((o) => o.y === 1236 && o.animated), "jump: scrolls (animated) to the next game's row");
    const flashed = flat(propsOf(v.find(`schedule-row-${next.id}`)).style);
    ok(flashed.borderLeftWidth === 3, "jump: the next game's row flashes");
    // Already in view: no scroll, still a flash (feedback)
    scrolled = [];
    await React.act(async () => lp.onScroll?.({ nativeEvent: { contentOffset: { y: 1100 } } }));
    await v.press("schedule-jump-next");
    ok(!scrolled.length && flat(propsOf(v.find(`schedule-row-${next.id}`)).style).borderLeftWidth === 3, "jump with the game on screen: no scroll, row flashes");
    await v.unmount();
  }

  // ── 5. Ground map: re-centre ──
  {
    const gm = src("src/components/ground/GroundMap.js");
    ok(/testID="map-recenter"/.test(gm) && /disabled=\{!moved\}/.test(gm) && /onPress=\{recentre\}/.test(gm), "re-centre: enabled only once the view has moved");
    ok(/const zoomBy[\s\S]{0,200}setMoved\(true\)/.test(gm) && /g\.current\.moved >= 8\) setMoved\(true\)/.test(gm), "zoom and drag mark the view as moved");
  }

  // ── 6. Home ──
  {
    const P = h.req("src/screens/PortalScreen.js");
    const me = base.playerTeam;
    const opp = base.teams.find((t) => t.id !== me).id;
    const s = {
      ...base,
      euroTeams: [{ id: "euro_juve", name: "Juventus", players: [] }],
      matches: [
        { id: "eu1", week: 2, homeTeam: me, awayTeam: "euro_juve", played: false, isEuro: true, isCup: true, competition: "Champions League", round: "League phase · Matchday 1" },
        { id: "fr1", week: 1, homeTeam: me, awayTeam: opp, played: false, isFriendly: true, isCup: true, competition: "Friendly" },
        { id: "fa1", week: 5, homeTeam: opp, awayTeam: me, played: false, isCup: true, competition: "FA Cup", round: "Third Round" },
        ...base.matches,
      ],
    };
    ok(P.nextCupTie(s, me, "FA Cup")?.id === "fa1", "cup card: the next FA Cup tie, not the European game or a friendly");
    ok(P.nextCupTie({ ...s, matches: s.matches.filter((m) => m.id !== "fa1") }, me, "FA Cup") === null, "cup card: no domestic tie → none (never a Euro one)");
    const entry = base.league.find((e) => e.teamId === me);
    const line = P.heroLeagueLine(base, 1, { ...entry, played: 0, points: 0 });
    ok(/^Season starts \w{3} \d+ \w{3}$/.test(line), `hero before a ball is kicked: "${line}"`);
    ok(P.heroLeagueLine(base, 3, { ...entry, played: 4, points: 9 }) === "3rd · 9 pts", "hero once games are played: \"3rd · 9 pts\"");
    ok(P.objectiveStatusMeta("behind", false).label === "Slightly behind" && P.objectiveStatusMeta("behind", true).label === "Target missed", "objectives chip: \"Slightly behind\" during, \"Target missed\" after");
    ok(P.objectiveStatusMeta("on_track", true).label === "Target met", "objectives chip: \"Target met\" at the end");
    const done = { ...base, matches: base.matches.map((m) => ({ ...m, played: true })) };
    const len = W2().getSeasonLength(done);
    ok(P.seasonFinished({ ...done, currentWeek: len }) && !P.seasonFinished(base), "seasonFinished: only when every game is played and the last week is reached");
    const ps = src("src/screens/PortalScreen.js");
    ok(/seasonOver \? "Bonus earned this season" : "Bonus if the season ended now"/.test(ps), "objectives bonus: final wording once the season's over");
  }

  // ── 7. Academy ──
  {
    const AC = h.req("src/screens/AcademyScreen.js");
    ok(AC.leavingSentence(["Marcus Johnson"], 19) === "Marcus Johnson turns 19 before the next intake and will leave the academy.", "academy: \"Marcus Johnson turns 19\"");
    ok(AC.leavingSentence(["A Bee", "C Dee"], 19).startsWith("A Bee and C Dee turn 19"), "academy: \"A and B turn 19\"");
    ok(AC.leavingSentence(["a", "b", "c", "d", "e", "f"], 19).startsWith("a, b, c, d and 2 more turn 19"), "academy: \"…and 2 more turn 19\"");
  }

  // ── 8. Treasurer in week 1 ──
  {
    const CF = h.req("src/utils/clubForecasts.js");
    const FI = h.req("src/utils/finance.js");
    const fresh = { ...base, finances: [] };
    const line = CF.treasurerLine(fresh);
    ok(/Not enough data yet/.test(line) && !/about \$0\b/.test(line) && /wage bill alone is \$/.test(line), `week 1: "${line.slice(0, 110)}…"`);
    let s = base;
    for (let i = 0; i < 2; i++) s = h.playWeek(s).s;
    ok(CF.treasurerLine(s) === FI.treasurerSentence(s), "after a couple of weeks: the usual treasurer's sentence");
    ok(/treasurerLine\(state\)/.test(src("src/screens/ClubOfficeScreen.js")), "Club Office shows treasurerLine");
  }

  // ── 9. Money formats ──
  {
    const F = h.req("src/screens/FinancesScreen.js");
    const CS = h.req("src/utils/clubSystems.js");
    ok(F.summaryMoney(7_127_000) === CS.formatMoney(7_127_000) && F.summaryMoney(7_127_000) === "$7.1M" && F.summaryMoney(60_000) === "$60K", "summaries: the game's compact format ($7.1M, $60K)");
    ok(F.ledgerMoney(7_127_450) === "$7,127,450" && F.ledgerMoney(-1200) === "-$1,200", "ledger lines: to the dollar");
    const fs_ = src("src/screens/FinancesScreen.js");
    ok(!/fullMoney\(|compactMoney\(|const formatMoney = /.test(fs_) && !/toFixed\(1\)\}M/.test(fs_), "Finances: no private money formatters left");
    ok(/ledgerMoney\(Math\.abs\(item\.amount\)\)/.test(fs_) && /Bal: \{ledgerMoney\(item\.balance\)\}/.test(fs_), "Finances: only the ledger is in full");
    const st = src("src/screens/StadiumScreen.js");
    ok(!/\$\$\{[^}]*toLocaleString/.test(st), "Stadium: money only through formatMoney");
  }

  // ── 10. Friendlies ──
  {
    const FR = h.req("src/utils/friendlies.js");
    const fr = src("src/utils/friendlies.js");
    ok(/picked up \$\{aOrAn\(i\.type\.toLowerCase\(\)\)\}/.test(fr), "friendly injury mail: \"picked up an ankle sprain\"");
    const e = FR.emptyMatchStats();
    ok(e.possession[0] === 50 && e.possession[1] === 50 && e.shots.join() === "0,0" && FR.STAT_KEYS.every((k) => Array.isArray(e[k]) && e[k].length === 2), "empty stat sheet: possession 50/50, every pair 0-0");
    const w = FR.withMatchStats({ shots: [4, 2] });
    ok(w.shots.join() === "4,2" && w.possession.join() === "50,50", "withMatchStats keeps what's there, fills the rest");
    const me = base.playerTeam;
    const m = { id: "fx1", week: 1, homeTeam: me, awayTeam: base.teams.find((t) => t.id !== me).id, isFriendly: true, isCup: true };
    const q = FR.quickFriendlyResult({ ...base, matches: [m, ...base.matches] }, m);
    const ms = q.matchStats;
    ok(FR.STAT_KEYS.every((k) => Array.isArray(ms[k]) && ms[k].length === 2), "quick friendly: a full stat sheet");
    ok(ms.possession[0] + ms.possession[1] === 100 && ms.shotsOnTarget[0] >= q.homeScore && ms.shotsOnTarget[1] >= q.awayScore && ms.shots[0] >= ms.shotsOnTarget[0], `quick friendly stats add up (${q.homeScore}-${q.awayScore}, shots ${ms.shots}, on target ${ms.shotsOnTarget}, poss ${ms.possession})`);
    const played = FR.finalizeFriendly({ ...base, matches: [m, ...base.matches] }, { matchId: "fx1", homeScore: 1, awayScore: 0, events: [], matchStats: {} });
    const stored = played.matches.find((x) => x.id === "fx1");
    ok(stored.played && stored.matchStats.possession?.length === 2 && stored.matchStats.shots?.length === 2, "a friendly never stores an empty {} stat sheet");
  }

  // ── 11. Ground grading ──
  {
    const GR = h.req("src/utils/grading.js");
    const CR = h.req("src/utils/clubReducer.js");
    const P = h.req("src/screens/PortalScreen.js");
    const lei = await h.worldCareer("ENG2", "Leicester");
    const g = GR.gradingStatus(lei);
    ok(g.stay.ok && g.up?.ok, `real Championship club: ground meets its own and the top flight's grading (${g.up?.checks.filter((c) => !c.ok).map((c) => c.label)})`);
    const l1 = await h.worldCareer("ENG3", "");
    ok(GR.gradingStatus(l1).up?.ok, "real third-tier club: ground meets the second tier's grading");
    const top = await h.worldCareer("ENG1", "Tottenham");
    ok(GR.gradingStatus(top).stay.ok && !GR.gradingStatus(top).up, "top flight: graded for its own level");

    // A created club starts at its own level: short for the division above
    let c = CR.ensureClub({ ...lei, stadium: null, ground: null, teams: lei.teams.map((x) => (x.id === lei.playerTeam ? { ...x, isCustom: true } : x)) }, { fresh: true });
    const gc = GR.gradingStatus(c);
    ok(gc.stay.ok && gc.up && !gc.up.ok, `created club: meets its own league, short for the top flight (${gc.up?.short} short)`);
    // Mid-table / no games: no warning
    ok(GR.promotionGroundRisk(c) === null, "no games played: no promotion warning");
    // Put the club top of the table after a few games
    const toTop = (s, played, pos = 1) => {
      const rows = [...s.league].sort((a, b) => (a.teamId === s.playerTeam ? -1 : b.teamId === s.playerTeam ? 1 : 0));
      const n = rows.length;
      const league = rows.map((e, i) => ({ ...e, played, points: (n - i) * 3, won: n - i, goalsFor: 30 - i, goalsAgainst: 10 }));
      const me = league.shift();
      league.splice(pos - 1, 0, { ...me, points: (n - pos + 1) * 3 + 1 });
      return { ...s, league };
    };
    c = toTop(c, 6);
    const risk = GR.promotionGroundRisk(c);
    ok(risk && risk.zone === "auto" && risk.missing.length >= 1 && !risk.inspected, `top of the table with a ground that would fail: warned (${risk?.missing.map((m) => m.label).join(", ")})`);
    ok(GR.promotionGroundRisk(toTop(c, 6, 5))?.zone === "playoff", "play-off places: warned too");
    ok(GR.promotionGroundRisk(toTop(lei, 6)) === null, "real club top of the table: ground's ready, no warning");
    // Mail: once on entering the race, a final warning before the inspection
    const zone = GR.groundWarningMail(c, {});
    ok(zone && /^Promotion race/.test(zone.subject) && zone.key === `ground_zone_${c.currentSeason}` && /Still missing/.test(zone.body), `race mail: "${zone?.subject}"`);
    ok(GR.groundWarningMail(c, { [zone.key]: 1 }) === null, "race mail only once a season");
    const insp = GR.inspectionWeek(c);
    const late = { ...c, currentWeek: insp - 3 };
    const fin = GR.groundWarningMail(late, { [zone.key]: 1 });
    ok(fin && /^Final warning/.test(fin.subject) && /3 weeks from now/.test(fin.body), `final warning 3 weeks out: "${fin?.subject}"`);
    ok(GR.groundWarningMail(late, { [zone.key]: 1, [fin.key]: 1 }) === null, "final warning only once");
    ok(GR.groundWarningMail({ ...late, grading: { season: c.currentSeason, passedUp: false, failed: ["Under cover"] } }, {}) === null, "after the inspection: no more warning mail (the result mail says it)");
    // The weekly tick sends it
    let w = { ...c, mailbox: [] };
    w = h.playWeek(w).s;
    ok(w.mailbox.some((m) => /^Promotion race|^Final warning/.test(m.subject) && m.link?.screen === "Stadium"), "weekly tick: the board's ground warning arrives, with a link to the Stadium");
    // Home banner
    const nav = { to: null, navigate(screen, params) { this.to = { screen, params }; } };
    const banner = React.createElement(P.GroundRiskBanner, { state: c, navigation: nav });
    const bt = texts(banner).join(" ");
    ok(bt.includes("#ground-risk-banner") && /Ground not ready for/.test(bt) && /would fail the inspection in week/.test(bt), "Home banner: ground not ready, inspection week");
    ok(bt.includes("#ground-risk-missing") && /Missing:/.test(bt), "Home banner: what's missing");
    hosts(banner).find((e) => e.props?.testID === "ground-risk-fix")?.props.onPress();
    ok(nav.to?.screen === "Stadium" && nav.to.params?.panel === "grading", "Home banner: \"Fix the ground\" opens the Stadium's grading panel");
    const failed = { ...c, grading: { season: c.currentSeason, passedUp: false, passedStay: true, failed: ["Under cover", "Floodlights"] } };
    const ft = texts(React.createElement(P.GroundRiskBanner, { state: failed, navigation: nav })).join(" ");
    ok(/failed the .* inspection/.test(ft) && /Under cover/.test(ft) && !ft.includes("#ground-risk-fix"), "Home banner after a failed inspection: says so, no fix button");
    ok(texts(React.createElement(P.GroundRiskBanner, { state: toTop(lei, 6), navigation: nav })).length === 0, "Home banner: nothing when the ground's ready");
    ok(/<GroundRiskBanner state=\{state\} navigation=\{navigation\} \/>/.test(src("src/screens/PortalScreen.js")), "Home shows the banner");
  }

  // ── 12. Mail volume ──
  {
    const BS = h.req("src/utils/badgeSystem.js");
    const MD = h.req("src/components/MailDetail.js");
    const e = (n, b, lv = "bronze") => ({ teamId: 1, playerId: n, playerName: `Player ${n}`, badgeName: b, level: lv, boost: 1, statBoost: "shooting" });
    ok(BS.badgeDigestMail([]) === null, "no badges: no mail");
    const one = BS.badgeDigestMail([e(1, "Sharpshooter", "gold")]);
    ok(one.data.kind === "badge" && one.subject === "Badge earned: Player 1" && /Gold Sharpshooter/.test(one.body), "one badge: the classic badge mail");
    const many = BS.badgeDigestMail([e(1, "Sharpshooter"), e(2, "Engine"), e(2, "Playmaker", "silver"), e(3, "Wall")]);
    ok(many.data.kind === "badgeDigest" && many.data.badges.length === 4 && /^4 badges earned: /.test(many.subject), `four badges, one mail: "${many.subject}"`);
    ok(many.body.split("\n").length === 4 && /Player 2: Silver Playmaker/.test(many.body), "digest body lists every badge");
    ok(MD.MAIL_DATA_KINDS.has("badgeDigest"), "digest has a mail view");
    const view = texts(React.createElement(MD.MailDataView, { data: many.data, state: base, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(view.includes("#mail-badge-digest") && /BADGES EARNED · 4/.test(view) && /Player 3/.test(view), "digest view lists the players and badges");
    const fin = src("src/engine/matchdayFinalizer.js");
    ok(/badgeDigestMail\(badgeRun\.earned\.filter/.test(fin) && !/subject: `Badge earned:/.test(fin), "matchday: badges go out as one digest");

    // A season's start: at most one badge mail per match
    let s = base;
    const seen = new Set(s.mailbox.map((m) => m.id));
    const created = [];
    for (let i = 0; i < 6; i++) {
      s = h.playWeek(s).s;
      s.mailbox.forEach((m) => {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          created.push(m);
        }
      });
    }
    const badgeMails = created.filter((m) => m.data?.kind === "badge" || m.data?.kind === "badgeDigest");
    const perMatch = {};
    badgeMails.forEach((m) => {
      const k = `${m.season}_${m.week}_${m.id.replace(/_\d+_\d+$/, "")}`;
      perMatch[k] = (perMatch[k] || 0) + 1;
    });
    ok(Object.values(perMatch).every((n) => n === 1), `one badge mail per match (${badgeMails.length} badge mails over 6 weeks)`);
    // Home gate inside the match report
    const home = created.filter((m) => m.type === "match" && m.gate);
    ok(home.length >= 1 && home.every((m) => m.gate.kind === "gate" && m.gate.attendance > 0 && /Matchday: /.test(m.body)), `home games: the gate rides in the match report (${home.length})`);
    ok(!created.some((m) => /^Matchday report:/.test(m.subject) && home.some((x) => x.matchId && m.data && m.week === x.week)), "no separate \"Matchday report\" mail for a match that has a report");
    ok(/liveMail\.gate \? <MailDataView data=\{\{ \.\.\.liveMail\.gate, kind: "gate" \}\}/.test(src("src/screens/MailboxScreen.js")), "mailbox: a match report shows its gate section");
    // Match reports muted: the gate still comes, on its own
    const MS = h.req("src/utils/mailSettings.js");
    let mu = gs.gameReducer(base, { type: MS.settingsActions.UPDATE_MAIL_SETTINGS, payload: { muted: { match: true } } });
    for (let i = 0; i < 4; i++) mu = h.playWeek(mu).s;
    ok(mu.mailbox.some((m) => /^Matchday report:/.test(m.subject) && m.data?.kind === "gate") && !mu.mailbox.some((m) => m.type === "match"), "match reports muted: the gate arrives as its own Matchday report");
    const gateView = texts(React.createElement(MD.MailDataView, { data: { ...home[0].gate, kind: "gate" }, state: s, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(/MATCHDAY/.test(gateView), "gate section renders");
  }

  console.error = quiet.error;
  console.warn = quiet.warn;
  console.log(fails ? `ui_round8: ${fails} failure(s)` : "ui_round8: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => {
  console.log(err.stack);
  process.exitCode = 2;
});

function W2() {
  return h.req("src/utils/weekFlow.js");
}
