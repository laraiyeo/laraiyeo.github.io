/**
 * coinRewards.js — coins for what the manager achieves in the career.
 *
 * Coins are the app's own balance: they buy Ultimate Team packs, open countries
 * and can be exchanged for transfer budget. Most come from the store or Pro; a
 * career adds a few for what it wins. (Ultimate Team itself pays bux, utReducer.js.)
 *
 * The career keeps a book of what it has earned:
 *   state.coinBook = {
 *     id          this career (two careers never share a reward)
 *     earned      [{ id, key, title, coins, season, week, paid }]
 *     stars       ids of 90+ players already counted (or there from the start)
 *     grads       ids of academy graduates already counted
 *     capacity    the biggest ground milestone already counted (or there from the start)
 *     spent       { season, coins }: coins exchanged for budget this season
 *   }
 * The reducer only writes the book (coinHooks). The wallet (UTContext) pays
 * every unpaid line into the shared balance and then marks it paid: a line's
 * id is paid once per device, so loading an older save can't pay it twice.
 * With developer mode on nothing here pays: what's achieved is still written
 * down, at no coins, so turning up later with it can't be paid either.
 */
import { devOn } from "./developer";
import { managerTrophies } from "./managerCareer";
import { archiveOf, resultOf } from "./headToHead";
import { academyGraduates } from "./academyInsights";
import { getStadiumCapacity } from "./clubSystems";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v) => (v == null ? "" : String(v));

export const STAR_OVR = 90;
export const GRADUATE_OVR = 80;
export const WIN_MARKS = [
  { wins: 1, coins: 250 },
  { wins: 25, coins: 500 },
  { wins: 50, coins: 1000 },
  { wins: 100, coins: 2000 },
  { wins: 250, coins: 4000 },
  { wins: 500, coins: 8000 },
];
export const CAPACITY_MARKS = [
  { seats: 20000, coins: 500 },
  { seats: 40000, coins: 1000 },
  { seats: 60000, coins: 2000 },
  { seats: 80000, coins: 4000 },
];
const COINS = {
  topTitle: 6000,
  lowerTitle: 2500,
  promotion: 1500,
  cup: 3000,
  leagueCup: 1500,
  superCup: 750,
  champions: 8000,
  europa: 4000,
  conference: 3000,
  continental: 5000,
  euroSuperCup: 1000,
  world: 8000,
  nations: 5000,
  starGrown: 3000,
  starSigned: 1000,
  graduate: 1500,
  unbeaten: 5000,
  hundred: 3000,
  treble: 4000,
  streak: 1000,
  goldenBall: 3000,
  goldenBoot: 1500,
  totw: 100,
};
export const STREAK_WINS = 10;
export const TOTW_PLAYERS = 3;

/** The list on the Coins screen: what earns coins, in the order it is shown. */
export const REWARD_LIST = [
  { group: "Trophies", icon: "trophy", rows: [
    ["Win your country's top division", COINS.topTitle],
    ["Win a lower division", COINS.lowerTitle],
    ["Win promotion without the title", COINS.promotion],
    ["Win the national cup", COINS.cup],
    ["Win the league cup", COINS.leagueCup],
    ["Win a super cup", COINS.superCup],
    ["Win the Champions League", COINS.champions],
    ["Win the Europa League", COINS.europa],
    ["Win the Conference League", COINS.conference],
    ["Win a World Cup", COINS.world],
    ["Win another summer tournament", COINS.nations],
  ] },
  { group: "Players", icon: "star", rows: [
    [`Develop a player to ${STAR_OVR} OVR`, COINS.starGrown],
    [`Sign a player with ${STAR_OVR} OVR or more`, COINS.starSigned],
    [`An academy graduate reaches ${GRADUATE_OVR} OVR`, COINS.graduate],
    ["Your player wins the Golden Ball", COINS.goldenBall],
    ["Your player wins the Golden Boot", COINS.goldenBoot],
    [`${TOTW_PLAYERS} of your players in a Team of the Week`, COINS.totw],
  ] },
  { group: "Records", icon: "ribbon", rows: [
    ["An unbeaten league season", COINS.unbeaten],
    ["100 points in a league season", COINS.hundred],
    ["League, cup and Europe in one season", COINS.treble],
    [`Win ${STREAK_WINS} games in a row (once a season)`, COINS.streak],
    ...WIN_MARKS.map((m) => [m.wins === 1 ? "Your first win" : `${m.wins} career wins`, m.coins]),
  ] },
  { group: "Ground", icon: "business", rows: CAPACITY_MARKS.map((m) => [`A ground with ${m.seats.toLocaleString("en-US")} seats`, m.coins]) },
];

