/**
 * jobSecurity.js — the board can lose patience.
 *
 *  • Board confidence below 45%: the manager's position goes "under review".
 *    He has the next 4 competitive matches (league, cup, Europe, play-offs —
 *    friendlies don't count, so pre-season / off-season weeks don't either)
 *    to get confidence back to 45%+. Recovering ends the review; running out
 *    of matches while still below 45% gets him dismissed. One final warning
 *    mail if confidence sinks to 25% or lower during a review.
 *    No review in the first 3 weeks at a new club, nor in the same week one
 *    just ended.
 *  • Board confidence 0: dismissed on the spot.
 *  • Dismissed: exactly 5 clubs (fewer only if the league has fewer) offer a
 *    job and the manager must take one. Which clubs depends on the league and
 *    on the manager's record (last season's finish vs. the board's target,
 *    titles, cups, European trophies, promotion, players' awards; a little of
 *    this season too): a good record brings stronger clubs, a poor one weaker
 *    ones. Offers are deterministic for a given state.
 *
 *  Only clubs of the manager's league are offered: other leagues of a world
 *  career are simulated without squads or fixtures, so `takeJob` cannot move
 *  the manager there mid-season.
 */
import { createDefaultFacilities, createDefaultStadium, generateStaffMarket } from "./clubSystems";
import { defaultTicketing } from "./ticketing";
import { generateAcademyPlayers } from "./academy";
import { sortStandings } from "./standings";
import { endLoans } from "./loans";
import { getBoardObjective } from "./weekFlow";

/**
 * What the old club keeps when the manager walks out mid-season: its European
 * campaign goes back to the world simulation (competitions.advanceEuropeComp
 * plays a competition without a manager's club), its unplayed European ties and
 * booked friendlies leave the manager's calendar, its loans end (borrowed
 * players go home, lent players come back) and its loan listings close. The new
 * club's own European campaign is picked up by europeFlow (from scratch if its
 * league phase hasn't started, simulated otherwise).
 */
export function handOverOldClub(state) {
  const oldId = state.playerTeam;
  if (oldId == null) return state;
  let s = state;
  try {
    const ended = endLoans(s, { seasonEnd: true });
    // Keep the new manager's inbox clean: the old club's loan mails aren't his
    s = { ...ended, mailbox: s.mailbox };
  } catch (e) {
    console.warn("Loans hand-over failed:", e);
  }
  const old = String(oldId);
  const involves = (m) => String(m.homeTeam) === old || String(m.awayTeam) === old;
  const matches = (s.matches || []).filter((m) => m.played || !involves(m) || !(m.isEuro || m.isFriendly));
  const europe = s.world?.europe;
  const comps = europe?.comps
    ? Object.fromEntries(Object.entries(europe.comps).map(([k, c]) => [k, String(c.userId) === old ? { ...c, userId: null } : c]))
    : null;
  return {
    ...s,
    matches,
    euro: null,
    euroTeams: [],
    loanedPlayers: (s.loanedPlayers || []).filter((l) => l.onLoan),
    ...(comps ? { world: { ...s.world, europe: { ...europe, comps } } } : {}),
  };
}

export const REVIEW_THRESHOLD = 45;
export const REVIEW_MATCHES = 5;
export const NEW_CLUB_GRACE_WEEKS = 6;
export const OFFER_COUNT = 5;
const ULTIMATUM_AT = 25;

const strength = (t) => {
  const top = [...(t?.players || [])].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 16);
  return top.reduce((s, p) => s + (p.overall || 0), 0) / Math.max(1, top.length);
};
const same = (a, b) => a != null && b != null && String(a) === String(b);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const hashStr = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rngFrom = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const mail = (state, id, subject, body, type = "board") => ({ id, subject, body, type, read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now() });

/** League table order (the one the Home tab and Standings screen use). */
const standings = (state) => sortStandings((state.league || []).filter(Boolean));

