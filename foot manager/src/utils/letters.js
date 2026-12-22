/**
 * letters.js — Letters 2.0: state-triggered decisions with memory.
 *
 * Local Hero talks to you through letters. They arrive because something
 * happened (the crowd outgrew the toilets, the pitch fell below 40, a builder
 * hasn't been paid for three weeks, a stand opened), they remember what you
 * said last time, and some answers are promises with a deadline. Each choice
 * shows its cost and, once answered, the mail shows "What happened".
 *
 * pickLetter(state, ctx) chooses at most one blocking letter per week.
 * applyLetterEffect(state, effect, pay) applies an answer.
 */
import { moneyScale, niceMoney, myTeam, absWeek, hash01 } from "./clubScale";
import { groundEffects, BUILDINGS, STAND_DEFS } from "./groundBuilder";
import { PITCH_KIT, kitPrice } from "./pitch";
import { BUDGETS, budgetIndex, presetAmount } from "./budgets";
import { STAFF_ROLES } from "./clubSystems";
import { starGlyphs } from "./staffRelativity";
import { getBuilder } from "./construction";
import { generateAcademyPlayers, academyCapacity, academyCountry } from "./academy";
import { FAN_SEGMENT_KEYS } from "./groundBuilder";
import { matchdayCapacities } from "./fans";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt = (n) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
  return n < 0 ? `-${s}` : s;
};
const cost = (state, base) => niceMoney(base * moneyScale(state));
const weekRef = (season, week, now) => (season === now.currentSeason ? `week ${week}` : `week ${week} last season`);

export const NPCS = {
  groundsman: { name: "the groundsman" },
  neighbour: { name: "Keith Doyle, next door" },
  trust: { name: "the supporters' trust" },
  council: { name: "the council" },
};

export function npcRelation(state, key) {
  return state.npcs?.[key]?.relation ?? 0;
}

/** Points the pitch must fall below the last complaint before the groundsman writes again. */
export const PITCH_LETTER_DROP = 10;
/** …or weeks since the last complaint if it never got better (about once a season). */
export const PITCH_LETTER_REMIND = 26;

/**
 * One letter per bad spell, not one every few weeks: the groundsman writes
 * when the pitch first drops below 40, then again only if it has since
 * recovered to 50+ and fallen back (a new spell), got markedly worse
 * (PITCH_LETTER_DROP points under his last letter), or stayed poor for half a
 * year.
 */
export function pitchLetterDue(s, c = s.pitch?.condition ?? 60) {
  const seen = s.letters?.seen || {};
  const last = seen.pitch;
  if (!last) return true;
  const lastC = seen.pitch_c;
  if (lastC == null) return absWeek(s) - last >= PITCH_LETTER_REMIND; // letters from older saves
  const recovered = (s.pitch?.history || []).some((h) => h.season * 60 + h.week > last && h.c >= 50);
  if (recovered) return true;
  if (c <= lastC - PITCH_LETTER_DROP) return true;
  return absWeek(s) - last >= PITCH_LETTER_REMIND;
}

// ─────────────────────────────────────────────────────────────────────────────
// The deck
// ─────────────────────────────────────────────────────────────────────────────

