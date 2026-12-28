/**
 * europeFlow.js — the manager's European campaign, played through the normal
 * match flow.
 *
 * When the manager's club is in a European competition (world.europe, see
 * competitions.js) its fixtures go into `state.matches` as cup-style matches
 * (`isCup` + `isEuro`, labelled with the competition): eight (six in the
 * Conference League) league-phase games, then two-legged knockout ties and a
 * one-off final. They sit in midweek slots of league weeks that have no
 * domestic cup tie. The manager's real results feed the competition table
 * and bracket (the rest of the field is simulated alongside), two-legged ties
 * are settled on aggregate with penalties when level, and prize money is
 * paid into the ledger (participation, per win/draw, per round reached,
 * winner's bonus) with a mail for every draw and result.
 *
 * The opponents' squads are "guests": kept in `state.euroTeams` and only put
 * into `state.teams` (flag `guest: true`) during the week of the tie, so the
 * domestic game (league rankings, cup draw, AI transfers, awards) never sees
 * them. Squads come from the database when loaded (worldFlow.ensureEuroSquads),
 * generated otherwise.
 *
 * Idempotent — runs after every hooked reducer action.
 */
import { EURO_KO, leagueAt, leaguePhaseRounds, playMatchday, playLeg, nextStage, euroTable } from "./competitions";
import { pay } from "./clubReducer";
import { getSeasonLength } from "./weekFlow";
import { cupWeeksOf } from "./cup";
import { teamSnap } from "./mailReport";
import { scheduleFixtures, matchWhen } from "./schedule";
import { venueText } from "./venues";
import { attachDraw } from "./draws";

/** Prize money per competition (participation, per result, per round reached, winners). */
export const EURO_PRIZES = {
  UCL: { entry: 18600000, win: 2100000, draw: 700000, rounds: [1000000, 11000000, 12500000, 15000000, 18500000], winner: 6500000 },
  UEL: { entry: 4300000, win: 450000, draw: 150000, rounds: [300000, 1750000, 2500000, 2800000, 4500000], winner: 6000000 },
  UECL: { entry: 3200000, win: 400000, draw: 133000, rounds: [200000, 800000, 1300000, 2000000, 3000000], winner: 2500000 },
};

const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `$${Math.round(n / 1000)}K`);
const ORD = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
export const euroMatchId = (season, tag) => `eu${season}_${tag}`;
const legTag = (si, li) => `ko${si}_l${li}`;

/** Weeks for every European date, in order, avoiding domestic-cup weeks and the last league week. */
export function euroWeeks(state, comp) {
  const sL = getSeasonLength(state);
  // (rounds played before the club comes in leave their midweek free)
  const cupWeeks = cupWeeksOf(state, state.playerTeam);
  let prev = 1;
  const pick = (f) => {
    let w = Math.max(prev + 1, Math.round(f * sL));
    while (w < sL && cupWeeks.has(w)) w++;
    if (w >= sL) {
      w = prev + 1;
      while (w < sL - 1 && cupWeeks.has(w)) w++;
    }
    prev = w;
    return w;
  };
  const md = Array.from({ length: comp.md }, (_, i) => pick(leagueAt(comp, i)));
  const ko = EURO_KO.map((k) => k.legs.map(pick));
  return { md, ko };
}

const mail = (s, id, subject, body, data) => ({ id, subject, body, type: "cup", read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now(), ...(data ? { data } : {}) });
// Club snapshot for a mail payload (European opponents live in world.teams)
const euroSnap = (s, id) => {
  const t = (s.teams || []).find((x) => String(x.id) === String(id)) || (s.euroTeams || []).find((x) => String(x.id) === String(id));
  if (t) return teamSnap(t);
  const w = s.world?.teams?.[String(id)];
  return { id, name: w?.name || nameOf(s, id), color: w?.color || "", logo: w?.logo || "" };
};
const addMail = (s, m) => ({ ...s, mailbox: [m, ...(s.mailbox || [])].slice(0, 200) });

function withComp(s, comp) {
  const europe = s.world.europe;
  return { ...s, world: { ...s.world, europe: { ...europe, comps: { ...europe.comps, [comp.key]: comp } } } };
}