/** Competitive matches (not friendlies) the manager's club has played this season. */
export function competitivePlayed(state) {
  const me = state?.playerTeam;
  const season = state?.currentSeason;
  return (state?.matches || []).filter((m) => m && m.played && !m.isFriendly && (m.season ?? season) === season && (same(m.homeTeam, me) || same(m.awayTeam, me))).length;
}

// ── The manager's record ───────────────────────────────────────────────────
/**
 * How the manager's record reads to other boards: a score (about -2 … +3)
 * and the highlights a club might mention. Last season counts most; this
 * season a little (fully when there is no previous season).
 */
export function managerRecord(state) {
  const season = state?.currentSeason || 1;
  const teams = state?.teams || [];
  const me = teams.find((t) => same(t.id, state?.playerTeam));
  const n = Math.max(2, (state?.league || []).length || 20);
  const leagueName = state?.leagueData?.leagueName || "league";
  const highlights = [];
  let score = 0;
  const trophiesIn = (s) => {
    const list = [];
    const seen = new Set();
    (Array.isArray(me?.trophies) ? me.trophies : []).forEach((t) => {
      if (t && t.season === s && !seen.has(String(t.name).toLowerCase())) {
        seen.add(String(t.name).toLowerCase());
        list.push(t.name || "Cup");
      }
    });
    (Array.isArray(state?.cupHistory) ? state.cupHistory : []).forEach((c) => {
      if (c && c.season === s && same(c.winner, me?.id) && !seen.has(String(c.name).toLowerCase())) {
        seen.add(String(c.name).toLowerCase());
        list.push(c.name || "Cup");
      }
    });
    return list;
  };
  const cupScore = (names, weight) => {
    names.forEach((name) => {
      const euro = /champions league|europa|conference|european|uefa|super cup/i.test(name);
      score += (euro ? 1.3 : 0.8) * weight;
      highlights.push({ kind: euro ? "europe" : "cup", text: `Impressed by your ${name} win`, weight: euro ? 5 : 4 });
    });
  };

  const hist = (Array.isArray(state?.seasonHistory) ? state.seasonHistory : []).filter((h) => h && h.season < season);
  const last = hist.length ? hist[hist.length - 1] : null;
  const hasLast = !!last && last.season === season - 1;
  if (hasLast) {
    const pos = last.position;
    if (pos) {
      score += (1 - (pos - 1) / (n - 1) - 0.5) * 1.5;
      if (pos === 1) {
        score += 1;
        highlights.push({ kind: "title", text: `Want the manager who won the ${last.league || leagueName} title`, weight: 6 });
      } else if (pos <= 3) highlights.push({ kind: "finish", text: `Your ${ord(pos)}-place finish last season caught their eye`, weight: 2 });
    }
    if (last.move === "promoted") {
      score += 0.8;
      highlights.push({ kind: "promotion", text: "Admired your promotion campaign", weight: 4 });
    } else if (last.move === "relegated") score -= 1;
    const review = state?.lastSeasonReview;
    if (review && review.season === last.season && Array.isArray(review.objectives) && review.objectives.length) {
      const main = review.objectives.find((o) => o.main);
      if (main) {
        score += main.achieved ? 0.6 : -0.6;
        if (main.achieved) highlights.push({ kind: "objective", text: "Liked that you hit the board's main target last season", weight: 1 });
      }
      score += (review.objectives.filter((o) => o.achieved).length / review.objectives.length - 0.5) * 0.6;
      const won = (review.awardLines || []).filter((l) => l && l.rank === 1).length;
      if (won) {
        score += Math.min(0.45, won * 0.15);
        highlights.push({ kind: "awards", text: "Rate how your players developed into award winners", weight: 1 });
      }
    }
    cupScore(trophiesIn(season - 1), 1);
  }

  // This season so far
  const w = hasLast ? 0.35 : 1;
  const table = standings(state);
  const myRow = table.findIndex((e) => same(e.teamId, me?.id));
  const played = table[myRow]?.played || 0;
  if (me && myRow >= 0 && played >= 3) {
    const byStrength = teams.filter((t) => table.some((e) => same(e.teamId, t.id))).sort((a, b) => strength(b) - strength(a));
    const expected = byStrength.findIndex((t) => same(t.id, me.id));
    const over = (expected - myRow) / (n - 1); // + = above where the squad says
    score += (over * 1.5 + (1 - myRow / (n - 1) - 0.5) * 0.5) * w;
  }
  cupScore(trophiesIn(season), hasLast ? 0.8 : 1);

  return { score: Math.round(clamp(score, -2, 3) * 100) / 100, highlights: highlights.sort((a, b) => b.weight - a.weight), basis: hasLast ? "last season" : "this season" };
}

