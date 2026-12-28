// Club events (the "CLUB EVENT" pop-up): picking a template, tailoring it to
// the club, and applying the manager's choice.
//
// The templates live in clubSystems.js (EVENT_TEMPLATES / rollRandomEvent).
// The roll fills in the specifics. A named star player is attached for the
// injury and transfer-rumour events, and the actual 14-year-old for the
// academy prodigy. Money is scaled to the league, so a non-league club isn't
// handed a $1.5M grant. resolveClubEvent then applies every effect key and
// returns plain-English outcome lines for the follow-up card.

import { rollRandomEvent, FACILITY_DEFS } from "./clubSystems";
import { generateAcademyPlayers, academyCapacity, academyCountry } from "./academy";
import { moneyScale } from "./clubScale";
import { choiceBlocks } from "./money";
import { lastName } from "./playerName";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt = (n) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(a % 1e6 ? 1 : 0)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${a}`;
  return n < 0 ? `-${s}` : s;
};
const POS_WORD = { GK: "goalkeeper", DEF: "defender", MID: "midfielder", FWD: "forward" };
const myTeam = (s) => (s.teams || []).find((t) => t.id === s.playerTeam);
/** Two significant figures: $600K, $1.2M, $80K (event amounts read as round numbers). */
const round2 = (v) => {
  if (!v) return 0;
  const m = 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1);
  return Math.round(v / m) * m;
};

/** The player the press (or the physio) would mean by "your star player". */
export function starPlayer(team) {
  const fit = (team?.players || []).filter((p) => !(p.injured > 0) && !p.loanedOut);
  return [...fit].sort((a, b) => (b.overall || 0) - (a.overall || 0))[0] || null;
}

/** The best of a few generated 14-year-olds: the one the coaches raved about. */
export function makeProdigy(state) {
  const level = state.facilities?.youthAcademy?.level || 1;
  const pool = generateAcademyPlayers(3, Math.min(5, level + 1), { nationality: academyCountry(state) });
  const best = pool.sort((a, b) => (b.academyPotential || 0) - (a.academyPotential || 0))[0];
  return { ...best, age: 14, prodigy: true };
}

/** Academy room for one more: { cap, n, full, drop } (drop = who'd make way). */
function academyRoom(state) {
  const team = myTeam(state);
  const list = team?.academyPlayers || [];
  const cap = academyCapacity(state.facilities?.youthAcademy?.level || 1);
  const unlocked = list.filter((p) => !p.locked).sort((a, b) => (a.academyPotential || a.potential || 0) - (b.academyPotential || b.potential || 0));
  return { cap, n: list.length, full: list.length >= cap, drop: list.length >= cap ? unlocked[0] || null : null };
}

/** Fill in the details of a rolled template for this club. */
export function personaliseEvent(state, event) {
  if (!event) return event;
  const scale = moneyScale(state);
  const choices = (event.choices || []).map((c) => {
    const e = { ...(c.effect || {}) };
    if (e.money) e.money = round2(e.money * scale);
    return { ...c, effect: e };
  });
  let ev = { ...event, choices };
  const team = myTeam(state);
  const star = starPlayer(team);

  if (ev.id === "youth_prodigy") {
    const p = makeProdigy(state);
    const room = academyRoom(state);
    const blocked = room.full && !room.drop;
    ev = {
      ...ev,
      prospect: p,
      body: `Your youth coaches have spotted ${p.name}, a 14-year-old ${POS_WORD[p.position] || p.position}, at a local tournament. Rated ${p.overall} now, but they believe he could reach ${p.academyPotential}+.${room.full ? (room.drop ? ` The academy is full (${room.n}/${room.cap}), so ${room.drop.name} would have to make way.` : ` The academy is full (${room.n}/${room.cap}) and everyone in it is locked.`) : ""}`,
      choices: ev.choices.map((c) =>
        c.effect.academyPlayer
          ? blocked
            ? { ...c, label: "No room to sign him", hint: "Unlock or release someone in the academy first", effect: {}, tone: "neutral" }
            : { ...c, hint: `${fmt(c.effect.money || 0)} · joins the academy${room.drop ? ` · ${room.drop.name} released` : ""}` }
          : { ...c, hint: "He'll sign for someone else" },
      ),
    };
  }
  if (ev.id === "injury_scare" && star) {
    ev = {
      ...ev,
      subject: { id: star.id, name: star.name },
      body: `${star.name} took a heavy knock in training. The physio wants to send him for scans before the weekend.`,
      choices: ev.choices.map((c) =>
        c.effect.scan ? { ...c, hint: `${fmt(c.effect.money || 0)} · no risk of it getting worse` }
        : c.effect.injuryRisk ? { ...c, hint: `${Math.round(c.effect.injuryRisk * 100)}% chance he misses 1–3 games` } : c,
      ),
    };
  }
  if (ev.id === "transfer_rumour" && star) {
    ev = {
      ...ev,
      subject: { id: star.id, name: star.name },
      body: `Media reports link ${star.name} with a move away. The dressing room is waiting to see how you react.`,
      choices: ev.choices.map((c) =>
        c.effect.playerMorale ? { ...c, hint: `${lastName(star.name)}'s morale ${c.effect.playerMorale > 0 ? "+" : ""}${c.effect.playerMorale}` } : c,
      ),
    };
  }
  // Generic hints for anything without one yet
  ev.choices = ev.choices.map((c) => (c.hint ? c : { ...c, hint: describeEffect(c.effect) || undefined }));
  return ev;
}

