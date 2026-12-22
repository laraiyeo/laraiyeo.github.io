/**
 * contracts.js — players' deals run out.
 *
 * `player.contract` = seasons left on his deal, the current one included
 * (1 = it ends this summer). Contracts tick down a year at every rollover
 * (aging.tickContracts); before this module nothing happened at 0, so a
 * squad slowly filled with players "in the last year of their deal" forever.
 *
 *   • Eight weeks before the end of the season the manager gets a must-reply
 *     mail listing his players whose deals end this summer, with what each
 *     asks to stay (wage, years) — or that he won't sign. He renews the key
 *     players, everyone willing, or lets them all go.
 *   • One player can be renewed at any time from the squad (RENEW_CONTRACT).
 *   • At the season close (seasonClose.seasonEndPlayers, before contracts
 *     tick) a player who was told about it and not renewed leaves on a free:
 *     he joins the free-agent pool (retirement.js) and the market. The squad
 *     never drops below MIN_SQUAD / two keepers: those sign a one-year deal.
 *     Players never warned (an old save, a club taken over late in the
 *     season) sign a one-year extension instead of walking out unannounced.
 *   • AI clubs renew automatically (one to four years by age).
 *   • With an assistant manager the manager can hand renewals over
 *     (settings.assistantContracts): there is no eight-week mail; two weeks
 *     before the end of the season the assistant renews the players worth
 *     keeping, best players and modest wages first (a good assistant talks
 *     the asks down a little), skips the rest and sends an important mail
 *     naming who he renewed and who he skipped, so the manager can still
 *     renew the skipped ones or let them go.
 *
 * Wages: a player asks for at least what he earns and at least the going
 * rate in his league for his level (median wage of league players within a
 * couple of points of his overall), a little more when he's young and
 * improving or one of the best in the squad. An unhappy player (morale < 35)
 * refuses to talk. Older saves have no `contractTalk` field: read safely.
 */
import { getSeasonLength } from "./weekFlow";
import { FREE_AGENT_CAP, RETIRED_IDS_CAP } from "./retirement";
import { staffMember } from "./staffRelativity";

export const CONTRACT_MAIL_WEEKS_LEFT = 8;
export const MIN_SQUAD = 18;
export const MIN_KEEPERS = 2;
export const MAX_CONTRACT = 6;
export const REFUSE_MORALE = 35;
export const RENEW_CONTRACT = "RENEW_CONTRACT";
export const SET_ASSISTANT_CONTRACTS = "SET_ASSISTANT_CONTRACTS";
/** Weeks before the end of the season the assistant does the renewals. */
export const ASSISTANT_RENEW_WEEKS_LEFT = 2;

const sid = (x) => String(x);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const myTeam = (s) => (s?.teams || []).find((t) => t.id === s.playerTeam);
const yearsLeft = (p) => (Number.isFinite(Number(p?.contract)) ? Number(p.contract) : 3);
/** Last year of his deal (or already run out on an old save). */
export const isExpiring = (p) => !!p && !p.isLoan && yearsLeft(p) <= 1;

/** Seasons a player of this age signs for. */
export function contractYearsFor(age) {
  const a = Number(age) || 25;
  return a >= 33 ? 1 : a >= 30 ? 2 : a >= 24 ? 3 : 4;
}

/** The going weekly wage in the manager's league for a player of this level. */
export function marketWage(state, player) {
  const ovr = Number(player?.overall) || 60;
  const pool = (state?.teams || []).filter((t) => !t.guest).flatMap((t) => t.players || []);
  for (const width of [2, 4, 7]) {
    const w = pool.filter((p) => p && sid(p.id) !== sid(player?.id) && Math.abs((p.overall || 0) - ovr) <= width && p.wage > 0).map((p) => p.wage).sort((a, b) => a - b);
    if (w.length >= 5) return w[Math.floor(w.length / 2)];
  }
  return player?.wage || 0;
}

/**
 * What he asks to stay: { wage, years, willing, reason, raise }.
 * `team` defaults to the manager's club (for "one of the best in the squad").
 */