function prize(s, comp, amount, what) {
  if (!amount) return s;
  return pay(s, amount, "prize", `${comp.full}: ${what}`, { euro: comp.key });
}

/** State id for a competition club id (the manager's own id keeps its type). */
const stateId = (s, id) => (id === String(s.playerTeam) ? s.playerTeam : (s.teams.find((t) => !t.guest && String(t.id) === id)?.id ?? id));
const nameOf = (s, id) => s.world.teams[String(id)]?.name || s.teams.find((t) => String(t.id) === String(id))?.name || "Opponent";

function euroMatch(s, comp, tag, home, away, week, round, extra = {}) {
  return {
    id: euroMatchId(s.currentSeason, tag),
    homeTeam: stateId(s, home),
    awayTeam: stateId(s, away),
    homeScore: 0,
    awayScore: 0,
    played: false,
    week,
    season: s.currentSeason,
    events: [],
    isCup: true,
    isEuro: true,
    euroKey: comp.key,
    competition: comp.full,
    round,
    ...extra,
  };
}

function setup(s, comp) {
  const season = s.currentSeason;
  const me = String(s.playerTeam);
  const weeks = euroWeeks(s, comp);
  // A save that picks this up mid-season leaves the competition simulated
  if (s.currentWeek > weeks.md[0]) return { ...s, euro: { season, key: comp.key, skipped: true } };
  const idx = comp.order.indexOf(me);
  const fixtures = leaguePhaseRounds(comp.order.length, comp.md).map((pairs, md) => {
    const [hi, ai] = pairs.find(([h, a]) => h === idx || a === idx);
    return euroMatch(s, comp, `md${md}`, comp.order[hi], comp.order[ai], weeks.md[md], `League phase · Matchday ${md + 1}`, { euroStage: "md", euroLeg: md, noShootout: true });
  });
  let next = withComp({ ...s, matches: [...s.matches, ...fixtures], euroTeams: [] }, { ...comp, userId: me });
  next = { ...next, euro: { season, key: comp.key, weeks, phaseDone: false, out: false, done: false, koDone: {}, squadsTried: [] } };
  // Dates and kick-offs now, so the draw mail can name them (schedule.js)
  next = scheduleFixtures(next);
  const dated = fixtures.map((f) => next.matches.find((m) => m.id === f.id) || f);
  const P = EURO_PRIZES[comp.key];
  next = prize(next, comp, P.entry, "participation fee");
  const lines = dated.map((m) => {
    const home = m.homeTeam === s.playerTeam;
    return `MD${m.euroLeg + 1} (${matchWhen(m, season)}): ${home ? "home to" : "away at"} ${nameOf(s, home ? m.awayTeam : m.homeTeam)}`;
  });
  // An invitation to the league-phase draw (draws.js); the fixtures are inside
  const invite = (m) => attachDraw(next, m, { source: "euroLP", season, key: comp.key }, { preface: `We're in the ${comp.full}! The participation fee of ${money(P.entry)} has been paid.`, title: `${comp.full} league phase draw` });
  return addMail(
    next,
    invite(mail(
      next,
      `mail_euro_${season}_draw`,
      `${comp.full}: league phase draw`,
      `We're in the ${comp.full}! The participation fee of ${money(P.entry)} has been paid.\n\n${lines.join("\n")}\n\n` +
        `Top 8 go straight to the Round of 16, 9th–24th into the knockout play-offs. Each win is worth ${money(P.win)}, each draw ${money(P.draw)}.`,
      {
        kind: "fixtureList",
        comp: comp.full,
        compKey: comp.key,
        title: "LEAGUE PHASE FIXTURES",
        rows: dated.map((m) => {
          const home = m.homeTeam === s.playerTeam;
          return { label: `MD${m.euroLeg + 1}`, week: m.week, when: matchWhen(m, season), matchId: m.id, home, opp: euroSnap(s, home ? m.awayTeam : m.homeTeam) };
        }),
      },
    )),
  );
}

