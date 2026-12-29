/**
 * pcLife.js — everything between the matches: free afternoons, the shop and
 * the house, drills, story events, followers, season goals and achievements.
 * (The rivals are in pcRivals.js, the press conferences in pcPress.js.) Every function: state → state.
 */
import { ACHIEVEMENTS, ACTIVITIES, BOOTS, DRILL, HOMES, isFor, ORIGIN, TIER_STYLE } from "./pcData";
import { addFans, addXp, careerTotals, clamp, count, form, hasPerk, isKeeper, kindOf, lineOf, mainTrait, money, myClub, myPlayer, overallOf, pcMail, pickOf, post, roll, seasonLine, shiftTraits, autoSpend } from "./pcCore";
import { crowdOf, mediaOf, mediaRate, nudgeOf } from "./pcGrowth";
import { hereLine, shareHere } from "./pcSpells";
import { STORIES } from "./pcStories";
import { GOOD } from "./lifeData";
import { lifePerks } from "./lifeState";
import { devOn } from "../utils/developer";
import { diff, difficultyId } from "../utils/difficulty";
import { getSeasonLength } from "../utils/weekFlow";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
/** Changes the player in his club's squad. */
export const withMe = (state, fn) => ({
  ...state,
  teams: state.teams.map((t) => (t.id === state.playerTeam ? { ...t, players: t.players.map((p) => (p.id === state.pc.heroId ? { ...p, ...fn(p) } : p)) } : t)),
});
const goods = (pc) => (pc.goods || []).map((id) => GOOD[id]).filter(Boolean);
export const homeOf = (pc) => HOMES.find((h) => h.id === pc.home) || HOMES[0];
/** What the house, the cars and the rest do for him each week. */
export function comforts(pc) {
  const g = goods(pc), h = homeOf(pc), life = lifePerks(pc), fame = (list) => list.reduce((a, x) => a * (x.fame || 1), 1);
  return {
    energy: h.energy + g.reduce((a, x) => a + (x.energy || 0), 0) + life.energy, mood: h.mood + Math.min(14, g.reduce((a, x) => a + (x.mood || 0), 0)) * 0.35 + life.mood, gym: h.gym || 0, heal: g.some((x) => x.heal) ? 1 : 0,
    // (the newer cars together count for no more than one of the old ones)
    fame: (h.fame || 1) * fame(g.filter((x) => !x.fresh)) * Math.min(1.03, fame(g.filter((x) => x.fresh))) * life.fame,
  };
}

/** Where XP came from, season by season: pc.xpBook = { season: { m matches, t training and life, g goals set, h honours, o the rest } } */
const booked = (pc, season, src, n) => (n ? { ...pc, xpBook: { ...(pc.xpBook || {}), [season]: { ...(pc.xpBook?.[season] || {}), [src]: (pc.xpBook?.[season]?.[src] || 0) + n } } } : pc);
/** XP for something he did. opts: { training, src (see booked), season (when it's for the one before) } */
export function gainXp(state, amount, opts = {}) {
  const { pc: up, gained, ups } = addXp(state, state.pc, amount, opts), pc = booked(up, opts.season ?? state.currentSeason, opts.src || (opts.training ? "t" : "o"), gained);
  let s = { ...state, pc };
  if (ups) {
    s = { ...s, pc: post({ ...s.pc, levelUp: { from: state.pc.level, to: pc.level, n: (state.pc.levelUp?.n || 0) + 1 } }, s, "Training ground", `Level ${pc.level}! ${pc.points} point${pc.points === 1 ? "" : "s"} to spend.`, "good") };
    if (s.pc.autoSpend) s = { ...s, pc: autoSpend(s.pc) };
  }
  return { state: s, gained, ups };
}

