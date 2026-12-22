// Structured mail payloads (mail.data), old-mail fallbacks, mail settings
// (muted categories, essential mail, toasts), and a smoke render of every
// mail view with a stubbed react-native.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

// ── react-native / icons / UI stubs so the views can be called in node ──
const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js"); // kit pictures (KitView)
  if (/components[\\/]UI$/.test(req) || req === "./UI") return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};

const gs = h.req("src/utils/gameState.js");
const MR = h.req("src/utils/mailReport.js");
const MS = h.req("src/utils/mailSettings.js");
const L = h.req("src/utils/loans.js");
const React = require("react");
// Views with local state (staff renewals, offers) are called outside a renderer
React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
const MD = h.req("src/components/MailDetail.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

// Expand an element tree: call plain function components, walk host/memo children.
function render(el, depth = 0) {
  if (depth > 60 || el == null || typeof el === "boolean") return 0;
  if (Array.isArray(el)) return el.reduce((n, x) => n + render(x, depth + 1), 0);
  if (typeof el !== "object") return 1;
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return 1 + render(type(props || {}), depth + 1);
  return 1 + render(props?.children, depth + 1) + render(props?.right, depth + 1) + render(props?.extra, depth + 1);
}
const renders = (data, state, label) => {
  try {
    const n = render(React.createElement(MD.MailDataView, { data, state, dispatch: () => {}, nav: () => {} }));
    ok(n > 3, `${label}: view rendered (${n} nodes)`);
  } catch (e) {
    ok(false, `${label}: render threw ${e.stack.split("\n").slice(0, 3).join(" | ")}`);
  }
};

(async () => {
  let s = await h.career("Premier League", "Tottenham");

  console.log("== academy intake on a new career");
  const intake = s.mailbox.find((m) => m.type === "academy");
  ok(intake?.data?.kind === "academyIntake" && intake.data.prospects.length === 3, "academy mail has the top three prospects");
  const pots = intake.data.prospects.map((p) => p.potential);
  ok(pots[0] >= pots[1] && pots[1] >= pots[2], `prospects sorted by potential (${pots})`);
  renders(intake.data, s, "academyIntake");

  console.log("== a few weeks of mail");
  let totw = null;
  let match = null;
  let training = null;
  let cup = null;
  for (let i = 0; i < 14; i++) {
    s = h.playWeek(s).s;
    totw = totw || s.mailbox.find((m) => m.data?.kind === "totw");
    match = match || s.mailbox.find((m) => m.type === "match");
    training = training || s.mailbox.find((m) => m.data?.kind === "training");
    cup = cup || s.mailbox.find((m) => m.data?.kind === "cupDraw");
  }
  ok(!!match?.report, "match report still carries its report");
  if (totw) {
    ok(totw.data.entries.length === 11, `TOTW payload has eleven (${totw.data.entries.length})`);
    const mine = totw.data.entries.filter((e) => e.mine);
    ok(mine.length >= 1 && mine.every((e) => e.line && e.line.opp?.name && Number.isFinite(e.line.gf)), "your TOTW players have a match line");
    renders(totw.data, s, "totw");
  } else console.log("  (no TOTW mail for this club in 14 weeks — skipped)");
  if (training) renders(training.data, s, "training");
  ok(!!cup, "a cup draw mail with a payload");
  if (cup) {
    ok(cup.data.ties.length >= 1 && cup.data.ties.every((t) => t.home?.name && t.away?.name), "every tie has two named clubs");
    ok(cup.data.myBye || cup.data.ties[0].mine, "the manager's tie comes first (or a bye)");
    renders(cup.data, s, "cupDraw");
    // Old mail without a payload is rebuilt from the cup
    const old = { ...cup, data: undefined };
    const rebuilt = MR.dataForMail(old, s);
    ok(!rebuilt || rebuilt.kind === "cupDraw", "old cup-draw mail rebuilds from state (when that round is current)");
  }

  console.log("== season close: awards, objectives, review");
  let ended = false;
  for (let g = 0; !ended && g < 60; g++) ({ s, ended } = h.playWeek(s));
  s = await h.nextSeason(s);
  const awards = s.mailbox.find((m) => m.type === "award");
  ok(awards?.data?.kind === "awards" && Object.keys(awards.data.awards).length >= 3, "awards mail has podiums");
  ok(Object.values(awards?.data?.awards || {}).every((l) => l.length <= 3 && l.every((e) => e.name && e.teamName)), "podiums are top three with clubs");
  if (awards) renders(awards.data, s, "awards");
  const rebuiltAwards = MR.dataForMail({ ...awards, data: undefined }, s);
  ok(rebuiltAwards?.kind === "awards", "old awards mail rebuilds from awardsHistory");
  const obj = s.mailbox.find((m) => m.type === "objective");
  if (obj) {
    ok(obj.data?.kind === "objectives" && obj.data.items.length >= 1, "objectives payload");
    renders(obj.data, s, "objectives");
  }
  const review = s.mailbox.find((m) => /^mail_season_/.test(m.id));
  ok(review?.data?.kind === "seasonReview" && review.data.position >= 1, "season review payload");
  if (review) renders(review.data, s, "seasonReview");
  const newIntake = s.mailbox.find((m) => m.data?.kind === "academyIntake" && m.season === s.currentSeason);
  if (newIntake) renders(newIntake.data, s, "academyIntake (new season)");

  console.log("== loan views");
  const me = s.teams.find((t) => t.id === s.playerTeam);
  const other = s.teams.find((t) => t.id !== s.playerTeam);
  const p = me.players[me.players.length - 1];
  const offer = { id: "o1", teamId: other.id, teamName: other.name, teamColor: other.teamColor, teamLogoUrl: other.teamLogoUrl, length: "season", fee: 250000, wageShare: 0.75, status: "pending" };
  renders({ kind: "loanOffer", playerId: p.id, player: MR.playerSnap(p), offers: [offer] }, s, "loanOffer");
  renders({ kind: "loanOut", playerId: p.id, player: MR.playerSnap(p), offer, until: "the end of the season" }, s, "loanOut");
  renders({ kind: "loanReturn", playerId: p.id, player: MR.playerSnap(p), from: MR.teamSnap(other), apps: 4, goals: 1, assists: 0 }, s, "loanReturn");
  renders({ kind: "loanListing", playerId: p.id, player: MR.playerSnap(p), offers: [{ ...offer, status: "lapsed" }], windowWeeks: 3 }, s, "loanListing");
  { const K = h.req("src/utils/kits.js"); const kk = K.teamKits(me); const nk = K.seasonKits(me, 2); renders({ kind: "newKits", season: 2, changes: ["home", "away", "keeper"].map((slot) => ({ slot, before: kk[slot], after: nk[slot], was: K.describeKit(kk[slot]), now: K.describeKit(nk[slot]) })) }, s, "newKits"); }
  {
    // The league's youth intakes (aiYouth.js), laid out like the academy intake
    const kids = other.players.slice(0, 3);
    const players = kids.map((k) => ({ id: k.id, name: k.name, position: k.position, age: 17, overall: k.overall, potential: (k.potential || k.overall) + 10, teamId: other.id, teamName: other.name, teamColor: other.teamColor, teamLogo: other.teamLogoUrl }));
    renders({ kind: "aiYouth", season: 2, band: "top", count: 3, released: 2, freed: 1, players, clubs: [{ teamId: other.id, teamName: other.name, teamColor: other.teamColor, teamLogo: other.teamLogoUrl, players: players.map(({ id, name, position, age, overall }) => ({ id, name, position, age, overall })) }] }, s, "aiYouth");
    // An older mail (no ratings, no clubs list) still renders
    renders({ kind: "aiYouth", season: 2, count: 1, players: [{ id: "x1", name: "Old Mail", position: "MID", age: 17, teamId: other.id, teamName: other.name }] }, s, "aiYouth (old save)");
    ok(/case "aiYouth":\s*return <AiYouthIntake/.test(require("fs").readFileSync(require("path").join(h.root, "src/components/MailDetail.js"), "utf8")), "aiYouth mails use the academy-intake layout");
  }
  renders({ kind: "transfer", direction: "out", player: MR.playerSnap(p), fee: 5e6, from: MR.teamSnap(me), to: MR.teamSnap(other) }, s, "transfer");
  renders({ kind: "injury", playerId: p.id, player: MR.playerSnap(p), injuryType: "Ankle sprain", severity: "moderate", gamesOut: 3 }, s, "injury");
  renders({ kind: "suspension", playerId: p.id, player: MR.playerSnap(p), games: 2, reason: "Red card" }, s, "suspension");
  renders({ kind: "badge", playerId: p.id, name: p.name, badgeName: "Sharpshooter", level: "gold", boost: 2, statBoost: "shooting" }, s, "badge");
  renders({ kind: "cupFinal", cup: "FA Cup", winner: MR.teamSnap(me), runnerUp: MR.teamSnap(other), score: "2-1", mine: true }, s, "cupFinal");
  renders({ kind: "fixtureList", comp: "Champions League", title: "LEAGUE PHASE", rows: [{ label: "MD1", week: 3, home: true, opp: MR.teamSnap(other) }] }, s, "fixtureList");
  renders({ kind: "euroTable", comp: "Champions League", position: 10, verdict: "into the knockout play-offs", rows: [{ pos: 1, team: MR.teamSnap(other), w: 6, d: 1, l: 1, pts: 19 }, { pos: 10, team: MR.teamSnap(me), w: 4, d: 2, l: 2, pts: 14, mine: true }] }, s, "euroTable");
  renders({ kind: "gate", attendance: 30000, capacity: 40000, fill: 0.75, gate: 900000, sponsors: 20000, staffing: 10000, turnedAway: 0, reasons: [{ label: "Form", value: 1200 }] }, s, "gate");
  renders({ kind: "leagueMove", move: "promoted", league: "Premier League", incoming: [MR.teamSnap(other)], outgoing: [] }, s, "leagueMove");
  renders({ kind: "prospect", player: { id: "x", name: "Young Lad", position: "MID", age: 15, overall: 40, potential: 72, talent: 4, workEthic: 3 } }, s, "prospect");
  // Every mail in the inbox renders (payload or type context)
  for (const m of s.mailbox) {
    const d = MR.dataForMail(m, s);
    try {
      if (d && MD.MAIL_DATA_KINDS.has(d.kind)) render(React.createElement(MD.MailDataView, { data: d, state: s, dispatch: () => {}, nav: () => {} }));
      else render(React.createElement(MD.MailTypeContext, { mail: m, state: s, nav: () => {} }));
    } catch (e) {
      ok(false, `inbox mail ${m.id} (${m.type}/${d?.kind}) threw: ${e.message}`);
    }
  }

  console.log("== mail settings: muting, essentials, toasts");
  let t = await h.career("Premier League", "Tottenham");
  ok(MS.getMailSettings(t).toasts === "all" && !Object.keys(MS.getMailSettings(t).muted).length, "defaults: everything on");
  t = gs.gameReducer(t, { type: MS.settingsActions.UPDATE_MAIL_SETTINGS, payload: { toasts: "important", muted: { match: true, training: true, totw: true } } });
  ok(MS.getMailSettings(t).toasts === "important" && MS.getMailSettings(t).muted.match, "settings stored");
  // Count arrivals, not the inbox size: three-week-old mail is auto-deleted
  const before = new Set(t.mailbox.map((m) => m.id));
  for (let i = 0; i < 4; i++) t = h.playWeek(t).s;
  ok(!t.mailbox.some((m) => ["match", "training", "totw"].includes(m.type)), "muted categories never reach the inbox");
  ok(t.mailbox.some((m) => !before.has(m.id)), "other mail still arrives");
  const blocking = { id: "mail_must_x", type: "training", requiresReply: true, choices: [{ label: "OK" }] };
  ok(MS.isMailDelivered(blocking, MS.getMailSettings(t)), "mail needing a reply is never muted");
  ok(MS.isMailDelivered({ id: "x", type: "loan", data: { kind: "loanOffer" } }, { muted: { transfer: true } }), "loan offers are never muted");
  ok(!MS.isMailDelivered({ id: "x", type: "loan", data: { kind: "loanOut" } }, { muted: { transfer: true } }), "other loan mail can be muted");
  ok(MS.shouldToast(blocking, { toasts: "important" }) && !MS.shouldToast({ type: "match" }, { toasts: "important" }), "important-only toasts");
  ok(!MS.shouldToast(blocking, { toasts: "off" }), "toasts off");
  ok(MS.getMailSettings({ settings: { mail: { toasts: false } } }).toasts === "off", "boolean toasts setting is understood");
  const ADD = gs.gameReducer(t, { type: A.ADD_MAIL, payload: { id: "m_test", subject: "Training", body: "x", type: "training", week: 1, season: 1 } });
  ok(!ADD.mailbox.some((m) => m.id === "m_test"), "ADD_MAIL of a muted type is dropped");
  t = gs.gameReducer(t, { type: MS.settingsActions.UPDATE_MAIL_SETTINGS, payload: { muted: { training: false } } });
  ok(!MS.getMailSettings(t).muted.training && MS.getMailSettings(t).muted.match, "un-muting one category keeps the rest");
  const loaded = gs.gameReducer(gs.initialGameState, { type: A.LOAD_GAME, payload: { ...t, settings: undefined } });
  ok(MS.getMailSettings(loaded).toasts === "all", "old save without settings: defaults");
  ok(MS.mailCategory({ id: "mail_season_3_1", type: "general" }) === "season", "season review files under Season");

  console.log(fails ? `FAILS: ${fails}` : "all mail-data checks passed");
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { console.log(e.stack); process.exitCode = 2; });
