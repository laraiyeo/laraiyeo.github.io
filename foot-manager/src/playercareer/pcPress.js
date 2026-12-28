/**
 * pcPress.js — press conferences: the player in front of the microphones.
 *
 * Before a big match when he matters to the team, after one he played well (or
 * that people will talk about anyway). Two or three questions about what is
 * really going on: the opponents, his form, the rival, the run they're on, the
 * contract, the goal he has just scored, what he promised last time. Each
 * answer does a little to the manager, the dressing room, the supporters or the
 * papers; some are promises, and those are held against him.
 *   pc.press    = { conf: before | after, title, sub, qs: [{ text, choices: [{ label, promise? }] }], i, picks: [] }
 *   pc.promises = [{ id, text, s, w, matchId? }]    open ones
 *   pc.kept     = [{ text, s, w, ok }]              what became of the others
 */
import { clamp, form, isKeeper, kindOf, money, myClub, myPlayer, overallOf, pickOf, post, roll, seasonLine } from "./pcCore";
import { applyFx } from "./pcLife";
import { heroDay, isBigMatch, opponentOf } from "./pcMatch";
import { rivalTable } from "./pcRivals";
import { getSeasonLength } from "../utils/weekFlow";
import { isDerby } from "../utils/fans";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const same = (a, b) => String(a) === String(b);
const stamp = (s) => s.currentSeason * 100 + s.currentWeek;
const DEF = new Set(["GK", "CB", "FB", "CDM"]);

// ── Does anybody want to hear from him? ──────────────────────────────────────
/** { ok, why }: captain, one of the three best, a star or key player, or the manager's man; and he has to be playing. */
export function importance(state) {
  const pc = state.pc, club = myClub(state), me = myPlayer(state);
  if (!club || !me) return { ok: false, why: "" };
  const rank = 1 + club.players.filter((p) => p.id !== me.id && !p.loanedOut && p.overall > me.overall).length;
  const last = (pc.log || []).filter((l) => !l.nation && l.comp !== "Friendly").slice(0, 6), plays = last.length < 3 || last.filter((l) => l.started).length >= last.length / 2;
  const why = pc.captain ? "captain" : rank <= 3 ? "one of the best three in the squad" : ["star", "key"].includes(pc.contract?.role) ? "a key player" : pc.manager >= 75 ? "the manager's man" : "";
  return { ok: !!why && plays, why };
}
/** Unbeaten or winless, and for how long: { kind: "won" | "unbeaten" | "lost" | "winless", n } */
function runOf(pc) {
  const list = (pc.log || []).filter((l) => !l.nation && l.comp !== "Friendly"), n = (ok) => { const i = list.findIndex((l) => !ok(l)); return i < 0 ? list.length : i; };
  const won = n((l) => l.won), unbeaten = n((l) => l.won || l.drew), winless = n((l) => !l.won), lost = n((l) => !l.won && !l.drew);
  if (won >= 3) return { kind: "won", n: won };
  if (unbeaten >= 5) return { kind: "unbeaten", n: unbeaten };
  if (lost >= 3) return { kind: "lost", n: lost };
  if (winless >= 4) return { kind: "winless", n: winless };
  return null;
}
/** Matches in a row he has scored in. */
const hotOf = (pc) => { const list = (pc.log || []).filter((l) => l.played && l.comp !== "Friendly"), i = list.findIndex((l) => !l.goals); return i < 0 ? list.length : i; };
const placeOf = (state) => {
  const rows = [...(state.league || [])].sort((a, b) => b.points - a.points || (b.goalDifference ?? b.gf - b.ga ?? 0) - (a.goalDifference ?? a.gf - a.ga ?? 0)), i = rows.findIndex((r) => same(r.teamId, state.playerTeam));
  return i < 0 ? null : { rank: i + 1, of: rows.length, behind: (rows[0]?.points || 0) - (rows[i].points || 0) };
};
/** Why this match is a big one, in the reporters' words (or null). */
function occasion(state, m, opp) {
  const pc = state.pc, me = myClub(state);
  if (!m || !opp || m.isFriendly) return null;
  const round = String(m.round || ""), final = m.isCup && /final/i.test(round) && !/semi|quarter|1\/|round/i.test(round), riv = rivalTable(state).find((r) => r.rival.kind === "league" && r.team && same(r.team.id, opp.id)), place = placeOf(state), left = getSeasonLength(state) - state.currentWeek;
  if (final) return { id: "final", title: `The ${m.competition || "cup"} final` };
  if (isDerby(me, opp)) return { id: "derby", title: `Derby against ${opp.name}` };
  if (riv) return { id: "rival", title: `You against ${riv.player.name}`, rival: riv };
  if ((pc.clubs || []).slice(1).some((c) => same(c.teamId, opp.id))) return { id: "ex", title: `Back to face ${opp.name}` };
  if (m.isCup && /semi|quarter/i.test(round)) return { id: "cup", title: `${m.competition || "Cup"}: ${round}` };
  if (!m.isCup && place && left <= 5 && state.currentWeek > 8 && (place.rank <= 3 && place.behind <= 6)) return { id: "title", title: `${left + 1} to go in the title race` };
  if (!m.isCup && place && left <= 5 && state.currentWeek > 8 && place.rank > place.of - 5) return { id: "drop", title: "A match to stay up" };
  if (isBigMatch(state, m)) return { id: m.isCup ? "cup" : "giant", title: m.isCup ? `${m.competition || "Cup"}${round ? `: ${round}` : ""}` : `${opp.name} are the favourites` };
  return null;
}