const DECK = [
  {
    id: "poach",
    when: (s, ctx) => ctx.poach || null,
    build: (s, d) => {
      const role = STAFF_ROLES[d.role]?.name || d.role;
      return {
        sender: d.club, type: "staff", link: { screen: "Office", params: { tab: "Staff" } },
        subject: `${d.club} want ${d.name}`,
        // Who they want: the mail shows this member's profile (MailDetail StaffPoach)
        data: { kind: "staffPoach", role: d.role, staffId: d.id ?? null, name: d.name, club: d.club, from: d.from || null, wage: d.wage, current: d.current, promiseTime: !!d.promiseTime, member: d.member || null },
        body: `${d.club}${d.from ? ` of the ${d.from.league}${d.from.abroad && d.from.country ? ` (${d.from.country})` : ""}` : ""} have offered ${d.name}, your ${role.toLowerCase()}, ${fmt(d.wage)} a week — ${fmt(d.wage - d.current)} more than you pay.${d.from ? `\n\n${d.from.abroad ? "A move abroad" : "A move to another division"}: they rate ${d.name} as a ${starGlyphs(d.from.stars)} for their level.` : ""}${d.promiseTime ? "\n\nYou promised them time to build. They'll remember if you let them go cheaply." : ""}`,
        choices: [
          { label: "Match it", hint: `${fmt(d.wage)}/wk from now on`, primary: true, effect: { staffMatch: { role: d.role, wage: d.wage }, staffMorale: { role: d.role, delta: 15 } } },
          { label: "Wish them well", hint: `${d.name} leaves this week`, effect: { staffLeave: d.role } },
        ],
      };
    },
  },
  {
    id: "builderWarning",
    when: (s, ctx) => ctx.contractWarning || null,
    build: (s, c) => ({
      sender: c.builderName, type: "general", link: { screen: "Stadium", params: { panel: "works" } },
      subject: `${c.builderName}: about the ${c.label.toLowerCase()}`,
      body: `We've been stood waiting three weeks for the ${fmt(c.owed)} stage payment. We can't keep the crane on hire for nothing: three more weeks of this and the crew goes to another job. We'd leave the site as it is, but we'd only come back for everything still owed, up front.`,
      choices: [
        { label: "Take a quick loan", hint: "Quick lender, ~25% interest", primary: true, effect: { quickLoan: true } },
        { label: "Ask for patience", hint: "The crew waits — for now", effect: { npc: { key: "builder", delta: -1 } } },
        { label: "Call the job off", hint: "Lose what's been paid", effect: { contractCancel: c.id } },
      ],
    }),
  },
  {
    id: "opening",
    when: (s, ctx) => ctx.opened || null,
    build: (s, c) => {
      const price = cost(s, 300_000);
      return {
        sender: "The Gazette", type: "fans",
        subject: `${c.label} is finished`,
        body: `${c.builderName} have handed over the keys. The Gazette would like a photo for Saturday's paper — or the club could do it properly: ribbon, old players, kids from the junior section.`,
        choices: [
          { label: "A proper opening", hint: `${fmt(-price)} · fans +3 · reputation up · followers up`, primary: true, effect: { money: -price, fans: 3, reputation: 1, followersPct: 0.02 } },
          { label: "Just the photo", hint: "Reputation up a little", effect: { reputation: 0.5 } },
        ],
      };
    },
  },
  {
    id: "toilets",
    cooldown: 10,
    when: (s, ctx) => {
      const last = ctx.lastHome;
      const cap = matchdayCapacities(s).toilets;
      if (!last || (last.toilets ?? 1) >= 1) return null;
      if ((s.clubPromises || []).some((p) => p.check === "toilets" && p.status === "open")) return null;
      return { att: last.attendance, cap };
    },
    build: (s, d) => {
      const price = cost(s, 250_000);
      return {
        sender: "The supporters' trust", type: "fans", link: { screen: "Stadium", params: { build: "toilets" } },
        subject: "Supporters' trust: the toilets",
        body: `${d.att.toLocaleString()} in on Saturday, toilets for ${d.cap.toLocaleString()}. Half of them went behind the hedge. Is anything being done?`,
        choices: [
          { label: "Say more are coming", hint: "A promise: 10 weeks to make it good", primary: true, effect: { promise: { check: "toilets", weeks: 10, label: "More toilets for the crowd", target: d.att }, fansSeg: { families: 1 } } },
          { label: "Hire portaloos", hint: `${fmt(-price)} · families happier`, effect: { money: -price, fansSeg: { families: 2, casuals: 1 } } },
          { label: "Thank them for their letter", hint: "Families and casuals less happy", effect: { fansSeg: { families: -3, casuals: -2 }, npc: { key: "trust", delta: -1 } } },
        ],
      };
    },
  },
  {
    id: "food",
    cooldown: 10,
    when: (s, ctx) => {
      const last = ctx.lastHome;
      if (!last || (last.queue ?? 1) >= 0.75) return null;
      if ((s.clubPromises || []).some((p) => p.check === "food" && p.status === "open")) return null;
      return { att: last.attendance, serve: matchdayCapacities(s).serving };
    },
    build: (s, d) => {
      const price = cost(s, 180_000);
      return {
        sender: "A season-ticket holder", type: "fans", link: { screen: "Stadium", params: { build: "foodStand" } },
        subject: "Half-time queues",
        body: `Missed the first fifteen minutes of the second half queueing for a pie again. The kiosks serve about ${d.serve.toLocaleString()} and there were ${d.att.toLocaleString()} of us.`,
        choices: [
          { label: "Promise more kiosks", hint: "A promise: 10 weeks", primary: true, effect: { promise: { check: "food", weeks: 10, label: "Shorter food queues", target: d.att } } },
          { label: "Pop-up stalls next match", hint: `${fmt(-price)} · families happier`, effect: { money: -price, fansSeg: { families: 2 } } },
          { label: "Bring a sandwich", hint: "Families annoyed", effect: { fansSeg: { families: -3, casuals: -1 } } },
        ],
      };
    },
  },
  {
    id: "pitch",
    cooldown: 8,
    when: (s) => {
      const c = s.pitch?.condition ?? 60;
      if (c >= 40) return null;
      if (!pitchLetterDue(s, c)) return null;
      const kit = s.pitch?.kit || {};
      const want = PITCH_KIT.filter((k) => !kit[k.id])[0];
      return { c: Math.round(c), want };
    },
    build: (s, d) => {
      const npc = s.npcs?.groundsman;
      const first = npc?.asks?.[0];
      const who = s.staff?.groundsman?.name || "The groundsman";
      const memory = first ? `\n\nI asked for the ${first.what} in ${weekRef(first.season, first.week, s)}. I'm not saying I told you so. I'm just saying when I said it.` : "";
      const choices = [];
      if (d.want) choices.push({ label: `Buy the ${d.want.name.toLowerCase()}`, hint: fmt(-kitPrice(s, d.want.id)), primary: true, effect: { kit: d.want.id, npc: { key: "groundsman", delta: 2 } } });
      if (budgetIndex(s, "pitch") < 3) choices.push({ label: "Raise the pitch budget", hint: `To ${BUDGETS.pitch.presets[budgetIndex(s, "pitch") + 1].label}`, effect: { budgetUp: "pitch", npc: { key: "groundsman", delta: 1 } } });
      choices.push({ label: "Not now", hint: `${who.split(" ")[0]} is disappointed`, effect: { npc: { key: "groundsman", delta: -2, ask: d.want?.name.toLowerCase() }, staffMorale: { role: "groundsman", delta: -10 } } });
      return {
        sender: who, type: "general", link: { screen: "Office", params: { tab: "Budgets" } },
        subject: `The pitch is at ${d.c} and getting worse`,
        body: `${d.c} out of 100. The lads are turning ankles in training and the ball's bobbling.${d.want ? ` What I need is the ${d.want.name.toLowerCase()}: ${d.want.desc}` : ""}${memory}`,
        choices,
      };
    },
  },
  {
    id: "trialist",
    when: (s, ctx) => ctx.trialist || null,
    build: (s, p) => ({
      sender: s.staff?.youthCoach?.name || "The academy", type: "academy", link: { screen: "Academy" },
      subject: `Trial day: ${p.name} stood out`,
      data: { kind: "prospect", player: { id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, potential: p.academyPotential, talent: p.talent ?? null, skills: p.skills ?? null, workEthic: p.workEthic ?? null } },
      body: `${p.name}, ${p.age}, ${p.position}. Rated ${p.overall} now, but there's something there — the coaches think he could be ${p.academyPotential}+ by the time he's ready. Talent ${"★".repeat(p.talent || 1)}, work ethic ${"★".repeat(p.workEthic || 1)}.`,
      choices: [
        { label: "Sign him for the academy", hint: "Joins the academy (if there's room)", primary: true, effect: { academyProspect: p } },
        { label: "Not this time", hint: "He'll go elsewhere", effect: {} },
      ],
    }),
  },
  {
    id: "neighbour",
    cooldown: 12,
    when: (s, ctx) => {
      const c = (s.contracts || []).find((x) => x.status === "active");
      if (!c) return null;
      return hash01(`nb_${c.id}_${s.currentWeek}`) < 0.06 * getBuilder(c.builder).eventMult ? c : null;
    },
    build: (s, c) => {
      const price = cost(s, 80_000);
      return {
        sender: "Keith Doyle, next door", type: "general",
        subject: "Machinery at half past seven",
        body: `Your builders started the diggers at 7:30 again this morning. Some of us work nights. I've lived here forty years and I've supported the club for most of them.`,
        choices: [
          { label: "No work before nine", hint: "About a week longer · the street thinks more of the club", primary: true, effect: { contractDelay: { id: c.id, weeks: 1 }, npc: { key: "neighbour", delta: 2 }, fansSeg: { families: 1 } } },
          { label: "Pay for double glazing", hint: fmt(-price), effect: { money: -price, npc: { key: "neighbour", delta: 3 } } },
          { label: "It's a building site", hint: "Families less happy", effect: { npc: { key: "neighbour", delta: -3 }, fansSeg: { families: -2 } } },
        ],
      };
    },
  },
  {
    id: "weather",
    cooldown: 10,
    when: (s, ctx) => {
      const c = (s.contracts || []).find((x) => x.status === "active");
      if (!c) return null;
      const winter = s.currentWeek >= 12 && s.currentWeek <= 28;
      return winter && hash01(`wx_${c.id}_${s.currentWeek}`) < 0.07 * getBuilder(c.builder).eventMult ? c : null;
    },
    build: (s, c) => {
      const price = niceMoney(c.price * 0.02);
      return {
        sender: c.builderName, type: "general",
        subject: "A week of rain",
        body: `A week of rain and the footings for the ${c.label.toLowerCase()} are under water. Pumps and sheeting would keep us going, or we wait for it to dry out — about two weeks.`,
        choices: [
          { label: "Pumps and sheeting", hint: fmt(-price), primary: true, effect: { money: -price } },
          { label: "Wait it out", hint: "About 2 weeks longer", effect: { contractDelay: { id: c.id, weeks: 2 } } },
        ],
      };
    },
  },
  {
    id: "prices",
    when: (s) => (s.currentWeek >= 2 && s.currentWeek <= 3 && !(s.letters?.seen || {})[`prices_${s.currentSeason}`] ? {} : null),
    build: (s) => {
      const auto = s._autoTicket || 0;
      return {
        sender: "The supporters' trust", type: "fans", link: { screen: "Clubhouse", params: { tab: "Prices" } },
        subject: "Prices for the new season",
        body: `The going rate on the gate this season is about ${fmt(auto)}: cheap at ${fmt(Math.round(auto * 0.85))}, dear at ${fmt(Math.round(auto * 1.3))}. The trust would like to know where the club stands.`,
        choices: [
          { label: "Fair across the board", hint: "Prices set to the going rate", primary: true, effect: { ticketing: { mode: "auto" }, fans: 1 } },
          { label: "Cheaper this season", hint: "15% under · fans happier, less per head", effect: { ticketing: { mode: "manual", price: Math.max(1, Math.round(auto * 0.85)) }, fans: 3 } },
          { label: "Leave them as they are", hint: "No change", effect: {} },
        ],
      };
    },
  },
  {
    id: "community",
    cooldown: 5,
    when: (s) => (hash01(`com_${s.currentSeason}_${s.currentWeek}`) < 0.3 ? {} : null),
    build: (s) => {
      const asks = [
        ["Westfield Care Home", "Tickets for the residents", "The residents would love to see a match. Twenty tickets and a minibus?"],
        ["St Mary's Primary", "Coaching for the school team", "Could a couple of your coaches give our under-11s a session?"],
        ["The food bank", "Collection at the next home game", "Would the club let us collect at the turnstiles on Saturday?"],
        ["Northside Juniors", "Kit for the juniors", "Our under-9s have been playing in bin bags. Any old training kit?"],
        ["The children's ward", "A Christmas visit", "A visit from a few players would make the ward's year."],
      ];
      const [who, title, body] = asks[Math.floor(hash01(`ca_${s.currentWeek}_${s.currentSeason}`) * asks.length)];
      const price = cost(s, 40_000);
      return {
        sender: who, type: "fans",
        subject: `${who}: ${title.toLowerCase()}`,
        body,
        choices: [
          { label: "Of course", hint: `${fmt(-price)} · families +3 · reputation up`, primary: true, effect: { money: -price, fansSeg: { families: 3, core: 1 }, reputation: 0.5, npc: { key: "council", delta: 1 } } },
          { label: "Not this time", hint: "Families a little less happy", effect: { fansSeg: { families: -1 } } },
        ],
      };
    },
  },
  {
    id: "foodVan",
    cooldown: 30,
    when: (s) => (groundEffects(s.ground).servingCapacity < 20000 && hash01(`van_${s.currentSeason}_${s.currentWeek}`) < 0.15 && !(s.sideIncome || []).some((x) => x.id === "foodVan") ? {} : null),
    build: (s) => {
      const share = cost(s, 25_000);
      return {
        sender: "Ahmed, Big Bap's", type: "sponsor",
        subject: "Can I park up on matchdays?",
        body: "I run Big Bap's — burgers, the best in town. I'd like to park the van by the turnstiles on matchdays and give the club a share of the takings.",
        choices: [
          { label: "Take a share", hint: `About ${fmt(share)} every home game · queues shorter`, primary: true, effect: { sideIncome: { id: "foodVan", label: "Big Bap's burger van", perHome: share, serving: 2500 } } },
          { label: "Exclusive pitch", hint: `About ${fmt(Math.round(share * 1.4))} a game, but kiosk sales dip`, effect: { sideIncome: { id: "foodVan", label: "Big Bap's (exclusive)", perHome: Math.round(share * 1.4), serving: 2500, foodMult: 0.97 } } },
          { label: "No thanks", hint: "Nothing changes", effect: {} },
        ],
      };
    },
  },
  {
    id: "rateCard",
    cooldown: 16,
    when: (s) => (s.staff?.commercialManager && hash01(`rc_${s.currentSeason}_${s.currentWeek}`) < 0.18 && !(s.calendar?.boost > 0) ? {} : null),
    build: (s) => {
      const price = cost(s, 80_000);
      return {
        sender: s.staff.commercialManager.name, type: "sponsor", link: { screen: "Sponsors" },
        subject: "A proper rate card",
        body: "If we print a proper rate card and take an advert in the trade press, I reckon I can get deals over the line twice as fast for the next six weeks.",
        choices: [
          { label: "Do it", hint: `${fmt(-price)} · deals twice as often for 6 weeks`, primary: true, effect: { money: -price, sponsorBoost: 6 } },
          { label: "Not now", hint: "Deals at the usual pace", effect: { staffMorale: { role: "commercialManager", delta: -5 } } },
        ],
      };
    },
  },
  {
    id: "camera",
    cooldown: 20,
    when: (s) => (s.staff?.mediaOfficer && hash01(`cam_${s.currentSeason}_${s.currentWeek}`) < 0.15 ? {} : null),
    build: (s) => {
      const price = cost(s, 60_000);
      return {
        sender: s.staff.mediaOfficer.name, type: "general", link: { screen: "Office", params: { tab: "Budgets" } },
        subject: "A camera and a podcast",
        body: "With a decent camera and a mic I could do behind-the-scenes from the training ground and a weekly podcast. The fans eat that stuff up.",
        choices: [
          { label: "Buy the kit", hint: `${fmt(-price)} · followers up`, primary: true, effect: { money: -price, followersPct: 0.03, staffMorale: { role: "mediaOfficer", delta: 8 } } },
          { label: "Use your phone", hint: "A few more followers", effect: { followersPct: 0.005 } },
        ],
      };
    },
  },
];

