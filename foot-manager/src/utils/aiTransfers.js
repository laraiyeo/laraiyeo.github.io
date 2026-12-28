// AI Transfer Logic
// AI clubs fill the gaps in their squads and strengthen weak spots, within
// their budget and wage scale, while a transfer window is open (by the
// calendar, see aiTransferWindow). processAITransfers has the rules.
import { seasonStart } from "./schedule";

/**
 * The window AI clubs trade in during `week` of `season`, by the date of the
 * week's Saturday (schedule.js): "summer" from the start of the season to
 * deadline day (1 September), "january" from 1 January to 3 February; null
 * otherwise. (The manager himself may deal all season — the game has no
 * window for him; only the AI clubs keep to these dates.)
 */
export function aiTransferWindow(week, season = 1) {
  const start = seasonStart(season);
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (Math.max(1, week || 1) - 1) * 7, 12);
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 7 || (m === 8 && day <= 1)) return "summer";
  if (m === 0 || (m === 1 && day <= 3)) return "january";
  return null;
}

/**
 * How many deals a club does in one window, by its level (top-11 average):
 * the big clubs are busiest. January is a quieter window.
 */
export const AI_WINDOW_DEALS = { summer: [5, 4, 3], january: [2, 2, 1] };
/** Share of its budget a club will spend in one window. */
export const AI_WINDOW_SPEND = { summer: 0.45, january: 0.25 };
/**
 * The board's kitty when a window opens, as a share of the squad's value (the
 * AI clubs' books only move with their deals, so their income is modelled
 * here): the budget is topped up to it, never cut. A big club can afford a
 * player at its level; a small one shops lower down.
 */
export const AI_KITTY_SHARE = { summer: 0.15, january: 0.05 };
export const squadValue = (players) => (players || []).reduce((a, p) => a + (p.isLoan || p.loan ? 0 : p.value || 0), 0);

/** Squad size past which a signing lets the line's weakest surplus player go. */
export const AI_SIGNING_CAP = 30;
/** A released player good enough for the free-agent pool. */
const FREE_POOL_MIN_OVR = 58;
const FREE_POOL_CAP = 80;

const POS4 = ["GK", "DEF", "MID", "FWD"];
const posOf = (p) => (POS4.includes(p?.position) ? p.position : "MID");
// Players a club can't sell on: loanees (theirs or the manager's) and anyone already moved this season
const tradeable = (p, season) => p && !p.isHero && !p.isLoan && !p.loan && !p.loanOut && !p.loanedOut && p.lastTransferSeason !== season && !p.retiring && !freshIntake(p, season);
// This summer's youth intake (aiYouth.js): kept, neither sold nor cut in its first season
const freshIntake = (p, season) => p?.youthIntake?.season === season;
/** Most players an AI club carries (aiYouth.AI_SQUAD_CAP; not imported: aiYouth → … cycle). */
const AI_SQUAD_MAX = 32;
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Starters per line from a formation string ("4-2-3-1" → DEF 4, MID 5, FWD 1). */
export function formationLines(formation) {
  const parts = String(formation || "4-4-2").split("-").map((n) => parseInt(n, 10)).filter((n) => n > 0);
  if (parts.length < 2) return { GK: 1, DEF: 4, MID: 4, FWD: 2 };
  const DEF = parts[0];
  const FWD = parts[parts.length - 1];
  const MID = Math.max(0, 10 - DEF - FWD);
  return { GK: 1, DEF, MID, FWD };
}

/** Cover a club wants per line on top of its formation's starters. */
const COVER = { GK: 1, DEF: 2, MID: 2, FWD: 1 };
/** Players a club wants in a line: its starters plus cover, never under MIN_PER_POSITION. */
export const lineDepth = (team, pos) => Math.max(MIN_PER_POSITION[pos], (formationLines(team?.formation)[pos] || 0) + COVER[pos]);

/** A club's level: the average of its best eleven. */
export const squadLevel = (players) =>
  Math.round(avg([...(players || [])].filter((p) => !p.loanedOut).map((p) => p.overall || 50).sort((a, b) => b - a).slice(0, 11)) || 55);

/**
 * What a club's squad is missing, most pressing first:
 *  • "fill"    — a line short of bodies (its formation's starters plus cover,
 *                and never under MIN_PER_POSITION);
 *  • "upgrade" — a starter clearly below the team's level, by the standard of
 *                that line around the league (`norms`, lineNorms: keepers
 *                and strikers rate lower than midfielders everywhere);
 *  • "strengthen" — every other line: someone clearly better than its
 *                weakest starter, when the money allows (lowest priority).
 * Each need carries the OVR range the club looks in.
 */