// ── The questions ────────────────────────────────────────────────────────────
// when(c) → is it about something real; ask(c) → the question; a(c) → [[answer, fx, promise?], …]
// (`first` ones open the conference; the rest are picked by `w`)
const win = (c) => ({ id: "win", text: `beat ${c.opp}`, matchId: c.m?.id });
const goal = (c) => (c.def ? { id: "clean", text: `keep ${c.opp} out`, matchId: c.m?.id } : { id: "score", text: `score against ${c.opp}`, matchId: c.m?.id });
const BEFORE = [
  { id: "final", first: "final", ask: (c) => `One match, one cup. How did you sleep, ${c.last}?`, a: (c) => [["Like a baby. Awake every two hours.", { crowd: 2, fans: 0.01, team: 1 }], ["We haven't come all this way to look at it.", { crowd: 3, showman: 1 }, win(c)], ["Ask me on Sunday. Today I'm only thinking about our plan.", { manager: 2, pro: 1 }]] },
  { id: "derby", first: "derby", ask: (c) => `${c.opp} on the other side of the tunnel. What does this one mean to you?`, a: (c) => [["Everything. People here will talk about it until the next one.", { crowd: 4, heart: 1 }], ["Three points. The same as last week's.", { manager: 2, crowd: -2 }], ["They should enjoy the coach trip. It's the best part of their day.", { crowd: 4, media: 2, manager: -1, showman: 2 }, win(c)]] },
  { id: "rival", first: "rival", ask: (c) => `${c.riv.player.name} has ${c.def ? `${c.riv.theirs.cleanSheets} clean sheets` : `${c.riv.theirs.goals} goal${c.riv.theirs.goals === 1 ? "" : "s"}`}, you have ${c.def ? c.riv.mine.cleanSheets : c.riv.mine.goals}. Who's better?`, a: (c) => [["He's having a good season. So am I.", { media: 2, pro: 1 }], ["You'll know in ninety minutes.", { crowd: 2, showman: 2, media: 1 }, goal(c)], ["It's us against them, not me against him.", { team: 2, manager: 1 }]] },
  { id: "ex", first: "ex", ask: (c) => `You know every door in ${c.opp}'s building. Do you celebrate if you score?`, a: () => [["No. They were good to me.", { media: 2, heart: 2 }], ["I play here now. Of course I do.", { crowd: 4, showman: 1 }], ["I have to score first.", { manager: 1, team: 1 }]] },
  { id: "cup", first: "cup", ask: (c) => `The cup: a nice trip, or do you mean to win it?`, a: (c) => [["Nobody here remembers a semi-final. We mean to win it.", { crowd: 3 }, win(c)], ["Round by round. Ask me again next month.", { manager: 2, pro: 1 }], ["The lads who don't always play have earned this one.", { team: 3 }]] },
  { id: "title", first: "title", ask: (c) => (c.place.rank === 1 ? "Top of the table with the finish in sight. Nervous?" : `${c.place.behind} point${c.place.behind === 1 ? "" : "s"} behind. Is it still on?`), a: (c) => [["We look at the next match, not the table.", { manager: 2 }], ["It's ours to win, and we will.", { crowd: 3, media: 1, manager: -1 }, win(c)], ["Nervous is good. Nervous runs faster.", { team: 2, fans: 0.01 }]] },
  { id: "drop", first: "drop", ask: (c) => `${c.place.rank}th of ${c.place.of}. Do you talk about going down in there?`, a: (c) => [["We talk about staying up.", { team: 2, crowd: 2 }], ["Every man has to look at himself. I do.", { manager: 2, pro: 1, crowd: 1 }], ["We win this one, and nobody asks me that again.", { crowd: 3 }, win(c)]] },
  { id: "giant", first: "giant", ask: (c) => `Everybody has ${c.opp} down to win. What do you know that they don't?`, a: (c) => [["That they put their shorts on one leg at a time.", { team: 2, fans: 0.01, crowd: 1 }], ["Our plan. And I'm not telling you.", { manager: 2 }], ["That we're going to beat them.", { crowd: 3, media: 1 }, win(c)]] },
  { id: "run_up", w: 3, when: (c) => c.run?.kind === "won" || c.run?.kind === "unbeaten", ask: (c) => `${c.run.n} ${c.run.kind === "won" ? "wins in a row" : "without defeat"}. How long can this go on?`, a: () => [["Until somebody stops us. I don't see who.", { crowd: 2, media: 2, manager: -1 }], ["It's a run. Runs end the day you admire them.", { manager: 2, pro: 1 }], ["Ask the ones who do the running. I just get the applause.", { team: 2, heart: 1 }]] },
  { id: "run_down", w: 4, when: (c) => c.run?.kind === "lost" || c.run?.kind === "winless", ask: (c) => `${c.run.n} ${c.run.kind === "lost" ? "defeats in a row" : "without a win"}. Is something broken?`, a: () => [["No. We're close, and we stay together.", { team: 3 }], ["I haven't been good enough either. That changes.", { manager: 2, crowd: 2, mood: -1 }], ["Ask the man who picks the team.", { manager: -4, media: 2, showman: 1 }]] },
  { id: "scoring", w: 3, when: (c) => !c.def && c.hot >= 3, ask: (c) => `You've scored in ${c.hot} in a row. Do you ever think about it stopping?`, a: (c) => [["I do now, thank you.", { media: 2, fans: 0.01 }], ["It won't stop this week.", { crowd: 3, showman: 1 }, goal(c)], ["If somebody else scores and we win, fine by me.", { team: 3, heart: 1 }]] },
  { id: "dry", w: 3, when: (c) => ["ST", "W", "CAM"].includes(c.kind) && c.dry >= 5, ask: (c) => `${c.dry} matches without a goal. Does the net look smaller?`, a: (c) => [["It looks the same. I've been aiming at the keeper.", { media: 2, fans: 0.01 }], ["I get there. It'll drop. It always drops.", { pro: 1, mood: 1, manager: 1 }], ["This is the one. You can write that down.", { crowd: 2, showman: 1 }, goal(c)]] },
  { id: "contract", w: 3, when: (c) => c.left <= 0 && !c.pc.loan, ask: () => "Your contract runs out in the summer. Will you still be here?", a: () => [["My agent talks about contracts. I talk about football.", { manager: 1, pro: 1 }], ["I want to stay. It's as simple as that.", { crowd: 4, heart: 1 }, { id: "stay", text: "stay at the club" }], ["Let's see who wants me most.", { media: 3, crowd: -3, manager: -1 }]] },
  { id: "wantsout", w: 4, when: (c) => c.pc.request === "transfer", ask: () => "You've asked to leave. Why should they cheer you this week?", a: () => [["Because I'll run for them until the last day.", { crowd: 3, team: 1 }], ["They pay for the ticket. They can do what they like.", { crowd: -2, media: 2 }], ["It isn't about the people here. It never was.", { crowd: 2, media: 1, heart: 1 }]] },
  { id: "armband", w: 2, when: (c) => c.pc.captain, ask: () => "What does a captain say in there before a day like this?", a: () => [["Very little. They know.", { team: 2, manager: 1 }], ["That I'll be the first one to run.", { crowd: 2, team: 1, pro: 1 }], ["That the last one out buys the coffee.", { team: 3, media: 1 }]] },
  { id: "form", w: 2, when: (c) => c.form >= 7.3, ask: (c) => `An average of ${c.form.toFixed(1)} over your last five. What have you changed?`, a: () => [["Nothing. That's the secret.", { media: 2 }], ["The people next to me. They're better than you write.", { team: 3 }], ["An extra hour when the others go home.", { manager: 2, pro: 1 }]] },
  { id: "young", w: 1, when: (c) => c.me.age <= 20, ask: (c) => `You're ${c.me.age}. Is this too big, too soon?`, a: () => [["Nobody has asked the ball how old I am.", { media: 2, crowd: 1, showman: 1 }], ["The older ones look after me. I listen.", { team: 2, manager: 1 }]] },
  { id: "plain", w: 0.6, when: () => true, ask: (c) => `What do you expect from ${c.opp}?`, a: () => [["A hard afternoon. For both of us.", { manager: 1, media: 1 }], ["That they'll have two men on me. That leaves somebody free.", { team: 2, crowd: 1 }]] },
];
const AFTER = [
  { id: "hat", first: true, when: (c) => c.h.stats.goals >= 3, ask: (c) => `${c.h.stats.goals} goals. Where does the ball go?`, a: () => [["Next to the others. I'm buying a longer shelf.", { fans: 0.02, showman: 2, media: 2 }], ["All of them have signed it. It's theirs too.", { team: 4, heart: 1 }], ["To my mum. She'll use it for the garden.", { crowd: 3, media: 2 }]] },
  { id: "kept", first: true, when: (c) => c.said?.ok, ask: (c) => `You told us you'd ${c.said.text}. You did. Should we get your lottery numbers?`, a: () => [["I only promise what I've trained for.", { manager: 2, pro: 1, media: 1 }], ["Write down the next one: we're not finished.", { crowd: 3, showman: 1 }], ["I was lucky, and I had ten good men with me.", { team: 3, heart: 1 }]] },
  { id: "broken", first: true, when: (c) => c.said && !c.said.ok, ask: (c) => `You told us you'd ${c.said.text}. It didn't happen. Regret saying it?`, a: () => [["No. I'd rather aim and miss.", { crowd: 2, media: 1 }], ["Yes. I should talk with my feet.", { manager: 2, pro: 1 }], ["I said it to you. I meant it for them in there.", { team: 2, media: -1 }]] },
  { id: "red", first: true, when: (c) => c.h.stats.red, ask: () => "A red card. What did you say to the others?", a: () => [["That I'm sorry. They ran for me, and I owe them.", { team: 3, manager: 2 }], ["The referee wanted to be in the photo.", { crowd: 2, media: 2, manager: -2, cash: -1500 }], ["I'll take the ban and come back quieter.", { pro: 2, manager: 1 }]] },
  { id: "best", first: true, when: (c) => c.h.motm, ask: (c) => `Man of the match, ${c.h.rating.toFixed(1)} in the papers. Was that your best yet?`, a: () => [["The best one is always the next one.", { manager: 2, pro: 1 }], ["It's up there. I'll allow myself a dessert.", { fans: 0.01, media: 2, mood: 2 }], ["Give it to the lad next to me. He covered every hole I left.", { team: 4, heart: 1 }]] },
  { id: "winner", first: true, when: (c) => c.h.stats.goals > 0 && c.h.won && c.h.us - c.h.them === 1, ask: (c) => `One goal in it, and ${c.h.stats.goals > 1 ? "you scored two" : "one of them was yours"}. What went through your head?`, a: () => [["Left or right. I took the other one.", { media: 2, fans: 0.01 }], ["Nothing. That's when it works.", { crowd: 1, pro: 1, manager: 1 }], ["The pass. Did you see the pass?", { team: 3 }]] },
  { id: "saves", first: true, when: (c) => c.gk && c.h.rating >= 7.4, ask: (c) => (c.h.them === 0 ? "Nothing got past you. Did you enjoy that?" : `${c.h.stats.saves} saves. Did they leave you alone out there?`), a: () => [["I enjoy it when I've got nothing to do. Today I had a job.", { media: 2, crowd: 1 }], ["The defenders threw themselves at everything. Write about them.", { team: 4 }], ["I'll look at the one I didn't hold.", { manager: 2, pro: 1 }]] },
  { id: "wall", first: true, when: (c) => c.def && !c.gk && c.h.them === 0 && c.h.rating >= 7.2, ask: () => "Another clean sheet at the back. Who's shouting loudest?", a: () => [["Me. My throat is finished.", { team: 2, media: 1 }], ["Nobody has to. We know where the others stand.", { manager: 2, team: 1 }], ["The bench. They've never been so bored.", { media: 2, fans: 0.01 }]] },
  { id: "bigwin", first: true, when: (c) => c.h.big && c.h.won, ask: (c) => `${c.h.us}-${c.h.them} against ${c.opp}. How loud was it in there?`, a: () => [["You could have heard it at their place.", { crowd: 3, showman: 1 }], ["Loud for ten minutes. Then somebody mentioned next week.", { manager: 2, pro: 1 }], ["The kit man cried. He'll deny it.", { team: 3, media: 1 }]] },
  { id: "good", first: true, when: (c) => c.h.rating >= 7.6, ask: (c) => `${c.h.stats.goals ? `${c.h.stats.goals === 1 ? "A goal" : `${c.h.stats.goals} goals`} and a big game` : "A big game from you"}. What's the difference at the moment?`, a: () => [["Sleep. Nobody believes me.", { media: 2 }], ["The manager puts me where it hurts them.", { manager: 3 }], ["I've stopped thinking about you lot.", { crowd: 2, media: -1, showman: 1 }]] },
  { id: "bigloss", first: true, when: (c) => !c.h.won && !c.h.drew, ask: (c) => `Beaten ${c.h.them}-${c.h.us}. What do you say to the people who came to watch?`, a: () => [["Sorry. They sang longer than we ran.", { crowd: 4, mood: -1 }], ["That we'll look at it on Monday and be better on Saturday.", { manager: 2 }], ["That it wasn't my plan we were playing.", { manager: -4, media: 2 }]] },
  { id: "level", first: true, when: () => true, ask: (c) => `${c.h.us}-${c.h.them}. A point won, or two lost?`, a: () => [["Two lost. I don't play for points like that.", { crowd: 2 }], ["Won. Ask me again in May.", { manager: 1, team: 1 }]] },
  { id: "bidder", w: 3, when: (c) => c.bid, ask: (c) => `${c.bid.name} are said to want you. Was that a goodbye present?`, a: () => [["I heard about that from you.", { media: 2 }], ["I'm happy where I am.", { crowd: 4, manager: 1 }, { id: "stay", text: "stay at the club" }], ["It's nice to be wanted.", { media: 2, crowd: -2, showman: 1 }]] },
  { id: "rivalnow", w: 2.4, when: (c) => c.riv?.theirs?.apps >= 3 && c.riv.mine.apps >= 3, ask: (c) => (c.riv.lead >= 0 ? `The numbers have you ahead of ${c.riv.player.name}. Has he rung?` : `${c.riv.player.name} is still ahead of you. Does it itch?`), a: (c) => [[c.riv.lead >= 0 ? "He can have my number. He'll need it." : "Every night, about three.", { media: 2, fans: 0.01, showman: 1 }], ["I don't count his. I count ours.", { team: 2, manager: 1 }], ["At the end of the season I'll be in front. Print it.", { crowd: 2, media: 1 }, { id: "rival", text: `finish the season ahead of ${c.riv.player.name}`, rivalId: c.riv.player.id }]] },
  { id: "country", w: 1.6, when: (c) => c.me.overall >= 74 && !c.pc.nation?.called && c.form >= 7.1 && !c.h.nation, ask: (c) => `Should ${c.pc.nationality}'s coach be watching?`, a: () => [["He has a television. I hope he has.", { media: 2, showman: 1 }], ["I play well here, the rest follows.", { manager: 2 }]] },
  { id: "deal", w: 2.4, when: (c) => c.left <= 0 && !c.pc.loan, ask: () => "Games like that make a new contract dearer. Is that the idea?", a: () => [["That's what my agent said. I told him to be quiet.", { media: 2, crowd: 1 }], ["I'd sign here tomorrow.", { crowd: 4, manager: 1 }, { id: "stay", text: "stay at the club" }], ["The club has my number.", { media: 1, crowd: -1 }]] },
  { id: "table", w: 1.6, when: (c) => c.place && c.wk > 8 && c.place.rank <= 4, ask: (c) => `${["Top", "Second", "Third", "Fourth"][c.place.rank - 1]} in the table. Can we use the word "champions" yet?`, a: () => [["You can. We can't.", { manager: 2 }], ["I've been using it since August.", { crowd: 3, manager: -1, showman: 1 }], ["Only if you pay into the fine box.", { team: 2, media: 1 }]] },
  { id: "tired", w: 1, when: (c) => c.h.energy < 45 && c.h.minutes >= 80, ask: () => "You could hardly walk at the end. Are they asking too much of you?", a: () => [["Ask me to come off and see what happens.", { crowd: 3, pro: 1 }], ["A day off wouldn't hurt. Tell him, will you?", { energy: 4, manager: -1 }]] },
  { id: "mates", w: 0.8, when: () => true, ask: () => "Who in that dressing room gets too little credit?", a: () => [["Whoever washes our shirts.", { team: 2, media: 1 }], ["The bench. They push us every single day.", { team: 3 }], ["Me. Clearly.", { fans: 0.01, showman: 2, team: -1 }]] },
];
const POOL = { before: BEFORE, after: AFTER };

