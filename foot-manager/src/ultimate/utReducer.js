/**
 * utReducer.js — pure Ultimate Team state reducer (no storage / DB imports,
 * so it can be exercised from node tests).
 */
import { applyIdentity } from "./utIdentity";
import {
  autoSquad,
  makeDailies,
  todayKey,
  SEASON_GAMES,
  upgradeCost,
  MAX_LEVEL,
  quickSellValue,
  cardRating,
  FREE_PACK_ID,
  makeLeague,
  recordLeagueRound,
  standings,
  seasonOutcome,
  seasonReward,
  careerSeasonPrize,
  marketRefreshInfo,
  processTransferList,
  TRANSFER_SLOTS,
  placeCards,
  fillFromPile,
  unassignedCards,
  canAddCards,
  combineProblem,
} from "./utCore";
import { myPlayerReducer, myPlayerAfterRivals, migrateMyPlayer, guardMyPlayerAction } from "./utCareer";
import { ladderReducer } from "./utLadder";
import { modesReducer, evoAfterMatch, xpFor, addXp, EVO_BY_ID } from "./utModes";

// Two currencies. Bux (state.bux) belong to the club: every match, objective,
// challenge and sale pays them, and training, evolutions, the market and extra
// entries cost them. Coins (state.coins) are the app's one balance, earned in
// careers or bought: here they only buy packs.
export const STARTER_BUX = 20000;
/** ids: rewards and purchases already paid in; credited: what they came to. */
export const emptyWallet = () => ({ ids: [], credited: 0 });
export const emptySeason = () => ({ games: 0, pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });

function cleanSquad(squad, cards) {
  return {
    ...squad,
    xi: squad.xi.map((u) => (u && cards[u] ? u : null)),
    bench: squad.bench.filter((u) => cards[u]),
  };
}

function bumpDaily(state, type, n = 1) {
  if (!state.daily) return state;
  return {
    ...state,
    daily: { ...state.daily, list: state.daily.list.map((o) => (o.type === type && !o.claimed ? { ...o, progress: Math.min(o.target, o.progress + n) } : o)) },
  };
}

/** Bring older saves up to date (league standings, market refresh counter). */
export function migrate(state) {
  if (!state?.created) return state;
  let next = state;
  if (!next.league || !next.league.rounds || next.league.division !== next.division) {
    // The old points-target season can't be mapped onto a table, so a fresh league starts
    next = { ...next, league: makeLeague(next.division, (Date.now() ^ (next.stats?.matches || 0) * 97) >>> 0), season: emptySeason() };
  }
  if (!next.marketRefresh) next = { ...next, marketRefresh: { period: marketRefreshInfo(next).period, count: next.market ? 1 : 0 } };
  if (!Array.isArray(next.transferList)) next = { ...next, transferList: [] };
  if (!Array.isArray(next.saleLog)) next = { ...next, saleLog: [] };
  if (!Array.isArray(next.form)) next = { ...next, form: [] };
  // Older saves only kept the best pull's name: find the card in the club if it's still there
  const best = next.stats?.best;
  if (best && !best.card && best.card !== false) {
    const match = Object.values(next.cards || {}).find((c) => c && (c.name === best.name || c.realName === best.name) && c.ovr <= (best.ovr || 0));
    next = { ...next, stats: { ...next.stats, best: { ...best, card: match ? { ...match, level: 0 } : false } } };
  }
  // Clubs from when Ultimate Team still ran on coins: they start on bux like a
  // new club, and the coins they had stay coins
  if (!Number.isFinite(next.bux)) {
    const w = next.wallet || emptyWallet(), L = next.ladder;
    next = { ...next, bux: STARTER_BUX, wallet: { ...w, credited: Math.max(w.credited || 0, next.coins || 0) } };
    if (L?.totals) next.ladder = { ...L, totals: { ...L.totals, bux: L.totals.coins || 0 }, log: (L.log || []).map((l) => ({ ...l, bux: l.coins || 0 })), last: L.last?.reward ? { ...L.last, reward: { ...L.last.reward, bux: L.last.reward.coins || 0 } } : L.last };
  }
  // Evolved before the card kept what it cost
  const old = Object.values(next.cards || {}).filter((c) => c?.evos?.length && c.evoOvr == null);
  if (old.length) {
    const sum = (c, k) => c.evos.reduce((n, id) => n + (EVO_BY_ID[id]?.[k] || 0), 0);
    next = { ...next, cards: { ...next.cards, ...Object.fromEntries(old.map((c) => [c.uid, { ...c, evoOvr: sum(c, "ovr"), evoSpent: sum(c, "cost") }])) } };
  }
  return migrateMyPlayer(next);
}