/**
 * Choose this week's blocking letter. `ctx` carries one-off triggers from the
 * weekly tick (poach, contractWarning, opened, trialist, lastHome). One-offs
 * that can't go this week are queued for later weeks.
 */
export function pickLetter(state, ctx = {}) {
  const now = absWeek(state);
  const seen = state.letters?.seen || {};
  const queue = [...(state.letters?.queue || [])];
  // One-off triggers join the queue so they're never lost
  ["poach", "contractWarning", "opened", "trialist"].forEach((k) => {
    if (ctx[k]) queue.push({ id: k === "contractWarning" ? "builderWarning" : k === "opened" ? "opening" : k, data: ctx[k] });
  });
  let pick = null;
  let rest = queue;
  if (queue.length) {
    pick = queue[0];
    rest = queue.slice(1);
  } else {
    for (const d of DECK) {
      if (["poach", "builderWarning", "opening", "trialist"].includes(d.id)) continue;
      const last = seen[d.id];
      if (d.cooldown && last && now - last < d.cooldown) continue;
      const data = d.when(state, ctx);
      if (data) {
        pick = { id: d.id, data };
        break;
      }
    }
  }
  if (!pick) return { letter: null, letters: { ...(state.letters || {}), queue: rest } };
  const def = DECK.find((d) => d.id === pick.id);
  const built = def.build(state, pick.data);
  const nextSeen = { ...seen, [pick.id]: now };
  if (pick.id === "prices") nextSeen[`prices_${state.currentSeason}`] = now;
  if (pick.id === "pitch") nextSeen.pitch_c = pick.data?.c ?? null;
  return { letter: { ...built, deckId: pick.id }, letters: { ...(state.letters || {}), seen: nextSeen, queue: rest } };
}

