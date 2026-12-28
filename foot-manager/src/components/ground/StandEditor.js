/**
 * StandEditor — design a stand (Local Hero's stand editor): pick a style,
 * then the type, tiers and rows, the roof, the outside, the seats and the
 * extras. The preview looks at whatever the open tab is about. The
 * preview and the footer update live: places, cover and seats before →
 * after, the price, the weeks, and what the grading inspector will make of
 * it. "Get quotes" hands the design to three builders.
 */
import React, { useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../../utils/orientation";
import { useScreenSize } from "../../utils/useScreenSize";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../../styles/theme";
import { ColorPicker } from "../crest/EditorUI";
import { PALETTE } from "../../utils/crest";
import { formatMoney } from "../../utils/clubSystems";
import {
  STAND_DEFS, STAND_KEYS, STAND_TYPES, STAND_ROOFS, ROOF_STYLES, ROOF_COLORS, WALL_MATERIALS, SEAT_PATTERNS, STAND_EXTRAS, EXTRA_GROUPS, STAND_PRESETS,
  ROOF_SHAPES, ROOF_COVERINGS, BACK_SHAPES, OUTER_SKINS, ENTRANCES, ACCESS_WAYS, LOWER_WALLS, MAX_CURVE, STAND_LENGTHS, stylePartBlock, partCost, fitStand, cornersOn, getWall,
  normalizeStand, applyPreset, quoteStand, getStandType, recomputeStadium, tierPlaces, roofStyleBlock, extraBlock,
} from "../../utils/groundBuilder";
import { gradingStatus } from "../../utils/grading";
import { jobOn } from "../../utils/construction";
import GroundMap from "./GroundMap";
import { ground3DReady } from "./Ground3D";
import { standFocus, PREVIEW_ROT } from "./scene";
import QuotePicker from "./QuotePicker";

const TABS = ["Style", "Stand", "Roof", "Outside", "Seats", "Extras"];

/** Where the 3D preview's camera goes for a tab: metres and radians (world3d/groundView.js). */
const OUT = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
export function previewView(standKey, tab) {
  const [ox, oz] = OUT[standKey] || OUT.north, side = Math.abs(oz) > 0;
  const outward = Math.atan2(oz, ox), inward = outward + Math.PI;
  const at = (d) => ({ x: ox * d, z: oz * d }), near = side ? 48 : 66;
  if (tab === "Outside") return { ...at(near + 14), az: outward - 0.5, el: 0.2, dist: side ? 175 : 150 };
  if (tab === "Roof") return { ...at(near + 4), az: inward + 0.5, el: 0.62, dist: side ? 200 : 170 };
  if (tab === "Seats") return { ...at(near), az: inward + 0.12, el: 0.4, dist: side ? 135 : 115 };
  if (tab === "Extras") return { ...at(near), az: inward - 0.4, el: 0.36, dist: side ? 165 : 140 };
  return { ...at(near), az: inward + 0.42, el: 0.42, dist: side ? 190 : 165 };
}
const SEAT_SWATCHES = ["#C8102E", "#132257", "#FFFFFF", "#0057B8", "#FFC94A", "#00A651", "#6CABDD", "#7A263A", "#EF0107", "#111111", "#8E8E93", "#FF7A00"];

const n = (v) => Math.round(v).toLocaleString();

export default function StandEditor({ visible, standKey, state, sandbox, onClose, onBuild, onRepaint, onRoofAll, teamColors, standName, crest, clubName }) {
  const insets = useSafeAreaInsets();
  // A phone on its side: the preview sits beside the tabs and options (stacked, it would leave them ~70px)
  const { width: winW, height: winH, compact, side, edge } = useScreenSize();
  const [tab, setTab] = useState("Style");
  const [quoting, setQuoting] = useState(false);
  const [night, setNight] = useState(false);
  const [crowd, setCrowd] = useState(false);
  const base = useMemo(() => normalizeStand(state.stadium?.stands?.[standKey]), [state.stadium, standKey]);
  const [draft, setDraft] = useState(base);
  const [lastKey, setLastKey] = useState(standKey);
  if (lastKey !== standKey) {
    setLastKey(standKey);
    setDraft(base);
    setQuoting(false);
  }
  const def = STAND_DEFS[standKey] || STAND_DEFS.north;
  const type = getStandType(draft.type);
  const q = useMemo(() => quoteStand(state.stadium, standKey, draft), [state.stadium, standKey, draft]);
  const draftStadium = useMemo(() => recomputeStadium({ ...state.stadium, stands: { ...state.stadium.stands, [standKey]: { ...q.draft, works: null } } }), [state.stadium, standKey, q.draft]);
  const gNow = useMemo(() => gradingStatus(state, { projected: false }), [state]);
  const gNext = useMemo(() => gradingStatus({ ...state, stadium: draftStadium }, { projected: false }), [state, draftStadium]);
  const busy = jobOn(state, { standKey });
  // The preview looks at the stand being changed from across the pitch, so
  // what goes on its seats (crest, name, sections) and in front of it is in view.
  const boardColors = useMemo(() => (state.sponsors || []).filter((s) => s.slot?.startsWith("board_")).map((s) => s.color).filter(Boolean), [state.sponsors]);
  const focus = useMemo(() => standFocus(standKey), [standKey]);
  const view = useMemo(() => previewView(standKey, tab), [standKey, tab]);
  const joined = cornersOn(state.stadium, standKey);
  const target = gNext.up || gNext.stay;
  const targetNow = gNow.up || gNow.stay;

  const set = (patch) => {
    setQuoting(false);
    setDraft((d) => fitStand({ ...d, ...patch }));
  };
  const setRows = (t, v) => {
    const rows = [...draft.rows];
    rows[t] = Math.max(type.minRows, Math.min(type.maxRows, v));
    set({ rows });
  };
  const setTiers = (t) => {
    const tiers = Math.max(1, Math.min(type.maxTiers, t));
    const rows = [...draft.rows];
    for (let i = 0; i < tiers; i++) if (!rows[i]) rows[i] = Math.max(type.minRows, 8);
    set({ tiers, rows: rows.slice(0, tiers) });
  };
  const setType = (id) => {
    const ty = getStandType(id);
    const tiers = Math.min(draft.tiers || 1, ty.maxTiers);
    const rows = draft.rows.slice(0, tiers).map((r) => Math.max(ty.minRows, Math.min(ty.maxRows, r)));
    set({ type: id, tiers, rows, roof: id === "rail" ? "none" : draft.roof });
  };
  // A row of choices for one part of the look, each with its price; what can't go on says why
  const partChips = (field, list) => (
    <>
      <View style={styles.chips}>
        {list.map((x) => {
          const on = (draft[field] || list[0].id) === x.id, why = on ? null : stylePartBlock(draft, field, x.id), was = (base[field] || list[0].id) === x.id;
          return (
            <TouchableOpacity key={x.id} disabled={!!why} style={[styles.chip, on && styles.chipOn, why && styles.chipOff]} onPress={() => set({ [field]: x.id })} testID={`stand-${field}-${x.id}`}>
              <View>
                <Text style={[styles.chipText, on && styles.chipTextOn, why && { color: theme.colors.textTertiary }]}>{x.name}{x.cost && !was ? ` ${formatMoney(partCost(x, q.placesAfter))}` : ""}</Text>
                {why ? <Text style={styles.chipWhy}>{why}</Text> : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.hint}>{(list.find((x) => x.id === draft[field]) || list[0]).desc}</Text>
    </>
  );
  const extraCard = ([id, e]) => {
    const on = !!draft.extras?.[id];
    const blocked = extraBlock(draft, id, state.stadium, standKey);
    return (
      <TouchableOpacity key={id} disabled={!!blocked} style={[styles.card, on && styles.cardOn, blocked && { opacity: 0.5 }]} onPress={() => set({ extras: { ...draft.extras, [id]: !on, ...(id === "boards" && !on ? { ledBoards: false } : {}), ...(id === "ledBoards" && !on ? { boards: false } : {}) } })} testID={`extra-${id}`}>
        <Ionicons name={e.icon} size={18} color={on ? theme.colors.accent : theme.colors.textSecondary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{e.name}</Text>
          <Text style={styles.cardDesc}>{e.desc}</Text>
          {blocked ? <Text style={styles.why}>Can't add: {blocked}</Text> : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.cardCost}>{formatMoney(e.cost)}</Text>
          <Ionicons name={on ? "checkbox" : "square-outline"} size={18} color={on ? theme.colors.accent : theme.colors.textTertiary} />
        </View>
      </TouchableOpacity>
    );
  };
  const check = (label, before, after, need) => {
    const ok = after >= need;
    return (
      <View key={label} style={styles.gradeRow}>
        <Ionicons name={ok ? "checkmark-circle" : "close-circle"} size={13} color={ok ? theme.colors.success : theme.colors.error} />
        <Text style={styles.gradeText}>
          {label} {n(before)} → <Text style={{ color: after > before ? theme.colors.success : after < before ? theme.colors.warning : theme.colors.textPrimary, fontWeight: "900" }}>{n(after)}</Text>, needs {n(need)}
        </Text>
      </View>
    );
  };
  const stat = (k) => target.checks.find((c) => c.key === k);
  const statNow = (k) => targetNow.checks.find((c) => c.key === k);

  // The panel's parts: one tall panel in portrait; on a phone on its side a slim
  // bar, with the notes and the builders' quotes in the options column
  const quotes = (
    <QuotePicker
      state={state}
      job={{ cost: q.cost, weeks: q.weeks }}
      sandbox={sandbox}
      onCancel={() => setQuoting(false)}
      onStart={(builder) => {
        onBuild(standKey, q.draft, builder);
        setQuoting(false);
      }}
    />
  );
  const totals = (
    <View style={[styles.footTop, compact && styles.footTopSide]}>
      <View style={compact ? styles.footStatSide : styles.footStat}>
        <Text style={styles.footLabel}>PLACES</Text>
        <Text style={styles.footVal}>{n(q.placesAfter)}</Text>
        <Text style={[styles.footDelta, { color: q.placesAfter >= q.placesBefore ? theme.colors.success : theme.colors.warning }]}>{q.placesAfter - q.placesBefore >= 0 ? "+" : ""}{n(q.placesAfter - q.placesBefore)}</Text>
      </View>
      <View style={compact ? styles.footStatSide : styles.footStat}>
        <Text style={styles.footLabel}>COST</Text>
        <Text style={styles.footVal}>{formatMoney(q.cost)}</Text>
        <Text style={styles.footDelta}>{q.weeks ? `${q.weeks} wk${q.weeks > 1 ? "s" : ""}` : "—"}</Text>
      </View>
      <View style={compact ? styles.footStatSide : styles.footStat}>
        <Text style={styles.footLabel}>UNDER COVER</Text>
        <Text style={styles.footVal}>{n(q.coverAfter)}</Text>
        <Text style={[styles.footDelta, { color: q.coverAfter >= q.coverBefore ? theme.colors.success : theme.colors.warning }]}>{q.coverAfter - q.coverBefore >= 0 ? "+" : ""}{n(q.coverAfter - q.coverBefore)}</Text>
      </View>
    </View>
  );
  const notes = (
    <>
      {target && (
        <View style={styles.gradeBox}>
          <Text style={styles.gradeHead}>{gNext.up ? `To go up to ${gNext.up.name}` : `To stay in ${gNext.stay.name}`}</Text>
          {stat("capacity") && check("Capacity", statNow("capacity").have, stat("capacity").have, stat("capacity").need)}
          {stat("covered") && check("Under cover", statNow("covered").have, stat("covered").have, stat("covered").need)}
          {stat("seated") && check(stat("seated").label, statNow("seated").have, stat("seated").have, stat("seated").need)}
        </View>
      )}
      {q.cosmeticOnly && <Text style={styles.hint}>Colours and seat patterns are free and done on the spot{busy ? " — the builders will work to the new colours" : ""}.</Text>}
      {q.closed > 0 && <Text style={styles.hint}>{q.closed >= 1 ? "The whole stand closes" : q.closed >= 0.5 ? "Half the stand closes" : "A few rows close"} while the builders are in — smaller crowds until it's done.</Text>}
    </>
  );
  const errors = q.errors.map((e) => <Text key={e} style={styles.err}>{e}</Text>);
  const action = q.cosmeticOnly ? (
    <TouchableOpacity
      style={[styles.go, q.errors.length && styles.goOff]}
      disabled={!!q.errors.length}
      onPress={() => (onRepaint ? onRepaint(standKey, q.draft) : onBuild(standKey, q.draft, null))}
      testID="stand-repaint"
    >
      <Ionicons name="color-palette" size={15} color="#FFFFFF" />
      <Text style={styles.goText}>Apply now · free</Text>
    </TouchableOpacity>
  ) : (
    <TouchableOpacity
      style={[styles.go, (!q.changes.length || q.errors.length || busy) && styles.goOff]}
      disabled={!q.changes.length || !!q.errors.length || !!busy}
      onPress={() => setQuoting(true)}
      testID="stand-get-quotes"
    >
      <Ionicons name={sandbox ? "flash" : "document-text"} size={15} color="#FFFFFF" />
      <Text style={styles.goText}>{!q.changes.length ? "Change something to build" : sandbox ? "Build (sandbox)" : q.cosmetic?.length ? "Get quotes (colours go on now, free)" : "Get quotes"}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={[styles.container, { paddingTop: insets.top, paddingLeft: side.left + edge.left, paddingRight: side.right + edge.right }]} testID="stand-editor">
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconBtn} onPress={onClose} testID="stand-editor-close">
            <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{sandbox ? "SANDBOX · " : ""}CHANGE STAND</Text>
            <Text style={styles.title} numberOfLines={1}>{standName || def.name}</Text>
          </View>
          <TouchableOpacity style={styles.resetBtn} onPress={() => { setDraft(base); setQuoting(false); }}>
            <Ionicons name="refresh" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>

        <View style={compact ? styles.sideBySide : styles.stacked}>
        <View style={compact ? styles.previewSide : { paddingHorizontal: 12 }}>
          <GroundMap
            stadium={draftStadium}
            onlyStadium
            height={compact ? Math.max(120, winH - (insets.top || 0) - 150) : Math.min(260, Math.round(winW * 0.55))}
            teamColors={teamColors}
            teamColor={teamColors?.[0]}
            boardColors={boardColors}
            crest={crest}
            clubName={clubName}
            rot={PREVIEW_ROT[standKey] || 0}
            focus={focus}
            view={view}
            night={night}
            crowd={crowd ? 0.85 : false}
            selected={ground3DReady() ? null : { kind: "stand", id: standKey }}
            initialZoom={1.15}
            pitchCondition={state.pitch?.condition}
            defer="frame"
            testID="stand-preview"
          />
          <View style={styles.previewTools} pointerEvents="box-none">
            {[[night ? "moon" : "sunny", () => setNight((x) => !x), night, "night"], ["people", () => setCrowd((x) => !x), crowd, "crowd"]].map(([icon, fn, on, id]) => (
              <TouchableOpacity key={id} style={[styles.previewTool, on && { backgroundColor: theme.colors.accent }]} onPress={fn} testID={`stand-preview-${id}`} accessibilityLabel={id === "night" ? "See it at night" : "See it full"}>
                <Ionicons asWritten name={icon} size={15} color="#FFFFFF" />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ flex: 1 }}>
        <View style={styles.tabs}>
          {TABS.map((t) => (
            <TouchableOpacity key={t} style={[styles.tab, tab === t && styles.tabOn]} onPress={() => setTab(t)} testID={`stand-tab-${t}`}>
              <Text style={[styles.tabText, tab === t && styles.tabTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView key={compact && quoting ? "quotes" : "options"} showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.body}>
          {compact && quoting ? quotes : null}
          {busy && (
            <View style={styles.warn}>
              <Ionicons name="construct" size={14} color={theme.colors.warning} />
              <Text style={styles.warnText}>{busy.builderName} are already working on this stand. Wait for them to finish.</Text>
            </View>
          )}

          {tab === "Style" && (
            <>
              <Text style={styles.label}>Copy another stand</Text>
              <View style={styles.chips}>
                {STAND_KEYS.filter((k) => k !== standKey).map((k) => (
                  <TouchableOpacity key={k} style={styles.chip} onPress={() => {
                    // (a ground has one tunnel: it stays where it is)
                    const from = normalizeStand(state.stadium.stands[k]);
                    set({ ...from, extras: { ...from.extras, tunnel: !!draft.extras?.tunnel }, works: null });
                  }}>
                    <Text style={styles.chipText}>{STAND_DEFS[k].name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Or start from a style</Text>
              {STAND_PRESETS.map((p) => {
                const d = applyPreset(draft, p.id);
                const pq = quoteStand(state.stadium, standKey, d);
                return (
                  <TouchableOpacity key={p.id} style={styles.card} onPress={() => { setDraft(d); setQuoting(false); }} testID={`preset-${p.id}`}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{p.name}</Text>
                      <Text style={styles.cardDesc}>{p.desc}</Text>
                      <Text style={styles.cardMeta}>{n(pq.placesAfter)} places · {getStandType(p.fields.type).name}{p.fields.roof !== "none" ? ` · ${p.fields.roof === "full" ? "full" : "half"} roof` : " · open"}</Text>
                    </View>
                    <Text style={styles.cardCost}>{pq.errors.length ? "—" : formatMoney(pq.cost)}</Text>
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          {tab === "Stand" && (
            <>
              <Text style={styles.label}>Type</Text>
              {STAND_TYPES.map((t) => (
                <TouchableOpacity key={t.id} style={[styles.card, draft.type === t.id && styles.cardOn]} onPress={() => setType(t.id)} testID={`stand-type-${t.id}`}>
                  <Ionicons name={t.id === "seats" ? "grid" : t.id === "terrace" ? "reorder-four" : "remove"} size={18} color={draft.type === t.id ? theme.colors.accent : theme.colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t.name}</Text>
                    <Text style={styles.cardDesc}>{t.desc}</Text>
                  </View>
                </TouchableOpacity>
              ))}
              <Text style={styles.label}>Tiers</Text>
              <View style={styles.stepRow}>
                <Stepper value={draft.tiers || 1} min={1} max={type.maxTiers} onChange={setTiers} />
                <Text style={styles.stepHint}>{type.maxTiers === 1 ? "One level only for this type." : "Upper tiers need 10+ rows in the tier below, and a concourse."}</Text>
              </View>
              {Array.from({ length: draft.tiers || 1 }).map((_, t) => (
                <View key={t} style={styles.tierRow}>
                  <Text style={styles.tierLabel}>Tier {t + 1}</Text>
                  <Stepper value={draft.rows[t] || type.minRows} min={type.minRows} max={type.maxRows} onChange={(v) => setRows(t, v)} big />
                  <Text style={styles.tierPlaces}>{n(tierPlaces(standKey, { ...draft, extras: {} }, t))} places</Text>
                </View>
              ))}
              <Text style={styles.label}>Length</Text>
              <View style={styles.chips}>
                {STAND_LENGTHS.map((l) => {
                  const on = (draft.length || 1) === l.id, why = !on && l.id < 1 && joined.length ? "A corner joins it" : null;
                  return (
                    <TouchableOpacity key={l.id} disabled={!!why} style={[styles.chip, on && styles.chipOn, why && styles.chipOff]} onPress={() => set({ length: l.id })} testID={`stand-length-${l.id}`}>
                      <View>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{l.name}</Text>
                        {why ? <Text style={styles.chipWhy}>{why}</Text> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {draft.type !== "rail" && (
                <>
                  <Text style={styles.label}>Curve</Text>
                  <View style={styles.stepRow}>
                    <Stepper value={draft.curve || 0} min={0} max={MAX_CURVE} onChange={(v) => set({ curve: Math.max(0, Math.min(MAX_CURVE, v)) })} big />
                    <Text style={styles.stepHint}>{draft.curve ? `The middle stands ${draft.curve} m further back than the ends.` : "Dead straight along the line."}</Text>
                  </View>
                </>
              )}
            </>
          )}

          {tab === "Roof" && (
            draft.type === "rail" ? (
              <Text style={styles.empty}>A rail can't take a roof. Make it a terrace or seats first (Stand tab).</Text>
            ) : (
              <>
                <Text style={styles.label}>Cover</Text>
                {STAND_ROOFS.map((r) => (
                  <TouchableOpacity key={r.id} style={[styles.card, draft.roof === r.id && styles.cardOn]} onPress={() => set({ roof: r.id, roofStyle: r.id !== "full" && draft.roofStyle === "shell" ? "cantilever" : draft.roofStyle })} testID={`roof-${r.id}`}>
                    <Ionicons name={r.id === "none" ? "sunny" : r.id === "partial" ? "partly-sunny" : "umbrella"} size={18} color={draft.roof === r.id ? theme.colors.accent : theme.colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{r.name}</Text>
                      <Text style={styles.cardDesc}>{r.desc}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
                {draft.roof !== "none" && (
                  <>
                    <Text style={styles.label}>Support</Text>
                    <View style={styles.chips}>
                      {ROOF_STYLES.map((r) => {
                        const why = roofStyleBlock(draft, r.id);
                        return (
                          <TouchableOpacity key={r.id} disabled={!!why} style={[styles.chip, draft.roofStyle === r.id && styles.chipOn, why && styles.chipOff]} onPress={() => set({ roofStyle: r.id })} testID={`roof-style-${r.id}`}>
                            <View>
                              <Text style={[styles.chipText, draft.roofStyle === r.id && styles.chipTextOn, why && { color: theme.colors.textTertiary }]}>{r.name}</Text>
                              {why ? <Text style={styles.chipWhy}>{why}</Text> : null}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <Text style={styles.hint}>{ROOF_STYLES.find((r) => r.id === draft.roofStyle)?.desc}</Text>
                    <Text style={styles.label}>Shape</Text>
                    {partChips("roofShape", ROOF_SHAPES)}
                    <Text style={styles.label}>Covering</Text>
                    {partChips("covering", ROOF_COVERINGS)}
                    <Text style={styles.label}>Roof colour</Text>
                    <Swatches testID="stand-colour-roof" colors={ROOF_COLORS} value={draft.roofColor} onChange={(c) => set({ roofColor: c })} />
                    <Text style={styles.label}>Fascia (front edge)</Text>
                    <Swatches testID="stand-colour-fascia" colors={[...(teamColors || []), ...ROOF_COLORS]} value={draft.fasciaColor} onChange={(c) => set({ fasciaColor: c })} />
                    {onRoofAll && (
                      <TouchableOpacity style={styles.roofAll} onPress={() => onRoofAll(standKey, q.draft)} testID="stand-roof-all">
                        <Ionicons name="copy-outline" size={15} color={theme.colors.accent} />
                        <Text style={styles.roofAllText}>Roof the whole ground like this</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </>
            )
          )}

          {tab === "Outside" && (
            draft.type === "rail" ? (
              <Text style={styles.empty}>A rail has no outside. Make it a terrace or seats first (Stand tab).</Text>
            ) : (
              <>
                <Text style={styles.label}>Walls</Text>
                <View style={styles.chips}>
                  {WALL_MATERIALS.map((w) => (
                    <TouchableOpacity key={w.id} style={[styles.chip, draft.wall === w.id && styles.chipOn]} onPress={() => set({ wall: w.id, wallColor: null })} testID={`stand-wall-${w.id}`}>
                      <View style={[styles.dot, { backgroundColor: w.color }]} />
                      <Text style={[styles.chipText, draft.wall === w.id && styles.chipTextOn]}>{w.name}{w.cost && base.wall !== w.id ? ` ${formatMoney(w.cost)}` : ""}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Ground floor</Text>
                <View style={styles.chips}>
                  {LOWER_WALLS.filter((w) => w !== draft.wall).map((w) => (
                    <TouchableOpacity key={w || "same"} style={[styles.chip, (draft.wallBase || null) === w && styles.chipOn]} onPress={() => set({ wallBase: w })} testID={`stand-lower-${w || "same"}`}>
                      {w ? <View style={[styles.dot, { backgroundColor: getWall(w).color }]} /> : null}
                      <Text style={[styles.chipText, (draft.wallBase || null) === w && styles.chipTextOn]}>{w ? getWall(w).name : "Same as the walls"}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Shape of the back</Text>
                {partChips("backShape", BACK_SHAPES)}
                <Text style={styles.label}>Main entrance</Text>
                {partChips("entrance", ENTRANCES)}
                <Text style={styles.label}>Ways up</Text>
                {partChips("access", ACCESS_WAYS)}
                <Text style={styles.label}>Outer skin</Text>
                {partChips("outerSkin", OUTER_SKINS)}
                {draft.outerSkin !== "none" && (
                  <>
                    <Text style={styles.label}>Skin colour</Text>
                    <Swatches testID="stand-colour-outer" colors={[...(teamColors || []), "#F3F5F7", "#D9DEE7", "#D8CDB6", ...ROOF_COLORS]} value={draft.outerColor || (draft.outerSkin === "colonnade" ? "#D8CDB6" : draft.seatColor)} onChange={(c) => set({ outerColor: c })} />
                  </>
                )}
                {!["glass", "fins"].includes(draft.wall) && (
                  <>
                    <Text style={styles.label}>Wall colour</Text>
                    <Swatches testID="stand-colour-wall" colors={[getWall(draft.wall).color, "#96543F", "#C2B49A", "#E6E1D6", "#2C3440", ...(teamColors || [])]} value={draft.wallColor || getWall(draft.wall).color} onChange={(c) => set({ wallColor: c })} />
                  </>
                )}
                <Text style={styles.label}>On the back</Text>
                {Object.entries(STAND_EXTRAS).filter(([, e]) => e.group === "Outside").map(extraCard)}
              </>
            )
          )}

          {tab === "Seats" && (
            <>
              {draft.type !== "seats" && <Text style={styles.hint}>{type.name} stands are painted, not seated — colours show on the steps.</Text>}
              <Text style={styles.label}>Main colour</Text>
              <Swatches testID="stand-colour-seat" colors={[...(teamColors || []), ...SEAT_SWATCHES]} value={draft.seatColor} onChange={(c) => set({ seatColor: c })} />
              <Text style={styles.label}>Second colour</Text>
              <Swatches testID="stand-colour-seat2" colors={[...(teamColors || []), ...SEAT_SWATCHES]} value={draft.seatColor2} onChange={(c) => set({ seatColor2: c })} />
              <Text style={styles.label}>Pattern</Text>
              <View style={styles.chips}>
                {SEAT_PATTERNS.map((p) => (
                  <TouchableOpacity key={p.id} style={[styles.chip, draft.pattern === p.id && styles.chipOn]} onPress={() => set({ pattern: p.id })}>
                    <Text style={[styles.chipText, draft.pattern === p.id && styles.chipTextOn]}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {draft.pattern === "crest" && <Text style={styles.hint}>{draft.type === "seats" ? "The club's badge is laid into the seats of the lower tier, facing the pitch." : "Crests need seats: terraces and rails are painted in the main colour."}</Text>}
            </>
          )}

          {tab === "Extras" && EXTRA_GROUPS.map((grp) => (
            <View key={grp}>
              <Text style={styles.label}>{grp}</Text>
              {Object.entries(STAND_EXTRAS).filter(([, e]) => e.group === grp).map(extraCard)}
            </View>
          ))}
          {compact && !quoting ? <View style={styles.sideNotes}>{notes}</View> : null}
          <View style={{ height: 12 }} />
        </ScrollView>
        </View>
        </View>

        <View style={[styles.footer, compact && { paddingTop: 6 }, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {quoting && !compact ? (
            quotes
          ) : compact ? (
            <>
              {errors}
              <View style={styles.footRow}>
                {totals}
                {quoting ? null : <View style={styles.footGo}>{action}</View>}
              </View>
            </>
          ) : (
            <>
              {totals}
              {notes}
              {errors}
              {action}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Stepper({ value, min, max, onChange, big }) {
  return (
    <View style={styles.stepper}>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(value - (big ? 2 : 1))} disabled={value <= min}>
        <Ionicons name="remove" size={16} color={value <= min ? theme.colors.textMuted : theme.colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.stepVal}>{value}</Text>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(value + (big ? 2 : 1))} disabled={value >= max}>
        <Ionicons name="add" size={16} color={value >= max ? theme.colors.textMuted : theme.colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
}

/**
 * The same colour picker as the club colours, badge and kits (current colour,
 * a hex field and a row of swatches): the ground's own suggestions (club
 * colours first) and then the full palette.
 */
function Swatches({ colors, value, onChange, testID }) {
  const palette = [...new Set([...colors, ...PALETTE].filter(Boolean).map((c) => String(c).toUpperCase()))];
  return <ColorPicker value={value} onChange={(c) => onChange(String(c).toUpperCase())} palette={palette} testID={testID} />;
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  stacked: { flex: 1 },
  sideBySide: { flex: 1, flexDirection: "row" },
  previewSide: { width: "42%", paddingLeft: 12, paddingTop: 4 },
  previewTools: { position: "absolute", left: 20, top: 8, flexDirection: "row", gap: 6 },
  previewTool: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(17,17,17,0.72)" },
  roofAll: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14, paddingVertical: 11, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.accent },
  roofAllText: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  resetBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  resetText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  // paddingBottom + flexShrink 0: the pills never get squeezed or butt into the scrolling body below
  tabs: { flexDirection: "row", gap: 5, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, flexShrink: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flexGrow: 1, minHeight: 34, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 5, borderRadius: 999, borderWidth: 1, borderColor: "transparent", backgroundColor: theme.colors.surfaceSecondary },
  tabOn: { backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  tabText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  tabTextOn: { color: theme.colors.accent },
  body: { padding: 12, paddingBottom: 20 },
  label: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 6 },
  hint: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6, lineHeight: 15 },
  empty: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 20, textAlign: "center" },
  card: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, marginBottom: 6 },
  cardOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  cardTitle: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  cardDesc: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardMeta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 3 },
  cardCost: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  chipOff: { opacity: 0.75, borderStyle: "dashed", borderColor: theme.colors.cardBorder },
  chipWhy: { fontSize: 9, fontWeight: "700", color: theme.colors.warning, marginTop: 1 },
  why: { fontSize: 10, fontWeight: "800", color: theme.colors.warning, marginTop: 3 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepHint: { flex: 1, fontSize: 10, color: theme.colors.textTertiary },
  stepper: { flexDirection: "row", alignItems: "center", borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  stepBtn: { width: 34, height: 32, alignItems: "center", justifyContent: "center" },
  stepVal: { minWidth: 28, textAlign: "center", fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  tierRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  tierLabel: { width: 48, fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  tierPlaces: { flex: 1, textAlign: "right", fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: "rgba(255,255,255,0.15)" },
  swatchOn: { borderColor: "#FFFFFF", borderWidth: 3 },
  warn: { flexDirection: "row", gap: 8, alignItems: "center", padding: 10, borderRadius: 10, backgroundColor: theme.colors.amberSoft, marginBottom: 6 },
  warnText: { flex: 1, fontSize: 11, color: theme.colors.warning, fontWeight: "700" },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder, backgroundColor: theme.colors.secondary, paddingHorizontal: 12, paddingTop: 10, gap: 6 },
  footRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  footGo: { flex: 1 },
  sideNotes: { marginTop: 12, gap: 6 },
  footTop: { flexDirection: "row", gap: 8 },
  footTopSide: { flex: 1.3 },
  footStatSide: { flex: 1, paddingHorizontal: 8, paddingVertical: 2 },
  footStat: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: theme.colors.surface },
  footLabel: { fontSize: 8, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary },
  footVal: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 1 },
  footDelta: { fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary },
  gradeBox: { padding: 8, borderRadius: 10, backgroundColor: theme.colors.surface, gap: 3 },
  gradeHead: { fontSize: 10, fontWeight: "900", color: theme.colors.textSecondary, marginBottom: 2 },
  gradeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  gradeText: { fontSize: 11, color: theme.colors.textSecondary },
  err: { fontSize: 11, fontWeight: "800", color: theme.colors.error },
  go: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 999, backgroundColor: theme.colors.accent },
  goOff: { opacity: 0.4 },
  goText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
});