export function renewalTerms(state, player, team = myTeam(state)) {
  const age = Number(player?.age) || 25;
  const years = contractYearsFor(age);
  const cur = Math.max(0, Number(player?.wage) || 0);
  const market = marketWage(state, player);
  const best = [...(team?.players || [])].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 5).some((p) => sid(p.id) === sid(player?.id));
  const rising = age <= 23 && (player?.potential || 0) - (player?.overall || 0) >= 5;
  const raise = 1.05 + (best ? 0.1 : 0) + (rising ? 0.1 : 0) - (age >= 33 ? 0.1 : 0);
  const wage = Math.max(500, Math.round((Math.max(cur, market) * raise) / 100) * 100);
  const morale = player?.morale ?? 70;
  const willing = !(morale < REFUSE_MORALE);
  return { wage, years, willing, reason: willing ? "" : "He's unhappy and wants to leave", raise: cur > 0 ? wage / cur : null };
}

const withPlayer = (s, teamId, playerId, fn) => ({
  ...s,
  teams: s.teams.map((t) => (t.id !== teamId ? t : { ...t, players: t.players.map((p) => (sid(p.id) === sid(playerId) ? fn(p) : p)) })),
});

/** Renew one of the manager's players (terms default to what he asks; `negotiated` lets the wage sit below his ask, never below what he earns). */
export function renewContract(state, playerId, { years, wage, negotiated = false } = {}) {
  const team = myTeam(state);
  const p = team?.players.find((x) => sid(x.id) === sid(playerId));
  if (!p || p.isLoan || p.retiring) return state;
  const t = renewalTerms(state, p, team);
  if (!t.willing) return state;
  const y = clamp(Math.round(years || t.years), 1, MAX_CONTRACT - 1);
  // Deals only ever get longer; a player with years left doesn't take a pay cut to extend
  const contract = Math.min(MAX_CONTRACT, Math.max(yearsLeft(p), 1 + y));
  if (contract <= yearsLeft(p)) return state;
  const newWage = negotiated ? Math.max(Number(wage) || 0, Number(p.wage) || 0, 500) : Math.max(Number(wage) || 0, t.wage);
  return withPlayer(state, team.id, p.id, (x) => ({ ...x, contract, wage: newWage, contractTalk: { season: state.currentSeason, outcome: "renewed", week: state.currentWeek, ...(negotiated ? { by: "assistant" } : {}) } }));
}

/** The players a "key players" renewal keeps: the best 18 and the promising young. */
export function keyPlayerIds(team) {
  const ps = (team?.players || []).filter((p) => !p.isLoan);
  const top = new Set([...ps].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, MIN_SQUAD).map((p) => sid(p.id)));
  ps.filter((p) => (p.age || 30) <= 21 && (p.potential || 0) >= (p.overall || 0) + 6).forEach((p) => top.add(sid(p.id)));
  // Keepers: always the best two
  ps.filter((p) => p.position === "GK").sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, MIN_KEEPERS).forEach((p) => top.add(sid(p.id)));
  return top;
}

