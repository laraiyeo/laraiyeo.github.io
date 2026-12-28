/**
 * draws.js — draw ceremonies (UEFA / FA Cup style), replayed from draws the
 * game has ALREADY made.
 *
 * Every draw in the game is decided the moment it is made (cup.js draws the
 * next round as soon as the last one is settled, competitions.js draws the
 * European league phase with the season, nextStage() pairs the knockout
 * ties…). A draw *spec* describes how to present one of those decided draws
 * as a ceremony: which bowls (pots) are on the stage, which ball comes out
 * next and where the club it names goes. The ceremony (components/draw/
 * DrawCeremony.js) only replays a spec: it never changes a result.
 *
 * ── The spec ──────────────────────────────────────────────────────────────
 *
 *   {
 *     id:       "cup:3:2",                  unique per draw
 *     comp:     "FA Cup",                   competition name
 *     title:    "Fourth Round draw",        headline
 *     subtitle: "Ties played on Sat 24 Jan", optional
 *     kind:     "pairs" | "groups" | "leaguePhase",
 *     accent:   "#F5CB25",                  optional competition colour
 *     mine:     "123",                      the manager's club id (highlighted), optional
 *     style:    "numbered" | "pots",        optional: numbered balls (FA Cup) or pot labels
 *     pots: [ { name: "Pot 1", teams: [Team, …] }, … ],   the bowls, in stage order
 *     steps: [ Step, … ],                   the reveal order (one ball per step)
 *     byes:  [Team | id, …],                optional: clubs not in this draw (bye)
 *     groups: ["Group A", …],               kind "groups": group names (default A, B, …)
 *     groupSize: 4,                         kind "groups": slots per group (default: from steps)
 *     legs: 1 | 2,                          kind "pairs": one-off ties or two legs (labels only)
 *     notes: ["…"],                         optional lines shown before the first ball
 *     result: { … }                         optional: filled in from the steps when missing
 *   }
 *
 *   Team = { id, name, short?, color?, logo?, crest?, sub?, ball? }
 *     `sub` is a small caption (division / country), `ball` a ball number
 *     (numbered draws), `crest` a crest spec (utils/crest.js) for designed badges.
 *
 *   Step (one ball):
 *     { team: id, pot: potIndex, slot: Slot, opponents?: [{ id, home, pot }], caption?: "…" }
 *   Slot by kind:
 *     pairs:       { tie: k, side: "home" | "away" }   (tie k of the fixture list)
 *     groups:      { group: g, pos: p }                (group g, position p)
 *     leaguePhase: {} — `opponents` lists the club's league-phase opponents
 *                  (assigned "by the software" after the ball, as in the UEFA draw)
 *
 *   Result by kind (built from the steps by drawResult()):
 *     pairs:       { ties: [{ home: id, away: id }], byes: [id] }
 *     groups:      { groups: [{ name, teams: [id] }] }
 *     leaguePhase: { opponents: { [id]: [{ id, home, pot }] } }
 *
 *   All ids are strings in a spec (normalizeDrawSpec() converts).
 *
 * ── Feeding a draw in ───────────────────────────────────────────────────────
 *
 *   • Build a spec yourself (e.g. a tournament group draw) and open
 *       navigation.navigate("Draw", { spec })
 *     or keep it small in state and register a builder:
 *       registerDrawSource("tournament", (state, ref) => spec | null)
 *       navigation.navigate("Draw", { ref: { source: "tournament", … } })
 *   • Draw mail: attachDraw(state, mail, ref | { spec }, { preface, title, subject })
 *     turns a results mail into an invitation ("Attend the draw" / "Just send
 *     me the results"), honouring the manager's draw setting. The mail keeps
 *     its results payload; MailDetail hides it until the manager chooses.
 *     RESOLVE_DRAW_MAIL { id, how: "attended" | "skipped" } reveals it.
 *
 * Built-in sources (buildDrawSpec):
 *   { source: "cup", season, round, slot? }         a domestic cup (state.cup, or state.leagueCup)
 *   { source: "euroLP", season, key }               European league phase
 *   { source: "euroKO", season, key, stage }        European knockout stage (EURO_KO index)
 *   { source: "nationsCup", season, country, round } another nation's cup (world.cups)
 *   { source: "superCup", season, key }             a final-four super cup's semi-finals (world.superCups)
 */