// ── Job offers ──────────────────────────────────────────────────────────────
/** Clubs that can hire the manager: his league's clubs (guests excluded), never his own. */
function offerPool(state, excludeId) {
  const inLeague = new Set((state?.league || []).map((e) => String(e?.teamId)));
  return (state?.teams || []).filter(
    (t) => t && !same(t.id, state.playerTeam) && !same(t.id, excludeId) && (!inLeague.size || inLeague.has(String(t.id))) && (t.players || []).length > 0,
  );
}

const TIER_LABEL = { reach: "Ambitious move", fit: "Good fit", safe: "Safe option" };

/**
 * Exactly 5 clubs willing to hire the manager (fewer only when the league
 * doesn't have 5 other clubs), spread across a band: 1 ambitious, 3 at his
 * level, 1 safe. The band's centre is where his old club stood in the league,
 * moved up by a good record and down by a poor one (and a little down for
 * the sacking). Deterministic for a given state.
 */
export function jobOffers(state) {
  const excludeId = state?.sacked?.teamId;
  const pool = offerPool(state, excludeId).map((t) => ({ t, s: strength(t) })).sort((a, b) => b.s - a.s || String(a.t.id).localeCompare(String(b.t.id)));
  if (!pool.length) return [];
  const me = (state.teams || []).find((t) => same(t.id, state.playerTeam));
  const myStr = me ? strength(me) : pool[Math.floor(pool.length / 2)].s;
  const last = Math.max(1, pool.length - 1);
  const pct = (i) => (pool.length === 1 ? 0.5 : i / last); // 0 = strongest
  const myPct = clamp(pool.filter((x) => x.s > myStr).length / pool.length, 0, 1);
  const record = managerRecord(state);
  const target = clamp(myPct + 0.12 - 0.15 * record.score, 0, 1);
  const rng = rngFrom(hashStr(`offers|${state.currentSeason}|${state.currentWeek}|${state.playerTeam}|${state.leagueData?.leagueId ?? ""}`));
  const reachGap = record.score > 1.5 ? 0.32 : 0.22;
  const slots = [
    { tier: "reach", want: target - reachGap },
    { tier: "fit", want: target - 0.06 },
    { tier: "fit", want: target },
    { tier: "fit", want: target + 0.06 },
    { tier: "safe", want: target + 0.24 },
  ];
  const used = new Set();
  const picks = [];
  slots.slice(0, Math.min(OFFER_COUNT, pool.length)).forEach((slot) => {
    let best = -1;
    let bestD = Infinity;
    pool.forEach((x, i) => {
      if (used.has(i)) return;
      const d = Math.abs(pct(i) - clamp(slot.want, 0, 1)) + rng() * 0.04;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) {
      used.add(best);
      picks.push({ ...pool[best], i: best, tier: slot.tier });
    }
  });
  // Strongest first; the strongest pick is the ambitious one, the weakest the safe one
  picks.sort((a, b) => a.i - b.i);
  if (picks.length >= 3) picks.forEach((p, k) => (p.tier = k === 0 ? "reach" : k === picks.length - 1 ? "safe" : "fit"));

  const table = standings(state);
  const n = Math.max(1, table.length);
  const leagueName = state.leagueData?.leagueName || "";
  const highlights = [...record.highlights];
  const usedReasons = new Set();
  return picks.map((p, k) => {
    const posIdx = table.findIndex((e) => same(e.teamId, p.t.id));
    const position = posIdx + 1;
    const strRank = pool.length ? p.i : 0;
    // One line on why they called: the manager's record first, then the club's situation (no repeats)
    const played = posIdx >= 0 ? table[posIdx]?.played || 0 : 0;
    const cands = [];
    if ((p.tier === "reach" || (p.tier === "fit" && k === 1)) && highlights.length) cands.push(highlights.shift().text);
    if (played >= 3 && posIdx >= n - 4) cands.push("Need a manager to keep them up");
    if (played >= 3 && posIdx - strRank >= 4) cands.push("Underachieving squad that needs a fresh voice");
    if (played >= 3 && strRank - posIdx >= 4) cands.push("Want someone to build on a strong start");
    if (p.tier === "reach") cands.push(record.score > 0.5 ? "Ambitious board chasing silverware" : "Willing to gamble on your potential");
    if (p.tier === "safe") cands.push(record.score < 0 ? "Willing to give you a fresh start" : "Promise patience and a long-term project");
    if (highlights.length && rng() < 0.6) cands.push(highlights.shift().text);
    const generic = ["Want a manager who knows the league", "Like your ideas and your style of play", "Looking for stability after a turbulent spell", "See you as the right fit for their young squad", "Want to build something long-term with you"];
    const g0 = Math.floor(rng() * generic.length);
    generic.forEach((_, j) => cands.push(generic[(g0 + j) % generic.length]));
    const reason = cands.find((r) => !usedReasons.has(r)) || cands[0];
    usedReasons.add(reason);
    return {
      teamId: p.t.id,
      name: p.t.name,
      strength: Math.round(p.s),
      position: position > 0 ? position : 0,
      league: leagueName,
      tier: p.tier,
      tierLabel: TIER_LABEL[p.tier],
      reason,
    };
  });
}

/** Offers that need regenerating (old saves: 3 offers, no reasons, clubs gone). */
export function offersStale(state) {
  const sacked = state?.sacked;
  if (!sacked || !state.playerTeam) return false;
  const offers = Array.isArray(sacked.offers) ? sacked.offers : [];
  const want = Math.min(OFFER_COUNT, offerPool(state, sacked.teamId).length);
  if (offers.length < want) return true;
  return offers.some((o) => !o || !o.reason || same(o.teamId, state.playerTeam) || !(state.teams || []).some((t) => same(t.id, o.teamId)));
}

/** Old saves dismissed with the 3-offer system get the 5 offers (unchanged state otherwise). */
export function ensureSackedOffers(state) {
  if (!offersStale(state)) return state;
  const teamId = state.sacked.teamId ?? state.playerTeam;
  const s = { ...state, sacked: { ...state.sacked, teamId } };
  return { ...s, sacked: { ...s.sacked, offers: jobOffers(s) } };
}

// ── Board review ────────────────────────────────────────────────────────────
/** The review as the UI shows it: null when the manager is safe. */
export function boardReviewStatus(state) {
  const r = state?.jobReview;
  if (!r || state?.sacked) return null;
  const trust = state.managerTrust ?? 65;
  return { matchesLeft: r.matchesLeft ?? REVIEW_MATCHES, target: REVIEW_THRESHOLD, trust, needed: Math.max(0, REVIEW_THRESHOLD - trust), lowest: r.lowest ?? trust };
}

function canStartReview(state) {
  const { currentSeason: season, currentWeek: week } = state;
  // A brand-new career counts as starting the job in week 1 of season 1
  const start = state.jobStarted || { season: 1, week: 1 };
  if (start && start.season === season && week - (start.week || 1) < NEW_CLUB_GRACE_WEEKS) return false;
  const ended = state.jobReviewEnded;
  if (ended && ended.season === season && ended.week === week) return false;
  return true;
}

function sack(state, why) {
  const team = state.teams.find((t) => same(t.id, state.playerTeam));
  const base = { ...state, jobReview: null, sacked: { season: state.currentSeason, week: state.currentWeek, teamName: team?.name, teamId: state.playerTeam, reason: why } };
  const offers = jobOffers(base);
  const trust = state.managerTrust ?? 0;
  const lines = offers.map((o) => `• ${o.name} (${o.position ? `${ord(o.position)} in the table, ` : ""}squad ${o.strength} OVR) — ${o.reason}`);
  return {
    ...base,
    sacked: { ...base.sacked, offers },
    mailbox: [
      mail(
        state,
        `mail_sacked_${state.currentSeason}_${state.currentWeek}`,
        `${team?.name} have relieved you of your duties`,
        `${why === "review" ? `Your position was under review and board confidence is still ${trust}% after ${REVIEW_MATCHES} matches.` : "The board has lost all confidence in you."} Your contract has been terminated.${
          offers.length ? `\n\n${offers.length} club${offers.length === 1 ? " has" : "s have"} been in touch about their vacancies — you must choose one:\n${lines.join("\n")}` : ""
        }`,
      ),
      ...(state.mailbox || []),
    ],
  };
}

/** Run after every match / week / season change. Idempotent (same state back when nothing changes). */
export function checkJobSecurity(state) {
  if (!state?.playerTeam || state.sacked) return state;
  const trust = state.managerTrust ?? 65;
  if (trust <= 0) return sack(state, "zero");
  const { currentSeason: season, currentWeek: week } = state;
  const prev = state.jobReview;

  if (prev) {
    const n = competitivePlayed(state);
    const c = prev.counted || { season, n };
    const delta = c.season === season ? Math.max(0, n - (c.n || 0)) : n;
    const played = (prev.matchesPlayed || 0) + delta;
    const review = { ...prev, matchesPlayed: played, matchesLeft: Math.max(0, REVIEW_MATCHES - played), counted: { season, n }, lowest: Math.min(prev.lowest ?? trust, trust) };
    if (trust >= REVIEW_THRESHOLD) {
      return {
        ...state,
        jobReview: null,
        jobReviewEnded: { season, week },
        mailbox: [
          mail(state, `mail_review_over_${season}_${week}`, "The board review is over", `Board confidence is back to ${trust}%. The board are satisfied with the response and your position is no longer under review — keep it above ${REVIEW_THRESHOLD}%.`),
          ...(state.mailbox || []),
        ],
      };
    }
    if (review.matchesLeft <= 0) {
      // A manager on course for the season objective gets one reprieve a season:
      // the board won't sack someone doing what they asked (e.g. a new club
      // sitting clear of the drop after a poor start).
      const obj = getBoardObjective(state);
      if (obj && obj.status === "on_track" && state.jobReprieve?.season !== season) {
        return {
          ...state,
          managerTrust: Math.max(trust, REVIEW_THRESHOLD),
          jobReview: null,
          jobReviewEnded: { season, week },
          jobReprieve: { season, week },
          mailbox: [
            mail(
              state,
              `mail_review_reprieve_${season}_${week}`,
              "The board will stand by you, for now",
              `Board confidence only reached ${trust}% during the review, but you are ${ord(obj.pos)} and on course for the season objective (${obj.label}). The board have decided to keep faith with you, and the review is over.\n\nThis is a one-off: if confidence falls below ${REVIEW_THRESHOLD}% again this season and doesn't recover, they won't be so patient.`,
            ),
            ...(state.mailbox || []),
          ],
        };
      }
      return sack({ ...state, jobReview: review }, "review");
    }
    let s = state;
    if (trust <= ULTIMATUM_AT && !review.ultimatum) {
      review.ultimatum = true;
      s = {
        ...s,
        mailbox: [
          mail(
            state,
            `mail_ultimatum_${season}_${week}`,
            "Board ultimatum",
            `Board confidence has fallen to ${trust}%. This is your final warning: get it back to ${REVIEW_THRESHOLD}% within ${review.matchesLeft} competitive match${review.matchesLeft === 1 ? "" : "es"} or you will be dismissed — and if it reaches 0% you will be dismissed immediately.`,
          ),
          ...(s.mailbox || []),
        ],
      };
    }
    const changed = s !== state || ["matchesPlayed", "matchesLeft", "lowest"].some((k) => review[k] !== prev[k]) || !prev.counted || prev.counted.season !== season || prev.counted.n !== review.counted.n;
    return changed ? { ...s, jobReview: review } : state;
  }

  if (trust < REVIEW_THRESHOLD && canStartReview(state)) {
    const review = {
      startedSeason: season,
      startedWeek: week,
      startTrust: trust,
      lowest: trust,
      matchesPlayed: 0,
      matchesLeft: REVIEW_MATCHES,
      counted: { season, n: competitivePlayed(state) },
      ultimatum: trust <= ULTIMATUM_AT,
    };
    return {
      ...state,
      jobReview: review,
      mailbox: [
        mail(
          state,
          `mail_review_${season}_${week}`,
          "Your position is under review",
          `Board confidence has dropped to ${trust}%, below the ${REVIEW_THRESHOLD}% the board will accept. Your position is now under review: get confidence back to ${REVIEW_THRESHOLD}% or more within the next ${REVIEW_MATCHES} competitive matches (friendlies don't count) or you will be dismissed. If it falls to 0% you will be dismissed immediately.\n\nWins, meeting your season objectives and good cup runs all help.`,
        ),
        ...(state.mailbox || []),
      ],
    };
  }
  return state;
}

/** Appeal once per career: survive with a reduced budget. (No longer offered in the game.) */
export function appealBoard(state) {
  if (!state.sacked || state.secondChanceUsed) return state;
  return {
    ...state,
    sacked: null,
    jobReview: null,
    secondChanceUsed: true,
    managerTrust: 25,
    teams: state.teams.map((t) => (t.id === state.playerTeam ? { ...t, budget: Math.round((t.budget || 0) * 0.8) } : t)),
    mailbox: [
      mail(state, `mail_appeal_${Date.now()}`, "The board give you one last chance", "After a long meeting the board has agreed to keep you on — with 20% less to spend and no more second chances."),
      ...(state.mailbox || []),
    ],
  };
}

/** Take over another club in the same league mid-career. */
export function takeJob(state, teamId) {
  const team = state.teams.find((t) => same(t.id, teamId));
  if (!team || same(team.id, state.playerTeam)) return state;
  const id = team.id;
  const academyPlayers = team.academyPlayers?.length ? team.academyPlayers : generateAcademyPlayers(8).map((p) => ({ ...p, teamId: id, teamName: team.name }));
  const old = state.teams.find((t) => same(t.id, state.playerTeam));
  state = handOverOldClub(state);
  return {
    ...state,
    playerTeam: id,
    sacked: null,
    jobReview: null,
    jobReviewEnded: null,
    jobReprieve: null,
    jobStarted: { season: state.currentSeason, week: state.currentWeek },
    boardWarnedSeason: null,
    managerTrust: 60,
    trustChange: 0,
    facilities: createDefaultFacilities(),
    stadium: createDefaultStadium(),
    ticketing: defaultTicketing(),
    staff: {},
    staffMarket: generateStaffMarket(6, 0),
    sponsors: [],
    sponsorOffers: [],
    dynamics: null,
    pendingEvent: null,
    teams: state.teams.map((t) => (t.id === id ? { ...t, academyPlayers } : t)),
    managerHistory: [...(state.managerHistory || []), { teamId: old?.id, name: old?.name, until: { season: state.currentSeason, week: state.currentWeek } }],
    mailbox: [
      mail(state, `mail_newjob_${id}_${Date.now()}`, `Welcome to ${team.name}`, `You have been appointed manager of ${team.name}. The board expects a fresh start — check your new objectives, squad and facilities.`, "welcome"),
      ...(state.mailbox || []),
    ],
  };
}
