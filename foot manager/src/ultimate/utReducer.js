/**
 * utReducer.js — pure Ultimate Team state reducer (no storage / DB imports,
 * so it can be exercised from node tests).
 */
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
} from "./utCore";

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
  return next;
}

export function reducer(state, action) {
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
        coins: 20000,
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
      };
    }
    case "RESET":
      return null;
    case "ROLL_DAY":
      return { ...state, daily: makeDailies(action.key) };
    case "SPEND":
      return { ...state, coins: state.coins - action.amount };
    case "ADD_COINS":
      return { ...state, coins: state.coins + action.amount };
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
      const cards = { ...state.cards };
      action.cards.forEach((c) => (cards[c.uid] = c));
      const best = [...action.cards, state.stats.best].filter(Boolean).sort((a, b) => cardRating(b) - cardRating(a))[0];
      let next = { ...state, cards, stats: { ...state.stats, packs: state.stats.packs + (action.fromPack ? 1 : 0), best: best ? { name: best.name, ovr: cardRating(best) } : null } };
      if (action.fromPack) next = bumpDaily(next, "packs");
      return next;
    }
    case "SELL": {
      const cards = { ...state.cards };
      let coins = 0;
      (action.uids || []).forEach((u) => {
        if (!cards[u]) return;
        coins += action.market ? Math.round(action.prices?.[u] || 0) : quickSellValue(cards[u]);
        delete cards[u];
      });
      return { ...state, cards, coins: state.coins + coins, squad: cleanSquad(state.squad, cards) };
    }
    case "SET_SQUAD":
      return { ...state, squad: cleanSquad(action.squad, state.cards) };
    case "UPGRADE": {
      const c = state.cards[action.uid];
      if (!c || c.level >= MAX_LEVEL) return state;
      const cost = upgradeCost(c);
      if (state.coins < cost) return state;
      return bumpDaily({ ...state, coins: state.coins - cost, cards: { ...state.cards, [c.uid]: { ...c, level: c.level + 1 } } }, "upgrades");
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
        coins: state.coins + (action.reward.coins || 0),
        unopened: action.reward.pack ? [...state.unopened, action.reward.pack] : state.unopened,
      };
      return bumpDaily(next, "sbc");
    }
    case "MARKET":
      return { ...state, market: action.market };
    case "MARKET_REFRESH": {
      const info = marketRefreshInfo(state);
      if (state.coins < info.cost) return state;
      return {
        ...state,
        coins: state.coins - info.cost,
        market: action.market,
        marketRefresh: { period: info.period, count: info.used + 1 },
      };
    }
    case "MARKET_BUY": {
      const l = state.market?.listings?.[action.index];
      if (!l || state.coins < l.price) return state;
      const listings = state.market.listings.filter((_, i) => i !== action.index);
      return { ...state, coins: state.coins - l.price, cards: { ...state.cards, [l.card.uid]: l.card }, market: { ...state.market, listings } };
    }
    case "CLAIM_DAILY": {
      const o = state.daily.list[action.index];
      if (!o || o.claimed || o.progress < o.target) return state;
      return { ...state, coins: state.coins + o.reward, daily: { ...state.daily, list: state.daily.list.map((x, i) => (i === action.index ? { ...x, claimed: true } : x)) } };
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
      const league = recordLeagueRound(base.league, gf, ga);
      const pos = standings(league).find((r) => r.user)?.pos || 0;
      let next = {
        ...base,
        coins: base.coins + reward,
        season: s,
        league,
        stats: { ...base.stats, matches: base.stats.matches + 1, wins: base.stats.wins + (res === "w" ? 1 : 0), goals: base.stats.goals + gf },
        lastResult: { gf, ga, res, opponent: action.opponent, reward, division: base.division, round: league.round, position: pos },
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
          coins: next.coins + bonus,
          unopened: [...next.unopened, pack],
          division: newDivision,
          season: emptySeason(),
          league: makeLeague(newDivision, (league.seed * 31 + 17 + next.stats.matches) >>> 0),
          history: [{ ...s, ...summary, at: Date.now() }, ...base.history].slice(0, 30),
          seasonEnd: { ...summary, table: table.map(({ id, name, color, user, p, w, d, l, gf: f, ga: a, gd, pts, pos: ps }) => ({ id, name, color, user, p, w, d, l, gf: f, ga: a, gd, pts, pos: ps })) },
        };
      }
      return next;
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
      return state;
  }
}