import { teamById } from "./teamLookup";
import { leaguePhaseRounds, EURO_KO } from "./competitions";
import { hashStr } from "./fictional";
import { seeded, seededShuffle } from "./sim";

export const drawActions = {
  RESOLVE_DRAW_MAIL: "RESOLVE_DRAW_MAIL",
  UPDATE_DRAW_SETTINGS: "UPDATE_DRAW_SETTINGS",
};

export const DRAW_KINDS = ["pairs", "groups", "leaguePhase"];

const S = (id) => (id == null ? null : String(id));
const GROUP_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// ── Teams ────────────────────────────────────────────────────────────────────

/** Division / league name of a world club, for the "(League Two)" captions. */
function leagueNameIndex(state) {
  const out = {};
  const w = state?.world;
  for (const k of Object.keys(w?.leagues || {})) {
    const nm = w.meta?.[k]?.short || w.meta?.[k]?.name;
    for (const id of w.leagues[k].teams || []) out[String(id)] = { name: w.meta?.[k]?.name || nm, country: w.meta?.[k]?.country, level: w.meta?.[k]?.level };
  }
  return out;
}

/** Team entry for a spec: name, colours, logo, designed crest. */
export function drawTeam(state, id, extra = {}) {
  const t = teamById(state, id);
  const w = state?.world?.teams?.[String(id)];
  const name = t?.name || w?.name || "Unknown";
  return {
    id: S(id),
    name,
    short: t?.shortName || w?.short || shortName(name),
    color: t?.teamColor || t?.color || w?.color || "",
    logo: t?.teamLogoUrl || t?.logo || w?.logo || "",
    ...(t?.crest ? { crest: t.crest } : {}),
    ...extra,
  };
}

function shortName(name) {
  const words = String(name || "?").replace(/[^A-Za-z0-9 ]/g, " ").split(" ").filter((x) => x.length > 2 && !/^(FC|AFC|CF|SC)$/i.test(x));
  return (words[0] || String(name || "?")).slice(0, 3).toUpperCase();
}

// ── Spec helpers ─────────────────────────────────────────────────────────────

/** The result a spec's steps produce (see the header for the shapes). */
export function drawResult(spec) {
  if (!spec) return null;
  const steps = spec.steps || [];
  if (spec.kind === "pairs") {
    const ties = [];
    for (const st of steps) {
      const k = st.slot?.tie;
      if (k == null) continue;
      ties[k] = ties[k] || { home: null, away: null };
      ties[k][st.slot.side === "away" ? "away" : "home"] = S(st.team);
    }
    return { ties: Array.from({ length: ties.length }, (_, k) => ties[k] || { home: null, away: null }), byes: (spec.byes || []).map((b) => S(b?.id ?? b)) };
  }
  if (spec.kind === "groups") {
    const names = groupNames(spec);
    const groups = names.map((name) => ({ name, teams: [] }));
    for (const st of steps) {
      const g = st.slot?.group;
      if (g == null || !groups[g]) continue;
      groups[g].teams[st.slot.pos ?? groups[g].teams.length] = S(st.team);
    }
    return { groups: groups.map((g) => ({ ...g, teams: Array.from(g.teams, (x) => x ?? null) })) };
  }
  if (spec.kind === "leaguePhase") {
    const opponents = {};
    for (const st of steps) opponents[S(st.team)] = (st.opponents || []).map((o) => ({ id: S(o.id), home: !!o.home, pot: o.pot ?? null }));
    return { opponents };
  }
  return null;
}