export function squadNeeds(team, norms = null) {
  const players = (team?.players || []).filter((p) => !p.loanedOut);
  const level = squadLevel(players);
  const lines = formationLines(team?.formation);
  const needs = [];
  for (const pos of POS4) {
    const line = players.filter((p) => posOf(p) === pos).sort((a, b) => (b.overall || 0) - (a.overall || 0));
    const want = lineDepth(team, pos);
    if (line.length < want) {
      needs.push({ kind: "fill", pos, short: want - line.length, minOvr: level - 8, maxOvr: level + 4, weakest: line.length ? line[line.length - 1].overall || 50 : level - 8, priority: 100 + (want - line.length) * 10 });
      continue;
    }
    const starters = line.slice(0, lines[pos] || 1);
    const weakest = starters.length ? starters[starters.length - 1].overall || 50 : level - 8;
    const norm = norms?.[pos] ?? 0;
    const gap = norm - (weakest - level); // how far below the league's usual for this line
    const maxOvr = Math.max(weakest + 4, Math.min(level + 6, level + norm + 6));
    if (gap >= 2) needs.push({ kind: "upgrade", pos, weakest, minOvr: weakest + 2, maxOvr, priority: 20 + gap });
    else needs.push({ kind: "strengthen", pos, weakest, minOvr: weakest + 3, maxOvr, priority: 10 + gap });
  }
  return needs.sort((a, b) => b.priority - a.priority);
}

/**
 * The league's usual gap, per line, between a club's weakest starter there and
 * its level: { GK, DEF, MID, FWD } (negative: that line usually rates lower).
 */
export function lineNorms(teams) {
  const sums = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const t of teams || []) {
    const players = (t.players || []).filter((p) => !p.loanedOut);
    if (players.length < 11) continue;
    const level = squadLevel(players);
    const lines = formationLines(t.formation);
    for (const pos of POS4) {
      const line = players.filter((p) => posOf(p) === pos).map((p) => p.overall || 50).sort((a, b) => b - a);
      const n = lines[pos] || 1;
      if (line.length >= n) sums[pos].push(line[n - 1] - level);
    }
  }
  return Object.fromEntries(POS4.map((pos) => [pos, sums[pos].length ? Math.round(avg(sums[pos])) : 0]));
}

/** A club's wage scale: what its better players earn (0 when wages aren't known). */
const wageScale = (players) => avg([...(players || [])].map((p) => p.wage || 0).filter((w) => w > 0).sort((a, b) => b - a).slice(0, 14));

/**
 * Process AI transfers for a given week.
 * Returns { transfers, updatedTeams, freeAgents, releasedIds, signedFreeIds, releases }:
 * updatedTeams is the full teams array with immutable updates applied (the
 * caller must use it), freeAgents the pool after signings and releases.
 *
 * While a window is open each club works through its needs (squadNeeds): a
 * line short of bodies first, then a starter below the team's level. It
 * looks at the other clubs of the league and at the free agents, buys within
 * the window's share of its budget and its wage scale, and does a few deals
 * a window (more for the big clubs). A selling club keeps its minimum per
 * line (and its own depth there), and lets a starter go only to a clearly
 * bigger club, at a premium.
 * A signing that takes the squad past AI_SIGNING_CAP lets a surplus player go
 * (the line's weakest, else the most over-stocked line's), to the free agents
 * when he's good enough; a squad at the cap signs only when someone can go.
 */