function context(state, more) {
  const pc = state.pc, me = myPlayer(state), kind = kindOf(pc), scored = (pc.log || []).filter((l) => l.played && l.comp !== "Friendly"), i = scored.findIndex((l) => l.goals);
  return {
    s: state, pc, me, kind, gk: isKeeper(pc), def: DEF.has(kind), form: form(pc), last: pc.short.split(" ").pop(), wk: state.currentWeek, run: runOf(pc), hot: hotOf(pc), dry: i < 0 ? scored.length : i, place: placeOf(state), left: (pc.contract?.until || 0) - state.currentSeason,
    riv: rivalTable(state).find((r) => r.rival.kind === "league" && r.player && r.theirs) || null, bid: (pc.offers || []).find((o) => o.kind === "transfer" && !o.dead) || null, said: null, ...more,
  };
}
const usable = (q, c) => { try { return !q.when || !!q.when(c); } catch { return false; } };
/** Builds it: the opening question, and one or two more about something else that's true today. */
function build(state, conf, opening, c, key, n, head) {
  const old = new Set((state.pc.pressSeen || []).slice(0, 6));
  const more = POOL[conf].filter((q) => !q.first && usable(q, c)).map((q) => ({ q, u: Math.pow(Math.max(1e-6, roll(key, q.id)), 1 / (q.w * (old.has(q.id) ? 0.25 : 1))) })).sort((a, b) => b.u - a.u).slice(0, n - 1).map((x) => x.q);
  const qs = [opening, ...more].filter(Boolean).map((q) => ({ id: q.id, text: q.ask(c), choices: q.a(c).map(([label, fx, promise]) => ({ label, fx, ...(promise ? { promise } : {}) })) }));
  return setPc(state, { press: { conf, ...head, qs, i: 0, picks: [] }, pressAt: { ...state.pc.pressAt, [conf]: stamp(state), n: (state.pc.pressAt?.n || 0) + 1 }, pressSeen: [...qs.map((q) => q.id), ...(state.pc.pressSeen || [])].slice(0, 16) });
}
const lately = (state, weeks) => { const p = state.pc.pressAt || {}, last = Math.max(p.before || 0, p.after || 0); return !!last && Math.floor(last / 100) === state.currentSeason && stamp(state) - last < weeks; };