/** Group names for a "groups" spec. */
export function groupNames(spec) {
  if (Array.isArray(spec?.groups) && spec.groups.length) return spec.groups.map(String);
  const n = 1 + Math.max(-1, ...(spec?.steps || []).map((s) => (s.slot?.group == null ? -1 : s.slot.group)));
  return Array.from({ length: Math.max(1, n) }, (_, i) => `Group ${GROUP_LETTERS[i] || i + 1}`);
}

/**
 * A spec checked and tidied for the ceremony: string ids, a `teams` map
 * (id → Team), pots holding team ids (`pots[i].teams` = [id]), pot indexes in
 * range, steps that name known clubs, and the result filled in. Returns null
 * when it can't be shown.
 */
export function normalizeDrawSpec(spec) {
  if (!spec || typeof spec !== "object" || !DRAW_KINDS.includes(spec.kind)) return null;
  const teams = {};
  const add = (t) => {
    if (t == null) return null;
    const obj = typeof t === "object" ? t : { id: t };
    const id = S(obj.id);
    if (id == null) return null;
    teams[id] = { ...(teams[id] || {}), ...obj, id, name: obj.name || teams[id]?.name || "Unknown" };
    return id;
  };
  Object.values(spec.teams || {}).forEach(add);
  const pots = (spec.pots || []).map((p, i) => ({ name: p?.name || `Pot ${i + 1}`, teams: (p?.teams || []).map(add).filter(Boolean) }));
  const byes = (spec.byes || []).map(add).filter(Boolean);
  const steps = (spec.steps || [])
    .map((st) => {
      if (!st) return null;
      const id = add(typeof st.team === "object" ? st.team : teams[S(st.team)] || { id: st.team });
      if (id == null) return null;
      let pot = Number.isInteger(st.pot) ? st.pot : pots.findIndex((p) => p.teams.includes(id));
      if (pot < 0 || pot >= pots.length) pot = pots.length ? 0 : -1;
      const opponents = Array.isArray(st.opponents)
        ? st.opponents.map((o) => ({ id: add(typeof o.id === "object" ? o.id : teams[S(o.id)] || { id: o.id }), home: !!o.home, pot: o.pot ?? null })).filter((o) => o.id)
        : undefined;
      return { ...st, team: id, pot, slot: { ...(st.slot || {}) }, ...(opponents ? { opponents } : {}) };
    })
    .filter(Boolean);
  if (!steps.length) return null;
  // A pot list is optional: every ball then comes from one bowl
  const potsOut = pots.length ? pots : [{ name: spec.kind === "pairs" ? "Bowl" : "Pot 1", teams: [...new Set(steps.map((x) => x.team))] }];
  if (!pots.length) steps.forEach((x) => (x.pot = 0));
  const out = { ...spec, mine: S(spec.mine), teams, pots: potsOut, byes, steps };
  out.result = drawResult(out);
  return out;
}

/** Index of the first step that draws the manager's club (or names it as an opponent), -1 if none. */
export function myStepIndex(spec) {
  if (!spec?.mine) return -1;
  const i = spec.steps.findIndex((st) => st.team === spec.mine);
  if (spec.kind !== "pairs" || i < 0) return i;
  // In a pairs draw "my tie" starts with its first ball
  const k = spec.steps[i].slot?.tie;
  const first = spec.steps.findIndex((st) => st.slot?.tie === k);
  return first < 0 ? i : Math.min(first, i);
}

/** The manager's part of the result, for summaries: { tie } | { group } | { opponents }. */
export function myDraw(spec) {
  if (!spec?.mine || !spec.result) return null;
  const me = spec.mine;
  if (spec.kind === "pairs") {
    const k = spec.result.ties.findIndex((t) => t.home === me || t.away === me);
    if (k >= 0) return { tie: spec.result.ties[k], index: k, home: spec.result.ties[k].home === me };
    return spec.result.byes.includes(me) ? { bye: true } : null;
  }
  if (spec.kind === "groups") {
    const g = spec.result.groups.findIndex((x) => x.teams.includes(me));
    return g >= 0 ? { group: spec.result.groups[g], index: g } : null;
  }
  const opp = spec.result.opponents[me];
  return opp ? { opponents: opp } : null;
}

