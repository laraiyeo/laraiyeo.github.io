/**
 * mailSettings.js — what reaches the inbox, and what pops up.
 *
 *   state.settings.mail = {
 *     toasts: "all" | "important" | "off",   // pop-up banners for new mail
 *     muted: { [categoryKey]: true },          // categories that are not delivered
 *     autoDelete: true | false,                // clear out mail older than three weeks
 *   }
 *
 *   Muted categories are filtered out as the mail is created (the reducer
 *   wrapper `withMailSettings` drops new, non-essential mail of a muted
 *   category). Mail that asks for a decision — replies, loan offers, the
 *   board's warnings, a new job — always arrives, whatever the settings say.
 *
 *   Old saves have no settings: everything is delivered and pops up, and old
 *   mail is cleared out.
 *
 *   Housekeeping: when the week (or season) moves on, mail older than
 *   MAIL_MAX_AGE_WEEKS is deleted — except mail still waiting for a decision
 *   (an unanswered reply, a loan offer still open, staff whose contracts ended
 *   and haven't been decided on, an interviewed candidate still on the market).
 */

export const settingsActions = { UPDATE_MAIL_SETTINGS: "UPDATE_MAIL_SETTINGS" };

/** Categories shown in Settings, in order. `types` are the mail `type`s they cover. */
export const MAIL_CATEGORIES = [
  { key: "match", label: "Match reports", desc: "Result, numbers and ratings after each of your games", icon: "football-outline", types: ["match"] },
  { key: "totw", label: "Team of the Week & badges", desc: "Your players in the Team of the Week, badges earned", icon: "star-outline", types: ["totw"] },
  { key: "training", label: "Training reports", desc: "Who improved and who picked up a knock in training", icon: "barbell-outline", types: ["training"] },
  { key: "injury", label: "Injuries & suspensions", desc: "Injuries and bans for your players", icon: "medkit-outline", types: ["injury", "suspension"] },
  { key: "transfer", label: "Transfers & loans", desc: "Signings, sales, loan deals and returns", icon: "swap-horizontal-outline", types: ["transfer", "loan"] },
  { key: "academy", label: "Youth academy", desc: "Intakes, graduations and trialists", icon: "school-outline", types: ["academy"] },
  { key: "cup", label: "Cups & Europe", desc: "Draws, results and prize money", icon: "trophy-outline", types: ["cup"] },
  { key: "season", label: "Season & awards", desc: "Season review, objectives, awards, promotion", icon: "ribbon-outline", types: ["award", "objective"] },
  { key: "finance", label: "Finance", desc: "Treasurer's updates", icon: "wallet-outline", types: ["finance"] },
  { key: "club", label: "Club & ground", desc: "Building work, grants, inspections and other club news", icon: "business-outline", types: ["general"] },
  { key: "staff", label: "Staff", desc: "Interviews, hires and contracts", icon: "people-circle-outline", types: ["staff"] },
  { key: "sponsor", label: "Sponsors", desc: "New deals and expiries", icon: "pricetag-outline", types: ["sponsor"] },
  { key: "fans", label: "Supporters", desc: "Gate reports and fan news", icon: "megaphone-outline", types: ["fans"] },
  { key: "dynamics", label: "Dressing room", desc: "Promises, morale and transfer requests", icon: "people-outline", types: ["dynamics"] },
  { key: "board", label: "Board updates", desc: "Board news (warnings and decisions always arrive)", icon: "briefcase-outline", types: ["board"] },
];

const BY_TYPE = {};
MAIL_CATEGORIES.forEach((c) => c.types.forEach((t) => (BY_TYPE[t] = c.key)));

/** Category key of a mail (unknown types count as club news). */
export function mailCategory(mail) {
  if (!mail) return "club";
  // The season review and promotion mails are "general" mail about the season
  if (/^mail_(season|prorel|obj|awards)_/.test(String(mail.id || ""))) return "season";
  return BY_TYPE[mail.type] || "club";
}

/** Mail that always arrives and always pops up: it needs a decision or is about the job. */
export function isEssentialMail(mail) {
  if (!mail) return false;
  if (mail.requiresReply || (Array.isArray(mail.choices) && mail.choices.length)) return true;
  if (mail.data?.essential || mail.data?.kind === "loanOffer") return true;
  if (mail.type === "welcome") return true;
  return /^mail_(sacked|ultimatum|appeal|newjob|review)_/.test(String(mail.id || ""));
}

export const DEFAULT_MAIL_SETTINGS = { toasts: "all", muted: {}, autoDelete: true };

/** The manager's mail settings with defaults filled in (old saves have none). */
export function getMailSettings(state) {
  const m = state?.settings?.mail || {};
  const toasts = m.toasts === false ? "off" : m.toasts === true ? "all" : ["all", "important", "off"].includes(m.toasts) ? m.toasts : "all";
  return { toasts, muted: m.muted && typeof m.muted === "object" ? m.muted : {}, autoDelete: m.autoDelete !== false };
}

