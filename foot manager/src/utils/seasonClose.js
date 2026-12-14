/**
 * seasonClose.js — everything that happens on the final whistle of a season,
 * before players age and fixtures regenerate: objective bonuses and the
 * awards gala. Runs inside ADVANCE_SEASON.
 */
import { evaluateAllObjectives, leagueWealth, formatBonus } from "./objectives";
import { applySeasonAwards, AWARD_DEFS } from "./awards";

const ORD = ["1st", "2nd", "3rd", "4th", "5th"];

export function closeSeason(state) {
  const wealth = leagueWealth(state.teams);
  const season = state.currentSeason;
  const now = Date.now();
  const mails = [];
  const finances = [];
  let budgetDelta = 0;
  let trustDelta = 0;

  // ── Objectives ──
  const evaluated = evaluateAllObjectives(state);
  if (evaluated.length) {
    let paid = 0;
    const lines = evaluated.map((o) => {
      const amt = o.progress.achieved ? o.progress.payout : 0;
      paid += amt;
      if (o.main) trustDelta += o.progress.achieved ? 10 : -15;
      return `${o.progress.achieved ? "✅" : "❌"} ${o.label}${o.main ? " (main)" : ""} — ${o.progress.display}${amt ? ` · +${formatBonus(amt)}` : ""}`;
    });
    budgetDelta += paid;
    if (paid > 0) {
      finances.push({
        id: `fin_obj_s${season}_${now}`,
        type: "bonus",
        description: `Season ${season} objective bonuses`,
        amount: paid,
        balance: 0,
        week: 1,
        season: season + 1,
        timestamp: now,
      });
    }
    mails.push({
      id: `mail_obj_${season}_${now}`,
      subject: `Season ${season} Objectives: ${evaluated.filter((o) => o.progress.achieved).length}/${evaluated.length} met`,
      body: `${lines.join("\n")}\n\nTotal bonus: ${formatBonus(paid)}.${trustDelta > 0 ? " The board are delighted." : trustDelta < 0 ? " The board are disappointed you missed the main objective." : ""}`,
      type: "objective",
    });
  }

  // ── Awards gala ──
  const gala = applySeasonAwards(state, wealth);
  let s = gala.state;
  budgetDelta += gala.bonus;
  if (gala.bonus > 0) {
    finances.push({
      id: `fin_awards_s${season}_${now}`,
      type: "bonus",
      description: `Season ${season} awards prize money`,
      amount: gala.bonus,
      balance: 0,
      week: 1,
      season: season + 1,
      timestamp: now + 1,
    });
  }
  const winners = Object.entries(gala.record.awards)
    .map(([k, list]) => (list[0] ? `${AWARD_DEFS[k].name}: ${list[0].name} (${list[0].teamName}) — ${list[0].display}` : null))
    .filter(Boolean);
  const mine = gala.lines.map((l) => `${AWARD_DEFS[l.key].name}: ${l.name} finished ${ORD[l.rank - 1]} (+${formatBonus(l.amount)})`);
  mails.push({
    id: `mail_awards_${season}_${now}`,
    subject: `Season ${season} Awards${gala.lines.some((l) => l.rank === 1) ? " — your players won!" : ""}`,
    body: `${winners.join("\n")}${mine.length ? `\n\nYour nominees:\n${mine.join("\n")}\nTotal: ${formatBonus(gala.bonus)}` : "\n\nNone of your players made the top five this year."}`,
    type: "award",
  });

  s = {
    ...s,
    teams: s.teams.map((t) => (t.id === state.playerTeam ? { ...t, budget: t.budget + budgetDelta } : t)),
    managerTrust: Math.max(0, Math.min(100, (state.managerTrust ?? 65) + trustDelta)),
    mailbox: [
      ...mails.map((m, i) => ({ read: false, week: 1, season: season + 1, timestamp: now + 10 + i, ...m })),
      ...(state.mailbox || []),
    ],
    finances: [...finances, ...(state.finances || [])].slice(0, 400),
    lastSeasonReview: {
      season,
      objectives: evaluated.map((o) => ({ label: o.label, main: o.main, achieved: o.progress.achieved, payout: o.progress.achieved ? o.progress.payout : 0, display: o.progress.display })),
      awardLines: gala.lines,
      bonus: budgetDelta,
    },
  };
  return s;
}