/** A short "what this does" line for a choice. */
export function describeEffect(e = {}) {
  const bits = [];
  if (e.money) bits.push(fmt(e.money));
  if (e.morale) bits.push(`squad morale ${e.morale > 0 ? "+" : ""}${e.morale}`);
  if (e.fans) bits.push(`fan mood ${e.fans > 0 ? "+" : ""}${e.fans}`);
  if (e.trust) bits.push(`board trust ${e.trust > 0 ? "+" : ""}${e.trust}`);
  if (e.pitch) bits.push(`pitch ${e.pitch > 0 ? "+" : ""}${e.pitch}`);
  if (e.facilityBoost) bits.push("a facility levels up");
  return bits.join(" · ");
}

/**
 * Why each choice can't be picked (null where it can): nothing that costs
 * money while the club is in the red or can't cover it (money.js). A free
 * choice always stays open.
 */
export function eventChoiceBlocks(state, event) {
  return choiceBlocks(state, event?.choices || [], (c) => Math.max(0, -(c?.effect?.money || 0)));
}

/** Roll this week's event (or null) and tailor it to the club. */
export function rollClubEvent(state) {
  return personaliseEvent(state, rollRandomEvent(state));
}

/**
 * Apply choice `choiceIndex` of `event`. Returns the new state with
 * pendingEvent cleared, plus `eventOutcome` ({ title, choice, lines }) for the
 * follow-up card.
 */