/** One bundle of effects: { energy, mood, manager, team, fans (share), cash, xp, edge, pro, heart, showman }. Returns { state, lines }. */
export function applyFx(state, fx = {}, { quiet = false } = {}) {
  let s = state;
  const lines = [], pc0 = state.pc, up = (v) => (v > 0 ? "+" : "");
  const say = (label, v, good) => !quiet && v && lines.push({ label, value: v, good: good ?? !String(v).startsWith("-") });
  if (fx.energy || fx.mood)
    s = withMe(s, (p) => ({ fitness: clamp(Math.round((p.fitness ?? 100) + (fx.energy || 0)), 20, 100), morale: clamp(Math.round((p.morale ?? 75) + (fx.mood || 0)), 5, 100) }));
  if (fx.energy) say("Energy", `${up(fx.energy)}${fx.energy}`);
  if (fx.mood) say("Morale", `${up(fx.mood)}${fx.mood}`);
  const pc = { ...s.pc };
  if (fx.manager) {
    const d = fx.manager > 0 ? fx.manager * diff(state, "trustUp") : fx.manager * diff(state, "trustDown");
    pc.manager = clamp(pc.manager + d, 0, 100);
    say("Manager", `${up(d)}${Math.round(d) || (d > 0 ? 1 : -1)}`);
  }
  if (fx.team) (pc.team = clamp(pc.team + fx.team, 0, 100)), say("Team-mates", `${up(fx.team)}${fx.team}`);
  if (fx.fans) {
    const d = Math.round((pc.followers * fx.fans + 200 * Math.sign(fx.fans)) * (hasPerk(pc, "fanfav") && fx.fans > 0 ? 1.4 : 1));
    pc.followers = addFans(pc, d);
    say("Followers", `${up(d)}${d < 0 ? "-" : ""}${count(Math.abs(d))}`);
  }
  if (fx.pay) {
    const d = Math.round((2000 + pc.followers * 0.012) * diff(state, "income"));
    pc.cash += d;
    say("Fee", `+${money(d)}`);
  }
  if (fx.cash) {
    // (a big sum when he earns big: a share of a week's wage is the least it can be)
    const d = Math.round(fx.cash);
    pc.cash += d;
    say("Money", `${up(d)}${money(d)}`);
  }
  if (fx.edge) (pc.edge = 1), say("Next match", "sharper");
  if (fx.pro || fx.heart || fx.showman) pc.traits = shiftTraits(pc.traits, fx);
  const n = nudgeOf(fx);
  if (n.crowd) pc.crowd = clamp(crowdOf(pc) + n.crowd, 0, 100);
  if (n.media) pc.media = clamp(mediaOf(pc) + n.media, 0, 100);
  if (Math.abs(n.crowd) >= 1.5) say("Supporters", `${up(n.crowd)}${Math.round(n.crowd)}`);
  if (Math.abs(n.media) >= 1.5) say("Press", `${up(n.media)}${Math.round(n.media)}`);
  s = { ...s, pc };
  if (fx.xp) {
    const r = gainXp(s, fx.xp, { training: true });
    s = r.state;
    say("XP", `+${r.gained}`);
  }
  if (mainTrait(s.pc) !== mainTrait(pc0)) s = setPc(s, { traitChanged: mainTrait(s.pc) });
  return { state: s, lines };
}

// ── Free afternoons ──────────────────────────────────────────────────────────
export const ACTS_A_WEEK = 2, DRILLS_A_WEEK = 3;
const weekKey = (s) => `${s.currentSeason}:${s.currentWeek}`;
export const weekOf = (state) => (state.pc.week?.key === weekKey(state) ? state.pc.week : { key: weekKey(state), drills: 0, acts: 0, done: [] });
export function activityBlock(state, a) {
  const pc = state.pc;
  if (weekOf(state).acts >= ACTS_A_WEEK) return "No free afternoons left this week";
  if ((weekOf(state).done || []).includes(a.id)) return "Done this week";
  if (a.cost > pc.cash) return `Costs ${money(a.cost)}`;
  if (a.needFans && pc.followers < a.needFans) return `Needs ${count(a.needFans)} followers`;
  if (a.needCar && !goods(pc).some((g) => g.type === "car" && g.icon !== "bicycle" && g.icon !== "boat" && g.icon !== "airplane")) return "Needs a car";
  if (a.needMentor && !pc.mentor) return "Needs a mentor";
  if ((a.fx.energy || 0) < 0 && (myPlayer(state)?.fitness ?? 100) + a.fx.energy < 25) return "Too tired";
  return null;
}
export function doActivity(state, id) {
  const a = ACTIVITIES.find((x) => x.id === id);
  if (!a || activityBlock(state, a)) return state;
  const w = weekOf(state), n = (state.pc.flags?.acts || 0) + 1;
  let s = setPc(state, { cash: state.pc.cash - a.cost, week: { ...w, acts: w.acts + 1, done: [...(w.done || []), id] }, flags: { ...state.pc.flags, acts: n } });
  const r = applyFx(s, a.fx);
  s = r.state;
  let twist = null;
  if (a.risk && roll(weekKey(state), id, n) < a.risk) {
    const t = applyFx(s, { manager: -5, fans: 0.02, mood: -4 });
    s = t.state;
    twist = "Somebody filmed it. The clip is everywhere by breakfast, and the manager has seen it.";
    r.lines.push(...t.lines);
  }
  return setPc(s, { report: { kind: "activity", title: a.name, icon: a.icon, text: twist || a.text, lines: r.lines, bad: !!twist, n: (state.pc.report?.n || 0) + 1 } });
}

