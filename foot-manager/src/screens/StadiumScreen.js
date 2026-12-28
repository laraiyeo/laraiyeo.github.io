/**
 * StadiumScreen — "The ground" (Local Hero build mode).
 *
 * A 2.5D map of the whole ground you can drag, zoom and rotate. Tap a plot
 * to buy the houses on it, build on it or upgrade what's there; tap a stand
 * to redesign it. Every job goes to a builder (three quotes, deposit, stage
 * payments). The Grading panel shows what the inspector wants for this
 * league and the one above. Sandbox mode is a free playground: unlimited
 * money, instant builders, nothing touches the career. Sandbox layouts can
 * be saved under a name (state.sandboxDesigns), loaded again later, or
 * discarded. The Plan panel prices a layout against the real ground and lets
 * the club build towards it (state.buildTarget).
 */
import React, { useEffect, useMemo, useState, useCallback } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput, Modal, KeyboardAvoidingView, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { formatMoney, FLOODLIGHT_OPTIONS, PITCH_OPTIONS, SEAT_TIERS, getStadiumCapacity, getFloodlightOption, getPitchOption, getSeatTier } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import {
  BUILDINGS, BUILDING_CATEGORIES, buildCost, upgradeCost, upkeepOf, buildWeeksFor, canBuild, countOf, buildingName, groundBuildings, tickConstruction, facilitiesFromGround,
  STAND_DEFS, STAND_KEYS, CORNER_KEYS, CORNER_STANDS, normalizeStand, getStandType, getRoof, getRoofStyle, cornerCost, cornerSeats, roofCoverage, boardSpaces,
  floodlightPylons, pylonCorners, CORNER_LABELS, cornerBlock, roofAllDrafts,
} from "../utils/groundBuilder";
import { clubReducer, sandboxDesigns, MAX_SANDBOX_DESIGNS } from "../utils/clubReducer";
import { activeContracts, weeksLeft, stageOf, PAYMENT_PLAN, jobOn, owedOn, crewWeeksLeft } from "../utils/construction";
import { gradingStatus, promotionMeter, gradingChecks, groundStats, GRADING, projectedClub, cornerFloodlightNote } from "../utils/grading";
import { PITCH_KIT, kitPrice, pitchLabel, groundsmanSentence, pitchModel } from "../utils/pitch";
import { stadiumDisplayName, standDisplayName } from "../utils/sponsors";
import GroundMap from "../components/ground/GroundMap";
import { ground3DReady } from "../components/ground/Ground3D";
import StandEditor from "../components/ground/StandEditor";
import GroundStyles from "../components/ground/GroundStyles";
import QuotePicker from "../components/ground/QuotePicker";
import PlanPanel from "../components/ground/PlanPanel";
import { groundPlan, buildTarget } from "../utils/groundPlan";
import { housePrice, pricedGround, priceReason } from "../utils/housePrices";
import LineChart from "../components/Charts";
import ModalSides from "../components/ModalSides";

const PANELS = ["Build", "Stands", "Works", "Plan", "Grading", "Pitch"];
const CORNER_NAMES = { nw: "North-west corner", ne: "North-east corner", se: "South-east corner", sw: "South-west corner" };
const SANDBOX_BUDGET = 9_999_999_999;

/** A sandbox copy of the career (optionally with a saved design's stadium and ground). */
function makeSandbox(career, design) {
  let s = { ...career, contracts: [], teams: career.teams.map((t) => (t.id === career.playerTeam ? { ...t, budget: SANDBOX_BUDGET } : t)), finances: [] };
  if (design?.stadium && design?.ground) s = { ...s, stadium: design.stadium, ground: design.ground, facilities: facilitiesFromGround(design.ground, career.facilities) };
  return s;
}

/** Sandbox: run the same reducer on a throwaway copy, builders finish at once. */
function sandboxApply(s, a) {
  if (a.type === "SET_STADIUM_OPTION") return { ...s, stadium: { ...s.stadium, [a.payload.option]: a.payload.value } };
  let n = clubReducer(s, a);
  for (let i = 0; i < 16 && groundBuildings(n.ground).some((b) => b.work); i++) {
    const r = tickConstruction(n.ground);
    n = { ...n, ground: r.ground, facilities: facilitiesFromGround(r.ground, n.facilities) };
  }
  return { ...n, teams: n.teams.map((t) => (t.id === n.playerTeam ? { ...t, budget: SANDBOX_BUDGET } : t)) };
}

