import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, PanResponder, Alert, TextInput } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import {
  FORMATION_LIST,
  FORMATION_STYLE,
  getFormationSlots,
  roleRatingToday,
  lineupRating,
  fitLevel,
  FIT_COLOR,
  autoPickXI,
  autoPickFormation,
  pickBench,
} from "../utils/formations";
import { pitchSlotLayout } from "../utils/pitchLayout";
import { fitnessColor } from "../utils/fitness";
import { MENTALITIES, SLIDERS, TOGGLES, SET_PIECES, teamTactics, tacticalComplexity } from "../utils/tactics";
import {
  allPresets,
  presetPatch,
  presetMatches,
  makeCustomPreset,
  sanitizeRules,
  makeRule,
  describeRule,
  ruleActions,
  RULE_WHEN,
  RULE_MINUTES,
  RULE_ACTIONS,
  MAX_CUSTOM_PRESETS,
  MAX_RULES,
} from "../utils/matchPlan";
import { getMatchLineup } from "../engine/liveMatchEngine";
import { byOverall, leaderOf } from "../engine/matchEvents";
import { overallToday } from "../utils/effectiveOverall";
import { lastName } from "../utils/playerName";

const TABS = ["Lineup", "Instructions", "Conditions", "Set Pieces"];
const BENCH_SIZE = 9;
const LONG_PRESS_MS = 230;
/** "84" or "84\u21931" — a rating today with its fitness drop (roleRatingToday / overallToday). */
const fmtToday = (t) => `${t.eff}${t.drop > 0 ? `\u2193${t.drop}` : ""}`;

/**
 * Shared layout so rendering and hit-testing use the same rectangles.
 * split (a wide screen: a phone on its side, a tablet): the pitch on the left
 * and the substitutes / reserves grid in a column beside it, on the same
 * board, so dragging between them works as before.
 */
export function computeLayout(W, slots, benchCount, reserveCount, split = false) {
  // Taller pitch, one row per line of the formation, never closer than a
  // marker's height/width (utils/pitchLayout.js) — the keeper and a back four
  // or five used to overlap.
  const pitchW = split ? Math.round(Math.max(260, Math.min(W * 0.56, 520))) : W;
  const { pitchH, tokenW, tokenH, circleD, rects: pitch } = pitchSlotLayout(pitchW, slots);
  const gridX = split ? pitchW + 16 : 0;
  const gridW = W - gridX;
  const gap = 6;
  const cols = split ? Math.max(3, Math.min(5, Math.floor((gridW + gap) / (66 + gap)))) : 5;
  const chipW = (gridW - gap * (cols - 1)) / cols;
  const chipH = 76;
  const grid = (top, n) =>
    Array.from({ length: n }, (_, i) => ({
      x: gridX + (i % cols) * (chipW + gap),
      y: top + Math.floor(i / cols) * (chipH + gap),
      w: chipW,
      h: chipH,
    }));
  const benchTop = split ? 22 : pitchH + 30;
  const benchRows = Math.ceil(BENCH_SIZE / cols);
  const bench = grid(benchTop, BENCH_SIZE);
  const resTop = benchTop + benchRows * (chipH + gap) + 30;
  const reserves = grid(resTop, reserveCount);
  const gridBottom = resTop + Math.ceil(Math.max(1, reserveCount) / cols) * (chipH + gap) + 10;
  const height = split ? Math.max(pitchH + 10, gridBottom) : gridBottom;
  return { pitchH, pitchW, gridX, pitch, bench, reserves, benchTop, resTop, height, tokenW, tokenH, circleD, chipW, chipH };
}

