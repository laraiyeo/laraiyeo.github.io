/**
 * matchPlan.js — the manager's own instruction presets and in-match
 * conditions ("if we're 1 down after 60', switch to Gegenpress").
 *
 * Stored on the manager's team:
 *   team.customPresets  [{ id, label, tactics }]
 *   team.matchTriggers  [{ id, when, fromMinute, actions: [{ type, value }], enabled }]
 * A condition can do several things at once — one of each kind (a preset, a
 * formation, a mentality, auto subs). Old saves stored a single `action`;
 * ruleActions() reads both. Both lists default to [] so old saves load unchanged.
 *
 * The live engine calls runMatchPlan() every minute; it is used for live and
 * instant results alike (both run on liveMatchEngine).
 */
import { PRESETS, MENTALITIES, MENTALITY_BY_ID, defaultTactics } from "./tactics";
import { FORMATION_LIST } from "./formations";

export const MAX_CUSTOM_PRESETS = 12;
export const MAX_RULES = 12;

export const RULE_WHEN = [
  { id: "losing1", label: "Losing by 1", short: "1 down" },
  { id: "losing2", label: "Losing by 2+", short: "2+ down" },
  { id: "drawing", label: "Drawing", short: "level" },
  { id: "winning1", label: "Winning by 1", short: "1 up" },
  { id: "winning2", label: "Winning by 2+", short: "2+ up" },
  { id: "redFor", label: "We get a red card", short: "red card for us" },
  { id: "redAgainst", label: "They get a red card", short: "red card for them" },
];
export const RULE_WHEN_BY_ID = Object.fromEntries(RULE_WHEN.map((w) => [w.id, w]));

export const RULE_MINUTES = [0, 30, 45, 60, 70, 75, 80, 85];

export const RULE_ACTIONS = [
  { id: "preset", label: "Use preset" },
  { id: "mentality", label: "Mentality" },
  { id: "formation", label: "Formation" },
  { id: "autoSub", label: "Auto subs" },
];

// Keys a preset controls. Set-piece routine is left alone unless the preset names one.
const PRESET_KEYS = Object.keys(defaultTactics()).filter((k) => k !== "setPieces");

/** Built-in presets first, then the manager's own. */
export function allPresets(customPresets) {
  const custom = (Array.isArray(customPresets) ? customPresets : [])
    .filter((p) => p && p.id && p.tactics)
    .map((p) => ({ ...p, custom: true }));
  return [...PRESETS, ...custom];
}

export function findPreset(id, customPresets) {
  return allPresets(customPresets).find((p) => p.id === id) || null;
}

/**
 * The full instruction patch a preset applies: every instruction it doesn't
 * name falls back to the default, so a preset always gives the same setup
 * whatever was set before.
 */
export function presetPatch(preset) {
  if (!preset?.tactics) return {};
  const d = defaultTactics();
  const out = {};
  for (const k of PRESET_KEYS) out[k] = preset.tactics[k] ?? d[k];
  if (preset.tactics.setPieces) out.setPieces = preset.tactics.setPieces;
  return out;
}

/** Do the current instructions match this preset? (drives the highlight) */
export function presetMatches(preset, tactics) {
  if (!preset || !tactics) return false;
  const patch = presetPatch(preset);
  const d = defaultTactics();
  return Object.keys(patch).every((k) => (tactics[k] ?? d[k]) === patch[k]);
}

/** Snapshot the current instructions as a new custom preset. */
export function makeCustomPreset(label, tactics) {
  const d = defaultTactics();
  const t = {};
  for (const k of Object.keys(d)) t[k] = tactics?.[k] ?? d[k];
  return {
    id: `custom_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)}`,
    label: String(label || "My preset").trim().slice(0, 24) || "My preset",
    tactics: t,
  };
}

// The order a rule's actions are applied in: a preset first, then the shape,
// then a mentality (so a mentality picked with a preset wins over the preset's)
const ACTION_ORDER = RULE_ACTIONS.reduce((o, a, i) => ({ ...o, [a.id]: i }), {});
const APPLY_ORDER = { preset: 0, formation: 1, mentality: 2, autoSub: 3 };

/**
 * A rule's actions, one per kind (the last of a kind wins), in apply order.
 * Reads the old single `action` too.
 */
export function ruleActions(rule) {
  const list = Array.isArray(rule?.actions) ? rule.actions : rule?.action ? [rule.action] : [];
  const byType = new Map();
  for (const a of list) if (a && ACTION_ORDER[a.type] != null && a.value != null) byType.set(a.type, { type: a.type, value: a.value });
  return [...byType.values()].sort((a, b) => APPLY_ORDER[a.type] - APPLY_ORDER[b.type]);
}

/** Old saves / bad data → a clean list of rules (each with `actions`). */
export function sanitizeRules(rules) {
  if (!Array.isArray(rules)) return [];
  return rules
    .filter((r) => r && r.id && RULE_WHEN_BY_ID[r.when] && ruleActions(r).length)
    .map((r) => {
      if (Array.isArray(r.actions) && !r.action) return r;
      const { action, ...rest } = r; // eslint-disable-line no-unused-vars
      return { ...rest, actions: ruleActions(r) };
    });
}