export function resolveClubEvent(state, event, choiceIndex) {
  if (!event) return state;
  const choice = event.choices?.[choiceIndex];
  if (!choice) return { ...state, pendingEvent: null };
  // A choice that costs money the club doesn't have: refused, the event stays open
  if (eventChoiceBlocks(state, event)[choiceIndex]) return state;
  const e = choice.effect || {};
  const lines = [];
  let s = state;
  const team = myTeam(s);
  const mapMine = (fn) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? fn(t) : t)) });

  // ── Academy prodigy (before money, so a blocked signing costs nothing) ──
  let money = e.money || 0;
  if (e.academyPlayer) {
    const p = event.prospect || makeProdigy(s);
    const room = academyRoom(s);
    if (room.full && !room.drop) {
      money = 0;
      lines.push(`The academy is full (${room.n}/${room.cap}), so ${p.name} signs elsewhere`);
    } else {
      const joined = { ...p, id: p.id || `acad_${Date.now()}`, teamId: s.playerTeam, teamName: team?.name, joinedSeason: s.currentSeason, seasonProgress: [], locked: false };
      s = mapMine((t) => ({
        ...t,
        academyPlayers: [...(t.academyPlayers || []).filter((x) => !room.drop || x.id !== room.drop.id), joined],
      }));
      if (room.drop) lines.push(`${room.drop.name} released to make room`);
      lines.push(`${joined.name} (14, ${POS_WORD[joined.position] || joined.position}) joins the academy`);
    }
  }

  // ── Money ──
  if (money) {
    s = mapMine((t) => ({ ...t, budget: (t.budget || 0) + money }));
    s = {
      ...s,
      finances: [
        {
          // instanceIds are timestamped and can repeat within a millisecond: the ledger count keeps the key unique
          id: `fin_event_${event.instanceId}_${(s.finances || []).length}`,
          type: "event",
          description: `${event.title}: ${choice.label}`,
          amount: money,
          balance: (team?.budget || 0) + money,
          week: s.currentWeek,
          season: s.currentSeason,
          timestamp: Date.now(),
        },
        ...(s.finances || []),
      ],
    };
    lines.push(money > 0 ? `+${fmt(money)} in the bank` : `${fmt(-money)} spent`);
  }

  // ── Squad morale ──
  if (e.morale) {
    s = mapMine((t) => ({ ...t, players: t.players.map((p) => ({ ...p, morale: clamp((p.morale ?? 75) + e.morale, 0, 100) })) }));
    lines.push(`Squad morale ${e.morale > 0 ? "up" : "down"} (${e.morale > 0 ? "+" : ""}${e.morale})`);
  }

  // ── One named player ──
  const subj = event.subject && (myTeam(s)?.players || []).find((p) => String(p.id) === String(event.subject.id));
  if (subj && e.playerMorale) {
    s = mapMine((t) => ({ ...t, players: t.players.map((p) => (p.id === subj.id ? { ...p, morale: clamp((p.morale ?? 75) + e.playerMorale, 0, 100) } : p)) }));
    lines.push(`${subj.name}'s morale ${e.playerMorale > 0 ? "up" : "down"} (${e.playerMorale > 0 ? "+" : ""}${e.playerMorale})`);
  }
  if (subj && e.scan) lines.push(`Scans clear ${subj.name}: just bruising`);
  if (subj && e.injuryRisk) {
    if (Math.random() < e.injuryRisk) {
      const out = 1 + Math.floor(Math.random() * 3);
      s = mapMine((t) => ({
        ...t,
        players: t.players.map((p) => (p.id === subj.id ? { ...p, injured: Math.max(p.injured || 0, out), injuryType: "Bone bruise", injurySeverity: "minor" } : p)),
      }));
      lines.push(`It was worse than it looked: ${subj.name} is out for ${out} game${out === 1 ? "" : "s"}`);
    } else lines.push(`${subj.name} trains on without a problem`);
  }

  // ── Fans ──
  if (e.fans && s.fans?.segments) {
    const seg = {};
    Object.entries(s.fans.segments).forEach(([k, v]) => (seg[k] = { ...v, mood: clamp((v.mood ?? 60) + e.fans, 5, 100) }));
    s = { ...s, fans: { ...s.fans, segments: seg } };
    lines.push(`Fan mood ${e.fans > 0 ? "up" : "down"} (${e.fans > 0 ? "+" : ""}${e.fans})`);
  }

  // ── Pitch ──
  if (e.pitch && s.pitch) {
    const c = clamp((s.pitch.condition ?? 60) + e.pitch, 5, 100);
    s = { ...s, pitch: { ...s.pitch, condition: Math.round(c * 10) / 10 } };
    lines.push(`Pitch condition ${e.pitch > 0 ? "up" : "down"} to ${Math.round(c)}`);
  }

  // ── Board ──
  if (e.trust) {
    s = { ...s, managerTrust: clamp((s.managerTrust ?? 65) + e.trust, 0, 100) };
    lines.push(`Board trust ${e.trust > 0 ? "up" : "down"} (${e.trust > 0 ? "+" : ""}${e.trust})`);
  }

  // ── Facilities: the lowest one goes up a level (not the stadium: the
  // ground is built stand by stand in the stadium builder) ──
  if (e.facilityBoost && s.facilities) {
    const entries = Object.entries(s.facilities).filter(([k]) => FACILITY_DEFS[k] && k !== "stadium");
    entries.sort((a, b) => (a[1]?.level ?? 1) - (b[1]?.level ?? 1));
    const hit = entries.find(([k, v]) => (v?.level ?? 1) < FACILITY_DEFS[k].maxLevel);
    if (hit) {
      const [key, val] = hit;
      const level = (val?.level ?? 1) + 1;
      s = { ...s, facilities: { ...s.facilities, [key]: { ...(val || {}), level } } };
      lines.push(`${FACILITY_DEFS[key].name || key} upgraded to level ${level}`);
    }
  }

  if (!lines.length) lines.push("Nothing changes");
  return {
    ...s,
    pendingEvent: null,
    eventOutcome: { id: event.instanceId, title: event.title, choice: choice.label, lines },
    eventHistory: [
      { id: event.instanceId, title: event.title, choice: choice.label, lines, week: s.currentWeek, season: s.currentSeason },
      ...(s.eventHistory || []),
    ].slice(0, 50),
  };
}