/** The season track runs alongside: anything that changed the club earns its XP (utModes.js). */
export function reducer(state, action) {
  const next = reduce(state, action);
  const xp = next !== state && state?.created && next?.created ? xpFor(action) : 0;
  return xp ? addXp(next, xp, action.month) : next;
}

function reduce(state, actionIn) {
  // My Player can't be sold, listed, trained, merged, combined or used in SBCs
  const action = guardMyPlayerAction(state, actionIn);
  if (!action) return state;
  switch (action.type) {
    case "LOAD":
      return migrate(action.payload);
    case "CREATE": {
      const cards = {};
      action.starter.forEach((c) => (cards[c.uid] = c));
      const seed = action.seed ?? Date.now();
      return {
        created: true,
        version: 2,
        clubName: action.clubName || "My Ultimate XI",
        bux: STARTER_BUX,
        // Whatever was waiting in the wallet: career rewards, coins bought
        coins: state?.coins || 0,
        wallet: state?.wallet || emptyWallet(),
        cards,
        squad: autoSquad(cards, "4-3-3"),
        division: 10,
        season: emptySeason(),
        league: makeLeague(10, seed),
        history: [],
        lastFreePack: null,
        daily: makeDailies(todayKey()),
        sbcDone: {},
        market: null,
        marketRefresh: { period: 0, count: 0 },
        unopened: ["premium_gold"],
        stats: { packs: 0, matches: 0, wins: 0, goals: 0, best: null },
        transferList: [],
        saleLog: [],
        form: [],
      };
    }
    // Name, shirt colour, crest (ClubIdentity.js)
    case "IDENTITY":
      return applyIdentity(state, action);
    case "RESET": {
      // The club and its bux go; the coins are the app's, and stay
      const w = state?.wallet;
      return w || state?.coins > 0 ? { created: false, coins: state.coins || 0, wallet: w || emptyWallet() } : null;
    }
    // Coins from outside Ultimate Team (career rewards, the store): each id once.
    // They wait in the wallet when there is no Ultimate Team club yet.
    case "CREDIT": {
      const base = state || { created: false, coins: 0, wallet: emptyWallet() };
      const w = base.wallet || emptyWallet();
      const seen = new Set(w.ids);
      let sum = 0;
      const ids = [];
      (action.items || []).forEach((x) => {
        const amount = Math.round(x?.coins || 0);
        if (!x?.id || !(amount > 0) || seen.has(x.id)) return;
        seen.add(x.id);
        ids.push(x.id);
        sum += amount;
      });
      // Pro's weekly coins: when they were paid is kept with the coins themselves (utils/proCoins.js)
      const pro = action.proAt ? { proAt: action.proAt } : null;
      if (!ids.length) return pro ? { ...base, wallet: { ...w, ...pro } } : state;
      return { ...base, coins: (base.coins || 0) + sum, wallet: { ...w, ...pro, ids: [...w.ids, ...ids].slice(-3000), credited: (w.credited || 0) + sum } };
    }
    // A country, a nation or a save slot opened with coins (utils/unlocks.js): paid and opened in one step
    case "UNLOCK": {
      const w = state?.wallet || emptyWallet();
      if (!state || !action.key || w.unlocks?.[action.key] || !(action.price > 0) || (state.coins || 0) < action.price) return state;
      return { ...state, coins: state.coins - action.price, wallet: { ...w, unlocks: { ...w.unlocks, [action.key]: action.at || 1 } } };
    }
    case "ROLL_DAY":
      return { ...state, daily: makeDailies(action.key) };
    case "SPEND":
      return !state || state.coins < action.amount ? state : { ...state, coins: state.coins - action.amount };
    case "TAKE_PACK": {
      const i = state.unopened.indexOf(action.packId);
      if (i < 0) return state;
      const unopened = [...state.unopened];
      unopened.splice(i, 1);
      return { ...state, unopened };
    }
    case "GIVE_PACK":
      return { ...state, unopened: [...state.unopened, action.packId] };
    case "CLAIM_FREE":
      return { ...state, lastFreePack: todayKey(), unopened: [...state.unopened, FREE_PACK_ID] };
    case "ADD_CARDS": {
      // Club cap (CLUB_LIMIT): whatever doesn't fit waits in the unassigned pile
      const { cards, unassigned } = placeCards(state, action.cards);
      // Best pull keeps a snapshot of the whole card so the home tab can show it
      const prev = state.stats.best;
      const top = action.cards.filter(Boolean).sort((a, b) => cardRating(b) - cardRating(a))[0];
      const best = top && (!prev || cardRating(top) > (prev.ovr || 0)) ? { name: top.name, ovr: cardRating(top), card: { ...top }, at: Date.now() } : prev || null;
      let next = { ...state, cards, unassigned, stats: { ...state.stats, packs: state.stats.packs + (action.fromPack ? 1 : 0), best } };
      if (action.fromPack) next = bumpDaily(next, "packs");
      return next;
    }
    case "SELL": {
      // Quick sell from the club or from the unassigned pile
      const cards = { ...state.cards };
      const pile = unassignedCards(state);
      const gone = new Set();
      let bux = 0;
      (action.uids || []).forEach((u) => {
        const c = cards[u] || (!gone.has(u) && pile.find((p) => p.uid === u));
        if (!c) return;
        // Always the quick-sell value: market sales go through the transfer list (LIST_CARD)
        bux += quickSellValue(c);
        delete cards[u];
        gone.add(u);
      });
      const next = { ...state, cards, bux: state.bux + bux, squad: cleanSquad(state.squad, cards) };
      if (pile.length || Array.isArray(state.unassigned)) next.unassigned = pile.filter((p) => !gone.has(p.uid));
      return next;
    }
    case "PACK_DONE": {
      // Pack summary closed: quick sell the marked cards, then move waiting cards in while there's room
      const sold = reducer(state, { type: "SELL", uids: action.sell || [] });
      return fillFromPile(sold);
    }
    case "CLAIM_UNASSIGNED":
      // Move waiting cards into the club (the chosen ones, else best first) while there's room
      return fillFromPile(state, action.uids || null);
    case "COMBINE": {
      // 3 club cards (not in the XI/bench) → the new card built by combineResult
      if (!action.card || combineProblem(state, action.uids)) return state;
      const cards = { ...state.cards };
      action.uids.forEach((u) => delete cards[u]);
      cards[action.card.uid] = action.card;
      return { ...state, cards, squad: cleanSquad(state.squad, cards), stats: { ...state.stats, combines: (state.stats.combines || 0) + 1 } };
    }
    case "LIST_CARD": {
      // Put a card on the transfer list: it leaves the club (or the unassigned pile) until it sells or expires
      const pile = unassignedCards(state);
      const fromPile = !state.cards[action.uid] && pile.find((p) => p.uid === action.uid);
      const c = state.cards[action.uid] || fromPile;
      const list = state.transferList || [];
      if (!c || c.untradeable || list.length >= TRANSFER_SLOTS || !(action.price > 0)) return state;
      if (state.squad.xi.includes(c.uid) || state.squad.bench.includes(c.uid)) return state;
      const cards = { ...state.cards };
      delete cards[c.uid];
      const next = { ...state, cards, transferList: [...list, { card: c, price: Math.round(action.price), listedAt: state.stats.matches || 0 }] };
      if (fromPile) next.unassigned = pile.filter((p) => p.uid !== c.uid);
      return next;
    }
    case "UNLIST_CARD": {
      // Taking a card off the list needs a free club slot
      const list = state.transferList || [];
      const l = list.find((x) => x.card?.uid === action.uid);
      if (!l || !canAddCards(state, 1)) return state;
      return { ...state, cards: { ...state.cards, [l.card.uid]: l.card }, transferList: list.filter((x) => x !== l) };
    }
    case "SET_SQUAD":
      return { ...state, squad: cleanSquad(action.squad, state.cards) };
    case "UPGRADE": {
      const c = state.cards[action.uid];
      if (!c || c.level >= MAX_LEVEL) return state;
      const cost = upgradeCost(c);
      if (state.bux < cost) return state;
      return bumpDaily({ ...state, bux: state.bux - cost, cards: { ...state.cards, [c.uid]: { ...c, level: c.level + 1 } } }, "upgrades");
    }
    case "MERGE": {
      const c = state.cards[action.uid];
      const d = state.cards[action.dupUid];
      if (!c || !d || c.pid !== d.pid || c.level >= MAX_LEVEL) return state;
      const cards = { ...state.cards, [c.uid]: { ...c, level: Math.min(MAX_LEVEL, c.level + 1 + Math.floor((d.level || 0) / 2)) } };
      delete cards[d.uid];
      return bumpDaily({ ...state, cards, squad: cleanSquad(state.squad, cards) }, "upgrades");
    }
    case "SBC_DONE": {
      const cards = { ...state.cards };
      action.uids.forEach((u) => delete cards[u]);
      const next = {
        ...state,
        cards,
        squad: cleanSquad(state.squad, cards),
        sbcDone: { ...state.sbcDone, [action.id]: (state.sbcDone[action.id] || 0) + 1 },
        bux: state.bux + (action.reward.bux || 0),
        unopened: action.reward.pack ? [...state.unopened, action.reward.pack] : state.unopened,
      };
      return bumpDaily(next, "sbc");
    }
    case "MARKET":
      return { ...state, market: action.market };
    case "MARKET_REFRESH": {
      // First stock of a new club: free, and doesn't use up the free refresh
      if (action.first) return state.market ? state : { ...state, market: action.market };
      const info = marketRefreshInfo(state);
      if (state.bux < info.cost) return state;
      return {
        ...state,
        bux: state.bux - info.cost,
        market: action.market,
        marketRefresh: { period: info.period, count: info.used + 1 },
      };
    }
    case "MARKET_BUY": {
      const l = state.market?.listings?.[action.index];
      // Club cap: no buying while the club is full or overflow is still waiting
      if (!l || state.bux < l.price || !canAddCards(state, 1)) return state;
      const listings = state.market.listings.filter((_, i) => i !== action.index);
      return { ...state, bux: state.bux - l.price, cards: { ...state.cards, [l.card.uid]: l.card }, market: { ...state.market, listings } };
    }
    case "CLAIM_DAILY": {
      const o = state.daily.list[action.index];
      if (!o || o.claimed || o.progress < o.target) return state;
      return { ...state, bux: state.bux + o.reward, daily: { ...state.daily, list: state.daily.list.map((x, i) => (i === action.index ? { ...x, claimed: true } : x)) } };
    }
    case "MATCH_RESULT": {
      const { gf, ga, reward } = action;
      const base = migrate(state);
      const res = gf > ga ? "w" : gf === ga ? "d" : "l";
      const s = { ...base.season };
      s.games++;
      s[res]++;
      s.pts += res === "w" ? 3 : res === "d" ? 1 : 0;
      s.gf += gf;
      s.ga += ga;
      const prevPos = standings(base.league).find((r) => r.user)?.pos || 0;
      const league = recordLeagueRound(base.league, gf, ga);
      const pos = standings(league).find((r) => r.user)?.pos || 0;
      const matches = base.stats.matches + 1;
      // Transfer list: buyers are checked after every match
      const tl = processTransferList(base.transferList || [], matches);
      // Unsold cards come back to the club; if it filled up meanwhile they wait in the unassigned pile
      const back = tl.expired.length ? placeCards(base, tl.expired) : { cards: base.cards, unassigned: base.unassigned };
      const sales =
        tl.sold.length || tl.expired.length
          ? { sold: tl.sold.map((x) => ({ name: x.card.name, ovr: cardRating(x.card), price: x.price, net: x.net })), expired: tl.expired.map((c) => c.name) }
          : null;
      const saleLog = sales
        ? [
            ...tl.sold.map((x) => ({ kind: "sold", name: x.card.name, ovr: cardRating(x.card), price: x.price, net: x.net, match: matches })),
            ...tl.expired.map((c) => ({ kind: "expired", name: c.name, ovr: cardRating(c), match: matches })),
            ...(base.saleLog || []),
          ].slice(0, 15)
        : base.saleLog || [];
      const formEntry = { res, gf, ga, opponent: action.opponent, color: action.opponentColor || null, division: base.division, round: league.round, at: Date.now() };
      let next = {
        ...base,
        cards: back.cards,
        ...(back.unassigned ? { unassigned: back.unassigned } : null),
        bux: base.bux + reward + tl.bux,
        season: s,
        league,
        transferList: tl.list,
        saleLog,
        form: [formEntry, ...(base.form || [])].slice(0, 10),
        stats: { ...base.stats, matches, wins: base.stats.wins + (res === "w" ? 1 : 0), goals: base.stats.goals + gf },
        lastResult: {
          gf,
          ga,
          res,
          opponent: action.opponent,
          opponentColor: action.opponentColor || null,
          reward,
          breakdown: action.breakdown || null,
          goals: Array.isArray(action.goals) ? action.goals.slice(0, 20) : [],
          motm: action.motm || null,
          stats: action.stats || null,
          division: base.division,
          round: league.round,
          position: pos,
          prevPosition: prevPos,
          pts: s.pts,
          sales,
          at: Date.now(),
        },
      };
      next = bumpDaily(next, "matches");
      if (res === "w") next = bumpDaily(next, "wins");
      if (gf) next = bumpDaily(next, "goals", gf);
      if (ga === 0) next = bumpDaily(next, "cleansheets");
      if (league.round >= SEASON_GAMES) {
        const div = base.division;
        const table = standings(league, base.clubName);
        const { outcome, newDivision } = seasonOutcome(pos, div);
        const { bonus, pack } = seasonReward(pos, div);
        // A top-3 / promotion finish also pays the career club (credited when a career is loaded)
        const prize = careerSeasonPrize(pos, div);
        const careerReward = prize
          ? { id: `utc_${league.seed}_${div}_${pos}_${next.stats.matches}`, division: div, position: pos, outcome, share: prize.share, clubName: base.clubName, at: Date.now() }
          : null;
        const summary = { division: div, newDivision, outcome, bonus, pack, pts: s.pts, position: pos, careerReward: !!careerReward };
        next = {
          ...next,
          pendingCareerRewards: careerReward ? [...(base.pendingCareerRewards || []), careerReward].slice(-10) : base.pendingCareerRewards || [],
          bux: next.bux + bonus,
          unopened: [...next.unopened, pack],
          division: newDivision,
          season: emptySeason(),
          league: makeLeague(newDivision, (league.seed * 31 + 17 + next.stats.matches) >>> 0),
          history: [{ ...s, ...summary, at: Date.now() }, ...base.history].slice(0, 30),
          seasonEnd: { ...summary, table: table.map(({ id, name, color, user, p, w, d, l, gf: f, ga: a, gd, pts, pos: ps }) => ({ id, name, color, user, p, w, d, l, gf: f, ga: a, gd, pts, pos: ps })) },
        };
      }
      // My Player: appearance + goals/assists, and stars + a trophy for a top-3 finish
      const finished = league.round >= SEASON_GAMES;
      next = evoAfterMatch(next, { gf, ga, goals: action.goals, appeared: action.appeared, xi: base.squad?.xi });
      return myPlayerAfterRivals(next, { goals: action.goals, appeared: action.appeared, xi: base.squad?.xi, motm: action.motm, seasonFinish: finished ? { position: pos, division: base.division, outcome: seasonOutcome(pos, base.division).outcome } : null });
    }
    case "CAREER_REWARDS_PAID": {
      const ids = new Set(action.ids || []);
      const left = (state.pendingCareerRewards || []).filter((r) => !ids.has(r.id));
      const paid = action.paid || {};
      const seasonEnd = state.seasonEnd && paid.amount ? { ...state.seasonEnd, careerPaid: paid } : state.seasonEnd;
      return { ...state, pendingCareerRewards: left, seasonEnd };
    }
    case "ACK_SEASON":
      return { ...state, seasonEnd: null };
    default:
      // UT modes (utLadder.js / utCareer.js / utModes.js): LADDER_*, MYPLAYER_*, CUP_*, DRAFT_*, PENS_*, EVO_*, TRACK_*
      return modesReducer(myPlayerReducer(ladderReducer(state, action), action), action);
  }
}