// ── Drills ───────────────────────────────────────────────────────────────────
export const drillEnergy = (d) => (d.kind === "penalty" || d.kind === "freekick" || d.kind === "corner" || d.kind === "keeperPen" ? 3 : 5);
export const drillsAWeek = (pc) => DRILLS_A_WEEK + (hasPerk(pc, "overtime") ? 1 : 0);
export function drillBlock(state) {
  const me = myPlayer(state);
  if (weekOf(state).drills >= drillsAWeek(state.pc)) return `${drillsAWeek(state.pc) > 3 ? "Four" : "Three"} sessions a week is the limit`;
  if (me?.injured > 0) return "Not while he's injured";
  if ((me?.fitness ?? 100) < 35) return "Too tired to train";
  return null;
}
export const GRADES = [["A", 3], ["B", 2], ["C", 1], ["D", 0]];
/** score 0..3: how the coaches marked it (engine/arcadeDrills.js drillMark) */
export function doDrill(state, id, score, { auto = false } = {}) {
  const d = DRILL[id];
  if (!d || drillBlock(state)) return state;
  const w = weekOf(state), grade = GRADES.find(([, n]) => score >= n)?.[0] || "D", k = [0.55, 0.8, 1.05, 1.35][clamp(Math.round(score), 0, 3)], gym = 1 + comforts(state.pc).gym * 0.05;
  let s = setPc(state, { week: { ...w, drills: w.drills + 1 }, drillBest: { ...state.pc.drillBest, [id]: Math.max(state.pc.drillBest?.[id] || 0, score) } });
  const r = gainXp(s, 46 * k * gym, { training: true });
  s = withMe(r.state, (p) => ({ fitness: clamp((p.fitness ?? 100) - drillEnergy(d), 20, 100) }));
  // The attributes he worked on creep up by themselves
  const lines = [{ label: "XP", value: `+${r.gained}`, good: true }, { label: "Energy", value: `-${drillEnergy(d)}`, good: false }], prog = { ...(s.pc.drillProg || {}) }, attrs = { ...s.pc.attrs };
  d.attrs.forEach((a) => {
    prog[a] = (prog[a] || 0) + 0.1 * k * diff(state, "training") * (attrs[a] >= 85 ? 0.35 : attrs[a] >= 75 ? 0.6 : 1);
    if (prog[a] >= 1 && attrs[a] < 99) {
      prog[a] -= 1;
      attrs[a] += 1;
      lines.push({ label: a, attr: a, value: "+1", good: true });
    }
  });
  s = setPc(s, { attrs, drillProg: prog, manager: clamp(s.pc.manager + (score >= 2 ? 0.5 : 0.15) * diff(state, "trustUp"), 0, 100), traits: shiftTraits(s.pc.traits, { pro: 0.5 }) });
  return setPc(s, { report: { kind: "drill", title: `${d.name}: grade ${grade}`, icon: d.icon, text: auto ? "The coaches ran it. It went as well as your best one." : ["Not his day. Tomorrow then.", "Something to build on.", "Sharp. The coaches nod.", "Everything came off. People stopped to watch."][clamp(Math.round(score), 0, 3)], lines, n: (state.pc.report?.n || 0) + 1 } });
}

// ── The shop ─────────────────────────────────────────────────────────────────
export function buy(state, id) {
  const pc = state.pc, g = GOOD[id];
  if (!g || pc.goods.includes(id) || pc.cash < g.price) return state;
  const s = setPc(state, { cash: pc.cash - g.price, goods: [...pc.goods, id] });
  return withMe(s, (p) => ({ morale: clamp((p.morale ?? 75) + (g.mood || 0), 5, 100) }));
}
export function sell(state, id) {
  const pc = state.pc, g = GOOD[id];
  if (!g || !pc.goods.includes(id)) return state;
  return setPc(state, { cash: pc.cash + Math.round(g.price / 2), goods: pc.goods.filter((x) => x !== id) });
}
export const homeCost = (pc, h) => Math.max(0, h.price - Math.round(homeOf(pc).price * 0.8));
export function moveHome(state, id) {
  const pc = state.pc, h = HOMES.find((x) => x.id === id);
  if (!h || pc.home === id || HOMES.indexOf(h) <= HOMES.indexOf(homeOf(pc)) || pc.cash < homeCost(pc, h)) return state;
  let s = setPc(state, { cash: pc.cash - homeCost(pc, h), home: id });
  s = setPc(s, post(s.pc, s, s.pc.short, `New front door. ${h.name}, sweet ${h.name.toLowerCase()}.`, "good"));
  return withMe(s, (p) => ({ morale: clamp((p.morale ?? 75) + h.mood + 2, 5, 100) }));
}
export function boots(state, id) {
  const pc = state.pc, b = BOOTS.find((x) => x.id === id);
  if (!b) return state;
  if (b.need === "bootdeal" && !pc.sponsors.some((x) => x.boots)) return state;
  if (pc.bootsOwned.includes(id) || b.need) return setPc(state, { boots: id, bootsOwned: [...new Set([...pc.bootsOwned, id])] });
  if (pc.cash < b.price) return state;
  return setPc(state, { cash: pc.cash - b.price, boots: id, bootsOwned: [...pc.bootsOwned, id] });
}

