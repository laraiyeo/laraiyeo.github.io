/**
 * jobSecurity.js — the board can lose patience.
 *
 *  • Board confidence ≤ 25: one ultimatum mail per season.
 *  • Board confidence 0: you're sacked. You may appeal once per career
 *    (confidence reset to 25, transfer budget cut by 20%), take a job offer
 *    from another club in the league, or start a new career.
 */
import { createDefaultFacilities, createDefaultStadium, generateStaffMarket } from "./clubSystems";
import { defaultTicketing } from "./ticketing";
import { generateAcademyPlayers } from "./academy";

const strength = (t) => {
  const top = [...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
  return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
};

const mail = (state, id, subject, body, type = "board") => ({ id, subject, body, type, read: false, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now() });

/** Clubs willing to hire a manager who was just sacked: mostly weaker sides. */
export function jobOffers(state) {
  const me = state.teams.find((t) => t.id === state.playerTeam);
  const myStr = strength(me);
  const pool = state.teams
    .filter((t) => t.id !== state.playerTeam)
    .map((t) => ({ t, s: strength(t) }))
    .filter((x) => x.s <= myStr + 1)
    .sort((a, b) => b.s - a.s);
  const picks = [];
  const step = Math.max(1, Math.floor(pool.length / 3));
  for (let i = 0; i < pool.length && picks.length < 3; i += step) picks.push(pool[i]);
  if (!picks.length) picks.push(...state.teams.filter((t) => t.id !== state.playerTeam).slice(-3).map((t) => ({ t, s: strength(t) })));
  return picks.map(({ t, s }) => ({
    teamId: t.id,
    name: t.name,
    strength: Math.round(s),
    position: (state.league || []).findIndex((e) => e.teamId === t.id) + 1,
  }));
}

/** Run after every match / season change. Idempotent. */
export function checkJobSecurity(state) {
  if (!state?.playerTeam || state.sacked) return state;
  const trust = state.managerTrust ?? 65;
  if (trust <= 0) {
    const team = state.teams.find((t) => t.id === state.playerTeam);
    const offers = jobOffers(state);
    return {
      ...state,
      sacked: { season: state.currentSeason, week: state.currentWeek, teamName: team?.name, offers },
      mailbox: [
        mail(
          state,
          `mail_sacked_${state.currentSeason}_${state.currentWeek}`,
          `${team?.name} have relieved you of your duties`,
          `The board has lost all confidence and terminated your contract. ${offers.length ? `${offers.map((o) => o.name).join(", ")} have been in touch about their vacancies.` : ""}`,
        ),
        ...(state.mailbox || []),
      ],
    };
  }
  if (trust <= 25 && state.boardWarnedSeason !== state.currentSeason) {
    return {
      ...state,
      boardWarnedSeason: state.currentSeason,
      mailbox: [
        mail(
          state,
          `mail_ultimatum_${state.currentSeason}`,
          "Board ultimatum",
          `The board is losing patience (confidence ${trust}%). Results must improve quickly — if confidence reaches zero you will be dismissed. Meeting your season objectives and good cup runs will help.`,
        ),
        ...(state.mailbox || []),
      ],
    };
  }
  return state;
}

/** Appeal once per career: survive with a reduced budget. */
export function appealBoard(state) {
  if (!state.sacked || state.secondChanceUsed) return state;
  return {
    ...state,
    sacked: null,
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
  const team = state.teams.find((t) => t.id === teamId);
  if (!team || teamId === state.playerTeam) return state;
  const academyPlayers = team.academyPlayers?.length ? team.academyPlayers : generateAcademyPlayers(8).map((p) => ({ ...p, teamId, teamName: team.name }));
  const old = state.teams.find((t) => t.id === state.playerTeam);
  return {
    ...state,
    playerTeam: teamId,
    sacked: null,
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
    teams: state.teams.map((t) => (t.id === teamId ? { ...t, academyPlayers } : t)),
    managerHistory: [...(state.managerHistory || []), { teamId: old?.id, name: old?.name, until: { season: state.currentSeason, week: state.currentWeek } }],
    mailbox: [
      mail(state, `mail_newjob_${teamId}_${Date.now()}`, `Welcome to ${team.name}`, `You have been appointed manager of ${team.name}. The board expects a fresh start — check your new objectives, squad and facilities.`, "welcome"),
      ...(state.mailbox || []),
    ],
  };
}