const money = (n) => `$${n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}K`}`;

// ── The assistant manager handles renewals ──────────────────────────────────

/** The club's assistant manager (null when the chair is empty). */
export const contractAssistant = (state) => staffMember(state, "assistantManager");

/** Has the manager handed renewals to his assistant (and is there one)? */
export const assistantHandlesContracts = (state) => !!state?.settings?.assistantContracts && !!contractAssistant(state);

/** SET_ASSISTANT_CONTRACTS: { on } */
export function setAssistantContracts(state, on) {
  return { ...state, settings: { ...(state.settings || {}), assistantContracts: !!on } };
}

// 1-5 stars from a 40-99 rating (clubSystems.staffStars, without importing it here)
const starsOf = (m) => {
  const r = Number(m?.rating) || 0;
  return r >= 90 ? 5 : r >= 80 ? 4 : r >= 70 ? 3 : r >= 58 ? 2 : r > 0 ? 1 : 0;
};

/**
 * The assistant's call on each expiring deal: { renew, wage, reason }.
 * Best players and modest asks first; fringe players, ageing squad men and
 * big raises for players outside the first team are skipped.
 */
export function assistantVerdicts(state, team = myTeam(state)) {
  const a = contractAssistant(state);
  const stars = starsOf(a);
  const own = (team?.players || []).filter((p) => !p.isLoan);
  const byOvr = [...own].sort((x, y) => (y.overall || 0) - (x.overall || 0));
  const rank = new Map(byOvr.map((p, i) => [sid(p.id), i]));
  const wages = own.map((p) => p.wage || 0).filter((w) => w > 0).sort((x, y) => x - y);
  const median = wages.length ? wages[Math.floor(wages.length / 2)] : 0;
  const keys = keyPlayerIds(team);
  return own
    .filter((p) => isExpiring(p) && !p.retiring)
    .sort((x, y) => (y.overall || 0) - (x.overall || 0))
    .map((p) => {
      const t = renewalTerms(state, p, team);
      const r = rank.get(sid(p.id)) ?? 99;
      const cur = p.wage || 0;
      // A better assistant talks the ask down (never below what he earns now)
      const talked = Math.max(cur, Math.round((t.wage * (1 - stars * 0.015)) / 100) * 100);
      const raise = cur > 0 ? talked / cur : 1;
      const young = (p.age || 30) <= 21 && (p.potential || 0) >= (p.overall || 0) + 6;
      const row = { id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, wage: cur, ask: t.wage, deal: talked, years: t.years, willing: t.willing, key: keys.has(sid(p.id)) };
      if (!t.willing) return { ...row, renew: false, reason: t.reason };
      if (r < 3) return { ...row, renew: true, reason: "One of the best in the squad" };
      if (r < 11 && raise <= 1.45) return { ...row, renew: true, reason: "First-team player on a fair raise" };
      if (r < 11) return { ...row, renew: false, reason: `Asks a ${Math.round((raise - 1) * 100)}% raise` };
      if (young) return { ...row, renew: talked <= Math.max(median * 1.3, cur * 1.4), reason: talked <= Math.max(median * 1.3, cur * 1.4) ? "Young and improving" : "Asks too much for a prospect" };
      if (keys.has(sid(p.id)) && (p.age || 30) <= 31 && talked <= median * 1.2) return { ...row, renew: true, reason: "Squad player on a modest wage" };
      if ((p.age || 30) >= 32) return { ...row, renew: false, reason: "Getting on and not a regular" };
      return { ...row, renew: false, reason: talked > median * 1.2 ? "Too dear for a squad player" : "Not needed: a fringe player" };
    });
}

/**
 * Two weeks before the end: the assistant renews who he'd keep and writes to
 * the manager about everyone, the skipped players with a choice. Every
 * expiring player is told (contractTalk.warned) so the skipped ones leave on
 * a free unless the manager renews them.
 */
export function assistantRenewals(state) {
  const team = myTeam(state);
  const a = contractAssistant(state);
  if (!team || !a) return state;
  const season = state.currentSeason;
  const verdicts = assistantVerdicts(state, team);
  let s = { ...state, contractsMailSeason: season };
  if (!verdicts.length) return s;
  const ids = new Set(verdicts.map((v) => sid(v.id)));
  s = { ...s, teams: s.teams.map((t) => (t.id !== team.id ? t : { ...t, players: t.players.map((p) => (ids.has(sid(p.id)) ? { ...p, contractTalk: { season, warned: true } } : p)) })) };
  const renewed = [];
  const skipped = [];
  for (const v of verdicts) {
    if (v.renew) {
      const before = s;
      s = renewContract(s, v.id, { years: v.years, wage: v.deal, negotiated: true });
      if (s !== before) {
        renewed.push(v);
        continue;
      }
    }
    skipped.push(v.renew ? { ...v, renew: false, reason: "Couldn't agree terms" } : v);
  }
  const first = (a.name || "Your assistant").split(" ")[0];
  const line = (v) => `${v.name} (${v.position}, ${v.age}, ${v.overall} OVR)`;
  const renewedTxt = renewed.length
    ? `Renewed:\n${renewed.map((v) => `${line(v)}: ${money(v.deal)}/wk for ${v.years} year${v.years > 1 ? "s" : ""}${v.deal < v.ask ? ` (asked ${money(v.ask)})` : ""}`).join("\n")}`
    : "I didn't renew anyone.";
  const skippedTxt = skipped.length
    ? `\n\nSkipped, they leave on a free this summer unless you renew them:\n${skipped.map((v) => `${line(v)}: ${v.willing ? `asks ${money(v.ask)}/wk for ${v.years} year${v.years > 1 ? "s" : ""}` : "won't sign"} · ${v.reason.toLowerCase()}`).join("\n")}`
    : "";
  const extra = skipped.filter((v) => v.willing).reduce((n, v) => n + Math.max(0, v.ask - v.wage), 0);
  const willingSkipped = skipped.filter((v) => v.willing).length;
  const mail = {
    id: `mail_contracts_${season}`,
    subject: skipped.length ? `${first} renewed ${renewed.length}, skipped ${skipped.length}: your call` : `${first} renewed ${renewed.length} contract${renewed.length === 1 ? "" : "s"}`,
    // The players themselves are cards in the mail (MailDetail ContractsReport); the full list stays in Details
    body: `Boss, as agreed I've handled the contracts ending this summer, keeping the best players and the wage bill down. ${renewed.length ? `I renewed ${renewed.length}` : "I didn't renew anyone"}${skipped.length ? `; ${skipped.length} I left for you — they go on a free unless you renew them` : ""}.\n\n${renewedTxt}${skippedTxt}\n\n${a.name}, Assistant Manager`,
    summary: `${renewed.length ? `I renewed ${renewed.length}` : "I didn't renew anyone"}${skipped.length ? `; ${skipped.length} I left for you — they go on a free unless you renew them` : ""}.`,
    type: "transfer",
    read: false,
    week: state.currentWeek,
    season,
    timestamp: Date.now(),
    link: { screen: "TeamManagement", params: { tab: "contracts" } },
    data: { kind: "contracts", by: "assistant", assistant: a.name, essential: true, season, players: skipped, renewed },
  };
  if (willingSkipped) {
    mail.requiresReply = true;
    mail.choices = [
      { label: "Renew the players he skipped", hint: `${willingSkipped} new deal${willingSkipped === 1 ? "" : "s"} · wages +${money(extra)}/wk`, primary: true, effect: { renew: "all" } },
      { label: "Let them go", hint: "They leave on a free in the summer", effect: { renew: "none" } },
    ];
  }
  return { ...s, mailbox: [mail, ...(s.mailbox || [])].slice(0, 200) };
}