// ── Story events ─────────────────────────────────────────────────────────────
// when(c) with c = { s, pc, me, ovr, form, trait, wk, len }; choices: [label, fx, what happens]
const EVENTS = [
  { id: "landlady", once: true, when: (c) => c.pc.home === "digs", title: "Joan's rules", text: "Your landlady has found the washing-up again. She's standing in the kitchen with a tea towel.", choices: [["Wash up. All of it.", { mood: 2, heart: 2 }, "She makes you a pie. Best pie in the league."], ["Say you're saving your hands for the match", { mood: 1, showman: 2 }, "She doesn't laugh. She does later, on the phone to her sister."]] },
  { id: "extra", when: () => true, title: "One more ball", text: "Training is done, the others are in the showers. The coach is still collecting balls and looks your way.", choices: [["Stay another half hour", { xp: 35, energy: -6, manager: 1, pro: 2 }, "Left foot, right foot, left foot. The manager watched from his window."], ["Rest: match in a few days", { energy: 5 }, "Sensible. The legs say thank you."]] },
  { id: "benchtalk", when: (c) => c.pc.log[0] && !c.pc.log[0].started, title: "On the bench again", text: "The team sheet goes up and your name is at the bottom of it. A reporter asks how you feel about that.", choices: [["\"I'll show him in training.\"", { manager: 3, xp: 15, pro: 2 }, "The manager reads it over his coffee and nods."], ["\"I should be playing.\"", { manager: -4, fans: 0.02, showman: 3 }, "It makes the back page. It also makes the manager's office."], ["\"The team comes first.\"", { team: 3, heart: 2 }, "The captain slaps you on the back at lunch."]] },
  { id: "kidfan", when: (c) => c.pc.followers > 5000, title: "Shirt off your back", text: "A kid at the gate holds a cardboard sign: 'Can I have your shirt?' It's four degrees out.", choices: [["Hand it over", { fans: 0.03, heart: 3, mood: 3 }, "The photo has a hundred thousand likes by the evening."], ["Sign the sign and promise the next one", { fans: 0.01, heart: 1 }, "He holds you to it. He has your name written down."]] },
  { id: "teammate", when: () => true, title: "A quiet word", text: "One of the younger lads hasn't slept for a week: his form's gone and so has his girlfriend. He sits next to you on the bus.", choices: [["Headphones off, talk it through", { team: 5, heart: 3, energy: -2 }, "He scores in the next reserve game and points at you."], ["Tell him to see the club doctor", { team: 1, pro: 1 }, "Good advice, briefly given."]] },
  { id: "gossip", when: (c) => c.pc.followers > 100000, title: "The gossip page", text: "A paper says you've moved in with a pop star. You've met her once. She was asking for directions.", choices: [["Post a joke about it", { fans: 0.04, showman: 3 }, "She reposts it. Now the story has legs."], ["Say nothing", { pro: 2 }, "By Thursday they've moved in with somebody else."], ["Call a lawyer", { cash: -8000, mood: 1 }, "A correction appears, eleven lines from the bottom of page 34."]] },
  { id: "bet", when: () => true, title: "Crossbar challenge", text: "Three team-mates, one crossbar, a very expensive dinner for the loser.", choices: [["You're on", { team: 3, mood: 3, showman: 1, gamble: 1500 }, null], ["Hold their coats", { mood: 1 }, "You watch the keeper win. Nobody can explain it."]] },
  { id: "injuryrisk", when: (c) => (c.me.fitness ?? 100) < 62, title: "Tight hamstring", text: "It isn't sore. It's just there. The physio can tape it, or you can sit out today's session.", choices: [["Sit it out", { energy: 14, manager: -0.5 }, "Ice, heat, ice. By the weekend it's gone."], ["Tape it and train", { xp: 30, energy: -8, pro: 1, hurt: 0.16 }, "It holds. Just."]] },
  { id: "tattoo", once: true, when: (c) => c.pc.followers > 20000, title: "Ink", text: "The dressing room has decided you need a tattoo. They have opinions about what.", choices: [["Your debut date, on the forearm", { mood: 3, fans: 0.02, cash: -400 }, "Clean lines. Mum cries, then asks if it washes off."], ["The team's idea", { team: 5, mood: 2, cash: -400, showman: 2 }, "It's a duck in football boots. Nobody will say why."], ["No thanks", { pro: 1 }, "The duck goes on the kit man instead."]] },
  { id: "charityball", when: (c) => c.pc.followers > 50000, title: "Hospital wing", text: "The children's hospital is short of money for a new scanner. They ask for your time; they'd take your money too.", choices: [["Give a week's wages", { wages: -1, fans: 0.04, heart: 5, mood: 4 }, "They name a teddy bear after you. It's a very big bear."], ["Give an afternoon", { fans: 0.02, heart: 3, energy: -3 }, "You lose at table football to a girl with one arm in plaster."]] },
  { id: "mentor", once: true, when: (c) => !c.pc.mentor && c.wk > 3 && c.me.age <= 24, title: "The old pro", text: "{vet} has two hundred more games than anyone in the room. After training he throws you a ball: \"Do you want to know what you're doing wrong?\"", choices: [["\"Everything, probably. Tell me.\"", { mentor: 1, xp: 40, team: 2, pro: 2 }, "He's your mentor now: a session with him is one of your free afternoons."], ["\"I'm fine, thanks.\"", { showman: 2 }, "He shrugs. The offer doesn't come twice."]] },
  { id: "boo", when: (c) => c.form < 6.3 && c.pc.log.length > 3, title: "Whistles", text: "A misplaced pass, and a few whistles from the corner of the main stand. You heard them.", choices: [["Applaud them at the end", { fans: 0.01, mood: -2, heart: 2 }, "Some of them clap back."], ["Finger to the ear", { fans: 0.03, mood: 3, manager: -3, showman: 4 }, "Half the ground loves it. The other half was the point."], ["Head down, work", { xp: 25, pro: 2 }, "Extra session on Monday. And Tuesday."]] },
  { id: "hot", when: (c) => c.form > 7.5 && c.pc.log.length > 3, title: "Everybody wants a word", text: "Every camera in the mixed zone is pointing at you. \"Are you the best player in this league?\"", choices: [["\"Yes.\"", { fans: 0.05, showman: 5, team: -2 }, "Refreshing, says one columnist. Arrogant, says another. Both sell."], ["\"Ask me in May.\"", { fans: 0.02, manager: 2, pro: 2 }, "The manager uses it in his own press conference."], ["\"Look at who gives me the ball.\"", { team: 5, heart: 3 }, "Eleven players see the clip. They keep giving you the ball."]] },
  { id: "carfail", when: (c) => c.pc.goods.some((g) => ["hatch", "saloon"].includes(g)), title: "Won't start", text: "Seven in the morning, training at nine, and the car makes a noise like a kettle.", choices: [["Run in: it's only 8 km", { energy: -5, xp: 20, pro: 2 }, "You arrive first. The kit man lets you in."], ["Ring a team-mate", { team: 2 }, "He sings all the way there."]] },
  { id: "young", when: (c) => c.me.age >= 27 && !c.pc.captain, title: "The next one", text: "An academy boy plays in your position and copies your free-kick run-up. He asks if you'd watch him train.", choices: [["Give him an hour", { heart: 4, team: 3, manager: 2 }, "He has your run-up. He also has your haircut."], ["\"Come back when you've played a match.\"", { showman: 1, team: -2 }, "He remembers that. He's going to be good, too."]] },
  { id: "derbytalk", when: (c) => c.big, title: "Derby week", text: "The kit man hasn't slept, the baker has made the bread in club colours, and somebody asks for a prediction.", choices: [["\"We'll win. I'll score.\"", { fans: 0.04, edge: 1, showman: 4, manager: -1 }, "Well, now you have to."], ["\"It's three points like any other.\"", { pro: 2, manager: 1 }, "Nobody believes you."]] },
  { id: "cook", when: (c) => c.pc.cash > 20000, title: "What footballers eat", text: "The nutritionist has seen your fridge. She'd like a word, and a budget.", choices: [["Hire a cook for the season", { cash: -9000, energy: 10, pro: 2 }, "Things you can't pronounce, and you feel wonderful."], ["\"It's a phase.\"", { mood: 1 }, "It's cereal. It's always been cereal."]] },
  { id: "language", when: (c) => c.pc.origin === "abroad" || c.foreign, once: true, title: "Lost in translation", text: "The team talk is fast, funny and in a language you only half speak.", choices: [["Two lessons a week", { team: 6, manager: 2, energy: -2, heart: 2 }, "In a month you're telling the jokes. They're bad jokes. They're yours."], ["Football is a language", { mood: 1, showman: 1 }, "It is. It doesn't have a word for 'back post', though."]] },
  { id: "docu", once: true, when: (c) => c.pc.followers > 1500000, title: "Lights, camera", text: "A streaming company wants to follow you for a season. Four cameras. Everywhere.", choices: [["Let them in", { followersX: 1.12, cash: 400000, manager: -4, team: -3, showman: 6 }, "Episode three is mostly you looking for your keys. It's number one in nine countries."], ["Not my thing", { manager: 2, pro: 3 }, "They make one about a goalkeeper instead."]] },
  { id: "invest", when: (c) => c.pc.cash > 150000, title: "A sure thing", text: "A friend of a team-mate has a restaurant idea. It involves waffles. He needs an investor.", choices: [["Put in a tenth of your savings", { invest: 0.1, showman: 1 }, null], ["Keep your money", { pro: 1 }, "You'll never know. Probably for the best."]] },
  { id: "referee", when: (c) => c.pc.log[0]?.stats?.yellow, title: "About that card", text: "The replay shows you got the ball. The referee's assessor would like you to say nothing at all.", choices: [["Say nothing at all", { manager: 2, pro: 2 }, "The next fifty-fifty goes your way. Coincidence."], ["Post the replay", { fans: 0.03, showman: 3, cash: -3000 }, "Fined by the league. Two million views."]] },
  { id: "sleep", when: (c) => (c.me.morale ?? 75) < 55, title: "Three in the morning", text: "The ceiling hasn't changed since two. The phone is right there.", choices: [["Ring home", { mood: 8, heart: 2 }, "They were asleep. They don't mind. They never mind."], ["Go for a run", { energy: -7, mood: 4, pro: 1 }, "You see the sun come up over the training ground."]] },
];
EVENTS.push(...STORIES);
export const eventById = (id) => EVENTS.find((e) => e.id === id);