// ── Built-in sources ─────────────────────────────────────────────────────────

const SOURCES = {};

/** Plug a draw builder in: (state, ref) => spec | null. Used by buildDrawSpec. */
export function registerDrawSource(name, builder) {
  if (name && typeof builder === "function") SOURCES[name] = builder;
}

/** The spec for a stored draw reference (or an inline { spec }), normalised; null if gone. */
export function buildDrawSpec(state, ref) {
  if (!ref) return null;
  try {
    if (ref.spec) return normalizeDrawSpec(ref.spec);
    const fn = SOURCES[ref.source];
    return fn ? normalizeDrawSpec(fn(state, ref)) : null;
  } catch (e) {
    console.warn?.("Draw spec failed:", e?.message || e);
    return null;
  }
}

/** Shuffle within a pot so the balls come out in a random-looking (but repeatable) order. */
const ballOrder = (ids, seedKey) => seededShuffle(ids, seeded(hashStr(seedKey)));

// Domestic cup round: one bowl of numbered balls, "home team… will play… away team"
function cupSpec(state, ref) {
  const cup = ref.slot === "leagueCup" ? state?.leagueCup : state?.cup;
  if (!cup || (ref.season != null && cup.season !== ref.season)) return null;
  const r = cup.rounds?.[ref.round];
  if (!r?.drawn) return null;
  const ms = (r.matchIds || []).map((id) => (state.matches || []).find((m) => m.id === id));
  if (!ms.length || ms.some((m) => !m)) return null;
  const leagues = leagueNameIndex(state);
  const userKey = state.world?.userLeague;
  const userLeague = state.world?.meta?.[userKey]?.name || state.leagueData?.leagueName || "";
  const level = (id) => cup.levels?.[String(id)];
  const topLevel = Math.min(...Object.values(cup.levels || { x: 1 }));
  const sub = (id) => {
    const own = (state.teams || []).some((t) => !t.guest && String(t.id) === String(id));
    const lg = own ? userLeague : leagues[String(id)]?.name;
    // The top flight goes uncaptioned, as on the TV draw; lower divisions are named
    return level(id) != null && level(id) > topLevel && lg ? lg : "";
  };
  const ids = [...ms.flatMap((m) => [m.homeTeam, m.awayTeam])];
  const teamsList = ids.map((id) => drawTeam(state, id, { sub: sub(id) }));
  // Ball numbers: alphabetical, like the FA Cup's numbered balls
  [...teamsList].sort((a, b) => a.name.localeCompare(b.name)).forEach((t, i) => (t.ball = i + 1));
  const steps = [];
  ms.forEach((m, k) => {
    steps.push({ team: S(m.homeTeam), pot: 0, slot: { tie: k, side: "home" } });
    steps.push({ team: S(m.awayTeam), pot: 0, slot: { tie: k, side: "away" } });
  });
  const tvK = ms.findIndex((m) => m.id === r.tvMatchId);
  return {
    id: `${ref.slot || "cup"}:${cup.season}:${ref.round}`,
    comp: cup.name,
    title: `${r.name} draw`,
    subtitle: `${ms.length} tie${ms.length === 1 ? "" : "s"}${r.week ? ` · week ${r.week}` : ""}`,
    kind: "pairs",
    style: "numbered",
    accent: "#E8C547",
    mine: S(state.playerTeam),
    legs: r.legs || 1,
    pots: [{ name: "Ball numbers", teams: teamsList }],
    steps,
    byes: (r.byes || []).map((id) => drawTeam(state, id, { sub: sub(id) })),
    notes: [
      (r.byes || []).length ? `${r.byes.length} club${r.byes.length === 1 ? " comes" : "s come"} in later.` : "",
      r.legs === 2 ? "Two legs: the first-named club is at home first." : "",
      r.neutral ? "Played on neutral ground." : "",
      cup.rule?.lowerHome ? "A club from a lower division plays at home, whatever the draw." : "",
    ].filter(Boolean),
    tvTie: tvK >= 0 ? tvK : null,
    matchIds: ms.map((m) => m.id),
  };
}