/** The week of a big match: they ask for the ones who matter. */
export function askBefore(state, match) {
  const pc = state.pc, opp = match && opponentOf(state, match);
  if (pc.press || pc.event || !opp || match.isFriendly || match.week !== state.currentWeek || lately(state, 3)) return state;
  const why = occasion(state, match, opp), key = `${match.id}|${pc.heroId}|conf`;
  if (!why || !importance(state).ok || heroDay(state, match).slot === "out" || roll(key) > (["final", "derby", "rival", "ex"].includes(why.id) ? 0.9 : 0.55)) return state;
  const c = context(state, { m: match, opp: opp.name }), q = BEFORE.find((x) => x.first === why.id);
  return build(state, "before", q, { ...c, riv: why.rival || c.riv }, key, 2, { title: why.title, sub: `Before ${opp.name}` });
}
/** Straight after the match (called from afterMatch, his line is already in the log). */
export function askPress(state, h, { comp, nation = false, said = null } = {}) {
  const pc = state.pc, key = `${h.matchId}|${pc.heroId}|press`, st = h.stats || {};
  if (pc.press || pc.event || !h.played || comp === "Friendly" || (lately(state, 3) && !said)) return state;
  const great = h.motm || st.goals >= 3 || h.rating >= 8.3, good = great || h.rating >= 7.6 || (st.goals && h.won && h.big), talk = said || (importance(state).ok && ((h.big && h.rating >= 6) || st.red || (pc.captain && runOf(pc)?.kind === "lost")));
  if (!good && !talk) return state;
  if (roll(key) > (said ? 0.7 : great ? 0.5 : good ? 0.3 : 0.4)) return state;
  const c = context(state, { h: { ...h, nation }, opp: h.opponent || "them", said }), q = AFTER.find((x) => x.first && usable(x, c));
  return build(state, "after", q, c, key, great || said ? 3 : 2, { title: h.won ? "After the win" : h.drew ? "After the draw" : "After the defeat", sub: `${h.us}-${h.them} against ${h.opponent || "them"}` });
}
/** One answer (or { skip }: the press officer sends them home). The effects come together at the end. */
export function answerPress(state, { i, skip } = {}) {
  const p = state.pc.press;
  if (!p?.qs?.length) return p ? setPc(state, { press: null }) : state;
  if (skip) {
    const r = applyFx(setPc(state, { press: null }), { media: -2 });
    return setPc(r.state, { report: { kind: "press", title: "No comment", icon: "mic-off", text: "The press officer sends them home. They write about the empty chair.", lines: r.lines, n: (state.pc.report?.n || 0) + 1 } });
  }
  const q = p.qs[p.i], ch = q?.choices[i];
  if (!ch) return state;
  const picks = [...p.picks, i];
  if (p.i + 1 < p.qs.length) return setPc(state, { press: { ...p, i: p.i + 1, picks } });
  const said = picks.map((x, k) => p.qs[k].choices[x]), fx = {};
  said.forEach((x) => Object.entries(x.fx || {}).forEach(([k, v]) => (fx[k] = (fx[k] || 0) + v)));
  if (fx.cash < 0) fx.cash = -Math.min(state.pc.cash, -fx.cash);
  Object.keys(fx).forEach((k) => !fx[k] && delete fx[k]);
  const words = said.filter((x) => x.promise).map((x) => ({ ...x.promise, s: state.currentSeason, w: state.currentWeek })), open = (state.pc.promises || []).filter((x) => !words.some((y) => y.id === x.id && y.matchId === x.matchId));
  const r = applyFx(setPc(state, { press: null, promises: [...words, ...open].slice(0, 6) }), fx), head = said.find((x) => x.promise) || said[Math.floor(roll(p.sub, "head") * said.length)];
  const s = setPc(r.state, post(r.state.pc, r.state, "Sports pages", `${state.pc.short}: "${head.label}"`, "info"));
  return setPc(s, { report: { kind: "press", title: "What they printed", icon: "newspaper", text: head.label, quote: true, lines: r.lines, ...(words.length ? { promise: `You said you'd ${words.map((w) => w.text).join(", and ")}. They'll remember.` } : {}), n: (state.pc.report?.n || 0) + 1 } });
}