export function rollEvent(state) {
  const pc = state.pc;
  if (pc.event || pc.press) return state;
  const wk = `${state.currentSeason}:${state.currentWeek}`;
  // What he did some weeks ago comes back
  const now = state.currentSeason * 100 + state.currentWeek, due = (pc.chains || []).find((x) => x.at <= now), sequel = due && eventById(due.id);
  if (sequel) return setPc(state, { chains: pc.chains.filter((x) => x !== due), event: { id: sequel.id, title: sequel.title, text: sequel.text, vet: null, choices: sequel.choices.map(([label]) => label) } });
  if (roll(wk, pc.heroId, "event") > 0.34) return state;
  const me = myPlayer(state);
  if (!me) return state;
  const vets = (myClub(state)?.players || []).filter((p) => p.id !== me.id && p.age >= 29).sort((a, b) => b.age - a.age || b.overall - a.overall), vet = vets.find((p) => p.position === me.position) || vets[0];
  const c = { s: state, pc, me, form: form(pc), wk: state.currentWeek, big: false, foreign: !!me.nationality && !!state.leagueData?.country && me.nationality !== state.leagueData.country };
  const open = EVENTS.filter((e) => !e.sequel && !(e.once && pc.done?.[`ev_${e.id}`]) && pc.done?.[`ev_${e.id}`] !== state.currentSeason && !(pc.recentEvents || []).includes(e.id) && (e.id !== "mentor" || vet) && (e.id !== "derbytalk" || nextIsBig(state)) && (() => { try { return e.id === "derbytalk" || e.when(c); } catch { return false; } })());
  const e = pickOf(open, wk, pc.heroId, "which");
  if (!e) return state;
  return setPc(state, { event: { id: e.id, title: e.title, text: e.text.replace("{vet}", vet?.name || "The captain"), vet: vet?.id || null, choices: e.choices.map(([label]) => label) }, recentEvents: [e.id, ...(pc.recentEvents || [])].slice(0, 9) });
}
let bigCheck = () => false;
export const setBigCheck = (f) => (bigCheck = f);
const nextIsBig = (state) => { try { return bigCheck(state); } catch { return false; } };

