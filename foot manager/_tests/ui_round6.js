// UI round 6: loan-return mail reports OVR / badge progress, market keepers
// show goalkeeper attributes (same rows and bands as the player screen), and
// static layout checks: league-select filter spacing, stand-editor tabs,
// Team Management quick-link labels.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

// react-native / icons / UI stubs so MailDetail can be called in node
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

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

// Expand an element tree (plain function components) and collect its text.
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
  texts(props?.extra, out, depth + 1);
  return out;
}

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const L = h.req("src/utils/loans.js");
  const React = require("react");
  React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];
  const MD = h.req("src/components/MailDetail.js");
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

  // ── Loan out → back: the mail says how he got on ──
  {
    let s = await h.career("Premier League", "Tottenham");
    const p = [...mine(s).players].sort((a, b) => a.overall - b.overall).find((x) => L.loanSuitors(s, x).length) || mine(s).players[0];
    // Known badges going out: silver Accuracy
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: t.players.map((x) => (x.id === p.id ? { ...x, badges: { ACCURACY: "Silver" } } : x)) } : t)) };
    s = gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } });
    const borrower = s.teams.find((t) => t.id !== s.playerTeam && !t.guest);
    const offer = { id: "lo_test", teamId: borrower.id, teamName: borrower.name, teamColor: "", teamLogoUrl: "", length: "season", endWeek: null, weeks: 30, fee: 100000, wageShare: 1, abs: 0, status: "pending" };
    s = { ...s, loanedPlayers: s.loanedPlayers.map((l) => (String(l.playerId) === String(p.id) ? { ...l, offers: [offer] } : l)) };
    s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: "lo_test", accept: true } });
    const away = L.loanedOut(s).find((x) => x.player.id === p.id);
    ok(!!away, "player out on loan");
    ok(away?.player.loanOut.startOverall === p.overall, "loan record keeps his OVR at the start");
    ok(away?.player.loanOut.startBadges?.ACCURACY === "silver", "loan record keeps his badges (normalised)");

    const bump = (st, fn) => ({ ...st, teams: st.teams.map((t) => (t.id === borrower.id ? { ...t, players: t.players.map((x) => (x.id === p.id ? fn(x) : x)) } : t)) });
    // He improved: +3 OVR, a new bronze Power badge, Accuracy silver → gold
    let up = bump(s, (x) => ({ ...x, overall: p.overall + 3, badges: { ACCURACY: "gold", POWER: "bronze" } }));
    up = L.endLoans(up, { seasonEnd: true });
    const mail = up.mailbox.find((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id);
    ok(!!mail, "back-from-loan mail sent");
    const pr = mail?.data?.progress;
    ok(pr && pr.ovrFrom === p.overall && pr.ovrTo === p.overall + 3 && pr.ovrChange === 3, `progress: ${pr?.ovrFrom} → ${pr?.ovrTo} (+${pr?.ovrChange})`);
    ok(/\+3\)/.test(mail?.body || "") && mail.body.includes(`${p.overall} → ${p.overall + 3} OVR`), "mail body: OVR before → after (+3)");
    const power = pr?.badges?.find((b) => b.id === "POWER");
    const acc = pr?.badges?.find((b) => b.id === "ACCURACY");
    ok(power && !power.upgraded && power.to === "bronze" && power.name === "Power", "new badge: Power (bronze)");
    ok(acc && acc.upgraded && acc.from === "silver" && acc.to === "gold", "upgraded badge: Accuracy silver → gold");
    ok(/New badge: Power \(Bronze\)/.test(mail.body) && /Upgraded: Accuracy \(Silver → Gold\)/.test(mail.body), "mail body names the new and upgraded badges with tier names");
    ok(mine(up).players.some((x) => x.id === p.id && !x.loanOut), "he is back in the squad");
    // Rich view shows it
    const view = texts(React.createElement(MD.MailDataView, { data: mail.data, state: up, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(view.includes("#mail-loan-progress") && view.includes("PROGRESS ON LOAN"), "MailDetail: progress block rendered");
    ok(view.includes("+3 OVR") && /Silver → Gold/.test(view) && /New · Bronze/.test(view), "MailDetail: +3 OVR and badge tiers shown");

    // Went backwards, no badges
    let down = bump(s, (x) => ({ ...x, overall: p.overall - 2, badges: { ACCURACY: "silver" } }));
    down = L.endLoans(down, { seasonEnd: true });
    const m2 = down.mailbox.find((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id);
    ok(m2?.data.progress.ovrChange === -2 && m2.data.progress.badges.length === 0, "decline: -2, no badge progress");
    ok(/dropped/.test(m2.body) && /No new badges/.test(m2.body), "mail body: overall dropped, no new badges");

    // Unchanged
    let same = L.endLoans(s, { seasonEnd: true });
    const m3 = same.mailbox.find((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id);
    ok(m3?.data.progress.ovrChange === 0 && /unchanged at/.test(m3.body), "no change: 'unchanged at N OVR'");
    const v3 = texts(React.createElement(MD.MailDataView, { data: m3.data, state: same, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(v3.includes("No change"), "MailDetail: 'No change' chip");

    // Old save: loan agreed before the snapshot existed → OVR from the listing, badges left out
    let old = bump(s, (x) => {
      const { startOverall, startBadges, ...lo } = x.loanOut;
      return { ...x, overall: p.overall + 1, loanOut: lo };
    });
    old = L.endLoans(old, { seasonEnd: true });
    const m4 = old.mailbox.find((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id);
    ok(m4?.data.progress?.ovrChange === 1 && m4.data.progress.badges === null, "old save: OVR change from the listing, badges unknown (omitted)");
    ok(!/badge/i.test(m4.body), "old save: body says nothing about badges");
    // No listing either: no comparison at all, mail still fine
    let older = bump({ ...s, loanedPlayers: [] }, (x) => {
      const { startOverall, startBadges, ...lo } = x.loanOut;
      return { ...x, loanOut: lo };
    });
    older = L.endLoans(older, { seasonEnd: true });
    const m5 = older.mailbox.find((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id);
    ok(m5 && m5.data.progress == null && !/OVR/.test(m5.body), "no snapshot at all: plain return mail");
    const v5 = texts(React.createElement(MD.MailDataView, { data: m5.data, state: older, dispatch: () => {}, nav: () => {} })).join(" ");
    ok(!v5.includes("#mail-loan-progress"), "MailDetail: no progress block without a snapshot");
  }

  // ── Market keepers: goalkeeper attributes, same keys as the player screen ──
  {
    const CS = h.req("src/utils/careerStats.js");
    const gk = { id: "gk1", name: "Keeper", position: "GK", overall: 80, pace: 50, passing: 60, detailedAttrs: { goalkeeping_diving: 82, goalkeeping_handling: 79, goalkeeping_kicking: 70, goalkeeping_reflexes: 84, goalkeeping_positioning: 80, movement_acceleration: 50, movement_sprint_speed: 52 } };
    const st = { id: "st1", name: "Striker", position: "ST", overall: 80, pace: 85, shooting: 82, passing: 70, defending: 30, dribbling: 80, physical: 75 };
    const face = CS.faceAttributes(gk);
    const pscreen = CS.goalkeeperAttributes(gk, null);
    ok(face.map((a) => a.k).join() === pscreen.map((a) => a.k).join() && face.map((a) => a.k).join() === "DIV,HAN,KIC,REF,SPD,POS", `keeper face stats = player-screen GK keys (${face.map((a) => a.k).join(",")})`);
    ok(face.every((a, i) => a.v === pscreen[i].v), "keeper values identical to the player screen's");
    ok(face.map((a) => a.key).join() === "div,han,kic,ref,spd,pos", "keeper band seeds match the player screen (lower-case codes)");
    ok(CS.faceAttributes(st).map((a) => a.key).join() === "pace,shooting,passing,defending,dribbling,physical", "outfield stats unchanged");
    ok(CS.faceAttributes(st)[0].v === 85, "outfield values are the player's fields");
    const S = h.req("src/utils/scouting.js");
    const state = { playerTeam: "me", teams: [], staff: {}, facilities: {} };
    const a = S.scoutedValue(gk, state, face[0].v, face[0].key);
    ok(a && a.label && a.lo <= face[0].v + 20, `keeper attributes are scouted ranges in the market (${a.label})`);

    const ts = src("src/screens/TransferScreen.js");
    ok(!/FACE_STATS/.test(ts) && (ts.match(/faceStats\((player|p)\)\.map/g) || []).length === 2, "TransferScreen: both market cards use faceStats (keeper-aware)");
    ok(/faceAttributes/.test(ts) && /scoutedValue\(player, state, value, statKey\)/.test(ts), "TransferScreen: keeper values banded with scoutedValue (same seed as PlayerScreen)");
    const ps = src("src/screens/PlayerScreen.js");
    ok(/faceAttributes\(player, boosts\)/.test(ps) && /scoutedValue\(player, state, a\.v, a\.key\)/.test(ps), "PlayerScreen uses the same faceAttributes rows/seeds");
  }

  // ── Static layout checks ──
  {
    const ls = src("src/screens/LeagueSelectScreen.js");
    const sortRow = ls.match(/sortRow: \{[^}]*\}/)?.[0] || "";
    const mt = Number(sortRow.match(/marginTop: (\d+)/)?.[1] || 0);
    ok(mt >= 10, `league select: filter chips sit ${mt}px below the selected-country banner`);

    const se = src("src/components/ground/StandEditor.js");
    const tabs = se.match(/\btabs: \{[^}]*\}/)?.[0] || "";
    ok(/paddingBottom: \d+/.test(tabs) && /flexShrink: 0/.test(tabs), "stand editor: tab row has bottom padding and never shrinks");
    const tab = se.match(/\btab: \{[^}]*\}/)?.[0] || "";
    ok(/minHeight: \d+/.test(tab) && /borderWidth: 1/.test(tab), "stand editor: tabs have a fixed min height and a constant border (no jump when active)");
    ok(/styles\.tabText[^>]*numberOfLines=\{1\}/.test(se), "stand editor: tab labels stay on one line");

    const ib = src("src/components/InsightBits.js");
    ok(/s\.quickText\} numberOfLines=\{2\} adjustsFontSizeToFit/.test(ib), "quick links: labels wrap to 2 lines / shrink to fit");
    const qt = ib.match(/quickText: \{[^}]*\}/)?.[0] || "";
    const qb = ib.match(/quickBtn: \{[^}]*\}/)?.[0] || "";
    ok(/flexShrink: 1/.test(qt) && /textAlign: "center"/.test(qt), "quick links: label can shrink and is centred");
    ok(/flexDirection: "column"/.test(qb) && /paddingHorizontal: \d+/.test(qb), "quick links: icon above label, inner horizontal padding");
  }

  console.log(fails ? `ui_round6: ${fails} failure(s)` : "ui_round6: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => {
  console.log(err.stack);
  process.exitCode = 2;
});