// ── What the career has done ─────────────────────────────────────────────────
const mySquad = (state) => (state?.teams || []).find((t) => t.id === state.playerTeam)?.players || [];
const ownStars = (state) => mySquad(state).filter((p) => num(p.overall) >= STAR_OVR && !p.isLoan);
const grads80 = (state) => {
  try {
    return academyGraduates(state).filter((g) => num(g.player?.overall) >= GRADUATE_OVR);
  } catch (e) {
    return [];
  }
};
const seatsOf = (state) => num(getStadiumCapacity(state?.stadium));
const markFor = (seats) => CAPACITY_MARKS.filter((m) => seats >= m.seats).length;

/** Coins for a trophy, from its kind and name. */
export function trophyCoins(state, t) {
  const n = str(t.name).toLowerCase();
  if (t.kind === "league") {
    const h = (state?.seasonHistory || []).find((x) => x?.season === t.season);
    return (num(h?.level) || 1) <= 1 ? COINS.topTitle : COINS.lowerTitle;
  }
  if (t.kind === "tournament") return /world cup/.test(n) && !/club/.test(n) ? COINS.world : COINS.nations;
  const superCup = /super ?(cup|coppa|copa|kupa|cup)|supercopa|supercoppa|supercup|shield|trophée des champions|recopa/.test(n);
  if (t.kind === "europe") {
    if (superCup) return COINS.euroSuperCup;
    if (/conference/.test(n)) return COINS.conference;
    if (/europa/.test(n)) return COINS.europa;
    if (/champions/.test(n) && !/afc|caf|concacaf/.test(n)) return COINS.champions;
    return COINS.continental;
  }
  if (superCup) return COINS.superCup;
  const slot = (state?.cupHistory || []).find((c) => c?.season === t.season && str(c.name).toLowerCase() === n)?.slot;
  return slot === "leagueCup" || /league cup|efl cup|carabao|taça da liga/.test(n) ? COINS.leagueCup : COINS.cup;
}

/** A title won in a top division? Europe's first competition (not its second, third or super cup)? (achievements.js) */
export const topTitle = (state, t) => t.kind === "league" && trophyCoins(state, t) === COINS.topTitle;
export const isTopContinental = (state, t) => t.kind === "europe" && [COINS.champions, COINS.continental].includes(trophyCoins(state, t));

/** The longest winning run of each season: { season: games }. */
export function longestRuns(games) {
  const now = {}, best = {};
  [...games]
    .sort((a, b) => num(a.s) - num(b.s) || num(a.w) - num(b.w) || num(a.d) - num(b.d))
    .forEach((r) => {
      now[r.s] = resultOf(r) === "W" ? (now[r.s] || 0) + 1 : 0;
      best[r.s] = Math.max(best[r.s] || 0, now[r.s]);
    });
  return best;
}

/** Everything the finished seasons, trophies and results are worth: [{ key, title, coins, season }]. */
function lastingRewards(state) {
  const out = [];
  const trophies = managerTrophies(state);
  trophies.forEach((t) => out.push({ key: `trophy|${t.season}|${str(t.name).toLowerCase()}`, title: t.kind === "league" ? `${t.name.replace(/ title$/, "")} champions` : `${t.name} winners`, coins: trophyCoins(state, t), season: t.season }));
  // League, cup and Europe in one season
  [...new Set(trophies.map((t) => t.season))].forEach((s) => {
    const mine = trophies.filter((t) => t.season === s);
    const big = (k) => mine.some((t) => t.kind === k && trophyCoins(state, t) >= COINS.cup);
    if (mine.some((t) => t.kind === "league") && big("cup") && big("europe")) out.push({ key: `treble|${s}`, title: "The treble", coins: COINS.treble, season: s });
  });
  (state?.seasonHistory || []).forEach((h) => {
    if (h?.move === "promoted" && h.position !== 1) out.push({ key: `promoted|${h.season}`, title: "Promotion", coins: COINS.promotion, season: h.season });
  });
  const arch = archiveOf(state);
  arch.seasons.forEach((x) => {
    const h = (state?.seasonHistory || []).find((y) => y?.season === x.s && str(y.teamId ?? x.t) === str(x.t));
    if (!h || num(x.p) < 18) return;
    if (num(x.l) === 0) out.push({ key: `unbeaten|${x.s}`, title: "Unbeaten all season", coins: COINS.unbeaten, season: x.s });
    if (num(x.pts) >= 100) out.push({ key: `hundred|${x.s}`, title: `${x.pts} points in a season`, coins: COINS.hundred, season: x.s });
  });
  // Career wins, and the winning run of each season
  const games = arch.list.filter((r) => r.k !== "F");
  const wins = games.filter((r) => resultOf(r) === "W").length;
  WIN_MARKS.forEach((m) => {
    if (wins >= m.wins) out.push({ key: `wins|${m.wins}`, title: m.wins === 1 ? "First win in charge" : `${m.wins} career wins`, coins: m.coins });
  });
  Object.entries(longestRuns(games)).forEach(([s, best]) => {
    if (best >= STREAK_WINS) out.push({ key: `streak|${s}`, title: `${STREAK_WINS} wins in a row`, coins: COINS.streak, season: Number(s) });
  });
  // The season's awards
  (state?.awardsHistory || []).forEach((h) => {
    const clubThen = (state.seasonHistory || []).find((x) => x?.season === h?.season)?.teamId ?? state.playerTeam;
    const won = (k) => h?.awards?.[k]?.[0] && str(h.awards[k][0].teamId) === str(clubThen) && h.awards[k][0];
    const ball = won("goldenBall");
    const boot = won("goldenBoot");
    if (ball) out.push({ key: `ball|${h.season}`, title: `Golden Ball: ${ball.name}`, coins: COINS.goldenBall, season: h.season });
    if (boot) out.push({ key: `boot|${h.season}`, title: `Golden Boot: ${boot.name}`, coins: COINS.goldenBoot, season: h.season });
  });
  return out;
}