export function answerEvent(state, i) {
  const ev = state.pc.event, e = ev && eventById(ev.id), ch = e?.choices[i];
  if (!ch) return setPc(state, { event: null });
  const [label, raw] = ch, fx = { ...raw }, wk = `${state.currentSeason}:${state.currentWeek}`;
  let text = ch[2], s = setPc(state, { event: null, done: { ...state.pc.done, [`ev_${ev.id}`]: state.currentSeason } });
  if (fx.gamble) {
    const win = roll(wk, "bet", i) < 0.35 + s.pc.attrs.longShots / 250;
    fx.cash = win ? 0 : -Math.min(s.pc.cash, fx.gamble);
    text = win ? "Second ball, flush off the bar. The keeper is paying." : "Three balls into row Z. Table for four, your name on the bill.";
  }
  if (fx.invest) {
    const put = Math.round(s.pc.cash * fx.invest), r = roll(wk, "invest"), back = r < 0.4 ? 0 : r < 0.75 ? 1.4 : 2.6;
    fx.cash = Math.round(put * back - put);
    text = back === 0 ? `The waffles were good. The location was a roundabout. ${money(put)} gone.` : `People queue round the block. ${money(put)} becomes ${money(put * back)}.`;
  }
  if (fx.wages) fx.cash = Math.round((s.pc.contract?.wage || 0) * fx.wages);
  if (fx.cash < 0) fx.cash = -Math.min(s.pc.cash, -fx.cash);
  if (fx.followersX) s = setPc(s, { followers: addFans(s.pc, s.pc.followers * (fx.followersX - 1)) });
  if (fx.mentor) {
    const v = (myClub(s)?.players || []).find((p) => p.id === ev.vet);
    s = setPc(s, { mentor: v ? { id: v.id, name: v.name, since: s.currentSeason } : { name: "The captain", since: s.currentSeason } });
  }
  if (fx.hurt && roll(wk, "hurt") < fx.hurt) {
    s = withMe(s, () => ({ injured: 2, injuryType: "Hamstring strain", injurySeverity: "minor" }));
    text = "It doesn't hold. Two matches out, and the physio isn't speaking to you.";
  }
  if (fx.next) s = setPc(s, { chains: [...(s.pc.chains || []), { id: fx.next[0], at: state.currentSeason * 100 + state.currentWeek + fx.next[1] }].slice(-6) });
  const r = applyFx(s, fx);
  return setPc(r.state, { report: { kind: "event", title: ev.title, icon: "chatbubbles", text: text || label, lines: r.lines, n: (state.pc.report?.n || 0) + 1 } });
}