/** Feed the manager's played European matches into the competition. */
function feed(s0) {
  let s = s0;
  let eu = s.euro;
  const season = s.currentSeason;
  const me = String(s.playerTeam);
  const teams = s.world.teams;
  let c = s.world.europe.comps[eu.key];
  if (!c) return s;
  const P = EURO_PRIZES[c.key];
  const byId = (tag) => s.matches.find((m) => m.id === euroMatchId(season, tag));

  // ── League phase ──
  while (c.played < c.md) {
    const m = byId(`md${c.played}`);
    if (!m?.played) break;
    c = playMatchday(c, teams, { [`${String(m.homeTeam)}|${String(m.awayTeam)}`]: [m.homeScore, m.awayScore] });
    const home = String(m.homeTeam) === me;
    const gf = home ? m.homeScore : m.awayScore;
    const ga = home ? m.awayScore : m.homeScore;
    if (gf > ga) s = prize(s, c, P.win, `league phase win (${gf}-${ga} v ${nameOf(s, home ? m.awayTeam : m.homeTeam)})`);
    else if (gf === ga) s = prize(s, c, P.draw, `league phase draw (${gf}-${ga} v ${nameOf(s, home ? m.awayTeam : m.homeTeam)})`);
  }
  if (c.played === c.md && !eu.phaseDone) {
    const table = euroTable(c, teams);
    const pos = table.findIndex((r) => String(r.id) === me) + 1;
    // Not our competition (a save whose club left it): no "0th of 36" mail
    if (pos <= 0) return withComp({ ...s, euro: { ...eu, phaseDone: true, out: true, done: true, skipped: true } }, c);
    const row = table[pos - 1] || {};
    const out = pos > 24;
    const verdict = pos <= 8 ? "straight into the Round of 16" : out ? "out of Europe" : "into the knockout play-offs";
    eu = { ...eu, phaseDone: true, out, done: out, position: pos };
    if (out) c = { ...c, userOut: true };
    s = addMail(
      s,
      mail(
        s,
        `mail_euro_${season}_phase`,
        `${c.full}: league phase ${out ? "— eliminated" : "complete"}`,
        `We finished ${ORD(pos)} of ${table.length} (W${row.w} D${row.d} L${row.l}, ${row.pts} pts) and go ${verdict}.` +
          (out ? "" : ` Leaders: ${table.slice(0, 3).map((r) => nameOf(s, r.id)).join(", ")}.`),
        {
          kind: "euroTable",
          comp: c.full,
          position: pos,
          verdict,
          rows: table
            .map((r, i) => ({ pos: i + 1, team: euroSnap(s, r.id), w: r.w, d: r.d, l: r.l, pts: r.pts, mine: r.id === me }))
            .filter((r) => r.pos <= 5 || Math.abs(r.pos - pos) <= 2 || r.pos === 8 || r.pos === 9 || r.pos === 24 || r.pos === 25),
        },
      ),
    );
  }

  // ── Knockout stages ──
  for (let si = 0; si < EURO_KO.length && eu.phaseDone && !eu.out && !eu.done; si++) {
    if (eu.koDone[si]) continue;
    if (!c.ko[si]) {
      if (si > 0 && !c.ko[si - 1]?.done) break;
      c = { ...c, ko: [...c.ko, nextStage(c, si, teams)] };
      const t = c.ko[si].ties.find((x) => x.a === me || x.b === me);
      if (t) {
        const final = c.ko[si].legs.length === 1;
        const wk = eu.weeks.ko[si];
        const legs = final
          ? [euroMatch(s, c, legTag(si, 0), t.a, t.b, wk[0], "Final", { euroStage: si, euroLeg: 0, extraTime: true, neutral: true })]
          : [
              euroMatch(s, c, legTag(si, 0), t.b, t.a, wk[0], `${c.ko[si].name} · 1st leg`, { euroStage: si, euroLeg: 0, noShootout: true }),
              euroMatch(s, c, legTag(si, 1), t.a, t.b, wk[1], `${c.ko[si].name} · 2nd leg`, { euroStage: si, euroLeg: 1, extraTime: true }),
            ];
        s = scheduleFixtures({ ...s, matches: [...s.matches, ...legs] });
        const dl = legs.map((l) => s.matches.find((m) => m.id === l.id) || l);
        const when = (i) => matchWhen(dl[i], season);
        s = prize(s, c, P.rounds[si], `reached the ${c.ko[si].name}`);
        const opp = t.a === me ? t.b : t.a;
        // An invitation to the knockout draw (draws.js); the final has nothing left to draw
        const invite = (m) => (final ? m : attachDraw(s, m, { source: "euroKO", season, key: c.key, stage: si }, { title: `${c.full} ${c.ko[si].name} draw` }));
        s = addMail(
          s,
          invite(mail(
            s,
            `mail_euro_${season}_draw${si}`,
            `${c.full}: ${c.ko[si].name} draw`,
            final
              ? `We're in the ${c.full} final! ${nameOf(s, opp)} await on ${when(0)}${venueText(s, dl[0])}. Reaching it earned ${money(P.rounds[si])}; winning adds ${money(P.winner)}.`
              : `${c.ko[si].name}: ${nameOf(s, opp)}. 1st leg ${t.b === me ? "at home" : "away"} on ${when(0)}, 2nd leg ${t.a === me ? "at home" : "away"} on ${when(1)}. Prize for reaching this round: ${money(P.rounds[si])}.`,
            {
              kind: "fixtureList",
              comp: c.full,
              compKey: c.key,
              title: c.ko[si].name.toUpperCase(),
              rows: dl.map((m) => ({ label: final ? "Final" : m.euroLeg === 0 ? "1st leg" : "2nd leg", week: m.week, when: matchWhen(m, season), matchId: m.id, home: String(m.homeTeam) === me, ...(m.neutral ? { neutral: true } : {}), opp: euroSnap(s, opp) })),
            },
          )),
        );
      }
    }
    let stage = c.ko[si];
    const ti = stage.ties.findIndex((x) => x.a === me || x.b === me);
    for (let li = 0; li < stage.legs.length; li++) {
      if (stage.ties.every((x) => x.g.length > li || x.w)) continue;
      let override = {};
      if (ti >= 0) {
        const m = byId(legTag(si, li));
        if (!m?.played) break;
        const t = stage.ties[ti];
        const goals = (id) => (String(m.homeTeam) === id ? m.homeScore : m.awayScore);
        const g = [goals(t.a), goals(t.b)];
        const pens = m.shootout && li === stage.legs.length - 1 ? (String(m.homeTeam) === t.a ? [m.shootout.home, m.shootout.away] : [m.shootout.away, m.shootout.home]) : null;
        override = { [`${t.a}|${t.b}`]: { g, p: pens, aet: !!m.aet } };
        if (li === 0 && stage.legs.length === 2) {
          const leg2 = euroMatchId(season, legTag(si, 1));
          s = { ...s, matches: s.matches.map((x) => (x.id === leg2 ? { ...x, firstLeg: { [t.a]: g[0], [t.b]: g[1] } } : x)) };
        }
      } else if (s.currentWeek < eu.weeks.ko[si][li]) break; // the rest of the field plays on its own dates
      stage = playLeg(c, stage, si, li, teams, override);
    }
    c = { ...c, ko: c.ko.map((x, i) => (i === si ? stage : x)) };
    if (!stage.done) break;
    eu = { ...eu, koDone: { ...eu.koDone, [si]: true } };
    const last = si === EURO_KO.length - 1;
    if (last) c = { ...c, winner: stage.ties[0]?.w || null };
    if (ti >= 0) {
      const t = stage.ties[ti];
      const won = t.w === me;
      const opp = t.a === me ? t.b : t.a;
      const aggMe = t.g.reduce((x, l) => x + l[t.a === me ? 0 : 1], 0);
      const aggOpp = t.g.reduce((x, l) => x + l[t.a === me ? 1 : 0], 0);
      const pens = t.p ? ` (${t.a === me ? t.p[0] : t.p[1]}-${t.a === me ? t.p[1] : t.p[0]} on penalties)` : "";
      const score = `${t.g.length > 1 ? "aggregate " : ""}${aggMe}-${aggOpp}${pens}`;
      if (won && last) {
        s = prize(s, c, P.winner, "winners' bonus");
        s = {
          ...s,
          managerTrust: Math.min(100, (s.managerTrust ?? 65) + 15),
          teams: s.teams.map((x) => (x.id === s.playerTeam ? { ...x, trophies: [...(x.trophies || []), { season, name: c.full }] } : x)),
        };
        eu = { ...eu, done: true, won: true };
        s = addMail(s, mail(s, `mail_euro_${season}_won`, `${c.full} winners!`, `We beat ${nameOf(s, opp)} ${score} in the final. Winners' bonus: ${money(P.winner)}.`, { kind: "cupResult", cup: c.full, round: stage.name, won: true, final: true, score, opp: euroSnap(s, opp) }));
      } else if (won) {
        s = addMail(s, mail(s, `mail_euro_${season}_through${si}`, `${c.full}: through!`, `We knocked out ${nameOf(s, opp)} ${score} in the ${stage.name}. The ${EURO_KO[si + 1].name} draw is next.`, { kind: "cupResult", cup: c.full, round: stage.name, won: true, score, opp: euroSnap(s, opp) }));
      } else {
        eu = { ...eu, out: true, done: true };
        c = { ...c, userOut: true };
        s = addMail(s, mail(s, `mail_euro_${season}_out${si}`, `${c.full}: knocked out`, `${nameOf(s, opp)} beat us ${aggOpp}-${aggMe}${pens} in the ${stage.name}. Our European run is over.`, { kind: "cupResult", cup: c.full, round: stage.name, won: false, score: `${aggMe}-${aggOpp}${pens}`, opp: euroSnap(s, opp) }));
      }
    }
  }
  return withComp({ ...s, euro: eu }, c);
}

