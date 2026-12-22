/**
 * BadgeEditor — the badge designer used by team creation and Club Look.
 *
 * The badge preview stays pinned at the top; category tabs sit under it and
 * the active category's options scroll below. Emblems and text can be
 * dragged around on the preview (tap near an emblem to pick it), or placed
 * precisely with the sliders / nudge buttons.
 *
 *   <BadgeEditor value={crest} onChange={setCrest} clubName="Harbour Town" shortName="HT" footer={<NextButton/>} />
 */
import React, { useMemo, useRef, useState } from "react";
import { useScreenSize } from "../../utils/useScreenSize";
import { View, Text, TextInput, TouchableOpacity, ScrollView, PanResponder, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import Svg, { Path } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import CrestBadge, { EmblemArt } from "./CrestBadge";
import { Slider, ColorPicker, Chips, Tabs, Label, IconBtn, Toggle, ui } from "./EditorUI";
import {
  normalizeCrest, CREST_SHAPES, PATTERNS, EMBLEMS, CREST_PRESETS, CREST_FONTS, BORDER_STYLES, MAX_EMBLEMS, MAX_TEXTS,
  MAX_TEXT_LEN, defaultEmblem, defaultText, applyPreset, readableOn, DEFAULT_CREST, initialsOf,
} from "../../utils/crest";

const TABS = [
  { id: "presets", label: "Presets", icon: "grid-outline" },
  { id: "shape", label: "Shape", icon: "shield-outline" },
  { id: "background", label: "Background", icon: "color-fill-outline" },
  { id: "emblems", label: "Emblems", icon: "star-outline" },
  { id: "text", label: "Text", icon: "text-outline" },
  { id: "border", label: "Border", icon: "ellipse-outline" },
];

const round1 = (v) => Math.round(v * 10) / 10;

export default function BadgeEditor({ value, onChange, clubName = "", shortName = "", footer, topExtra }) {
  const { width, height } = useScreenSize();
  const crest = useMemo(() => normalizeCrest(value) || normalizeCrest(DEFAULT_CREST), [value]);
  const [tab, setTab] = useState("presets");
  const [selE, setSelE] = useState(0);
  const [selT, setSelT] = useState(0);
  const P = Math.round(Math.min(180, Math.max(120, height * 0.2), width * 0.45));

  const set = (patch) => onChange?.(normalizeCrest({ ...crest, ...patch }));
  const setBg = (patch) => set({ bg: { ...crest.bg, ...patch } });
  const setBorder = (patch) => set({ border: { ...crest.border, ...patch } });
  const eIdx = Math.min(selE, crest.emblems.length - 1);
  const tIdx = Math.min(selT, crest.texts.length - 1);
  const emblem = eIdx >= 0 ? crest.emblems[eIdx] : null;
  const text = tIdx >= 0 ? crest.texts[tIdx] : null;
  const setEmblem = (patch) => set({ emblems: crest.emblems.map((e, i) => (i === eIdx ? { ...e, ...patch } : e)) });
  const setText = (patch) => set({ texts: crest.texts.map((t, i) => (i === tIdx ? { ...t, ...patch } : t)) });

  // ── Drag on the preview ──
  const live = useRef({});
  live.current = { crest, tab, eIdx, tIdx, P, onChange, setSelE };
  const drag = useRef(null);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => ["emblems", "text"].includes(live.current.tab),
      onMoveShouldSetPanResponder: () => ["emblems", "text"].includes(live.current.tab),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const L = live.current;
        const k = 100 / L.P;
        const px = e.nativeEvent.locationX * k;
        const py = e.nativeEvent.locationY * k;
        if (L.tab === "emblems") {
          if (!L.crest.emblems.length) return (drag.current = null);
          // Pick the emblem under the finger (nearest, top-most first)
          let idx = L.eIdx;
          let best = 1e9;
          L.crest.emblems.forEach((em, i) => {
            const d = Math.hypot(em.x - px, em.y - py) - em.scale * 6 - i * 0.5;
            if (d < best) {
              best = d;
              idx = i;
            }
          });
          if (best > 26) idx = L.eIdx;
          if (idx !== L.eIdx) L.setSelE(idx);
          const em = L.crest.emblems[idx];
          drag.current = { kind: "e", idx, x: em.x, y: em.y };
        } else {
          if (L.tIdx < 0) return (drag.current = null);
          const t = L.crest.texts[L.tIdx];
          drag.current = { kind: "t", idx: L.tIdx, x: t.x, y: t.y };
        }
      },
      onPanResponderMove: (_, g) => {
        const L = live.current;
        const d = drag.current;
        if (!d) return;
        const k = 100 / L.P;
        const x = round1(Math.max(0, Math.min(100, d.x + g.dx * k)));
        const y = round1(Math.max(0, Math.min(100, d.y + g.dy * k)));
        const c = L.crest;
        if (d.kind === "e") L.onChange?.(normalizeCrest({ ...c, emblems: c.emblems.map((em, i) => (i === d.idx ? { ...em, x, y } : em)) }));
        else L.onChange?.(normalizeCrest({ ...c, texts: c.texts.map((t, i) => (i === d.idx ? { ...t, x, y } : t)) }));
      },
      onPanResponderRelease: () => (drag.current = null),
      onPanResponderTerminate: () => (drag.current = null),
    }),
  ).current;

  const canDrag = (tab === "emblems" && emblem) || (tab === "text" && text);
  const club = { name: clubName, short: shortName || initialsOf(clubName) };

  return (
    <View style={styles.root}>
      {/* ── Pinned preview ── */}
      <View style={styles.previewWrap}>
        {topExtra}
        <View style={[styles.previewStage, { width: P + 24, height: P + 24 }]}>
          <View style={{ width: P, height: P }} {...pan.panHandlers} testID="badge-preview">
            <CrestBadge spec={crest} size={P} />
          </View>
        </View>
        <Text style={styles.hint}>{canDrag ? (tab === "emblems" ? "Drag on the badge to move the selected emblem" : "Drag on the badge to move the selected text") : " "}</Text>
      </View>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === "presets" && (
          <View>
            <Label>Start from a preset</Label>
            <View style={styles.grid}>
              {CREST_PRESETS.map((p) => {
                const spec = applyPreset(p, club);
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.presetTile}
                    onPress={() => {
                      setSelE(0);
                      setSelT(0);
                      onChange?.(spec);
                    }}
                    testID={`preset-${p.id}`}
                  >
                    <CrestBadge spec={spec} size={58} />
                    <Text style={styles.tileText} numberOfLines={1}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.note}>Presets are a starting point: every part can be changed in the other tabs.</Text>
          </View>
        )}

        {tab === "shape" && (
          <View>
            <Label>Badge shape</Label>
            <View style={styles.grid}>
              {CREST_SHAPES.map((s) => {
                const on = s.id === crest.shape;
                return (
                  <TouchableOpacity key={s.id} style={[styles.tile, on && styles.tileOn]} onPress={() => set({ shape: s.id })}>
                    <Svg width={40} height={40} viewBox="0 0 100 100">
                      <Path d={s.d} fill={on ? theme.colors.accent : crest.bg.c1} stroke={crest.border.color} strokeWidth={5} />
                    </Svg>
                    <Text style={[styles.tileText, on && styles.tileTextOn]}>{s.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {tab === "background" && (
          <View>
            <Label>Pattern</Label>
            <View style={styles.grid}>
              {PATTERNS.map((p) => {
                const on = p.id === crest.bg.pattern;
                return (
                  <TouchableOpacity key={p.id} style={[styles.tile, on && styles.tileOn]} onPress={() => setBg({ pattern: p.id })}>
                    <CrestBadge spec={{ shape: crest.shape, bg: { ...crest.bg, pattern: p.id }, emblems: [], texts: [], border: { ...crest.border, width: Math.min(crest.border.width, 4) } }} size={40} />
                    <Text style={[styles.tileText, on && styles.tileTextOn]} numberOfLines={1}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <ColorPicker label="Background colour" value={crest.bg.c1} onChange={(c) => setBg({ c1: c })} />
            <ColorPicker label="Pattern colour" value={crest.bg.c2} onChange={(c) => setBg({ c2: c })} />
            <View style={styles.row}>
              <IconBtn icon="swap-horizontal" label="Swap colours" onPress={() => setBg({ c1: crest.bg.c2, c2: crest.bg.c1 })} />
            </View>
          </View>
        )}

        {tab === "emblems" && (
          <View>
            <Label
              right={
                <IconBtn
                  icon="add"
                  label={`Add (${crest.emblems.length}/${MAX_EMBLEMS})`}
                  disabled={crest.emblems.length >= MAX_EMBLEMS}
                  onPress={() => {
                    const id = ["star", "ball", "crown"][crest.emblems.length % 3];
                    set({ emblems: [...crest.emblems, { ...defaultEmblem(id, readableOn(crest.bg.c1)), scale: 0.5, y: 30 }] });
                    setSelE(crest.emblems.length);
                  }}
                />
              }
            >
              Emblems on the badge
            </Label>
            {crest.emblems.length ? (
              <View style={styles.layerRow}>
                {crest.emblems.map((e, i) => (
                  <TouchableOpacity key={i} onPress={() => setSelE(i)} style={[styles.layer, i === eIdx && styles.layerOn]}>
                    <Svg width={26} height={26} viewBox="0 0 100 100">
                      <EmblemArt e={{ ...e, x: 50, y: 50, scale: 2, rot: 0 }} />
                    </Svg>
                    <Text style={[styles.layerText, i === eIdx && styles.tileTextOn]}>
                      {i + 1}. {EMBLEMS.find((x) => x.id === e.id)?.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.note}>No emblem yet: add one (up to {MAX_EMBLEMS}).</Text>
            )}

            {emblem && (
              <View>
                <View style={styles.row}>
                  <IconBtn icon="arrow-down" label="Send back" disabled={eIdx === 0} onPress={() => { const a = [...crest.emblems]; [a[eIdx - 1], a[eIdx]] = [a[eIdx], a[eIdx - 1]]; set({ emblems: a }); setSelE(eIdx - 1); }} />
                  <IconBtn icon="arrow-up" label="Bring forward" disabled={eIdx >= crest.emblems.length - 1} onPress={() => { const a = [...crest.emblems]; [a[eIdx + 1], a[eIdx]] = [a[eIdx], a[eIdx + 1]]; set({ emblems: a }); setSelE(eIdx + 1); }} />
                  <IconBtn icon="trash-outline" tone="danger" label="Remove" onPress={() => { set({ emblems: crest.emblems.filter((_, i) => i !== eIdx) }); setSelE(Math.max(0, eIdx - 1)); }} />
                </View>
                <Label>Emblem</Label>
                <View style={styles.grid}>
                  {EMBLEMS.map((art) => {
                    const on = art.id === emblem.id;
                    return (
                      <TouchableOpacity key={art.id} style={[styles.tile, styles.tileSmall, on && styles.tileOn]} onPress={() => setEmblem({ id: art.id })} testID={`emblem-${art.id}`}>
                        <Svg width={32} height={32} viewBox="0 0 100 100">
                          <EmblemArt e={{ id: art.id, x: 50, y: 50, scale: 2, rot: 0, color: on ? theme.colors.accent : theme.colors.textPrimary, flip: false }} />
                        </Svg>
                        <Text style={[styles.tileText, on && styles.tileTextOn]} numberOfLines={1}>
                          {art.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <ColorPicker label="Emblem colour" value={emblem.color} onChange={(c) => setEmblem({ color: c })} />
                <Slider label="Size" value={emblem.scale} min={0.2} max={2.2} step={0.05} onChange={(v) => setEmblem({ scale: v })} format={(v) => `${Math.round(v * 100)}%`} />
                <Slider label="Rotation" value={emblem.rot} min={0} max={359} step={1} onChange={(v) => setEmblem({ rot: v })} format={(v) => `${Math.round(v)}°`} />
                <Slider label="Left / right" value={emblem.x} min={0} max={100} step={0.5} onChange={(v) => setEmblem({ x: v })} format={(v) => `${Math.round(v)}`} />
                <Slider label="Up / down" value={emblem.y} min={0} max={100} step={0.5} onChange={(v) => setEmblem({ y: v })} format={(v) => `${Math.round(v)}`} />
                <Nudge onNudge={(dx, dy) => setEmblem({ x: emblem.x + dx, y: emblem.y + dy })} onCentre={() => setEmblem({ x: 50, y: 50 })} />
                <Toggle label="Mirror (flip)" value={emblem.flip} onChange={(v) => setEmblem({ flip: v })} />
              </View>
            )}
          </View>
        )}

        {tab === "text" && (
          <View>
            <Label
              right={
                <IconBtn
                  icon="add"
                  label={`Add (${crest.texts.length}/${MAX_TEXTS})`}
                  disabled={crest.texts.length >= MAX_TEXTS}
                  onPress={() => {
                    const n = crest.texts.length;
                    const content = n === 0 ? club.short || "FC" : n === 1 ? String(clubName || "FOOTBALL CLUB").toUpperCase().slice(0, MAX_TEXT_LEN) : "EST. 2026";
                    set({ texts: [...crest.texts, { ...defaultText(content, readableOn(crest.bg.c1)), y: [22, 84, 50][n], size: n === 1 ? 8 : 12, arc: n === 1 ? -40 : 0 }] });
                    setSelT(n);
                  }}
                />
              }
            >
              Text on the badge
            </Label>
            {crest.texts.length ? (
              <View style={styles.layerRow}>
                {crest.texts.map((t, i) => (
                  <TouchableOpacity key={i} onPress={() => setSelT(i)} style={[styles.layer, i === tIdx && styles.layerOn]}>
                    <Ionicons name="text" size={14} color={i === tIdx ? theme.colors.accent : theme.colors.textSecondary} />
                    <Text style={[styles.layerText, i === tIdx && styles.tileTextOn]} numberOfLines={1}>
                      {t.content || "(empty)"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.note}>No text yet: add your club's initials, name or founding year (up to {MAX_TEXTS} lines).</Text>
            )}
            {text && (
              <View>
                <View style={styles.row}>
                  <TextInput
                    style={styles.textInput}
                    value={text.content}
                    onChangeText={(v) => setText({ content: v.slice(0, MAX_TEXT_LEN) })}
                    maxLength={MAX_TEXT_LEN}
                    placeholder="Text"
                    placeholderTextColor={theme.colors.textTertiary}
                    autoCapitalize="characters"
                  />
                  <IconBtn icon="trash-outline" tone="danger" onPress={() => { set({ texts: crest.texts.filter((_, i) => i !== tIdx) }); setSelT(Math.max(0, tIdx - 1)); }} />
                </View>
                <Label>Font</Label>
                <Chips options={CREST_FONTS} value={text.font} onChange={(f) => setText({ font: f })} />
                <ColorPicker label="Text colour" value={text.color} onChange={(c) => setText({ color: c })} />
                <Slider label="Size" value={text.size} min={5} max={30} step={0.5} onChange={(v) => setText({ size: v })} />
                <Slider label="Bend" value={text.arc} min={-100} max={100} step={1} onChange={(v) => setText({ arc: v })} format={(v) => (v === 0 ? "Straight" : v > 0 ? `Arch ${v}` : `Smile ${-v}`)} />
                <Slider label="Letter spacing" value={text.spacing} min={-2} max={8} step={0.25} onChange={(v) => setText({ spacing: v })} />
                <Slider label="Left / right" value={text.x} min={0} max={100} step={0.5} onChange={(v) => setText({ x: v })} format={(v) => `${Math.round(v)}`} />
                <Slider label="Up / down" value={text.y} min={0} max={100} step={0.5} onChange={(v) => setText({ y: v })} format={(v) => `${Math.round(v)}`} />
                <Nudge onNudge={(dx, dy) => setText({ x: text.x + dx, y: text.y + dy })} onCentre={() => setText({ x: 50 })} centreLabel="Centre" />
              </View>
            )}
          </View>
        )}

        {tab === "border" && (
          <View>
            <Label>Border style</Label>
            <Chips
              options={BORDER_STYLES.map((s) => ({ id: s, label: s[0].toUpperCase() + s.slice(1) }))}
              value={crest.border.style}
              onChange={(s) => setBorder({ style: s, width: s !== "none" && !crest.border.width ? 4 : crest.border.width })}
            />
            {crest.border.style !== "none" && (
              <View>
                <Slider label="Thickness" value={crest.border.width} min={0} max={10} step={0.5} onChange={(v) => setBorder({ width: v })} />
                <ColorPicker label="Border colour" value={crest.border.color} onChange={(c) => setBorder({ color: c })} />
              </View>
            )}
          </View>
        )}
      </ScrollView>
      {footer}
    </View>
  );
}

function Nudge({ onNudge, onCentre, centreLabel = "Centre" }) {
  const step = 2;
  return (
    <View style={[styles.row, { justifyContent: "flex-start" }]}>
      <Text style={[ui.sliderLabel, { marginRight: 4 }]}>Nudge</Text>
      <IconBtn icon="chevron-back" onPress={() => onNudge(-step, 0)} />
      <IconBtn icon="chevron-up" onPress={() => onNudge(0, -step)} />
      <IconBtn icon="chevron-down" onPress={() => onNudge(0, step)} />
      <IconBtn icon="chevron-forward" onPress={() => onNudge(step, 0)} />
      <IconBtn icon="locate-outline" label={centreLabel} onPress={onCentre} />
    </View>
  );
}

const styles = trackStyles({
  root: { flex: 1 },
  previewWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 2, backgroundColor: theme.colors.secondary },
  previewStage: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  hint: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 5, marginBottom: 2 },
  body: { padding: 16, paddingBottom: 40 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  presetTile: {
    width: "22.8%",
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  tile: {
    width: "22.8%",
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    gap: 4,
  },
  tileSmall: { width: "18%", paddingVertical: 6 },
  tileOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  tileText: { fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, marginTop: 4 },
  tileTextOn: { color: theme.colors.accent },
  note: { fontSize: 12, color: theme.colors.textTertiary, marginBottom: 12, lineHeight: 17 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 },
  layerRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  layer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    maxWidth: "48%",
  },
  layerOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  layerText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  textInput: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
});