/** A trialist for the academy from a trial day or tournament. */
export function makeTrialist(state) {
  const lvl = state.facilities?.youthAcademy?.level || 1;
  const [p] = generateAcademyPlayers(1, Math.min(10, lvl + 2), { nationality: academyCountry(state) });
  return { ...p, id: `trial_${Date.now() % 1e7}_${Math.floor(Math.random() * 999)}`, trialist: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Effects of an answer
// ─────────────────────────────────────────────────────────────────────────────

export function bumpFans(s, segs) {
  if (!s.fans) return s;
  const seg = { ...s.fans.segments };
  Object.entries(segs).forEach(([k, v]) => {
    if (!seg[k]) return;
    seg[k] = { ...seg[k], mood: clamp((seg[k].mood ?? 55) + v, 0, 100) };
  });
  return { ...s, fans: { ...s.fans, segments: seg } };
}

export function bumpReputation(s, d) {
  if (!d) return s;
  const frac = (s.repFraction || 0) + d;
  const whole = frac >= 1 ? Math.floor(frac) : frac <= -1 ? Math.ceil(frac) : 0;
  const t = myTeam(s);
  const next = { ...s, repFraction: frac - whole };
  if (!whole || !t) return next;
  return { ...next, teams: next.teams.map((x) => (x.id === s.playerTeam ? { ...x, reputation: clamp((x.reputation ?? 60) + whole, 20, 99) } : x)) };
}

/**
 * What a reply costs the club: money paid out, pitch kit bought, or a budget
 * raised (a week of the extra spend). Used to stop costly replies while the
 * club can't pay (money.js choiceBlocks).
 */
export function choiceCost(state, choice) {
  const e = choice?.effect || {};
  let cost = Math.max(0, -(Number(e.money) || 0));
  if (e.kit && !state?.pitch?.kit?.[e.kit]) cost += kitPrice(state, e.kit) || 0;
  if (e.budgetUp && BUDGETS[e.budgetUp]) {
    const idx = budgetIndex(state, e.budgetUp);
    cost += Math.max(0, presetAmount(state, e.budgetUp, Math.min(3, idx + 1)) - presetAmount(state, e.budgetUp, idx));
  }
  return cost;
}

/**
 * Apply one choice's effect. Returns { state, lines } where lines are the
 * "What happened" consequences shown on the answered letter.
 */
export function applyLetterEffect(state, e = {}, pay, helpers = {}) {
  let s = state;
  const lines = [];
  if (e.money) {
    s = pay(s, e.money, e.money < 0 ? "general" : "income", e.moneyLabel || "Letter: club decision");
    lines.push(fmt(e.money));
  }
  if (e.fansSeg) {
    s = bumpFans(s, e.fansSeg);
    Object.entries(e.fansSeg).forEach(([k, v]) => lines.push(`${k[0].toUpperCase()}${k.slice(1)} ${v > 0 ? "happier" : "less happy"} (${v > 0 ? "+" : ""}${v})`));
  }
  if (e.reputation) {
    s = bumpReputation(s, e.reputation);
    lines.push(`Reputation ${e.reputation > 0 ? "up" : "down"}`);
  }
  if (e.followersPct && s.fans) {
    const f = s.fans.followers || 0;
    const add = Math.round(f * e.followersPct);
    s = { ...s, fans: { ...s.fans, followers: f + add } };
    lines.push(`+${add.toLocaleString()} followers`);
  }
  if (e.npc) {
    const n = s.npcs?.[e.npc.key] || { relation: 0, asks: [] };
    const asks = e.npc.ask ? [...(n.asks || []), { what: e.npc.ask, season: s.currentSeason, week: s.currentWeek }].slice(-4) : n.asks || [];
    s = { ...s, npcs: { ...(s.npcs || {}), [e.npc.key]: { relation: clamp((n.relation || 0) + e.npc.delta, -10, 10), asks } } };
    const nm = NPCS[e.npc.key]?.name || e.npc.key;
    lines.push(`${nm[0].toUpperCase()}${nm.slice(1)} ${e.npc.delta > 0 ? "thinks more of the club" : "is disappointed"}`);
  }
  if (e.promise) {
    const p = { id: `prom_${e.promise.check}_${absWeek(s)}`, ...e.promise, made: absWeek(s), due: absWeek(s) + e.promise.weeks, status: "open" };
    s = { ...s, clubPromises: [...(s.clubPromises || []), p] };
    lines.push(`A promise to keep (${e.promise.label.toLowerCase()}): ${e.promise.weeks} weeks to make it good`);
  }
  if (e.kit) {
    const price = kitPrice(s, e.kit);
    const budget = myTeam(s)?.budget || 0;
    if (budget >= price) {
      s = pay(s, -price, "facility", `Pitch kit: ${PITCH_KIT.find((k) => k.id === e.kit)?.name}`);
      s = { ...s, pitch: { ...(s.pitch || {}), kit: { ...(s.pitch?.kit || {}), [e.kit]: true } } };
      lines.push(`${fmt(-price)} · ${PITCH_KIT.find((k) => k.id === e.kit)?.name} bought`);
    } else lines.push("Not enough in the bank — nothing bought");
  }
  if (e.budgetUp) {
    const idx = Math.min(3, budgetIndex(s, e.budgetUp) + 1);
    s = { ...s, budgets: { ...(s.budgets || {}), [e.budgetUp]: BUDGETS[e.budgetUp].presets[idx].id } };
    lines.push(`${BUDGETS[e.budgetUp].name} budget raised to ${BUDGETS[e.budgetUp].presets[idx].label}`);
  }
  if (e.contractDelay) {
    s = { ...s, contracts: (s.contracts || []).map((c) => (c.id === e.contractDelay.id ? { ...c, delayWeeks: (c.delayWeeks || 0) + e.contractDelay.weeks } : c)) };
    lines.push(`About ${e.contractDelay.weeks} week${e.contractDelay.weeks > 1 ? "s" : ""} longer on site`);
  }
  if (e.contractCancel && helpers.cancelContract) {
    s = helpers.cancelContract(s, e.contractCancel);
    lines.push("Job called off");
  }
  if (e.quickLoan && helpers.quickLoan) {
    s = helpers.quickLoan(s);
    lines.push("Quick loan taken");
  }
  if (e.staffMatch && s.staff?.[e.staffMatch.role]) {
    const m = s.staff[e.staffMatch.role];
    s = { ...s, staff: { ...s.staff, [e.staffMatch.role]: { ...m, wage: e.staffMatch.wage } } };
    lines.push(`${m.name} stays on ${fmt(e.staffMatch.wage)}/wk`);
  }
  if (e.staffMorale && s.staff?.[e.staffMorale.role]) {
    const m = s.staff[e.staffMorale.role];
    s = { ...s, staff: { ...s.staff, [e.staffMorale.role]: { ...m, morale: clamp((m.morale ?? 65) + e.staffMorale.delta, 0, 100) } } };
  }
  if (e.staffLeave && s.staff?.[e.staffLeave]) {
    const m = s.staff[e.staffLeave];
    const staff = { ...s.staff };
    delete staff[e.staffLeave];
    s = { ...s, staff };
    if (m.promise?.type === "time") s = { ...s, staffReputation: (s.staffReputation || 0) + 0.5 };
    lines.push(`${m.name} has gone`);
  }
  if (e.academyProspect) {
    const t = myTeam(s);
    const n = (t?.academyPlayers || []).length;
    const cap = academyCapacity(s.facilities?.youthAcademy?.level || 1); // 10 … 30 with the Youth Academy level
    if (t && n < cap) {
      const p = { ...e.academyProspect, joinedSeason: s.currentSeason, seasonProgress: [] };
      s = { ...s, teams: s.teams.map((x) => (x.id === t.id ? { ...x, academyPlayers: [...(x.academyPlayers || []), p] } : x)) };
      lines.push(`${p.name} joins the academy`);
    } else lines.push(`The academy is full (${cap}) — release someone first`);
  }
  if (e.sponsorBoost) {
    s = { ...s, calendar: { ...(s.calendar || {}), boost: Math.max(s.calendar?.boost || 0, e.sponsorBoost) } };
    lines.push(`Sponsor deals twice as often for ${e.sponsorBoost} weeks`);
  }
  if (e.sideIncome) {
    s = { ...s, sideIncome: [...(s.sideIncome || []).filter((x) => x.id !== e.sideIncome.id), e.sideIncome] };
    lines.push(`${e.sideIncome.label}: ${fmt(e.sideIncome.perHome)} a home game`);
  }
  if (e.ticketing) {
    s = { ...s, ticketing: { ...(s.ticketing || {}), ...e.ticketing } };
    lines.push(e.ticketing.mode === "auto" ? "Tickets at the going rate" : `Tickets now ${fmt(e.ticketing.price)}`);
  }
  return { state: s, lines };
}

/** Check open promises; kept → fans up, broken → fans & reputation down. */
export function checkPromises(state, ctx = {}) {
  const ps = state.clubPromises || [];
  if (!ps.some((p) => p.status === "open")) return { state, results: [] };
  const mc = matchdayCapacities(state);
  const now = absWeek(state);
  const results = [];
  let s = state;
  const next = ps.map((p) => {
    if (p.status !== "open") return p;
    const met = p.check === "toilets" ? mc.toilets >= (p.target || 0) : p.check === "food" ? mc.serving >= (p.target || 0) * 0.75 : false;
    if (met) {
      results.push({ p, kept: true });
      return { ...p, status: "kept" };
    }
    if (now > p.due) {
      results.push({ p, kept: false });
      return { ...p, status: "broken" };
    }
    return p;
  });
  s = { ...s, clubPromises: next.slice(-12) };
  results.forEach((r) => {
    if (r.kept) s = bumpFans(s, { families: 3, core: 1, casuals: 1 });
    else {
      s = bumpFans(s, Object.fromEntries(FAN_SEGMENT_KEYS.map((k) => [k, -4])));
      s = bumpReputation(s, -1);
    }
  });
  return { state: s, results };
}

export { fmt as letterMoney, STAND_DEFS, BUILDINGS };