/** Is this mail delivered to the inbox under these settings? */
export function isMailDelivered(mail, settings) {
  if (isEssentialMail(mail)) return true;
  return !settings?.muted?.[mailCategory(mail)];
}

/** Should a new mail pop up as a banner? */
export function shouldToast(mail, settings) {
  const mode = settings?.toasts || "all";
  if (mode === "off") return false;
  if (mode === "important") return isEssentialMail(mail);
  return true;
}

/** UPDATE_MAIL_SETTINGS { toasts?, muted?: { key: bool } } — merges into the current settings. */
export function settingsReducer(state, action) {
  if (action.type !== settingsActions.UPDATE_MAIL_SETTINGS) return state;
  const cur = getMailSettings(state);
  const p = action.payload || {};
  const muted = { ...cur.muted };
  Object.entries(p.muted || {}).forEach(([k, v]) => {
    if (v) muted[k] = true;
    else delete muted[k];
  });
  return {
    ...state,
    settings: { ...(state.settings || {}), mail: { toasts: p.toasts ?? cur.toasts, muted, autoDelete: p.autoDelete ?? cur.autoDelete } },
  };
}

// ── Housekeeping ────────────────────────────────────────────────────────────

export const MAIL_MAX_AGE_WEEKS = 3;

/** Weeks in the current season (the last league week), 38 if unknown. */
function seasonWeeks(state) {
  let max = 0;
  for (const m of state?.matches || []) if (m && !m.isCup && m.week > max) max = m.week;
  return max || 38;
}

/** How many weeks ago a mail arrived (null when it has no week/season stamp). */
export function mailAgeWeeks(mail, state) {
  if (!mail || mail.week == null || mail.season == null || state?.currentWeek == null) return null;
  const len = seasonWeeks(state);
  return ((state.currentSeason || 1) - (mail.season || 1)) * len + ((state.currentWeek || 1) - (mail.week || 1));
}

/** Is this mail still waiting for the manager to decide something? */
export function isPendingMail(mail, state) {
  if (!mail) return false;
  if ((mail.requiresReply || (Array.isArray(mail.choices) && mail.choices.length)) && !mail.answered) return true;
  const d = mail.data;
  if (!d?.kind) return false;
  if (d.kind === "staffExpired") return (d.staff || []).some((m) => !d.decisions?.[String(m?.id ?? m?.name ?? "")]);
  if (d.kind === "loanOffer") {
    const l = (state?.loanedPlayers || []).find((x) => String(x.playerId) === String(d.playerId));
    return !!l?.offers?.some((o) => o.status === "pending");
  }
  if (d.kind === "staffInterview") {
    const c = (state?.staffMarket || []).find((x) => x.id === d.candidateId);
    return !!c && !c.offer;
  }
  return false;
}

/** The inbox with mail older than `maxAge` weeks removed (pending decisions kept). */
export function pruneOldMail(state, maxAge = MAIL_MAX_AGE_WEEKS) {
  const box = state?.mailbox;
  if (!Array.isArray(box) || !box.length) return box;
  const kept = box.filter((m) => {
    const age = mailAgeWeeks(m, state);
    return age == null || age < maxAge || isPendingMail(m, state);
  });
  return kept.length === box.length ? box : kept;
}

/**
 * Reducer wrapper: handles the settings action, carries settings into a new
 * career, drops freshly created mail of muted categories, and clears out old
 * mail when the week moves on.
 */
export function withMailSettings(state, action, reducer) {
  if (action?.type === settingsActions.UPDATE_MAIL_SETTINGS) return settingsReducer(state, action);
  let next = reducer(state, action);
  if (!next || next === state) return next;
  // A new career (or a save from before settings) keeps the manager's preferences
  if (state?.settings && !next.settings) next = { ...next, settings: state.settings };
  const settings = getMailSettings(next);
  // The week moved on: three-week-old mail goes (unless it still needs a decision)
  if (settings.autoDelete && next.playerTeam && state?.playerTeam === next.playerTeam && (next.currentWeek !== state?.currentWeek || next.currentSeason !== state?.currentSeason)) {
    const pruned = pruneOldMail(next);
    if (pruned !== next.mailbox) next = { ...next, mailbox: pruned };
  }
  if (!Object.keys(settings.muted).length || next.mailbox === state?.mailbox || !Array.isArray(next.mailbox)) return next;
  const before = new Set((state?.mailbox || []).map((m) => m.id));
  const kept = next.mailbox.filter((m) => before.has(m.id) || isMailDelivered(m, settings));
  return kept.length === next.mailbox.length ? next : { ...next, mailbox: kept };
}
