/**
 * managerCareer.js — the manager's career, season by season, for the
 * Manager Career screen (Settings → "Manager career").
 *
 * Pure: everything comes from what the save already keeps.
 *   • state.managerHistory   job changes: [{ teamId, name, until: { season, week },
 *                            left?: { league, country, flag, pos, of, p, w, d, l, pts,
 *                            sacked, reason, trophies }, to?: { id, name } }]
 *   • state.careerResults    every competitive result of the manager's clubs
 *                            (headToHead.js: list, seasons, players, names)
 *   • state.seasonHistory    final league finish of each season
 *   • state.cupHistory       domestic cup finals; team.trophies (cups, Europe)
 *   • state.tournamentHistory summer tournaments the manager took charge of
 *                            (national sides and the Club World Cup)
 *   • state.awardsHistory    the season's awards (the manager's players)
 *
 * careerTimeline(state) → { summary, seasons: [season card], clubs }
 *   (newest first throughout: seasons, a season's spells, and the clubs)
 *   season card: { season, current, spells: [spell], trophies: [{ name, kind }],
 *                  tournaments: [entry], awards: [line] }
 *   spell: { clubId, name, color, logo, fromWeek, toWeek, ended, sacked, reason,
 *            league, country, flag, level, pos, of, pts, p, w, d, l, gf, ga,
 *            partial, move, comps: [competition line], scorer, apps, totals }
 */
import { archiveOf, archivedName, resultOf, playerSeasons } from "./headToHead";
import { AWARD_DEFS, AWARD_ORDER } from "./awards";

const str = (v) => (v == null ? "" : String(v));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const EURO_RE = /champions|europa|conference|uefa|european|continental/i;

const seasonNo = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : Infinity);
const zero = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
function tally(t, r) {
  t.p++;
  t.gf += num(r.f);
  t.ga += num(r.a);
  const res = resultOf(r);
  if (res === "W") t.w++;
  else if (res === "D") t.d++;
  else t.l++;
  return t;
}

/** The manager's spells in charge: [{ clubId, name, from: {season, week}, to: {season, week} | null, entry }]. */
export function managerSpells(state) {
  const hist = (state?.managerHistory || []).filter((h) => h && h.until);
  const arch = archiveOf(state);
  const firstSeason = Math.min(
    num(state?.currentSeason) || 1,
    ...(state?.seasonHistory || []).map((h) => seasonNo(h?.season)),
    ...arch.list.map((r) => seasonNo(r.s)),
  );
  const out = [];
  let from = { season: Number.isFinite(firstSeason) ? firstSeason : 1, week: 0 };
  hist.forEach((h) => {
    out.push({ clubId: str(h.teamId), name: h.name || archivedName(state, h.teamId), from, to: { season: num(h.until.season), week: num(h.until.week) }, entry: h });
    from = { season: num(h.until.season), week: num(h.until.week) };
  });
  if (state?.playerTeam != null) {
    const t = (state.teams || []).find((x) => str(x.id) === str(state.playerTeam));
    out.push({ clubId: str(state.playerTeam), name: t?.name || archivedName(state, state.playerTeam), from, to: null, entry: null, current: true });
  }
  return out;
}

const clubLook = (state, id) => {
  const t = (state?.teams || []).find((x) => str(x.id) === str(id));
  if (t) return { color: t.teamColor || "", logo: t.teamLogoUrl || "" };
  const w = state?.world?.teams?.[str(id)];
  return { color: w?.color || "", logo: w?.logo || "" };
};