/** A new condition: `actions` is one { type, value } or a list (one per kind). */
export function makeRule(when, fromMinute, actions) {
  return {
    id: `rule_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)}`,
    when,
    fromMinute: Number(fromMinute) || 0,
    actions: ruleActions({ actions: Array.isArray(actions) ? actions : [actions] }),
    enabled: true,
  };
}

export function describeAction(action, customPresets) {
  if (!action) return "";
  switch (action.type) {
    case "preset":
      return `use ${findPreset(action.value, customPresets)?.label || "a deleted preset"}`;
    case "mentality":
      return `go ${MENTALITY_BY_ID[action.value]?.label || action.value}`;
    case "formation":
      return `switch to ${action.value}`;
    case "autoSub":
      return `turn auto subs ${action.value ? "on" : "off"}`;
    default:
      return "";
  }
}

export function describeRule(rule, customPresets) {
  const when = RULE_WHEN_BY_ID[rule?.when]?.label || "?";
  const from = rule?.fromMinute ? ` after ${rule.fromMinute}'` : "";
  const what = ruleActions(rule).map((a) => describeAction(a, customPresets)).filter(Boolean);
  const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}` : what[0] || "";
  return `If ${when.toLowerCase()}${from} → ${list}`;
}

/** Is the rule's condition true for `side` right now? */
export function ruleConditionMet(rule, m, side) {
  if (!rule || rule.enabled === false) return false;
  if ((m.minute || 0) < (Number(rule.fromMinute) || 0)) return false;
  const opp = side === "home" ? "away" : "home";
  const diff = (m.score?.[side] || 0) - (m.score?.[opp] || 0);
  switch (rule.when) {
    case "losing1":
      return diff === -1;
    case "losing2":
      return diff <= -2;
    case "drawing":
      return diff === 0;
    case "winning1":
      return diff === 1;
    case "winning2":
      return diff >= 2;
    case "redFor":
      return (m[side]?.sentOff?.length || 0) > 0;
    case "redAgainst":
      return (m[opp]?.sentOff?.length || 0) > 0;
    default:
      return false;
  }
}

/**
 * Fire every rule whose condition has just become true (edge-triggered, so a
 * rule fires again only after its condition stops and starts again — e.g.
 * equalise, then fall behind again). Mutates the engine state.
 *
 * @param api { say(m, text, kind, side), setFormation(m, side, formation) }
 * @returns the rules that fired
 */
export function runMatchPlan(m, api) {
  const fired = [];
  if (!m || (m.period !== "1H" && m.period !== "2H")) return fired;
  for (const side of ["home", "away"]) {
    const s = m[side];
    const plan = s?.matchPlan;
    if (!plan || !plan.rules?.length) continue;
    plan.state = plan.state || {};
    for (const rule of plan.rules) {
      const met = ruleConditionMet(rule, m, side);
      const was = !!plan.state[rule.id];
      plan.state[rule.id] = met;
      if (!met || was) continue;
      // Every action of the rule (preset, shape, mentality, subs)
      let any = false;
      for (const a of ruleActions(rule)) if (applyRuleAction(m, side, rule, a, api)) any = true;
      if (any) fired.push(rule);
    }
  }
  return fired;
}

function applyRuleAction(m, side, rule, action, api) {
  const s = m[side];
  const plan = s.matchPlan;
  const why = RULE_WHEN_BY_ID[rule.when]?.short || "";
  const say = (text) => api?.say?.(m, `Match plan (${why}): ${text}`, "tactic", side);
  const a = action || {};
  switch (a.type) {
    case "preset": {
      const preset = findPreset(a.value, plan.presets);
      if (!preset) return false;
      const patch = presetPatch(preset);
      const before = s.tactics || {};
      if (Object.keys(patch).every((k) => before[k] === patch[k])) return false;
      s.tactics = { ...before, ...patch };
      if (patch.mentality) s.mentality = patch.mentality;
      say(`${s.name} switch to their ${preset.label} instructions.`);
      return true;
    }
    case "mentality": {
      if (!MENTALITY_BY_ID[a.value] || s.mentality === a.value) return false;
      s.mentality = a.value;
      s.tactics = { ...(s.tactics || {}), mentality: a.value };
      {
        const w = MENTALITY_BY_ID[a.value].label.toLowerCase();
        say(`${s.name} switch to ${/^[aeiou]/.test(w) ? "an" : "a"} ${w} mentality.`);
      }
      return true;
    }
    case "autoSub": {
      const on = !!a.value;
      if (!!s.autoSub === on) return false;
      s.autoSub = on;
      say(on ? `the assistant takes over the substitutions.` : `${s.name}'s manager takes the substitutions back from his assistant.`);
      return true;
    }
    case "formation": {
      if (!FORMATION_LIST.includes(a.value) || s.formation === a.value) return false;
      if (!api?.setFormation?.(m, side, a.value)) return false;
      say(`${s.name} reshape into a ${a.value}.`);
      return true;
    }
    default:
      return false;
  }
}

export { MENTALITIES };