/**
 * ADVANCE_WEEK: eight weeks before the end, the contracts mail (once a season).
 */
export function contractsWeek(state) {
  const team = myTeam(state);
  if (!team) return state;
  const season = state.currentSeason;
  const sL = getSeasonLength(state);
  if ((state.currentWeek || 1) < sL - CONTRACT_MAIL_WEEKS_LEFT) return state;
  if ((state.contractsMailSeason ?? 0) >= season) return state;
  // Handed to the assistant: no mail now, he renews two weeks before the end
  if (assistantHandlesContracts(state)) {
    if ((state.currentWeek || 1) < sL - ASSISTANT_RENEW_WEEKS_LEFT) return state;
    return assistantRenewals(state);
  }
  // One decision at a time: wait while another must-reply mail is open (the
  // window is several weeks; the last two weeks it goes out regardless)
  const blocked = (state.mailbox || []).some((m) => m.requiresReply && !m.answered && m.season === season);
  if (blocked && (state.currentWeek || 1) < sL - 2) return state;
  const expiring = team.players.filter((p) => isExpiring(p) && !p.retiring);
  let s = { ...state, contractsMailSeason: season };
  if (!expiring.length) return s;
  const keys = keyPlayerIds(team);
  const rows = expiring
    .sort((a, b) => (b.overall || 0) - (a.overall || 0))
    .map((p) => {
      const t = renewalTerms(state, p, team);
      return { id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, wage: p.wage || 0, ask: t.wage, years: t.years, willing: t.willing, reason: t.reason, key: keys.has(sid(p.id)) };
    });
  const ids = new Set(rows.map((r) => sid(r.id)));
  s = { ...s, teams: s.teams.map((t) => (t.id !== team.id ? t : { ...t, players: t.players.map((p) => (ids.has(sid(p.id)) ? { ...p, contractTalk: { season, warned: true } } : p)) })) };
  const line = (r) => `${r.name} (${r.position}, ${r.age}, ${r.overall} OVR): ${r.willing ? `asks ${money(r.ask)}/wk for ${r.years} year${r.years > 1 ? "s" : ""} (now ${money(r.wage)})` : r.reason.toLowerCase()}${r.key ? " · key player" : ""}`;
  const keyN = rows.filter((r) => r.key && r.willing).length;
  const willingN = rows.filter((r) => r.willing).length;
  const extra = (list) => list.reduce((a, r) => a + Math.max(0, r.ask - r.wage), 0);
  const mail = {
    id: `mail_contracts_${season}`,
    subject: `${rows.length} contract${rows.length > 1 ? "s" : ""} end this summer`,
    summary: "These deals run out at the end of the season. Anyone you don't renew leaves on a free transfer.",
    body: `These deals run out at the end of the season. Anyone you don't renew leaves on a free transfer.\n\n${rows.map(line).join("\n")}\n\nYou can also renew players one at a time from the squad's contracts tab.`,
    type: "transfer",
    read: false,
    requiresReply: true,
    week: state.currentWeek,
    season,
    timestamp: Date.now(),
    link: { screen: "TeamManagement", params: { tab: "contracts" } },
    data: { kind: "contracts", season, players: rows },
    choices: [
      { label: "Renew the key players", hint: `${keyN} new deal${keyN === 1 ? "" : "s"} · wages +${money(extra(rows.filter((r) => r.key && r.willing)))}/wk`, primary: true, effect: { renew: "key" } },
      { label: "Renew everyone who's willing", hint: `${willingN} new deal${willingN === 1 ? "" : "s"} · wages +${money(extra(rows.filter((r) => r.willing)))}/wk`, effect: { renew: "all" } },
      { label: "Let them all go", hint: "They leave on a free in the summer", effect: { renew: "none" } },
    ],
  };
  return { ...s, mailbox: [mail, ...(s.mailbox || [])].slice(0, 200) };
}