function euroComp(state, ref) {
  const europe = state?.world?.europe;
  if (!europe || (ref.season != null && europe.season !== ref.season)) return null;
  return europe.comps?.[ref.key] || null;
}

function euroSub(state, id) {
  const w = state?.world;
  for (const k of Object.keys(w?.leagues || {})) if ((w.leagues[k].teams || []).some((x) => String(x) === String(id))) return w.meta?.[k]?.country || "";
  return w?.teams?.[String(id)]?.nationality || "";
}

/**
 * The league-phase opponents of every club, from the stored circle order and
 * the matchday pairings (competitions.js leaguePhaseRounds): [{ id, home, pot, md }].
 */
export function leaguePhaseOpponents(comp) {
  const order = (comp?.order || []).map(String);
  const n = order.length;
  const out = Object.fromEntries(order.map((id) => [id, []]));
  leaguePhaseRounds(n, comp.md).forEach((pairs, md) =>
    pairs.forEach(([hi, ai]) => {
      out[order[hi]].push({ id: order[ai], home: true, pot: ai % 4, md });
      out[order[ai]].push({ id: order[hi], home: false, pot: hi % 4, md });
    }),
  );
  return out;
}

// European league phase: four pots of nine, each ball then gets its eight opponents
function euroLPSpec(state, ref) {
  const comp = euroComp(state, ref);
  if (!comp?.order?.length) return null;
  const order = comp.order.map(String);
  const P = 4;
  // Circle position i takes a club from pot i % 4 (competitions.js drawLeaguePhase)
  const potOf = (id) => order.indexOf(id) % P;
  const team = (id) => drawTeam(state, id, { sub: euroSub(state, id) });
  const pots = Array.from({ length: P }, (_, p) => ({ name: `Pot ${p + 1}`, teams: order.filter((id) => potOf(id) === p).map(team) }));
  const opp = leaguePhaseOpponents(comp);
  const steps = [];
  pots.forEach((pot, p) =>
    ballOrder(pot.teams.map((t) => t.id), `${comp.season}|${comp.key}|lpballs|${p}`).forEach((id) =>
      steps.push({ team: id, pot: p, slot: {}, opponents: [...opp[id]].sort((a, b) => a.pot - b.pot || a.md - b.md).map((o) => ({ id: o.id, home: o.home, pot: o.pot })) }),
    ),
  );
  return {
    id: `euroLP:${comp.season}:${comp.key}`,
    comp: comp.full || comp.name,
    title: "League phase draw",
    subtitle: `${order.length} clubs · ${comp.md} matches each`,
    kind: "leaguePhase",
    style: "pots",
    accent: comp.color,
    mine: S(state.playerTeam),
    pots,
    steps,
    notes: [`Each club is drawn by hand; the software then assigns its ${comp.md} opponents, home and away.`],
  };
}