// ── The book ─────────────────────────────────────────────────────────────────
const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;

/** A career's book, with what the club already had when it was opened. */
export function openBook(state) {
  return {
    id: newId(),
    earned: [],
    stars: ownStars(state).map((p) => str(p.id)),
    grads: grads80(state).map((g) => str(g.player.id)),
    capacity: markFor(seatsOf(state)),
    spent: { season: state?.currentSeason || 1, coins: 0 },
  };
}

const coinMail = (state, list, past) => {
  const total = list.reduce((n, r) => n + r.coins, 0);
  return {
    id: `mail_coins_${Date.now()}_${list[0].id}`,
    subject: past ? `Your career so far: ${total.toLocaleString("en-US")} coins` : list.length === 1 ? `${list[0].title}: ${total.toLocaleString("en-US")} coins` : `${total.toLocaleString("en-US")} coins earned`,
    body: `${past ? "Coins are paid for what you achieve as a manager, and what you have already won counts too." : "Coins for what you have just achieved."}\n\n${list.map((r) => `• ${r.title}: ${r.coins.toLocaleString("en-US")} coins`).join("\n")}\n\nThey are in your balance now. Open packs with them in Ultimate Team, or exchange them for transfer budget.`,
    type: "finance",
    read: false,
    week: state.currentWeek,
    season: state.currentSeason,
    timestamp: Date.now(),
    link: { screen: "Coins" },
  };
};

const CHECK = new Set(["FINALIZE_MATCHDAY", "ADVANCE_WEEK", "ADVANCE_SEASON", "LOAD_GAME"]);
const OPEN = new Set(["LOAD_GAME", "INITIALIZE_GAME", "INITIALIZE_GAME_WITH_DATA"]);