export const processAITransfers = (teams, currentWeek, currentSeason, playerTeamId, opts = {}) => {
  // opts.preseason: the June / July business at the season's changeover (a
  // round where every club gets to act; it counts towards the summer window)
  const win = opts.preseason ? "summer" : aiTransferWindow(currentWeek, currentSeason);
  const freeIn = Array.isArray(opts.freeAgents) ? opts.freeAgents : [];
  // Outside the windows the AI clubs don't trade
  if (!win) return { transfers: [], updatedTeams: teams, freeAgents: freeIn, releasedIds: [], signedFreeIds: [], releases: [] };
  const rand = typeof opts.random === "function" ? opts.random : Math.random;
  const winKey = `${currentSeason}:${win}`;

  const teamMap = {};
  for (const t of teams) teamMap[t.id] = { ...t, players: [...(t.players || [])] };
  // European / cup guest squads are stand-ins for world clubs: they neither buy nor sell
  const aiTeams = Object.keys(teamMap).filter((id) => String(id) !== String(playerTeamId) && !teamMap[id].guest && !teamMap[id].tournamentSide).map((id) => teamMap[id]);
  const levels = new Map(aiTeams.map((t) => [t.id, squadLevel(t.players)]));
  const norms = lineNorms(aiTeams);
  let free = [...freeIn];
  const transfers = [];
  const releasedIds = [];
  const releases = [];
  const signedFreeIds = [];
  const moved = new Set();

  // A different order every week, so the same club doesn't always get first pick
  const order = [...aiTeams].sort(() => rand() - 0.5);
  for (const team of order) {
    if (!team.players || team.players.length < 11) continue;
    const level = levels.get(team.id) || squadLevel(team.players);
    const tier = level >= 78 ? 0 : level >= 70 ? 1 : 2;
    let book = team.aiWindow?.key === winKey ? team.aiWindow : null;
    if (!book) {
      // The window opens: the board's kitty for it
      book = { key: winKey, deals: 0, spent: 0 };
      const kitty = Math.round(squadValue(team.players) * AI_KITTY_SHARE[win]);
      if (kitty > (team.budget || 0)) team.budget = kitty;
      team.aiWindow = book;
    }
    const maxDeals = AI_WINDOW_DEALS[win][tier];
    if (book.deals >= maxDeals) continue;
    // Not every club is at it every week: the busier the club, the likelier
    if (!opts.preseason && rand() > [0.75, 0.6, 0.45][tier]) continue;
    const windowBudget = Math.max(0, (team.budget || 0) * AI_WINDOW_SPEND[win] - book.spent);
    const needs = squadNeeds(team, norms);
    if (!needs.length) continue;
    const scale = wageScale(team.players);
    let deals = book.deals;
    let spent = book.spent;
    // One or two deals this week
    const thisWeek = tier === 0 && rand() < 0.5 ? 2 : 1;
    let done = 0;
    for (const need of needs) {
      if (done >= thisWeek || deals >= maxDeals) break;
      const room = Math.max(0, windowBudget - (spent - book.spent));
      let best = null;
      const consider = (player, seller) => {
        if (!tradeable(player, currentSeason) || posOf(player) !== need.pos || moved.has(String(player.id))) return;
        const ovr = player.overall || 50;
        if (ovr < need.minOvr || ovr > need.maxOvr) return;
        if ((player.age || 25) >= 34) return;
        // Wages: within the club's scale (the stars of a richer league stay out of reach)
        if (scale > 0 && (player.wage || 0) > scale * 1.8) return;
        let fee;
        if (seller) {
          const sl = levels.get(seller.id) || squadLevel(seller.players);
          const sellerLine = seller.players.filter((p) => posOf(p) === need.pos && !p.loanedOut);
          const starter = sellerLine.sort((a, b) => (b.overall || 0) - (a.overall || 0)).indexOf(player) < (formationLines(seller.formation)[need.pos] || 1);
          // A starter only goes to a clearly bigger club (a step up for him), and never cheaply
          if (starter && level < sl + 3) return;
          fee = Math.round((player.value || 0) * (starter ? 1.25 : 0.95) * (0.92 + rand() * 0.16));
          if (fee < 50000) fee = 50000;
        } else {
          // A free agent: a signing-on fee
          fee = Math.round((player.value || 0) * 0.1);
        }
        if (fee > room || fee > (team.budget || 0)) return;
        const age = player.age || 25;
        const score =
          (ovr - need.weakest) +
          (age <= 23 ? Math.max(0, (player.potential || ovr) - ovr) * 0.25 : 0) -
          Math.max(0, age - 30) * 1.5 -
          (room > 0 ? (fee / room) * 3 : 0) +
          (seller ? 0 : 1);
        if (!best || score > best.score) best = { player, seller, fee, score };
      };
      for (const seller of aiTeams) {
        if (seller.id === team.id) continue;
        if ((seller.players || []).length <= MIN_AI_SQUAD) continue;
        // …nor below its own depth in that line (one sale mustn't start a chain of them)
        if (positionCount(seller.players, need.pos) <= lineDepth(seller, need.pos)) continue;
        for (const p of seller.players) consider(p, seller);
      }
      for (const p of free) consider(p, null);
      if (!best) continue;
      // A full squad only signs when someone can make room: the weakest of the
      // line it signs for when that line has players to spare, else of the
      // most over-stocked line (never below a line's depth)
      const surplus = (exceptId) => {
        // (not a player who has announced his retirement: he plays the season out and retires)
        const lineOf = (pos) => team.players.filter((p) => posOf(p) === pos && !p.loanedOut && !p.isLoan && !p.loan && !p.isHero && !p.retiring && !freshIntake(p, currentSeason) && p.id !== exceptId);
        // (the signing is one of the line it joins)
        const over = (pos) => lineOf(pos).length + (pos === need.pos ? 1 : 0) - lineDepth(team, pos);
        const pos = [need.pos, ...POS4.filter((x) => x !== need.pos).sort((x, y) => over(y) - over(x))].find((x) => over(x) >= 1);
        if (!pos) return null;
        return [...lineOf(pos)].sort((a, b) => (a.overall || 0) - (b.overall || 0) || (b.age || 0) - (a.age || 0))[0] || null;
      };
      if (team.players.length >= AI_SQUAD_MAX && !surplus(null)) continue;

      const { player, seller, fee } = best;
      moved.add(String(player.id));
      if (seller) {
        seller.players = seller.players.filter((p) => p.id !== player.id);
        seller.budget = (seller.budget || 0) + fee;
      } else {
        free = free.filter((p) => String(p.id) !== String(player.id));
        signedFreeIds.push(String(player.id));
      }
      const { released, ...rest } = player;
      const history = [...(player.teamHistory || [])];
      if (history.length && !history[history.length - 1].endSeason) history[history.length - 1] = { ...history[history.length - 1], endSeason: currentSeason, endWeek: currentWeek };
      history.push({ teamId: team.id, teamName: team.name || team.displayName, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", startSeason: currentSeason, startWeek: currentWeek });
      const signed = {
        ...rest,
        teamId: team.id,
        teamName: team.name || team.displayName,
        teamColor: team.teamColor || "",
        teamLogoUrl: team.teamLogoUrl || "",
        fitness: player.fitness ?? 100,
        injured: player.injured ?? 0,
        suspended: player.suspended ?? 0,
        morale: player.morale ?? 75,
        statistics: player.statistics ?? {},
        contract: seller ? player.contract : Math.max(1, player.contract || 0, 2),
        lastTransferSeason: currentSeason,
        teamHistory: history,
      };
      team.players = [...team.players, signed];
      team.budget = (team.budget || 0) - fee;
      spent += fee;
      deals++;
      done++;
      transfers.push({
        playerId: player.id,
        playerName: player.name,
        fromTeamId: seller ? seller.id : null,
        fromTeamName: seller ? seller.name || seller.displayName : "Free agent",
        toTeamId: team.id,
        toTeamName: team.name || team.displayName,
        fee,
        position: player.position,
        overall: player.overall,
        age: player.age,
        free: !seller,
        need: need.kind,
      });
      // Too many now: the line's weakest surplus player goes
      if (team.players.length > AI_SIGNING_CAP) {
        const out = surplus(signed.id);
        if (out) {
          team.players = team.players.filter((p) => p.id !== out.id);
          releasedIds.push(String(out.id));
          releases.push({ playerId: out.id, playerName: out.name, position: out.position, overall: out.overall, age: out.age, fromTeamId: team.id, fromTeamName: team.name || team.displayName });
          // The free-agent pool takes him when there's room (nobody already in it is pushed out)
          if ((out.overall || 0) >= FREE_POOL_MIN_OVR && free.length < FREE_POOL_CAP) {
            const h2 = (out.teamHistory || []).map((h, i, a) => (i === a.length - 1 && !h.endSeason ? { ...h, endSeason: currentSeason, endWeek: currentWeek } : h));
            free = [...free, { ...out, teamId: null, contract: 1, released: { season: currentSeason, from: team.name || team.displayName || null, fromId: team.id, squadCut: true }, teamHistory: h2 }];
          }
        }
      }
    }
    if (deals !== book.deals || spent !== book.spent) team.aiWindow = { key: winKey, deals, spent };
  }

  const updatedTeams = teams.map((t) => teamMap[t.id] || t);
  return { transfers, updatedTeams, freeAgents: free, releasedIds, signedFreeIds, releases };
};

/** transferHistory entries for a round of AI deals (and the squad cuts that made room). */
export function aiHistoryEntries({ transfers = [], releases = [] } = {}, season, week) {
  return [
    ...releases.map((r) => ({ type: "AI", released: true, playerName: r.playerName, playerId: r.playerId, position: r.position, overall: r.overall, age: r.age, fromTeam: r.fromTeamName, fromTeamId: r.fromTeamId, toTeam: "Released", toTeamId: null, amount: 0, season, week })),
    ...transfers.map((t) => ({ type: "AI", playerName: t.playerName, playerId: t.playerId, fromTeam: t.fromTeamName, fromTeamId: t.fromTeamId, toTeam: t.toTeamName, toTeamId: t.toTeamId, amount: t.fee, ...(t.free ? { free: true } : {}), position: t.position, overall: t.overall, age: t.age, season, week })),
  ];
}

/** Smallest squad an AI club is left with after selling to the manager. */
export const MIN_AI_SQUAD = 18;
/** Fewest players per line a club keeps (two keepers: one can be injured). */
export const MIN_PER_POSITION = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
const positionCount = (players, pos) => (players || []).filter((p) => (p.position || "MID") === pos && !p.loanedOut).length;

/**
 * A club rebuilt from the database (promoted / relegated into the manager's
 * league) may have lost players to other clubs since: its database keepers can
 * be at a rival now. Sign generated players, a little under the squad's level,
 * until every line has its minimum and the squad has MIN_AI_SQUAD players.
 * `makePlayer(position, [lo, hi])` builds them.
 */
export const fillSquadGaps = (team, { makePlayer, season = 1, week = 1 } = {}) => {
  if (!team || typeof makePlayer !== "function") return team;
  const players = [...(team.players || [])];
  const top = [...players].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 14);
  const level = top.length ? Math.round(top.reduce((a, p) => a + (p.overall || 60), 0) / top.length) : 62;
  const added = [];
  const sign = (pos) => {
    const p = makePlayer(pos, [Math.max(40, level - 8), Math.max(41, level - 2)]);
    const n = added.length;
    added.push({
      ...p,
      id: `fill_${team.id}_${season}_${week}_${n}`,
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamHistory: [{ teamId: team.id, teamName: team.name || team.displayName, teamColor: team.teamColor || "", teamLogoUrl: team.teamLogoUrl || "", startSeason: season, startWeek: week }],
    });
  };
  for (const pos of ["GK", "DEF", "MID", "FWD"]) {
    while (positionCount([...players, ...added], pos) < MIN_PER_POSITION[pos]) sign(pos);
  }
  const fill = ["DEF", "MID", "FWD", "MID"];
  while (players.length + added.length < MIN_AI_SQUAD) sign(fill[(players.length + added.length) % fill.length]);
  return added.length ? { ...team, players: [...players, ...added] } : team;
};

/**
 * The selling club after the manager signs one of its players: the player
 * leaves the squad, the club is paid the fee, and if that leaves it short it
 * promotes a generated replacement in the same position (a little weaker).
 * `replace: true` always promotes one (custom-squad picks, customSquad.js).
 * `makePlayer(position, [lo, hi])` builds the replacement.
 */
export const sellerAfterSale = (team, player, fee, { makePlayer, season, week, replace = false } = {}) => {
  const players = (team.players || []).filter((p) => String(p.id) !== String(player.id));
  if (players.length === (team.players || []).length) return team;
  let next = { ...team, players, budget: (team.budget || 0) + (fee || 0) };
  const pos = player.position || "MID";
  const short = replace || players.length < MIN_AI_SQUAD || positionCount(players, pos) < (MIN_PER_POSITION[pos] ?? 0);
  if (short && typeof makePlayer === "function") {
    const ovr = player.overall || 60;
    const fresh = makePlayer(player.position || "MID", [Math.max(40, ovr - 9), Math.max(41, ovr - 3)]);
    const history = {
      teamId: team.id,
      teamName: team.name || team.displayName,
      teamColor: team.teamColor || "",
      teamLogoUrl: team.teamLogoUrl || "",
      startSeason: season,
      startWeek: week,
    };
    next = {
      ...next,
      players: [
        ...players,
        {
          ...fresh,
          id: `rep_${player.id}_${season}_${week}`,
          teamId: team.id,
          teamName: history.teamName,
          teamColor: history.teamColor,
          teamHistory: [history],
          replacementFor: player.id,
        },
      ],
    };
  }
  return next;
};

/**
 * Old saves: before BUY_PLAYER removed a signing from the selling club, a
 * bought player could sit in two squads. Keep him at the manager's club (or the
 * first club that lists him) and drop every other copy.
 */
export function dedupeSquads(teams, keepTeamId) {
  if (!Array.isArray(teams)) return teams;
  const owner = new Map();
  const mine = teams.find((t) => t.id === keepTeamId);
  (mine?.players || []).forEach((p) => owner.set(String(p.id), keepTeamId));
  teams.forEach((t) => (t.players || []).forEach((p) => { if (!owner.has(String(p.id))) owner.set(String(p.id), t.id); }));
  let changed = false;
  const out = teams.map((t) => {
    const seen = new Set();
    const players = (t.players || []).filter((p) => {
      const id = String(p.id);
      if (owner.get(id) !== t.id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (players.length === (t.players || []).length) return t;
    changed = true;
    return { ...t, players };
  });
  return changed ? out : teams;
}
