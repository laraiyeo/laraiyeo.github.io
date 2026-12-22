/**
 * PlayerCreator.js — make a player for the custom squad: name, nation, age,
 * position (+ up to two secondary positions that suit it), OVR, potential,
 * foot, style, skill moves / weak foot, look and badges. The price is the same
 * value curve real players follow, times the skill-move / weak-foot and badge
 * premiums (75% of that, like every squad-builder signing), so it updates live
 * as you go.
 *
 * Props:
 *   budgetLeft   money still free (for an edit: including this player's price)
 *   squadFull    no room for another player (ignored when editing)
 *   initial      a created player to edit, or null for a new one
 *   onSave(player)  the finished player (game shape)
 *   onCancel()   leave edit mode (only shown when editing)
 *   bottomInset  space to keep clear under the footer (safe area)
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme, themed } from "../../styles/theme";
import { PlayerFace } from "../../components/UI";
import { formatMoney } from "../../utils/clubSystems";
import { BADGE_DEFINITIONS } from "../../utils/badgeSystem";
import {
  ROLES,
  STYLES,
  NATIONS,
  nationFlag,
  HAIR_STYLES,
  CREATE_AGE,
  CREATE_OVR,
  DEFAULT_SPEC,
  normSpec,
  specPricing,
  createCustomPlayer,
  newCreateSalt,
  typicalPotential,
  SECONDARY_OPTIONS,
  MAX_SECONDARY,
  BADGE_PREMIUM,
  BADGE_PREMIUM_CAP,
  DISCOUNT_PCT,
} from "../../utils/customSquad";
import { lookSeed, lookOf, SKIN, HAIR } from "./lookSeed";
import { useHeaderEdge } from "../../utils/useScreenSize";

const LEVELS = [null, "bronze", "silver", "gold", "diamond"];
const LEVEL_COLOR = themed({ bronze: theme.colors.bronze, silver: theme.colors.silver, gold: theme.colors.gold, diamond: theme.colors.diamond });
const POS_COLOR = themed({ GK: theme.colors.goalkeeper, DEF: theme.colors.defender, MID: theme.colors.midfielder, FWD: theme.colors.forward });
const sameLook = (a, b) => a.skin === b.skin && a.hair === b.hair && a.hairStyle === b.hairStyle && !!a.beard === !!b.beard;

function Stepper({ label, value, onChange, min, max, steps = [1], suffix, hint }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <View style={styles.stepRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {[...steps].reverse().map((s) => (
        <TouchableOpacity key={`-${s}`} style={[styles.stepBtn, value <= min && styles.stepBtnOff]} onPress={() => set(value - s)} disabled={value <= min}>
          <Text style={styles.stepBtnText}>−{s > 1 ? s : ""}</Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.stepValue}>
        {value}
        {suffix || ""}
      </Text>
      {steps.map((s) => (
        <TouchableOpacity key={`+${s}`} style={[styles.stepBtn, value >= max && styles.stepBtnOff]} onPress={() => set(value + s)} disabled={value >= max}>
          <Text style={styles.stepBtnText}>+{s > 1 ? s : ""}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Chips({ items, value, onPick, color }) {
  return (
    <View style={styles.chipWrap}>
      {items.map((it) => {
        const on = value === it.id;
        return (
          <TouchableOpacity key={it.id} onPress={() => onPick(it.id)} style={[styles.chip, on && { borderColor: color || theme.colors.accent, backgroundColor: (color || theme.colors.accent) + "22" }]}>
            <Text style={[styles.chipText, on && { color: color || theme.colors.accent }]}>{it.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Stars({ label, value, onChange }) {
  return (
    <View style={styles.stepRow}>
      <Text style={[styles.fieldLabel, { flex: 1 }]}>{label}</Text>
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} onPress={() => onChange(n)} hitSlop={6}>
          <Ionicons name={n <= value ? "star" : "star-outline"} size={20} color={n <= value ? theme.colors.gold : theme.colors.textTertiary} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function PlayerCreator({ budgetLeft = 0, squadFull = false, initial = null, onSave, onCancel, bottomInset = 16 }) {
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [spec, setSpec] = useState(() => normSpec(initial?.creatorSpec || DEFAULT_SPEC));
  const [salt, setSalt] = useState(() => newCreateSalt());
  const set = (patch) => setSpec((s) => normSpec({ ...s, ...patch }));
  const setLook = (patch) => setSpec((s) => ({ ...s, look: { ...s.look, ...patch } }));

  // Faces are drawn from the id: an edit keeps its id while the look is unchanged
  const seed = useMemo(() => {
    if (initial?.id && sameLook(lookOf(initial.id), spec.look)) return initial.id;
    return lookSeed(spec.look, salt);
  }, [spec.look.skin, spec.look.hair, spec.look.hairStyle, spec.look.beard, salt, initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pricing = useMemo(() => specPricing(spec), [spec]);
  const autoPot = typicalPotential(spec.overall, spec.age);
  const potential = spec.potential ?? autoPot;
  const group = pricing.position;
  const roleColor = POS_COLOR[group];
  const badgeCount = Object.values(spec.badges).filter(Boolean).length;
  const premiumPct = Math.round((pricing.premium - 1) * 100);
  const secondaryOptions = SECONDARY_OPTIONS[spec.role] || [];
  const toggleSecondary = (r) =>
    setSpec((s) => {
      const cur = s.secondary || [];
      if (cur.includes(r)) return normSpec({ ...s, secondary: cur.filter((x) => x !== r) });
      if (cur.length >= MAX_SECONDARY) return s;
      return normSpec({ ...s, secondary: [...cur, r] });
    });

  const blocked = !initial && squadFull ? "Squad is full" : pricing.price > budgetLeft ? "Not enough budget" : !spec.name.trim() ? "Give him a name" : null;

  const save = () => {
    if (blocked) return;
    onSave?.(createCustomPlayer(spec, { id: seed }));
    if (!initial) {
      setSalt(newCreateSalt());
      setSpec((s) => normSpec({ ...s, name: "" }));
    }
  };

  const cycleBadge = (id) =>
    setSpec((s) => {
      const cur = s.badges[id] || null;
      const next = LEVELS[(LEVELS.indexOf(cur) + 1) % LEVELS.length];
      const badges = { ...s.badges };
      if (next) badges[id] = next;
      else delete badges[id];
      return { ...s, badges };
    });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Preview */}
        <View style={[styles.preview, { borderColor: roleColor + "66" }]}>
          <PlayerFace playerId={seed} name={spec.name || "New Player"} size={72} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.previewName} numberOfLines={1}>
              {spec.name || "New Player"}
            </Text>
            <Text style={styles.previewMeta}>
              <Text style={{ color: roleColor, fontWeight: "800" }}>{[spec.role, ...spec.secondary].join(" / ")}</Text> · {spec.age} yrs · {nationFlag(spec.nationality)} {spec.nationality} · {spec.foot} foot
            </Text>
            <Text style={styles.previewMeta}>
              Value {formatMoney(pricing.value)} · Wage {formatMoney(pricing.wage)}/wk
            </Text>
            <Text style={styles.previewMeta}>
              Potential {potential}
              {badgeCount ? ` · ${badgeCount} badge${badgeCount > 1 ? "s" : ""}` : ""}
              {premiumPct ? ` · ${premiumPct > 0 ? "+" : ""}${premiumPct}% value premium` : ""}
            </Text>
          </View>
          <View style={[styles.ovrBox, { borderColor: theme.getOverallColor(spec.overall) }]}>
            <Text style={[styles.ovrNum, { color: theme.getOverallColor(spec.overall) }]}>{spec.overall}</Text>
            <Text style={styles.ovrLabel}>OVR</Text>
          </View>
        </View>
        <Text style={styles.note}>
          Priced like a real {spec.overall}-rated {spec.age}-year-old, plus his skill moves, weak foot and badges. Value and wage grow as he improves, the same as everyone else's, and keep that premium.
        </Text>

        <Text style={styles.section}>Name</Text>
        <TextInput
          style={styles.input}
          value={spec.name}
          onChangeText={(name) => setSpec((s) => ({ ...s, name: name.slice(0, 28) }))}
          placeholder="First and last name"
          placeholderTextColor={theme.colors.textTertiary}
          maxLength={28}
        />

        <Text style={styles.section}>
          Nationality{"  "}
          <Text style={styles.sectionValue}>
            {nationFlag(spec.nationality)} {spec.nationality}
          </Text>
        </Text>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollRow}>
          {NATIONS.map((n) => (
            <TouchableOpacity key={n} onPress={() => set({ nationality: n })} style={[styles.chip, styles.nationChip, spec.nationality === n && styles.chipOn]} testID={`pc-nation-${n}`}>
              <Text style={styles.flag}>{nationFlag(n)}</Text>
              <Text style={[styles.chipText, spec.nationality === n && styles.chipTextOn]}>{n}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.section}>Position</Text>
        {["GK", "DEF", "MID", "FWD"].map((g) => (
          <View key={g} style={styles.roleRow}>
            <Text style={[styles.roleGroup, { color: POS_COLOR[g] }]}>{g}</Text>
            <Chips items={ROLES.filter((r) => r.group === g).map((r) => ({ id: r.id, label: r.id }))} value={spec.role} onPick={(role) => set({ role })} color={POS_COLOR[g]} />
          </View>
        ))}
        <Text style={styles.subSection}>Also plays (up to {MAX_SECONDARY})</Text>
        {secondaryOptions.length ? (
          <View style={styles.chipWrap}>
            {secondaryOptions.map((r) => {
              const on = spec.secondary.includes(r);
              const full = !on && spec.secondary.length >= MAX_SECONDARY;
              const col = POS_COLOR[ROLES.find((x) => x.id === r)?.group] || theme.colors.accent;
              return (
                <TouchableOpacity key={r} onPress={() => toggleSecondary(r)} disabled={full} style={[styles.chip, on && { borderColor: col, backgroundColor: col + "22" }, full && { opacity: 0.4 }]} testID={`pc-sec-${r}`}>
                  <Text style={[styles.chipText, on && { color: col }]}>{r}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <Text style={styles.hint}>Goalkeepers don't have a second position.</Text>
        )}

        <Text style={styles.section}>Rating</Text>
        <View style={styles.card}>
          <Stepper label="Overall" value={spec.overall} min={CREATE_OVR[0]} max={CREATE_OVR[1]} steps={[1, 5]} onChange={(overall) => set({ overall })} />
          <Stepper
            label="Potential"
            hint={spec.potential == null ? "Usual for his age" : `Usual: ${autoPot}`}
            value={potential}
            min={spec.overall}
            max={99}
            steps={[1, 5]}
            onChange={(p) => set({ potential: p })}
          />
          {spec.potential != null && (
            <TouchableOpacity onPress={() => set({ potential: null })} style={styles.linkBtn}>
              <Text style={styles.linkText}>Reset potential to usual</Text>
            </TouchableOpacity>
          )}
          <Stepper label="Age" value={spec.age} min={CREATE_AGE[0]} max={CREATE_AGE[1]} onChange={(age) => set({ age })} />
        </View>

        <Text style={styles.section}>Playing style</Text>
        <Chips items={STYLES} value={spec.style} onPick={(style) => set({ style })} />
        <View style={[styles.card, { marginTop: 8 }]}>
          <View style={styles.stepRow}>
            <Text style={[styles.fieldLabel, { flex: 1 }]}>Preferred foot</Text>
            <Chips items={[{ id: "Left", label: "Left" }, { id: "Right", label: "Right" }]} value={spec.foot} onPick={(foot) => set({ foot })} />
          </View>
          <Stars label="Skill moves" value={spec.skillMoves} onChange={(skillMoves) => set({ skillMoves })} />
          <Stars label="Weak foot" value={spec.weakFoot} onChange={(weakFoot) => set({ weakFoot })} />
        </View>

        <Text style={styles.section}>Look</Text>
        <View style={styles.card}>
          <View style={styles.swatchRow}>
            <Text style={styles.lookLabel}>SKIN</Text>
            {SKIN.map((c, i) => (
              <TouchableOpacity key={c} onPress={() => setLook({ skin: i })} style={[styles.swatch, { backgroundColor: c }, spec.look.skin === i && styles.swatchOn]} />
            ))}
          </View>
          <View style={styles.swatchRow}>
            <Text style={styles.lookLabel}>HAIR</Text>
            {HAIR.map((c, i) => (
              <TouchableOpacity key={c} onPress={() => setLook({ hair: i })} style={[styles.swatch, { backgroundColor: c }, spec.look.hair === i && styles.swatchOn]} />
            ))}
          </View>
          <View style={[styles.swatchRow, { flexWrap: "wrap" }]}>
            <Text style={styles.lookLabel}>STYLE</Text>
            {HAIR_STYLES.map((hs, i) => (
              <TouchableOpacity key={hs} onPress={() => setLook({ hairStyle: i })} style={[styles.miniChip, spec.look.hairStyle === i && styles.chipOn]}>
                <Text style={[styles.miniChipText, spec.look.hairStyle === i && styles.chipTextOn]}>{hs}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setLook({ beard: !spec.look.beard })} style={[styles.miniChip, spec.look.beard && styles.chipOn]}>
              <Text style={[styles.miniChipText, spec.look.beard && styles.chipTextOn]}>Beard</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.section}>Badges</Text>
        <Text style={styles.hint}>
          Tap to cycle Bronze → Silver → Gold → Diamond → none. Badges lift him in matches, so each adds to his value: Bronze +{Math.round(BADGE_PREMIUM.bronze * 100)}%, Silver +
          {Math.round(BADGE_PREMIUM.silver * 100)}%, Gold +{Math.round(BADGE_PREMIUM.gold * 100)}%, Diamond +{Math.round(BADGE_PREMIUM.diamond * 100)}% (up to +{Math.round(BADGE_PREMIUM_CAP * 100)}% in all).
        </Text>
        <View style={styles.badgeGrid}>
          {Object.values(BADGE_DEFINITIONS).map((b) => {
            const lvl = spec.badges[b.id];
            const col = lvl ? LEVEL_COLOR[lvl] : null;
            return (
              <TouchableOpacity key={b.id} onPress={() => cycleBadge(b.id)} style={[styles.badge, col && { borderColor: col, backgroundColor: col + "1F" }]}>
                <Text style={styles.badgeIcon}>{b.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.badgeName, col && { color: theme.colors.textPrimary }]} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <Text style={[styles.badgeLevel, col && { color: col }]}>{lvl ? lvl[0].toUpperCase() + lvl.slice(1) : "—"}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={{ height: 90 + bottomInset }} />
      </ScrollView>

      {/* Price + add */}
      <View style={[styles.footer, { paddingBottom: 10 + bottomInset }, headerEdge]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.footerLabel}>Cost ({100 - DISCOUNT_PCT}% of value)</Text>
          <Text style={[styles.footerPrice, pricing.price > budgetLeft && { color: theme.colors.error }]}>{formatMoney(pricing.price)}</Text>
          {blocked ? <Text style={styles.footerWarn}>{blocked}</Text> : null}
        </View>
        {initial ? (
          <TouchableOpacity style={styles.ghostBtn} onPress={onCancel}>
            <Text style={styles.ghostText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={[styles.addBtn, blocked && styles.addBtnOff]} onPress={save} disabled={!!blocked}>
          <Ionicons name={initial ? "save" : "person-add"} size={18} color={blocked ? theme.colors.textSecondary : theme.colors.primary} />
          <Text style={[styles.addText, blocked && { color: theme.colors.textSecondary }]}>{initial ? "Save" : "Add to squad"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = trackStyles({
  content: { padding: 16 },
  preview: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  previewName: { fontSize: 17, fontWeight: "800", color: theme.colors.textPrimary },
  previewMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  ovrBox: { width: 54, height: 54, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  ovrNum: { fontSize: 22, fontWeight: "900" },
  ovrLabel: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, marginTop: -2 },
  note: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 8, lineHeight: 15 },
  subSection: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary, marginTop: 4, marginBottom: 6 },
  section: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8, letterSpacing: 0.5 },
  input: {
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  card: { backgroundColor: theme.colors.surface, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder, padding: 12, gap: 10 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, flexShrink: 1 },
  // horizontal chip rows: never squeezed by the column, room under the chips
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chipScrollRow: { gap: 6, alignItems: "center", paddingTop: 2, paddingBottom: 6, paddingRight: 4 },
  sectionValue: { textTransform: "none", color: theme.colors.textSecondary, letterSpacing: 0 },
  nationChip: { flexDirection: "row", alignItems: "center", gap: 6 },
  flag: { fontSize: 14, lineHeight: 18 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent + "22" },
  chipText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  roleRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  roleGroup: { width: 40, fontSize: 11, fontWeight: "900" },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  fieldLabel: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  hint: { fontSize: 11, color: theme.colors.textTertiary, marginBottom: 4 },
  stepBtn: { minWidth: 34, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary, paddingHorizontal: 6 },
  stepBtnOff: { opacity: 0.35 },
  stepBtnText: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  stepValue: { minWidth: 34, textAlign: "center", fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  linkBtn: { alignSelf: "flex-end", marginTop: -4 },
  linkText: { fontSize: 11, fontWeight: "700", color: theme.colors.accent },
  swatchRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  lookLabel: { width: 42, fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: theme.colors.accent },
  miniChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  miniChipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  badgeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: {
    width: "48.5%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  badgeIcon: { fontSize: 18 },
  badgeName: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  badgeLevel: { fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  footerLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, textTransform: "uppercase" },
  footerPrice: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  footerWarn: { fontSize: 11, fontWeight: "700", color: theme.colors.warning },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.colors.accent, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  addBtnOff: { backgroundColor: theme.colors.disabled },
  addText: { fontSize: 14, fontWeight: "800", color: theme.colors.primary },
  ghostBtn: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder },
  ghostText: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary },
});