export default function TacticsBoardScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const players = team?.players || [];
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const initial = useMemo(() => {
    const lu = getMatchLineup(team || { players: [] });
    return {
      formation: lu.formation,
      xi: lu.starters.map((p) => p.id),
      bench: lu.bench.slice(0, BENCH_SIZE).map((p) => p.id),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [tab, setTab] = useState("Lineup");
  const [formation, setFormation] = useState(initial.formation);
  const [xi, setXi] = useState(initial.xi);
  const [bench, setBench] = useState(initial.bench);
  const [tactics, setTactics] = useState(() => teamTactics(team));
  const [selected, setSelected] = useState(null);
  const [drag, setDrag] = useState(null);
  const [hover, setHover] = useState(null);
  const [scrollOn, setScrollOn] = useState(true);
  const [W, setW] = useState(360);
  const [openTaker, setOpenTaker] = useState(null);
  const [autoNote, setAutoNote] = useState(null);
  // Custom presets & match conditions (old saves have neither)
  const [customPresets, setCustomPresets] = useState(() => (Array.isArray(team?.customPresets) ? team.customPresets : []));
  const [rules, setRules] = useState(() => sanitizeRules(team?.matchTriggers));
  const [naming, setNaming] = useState(null); // text of the preset being saved, or null
  // The condition being built: one pick per kind of action (preset, formation, mentality, auto subs)
  const [draft, setDraft] = useState({ when: "losing1", fromMinute: 60, type: "preset", picks: {} });
  const draftActions = ruleActions({ actions: Object.entries(draft.picks).map(([type, value]) => ({ type, value })) });
  const [autoSubOn, setAutoSubOn] = useState(() => team?.autoSub !== false);

  const slots = useMemo(() => getFormationSlots(formation), [formation]);
  const reserves = useMemo(() => {
    const taken = new Set([...xi, ...bench].filter(Boolean));
    const order = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    return players
      .filter((p) => !taken.has(p.id) && !p.loanedOut)
      .sort((a, b) => (order[a.position] ?? 2) - (order[b.position] ?? 2) || b.overall - a.overall)
      .map((p) => p.id);
  }, [players, xi, bench]);

  const { split, compact } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const layout = useMemo(() => computeLayout(W, slots, bench.length, reserves.length, split), [W, slots, bench.length, reserves.length, split]);

  // ── Persist lineup & tactics ──
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!team) return;
    const slotEntries = slots.map((s, i) => ({ slotId: s.id, role: s.role, playerId: xi[i] || null }));
    dispatch({
      type: gameActions.UPDATE_LINEUP,
      payload: {
        teamId: team.id,
        formation,
        lineup: {
          formation,
          slots: slotEntries,
          starting11: Object.fromEntries(slotEntries.filter((e) => e.playerId).map((e) => [e.slotId, e.playerId])),
          substitutes: bench.filter(Boolean),
        },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xi, bench, formation]);

  const updateTactics = (patch) => {
    const next = { ...tactics, ...patch };
    setTactics(next);
    dispatch({ type: gameActions.UPDATE_TACTICS, payload: { teamId: team.id, tactics: next, mentality: next.mentality } });
  };

  // ── Lineup editing ──
  const idAt = useCallback(
    (loc) => (loc.zone === "xi" ? xi[loc.index] : loc.zone === "bench" ? bench[loc.index] : reserves[loc.index]) || null,
    [xi, bench, reserves],
  );

  const swap = useCallback(
    (a, b) => {
      if (!a || !b || (a.zone === b.zone && a.index === b.index)) return;
      const ida = idAt(a);
      const idb = idAt(b);
      const unavailable = (id) => {
        const p = byId[id];
        return p && (p.injured > 0 || p.suspended > 0);
      };
      if ((b.zone !== "reserves" && unavailable(ida)) || (a.zone !== "reserves" && unavailable(idb))) {
        const who = byId[unavailable(ida) ? ida : idb];
        Alert.alert("Unavailable", `${who?.name} is ${who?.injured > 0 ? "injured" : "suspended"} and can't be selected.`);
        return;
      }
      const nx = [...xi];
      const nb = [...bench];
      const put = (loc, id) => {
        if (loc.zone === "xi") nx[loc.index] = id;
        else if (loc.zone === "bench") {
          if (id) nb[loc.index] = id;
          else nb.splice(loc.index, 1);
        }
      };
      put(a, idb);
      put(b, ida);
      setXi(nx);
      setBench(nb.filter(Boolean).slice(0, BENCH_SIZE));
    },
    [idAt, xi, bench, byId],
  );

  const changeFormation = (f) => {
    if (f === formation) return;
    // Keep the same eleven, re-seat them in their best roles for the new shape
    const current = xi.map((id) => byId[id]).filter(Boolean);
    const placed = autoPickXI(current.length >= 11 ? current : players, f);
    setAutoNote(null);
    setFormation(f);
    setXi(placed.map((e) => e.player?.id || null));
  };

  // Try every shape and keep the strongest XI at today's condition: players
  // are ranked by their effective rating (fitness-adjusted, effectiveOverall.js)
  // and anyone under 75% is rested when a comparable fresher option exists
  // (formations.js autoPickXI). Familiarity is weighed at half
  // its match-engine effect (it grows back with every match, the XI edge
  // stays), so an unplayed shape needs a real edge to win. The bench is
  // always filled (back-up keeper first).
  // The familiarity edge depends only on the club's record, never on the
  // shape currently selected (that used to hand the selected — initially
  // 4-4-2 — shape a free bonus, so the first Auto pick always kept it).
  const autoPick = () => {
    const fam = team.tacticFamiliarity || {};
    const best = autoPickFormation(players, fam);
    const f = best?.formation || formation;
    const placed = best?.xi || autoPickXI(players, f);
    const ids = placed.map((e) => e.player?.id || null);
    const nb = pickBench(players, ids, BENCH_SIZE).map((p) => p.id);
    const xiRating = lineupRating(placed, { condition: true });
    const rested = players.filter((p) => !ids.includes(p.id) && !p.injured && !p.suspended && !p.loanedOut && (p.fitness ?? 100) < 75 && (p.overall || 0) >= xiRating);
    const restNote = rested.length ? ` Rested: ${rested.slice(0, 3).map((p) => `${lastName(p.name)} (${p.fitness}%)`).join(", ")}${rested.length > 3 ? ` +${rested.length - 3}` : ""}.` : "";
    setAutoNote((f === formation ? `${f} is still the best fit for this squad (XI ${xiRating}).` : `Switched to ${f} — the strongest XI this squad can field (XI ${xiRating}).${fam[f] == null ? " A new shape takes a few matches to learn." : ""}`) + restNote);
    setFormation(f);
    setXi(ids);
    setBench(nb);
  };

  // ── Custom presets & conditions ──
  const saveCustomPresets = (list, nextRules) => {
    setCustomPresets(list);
    const payload = { teamId: team.id, customPresets: list };
    if (nextRules) {
      setRules(nextRules);
      payload.matchTriggers = nextRules;
    }
    dispatch({ type: gameActions.UPDATE_TACTICS, payload });
  };
  const saveRules = (list) => {
    setRules(list);
    dispatch({ type: gameActions.UPDATE_TACTICS, payload: { teamId: team.id, matchTriggers: list } });
  };
  const addCustomPreset = () => {
    const name = String(naming || "").trim();
    if (!name || customPresets.length >= MAX_CUSTOM_PRESETS) return;
    saveCustomPresets([...customPresets, makeCustomPreset(name, tactics)]);
    setNaming(null);
  };
  const deleteCustomPreset = (id) => {
    // Conditions that switch to this preset would do nothing any more
    // (a condition that also does something else keeps its other actions)
    let changed = false;
    const nextRules = rules
      .map((r) => {
        const acts = ruleActions(r);
        const kept = acts.filter((a) => !(a.type === "preset" && a.value === id));
        if (kept.length === acts.length) return r;
        changed = true;
        const { action, ...rest } = r; // eslint-disable-line no-unused-vars
        return kept.length ? { ...rest, actions: kept } : null;
      })
      .filter(Boolean);
    saveCustomPresets(
      customPresets.filter((p) => p.id !== id),
      changed ? nextRules : null,
    );
    if (draft.picks.preset === id)
      setDraft((d) => {
        const { preset, ...picks } = d.picks; // eslint-disable-line no-unused-vars
        return { ...d, picks };
      });
  };
  const addRule = () => {
    if (!draftActions.length || rules.length >= MAX_RULES) return;
    saveRules([...rules, makeRule(draft.when, draft.fromMinute, draftActions)]);
    setDraft((d) => ({ ...d, picks: {} }));
  };

  // ── Drag & drop ──
  const boardRef = useRef(null);
  const boardOrigin = useRef({ x: 0, y: 0 });
  const dragRef = useRef({ active: false, from: null, timer: null, start: null, moved: false });
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const swapRef = useRef(swap);
  swapRef.current = swap;
  const idAtRef = useRef(idAt);
  idAtRef.current = idAt;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const hitTest = (px, py) => {
    const L = layoutRef.current;
    const x = px - boardOrigin.current.x;
    const y = py - boardOrigin.current.y;
    const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    for (let i = 0; i < L.pitch.length; i++) if (inside(L.pitch[i])) return { zone: "xi", index: i };
    for (let i = 0; i < L.bench.length; i++) if (inside(L.bench[i])) return { zone: "bench", index: i };
    for (let i = 0; i < L.reserves.length; i++) if (inside(L.reserves[i])) return { zone: "reserves", index: i };
    return null;
  };

  const measureBoard = () => {
    const node = boardRef.current;
    if (node && node.measureInWindow) {
      node.measureInWindow((x, y) => {
        boardOrigin.current = { x, y };
      });
    }
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => dragRef.current.active,
        onPanResponderTerminationRequest: () => !dragRef.current.active,
        onPanResponderGrant: (evt) => {
          const { pageX, pageY } = evt.nativeEvent;
          measureBoard();
          const d = dragRef.current;
          d.start = { x: pageX, y: pageY };
          d.moved = false;
          d.active = false;
          clearTimeout(d.timer);
          d.timer = setTimeout(() => {
            const from = hitTest(d.start.x, d.start.y);
            if (!from || !idAtRef.current(from)) return;
            d.active = true;
            d.from = from;
            setScrollOn(false);
            setSelected(null);
            setDrag({ id: idAtRef.current(from), x: d.start.x - boardOrigin.current.x, y: d.start.y - boardOrigin.current.y, from });
          }, LONG_PRESS_MS);
        },
        onPanResponderMove: (evt) => {
          const d = dragRef.current;
          const { pageX, pageY } = evt.nativeEvent;
          if (!d.active) {
            if (d.start && Math.hypot(pageX - d.start.x, pageY - d.start.y) > 8) {
              d.moved = true;
              clearTimeout(d.timer);
            }
            return;
          }
          setDrag((cur) => (cur ? { ...cur, x: pageX - boardOrigin.current.x, y: pageY - boardOrigin.current.y } : cur));
          setHover(hitTest(pageX, pageY));
        },
        onPanResponderRelease: (evt) => {
          const d = dragRef.current;
          clearTimeout(d.timer);
          const { pageX, pageY } = evt.nativeEvent;
          if (d.active) {
            const to = hitTest(pageX, pageY);
            if (to) swapRef.current(d.from, to);
          } else if (!d.moved) {
            // Tap: select, then tap another player to swap
            const hit = hitTest(pageX, pageY);
            const sel = selectedRef.current;
            if (hit && sel) {
              if (sel.zone === hit.zone && sel.index === hit.index) setSelected(null);
              else {
                swapRef.current(sel, hit);
                setSelected(null);
              }
            } else if (hit && idAtRef.current(hit)) setSelected(hit);
            else if (hit && hit.zone === "bench") setSelected(null);
          }
          d.active = false;
          setDrag(null);
          setHover(null);
          setScrollOn(true);
        },
        onPanResponderTerminate: () => {
          const d = dragRef.current;
          clearTimeout(d.timer);
          d.active = false;
          setDrag(null);
          setHover(null);
          setScrollOn(true);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!team) return <View style={styles.container} />;

  const xiPlayers = xi.map((id, i) => ({ p: byId[id], slot: slots[i] }));
  // XI rating at today's condition — the same role ratings and fitness curve
  // as the markers below and the match engine (sideQuality)
  const xiEntries = xiPlayers.map((e) => ({ slot: e.slot, player: e.p }));
  const rating = lineupRating(xiEntries, { condition: true });
  const ratingFresh = lineupRating(xiEntries);
  const familiarity = Math.round(team.tacticFamiliarity?.[formation] ?? 60);
  const complexity = tacticalComplexity(tactics);
  const presets = allPresets(customPresets);
  const activePreset = presets.find((p) => presetMatches(p, tactics)) || null;
  const selId = selected ? idAt(selected) : null;
  const selPlayer = selId ? byId[selId] : null;
  const isSel = (zone, index) => selected && selected.zone === zone && selected.index === index;
  const isHover = (zone, index) => hover && hover.zone === zone && hover.index === index;

  const renderPitchToken = (e, i) => {
    const r = layout.pitch[i];
    const p = e.p;
    const role = e.slot.role;
    // Role rating at today's condition (same rounding as the bench chips' overallToday)
    const today = p ? roleRatingToday(p, role) : null;
    const fit = p ? fitLevel(p, role) : "natural";
    const fitness = p ? Math.max(0, Math.min(100, Math.round(p.fitness ?? 100))) : 0;
    const dragging = drag && drag.from.zone === "xi" && drag.from.index === i;
    const D = layout.circleD;
    return (
      <View key={`xi${i}`} testID={`xi-slot-${i}`} style={[styles.token, { left: r.x, top: r.y, width: r.w, height: r.h }, dragging && { opacity: 0.25 }]} pointerEvents="none">
        <View style={[styles.tokenCircle, { width: D, height: D, borderRadius: D, borderColor: p ? FIT_COLOR[fit] : "rgba(255,255,255,0.4)" }, isSel("xi", i) && styles.tokenSel, isHover("xi", i) && styles.tokenHover]}>
          {p ? <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={Math.round(D * 0.86)} /> : <Ionicons name="add" size={20} color="rgba(255,255,255,0.6)" />}
          {p && (
            <View style={[styles.ratingBadge, { backgroundColor: FIT_COLOR[fit] }]} testID={`xi-rating-${i}`}>
              <Text style={styles.ratingBadgeText}>
                {today.eff}
                {today.drop > 0 ? <Text style={styles.ratingBadgeDrop}>{"↓"}{today.drop}</Text> : null}
              </Text>
            </View>
          )}
          {p?.injured > 0 && <Ionicons name="medkit" size={11} color="#FF5C7A" style={styles.flagIcon} />}
        </View>
        <Text style={styles.tokenName} numberOfLines={1}>{p ? lastName(p.name) : "Empty"}</Text>
        <Text style={styles.tokenRole}>{role}</Text>
        {p ? (
          <View style={styles.tokenFitTrack} testID={`xi-fitness-${i}`}>
            <View style={[styles.fitFill, { width: `${fitness}%`, backgroundColor: fitnessColor(fitness) }]} />
          </View>
        ) : null}
      </View>
    );
  };

  const renderChip = (zone, id, i, r) => {
    const p = id ? byId[id] : null;
    const dragging = drag && drag.from.zone === zone && drag.from.index === i;
    const out = p && (p.injured > 0 || p.suspended > 0);
    return (
      <View
        key={`${zone}${i}`}
        testID={`${zone}-chip-${i}`}
        pointerEvents="none"
        style={[styles.chip, { left: r.x, top: r.y, width: r.w, height: r.h }, !p && styles.chipEmpty, isSel(zone, i) && styles.chipSel, isHover(zone, i) && styles.chipHover, dragging && { opacity: 0.25 }, out && { opacity: 0.55 }]}
      >
        {p ? (
          <>
            <View style={styles.chipTop}>
              <Text style={[styles.chipPos, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
              {(() => {
                // Today's level: the fitness-adjusted overall, with the drop when tired
                const t = overallToday(p);
                return (
                  <Text style={[styles.chipOvr, { color: theme.getOverallColor(t.eff) }]}>
                    {t.eff}
                    {t.drop > 0 ? <Text style={styles.chipDrop}>{"\u2193"}{t.drop}</Text> : null}
                  </Text>
                );
              })()}
            </View>
            <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} />
            <Text style={styles.chipName} numberOfLines={1}>{lastName(p.name)}</Text>
            <View style={styles.fitTrack}>
              <View style={[styles.fitFill, { width: `${p.fitness ?? 100}%`, backgroundColor: fitnessColor(p.fitness) }]} />
            </View>
            {out && <Ionicons name={p.injured > 0 ? "medkit" : "card"} size={10} color="#FF5C7A" style={{ position: "absolute", top: 3, right: 3 }} />}
          </>
        ) : (
          <Text style={styles.chipEmptyText}>{zone === "bench" ? "Empty" : ""}</Text>
        )}
      </View>
    );
  };

  const dragPlayer = drag ? byId[drag.id] : null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + (compact ? 6 : 8) }, compact && { paddingBottom: 4 }, headerEdge]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} testID="tactics-back">
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={compact ? { alignItems: "flex-start" } : { flex: 1, alignItems: "center" }}>
          <Text style={styles.title}>Tactics</Text>
          <Text style={styles.subtitle}>{formation} · {FORMATION_STYLE[formation] || ""}</Text>
        </View>
        {/* A phone on its side: the tabs sit in the header row */}
        {compact ? (
          <View style={[styles.tabs, styles.tabsInline]}>
            {TABS.map((t) => (
              <TouchableOpacity key={t} testID={`tactics-tab-${t}`} style={[styles.tab, tab === t && styles.tabOn]} onPress={() => setTab(t)}>
                <Text style={[styles.tabText, tab === t && { color: theme.colors.accent }]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <View style={styles.ratingPill}>
          <Text style={styles.ratingPillVal}>{rating}</Text>
          <Text style={styles.ratingPillLabel}>{ratingFresh > rating ? `XI \u2193${ratingFresh - rating}` : "XI"}</Text>
        </View>
      </View>
      {compact ? null : <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t} testID={`tactics-tab-${t}`} style={[styles.tab, tab === t && styles.tabOn]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && { color: theme.colors.accent }]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>}

      <ScrollView showsVerticalScrollIndicator={false} scrollEnabled={scrollOn} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }} onScroll={measureBoard} scrollEventThrottle={64}>
        {tab === "Lineup" && (
          <>
            <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 10 }}>
              {FORMATION_LIST.map((f) => (
                <TouchableOpacity key={f} testID={`formation-${f}`} style={[styles.fChip, formation === f && styles.fChipOn]} onPress={() => changeFormation(f)}>
                  <Text style={[styles.fChipText, formation === f && { color: theme.colors.accent }]}>{f}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.metaRow}>
              <View style={styles.meta}>
                <Text style={styles.metaLabel}>Familiarity</Text>
                <View style={styles.metaTrack}>
                  <View style={[styles.metaFill, { width: `${familiarity}%`, backgroundColor: familiarity >= 75 ? "#22C55E" : familiarity >= 55 ? "#F5B942" : "#F0526B" }]} />
                </View>
                <Text style={styles.metaVal}>{familiarity}%</Text>
              </View>
              <TouchableOpacity testID="auto-pick" style={styles.autoBtn} onPress={autoPick}>
                <Ionicons name="sparkles" size={13} color="#FFFFFF" />
                <Text style={styles.autoText}>Auto pick</Text>
              </TouchableOpacity>
            </View>
            {autoNote ? (
              <View style={styles.autoNote} testID="auto-pick-note">
                <Ionicons name="sparkles" size={12} color={theme.colors.accent} />
                <Text style={styles.autoNoteText}>{autoNote}</Text>
              </View>
            ) : null}
            <Text style={styles.hint}>Hold & drag a player onto another to swap them — or tap one, then tap another. Anyone can play anywhere; the badge shows their rating in that role at today's fitness (↓ = lost to tiredness), the bar under each player their fitness.</Text>

            <View
              ref={boardRef}
              testID="tactics-board"
              onLayout={(e) => {
                setW(e.nativeEvent.layout.width);
                measureBoard();
              }}
              style={{ height: layout.height }}
              {...pan.panHandlers}
            >
              <LinearGradient colors={["#2E8B4E", "#1F6B3B"]} style={[styles.pitch, { width: layout.pitchW, height: layout.pitchH }]} pointerEvents="none">
                {[...Array(8)].map((_, i) => (
                  <View key={i} style={[styles.stripe, { top: (layout.pitchH / 8) * i, height: layout.pitchH / 8, opacity: i % 2 ? 0.06 : 0 }]} />
                ))}
                <View style={styles.lineHalf} />
                <View style={[styles.circle, { width: layout.pitchW * 0.3, height: layout.pitchW * 0.3, borderRadius: layout.pitchW, left: layout.pitchW * 0.35, top: layout.pitchH / 2 - layout.pitchW * 0.15 }]} />
                <View style={[styles.box, { top: 0, left: layout.pitchW * 0.22, width: layout.pitchW * 0.56, height: layout.pitchH * 0.14, borderTopWidth: 0 }]} />
                <View style={[styles.box, { bottom: 0, left: layout.pitchW * 0.22, width: layout.pitchW * 0.56, height: layout.pitchH * 0.14, borderBottomWidth: 0 }]} />
              </LinearGradient>
              {xiPlayers.map(renderPitchToken)}

              <Text style={[styles.zoneTitle, { left: layout.gridX, top: layout.benchTop - 22 }]}>SUBSTITUTES · {bench.length}/{BENCH_SIZE}</Text>
              {layout.bench.map((r, i) => renderChip("bench", bench[i], i, r))}
              <Text style={[styles.zoneTitle, { left: layout.gridX, top: layout.resTop - 22 }]}>RESERVES · {reserves.length}</Text>
              {layout.reserves.map((r, i) => renderChip("reserves", reserves[i], i, r))}

              {drag && dragPlayer && (
                <View pointerEvents="none" style={[styles.dragGhost, { left: drag.x - 34, top: drag.y - 40 }]}>
                  <PlayerFace name={dragPlayer.name} faceUrl={dragPlayer.playerFaceUrl} playerId={dragPlayer.id} size={40} />
                  <Text style={styles.dragName} numberOfLines={1}>{lastName(dragPlayer.name)}</Text>
                  {hover && hover.zone === "xi" && (
                    <Text style={[styles.dragRole, { color: FIT_COLOR[fitLevel(dragPlayer, slots[hover.index].role)] }]}>
                      {slots[hover.index].role} {fmtToday(roleRatingToday(dragPlayer, slots[hover.index].role))}
                    </Text>
                  )}
                </View>
              )}
            </View>

            {selPlayer && (
              <View style={styles.selBar} testID="selected-bar">
                <PlayerFace name={selPlayer.name} faceUrl={selPlayer.playerFaceUrl} playerId={selPlayer.id} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.selName}>{selPlayer.name}</Text>
                  <Text style={styles.selMeta}>
                    {selPlayer.originalPositions || selPlayer.position} · OVR {selPlayer.overall}
                    {overallToday(selPlayer).drop > 0 ? ` (${overallToday(selPlayer).eff} at ${selPlayer.fitness}% fitness)` : ""}
                    {selected.zone === "xi" ? ` · ${slots[selected.index].role} ${fmtToday(roleRatingToday(selPlayer, slots[selected.index].role))}` : ""} · tap another player to swap
                  </Text>
                </View>
                <TouchableOpacity onPress={() => navigation.navigate("PlayerDetail", { player: selPlayer, team })}>
                  <Ionicons name="person-circle" size={24} color={theme.colors.accent} />
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.legend}>
              {Object.entries(FIT_COLOR).map(([k, c]) => (
                <View key={k} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: c }]} />
                  <Text style={styles.legendText}>{k[0].toUpperCase() + k.slice(1)}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {tab === "Instructions" && (
          <>
            <Text style={styles.section}>Presets</Text>
            <View style={styles.chipWrap}>
              {presets.map((p) => {
                const on = presetMatches(p, tactics);
                return (
                  <View key={p.id} style={[styles.fChip, styles.presetChip, on && styles.fChipOn]}>
                    <TouchableOpacity testID={`preset-${p.id}`} onPress={() => updateTactics(presetPatch(p))} style={styles.presetChipMain}>
                      {on && <Ionicons name="checkmark-circle" size={13} color={theme.colors.accent} />}
                      {p.custom && !on && <Ionicons name="person" size={11} color={theme.colors.textTertiary} />}
                      <Text style={[styles.fChipText, on && { color: theme.colors.accent }]}>{p.label}</Text>
                    </TouchableOpacity>
                    {p.custom && (
                      <TouchableOpacity testID={`preset-delete-${p.id}`} onPress={() => deleteCustomPreset(p.id)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }} style={{ marginLeft: -6, paddingRight: 9, paddingVertical: 6 }}>
                        <Ionicons name="close-circle" size={15} color={theme.colors.textTertiary} />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
              {naming == null && customPresets.length < MAX_CUSTOM_PRESETS && (
                <TouchableOpacity testID="preset-save-current" style={[styles.fChip, styles.presetChip, styles.saveChip]} onPress={() => setNaming("")}>
                  <Ionicons name="add" size={13} color={theme.colors.accent} />
                  <Text style={[styles.fChipText, { color: theme.colors.accent }]}>Save current</Text>
                </TouchableOpacity>
              )}
            </View>
            {naming != null && (
              <View style={styles.nameRow}>
                <TextInput
                  testID="preset-name-input"
                  value={naming}
                  onChangeText={setNaming}
                  placeholder="Preset name"
                  placeholderTextColor={theme.colors.textMuted}
                  style={styles.nameInput}
                  maxLength={24}
                  autoFocus
                  onSubmitEditing={addCustomPreset}
                  returnKeyType="done"
                />
                <TouchableOpacity testID="preset-name-save" style={[styles.autoBtn, !naming.trim() && { opacity: 0.45 }]} disabled={!naming.trim()} onPress={addCustomPreset}>
                  <Ionicons name="save" size={13} color="#FFFFFF" />
                  <Text style={styles.autoText}>Save</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.iconBtnSmall} onPress={() => setNaming(null)}>
                  <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )}
            <Text style={styles.hint}>
              {activePreset ? `Current instructions: ${activePreset.label}.` : "Custom instructions — change anything below, then save it as your own preset."} Your presets can also be used in Conditions.
            </Text>

            <Text style={styles.section}>Mentality</Text>
            <View style={styles.mentalityRow}>
              {MENTALITIES.map((m, i) => {
                const on = tactics.mentality === m.id;
                const hue = i < 3 ? "#4DA3FF" : i === 3 ? "#A3A3A3" : "#FF5C7A";
                return (
                  <TouchableOpacity key={m.id} testID={`mentality-${m.id}`} style={[styles.mBtn, on && { backgroundColor: theme.alpha(hue, 0.25), borderColor: hue }]} onPress={() => updateTactics({ mentality: m.id })}>
                    <Ionicons name={m.icon} size={14} color={on ? hue : theme.colors.textTertiary} />
                    <Text style={[styles.mText, on && { color: theme.colors.textPrimary }]}>{m.short}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.hint}>{MENTALITIES.find((m) => m.id === tactics.mentality)?.label}: more attacking mentalities commit players forward and take more risks.</Text>

            <Text style={styles.section}>In & out of possession</Text>
            {Object.entries(SLIDERS).map(([key, def]) => (
              <View key={key} style={styles.sliderCard}>
                <View style={styles.sliderHead}>
                  <Ionicons name={def.icon} size={14} color={theme.colors.accent} />
                  <Text style={styles.sliderLabel}>{def.label}</Text>
                  <Text style={styles.sliderValue}>{def.steps[tactics[key]]}</Text>
                </View>
                <View style={styles.steps}>
                  {def.steps.map((label, i) => (
                    <TouchableOpacity key={label} testID={`slider-${key}-${i}`} style={[styles.step, i <= tactics[key] && styles.stepOn]} onPress={() => updateTactics({ [key]: i })} />
                  ))}
                </View>
                <Text style={styles.hint}>{def.hint}</Text>
              </View>
            ))}

            <Text style={styles.section}>Transitions & extras</Text>
            {Object.entries(TOGGLES).map(([key, def]) => (
              <TouchableOpacity key={key} testID={`toggle-${key}`} style={styles.toggleRow} onPress={() => updateTactics({ [key]: !tactics[key] })}>
                <Ionicons name={def.icon} size={16} color={theme.colors.textSecondary} />
                <Text style={styles.toggleLabel}>{def.label}</Text>
                <View style={[styles.toggleTrack, tactics[key] && { backgroundColor: theme.colors.accent }]}>
                  <View style={[styles.toggleKnob, tactics[key] && { alignSelf: "flex-end" }]} />
                </View>
              </TouchableOpacity>
            ))}
            <View style={styles.complexity}>
              <Ionicons name="school" size={14} color={complexity > 6 ? "#F5B942" : theme.colors.textTertiary} />
              <Text style={styles.hint}>
                Tactical complexity: {complexity}/10. {complexity > 6 ? "A complex system takes longer to learn — familiarity grows with every match you play." : "Simple instructions are easy for the squad to execute."}
              </Text>
            </View>
          </>
        )}

        {tab === "Conditions" && (
          <>
            <Text style={styles.section}>Substitutions</Text>
            <TouchableOpacity
              testID="toggle-autoSub"
              style={styles.toggleRow}
              onPress={() => {
                const next = !autoSubOn;
                setAutoSubOn(next);
                dispatch({ type: gameActions.UPDATE_TACTICS, payload: { teamId: team.id, autoSub: next } });
              }}
            >
              <Ionicons name="person-circle" size={16} color={theme.colors.textSecondary} />
              <Text style={styles.toggleLabel}>Assistant makes fatigue subs (at kick-off)</Text>
              <View style={[styles.toggleTrack, autoSubOn && { backgroundColor: theme.colors.accent }]}>
                <View style={[styles.toggleKnob, autoSubOn && { alignSelf: "flex-end" }]} />
              </View>
            </TouchableOpacity>

            <Text style={styles.section}>Match plan · {rules.length}/{MAX_RULES}</Text>
            {rules.length === 0 ? (
              <Text style={styles.hint}>No conditions yet. Add one below — e.g. "If losing by 1 after 60' → use Gegenpress, switch to 3-4-3 and go All out".</Text>
            ) : (
              rules.map((r) => {
                const on = r.enabled !== false;
                return (
                  <View key={r.id} testID={`rule-${r.id}`} style={[styles.ruleRow, !on && { opacity: 0.55 }]}>
                    <Ionicons name="git-branch" size={14} color={on ? theme.colors.accent : theme.colors.textTertiary} />
                    <Text style={styles.ruleText}>{describeRule(r, customPresets)}</Text>
                    <TouchableOpacity
                      testID={`rule-toggle-${r.id}`}
                      onPress={() => saveRules(rules.map((x) => (x.id === r.id ? { ...x, enabled: !on } : x)))}
                      style={[styles.toggleTrack, on && { backgroundColor: theme.colors.accent }]}
                    >
                      <View style={[styles.toggleKnob, on && { alignSelf: "flex-end" }]} />
                    </TouchableOpacity>
                    <TouchableOpacity testID={`rule-delete-${r.id}`} onPress={() => saveRules(rules.filter((x) => x.id !== r.id))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Ionicons name="trash" size={16} color={theme.colors.rose} />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
            <Text style={styles.hint}>
              Conditions fire by themselves in live matches and instant results the moment they become true, with a note in the commentary. A condition can fire again only after it stops being true (e.g. you equalise, then fall behind again). Later conditions win when several fire together.
            </Text>

            <Text style={styles.section}>New condition</Text>
            <View style={styles.sliderCard}>
              <Text style={styles.builderLabel}>When</Text>
              <View style={styles.chipWrap}>
                {RULE_WHEN.map((w) => (
                  <TouchableOpacity key={w.id} testID={`rule-when-${w.id}`} style={[styles.fChip, draft.when === w.id && styles.fChipOn]} onPress={() => setDraft((d) => ({ ...d, when: w.id }))}>
                    <Text style={[styles.fChipText, draft.when === w.id && { color: theme.colors.accent }]}>{w.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.builderLabel}>From minute</Text>
              <View style={styles.chipWrap}>
                {RULE_MINUTES.map((mn) => (
                  <TouchableOpacity key={mn} testID={`rule-min-${mn}`} style={[styles.fChip, draft.fromMinute === mn && styles.fChipOn]} onPress={() => setDraft((d) => ({ ...d, fromMinute: mn }))}>
                    <Text style={[styles.fChipText, draft.fromMinute === mn && { color: theme.colors.accent }]}>{mn ? `${mn}'` : "Any time"}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.builderLabel}>Then (one of each: a preset, a formation, a mentality, auto subs)</Text>
              <View style={styles.chipWrap}>
                {RULE_ACTIONS.map((a) => {
                  const picked = draft.picks[a.id] != null;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      testID={`rule-action-${a.id}`}
                      style={[styles.fChip, { flexDirection: "row", alignItems: "center" }, draft.type === a.id && styles.fChipOn]}
                      onPress={() => setDraft((d) => (d.type === a.id ? d : { ...d, type: a.id }))}
                    >
                      {picked ? <Ionicons name="checkmark-circle" size={12} color={theme.colors.accent} style={{ marginRight: 4 }} testID={`rule-action-picked-${a.id}`} /> : null}
                      <Text style={[styles.fChipText, draft.type === a.id && { color: theme.colors.accent }]}>{a.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={[styles.chipWrap, { marginTop: 8 }]}>
                {(draft.type === "preset"
                  ? presets.map((p) => [p.id, p.label])
                  : draft.type === "mentality"
                    ? MENTALITIES.map((m) => [m.id, m.label])
                    : draft.type === "formation"
                      ? FORMATION_LIST.map((f) => [f, f])
                      : [[false, "Turn off"], [true, "Turn on"]]
                ).map(([val, label]) => {
                  const on = draft.picks[draft.type] === val;
                  // Tap to pick (replacing this kind's pick), tap again to drop it
                  const toggle = () =>
                    setDraft((d) => {
                      const picks = { ...d.picks };
                      if (picks[d.type] === val) delete picks[d.type];
                      else picks[d.type] = val;
                      return { ...d, picks };
                    });
                  return (
                    <TouchableOpacity key={String(val)} testID={`rule-value-${val}`} style={[styles.fChip, styles.valueChip, on && styles.fChipOn]} onPress={toggle}>
                      <Text style={[styles.fChipText, on && { color: theme.colors.accent }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {draftActions.length > 0 && (
                <Text testID="rule-preview" style={[styles.hint, { color: theme.colors.textSecondary }]}>
                  {describeRule({ when: draft.when, fromMinute: draft.fromMinute, actions: draftActions }, customPresets)}
                </Text>
              )}
              <TouchableOpacity
                testID="rule-add"
                style={[styles.autoBtn, { alignSelf: "flex-start", marginTop: 6 }, (!draftActions.length || rules.length >= MAX_RULES) && { opacity: 0.45 }]}
                disabled={!draftActions.length || rules.length >= MAX_RULES}
                onPress={addRule}
              >
                <Ionicons name="add" size={14} color="#FFFFFF" />
                <Text style={styles.autoText}>Add condition</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {tab === "Set Pieces" && (
          <>
            <Text style={styles.section}>Corner routine</Text>
            <View style={styles.mentalityRow}>
              {SET_PIECES.map((sp) => (
                <TouchableOpacity key={sp.id} testID={`setpiece-${sp.id}`} style={[styles.mBtn, { flexBasis: "47%" }, tactics.setPieces === sp.id && { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft }]} onPress={() => updateTactics({ setPieces: sp.id })}>
                  <Text style={[styles.mText, tactics.setPieces === sp.id && { color: theme.colors.accent }]}>{sp.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.hint}>Far-post deliveries reward a tall team; near-post flicks suit quick attackers.</Text>
            <Text style={styles.section}>Leaders & takers</Text>
            <Text style={styles.hint}>On auto the highest overall on the pitch has the armband and takes them all (a keeper only the armband).</Text>
            {[
              ["captain", "Captain"],
              ["penaltyTaker", "Penalties"],
              ["freeKickTaker", "Free kicks"],
              ["cornerTaker", "Corners"],
            ].map(([key, label]) => {
              const current = byId[team[key]];
              const options = xi.map((id) => byId[id]).filter((p) => p && (key === "captain" || p.position !== "GK")).sort(byOverall);
              const auto = leaderOf(options);
              const pick = (id) => {
                dispatch({ type: gameActions.UPDATE_TACTICS, payload: { teamId: team.id, [key]: id } });
                setOpenTaker(null);
              };
              return (
                <View key={key} style={styles.sliderCard}>
                  <TouchableOpacity testID={`taker-${key}`} style={styles.sliderHead} onPress={() => setOpenTaker(openTaker === key ? null : key)}>
                    <Text style={styles.sliderLabel}>{label}</Text>
                    <Text style={styles.sliderValue} numberOfLines={1}>{current ? current.name : auto ? `Auto: ${auto.name}` : "Auto"}</Text>
                    <Ionicons name={openTaker === key ? "chevron-up" : "chevron-down"} size={14} color={theme.colors.textTertiary} />
                  </TouchableOpacity>
                  {openTaker === key && current ? (
                    // ("auto" is nobody's id: the highest overall takes it)
                    <TouchableOpacity testID={`taker-${key}-auto`} style={styles.takerRow} onPress={() => pick("auto")}>
                      <Text style={styles.takerName}>Auto: the highest overall</Text>
                    </TouchableOpacity>
                  ) : null}
                  {openTaker === key &&
                    options.map((p, i) => (
                      <TouchableOpacity
                        key={p.id}
                        style={styles.takerRow}
                        onPress={() => pick(p.id)}
                      >
                        <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={22} />
                        <Text style={styles.takerName}>{p.name}</Text>
                        <Text style={[styles.sliderValue, i > 0 && { color: theme.colors.textSecondary }]}>{p.overall}</Text>
                        {team[key] === p.id && <Ionicons name="checkmark" size={14} color={theme.colors.accent} />}
                      </TouchableOpacity>
                    ))}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  subtitle: { fontSize: 11, color: theme.colors.textTertiary },
  ratingPill: { width: 46, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  ratingPillVal: { fontSize: 16, fontWeight: "900", color: theme.colors.accent, lineHeight: 18 },
  ratingPillLabel: { fontSize: 8, fontWeight: "800", color: theme.colors.accent },
  tabs: { flexDirection: "row", backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: theme.colors.accent },
  tabsInline: { flex: 1, borderBottomWidth: 0, marginHorizontal: 6 },
  tabText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  fChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  fChipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  fChipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 0, paddingVertical: 0 },
  presetChipMain: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7 },
  saveChip: { gap: 3, paddingHorizontal: 12, paddingVertical: 7, borderStyle: "dashed", borderColor: theme.colors.accent, backgroundColor: "transparent" },
  valueChip: { paddingHorizontal: 10, paddingVertical: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  nameInput: { flex: 1, height: 36, paddingHorizontal: 12, borderRadius: 10, fontSize: 13, color: theme.colors.textPrimary, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  iconBtnSmall: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  autoNote: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: theme.colors.accentSoft },
  autoNoteText: { flex: 1, fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
  ruleRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginBottom: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  ruleText: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary, lineHeight: 17 },
  builderLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 8, marginBottom: 6 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  meta: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  metaLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  metaTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  metaFill: { height: "100%" },
  metaVal: { fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary, width: 34, textAlign: "right" },
  autoBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: theme.colors.accent },
  autoText: { fontSize: 11, fontWeight: "900", color: "#FFFFFF" },
  hint: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 6, marginBottom: 6 },
  pitch: { position: "absolute", left: 0, top: 0, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.35)" },
  stripe: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF" },
  lineHalf: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: "rgba(255,255,255,0.5)" },
  circle: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  box: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  token: { position: "absolute", alignItems: "center" },
  tokenCircle: { alignItems: "center", justifyContent: "center", borderWidth: 2.5, backgroundColor: "rgba(12,12,12,0.55)", overflow: "visible" },
  tokenSel: { borderColor: "#FFFFFF", transform: [{ scale: 1.1 }] },
  tokenHover: { borderColor: "#FFD23F", transform: [{ scale: 1.15 }] },
  ratingBadge: { position: "absolute", bottom: -4, right: -8, minWidth: 22, paddingHorizontal: 3, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  ratingBadgeText: { fontSize: 10, fontWeight: "900", color: "#06140D" },
  ratingBadgeDrop: { fontSize: 7.5, fontWeight: "900", color: "#5A0A18" },
  flagIcon: { position: "absolute", top: -4, left: -4 },
  // Text stack under the circle = pitchLayout.js TOKEN_TEXT_H (3+12 name, 10 role, 2+3 fitness bar)
  tokenName: { marginTop: 3, height: 12, lineHeight: 12, fontSize: 10, fontWeight: "800", color: "#FFFFFF", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 3, maxWidth: "100%" },
  tokenRole: { height: 10, lineHeight: 10, fontSize: 8, fontWeight: "900", color: "rgba(255,255,255,0.75)", letterSpacing: 0.5 },
  tokenFitTrack: { marginTop: 2, width: "62%", height: 3, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.45)", overflow: "hidden" },
  zoneTitle: { position: "absolute", left: 0, fontSize: 10, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary },
  chip: { position: "absolute", alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 10, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, paddingVertical: 4 },
  chipEmpty: { borderStyle: "dashed", backgroundColor: "transparent" },
  chipEmptyText: { fontSize: 10, color: theme.colors.textTertiary },
  chipSel: { borderColor: "#FFFFFF", borderWidth: 2 },
  chipHover: { borderColor: "#FFD23F", borderWidth: 2, backgroundColor: theme.alpha("#FFD23F", 0.12) },
  chipTop: { flexDirection: "row", width: "100%", justifyContent: "space-between", paddingHorizontal: 5 },
  chipPos: { fontSize: 8, fontWeight: "900" },
  chipOvr: { fontSize: 10, fontWeight: "900" },
  chipDrop: { fontSize: 7.5, fontWeight: "800", color: "#F0526B" },
  chipName: { fontSize: 9.5, fontWeight: "700", color: theme.colors.textPrimary, maxWidth: "92%" },
  fitTrack: { width: "70%", height: 3, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fitFill: { height: "100%" },
  dragGhost: { position: "absolute", width: 68, alignItems: "center", padding: 4, borderRadius: 12, backgroundColor: "rgba(12,12,12,0.85)", borderWidth: 1.5, borderColor: "#FFD23F", zIndex: 100, elevation: 20 },
  dragName: { fontSize: 10, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },
  dragRole: { fontSize: 10, fontWeight: "900" },
  selBar: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, marginTop: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.accent },
  selName: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  selMeta: { fontSize: 10.5, color: theme.colors.textTertiary },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, color: theme.colors.textTertiary },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  mentalityRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  mBtn: { flexGrow: 1, flexBasis: "22%", alignItems: "center", gap: 3, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  mText: { fontSize: 10.5, fontWeight: "800", color: theme.colors.textSecondary },
  sliderCard: { padding: 12, marginBottom: 8, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sliderHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  sliderLabel: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  sliderValue: { fontSize: 12, fontWeight: "900", color: theme.colors.accent },
  steps: { flexDirection: "row", gap: 5, marginTop: 10 },
  step: { flex: 1, height: 10, borderRadius: 5, backgroundColor: theme.colors.surfaceTertiary },
  stepOn: { backgroundColor: theme.colors.accent },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginBottom: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground },
  toggleLabel: { flex: 1, fontSize: 12.5, fontWeight: "700", color: theme.colors.textPrimary },
  toggleTrack: { width: 38, height: 22, borderRadius: 11, padding: 2, backgroundColor: theme.colors.surfaceTertiary },
  toggleKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#FFFFFF" },
  complexity: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 8 },
  takerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 },
  takerName: { flex: 1, fontSize: 12.5, color: theme.colors.textPrimary },
});