/** Put this week's European opponents into state.teams; send the others back to state.euroTeams. */
/**
 * The manager's cup matches whose opponent may need a guest squad: European
 * fixtures and domestic cup ties against clubs from other divisions.
 */
const guestMatch = (s, m) => {
  if (m.season !== s.currentSeason || !(m.isEuro || m.isCup)) return false;
  const me = String(s.playerTeam);
  return String(m.homeTeam) === me || String(m.awayTeam) === me;
};

/** League (division) a world club plays in, for its guest squad's meta. */
function clubTier(s, id) {
  const leagues = s.world?.leagues || {};
  const key = Object.keys(leagues).find((k) => (leagues[k].teams || []).some((x) => String(x) === String(id)));
  return key ? { key, name: s.world.meta?.[key]?.name || "League" } : null;
}

function syncGuests(s, buildTeam) {
  const me = String(s.playerTeam);
  const opp = (m) => (String(m.homeTeam) === me ? String(m.awayTeam) : String(m.homeTeam));
  const open = (s.matches || []).filter((m) => !m.played && guestMatch(s, m));
  const need = new Set(open.filter((m) => m.week === s.currentWeek).map(opp));
  const future = new Set(open.map(opp));
  let teams = s.teams;
  let store = s.euroTeams || [];
  let changed = false;
  // Opponents already met this season stay in the store too, so results,
  // reports and form guides can still show who the club played.
  const met = new Set((s.matches || []).filter((m) => m.played && guestMatch(s, m)).map(opp));
  for (const g of teams.filter((t) => t.guest)) {
    if (need.has(String(g.id))) continue;
    teams = teams.filter((t) => t !== g);
    if (future.has(String(g.id)) || met.has(String(g.id))) store = [...store.filter((x) => String(x.id) !== String(g.id)), { ...g, guest: undefined }];
    changed = true;
  }
  for (const id of need) {
    if (teams.some((t) => String(t.id) === id)) continue;
    let g = store.find((x) => String(x.id) === id);
    const c = s.world?.teams?.[id];
    if (!g && c && buildTeam) {
      const meta = c.euroFill ? null : clubTier(s, id);
      g = { ...buildTeam(c, [], s.realNames !== false, meta || { key: "EURO", name: s.world.europe?.comps?.[s.euro?.key]?.full || "Europe" }), generatedSquad: true };
    }
    if (!g) continue;
    teams = [...teams, { ...g, guest: true }];
    store = store.filter((x) => String(x.id) !== id);
    changed = true;
  }
  const kept = store.filter((x) => future.has(String(x.id)) || met.has(String(x.id)));
  if (kept.length !== store.length) changed = true;
  return changed ? { ...s, teams, euroTeams: kept } : s;
}