// ── Followers ────────────────────────────────────────────────────────────────
export function matchFans(state, h) {
  const pc = state.pc, st = h.stats, w = state.world?.teams?.[String(state.playerTeam)], stage = clamp(((w?.rating || 65) - 50) / 32, 0.15, 1.3), show = 1 + clamp((pc.traits.showman - 30) / 160, 0, 0.45);
  const heat = st.goals * 1.6 + st.assists * 0.9 + st.saves * 0.25 + (h.motm ? 1.4 : 0) + Math.max(-0.8, (h.rating || 6) - 6.6) * 0.9 + (st.goals >= 3 ? 3 : 0) + (h.big ? 0.5 : 0) - (st.red ? 0.5 : 0);
  if (!h.played) return 0;
  const base = 500 + Math.pow(Math.max(100, pc.followers), 0.74) * 0.9, d = base * heat * stage * show * mediaRate(pc) * comforts(pc).fame * (hasPerk(pc, "fanfav") ? 1.35 : 1) * 0.5;
  return addFans(pc, d) - pc.followers;
}

// ── Season goals (set by the manager; more and harder with the difficulty) ───
const G = (id, text, kind, target, extra = {}) => ({ id, text, kind, target, ...extra });
export function setGoals(state) {
  const pc = state.pc, d = difficultyId(state), mains = { easy: 1, normal: 2, hard: 3, extreme: 4 }[d], sides = { easy: 2, normal: 3, hard: 3, extreme: 4 }[d], sq = 1 + diff(state, "squeeze"), len = getSeasonLength(state), kind = kindOf(pc), ovr = overallOf(pc);
  const club = myClub(state), top = [...(club?.players || [])].filter((p) => p.id !== pc.heroId).sort((a, b) => b.overall - a.overall).slice(0, 11), lvl = top.reduce((a, p) => a + p.overall, 0) / Math.max(1, top.length), place = clamp(0.62 + (ovr - lvl) * 0.045, 0.3, 0.92);
  const n = (v) => Math.max(1, Math.round(v * sq)), g90 = { ST: 0.42, W: 0.28, CAM: 0.26, CM: 0.16, CDM: 0.07, FB: 0.06, CB: 0.06 }[kind] || 0, a90 = { ST: 0.12, W: 0.2, CAM: 0.22, CM: 0.16, CDM: 0.09, FB: 0.15, CB: 0.03 }[kind] || 0;
  // (came during the season: what's left of it, and only what he does here counts)
  const part = shareHere(state), games = len * place * part, up = (v) => n(v * part), many = (v, one, more) => `${v} ${v === 1 ? one : more}`;
  const pool = [G("apps", `Play ${many(Math.min(Math.round(len * part), n(games)), "match", "matches")}`, "apps", Math.max(1, Math.min(Math.round(len * part), n(games))))];
  if (g90) pool.push(G("goals", `Score ${n(games * g90)} goal${n(games * g90) === 1 ? "" : "s"}`, "goals", n(games * g90)));
  if (a90) pool.push(G("assists", `Set up ${n(games * a90)} goal${n(games * a90) === 1 ? "" : "s"}`, "assists", n(games * a90)));
  if (["GK", "CB", "FB", "CDM"].includes(kind)) pool.push(G("clean", `Keep ${many(n(games * 0.24), "clean sheet", "clean sheets")}`, "cleanSheets", n(games * 0.24)));
  if (kind === "GK") pool.push(G("saves", `Make ${n(games * 1.9)} saves`, "saves", n(games * 1.9)));
  if (["CB", "FB", "CDM"].includes(kind)) pool.push(G("won", `Win the ball ${n(games * 1.6)} times`, "won", n(games * 1.6)));
  if (["CM", "CAM", "W"].includes(kind)) pool.push(G("keys", `Create ${n(games * 0.4)} chance${n(games * 0.4) === 1 ? "" : "s"}`, "keyPasses", n(games * 0.4)));
  const rate = Math.round((6.8 + diff(state, "squeeze") * 2) * 10) / 10;
  pool.push(G("rating", `Average rating of ${rate.toFixed(1)}`, "rating", rate), G("motm", `Man of the match ${many(n(games * 0.09 + 1), "time", "times")}`, "motm", n(games * 0.09 + 1)), G("level", `Reach level ${pc.level + up(8)}`, "level", pc.level + up(8)), G("ovr", `Reach ${Math.min(97, ovr + up(3))} overall`, "ovr", Math.min(97, ovr + up(3))), G("fans", `${count(niceFans(pc.followers * (1.5 + (sq - 1))))} followers`, "followers", niceFans(pc.followers * (1.5 + (sq - 1)))), G("trust", "End the season with the manager's trust above 60", "manager", 60));
  const list = [...pool.slice(0, mains), ...pool.slice(mains).sort((a, b) => roll(state.currentSeason, a.id, pc.heroId, "goal") - roll(state.currentSeason, b.id, pc.heroId, "goal")).slice(0, sides)];
  return setPc(state, { goals: list.map((g, i) => ({ ...g, here: true, ...(g.kind === "rating" ? { min: Math.max(3, Math.round(8 * part)) } : {}), main: i < mains, xp: i < mains ? 220 : 130, cash: Math.round((pc.contract?.wage || 1000) * (i < mains ? 3 : 1.2) * diff(state, "income")) })), goalsSeason: state.currentSeason });
}
const niceFans = (v) => {
  const p = 10 ** Math.max(2, Math.floor(Math.log10(Math.max(100, v))) - 1);
  return Math.ceil(v / p) * p;
};
export function goalProgress(state, g, season = state.currentSeason) {
  // (goals from before clubs were counted apart go on as they were set: on the whole season)
  const pc = state.pc, l = g.here && season === state.currentSeason ? hereLine(state) : seasonLine(state, season), v = g.kind === "level" ? pc.level : g.kind === "ovr" ? overallOf(pc) : g.kind === "followers" ? pc.followers : g.kind === "manager" ? Math.round(pc.manager) : l[g.kind] || 0;
  return { value: v, done: v >= g.target && (g.kind !== "rating" || l.apps >= (g.min || 8)), share: clamp(v / g.target, 0, 1), text: g.kind === "rating" ? (v ? v.toFixed(2) : "–") : g.kind === "followers" ? count(v) : String(v) };
}
/** At the end of the season: paid, and the manager remembers. */
export function closeGoals(state) {
  let s = state;
  const out = (state.pc.goals || []).map((g) => ({ ...g, ...goalProgress(state, g), want: g.text })), met = out.filter((g) => g.done);
  met.forEach((g) => (s = gainXp(setPc(s, { cash: s.pc.cash + g.cash }), g.xp, { src: "g" }).state));
  const mains = out.filter((g) => g.main), d = mains.reduce((a, g) => a + (g.done ? 6 * diff(state, "trustUp") : -8 * diff(state, "trustDown")), 0) / Math.max(1, mains.length) * 1.4;
  s = setPc(s, { manager: clamp(s.pc.manager + d, 5, 100), goals: [], lastGoals: out.map(({ id, want, main, done }) => ({ id, text: want, main, done })) });
  return { state: s, goals: out, met: met.length };
}