// ── He said so ───────────────────────────────────────────────────────────────
function settle(state, list, ok) {
  let s = state;
  for (const p of list) {
    s = applyFx(s, ok ? { crowd: 3, media: 2, fans: 0.01 } : { crowd: p.id === "stay" ? -8 : -2, media: -3 }).state;
    s = setPc(s, post({ ...s.pc, kept: [{ text: p.text, s: s.currentSeason, w: s.currentWeek, ok }, ...(s.pc.kept || [])].slice(0, 12) }, s, "Sports pages", ok ? `${s.pc.short} said he'd ${p.text}. He did.` : `${s.pc.short} said he'd ${p.text}. He didn't.`, ok ? "good" : "bad"));
  }
  return setPc(s, { promises: (s.pc.promises || []).filter((p) => !list.includes(p)) });
}
/** After the match he spoke about: { state, said }. If he never got on, nobody holds it against him. */
export function promisesAfter(state, h) {
  const mine = (state.pc.promises || []).filter((p) => p.matchId != null && same(p.matchId, h.matchId));
  if (!mine.length) return { state, said: null };
  if (!h.played) return { state: setPc(state, { promises: state.pc.promises.filter((p) => !mine.includes(p)) }), said: null };
  const ok = (p) => (p.id === "win" ? h.won : p.id === "score" ? h.stats.goals > 0 : h.them === 0), good = mine.filter(ok), bad = mine.filter((p) => !ok(p));
  return { state: settle(settle(state, good, true), bad, false), said: bad[0] ? { text: bad[0].text, ok: false } : { text: good[0].text, ok: true } };
}
/** Asked for a move, or gone: "I'm staying" was a lie. */
export const promiseLeft = (state) => settle(state, (state.pc.promises || []).filter((p) => p.id === "stay"), false);
/** The season is over: still there, and ahead of the man he named? */
export function promisesEnd(state) {
  const table = rivalTable(state), list = state.pc.promises || [], stay = list.filter((p) => p.id === "stay"), riv = list.filter((p) => p.id === "rival" && p.s === state.currentSeason), ahead = (p) => (table.find((r) => same(r.rival.id, p.rivalId))?.lead ?? -1) >= 0;
  const s = settle(settle(settle(state, stay, true), riv.filter(ahead), true), riv.filter((p) => !ahead(p)), false);
  return setPc(s, { promises: [] });
}