export default function StadiumScreen({ navigation, route }) {
  const { state: career, dispatch: careerDispatch } = useGame();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, split, compact } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [sandbox, setSandbox] = useState(null);
  const state = sandbox || career;
  const dispatch = useCallback((a) => (sandbox ? setSandbox((s) => sandboxApply(s, a)) : careerDispatch(a)), [sandbox, careerDispatch]);

  const [panel, setPanel] = useState(route?.params?.panel === "works" ? "Works" : route?.params?.panel === "grading" ? "Grading" : route?.params?.panel === "plan" ? "Plan" : "Build");
  const [rot, setRot] = useState(0);
  const [night, setNight] = useState(false);
  const [crowd, setCrowd] = useState(false);
  const [weather, setWeather] = useState("clear");
  const [plan, setPlan] = useState(false);
  const [selected, setSelected] = useState(null);
  const [placing, setPlacing] = useState(route?.params?.build || null);
  const [editor, setEditor] = useState(null);
  const [quote, setQuote] = useState(null);
  const [whole, setWhole] = useState(null); // styling all four stands: { custom? }
  const [focus, setFocus] = useState(null);
  const [mapBusy, setMapBusy] = useState(false); // locks the page scroll while the map is being dragged

  // Tickets moved to the Clubhouse
  useEffect(() => {
    if (route?.params?.tab === "Tickets") navigation.replace("Clubhouse", { tab: "Prices" });
  }, [route?.params?.tab]);
  useEffect(() => {
    if (route?.params?.build) {
      setPlacing(route.params.build);
      setPlan(true);
      setPanel("Build");
    }
  }, [route?.params?.build]);

  const team = state.teams.find((t) => t.id === state.playerTeam);
  const budget = team?.budget || 0;
  const teamColors = useMemo(() => [team?.teamColor || "#C8102E", team?.teamAwayColor || "#FFFFFF"], [team?.teamColor, team?.teamAwayColor]);
  // The club's badge as it shows elsewhere (logo, else the generated crest) — laid into the seats
  const crest = useMemo(() => (team ? { name: team.name, color: team.teamColor, logoUrl: team.teamLogoUrl || null, crest: team.crest || null } : null), [team?.name, team?.teamColor, team?.teamLogoUrl, team?.crest]);
  const boardColors = useMemo(() => (state.sponsors || []).filter((s) => s.slot?.startsWith("board_")).map((s) => s.color).filter(Boolean), [state.sponsors]);
  const standNames = useMemo(() => Object.fromEntries(STAND_KEYS.map((k) => [k, standDisplayName(state, k, STAND_DEFS[k].name)])), [state.sponsors]);
  const meter = useMemo(() => promotionMeter(state), [state.stadium, state.ground, state.league, state.contracts, state.grading]);
  const lastHome = useMemo(() => [...(state.fans?.attendance || [])].reverse()[0], [state.fans?.attendance]);
  const crowdFill = crowd ? Math.max(0.35, Math.min(1, lastHome ? lastHome.attendance / Math.max(1, lastHome.capacity) : 0.8)) : false;
  const works = activeContracts(state);
  // While builders are quoting, the map already shows the building (or its next level) where it will stand
  const shownGround = useMemo(() => {
    const ground = pricedGround(state); // what the houses cost today
    if (quote?.kind !== "build" && quote?.kind !== "upgrade") return ground;
    return {
      ...ground,
      plots: (ground?.plots || []).map((p) => {
        if (p.id !== quote.plotId) return p;
        return { ...p, building: quote.kind === "build" ? { type: quote.type, level: 1, preview: true } : { ...p.building, level: (p.building?.level || 1) + 1, preview: true } };
      }),
    };
  }, [state.ground, team, quote]);
  // Split screen (a phone on its side, a tablet): the map fills the left pane's height
  const mapH = split ? Math.max(220, Math.min(560, winH - (insets.top || 0) - (insets.bottom || 0) - (compact ? 120 : 170))) : Math.max(300, Math.min(560, Math.round(winH * 0.48)));
  const panes = paneWidths(winW, { leftFlex: 1.15, rightFlex: 1 });

  const pickPlot = (id) => state.ground?.plots.find((p) => p.id === id);
  const onPick = useCallback(
    (pick) => {
      setQuote(null);
      if (pick.kind === "stand") {
        setSelected(pick);
        setEditor(pick.id);
        return;
      }
      if (pick.kind === "corner") {
        setSelected(pick);
        setPanel("Stands");
        return;
      }
      if (pick.kind === "pitch") {
        setSelected(null);
        setPanel("Pitch");
        return;
      }
      if (pick.kind === "plot") {
        const p = pickPlot(pick.id);
        if (!p) return;
        setSelected(pick);
        setPanel("Build");
        if (placing && p.owned && !p.building) {
          const err = canBuild(state.ground, p.id, placing);
          if (!err) setQuote({ kind: "build", plotId: p.id, type: placing });
        }
      }
    },
    [placing, state.ground],
  );

  const startBuild = (q, builder) => {
    if (q.kind === "build") dispatch({ type: "BUILD_ON_PLOT", payload: { plotId: q.plotId, type: q.type, builder: sandbox ? undefined : builder } });
    if (q.kind === "upgrade") dispatch({ type: "UPGRADE_BUILDING", payload: { plotId: q.plotId, builder: sandbox ? undefined : builder } });
    if (q.kind === "corner") dispatch({ type: "TOGGLE_CORNER", payload: { corner: q.corner, builder: sandbox ? undefined : builder } });
    if (q.fromPlan) setPanel("Plan"); // back to the list this job came from
    setQuote(null);
    setPlacing(null);
  };

  const cancelQuote = () => {
    if (quote?.fromPlan) setPanel("Plan");
    setQuote(null);
  };

  // ── Building towards a saved design ──
  const target = useMemo(() => (sandbox ? null : buildTarget(career)), [sandbox, career]);
  const bill = useMemo(() => (sandbox ? groundPlan(career, sandbox) : null), [career, sandbox?.stadium, sandbox?.ground]);
  const runStep = (s) => {
    if (s.plotId) setSelected({ kind: "plot", id: s.plotId });
    if (s.kind === "build" || s.kind === "upgrade") {
      setQuote({ kind: s.kind, plotId: s.plotId, type: s.type, fromPlan: true });
      setPanel("Build");
    } else if (s.kind === "corner") {
      setQuote({ kind: "corner", corner: s.corner, fromPlan: true });
      setPanel("Stands");
    } else if (s.kind === "land") careerDispatch({ type: "BUY_PLOT", payload: { plotId: s.plotId } });
    else if (s.kind === "paint") careerDispatch({ type: "APPLY_STAND_DRAFT", payload: { stand: s.standKey, draft: s.draft } });
    else if (s.kind === "clear") Alert.alert(`${s.label}?`, `The plan needs the space. You'll get ${formatMoney(s.salvage)} back for the materials.`, [{ text: "Cancel", style: "cancel" }, { text: "Knock it down", style: "destructive", onPress: () => careerDispatch({ type: "DEMOLISH_BUILDING", payload: { plotId: s.plotId } }) }]);
    else if (s.kind === "option") Alert.alert(`${s.label}?`, s.now ? `Cost ${formatMoney(s.now)}` : "No cost.", [{ text: "Cancel", style: "cancel" }, { text: "Confirm", onPress: () => careerDispatch({ type: "SET_STADIUM_OPTION", payload: { option: s.option, value: s.value } }) }]);
  };
  const setTarget = (id) => {
    if (id && career.buildTarget && career.buildTarget.id !== id && target) {
      return Alert.alert("Switch plans?", `The club stops building towards "${target.design.name}". What's built stays.`, [{ text: "Cancel", style: "cancel" }, { text: "Switch", onPress: () => careerDispatch({ type: "SET_BUILD_TARGET", payload: { id } }) }]);
    }
    careerDispatch({ type: "SET_BUILD_TARGET", payload: { id } });
  };

  // ── Sandbox designs ──
  // sbMeta: which saved design is open (if any) and the stadium/ground it
  // started from, so we know whether there are unsaved changes.
  const [sbMeta, setSbMeta] = useState(null);
  const [designsOpen, setDesignsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const designs = sandboxDesigns(career);
  const dirty = !!sandbox && !!sbMeta && (sandbox.stadium !== sbMeta.base.stadium || sandbox.ground !== sbMeta.base.ground);

  const openSandbox = (design = null) => {
    const s = makeSandbox(career, design);
    setSandbox(s);
    setSbMeta({ id: design?.id || null, name: design?.name || null, base: { stadium: s.stadium, ground: s.ground } });
    setSelected(null);
    setQuote(null);
    setEditor(null);
  };
  const leaveSandbox = () => {
    setSandbox(null);
    setSbMeta(null);
    setSelected(null);
    setQuote(null);
    setEditor(null);
  };
  const confirmLose = (title, onOk) => {
    if (!dirty) return onOk();
    Alert.alert(title, "This sandbox design has changes you haven't saved. They'll be lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard changes", style: "destructive", onPress: onOk },
    ]);
  };
  const toggleSandbox = () => {
    if (sandbox) return confirmLose("Leave the sandbox?", leaveSandbox);
    openSandbox(null);
  };
  // Leaving the screen with an unsaved sandbox design: save it or let it go
  useEffect(() => {
    if (!dirty || !navigation?.addListener) return undefined;
    return navigation.addListener("beforeRemove", (e) => {
      e.preventDefault();
      Alert.alert("Unsaved sandbox design", "Leave without saving it? Tap Save design in the sandbox bar to keep it.", [
        { text: "Stay", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
  }, [navigation, dirty]);
  const discardSandbox = () => {
    if (!sandbox || !dirty) return;
    const design = sbMeta?.id ? designs.find((d) => d.id === sbMeta.id) : null;
    confirmLose(design ? `Go back to "${design.name}" as saved?` : "Start the sandbox again from your real ground?", () => openSandbox(design));
  };
  const saveDesign = (name, asNew) => {
    if (!sandbox) return;
    const id = !asNew && sbMeta?.id ? sbMeta.id : `sbx_${Date.now().toString(36)}_${designs.length}`;
    careerDispatch({ type: "SAVE_SANDBOX_DESIGN", payload: { id, name, stadium: sandbox.stadium, ground: sandbox.ground } });
    setSbMeta({ id, name: String(name || "").trim() || sbMeta?.name || `Design ${designs.length + 1}`, base: { stadium: sandbox.stadium, ground: sandbox.ground } });
    setSaveOpen(false);
  };
  // Confirm while the list is still up (an alert over a closing modal can get lost on iOS)
  const loadDesign = (design) =>
    confirmLose(`Open "${design.name}"?`, () => {
      setDesignsOpen(false);
      openSandbox(design);
    });
  const deleteDesign = (design) => {
    Alert.alert(`Delete "${design.name}"?`, "The saved sandbox design is removed. Your real ground isn't affected.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          careerDispatch({ type: "DELETE_SANDBOX_DESIGN", payload: { id: design.id } });
          if (sbMeta?.id === design.id) setSbMeta((m) => (m ? { ...m, id: null } : m));
        },
      },
    ]);
  };

  const sel = selected?.kind === "plot" ? pickPlot(selected.id) : null;

  const meterEl = (
    <>
        <TouchableOpacity style={styles.meter} activeOpacity={0.85} onPress={() => setPanel("Grading")} testID="promotion-meter">
          <Text style={styles.meterLabel}>{meter.top ? "GRADING" : "PROMOTION"}</Text>
          <View style={styles.meterBars}>
            {/* One segment per grading requirement for the level that matters (it varies by league) */}
            {Array.from({ length: meter.segments }).map((_, i) => (
              <View key={i} style={[styles.meterSeg, { width: Math.max(4, Math.floor((82 - 2 * (meter.segments - 1)) / meter.segments)), backgroundColor: i < meter.filled ? (meter.tone === "good" ? theme.colors.success : meter.tone === "mid" ? theme.colors.gold : theme.colors.error) : theme.colors.surfaceTertiary }]} />
            ))}
          </View>
          <Text style={styles.meterText} numberOfLines={2} testID="promotion-meter-count">{meter.filled} of {meter.segments} · {meter.label}</Text>
        </TouchableOpacity>
    </>
  );
  const mapEl = (
    <>
        <View style={{ paddingHorizontal: 12 }}>
          <View>
            <GroundMap
              stadium={state.stadium}
              ground={shownGround}
              teamColor={team?.teamColor}
              teamColors={teamColors}
              boardColors={boardColors}
              ledBoards={boardSpaces(state.stadium).led > 0}
              pitchCondition={state.pitch?.condition}
              lux={getFloodlightOption(state.stadium?.floodlights).lux}
              crowd={crowdFill}
              night={night}
              weather={weather}
              rot={rot}
              plan={plan || !!placing}
              placing={!!placing}
              contracts={state.contracts}
              selected={selected}
              onPick={onPick}
              standNames={standNames}
              crest={crest}
              clubName={team?.name}
              height={mapH}
              focus={focus}
              onGesture={setMapBusy}
            />
            <View style={styles.tools} pointerEvents="box-none">
              {[
                ["refresh", "Rotate", () => setRot((r) => (r + 1) % 4), false, "rotate"],
                [night ? "moon" : "sunny", night ? "Night" : "Day", () => setNight((x) => !x), night, "night"],
                ["people", "Crowd", () => setCrowd((x) => !x), crowd, "crowd"],
                ...(ground3DReady() ? [[{ clear: "partly-sunny", rain: "rainy", snow: "snow" }[weather], { clear: "Clear", rain: "Rain", snow: "Snow" }[weather], () => setWeather((w) => ({ clear: "rain", rain: "snow", snow: "clear" })[w]), weather !== "clear", "weather"]] : []),
                ["grid", "Plots", () => setPlan((x) => !x), plan, "plan"],
                ["flask", "Sandbox", toggleSandbox, !!sandbox, "sandbox"],
              ].map(([icon, label, fn, on, id]) => (
                <TouchableOpacity key={id} style={[styles.tool, on && styles.toolOn]} onPress={fn} testID={`map-tool-${id}`}>
                  <Ionicons name={icon} size={15} color={on ? "#FFFFFF" : "#FFFFFF"} />
                  <Text style={[styles.toolText, on && { color: "#FFFFFF" }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {placing && (
              <View style={styles.placing}>
                <Ionicons name={BUILDINGS[placing]?.icon || "hammer"} size={14} color="#111111" />
                <Text style={styles.placingText} numberOfLines={1}>Placing {BUILDINGS[placing]?.name}: tap an empty green plot</Text>
                <TouchableOpacity onPress={() => setPlacing(null)}>
                  <Ionicons name="close-circle" size={18} color="#111111" />
                </TouchableOpacity>
              </View>
            )}
          </View>
          {sandbox ? (
            <View style={styles.sandboxBar} testID="sandbox-bar">
              <View style={styles.sandboxHead}>
                <Ionicons name="flask" size={14} color={theme.colors.violet} />
                <Text style={styles.sandboxText}>
                  {sbMeta?.name ? `Design: ${sbMeta.name}` : "New sandbox design"}
                  <Text style={styles.sandboxSub}>{dirty ? " · unsaved changes" : sbMeta?.id ? " · saved" : ""}</Text>
                </Text>
              </View>
              <Text style={styles.sandboxNote}>Unlimited money and instant builders. Nothing here touches your real ground — save a design to come back to it.</Text>
              <TouchableOpacity style={styles.sandboxBill} onPress={() => setPanel("Plan")} testID="sandbox-cost">
                <Ionicons name="pricetag" size={13} color={theme.colors.violet} />
                <Text style={styles.sandboxBillText}>{bill?.done ? "The same as your real ground" : `To build this for real: ${formatMoney(bill?.cost || 0)}`}</Text>
                <Ionicons name="chevron-forward" size={13} color={theme.colors.violet} />
              </TouchableOpacity>
              <View style={styles.sandboxBtns}>
                {[
                  ["save-outline", sbMeta?.id ? "Save" : "Save design", () => setSaveOpen(true), false, "sandbox-save"],
                  ["folder-open-outline", `Designs (${designs.length})`, () => setDesignsOpen(true), false, "sandbox-designs"],
                  ["arrow-undo-outline", "Discard", discardSandbox, !dirty, "sandbox-discard"],
                  ["exit-outline", "Exit", toggleSandbox, false, "sandbox-exit"],
                ].map(([icon, label, fn, off, id]) => (
                  <TouchableOpacity key={id} style={[styles.sbBtn, off && { opacity: 0.4 }]} disabled={off} onPress={fn} testID={id}>
                    <Ionicons name={icon} size={13} color={theme.colors.violet} />
                    <Text style={styles.sbBtnText}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : target ? (
            <TouchableOpacity style={styles.designsHint} onPress={() => setPanel("Plan")} testID="build-target-hint">
              <Ionicons name="flag" size={13} color={theme.colors.violet} />
              <Text style={styles.designsHintText} numberOfLines={1}>{target.plan.done ? `${target.design.name}: finished` : `Building towards ${target.design.name}: ${Math.round(target.progress * 100)}% · ${formatMoney(target.plan.cost)} to go`}</Text>
              <Ionicons name="chevron-forward" size={13} color={theme.colors.violet} />
            </TouchableOpacity>
          ) : designs.length ? (
            <TouchableOpacity style={styles.designsHint} onPress={() => setDesignsOpen(true)} testID="sandbox-designs-hint">
              <Ionicons name="flask-outline" size={13} color={theme.colors.violet} />
              <Text style={styles.designsHintText}>{designs.length} saved sandbox design{designs.length > 1 ? "s" : ""} · tap to view</Text>
              <Ionicons name="chevron-forward" size={13} color={theme.colors.violet} />
            </TouchableOpacity>
          ) : null}
        </View>
    </>
  );
  const statsEl = (
    <>
        <View style={styles.statsRow}>
          {[
            ["Capacity", getStadiumCapacity(state.stadium).toLocaleString()],
            ["Under cover", `${Math.round(roofCoverage(state.stadium) * 100)}%`],
            ["Pitch", `${Math.round(state.pitch?.condition ?? 0)}`],
            ["Jobs", `${works.length}`],
          ].map(([l, v]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statVal}>{v}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>
    </>
  );
  const panelEl = (
    <>
        <View style={styles.panelTabs}>
          {PANELS.map((p) => (
            <TouchableOpacity key={p} style={[styles.panelTab, panel === p && styles.panelTabOn]} onPress={() => setPanel(p)} testID={`stadium-tab-${p}`}>
              <Text style={[styles.panelTabText, panel === p && styles.panelTabTextOn]} numberOfLines={1}>{p}{p === "Works" && works.length ? ` (${works.length})` : ""}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.panel}>
          {panel === "Build" && (quote && quote.kind !== "corner" ? (
            <BuildQuote state={state} q={quote} sandbox={!!sandbox} onCancel={cancelQuote} onStart={(b) => startBuild(quote, b)} />
          ) : sel ? (
            <PlotSheet state={state} plot={sel} sandbox={!!sandbox} dispatch={dispatch} onBuild={(type) => setQuote({ kind: "build", plotId: sel.id, type })} onUpgrade={() => setQuote({ kind: "upgrade", plotId: sel.id })} onClose={() => setSelected(null)} />
          ) : (
            <Catalogue state={state} placing={placing} onPlace={(t) => { setPlacing(t); setPlan(true); }} />
          ))}
          {panel === "Stands" && (
            <StandsPanel
              state={state}
              sandbox={!!sandbox}
              dispatch={dispatch}
              selectedCorner={selected?.kind === "corner" ? selected.id : null}
              quote={quote?.kind === "corner" ? quote : null}
              onCornerQuote={(ck) => setQuote({ kind: "corner", corner: ck })}
              onCancelQuote={cancelQuote}
              onStartCorner={(b) => startBuild(quote, b)}
              onEdit={(k) => { setSelected({ kind: "stand", id: k }); setEditor(k); }}
              standNames={standNames}
              onWhole={() => setWhole({})}
            />
          )}
          {panel === "Works" && <WorksPanel state={state} dispatch={dispatch} />}
          {panel === "Plan" && (
            <PlanPanel
              career={career}
              sandbox={sandbox}
              saved={sandbox && sbMeta?.id && !dirty ? sbMeta.id : null}
              designs={designs}
              onRun={runStep}
              onStand={(s, builder) => careerDispatch({ type: "START_STAND_JOB", payload: { stand: s.standKey, draft: s.draft, builder } })}
              onTarget={setTarget}
              onLook={openSandbox}
              onSave={() => setSaveOpen(true)}
              onSandbox={() => openSandbox(null)}
            />
          )}
          {panel === "Grading" && <GradingPanel state={state} />}
          {panel === "Pitch" && <PitchPanel state={state} dispatch={dispatch} width={(split ? panes.right : Math.min(winW, 820)) - 56} />}
        </View>
    </>
  );

  return (
    <View style={styles.container} testID="stadium-screen">
      <View style={[styles.header, { paddingTop: insets.top + (compact ? 6 : 8) }, compact && { paddingBottom: 6 }, headerEdge]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.kicker, compact && { display: "none" }]}>{sandbox ? "SANDBOX MODE" : "THE GROUND"}</Text>
          <Text style={styles.title} numberOfLines={1}>{stadiumDisplayName(state)}</Text>
        </View>
        <View style={[styles.budget, sandbox && { borderColor: theme.colors.violet, backgroundColor: theme.colors.violetSoft }]}>
          <Text style={[styles.budgetText, sandbox ? { color: theme.colors.violet } : fundsStyle(budget)]}>{sandbox ? "∞" : formatMoney(budget)}</Text>
        </View>
      </View>

      {split ? (
        <SplitPanes
          testID="stadium-split"
          leftFlex={1.15}
          rightFlex={1}
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }} nestedScrollEnabled scrollEnabled={!mapBusy}>
              {meterEl}
              {mapEl}
              {statsEl}
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} nestedScrollEnabled>
              {panelEl}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} nestedScrollEnabled scrollEnabled={!mapBusy}>
          {meterEl}
          {mapEl}
          {statsEl}
          {panelEl}
        </ScrollView>
      )}

      {editor && (
        <StandEditor
          visible={!!editor}
          standKey={editor}
          state={state}
          sandbox={!!sandbox}
          teamColors={teamColors}
          standName={standNames[editor]}
          crest={crest}
          clubName={team?.name}
          onClose={() => setEditor(null)}
          onRepaint={(key, draft) => {
            dispatch({ type: "APPLY_STAND_DRAFT", payload: { stand: key, draft } });
            setEditor(null);
          }}
          onBuild={(key, draft, builder) => {
            if (sandbox) dispatch({ type: "APPLY_STAND_DRAFT", payload: { stand: key, draft } });
            else dispatch({ type: "START_STAND_JOB", payload: { stand: key, draft, builder } });
            setEditor(null);
            if (!sandbox) setPanel("Works");
          }}
          onRoofAll={(key, draft) => {
            setEditor(null);
            setWhole({ custom: { name: "One roof all round", desc: `The ${STAND_DEFS[key].name}'s roof on every stand.`, drafts: { [key]: draft, ...roofAllDrafts(state.stadium, key, draft) } } });
          }}
        />
      )}
      {whole && (
        <GroundStyles
          visible
          state={state}
          sandbox={!!sandbox}
          custom={whole.custom}
          teamColors={teamColors}
          boardColors={boardColors}
          crest={crest}
          clubName={team?.name}
          onClose={() => setWhole(null)}
          onBuild={(drafts, builder) => {
            dispatch({ type: "START_GROUND_JOB", payload: { drafts, builder: sandbox ? null : builder } });
            setWhole(null);
            if (!sandbox && builder) setPanel("Works");
          }}
        />
      )}

      <DesignsModal
        visible={designsOpen}
        designs={designs}
        career={career}
        openId={sandbox ? sbMeta?.id : null}
        onClose={() => setDesignsOpen(false)}
        onLoad={loadDesign}
        onDelete={deleteDesign}
        onFresh={() =>
          confirmLose("Start a new sandbox design?", () => {
            setDesignsOpen(false);
            openSandbox(null);
          })
        }
      />
      <NameModal
        visible={saveOpen}
        title={sbMeta?.id ? "Save sandbox design" : "Name this design"}
        initial={sbMeta?.name || `Design ${designs.length + 1}`}
        maxLength={30}
        primary={sbMeta?.id ? "Save" : designs.length >= MAX_SANDBOX_DESIGNS ? null : "Save"}
        secondary={sbMeta?.id && designs.length < MAX_SANDBOX_DESIGNS ? "Save as new" : null}
        note={!sbMeta?.id && designs.length >= MAX_SANDBOX_DESIGNS ? `You have ${MAX_SANDBOX_DESIGNS} saved designs — delete one to save another.` : "Saved designs stay with this career. Open them again from Designs."}
        onPrimary={(name) => saveDesign(name, false)}
        onSecondary={(name) => saveDesign(name, true)}
        onClose={() => setSaveOpen(false)}
      />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modals: a name field that stays above the keyboard, and the design list
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A text field in a small card pinned near the top of the screen, inside a
 * KeyboardAvoidingView — the keyboard can never cover what's being typed.
 */
function NameModal({ visible, title, initial, placeholder, maxLength = 40, primary = "Save", secondary, note, onPrimary, onSecondary, onClose }) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initial || "");
  useEffect(() => {
    if (visible) setText(initial || "");
  }, [visible]);
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} transparent animationType="fade" onRequestClose={onClose}><ModalSides>
      <KeyboardAvoidingView style={styles.modalBack} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.nameCard, { marginTop: insets.top + 48 }]} testID="name-modal">
          <Text style={styles.h}>{title}</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={placeholder}
            placeholderTextColor={theme.colors.textMuted}
            style={[styles.input, { flex: 0, marginTop: 8 }]}
            maxLength={maxLength}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => (primary ? onPrimary(text) : null)}
            testID="name-modal-input"
          />
          {!!note && <Text style={styles.muted}>{note}</Text>}
          <View style={styles.nameBtns}>
            <TouchableOpacity style={styles.ghostBtn} onPress={onClose}>
              <Text style={styles.ghostBtnText}>Cancel</Text>
            </TouchableOpacity>
            {!!secondary && (
              <TouchableOpacity style={styles.smallBtn} onPress={() => onSecondary(text)} testID="name-modal-secondary">
                <Text style={styles.smallBtnText}>{secondary}</Text>
              </TouchableOpacity>
            )}
            {!!primary && (
              <TouchableOpacity style={[styles.smallBtn, styles.smallBtnSolid]} onPress={() => onPrimary(text)} testID="name-modal-save">
                <Text style={[styles.smallBtnText, { color: "#FFFFFF" }]}>{primary}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </ModalSides></Modal>
  );
}

function DesignsModal({ visible, designs, career, openId, onClose, onLoad, onDelete, onFresh }) {
  const insets = useSafeAreaInsets();
  const costs = useMemo(() => (visible ? Object.fromEntries(designs.map((d) => [d.id, groundPlan(career, d)])) : {}), [visible, designs, career]);
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} transparent animationType="fade" onRequestClose={onClose}><ModalSides>
      <View style={styles.modalBack}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.nameCard, { marginTop: insets.top + 48, maxHeight: "75%" }]} testID="designs-modal">
          <View style={styles.sheetHead}>
            <Text style={styles.h}>Sandbox designs</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={18} color={theme.colors.textTertiary} /></TouchableOpacity>
          </View>
          <Text style={styles.lead}>Grounds you've built in the sandbox. Open one to look round it again or keep working on it — nothing here changes your real ground.</Text>
          <ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1 }}>
            {!designs.length && <Text style={styles.muted}>No saved designs yet. Build something in the sandbox and tap Save design.</Text>}
            {designs.map((d) => (
              <View key={d.id} style={[styles.rowItem, openId === d.id && styles.rowItemOn]}>
                <Ionicons name="flask" size={15} color={theme.colors.violet} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowText} numberOfLines={1}>{d.name}</Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {getStadiumCapacity(d.stadium).toLocaleString()} capacity · {Math.round(roofCoverage(d.stadium) * 100)}% covered · saved S{d.season || 1} W{d.week || 1}
                  </Text>
                  {costs[d.id] ? <Text style={styles.rowMeta} testID={`design-cost-${d.id}`}>{costs[d.id].done ? "The same as your ground" : `${formatMoney(costs[d.id].cost)} to build for real`}{career.buildTarget?.id === d.id ? " · building towards it" : ""}</Text> : null}
                </View>
                <TouchableOpacity style={styles.smallBtn} onPress={() => onLoad(d)} testID={`design-open-${d.id}`}>
                  <Text style={styles.smallBtnText}>{openId === d.id ? "Reopen" : "Open"}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onDelete(d)} style={{ padding: 4 }} testID={`design-delete-${d.id}`}>
                  <Ionicons name="trash-outline" size={16} color={theme.colors.error} />
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
          <TouchableOpacity style={[styles.go, { marginTop: 10 }]} onPress={onFresh} testID="design-fresh">
            <Ionicons name="add-circle" size={15} color="#FFFFFF" />
            <Text style={styles.goText}>New design from my ground</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Build
// ─────────────────────────────────────────────────────────────────────────────

function Catalogue({ state, placing, onPlace }) {
  const [cat, setCat] = useState("Matchday");
  const types = Object.entries(BUILDINGS).filter(([, d]) => (d.category || "Football") === cat);
  const free = (state.ground?.plots || []).filter((p) => p.owned && !p.building).length;
  return (
    <View>
      <Text style={styles.lead}>Tap any plot on the map. Green plots are yours and empty ({free}); the houses round the edge can be bought out (turn on Plots to see prices).</Text>
      <View style={styles.chips}>
        {BUILDING_CATEGORIES.map((c) => (
          <TouchableOpacity key={c} style={[styles.chip, cat === c && styles.chipOn]} onPress={() => setCat(c)}>
            <Text style={[styles.chipText, cat === c && styles.chipTextOn]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {types.map(([type, d]) => {
        const have = countOf(state.ground, type);
        const max = d.maxCount || 1;
        const full = have >= max;
        return (
          <TouchableOpacity key={type} style={[styles.card, placing === type && styles.cardOn, full && { opacity: 0.55 }]} disabled={full} onPress={() => onPlace(type)} testID={`build-${type}`}>
            <View style={[styles.iconWrap, { backgroundColor: theme.alpha(d.color || "#888", 0.18) }]}>
              <Ionicons name={d.icon || "cube"} size={18} color={d.color || "#888"} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{d.name} <Text style={styles.muted}>{have}/{max}</Text></Text>
              <Text style={styles.cardDesc}>{d.desc}</Text>
              <Text style={styles.cardMeta}>{d.describe(1)} · upkeep {formatMoney(upkeepOf(type, 1))}/wk · ~{buildWeeksFor(type, 1) + 1} wks</Text>
            </View>
            <Text style={styles.cardCost}>{full ? "Built" : formatMoney(buildCost(type))}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function BuildQuote({ state, q, sandbox, onCancel, onStart }) {
  const p = state.ground.plots.find((x) => x.id === q.plotId);
  const type = q.kind === "build" ? q.type : p?.building?.type;
  const level = q.kind === "build" ? 1 : (p?.building?.level || 0) + 1;
  const cost = q.kind === "build" ? buildCost(type) : upgradeCost(type, p?.building?.level || 0);
  const weeks = buildWeeksFor(type, level) + 1;
  return (
    <View>
      <Text style={styles.h}>{q.kind === "build" ? `Build: ${BUILDINGS[type]?.name}` : `Upgrade to ${buildingName(type, level)} (level ${level})`}</Text>
      <Text style={styles.lead}>{BUILDINGS[type]?.describe(level)} · upkeep {formatMoney(upkeepOf(type, level))}/wk</Text>
      <QuotePicker state={state} job={{ cost, weeks }} sandbox={sandbox} onCancel={onCancel} onStart={onStart} />
    </View>
  );
}

function PlotSheet({ state, plot, sandbox, dispatch, onBuild, onUpgrade, onClose }) {
  const b = plot.building;
  const budget = state.teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  const price = housePrice(state, plot);
  const head = (
    <View style={styles.sheetHead}>
      <Text style={styles.h}>{b ? buildingName(b.type, Math.max(1, b.level)) : plot.owned ? "Empty plot" : "Houses"}</Text>
      <TouchableOpacity onPress={onClose}><Ionicons name="close" size={18} color={theme.colors.textTertiary} /></TouchableOpacity>
    </View>
  );
  if (!plot.owned) {
    return (
      <View>
        {head}
        <Text style={styles.lead}>{priceReason(state, plot)} Buy them out and the plot is yours to build on.</Text>
        <TouchableOpacity style={[styles.go, budget < price && styles.goOff]} disabled={budget < price} onPress={() => dispatch({ type: "BUY_PLOT", payload: { plotId: plot.id } })} testID="buy-plot">
          <Ionicons name="home" size={15} color="#FFFFFF" />
          <Text style={styles.goText}>Buy the houses · {formatMoney(price)}</Text>
        </TouchableOpacity>
        {budget < price ? <Text style={[styles.short, { marginTop: 6, textAlign: "center" }]}>Can't afford it yet: {formatMoney(price - budget)} short</Text> : null}
      </View>
    );
  }
  if (!b) {
    const options = Object.entries(BUILDINGS).filter(([t]) => !canBuild(state.ground, plot.id, t));
    return (
      <View>
        {head}
        <Text style={styles.lead}>What should go here? Every job goes to a builder for quotes.</Text>
        {options.map(([t, d]) => (
          <TouchableOpacity key={t} style={styles.rowItem} onPress={() => onBuild(t)} testID={`plot-build-${t}`}>
            <Ionicons name={d.icon || "cube"} size={16} color={d.color || "#888"} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowText} numberOfLines={1}>{d.name}</Text>
              <Text style={styles.rowDesc} numberOfLines={2}>{d.desc}</Text>
            </View>
            <Text style={[styles.rowCost, buildCost(t) > budget && { color: theme.colors.error }]}>{formatMoney(buildCost(t))}</Text>
            <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} />
          </TouchableOpacity>
        ))}
      </View>
    );
  }
  const def = BUILDINGS[b.type];
  const nextCost = upgradeCost(b.type, b.level);
  const job = jobOn(state, { plotId: plot.id });
  return (
    <View>
      {head}
      <Text style={styles.lead}>{def.desc}</Text>
      <View style={styles.kv}>
        <Text style={styles.kvK}>Level</Text>
        <Text style={styles.kvV}>{b.level} of {def.maxLevel}</Text>
      </View>
      {b.level > 0 && (
        <View style={styles.kv}>
          <Text style={styles.kvK}>Now</Text>
          <Text style={styles.kvV}>{def.describe(b.level)}</Text>
        </View>
      )}
      <View style={styles.kv}>
        <Text style={styles.kvK}>Upkeep</Text>
        <Text style={styles.kvV}>{formatMoney(upkeepOf(b.type, Math.max(1, b.level)))}/wk</Text>
      </View>
      {b.work ? (
        <View style={styles.workBox}>
          <Ionicons name="construct" size={14} color={theme.colors.warning} />
          <Text style={styles.workText}>{job ? `${job.builderName}: ${stageOf(job.progress)}, ${Math.round(job.progress * 100)}% built, ~${weeksLeft(job)} wks to go${job.status === "stalled" ? " — stopped, a payment is due" : job.status === "halted" ? " — the crew left; pay what's owed to resume (Works)" : ""}` : `Being built: ${b.work.weeksLeft} wk${b.work.weeksLeft > 1 ? "s" : ""} to go`}</Text>
        </View>
      ) : Number.isFinite(nextCost) ? (
        <>
          <View style={styles.kv}>
            <Text style={styles.kvK}>Next</Text>
            <Text style={styles.kvV}>{buildingName(b.type, b.level + 1)}: {def.describe(b.level + 1)}</Text>
          </View>
          <TouchableOpacity style={styles.go} onPress={onUpgrade} testID="plot-upgrade">
            <Ionicons name="arrow-up-circle" size={15} color="#FFFFFF" />
            <Text style={styles.goText}>Get quotes to upgrade · {formatMoney(nextCost)}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <Text style={styles.muted}>Fully upgraded.</Text>
      )}
      {!b.work && (
        <TouchableOpacity
          style={styles.danger}
          onPress={() => Alert.alert(`Knock down ${def.name}?`, "You'll get a quarter of the build cost back for the materials.", [{ text: "Cancel", style: "cancel" }, { text: "Knock it down", style: "destructive", onPress: () => dispatch({ type: "DEMOLISH_BUILDING", payload: { plotId: plot.id } }) }])}
        >
          <Text style={styles.dangerText}>Knock down</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Stands, corners and stadium-wide options
// ─────────────────────────────────────────────────────────────────────────────

function StandsPanel({ state, sandbox, dispatch, selectedCorner, quote, onCornerQuote, onCancelQuote, onStartCorner, onEdit, standNames, onWhole }) {
  const [renaming, setRenaming] = useState(false);
  const budget = state.teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  const option = (key, list, label, costOf, meta) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      {list.map((o) => {
        const on = state.stadium?.[key] === o.id;
        const c = costOf(o);
        return (
          <TouchableOpacity
            key={o.id}
            style={[styles.rowItem, on && styles.rowItemOn, !on && budget < c && styles.rowOff]}
            disabled={on || budget < c}
            onPress={() => Alert.alert(`${label}: ${o.name}?`, c ? `Cost ${formatMoney(c)}` : "No cost.", [{ text: "Cancel", style: "cancel" }, { text: "Confirm", onPress: () => dispatch({ type: "SET_STADIUM_OPTION", payload: { option: key, value: o.id } }) }])}
          >
            <Text style={[styles.rowText, on && { color: theme.colors.accent }]}>{o.name}</Text>
            <Text style={styles.rowMeta}>{meta(o)}{!on && budget < c ? <Text style={styles.short}>{`\nCan't afford: ${formatMoney(c - budget)} short`}</Text> : null}</Text>
            <Text style={styles.rowCost}>{on ? "In place" : c ? formatMoney(c) : "Free"}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
  if (quote) {
    const on = !state.stadium.corners?.[quote.corner];
    const lightNote = cornerFloodlightNote(state.stadium, quote.corner, on);
    return (
      <View>
        <Text style={styles.h}>{CORNER_NAMES[quote.corner]}: {on ? "fill it in" : "clear it"}</Text>
        <Text style={styles.lead}>{on ? `About ${cornerSeats(state.stadium, quote.corner).toLocaleString()} more places joining ${CORNER_STANDS[quote.corner].map((k) => STAND_DEFS[k].name).join(" and ")}.` : "Take the corner back down to open ground."}</Text>
        {lightNote && (
          <View style={styles.floodNote} testID="corner-flood-note">
            <Ionicons name="flash" size={14} color={theme.colors.warning} />
            <Text style={styles.floodNoteText}>{lightNote}</Text>
          </View>
        )}
        <QuotePicker state={state} job={{ cost: on ? cornerCost(state.stadium, quote.corner) : 200_000, weeks: on ? 8 : 2 }} sandbox={sandbox} onCancel={onCancelQuote} onStart={onStartCorner} />
      </View>
    );
  }
  return (
    <View>
      <Text style={styles.lead}>Tap a stand on the map (or below) to redesign it: type, tiers, rows, roof, outside, seats and extras.</Text>
      <TouchableOpacity style={[styles.card, { borderColor: theme.colors.accent }]} onPress={onWhole} testID="ground-styles-open">
        <Ionicons name="color-wand" size={20} color={theme.colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Style the whole ground</Text>
          <Text style={styles.cardDesc}>From a parish field to a glowing lantern: one look for all four stands.</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      {STAND_KEYS.map((k) => {
        const st = normalizeStand(state.stadium?.stands?.[k]);
        const job = jobOn(state, { standKey: k });
        return (
          <TouchableOpacity key={k} style={styles.card} onPress={() => onEdit(k)} testID={`stand-${k}`}>
            <View style={[styles.swatchBig, { backgroundColor: st.seatColor }]}>
              <View style={[styles.swatchHalf, { backgroundColor: st.seatColor2 }]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{standNames?.[k] || STAND_DEFS[k].name}</Text>
              <Text style={styles.cardDesc}>
                {(st.seats || 0).toLocaleString()} places · {getStandType(st.type).name} · {st.tiers} tier{st.tiers > 1 ? "s" : ""} · {st.roof === "none" ? "open" : `${getRoof(st.roof).name.toLowerCase()} (${getRoofStyle(st.roofStyle).name.toLowerCase()})`}
              </Text>
              {job && <Text style={[styles.cardMeta, { color: theme.colors.warning }]}>{job.builderName} on site · {Math.round(job.progress * 100)}% · {st.works?.closed ? `${Math.round(st.works.closed * 100)}% closed` : "open"}</Text>}
            </View>
            <Ionicons name="create-outline" size={18} color={theme.colors.textTertiary} />
          </TouchableOpacity>
        );
      })}
      <Text style={styles.label}>Corners</Text>
      {CORNER_KEYS.map((ck) => {
        const on = !!state.stadium?.corners?.[ck];
        const job = jobOn(state, { corner: ck });
        const why = on ? null : cornerBlock(state.stadium, ck);
        return (
          <View key={ck} style={[styles.rowItem, selectedCorner === ck && styles.rowItemOn]}>
            <Ionicons name={on ? "square" : "square-outline"} size={16} color={on ? theme.colors.accent : theme.colors.textTertiary} />
            <Text style={styles.rowText}>{CORNER_NAMES[ck]}</Text>
            <Text style={styles.rowMeta}>{why ? why : on ? `${cornerSeats(state.stadium, ck).toLocaleString()} places` : job ? "Being built" : floodlightPylons(state.stadium).standing.includes(ck) ? "Open · pylon" : "Open"}</Text>
            <TouchableOpacity disabled={!!job || !!why} style={[styles.smallBtn, (job || why) && { opacity: 0.4 }]} onPress={() => onCornerQuote(ck)}>
              <Text style={styles.smallBtnText}>{on ? "Clear" : `Fill ${formatMoney(cornerCost(state.stadium, ck))}`}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
      {option("floodlights", FLOODLIGHT_OPTIONS, "Floodlights", (o) => o.cost, (o) => {
        // Pylons stand in the corners: count the ones a corner stand hasn't replaced
        const all = pylonCorners(o.lux);
        const up = all.filter((ck) => !state.stadium?.corners?.[ck]).length;
        return `${o.lux.toLocaleString()} lux · ${up < all.length ? `${up} of ${all.length}` : all.length} pylons`;
      })}
      {floodlightPylons(state.stadium).removed.length > 0 && (
        <View style={styles.floodNote} testID="pylons-removed-note">
          <Ionicons name="flash" size={14} color={theme.colors.warning} />
          <Text style={styles.floodNoteText}>
            Corner stands replaced the {floodlightPylons(state.stadium).removed.map((ck) => CORNER_LABELS[ck]).join(" and ")} pylon{floodlightPylons(state.stadium).removed.length > 1 ? "s" : ""}, so the lights grade lower. Roof floodlights (a stand extra) shine like Elite LED: each lit stand adds a quarter of Elite LED.
          </Text>
        </View>
      )}
      {option("seatTier", SEAT_TIERS, "Seat comfort", (o) => getStadiumCapacity(state.stadium) * o.costPerSeat, (o) => `Comfort ${o.comfort}/4`)}
      <Text style={styles.label}>Stadium name</Text>
      {/* The field opens in a card at the top of the screen so the keyboard never hides it */}
      <TouchableOpacity style={styles.nameRow} onPress={() => setRenaming(true)} testID="stadium-rename">
        <View style={[styles.input, { justifyContent: "center" }]}>
          <Text style={{ color: theme.colors.textPrimary, fontSize: 13 }} numberOfLines={1}>{state.stadium?.name || stadiumDisplayName(state)}</Text>
        </View>
        <View style={styles.smallBtn}>
          <Text style={styles.smallBtnText}>Rename</Text>
        </View>
      </TouchableOpacity>
      <NameModal
        visible={renaming}
        title="Rename the stadium"
        initial={state.stadium?.name || ""}
        placeholder={stadiumDisplayName(state)}
        maxLength={40}
        note="Leave it blank to go back to the default name."
        onPrimary={(name) => {
          dispatch({ type: "SET_STADIUM_NAME", payload: { name } });
          setRenaming(false);
        }}
        onClose={() => setRenaming(false)}
      />
      {(state.sponsors || []).some((s) => s.slot === "stadiumNaming") && <Text style={styles.muted}>A naming-rights sponsor's name is shown while their deal runs.</Text>}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Works, grading, pitch
// ─────────────────────────────────────────────────────────────────────────────

function WorksPanel({ state, dispatch }) {
  // Work still going, stopped for money, or left by the crew (the site stays as
  // it is) is listed; finished and called-off jobs drop off — the mailbox and
  // finance ledger keep the record.
  const list = activeContracts(state).reverse();
  const budget = state.teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  if (!list.length) return <Text style={styles.lead}>No building work on. Every job you start goes to a builder: deposit now, the rest at "frame up" and on completion.</Text>;
  return (
    <View>
      {list.map((c) => {
        const live = c.status === "active" || c.status === "stalled" || c.status === "halted";
        const halted = c.status === "halted";
        const owed = owedOn(c);
        const paid = PAYMENT_PLAN.reduce((s, p, i) => s + (c.paid[i] ? Math.round(c.price * p.pct) : 0), 0);
        return (
          <View key={c.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <View style={styles.sheetHead}>
                <Text style={styles.cardTitle}>{c.label}</Text>
                <Text style={[styles.badge, { color: c.status === "stalled" || halted ? theme.colors.error : c.status === "done" ? theme.colors.success : c.status === "active" ? theme.colors.sky : theme.colors.textTertiary }]}>
                  {c.status === "stalled" ? "WORK STOPPED" : halted ? "CREW GONE" : c.status.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.cardDesc}>{c.builderName} · {formatMoney(c.price)} · paid {formatMoney(paid)}</Text>
              <View style={styles.progress}>
                <View style={[styles.progressFill, { width: `${Math.round(c.progress * 100)}%`, backgroundColor: c.status === "stalled" || halted ? theme.colors.error : theme.colors.success }]} />
              </View>
              <Text style={styles.cardMeta}>
                {halted
                  ? `${stageOf(c.progress)} · ${Math.round(c.progress * 100)}% built · the crew left. The site stays as it is; they'll come back for the ${formatMoney(owed)} still owed, paid up front`
                  : live
                    ? `${stageOf(c.progress)} · ${Math.round(c.progress * 100)}% built · about ${weeksLeft(c)} weeks to go`
                    : c.status === "done"
                      ? "Finished"
                      : "Called off"}
                {c.status === "stalled" ? ` · ${formatMoney(c.owed)} due — taken as soon as the bank can cover it. The crew walks off in ${crewWeeksLeft(c)} week${crewWeeksLeft(c) === 1 ? "" : "s"}` : ""}
              </Text>
              {halted && (
                <TouchableOpacity
                  testID={`works-resume-${c.id}`}
                  disabled={budget < owed}
                  style={[styles.go, budget < owed && { opacity: 0.45 }]}
                  onPress={() => Alert.alert(`Bring ${c.builderName} back?`, `You pay the ${formatMoney(owed)} still owed on the job now, up front. They need two weeks to set up, then carry on from ${Math.round(c.progress * 100)}%.`, [{ text: "Not now", style: "cancel" }, { text: `Pay ${formatMoney(owed)}`, onPress: () => dispatch({ type: "RESUME_CONTRACT", payload: { id: c.id } }) }])}
                >
                  <Text style={styles.goText}>{budget < owed ? `Needs ${formatMoney(owed)} (${formatMoney(owed - budget)} short)` : `Pay ${formatMoney(owed)} and resume`}</Text>
                </TouchableOpacity>
              )}
              {live && (
                <TouchableOpacity
                  style={[styles.danger, { marginTop: 8 }]}
                  onPress={() => Alert.alert(`Call off ${c.label.toLowerCase()}?`, "What you've paid so far is gone, and anything half-built comes down.", [{ text: "Keep going", style: "cancel" }, { text: "Call it off", style: "destructive", onPress: () => dispatch({ type: "CANCEL_CONTRACT", payload: { id: c.id } }) }])}
                >
                  <Text style={styles.dangerText}>Call it off</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function GradingPanel({ state }) {
  const g = useMemo(() => gradingStatus(state), [state]);
  const stats = g.stats;
  const block = (title, gs) => (
    <View style={styles.card}>
      <View style={{ flex: 1 }}>
        <View style={styles.sheetHead}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={[styles.badge, { color: gs.ok ? theme.colors.success : theme.colors.error }]}>{gs.ok ? "WOULD PASS" : `${gs.short} SHORT`}</Text>
        </View>
        {gs.checks.map((c) => (
          <View key={c.key}>
            <View style={styles.checkRow}>
              <Ionicons name={c.ok ? "checkmark-circle" : "close-circle"} size={14} color={c.ok ? theme.colors.success : theme.colors.error} />
              <Text style={styles.checkLabel}>{c.label}</Text>
              <Text style={[styles.checkVal, !c.ok && { color: theme.colors.error }]}>
                {c.kind === "number" ? `${Math.round(c.have).toLocaleString()} / ${Math.round(c.need).toLocaleString()}` : `${c.have}${c.ok ? "" : ` → ${c.need}`}`}
              </Text>
            </View>
            {!!c.note && <Text style={styles.checkNote}>{c.note}</Text>}
          </View>
        ))}
      </View>
    </View>
  );
  return (
    <View>
      <Text style={styles.lead}>
        The inspector comes in week {g.inspectionWeek}. Building work due to finish by the end of the season counts.
        {g.result ? ` This season: ${g.result.passedUp === false ? "the ground FAILED for promotion" : g.result.passedUp ? "the ground PASSED for promotion" : "inspected"}${g.result.passedStay === false ? ", and fell short of this league's own grading" : ""}.` : ""}
      </Text>
      {g.up && block(`To go up to ${g.up.name}`, g.up)}
      {block(`To stay in ${g.stay.name}`, g.stay)}
      <Text style={styles.label}>Every level</Text>
      {[3, 2, 1].map((lv) => {
        const checks = gradingChecks(stats, lv);
        const short = checks.filter((c) => !c.ok).length;
        return (
          <View key={lv} style={styles.rowItem}>
            <Ionicons name={short ? "ellipse-outline" : "checkmark-circle"} size={15} color={short ? theme.colors.textTertiary : theme.colors.success} />
            <Text style={styles.rowText}>{lv === 1 ? "Top flight" : lv === 2 ? "Second tier" : "Third tier"}</Text>
            <Text style={styles.rowMeta}>{GRADING[lv].capacity.toLocaleString()} capacity{GRADING[lv].allSeater ? " · all-seater" : ""}</Text>
            <Text style={[styles.rowCost, { color: short ? theme.colors.warning : theme.colors.success }]}>{short ? `${short} short` : "Met"}</Text>
          </View>
        );
      })}
    </View>
  );
}

function PitchPanel({ state, dispatch, width }) {
  const c = state.pitch?.condition ?? 60;
  const lab = pitchLabel(c);
  const m = pitchModel(state);
  const budget = state.teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  const hist = (state.pitch?.history || []).filter((h) => h.season === state.currentSeason).map((h) => ({ label: `W${h.week}`, value: h.c }));
  return (
    <View>
      <View style={styles.pitchHead}>
        <Text style={[styles.pitchBig, { color: lab.color }]}>{Math.round(c)}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: lab.color }]}>{lab.label}</Text>
          <Text style={styles.cardDesc}>{groundsmanSentence(state)}</Text>
        </View>
      </View>
      <Text style={styles.muted}>A better pitch makes home games count for more; a poor one levels things out and turns ankles. Matches, rain and events wear it down. Set the pitch budget in the Club Office.</Text>
      {hist.length > 1 && <LineChart points={hist} width={width} height={140} min={100} max={0} ticks={[25, 50, 75, 100]} color={lab.color} />}
      <Text style={styles.label}>Kit (raises the best it can be: {m.ceiling})</Text>
      {PITCH_KIT.map((k) => {
        const own = !!state.pitch?.kit?.[k.id];
        const price = kitPrice(state, k.id);
        return (
          <View key={k.id} style={styles.rowItem}>
            <Ionicons name={k.icon} size={15} color={own ? theme.colors.success : theme.colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowText}>{k.name}</Text>
              <Text style={styles.rowMeta}>{k.desc}</Text>
              {!own && budget < price ? <Text style={styles.short}>Can't afford: {formatMoney(price - budget)} short</Text> : null}
            </View>
            {own ? <Text style={[styles.rowCost, { color: theme.colors.success }]}>Owned</Text> : (
              <TouchableOpacity style={[styles.smallBtn, budget < price && { opacity: 0.4 }]} disabled={budget < price} onPress={() => dispatch({ type: "BUY_PITCH_KIT", payload: { kit: k.id } })}>
                <Text style={styles.smallBtnText}>{formatMoney(price)}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
      <Text style={styles.label}>Surface</Text>
      {PITCH_OPTIONS.map((o) => {
        const on = (state.stadium?.pitch || "natural") === o.id;
        return (
          <TouchableOpacity key={o.id} style={[styles.rowItem, on && styles.rowItemOn, !on && budget < o.cost && styles.rowOff]} disabled={on || budget < o.cost} onPress={() => Alert.alert(`Relay the pitch as ${o.name}?`, o.cost ? `Cost ${formatMoney(o.cost)}` : "No cost.", [{ text: "Cancel", style: "cancel" }, { text: "Relay it", onPress: () => dispatch({ type: "SET_STADIUM_OPTION", payload: { option: "pitch", value: o.id } }) }])}>
            <Text style={[styles.rowText, on && { color: theme.colors.accent }]}>{o.name}</Text>
            <Text style={styles.rowMeta}>Quality {o.quality}/4{!on && budget < o.cost ? <Text style={styles.short}>{`\nCan't afford: ${formatMoney(o.cost - budget)} short`}</Text> : null}</Text>
            <Text style={styles.rowCost}>{on ? "Laid" : o.cost ? formatMoney(o.cost) : "Free"}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  budget: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.alpha(theme.colors.success, 0.12), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(theme.colors.success, 0.5) },
  budgetText: { fontSize: 12, fontWeight: "900", color: theme.colors.success },
  meter: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 12, marginVertical: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  meterLabel: { fontSize: 9, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, width: 66 },
  meterBars: { flexDirection: "row", gap: 2 },
  meterSeg: { width: 14, height: 8, borderRadius: 2 },
  meterText: { flex: 1, fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
  tools: { position: "absolute", top: 8, left: 8, flexDirection: "row", flexWrap: "wrap", gap: 5, right: 50 },
  tool: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(17,17,17,0.72)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  toolOn: { backgroundColor: theme.colors.accent },
  toolText: { fontSize: 10, fontWeight: "800", color: "#FFFFFF" },
  placing: { position: "absolute", left: 8, right: 52, bottom: 48, flexDirection: "row", alignItems: "center", gap: 6, padding: 8, borderRadius: 10, backgroundColor: theme.colors.gold },
  placingText: { flex: 1, fontSize: 11, fontWeight: "800", color: "#111111" },
  sandboxBar: { marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: theme.colors.violetSoft, gap: 6 },
  sandboxHead: { flexDirection: "row", gap: 8, alignItems: "center" },
  sandboxText: { flex: 1, fontSize: 12, color: theme.colors.violet, fontWeight: "900" },
  sandboxSub: { fontSize: 11, fontWeight: "700" },
  sandboxNote: { fontSize: 11, color: theme.colors.violet, fontWeight: "600", opacity: 0.85 },
  sandboxBill: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.colors.cardBackground },
  sandboxBillText: { flex: 1, fontSize: 12, fontWeight: "900", color: theme.colors.violet },
  sandboxBtns: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sbBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.violet },
  sbBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.violet },
  designsHint: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.violetSoft },
  designsHintText: { flex: 1, fontSize: 11, fontWeight: "800", color: theme.colors.violet },
  modalBack: { flex: 1, alignItems: "center", justifyContent: "flex-start", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 16 },
  nameCard: { width: "100%", maxWidth: 480, padding: 16, borderRadius: 16, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  nameBtns: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 10 },
  ghostBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  ghostBtnText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  smallBtnSolid: { backgroundColor: theme.colors.accent },
  statsRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, marginTop: 10 },
  stat: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.cardBackground },
  statVal: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  statLabel: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary },
  panelTabs: { flexDirection: "row", gap: 5, paddingHorizontal: 12, marginTop: 12 },
  panelTab: { flexGrow: 1, flexShrink: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  panelTabOn: { backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  panelTabText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  panelTabTextOn: { color: theme.colors.accent },
  panel: { padding: 12, maxWidth: 860, width: "100%", alignSelf: "center" },
  lead: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17, marginBottom: 10 },
  h: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 4 },
  label: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 6 },
  muted: { fontSize: 11, color: theme.colors.textTertiary, marginVertical: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  chipOn: { backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  card: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, marginBottom: 6 },
  cardOn: { borderColor: theme.colors.gold },
  cardTitle: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  cardDesc: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardMeta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 3 },
  cardCost: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  swatchBig: { width: 30, height: 30, borderRadius: 8, overflow: "hidden", justifyContent: "flex-end" },
  swatchHalf: { height: 10 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  kv: { flexDirection: "row", gap: 10, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  kvK: { width: 60, fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary },
  kvV: { flex: 1, fontSize: 12, color: theme.colors.textPrimary },
  workBox: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: theme.colors.amberSoft },
  workText: { flex: 1, fontSize: 11, fontWeight: "700", color: theme.colors.warning },
  go: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 999, backgroundColor: theme.colors.accent, marginTop: 12 },
  goOff: { opacity: 0.4 },
  goText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  err: { fontSize: 11, fontWeight: "800", color: theme.colors.error, marginTop: 6 },
  danger: { alignSelf: "flex-start", marginTop: 12, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.colors.roseSoft },
  dangerText: { fontSize: 11, fontWeight: "800", color: theme.colors.error },
  rowItem: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.colors.cardBackground, marginBottom: 5 },
  rowItemOn: { borderWidth: 1, borderColor: theme.colors.accent },
  rowText: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary, flexShrink: 1 },
  rowMeta: { flex: 1, fontSize: 10, color: theme.colors.textTertiary },
  rowOff: { opacity: 0.7 },
  short: { fontSize: 10, fontWeight: "800", color: theme.colors.warning },
  rowDesc: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 1 },
  rowCost: { fontSize: 11, fontWeight: "900", color: theme.colors.textSecondary },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  smallBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  badge: { fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  progress: { height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, marginTop: 8, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
  checkLabel: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  checkVal: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  checkNote: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 15, marginLeft: 20, marginBottom: 3 },
  floodNote: { flexDirection: "row", alignItems: "flex-start", gap: 6, padding: 8, marginBottom: 10, borderRadius: 8, backgroundColor: theme.colors.surfaceTertiary },
  floodNoteText: { flex: 1, fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary },
  nameRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, color: theme.colors.textPrimary, fontSize: 13 },
  pitchHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  pitchBig: { fontSize: 40, fontWeight: "900" },
});