export function progressEurope(state, { buildTeam } = {}) {
  const world = state?.world;
  if (!world || !state.playerTeam) return state;
  let s = state;
  if (world.europe?.comps && world.europe.season === state.currentSeason) {
    if (s.euro?.season !== s.currentSeason) {
      const comp = Object.values(world.europe.comps).find((c) => c.order.includes(String(s.playerTeam)));
      if (comp) s = setup(s, comp);
    } else if (!s.euro.skipped && !s.euro.done) {
      // Only a competition the manager's club is actually in (a job change or
      // an old save can leave `euro` pointing at another one)
      const c = world.europe.comps[s.euro.key];
      if (!c || !(c.order || []).some((id) => String(id) === String(s.playerTeam))) s = { ...s, euro: { ...s.euro, skipped: true, done: true } };
      else s = feed(s);
    }
  }
  // Guest squads: European opponents and domestic cup opponents from other divisions
  return syncGuests(s, buildTeam);
}

const triedIds = (state) =>
  new Set([
    ...(state.euro?.season === state.currentSeason ? state.euro.squadsTried || [] : []),
    ...(state.guestSquadsTried?.season === state.currentSeason ? state.guestSquadsTried.ids || [] : []),
  ]);

// ── Database squads for upcoming opponents ──────────────────────────────────
/** Database club ids of upcoming European opponents still on generated squads. */
export function euroSquadsNeeded(state) {
  if (!state?.world || !state.playerTeam) return [];
  const me = String(state.playerTeam);
  const tried = triedIds(state);
  const ids = new Set(
    (state.matches || [])
      .filter((m) => !m.played && guestMatch(state, m))
      .map((m) => (String(m.homeTeam) === me ? String(m.awayTeam) : String(m.homeTeam))),
  );
  const out = [];
  for (const id of ids) {
    const c = state.world.teams[id];
    if (!c || c.dbId == null || tried.has(id)) continue;
    if ((state.teams || []).some((t) => !t.guest && String(t.id) === id)) continue;
    const stored = (state.euroTeams || []).find((t) => String(t.id) === id) || (state.teams || []).find((t) => t.guest && String(t.id) === id);
    if (stored && !stored.generatedSquad) continue;
    out.push(id);
  }
  return out;
}