// European knockout stage: seeded / unseeded pots (play-offs, Round of 16), an open draw after that
function euroKOSpec(state, ref) {
  const comp = euroComp(state, ref);
  const si = Number(ref.stage);
  const stage = comp?.ko?.[si];
  if (!stage?.ties?.length) return null;
  const team = (id) => drawTeam(state, id, { sub: euroSub(state, id) });
  const final = stage.legs.length === 1;
  const ties = stage.ties.map((t) => ({ a: S(t.a), b: S(t.b) }));
  // Two-legged ties: `b` hosts the first leg, the better-placed `a` the second (europeFlow.js);
  // the final: `a` is the designated home side
  const homeOf = (t) => (final ? t.a : t.b);
  const awayOf = (t) => (final ? t.b : t.a);
  let pots;
  let potOf;
  if (si === 0 || si === 1) {
    pots = [
      { name: si === 0 ? "Unseeded" : "Play-off winners", teams: ties.map((t) => team(t.b)) },
      { name: si === 0 ? "Seeded" : "Top eight", teams: ties.map((t) => team(t.a)) },
    ];
    potOf = (id, t) => (id === t.b ? 0 : 1);
  } else {
    pots = [{ name: final ? "Finalists" : `${stage.name}`, teams: ties.flatMap((t) => [team(t.a), team(t.b)]) }];
    potOf = () => 0;
  }
  const steps = [];
  ties.forEach((t, k) => {
    const first = homeOf(t);
    const second = awayOf(t);
    steps.push({ team: first, pot: potOf(first, t), slot: { tie: k, side: "home" } });
    steps.push({ team: second, pot: potOf(second, t), slot: { tie: k, side: "away" } });
  });
  return {
    id: `euroKO:${comp.season}:${comp.key}:${si}`,
    comp: comp.full || comp.name,
    title: `${stage.name} draw`,
    subtitle: final ? "One match · neutral venue" : "Two legs · first-named club at home in the first leg",
    kind: "pairs",
    style: "pots",
    accent: comp.color,
    mine: S(state.playerTeam),
    legs: final ? 1 : 2,
    pots,
    steps,
    notes: si === 0 ? ["Clubs that finished 9th–16th are seeded and play the second leg at home."] : si === 1 ? ["The top eight are seeded and play the second leg at home."] : [],
  };
}

// Another nation's cup round (simulated in world.cups)
function nationsCupSpec(state, ref) {
  const cups = state?.world?.cups;
  if (!cups || (ref.season != null && cups.season !== ref.season)) return null;
  const cup = cups.list?.[ref.country];
  const r = cup?.rounds?.[ref.round];
  if (!r?.ties?.length) return null;
  const leagues = leagueNameIndex(state);
  const team = (id) => drawTeam(state, id, { sub: leagues[String(id)]?.level > 1 ? leagues[String(id)]?.name || "" : "" });
  const teamsList = r.ties.flatMap((t) => [team(t.h), team(t.a)]);
  [...teamsList].sort((a, b) => a.name.localeCompare(b.name)).forEach((t, i) => (t.ball = i + 1));
  const steps = r.ties.flatMap((t, k) => [
    { team: S(t.h), pot: 0, slot: { tie: k, side: "home" } },
    { team: S(t.a), pot: 0, slot: { tie: k, side: "away" } },
  ]);
  return { id: `ncup:${cups.season}:${ref.country}:${ref.round}`, comp: cup.name, title: `${r.name} draw`, kind: "pairs", style: "numbered", legs: 1, pots: [{ name: "Ball numbers", teams: teamsList }], steps, mine: S(state.playerTeam) };
}

// Final-four super cups (Supercopa, Supercoppa, …): seeds 1 v 4 and 2 v 3 (superCups.js)
function superCupSpec(state, ref) {
  const sc = state?.world?.superCups;
  if (!sc || (ref.season != null && sc.season !== ref.season)) return null;
  const cup = sc.list?.[ref.key];
  const pairs = cup?.semis?.length ? cup.semis.map((t) => [t.h, t.a]) : cup?.draw?.pairs;
  if (!pairs?.length) return null;
  const seedNo = (id) => (cup.seeds || []).findIndex((x) => String(x) === String(id)) + 1;
  const team = (id) => drawTeam(state, id, { sub: [seedNo(id) ? `Seed ${seedNo(id)}` : "", cup.reasons?.[id] || cup.reasons?.[String(id)] || ""].filter(Boolean).join(" · ") });
  const steps = pairs.flatMap(([h, a], k) => [
    { team: S(h), pot: 0, slot: { tie: k, side: "home" } },
    { team: S(a), pot: 1, slot: { tie: k, side: "away" } },
  ]);
  return {
    id: `superCup:${sc.season}:${ref.key}`,
    comp: cup.name,
    title: "Semi-final draw",
    subtitle: "One match each · neutral venue · winners meet in the final",
    kind: "pairs",
    style: "pots",
    accent: "#E8C547",
    mine: S(state.playerTeam),
    legs: 1,
    pots: [
      { name: "Top seeds", teams: pairs.map(([h]) => team(h)) },
      { name: "Other seeds", teams: pairs.map(([, a]) => team(a)) },
    ],
    steps,
    notes: ["The top two seeds are kept apart: 1 v 4 and 2 v 3."],
  };
}