/** The contracts mail's answer (clubReducer.answerMail): returns { state, lines }. */
export function applyRenewChoice(state, mail, mode) {
  const rows = mail?.data?.kind === "contracts" ? mail.data.players || [] : [];
  if (!mode || mode === "none" || !rows.length) return { state, lines: mode === "none" ? ["Their deals will run out"] : [] };
  let s = state;
  const done = [];
  const refused = [];
  for (const r of rows) {
    if (mode === "key" && !r.key) continue;
    const before = s;
    s = renewContract(s, r.id, { years: r.years, wage: r.ask });
    if (s !== before) done.push(r.name);
    else if (!r.willing) refused.push(r.name);
  }
  const lines = [];
  if (done.length) lines.push(`Renewed: ${done.join(", ")}`);
  if (refused.length) lines.push(`Wouldn't sign: ${refused.join(", ")}`);
  return { state: s, lines };
}

/**
 * Season close, before contracts tick: who leaves on a free, who signs on.
 * Returns the new state (free agents, mail, AI renewals).
 */
export function expireContracts(state) {
  const season = state.currentSeason;
  const leavers = [];
  const kept = [];
  const teams = (state.teams || []).map((t) => {
    if (t.guest) return t;
    if (t.id !== state.playerTeam) {
      // AI clubs keep their players on new deals (retirees go anyway)
      if (!(t.players || []).some((p) => isExpiring(p) && !p.retiring)) return t;
      return { ...t, players: t.players.map((p) => (isExpiring(p) && !p.retiring ? { ...p, contract: 1 + contractYearsFor(p.age) } : p)) };
    }
    const own = (t.players || []).filter((p) => !p.isLoan);
    let going = own.filter((p) => isExpiring(p) && !p.retiring && p.contractTalk?.season === season && p.contractTalk?.warned);
    const staying = own.length - going.length - own.filter((p) => p.retiring).length;
    // Never leave the squad unplayable: the best of the leavers stay a year
    let need = Math.max(0, MIN_SQUAD - staying);
    const gkLeft = own.filter((p) => p.position === "GK" && !p.retiring && !going.includes(p)).length;
    let needGk = Math.max(0, MIN_KEEPERS - gkLeft);
    const holdOn = new Set();
    for (const p of [...going].sort((a, b) => (b.overall || 0) - (a.overall || 0))) {
      if (p.position === "GK" && needGk > 0) { holdOn.add(p); needGk--; need = Math.max(0, need - 1); }
    }
    for (const p of [...going].sort((a, b) => (b.overall || 0) - (a.overall || 0))) {
      if (need > 0 && !holdOn.has(p)) { holdOn.add(p); need--; }
    }
    going = going.filter((p) => !holdOn.has(p));
    const goneIds = new Set(going.map((p) => sid(p.id)));
    leavers.push(...going.map((p) => ({ p, from: t })));
    kept.push(...holdOn);
    const players = t.players
      .filter((p) => !goneIds.has(sid(p.id)))
      .map((p) => {
        if (p.isLoan || !isExpiring(p) || p.retiring) return p;
        // Not warned (old save / new club) or needed to field a side: one more year
        return { ...p, contract: 2, contractTalk: { season, outcome: holdOn.has(p) ? "kept" : "extended" } };
      });
    const next = { ...t, players };
    ["captain", "viceCaptain", "penaltyTaker", "freeKickTaker", "cornerTaker"].forEach((k) => {
      if (t[k] != null && goneIds.has(sid(t[k]))) next[k] = null;
    });
    if (t.savedLineup && goneIds.size) {
      const lu = t.savedLineup;
      next.savedLineup = {
        ...lu,
        ...(Array.isArray(lu.slots) ? { slots: lu.slots.map((x) => (x && goneIds.has(sid(x.playerId)) ? { ...x, playerId: null } : x)) } : {}),
        ...(Array.isArray(lu.substitutes) ? { substitutes: lu.substitutes.filter((id) => !goneIds.has(sid(id))) } : {}),
      };
    }
    return next;
  });
  if (!leavers.length && !kept.length) return { ...state, teams };
  const free = leavers.map(({ p, from }) => ({
    ...p,
    teamId: null,
    // What he'd sign for if someone takes him on
    contract: contractYearsFor(p.age),
    released: { season, from: from.name || from.displayName || null, fromId: from.id },
    teamHistory: (p.teamHistory || []).map((h, i, a) => (i === a.length - 1 && !h.endSeason ? { ...h, endSeason: season, endWeek: state.currentWeek } : h)),
  }));
  const parts = [];
  if (leavers.length) parts.push(`Left on a free transfer:\n${leavers.map(({ p }) => `${p.name} (${p.position}, ${p.age}, ${p.overall} OVR)`).join("\n")}\n\nThey're free agents now: you can still sign them from the transfer market.`);
  if (kept.length) parts.push(`${kept.map((p) => p.name).join(", ")} signed one-year deal${kept.length > 1 ? "s" : ""}: the squad would have been too thin without ${kept.length > 1 ? "them" : "him"}.`);
  const mail = {
    id: `mail_contracts_out_${season}`,
    subject: leavers.length ? `${leavers.length} player${leavers.length > 1 ? "s" : ""} left on a free` : "Contracts: one-year deals",
    body: parts.join("\n\n"),
    type: "transfer",
    read: false,
    week: 1,
    season: season + 1,
    timestamp: Date.now(),
    data: { kind: "contractsOut", players: leavers.map(({ p }) => ({ id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall })) },
  };
  return {
    ...state,
    teams,
    freeAgents: [...free, ...(Array.isArray(state.freeAgents) ? state.freeAgents : [])].slice(0, FREE_AGENT_CAP),
    // The database-built market stops listing them at their old club (TransferScreen)
    retiredIds: [...free.map((p) => sid(p.id)), ...(Array.isArray(state.retiredIds) ? state.retiredIds : [])].slice(0, RETIRED_IDS_CAP),
    mailbox: [mail, ...(state.mailbox || [])],
    transferHistory: [
      ...(state.transferHistory || []),
      ...leavers.map(({ p, from }) => ({ type: "OUT", playerName: p.name, playerId: p.id, position: p.position, overall: p.overall, age: p.age, amount: 0, free: true, week: state.currentWeek, season, timestamp: Date.now(), fromTeam: from.name, fromTeamId: from.id, toTeam: "Free Agent", toTeamId: null })),
    ],
  };
}