/** How a cup / European / play-off campaign went, from its matches. */
function compOutcome(state, season, clubId, name, kind, games, trophies, ended = false) {
  const last = games[games.length - 1];
  const won = trophies.some((t) => t.season === season && str(t.name).toLowerCase() === str(name).toLowerCase());
  if (won) return { status: "won", label: "Winners" };
  const current = season === state.currentSeason && clubId === str(state.playerTeam);
  if (current) {
    const cup = [state.cup, state.leagueCup].find((c) => c?.season === season && str(c.name) === str(name)) || (state.cup?.season === season ? state.cup : null);
    if (kind === "C" && cup && (cup.alive || []).some((x) => str(x) === clubId) && cup.winner == null) return { status: "alive", label: "Still in" };
    if (kind === "E" && !/super cup/i.test(name) && state.euro?.season === season && !state.euro.done && !state.euro.out) return { status: "alive", label: "Still in" };
    if (kind === "P" && state.playoff?.season === season && state.playoff.winner == null && !state.playoff.done) return { status: "alive", label: "Still in" };
  }
  const round = last?.r || "";
  // Shoot-outs decide draws
  const lastRes = !last ? null : last.ps && last.f === last.a ? (num(last.ps[0]) > num(last.ps[1]) ? "W" : "L") : resultOf(last);
  if (/^final\b/i.test(round) && lastRes === "L") return { status: "final", label: "Runners-up" };
  // The manager left mid-season: how far the run had gone by then
  if (ended && last && lastRes !== "L" && !/^final\b/i.test(round)) {
    if (/league phase|matchday/i.test(round)) return { status: "left", label: "In the league phase when you left" };
    return { status: "left", label: round ? `Still in when you left (${round.replace(/ ?[·-] ?(1st|2nd) leg$/i, "")})` : "Still in when you left" };
  }
  // A domestic cup final lost (cupHistory knows who lost every final)
  const lostFinal =
    /^final\b/i.test(round) ||
    (state?.cupHistory || []).some((c) => c && c.season === season && str(c.runnerUp) === clubId && str(c.name).toLowerCase() === str(name).toLowerCase());
  if (lostFinal) return { status: "final", label: "Runners-up" };
  if (/league phase|matchday/i.test(round)) return { status: "out", label: "Out in the league phase" };
  if (!round) return { status: "out", label: last ? `Out · last game ${resultOf(last)} ${last.f}-${last.a} vs ${archivedName(state, last.o)}` : "Out" };
  return { status: "out", label: `Out in the ${round.replace(/ ?[·-] ?(1st|2nd) leg$/i, "").replace(/ \((1st|2nd) leg\)$/i, "")}`, by: archivedName(state, last.o) };
}

