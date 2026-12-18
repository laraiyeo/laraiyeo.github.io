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
 *
 * Wages: a player asks for at least what he earns and at least the going
 * rate in his league for his level (median wage of league players within a
 * couple of points of his overall), a little more when he's young and
 * improving or one of the best in the squad. An unhappy player (morale < 35)
 * refuses to talk. Older saves have no `contractTalk` field: read safely.
 */
import { getSeasonLength } from "./weekFlow";
import { FREE_AGENT_CAP, RETIRED_IDS_CAP } from "./retirement";

export const CONTRACT_MAIL_WEEKS_LEFT = 8;
export const MIN_SQUAD = 18;
export const MIN_KEEPERS = 2;
export const MAX_CONTRACT = 6;
export const REFUSE_MORALE = 35;
export const RENEW_CONTRACT = "RENEW_CONTRACT";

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

/** Renew one of the manager's players (terms default to what he asks). */
export function renewContract(state, playerId, { years, wage } = {}) {
  const team = myTeam(state);
  const p = team?.players.find((x) => sid(x.id) === sid(playerId));
  if (!p || p.isLoan || p.retiring) return state;
  const t = renewalTerms(state, p, team);
  if (!t.willing) return state;
  const y = clamp(Math.round(years || t.years), 1, MAX_CONTRACT - 1);
  // Deals only ever get longer; a player with years left doesn't take a pay cut to extend
  const contract = Math.min(MAX_CONTRACT, Math.max(yearsLeft(p), 1 + y));
  if (contract <= yearsLeft(p)) return state;
  const newWage = Math.max(Number(wage) || 0, t.wage);
  return withPlayer(state, team.id, p.id, (x) => ({ ...x, contract, wage: newWage, contractTalk: { season: state.currentSeason, outcome: "renewed", week: state.currentWeek } }));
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