// ── Achievements ─────────────────────────────────────────────────────────────
export function checkAchievements(state) {
  const have = state.pc.achieved || {}, t = careerTotals(state), kind = kindOf(state.pc), fresh = ACHIEVEMENTS.filter((a) => !have[a.id] && isFor(a.who, kind) && (() => { try { return a.have(t); } catch { return false; } })());
  if (!fresh.length) return state;
  let s = setPc(state, { achieved: { ...have, ...Object.fromEntries(fresh.map((a) => [a.id, { s: state.currentSeason, w: state.currentWeek }])) } });
  fresh.forEach((a) => (s = gainXp(s, TIER_STYLE[a.tier].xp).state));
  // Coins go through the same book as the manager's (coinRewards.js), paid into the shared purse
  const book = s.coinBook || {}, earned = [...(book.earned || []), ...fresh.map((a) => ({ id: `pc_${a.id}_${s.pc.heroId}`, key: `pc|${a.id}`, title: `Player career: ${a.name}`, coins: devOn(s) ? 0 : TIER_STYLE[a.tier].coins, season: s.currentSeason, week: s.currentWeek, paid: devOn(s) }))];
  s = { ...s, coinBook: { ...book, earned } };
  return setPc(s, { unlocked: [...(s.pc.unlocked || []), ...fresh.map((a) => a.id)].slice(-6) });
}
export { ORIGIN, lineOf, isKeeper, pcMail };