/** Every trophy the manager won, newest first: [{ season, name, kind, clubId }]. */
export function managerTrophies(state) {
  const out = [];
  const seen = new Set();
  const add = (t) => {
    if (!t?.name || t.season == null) return;
    const k = `${t.season}|${str(t.name).toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  const spells = managerSpells(state);
  const inSpell = (sp, season) => season >= sp.from.season && (!sp.to || season <= sp.to.season);
  // League titles: the club the season ended with
  (state?.seasonHistory || []).forEach((h) => {
    if (h?.position === 1) add({ season: h.season, name: `${h.league || "League"} ${h.title ? "regular season" : "title"}`, kind: "league", clubId: str(h.teamId ?? clubAtEnd(state, h.season)) });
  });
  // Spells that ended: what was won before leaving
  spells.forEach((sp) => (sp.entry?.left?.trophies || []).forEach((t) => add({ season: t.season, name: t.name, kind: EURO_RE.test(t.name) ? "europe" : "cup", clubId: sp.clubId })));
  // The current club's cabinet (this spell)
  const cur = spells[spells.length - 1];
  const club = cur && (state.teams || []).find((t) => str(t.id) === cur.clubId);
  (club?.trophies || []).forEach((t) => {
    if (t && inSpell(cur, num(t.season))) add({ season: t.season, name: t.name, kind: t.kind === "europe" || EURO_RE.test(t.name) ? "europe" : "cup", clubId: cur.clubId });
  });
  // Domestic cup finals won (backup for cabinets that left the save)
  (state?.cupHistory || []).forEach((c) => {
    if (!c || c.winner == null) return;
    const sp = spells.find((x) => x.clubId === str(c.winner) && inSpell(x, num(c.season)));
    if (sp) add({ season: c.season, name: c.name || "Cup", kind: "cup", clubId: sp.clubId });
  });
  // Summer tournaments won in charge (national sides, the Club World Cup)
  (state?.tournamentHistory || []).forEach((h) => {
    if (h?.managed && h.userResult === "Winners") add({ season: h.season, name: h.name, kind: "tournament", clubId: null, year: h.year });
  });
  return out.sort((a, b) => num(b.season) - num(a.season));
}

/** The club the manager finished a season with. */
function clubAtEnd(state, season) {
  const h = (state?.seasonHistory || []).find((x) => x?.season === season && x.teamId != null);
  if (h) return str(h.teamId);
  for (const x of state?.managerHistory || []) {
    const u = x?.until || {};
    // left after the season's last week (in the summer): still the club that finished it
    if (num(u.season) > season) return str(x.teamId);
  }
  return str(state?.playerTeam);
}

/** One season of one spell. */
function spellSeason(state, sp, season, trophies) {
  const arch = archiveOf(state);
  const clubId = sp.clubId;
  const startsHere = sp.from.season === season ? sp.from.week : 0;
  const endsHere = sp.to && sp.to.season === season ? sp.to.week : null;
  const games = arch.list.filter((r) => r.s === season && r.t === clubId && r.k !== "F").sort((a, b) => num(a.w) - num(b.w) || num(a.d) - num(b.d));
  const look = clubLook(state, clubId);
  const out = {
    clubId,
    name: sp.name || archivedName(state, clubId),
    color: look.color,
    logo: look.logo,
    fromWeek: startsHere || null,
    toWeek: endsHere,
    ended: endsHere != null,
    current: !!sp.current && season === state.currentSeason,
    sacked: endsHere != null ? !!sp.entry?.left?.sacked : false,
    reason: endsHere != null ? sp.entry?.left?.reason || null : null,
    to: endsHere != null ? sp.entry?.to || null : null,
  };
  // The league line
  const left = endsHere != null ? sp.entry?.left : null;
  const snap = arch.seasons.find((x) => x.s === season && x.t === clubId);
  const hist = (state?.seasonHistory || []).find((h) => h?.season === season && (h.teamId == null ? clubAtEnd(state, season) === clubId : str(h.teamId) === clubId));
  const leagueGames = games.filter((r) => r.k === "L");
  const lg = leagueGames.reduce(tally, zero());
  if (left) {
    Object.assign(out, { league: left.league, country: left.country, flag: left.flag, pos: left.pos ?? null, of: left.of ?? null, pts: left.pts ?? null, partial: true });
    Object.assign(out, left.p ? { p: left.p, w: left.w, d: left.d, l: left.l } : { p: lg.p, w: lg.w, d: lg.d, l: lg.l });
    out.gf = lg.gf;
    out.ga = lg.ga;
  } else if (out.current) {
    const table = [...(state.league || [])].sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor);
    const i = table.findIndex((e) => str(e.teamId) === clubId);
    const row = table[i];
    const meta = state.world?.meta?.[state.world.userLeague] || {};
    Object.assign(out, {
      league: state.leagueData?.leagueName || meta.name || null,
      country: meta.country || null,
      flag: meta.flag || null,
      level: meta.level || state.leagueData?.level || null,
      pos: row && row.played ? i + 1 : null,
      of: table.length || null,
      pts: row ? num(row.points) : null,
      p: row ? num(row.played) : 0,
      w: row ? num(row.won) : 0,
      d: row ? num(row.drawn) : 0,
      l: row ? num(row.lost) : 0,
      gf: row ? num(row.goalsFor) : 0,
      ga: row ? num(row.goalsAgainst) : 0,
      partial: !!startsHere,
      inProgress: true,
    });
  } else {
    Object.assign(out, {
      league: snap?.lg || hist?.league || null,
      level: snap?.lv || hist?.level || null,
      pos: snap?.pos ?? hist?.position ?? null,
      pts: snap?.pts ?? hist?.points ?? null,
      p: snap?.p || lg.p,
      w: snap ? snap.w : lg.w,
      d: snap ? snap.d : lg.d,
      l: snap ? snap.l : lg.l,
      gf: snap ? snap.gf : lg.gf,
      ga: snap ? snap.ga : lg.ga,
      move: hist?.move || null,
      // (the destination of the finish: a European place, not "Relegation" / "Promotion")
      qualified: hist?.competition && !/relegat|promot|play-?off|^none$/i.test(hist.competition) ? hist.competition : null,
      partial: !!startsHere,
    });
  }
  // Took over mid-season: the table row holds the games before him too. The place
  // and points are the club's, the results only his own.
  if (startsHere && arch.list.some((r) => r.s === season)) Object.assign(out, lg);
  // Cups, Europe, play-offs
  const byComp = new Map();
  games.forEach((r) => {
    if (r.k === "L") return;
    // (a European super cup is played as a one-off cup tie: still European)
    const kind = r.k === "C" && EURO_RE.test(r.n || "") ? "E" : r.k;
    const key = `${kind}|${r.n}`;
    if (!byComp.has(key)) byComp.set(key, { kind, name: r.n, games: [] });
    byComp.get(key).games.push(r);
  });
  out.comps = [...byComp.values()]
    .sort((a, b) => "PCE".indexOf(a.kind) - "PCE".indexOf(b.kind))
    .map((c) => {
      const t = c.games.reduce(tally, zero());
      const best = [...c.games].sort((a, b) => b.f - b.a - (a.f - a.a))[0];
      return {
        kind: c.kind,
        name: c.name,
        ...t,
        ...compOutcome(state, season, clubId, c.name, c.kind, c.games, trophies, out.ended),
        best: best && best.f > best.a ? `${best.f}-${best.a} vs ${archivedName(state, best.o)}${best.r ? ` (${best.r})` : ""}` : null,
      };
    });
  // A cup won without a game on record (old saves): still listed
  trophies
    .filter((t) => t.season === season && t.clubId === clubId && t.kind !== "league" && t.kind !== "tournament" && !out.comps.some((c) => str(c.name).toLowerCase() === str(t.name).toLowerCase()))
    .forEach((t) => out.comps.push({ kind: t.kind === "europe" ? "E" : "C", name: t.name, ...zero(), status: "won", label: "Winners" }));
  // Every competitive game
  out.totals = games.reduce(tally, zero());
  // Biggest win and worst defeat of the season
  const byMargin = [...games].sort((a, b) => b.f - b.a - (a.f - a.a) || b.f - a.f);
  const bw = byMargin[0];
  const wl = byMargin[byMargin.length - 1];
  out.biggestWin = bw && bw.f > bw.a ? { score: `${bw.f}-${bw.a}`, opp: archivedName(state, bw.o), comp: bw.n, home: !!bw.h } : null;
  out.worstLoss = wl && wl.f < wl.a ? { score: `${wl.f}-${wl.a}`, opp: archivedName(state, wl.o), comp: wl.n, home: !!wl.h } : null;
  // The players of the season
  const lines = playerSeasons(state, clubId).filter((p) => num(p.s) === season);
  const top = (k) => [...lines].sort((a, b) => num(b[k]) - num(a[k]))[0];
  const sc = top("g");
  const as = top("a");
  const ap = top("ap");
  out.scorer = sc && sc.g > 0 ? { id: sc.id, name: sc.n, n: sc.g } : null;
  out.assister = as && as.a > 0 ? { id: as.id, name: as.n, n: as.a } : null;
  out.apps = ap && ap.ap > 0 ? { id: ap.id, name: ap.n, n: ap.ap } : null;
  return out;
}

/** The season's awards won by the manager's players (top 3 places). */
function seasonAwards(state, season, clubIds) {
  const rec = (state?.awardsHistory || []).find((h) => h?.season === season);
  if (!rec?.awards) return [];
  const out = [];
  AWARD_ORDER.forEach((key) => {
    (rec.awards[key] || []).slice(0, 3).forEach((e, i) => {
      if (e && clubIds.includes(str(e.teamId))) out.push({ key, award: AWARD_DEFS[key]?.name || key, rank: i + 1, playerId: e.playerId, name: e.name, team: e.teamName || null, display: e.display || null });
    });
  });
  return out.sort((a, b) => a.rank - b.rank);
}

/** The whole career, newest first: seasons, the spells inside one, and the clubs. */
export function careerTimeline(state) {
  const spells = managerSpells(state);
  const trophies = managerTrophies(state);
  const first = spells.length ? spells[0].from.season : num(state?.currentSeason) || 1;
  const last = num(state?.currentSeason) || first;
  const seasons = [];
  for (let s = last; s >= first; s--) {
    const mine = spells.filter((sp) => sp.from.season <= s && (!sp.to || sp.to.season >= s));
    // A spell that ended in week 0 of a season (between seasons) doesn't belong to it
    const here = mine.filter((sp) => !(sp.to && sp.to.season === s && sp.to.week <= 0 && sp.from.season < s));
    const rows = here.map((sp) => spellSeason(state, sp, s, trophies)).reverse();
    const tournaments = (state?.tournamentHistory || [])
      .filter((h) => h?.managed && num(h.season) === s)
      .map((h) => ({ id: h.id, key: h.key, name: h.name, year: h.year, kind: h.kind, team: h.userTeam || null, result: h.userResult || null, winner: h.winner?.name || null, score: h.score || null }));
    seasons.push({
      season: s,
      current: s === state.currentSeason,
      spells: rows,
      trophies: trophies.filter((t) => num(t.season) === s),
      tournaments,
      awards: seasonAwards(state, s, rows.map((r) => r.clubId)),
    });
  }
  // Career totals
  const arch = archiveOf(state);
  const all = arch.list.filter((r) => r.k !== "F").reduce(tally, zero());
  const clubs = [];
  // (a club gone back to stands where the latest spell there puts it)
  [...spells].reverse().forEach((sp) => {
    let c = clubs.find((x) => x.id === sp.clubId);
    if (!c) {
      c = { id: sp.clubId, name: sp.name, ...clubLook(state, sp.clubId), spells: 0, current: false, ...zero(), trophies: 0 };
      clubs.push(c);
    }
    c.spells++;
    if (sp.current) c.current = true;
  });
  arch.list.forEach((r) => {
    if (r.k === "F") return;
    const c = clubs.find((x) => x.id === r.t);
    if (c) tally(c, r);
  });
  trophies.forEach((t) => {
    const c = clubs.find((x) => x.id === t.clubId);
    if (c) c.trophies++;
  });
  const summary = {
    seasons: seasons.length,
    clubs: clubs.length,
    ...all,
    winPct: all.p ? Math.round((all.w / all.p) * 100) : 0,
    trophies: trophies.length,
    titles: trophies.filter((t) => t.kind === "league").length,
    cups: trophies.filter((t) => t.kind === "cup").length,
    europe: trophies.filter((t) => t.kind === "europe").length,
    tournaments: (state?.tournamentHistory || []).filter((h) => h?.managed).length,
    sackings: (state?.managerHistory || []).filter((h) => h?.left?.sacked).length + (state?.sacked ? 1 : 0),
    countries: [...new Set(seasons.flatMap((x) => x.spells.map((sp) => sp.country)).filter(Boolean))],
  };
  return { summary, seasons, clubs, trophies };
}