/** After every action: keep the book, and note what was just achieved. */
export function coinHooks(prev, next, action) {
  const type = action?.type;
  if (!next?.playerTeam) return next;
  if (type === "COINS_PAID") {
    const ids = new Set(action.payload?.ids || []);
    if (!next.coinBook?.earned?.some((e) => !e.paid && ids.has(e.id))) return next;
    return { ...next, coinBook: { ...next.coinBook, earned: next.coinBook.earned.map((e) => (ids.has(e.id) ? { ...e, paid: true } : e)) } };
  }
  const fresh = !next.coinBook?.id || (OPEN.has(type) && type !== "LOAD_GAME");
  if (!fresh && !CHECK.has(type) && type !== "TAKE_JOB") return next;
  let book = fresh ? openBook(next) : next.coinBook;
  // Another club: its stars, graduates and ground are not the manager's doing
  if (type === "TAKE_JOB" && prev?.playerTeam !== next.playerTeam) {
    return { ...next, coinBook: { ...book, stars: [...new Set([...book.stars, ...ownStars(next).map((p) => str(p.id))])], grads: [...new Set([...book.grads, ...grads80(next).map((g) => str(g.player.id))])], capacity: Math.max(book.capacity, markFor(seatsOf(next))) } };
  }
  const had = new Set(book.earned.map((e) => e.key));
  const found = lastingRewards(next).filter((r) => !had.has(r.key));

  // Stars: grown here if he was under 90 a moment ago, signed otherwise
  const before = new Map(mySquad(prev).map((p) => [str(p.id), num(p.overall)]));
  const known = new Set(book.stars);
  const stars = ownStars(next).filter((p) => !known.has(str(p.id)));
  stars.forEach((p) => {
    const grown = before.has(str(p.id)) && before.get(str(p.id)) < STAR_OVR;
    found.push({ key: `star|${p.id}`, title: grown ? `${p.name} reaches ${STAR_OVR} OVR` : `${STAR_OVR}+ signing: ${p.name}`, coins: grown ? COINS.starGrown : COINS.starSigned });
  });
  const oldGrads = new Set(book.grads);
  const grads = grads80(next).filter((g) => !oldGrads.has(str(g.player.id)));
  grads.forEach((g) => found.push({ key: `grad|${g.player.id}`, title: `Academy graduate ${g.player.name} reaches ${GRADUATE_OVR} OVR`, coins: COINS.graduate }));
  const mark = markFor(seatsOf(next));
  CAPACITY_MARKS.slice(book.capacity, mark).forEach((m) => found.push({ key: `seats|${m.seats}`, title: `A ground with ${m.seats.toLocaleString("en-US")} seats`, coins: m.coins }));
  // Team of the Week
  const totw = next.totw;
  if (totw?.week && !fresh && (totw.entries || []).filter((e) => str(e.teamId) === str(next.playerTeam)).length >= TOTW_PLAYERS) {
    const key = `totw|${totw.season ?? next.currentSeason}|${totw.week}`;
    if (!had.has(key) && totw !== prev?.totw) found.push({ key, title: `Team of the Week ${totw.week}: ${TOTW_PLAYERS} or more of your players`, coins: COINS.totw });
  }

  if (!fresh && !found.length && !stars.length && !grads.length && mark <= book.capacity) return next;
  const dev = devOn(next);
  const lines = found.map((r) => ({ id: `${book.id}:${r.key}`, key: r.key, title: r.title, coins: dev ? 0 : r.coins, season: r.season ?? next.currentSeason, week: next.currentWeek, paid: dev }));
  book = {
    ...book,
    // (paid Team of the Week lines are dropped after a while: the list stays short)
    earned: [...lines, ...book.earned].filter((e, i) => i < 150 || !/^totw/.test(e.key)),
    stars: [...book.stars, ...stars.map((p) => str(p.id))],
    grads: [...book.grads, ...grads.map((g) => str(g.player.id))],
    capacity: Math.max(book.capacity, mark),
  };
  const out = { ...next, coinBook: book };
  // A save from before there were coins: one letter for everything won so far.
  // (Team of the Week coins come most weeks, next to that week's own mail: no letter)
  const told = dev ? [] : lines.filter((l) => !/^totw/.test(l.key));
  return told.length ? { ...out, mailbox: [coinMail(next, told, fresh), ...(next.mailbox || [])].slice(0, 200) } : out;
}

/** Lines of the book not yet in the wallet (none with developer mode on). */
export const unpaidCoins = (state) => (devOn(state) ? [] : state?.coinBook?.earned || []).filter((e) => !e.paid);

// ── Coins for budget ─────────────────────────────────────────────────────────
export const EXCHANGE_STEPS = [5000, 10000, 25000, 50000];
export const EXCHANGE_SEASON_CAP = 200000; // coins a season
const SHARE_PER_10K = 0.25; // of a typical club budget in the league

/** Money for `coins` in this career: scaled to what clubs in the league have to spend. */
export function coinsToMoney(state, coins) {
  const budgets = (state?.teams || []).filter((t) => !t?.guest).map((t) => num(t?.budget)).filter((b) => b > 0).sort((a, b) => a - b);
  const m = Math.floor(budgets.length / 2);
  const typical = budgets.length ? (budgets.length % 2 ? budgets[m] : (budgets[m - 1] + budgets[m]) / 2) : 10000000;
  const raw = (Math.max(400000, typical) * SHARE_PER_10K * coins) / 10000;
  const step = raw >= 1000000 ? 50000 : raw >= 100000 ? 5000 : 500;
  return Math.max(step, Math.round(raw / step) * step);
}

/** What can still be exchanged this season (coins). */
export function exchangeLeft(state) {
  const spent = state?.coinBook?.spent;
  return Math.max(0, EXCHANGE_SEASON_CAP - (spent?.season === state?.currentSeason ? num(spent.coins) : 0));
}

/** Reducer: coins already taken from the wallet arrive as budget. */
export function applyExchange(state, { id, coins, money } = {}, pay) {
  if (!state?.playerTeam || !id || !(coins > 0) || !(money > 0) || coins > exchangeLeft(state)) return state;
  if ((state.finances || []).some((f) => f.coinId === id)) return state;
  const paid = pay(state, money, "coins", `Coins exchanged (${coins.toLocaleString("en-US")})`, { coinId: id });
  const spent = state.coinBook?.spent;
  const before = spent?.season === state.currentSeason ? num(spent.coins) : 0;
  return { ...paid, coinBook: { ...(state.coinBook || openBook(state)), spent: { season: state.currentSeason, coins: before + coins } } };
}