registerDrawSource("superCup", superCupSpec);
registerDrawSource("cup", cupSpec);
registerDrawSource("euroLP", euroLPSpec);
registerDrawSource("euroKO", euroKOSpec);
registerDrawSource("nationsCup", nationsCupSpec);

/** Every draw the save can show right now (current season), newest first: [{ ref, label }]. */
export function availableDraws(state) {
  const out = [];
  for (const cup of [state?.leagueCup, state?.cup]) {
    if (!cup || cup.season !== state.currentSeason) continue;
    cup.rounds.forEach((r, i) => r.drawn && out.push({ ref: { source: "cup", season: cup.season, round: i, ...(cup.slot ? { slot: cup.slot } : {}) }, label: `${cup.name} · ${r.name}` }));
  }
  const europe = state?.world?.europe;
  const myKey = state?.euro?.season === state?.currentSeason ? state.euro.key : null;
  for (const c of Object.values(europe?.comps || {})) {
    if (myKey && c.key !== myKey) continue;
    out.push({ ref: { source: "euroLP", season: europe.season, key: c.key }, label: `${c.full || c.name} · League phase` });
    (c.ko || []).forEach((st, si) => out.push({ ref: { source: "euroKO", season: europe.season, key: c.key, stage: si }, label: `${c.full || c.name} · ${st.name}` }));
  }
  for (const c of Object.values(state?.world?.superCups?.list || {})) {
    if (c?.draw?.pairs && (c.seeds || []).some((x) => String(x) === String(state.playerTeam))) out.push({ ref: { source: "superCup", season: state.world.superCups.season, key: c.key }, label: `${c.name} · Semi-finals` });
  }
  return out.reverse();
}

// ── Mail ─────────────────────────────────────────────────────────────────────

/** Draw preferences: "ask" (default), "always" (straight into the ceremony), "never" (results only). */
export const DRAW_MODES = [
  { key: "ask", label: "Ask me" },
  { key: "always", label: "Always attend" },
  { key: "never", label: "Results only" },
];

export function getDrawMode(state) {
  const m = state?.settings?.draws?.mode;
  return DRAW_MODES.some((x) => x.key === m) ? m : "ask";
}

/** Reference to the draw behind a mail: the stored one, else one inferred from the mail id (old saves). */
export function drawRefForMail(mail) {
  if (!mail) return null;
  if (mail.draw?.spec) return { spec: mail.draw.spec };
  if (mail.draw?.ref) return mail.draw.ref;
  const id = String(mail.id || "");
  let m = id.match(/^mail_(l?)cupdraw_(\d+)_(\d+)$/);
  if (m) return { source: "cup", season: Number(m[2]), round: Number(m[3]), ...(m[1] ? { slot: "leagueCup" } : {}) };
  m = id.match(/^mail_sc_(\d+)_(.+)_fixture$/);
  if (m && mail.data?.draw?.pairs) return { source: "superCup", season: Number(m[1]), key: mail.data.superKey || m[2] };
  m = id.match(/^mail_euro_(\d+)_draw(\d*)$/);
  if (m) {
    const key = mail.data?.compKey || null;
    return m[2] === "" ? { source: "euroLP", season: Number(m[1]), key, inferKey: true } : { source: "euroKO", season: Number(m[1]), key, stage: Number(m[2]), inferKey: true };
  }
  return null;
}