/** Reducer helper for SET_EURO_SQUADS: build the opponents' squads from database rows. */
export function applyEuroSquads(state, { ids = [], rows = [] } = {}, buildTeam) {
  if (!state?.world || !buildTeam) return state;
  let teams = state.teams;
  let store = state.euroTeams || [];
  for (const id of ids) {
    const c = state.world?.teams?.[id];
    if (!c) continue;
    const mine = rows.filter((r) => String(r.team_id) === String(c.dbId));
    if (!mine.length) continue;
    const built = buildTeam({ ...c, id }, mine.map((r) => ({ ...r, team_id: id })), state.realNames !== false, (!c.euroFill && clubTier(state, id)) || { key: "EURO", name: "Europe" });
    const live = teams.find((t) => t.guest && String(t.id) === id);
    if (live) teams = teams.map((t) => (t === live ? { ...built, guest: true } : t));
    else store = [...store.filter((t) => String(t.id) !== id), built];
  }
  const tried = [...new Set([...triedIds(state), ...ids])];
  return {
    ...state,
    teams,
    euroTeams: store,
    guestSquadsTried: { season: state.currentSeason, ids: tried },
    ...(state.euro ? { euro: { ...state.euro, squadsTried: [...new Set([...(state.euro.squadsTried || []), ...ids])] } } : {}),
  };
}