/** A mail's draw ref with the European competition filled in from the save when it wasn't stored. */
export function resolveDrawRef(state, ref) {
  if (!ref || !ref.inferKey || ref.key) return ref;
  const key = state?.euro?.season === ref.season ? state.euro.key : null;
  return key ? { ...ref, key } : null;
}

/** Is this mail an unanswered draw invitation? */
export const isDrawInvite = (mail) => mail?.draw?.status === "pending";

/**
 * Turn a draw-results mail into an invitation to the draw (the manager's
 * setting decides): the results text is kept in `draw.resultBody` and the
 * payload stays in `data` (hidden by MailDetail until the manager chooses).
 * `ref` is a draw reference (see buildDrawSpec) or { spec }; `subject` replaces a
 * subject that would give the result away until the manager has chosen.
 */
export function attachDraw(state, mail, ref, { preface = "", title = "", subject = "" } = {}) {
  if (!mail || !ref) return mail;
  const mode = getDrawMode(state);
  const draw = { ...(ref.spec ? { spec: ref.spec } : { ref }), title: title || "", mode };
  if (mode === "never") return { ...mail, draw: { ...draw, status: "skipped" } };
  const what = title ? `the ${title}` : "the draw";
  const invite =
    (preface ? `${preface}\n\n` : "") +
    `${what[0].toUpperCase()}${what.slice(1)} is about to be made. Would you like to attend the draw, or shall we just send you the results?`;
  // A subject that would give the draw away is swapped while the invitation waits
  return { ...mail, body: invite, ...(subject ? { subject } : {}), draw: { ...draw, status: "pending", resultBody: mail.body, ...(subject ? { resultSubject: mail.subject } : {}) } };
}

/** The mail once the manager has attended (or skipped) the draw: the results are revealed. */
export function resolveDrawMail(mail, how = "skipped") {
  if (!mail?.draw) return mail;
  if (mail.draw.status !== "pending") return mail.read ? mail : { ...mail, read: true };
  const { resultBody, resultSubject, ...rest } = mail.draw;
  return { ...mail, read: true, body: resultBody ?? mail.body, subject: resultSubject ?? mail.subject, draw: { ...rest, status: how === "attended" ? "attended" : "skipped" } };
}

/**
 * Reducer wrapper: RESOLVE_DRAW_MAIL and UPDATE_DRAW_SETTINGS; everything
 * else goes through. Choosing "never" also reveals every waiting invitation.
 */
export function withDraws(state, action, reducer) {
  if (action?.type === drawActions.RESOLVE_DRAW_MAIL) {
    const { id, how } = action.payload || {};
    const box = state?.mailbox || [];
    if (!box.some((m) => m.id === id)) return state;
    return { ...state, mailbox: box.map((m) => (m.id === id ? resolveDrawMail(m, how) : m)) };
  }
  if (action?.type === drawActions.UPDATE_DRAW_SETTINGS) {
    const mode = DRAW_MODES.some((x) => x.key === action.payload?.mode) ? action.payload.mode : "ask";
    const next = { ...state, settings: { ...(state?.settings || {}), draws: { ...(state?.settings?.draws || {}), mode } } };
    if (mode === "never" && (state?.mailbox || []).some(isDrawInvite)) next.mailbox = state.mailbox.map((m) => (isDrawInvite(m) ? { ...resolveDrawMail(m, "skipped"), read: m.read } : m));
    return next;
  }
  const next = reducer(state, action);
  // A new career starts before its settings are carried over: "Results only" still holds
  if (next && next !== state && next.mailbox !== state?.mailbox && getDrawMode(next.settings ? next : state) === "never" && (next.mailbox || []).some(isDrawInvite)) {
    return { ...next, mailbox: next.mailbox.map((m) => (isDrawInvite(m) ? { ...resolveDrawMail(m, "skipped"), read: m.read } : m)) };
  }
  return next;
}
