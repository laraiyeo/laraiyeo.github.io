import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import { PlayerFace } from "../components/UI";
import { faceTraits, SKIN, HAIR } from "../components/GeneratedFace";
import { divisionLabel, ordinal, clubRoom, CLUB_LIMIT } from "./utCore";
import {
  MP_POSITIONS,
  MP_STYLES,
  MP_NATIONS,
  MP_HAIR_STYLES,
  MP_START_OVR,
  MP_MAX_OVR,
  STAR_BANDS,
  FINISH_STARS,
  divisionStarBonus,
  starCost,
  starsForFinish,
  buildMyPlayerCard,
  findLookSeed,
  myPlayerStats,
  myPlayerTotals,
  normMyPlayer,
  trophyCabinet,
} from "./utCareer";

const TROPHY_COLOR = { gold: "#FFC94A", silver: "#D5DCE6", bronze: "#D9A066" };
const STAT_KEYS = [
  ["pac", "PAC"],
  ["sho", "SHO"],
  ["pas", "PAS"],
  ["dri", "DRI"],
  ["def", "DEF"],
  ["phy", "PHY"],
];
const DEFAULT_LOOK = { skin: 2, hair: 0, hairStyle: 1, beard: false };

/** Skin / hair colour / hair style / beard picker with a live face preview. */
function LookPicker({ look, onChange, seed }) {
  const set = (patch) => onChange({ ...look, ...patch });
  return (
    <View style={styles.lookWrap}>
      <PlayerFace name="Preview" playerId={seed} size={76} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={styles.swatchRow}>
          <Text style={styles.lookLabel}>SKIN</Text>
          {SKIN.map((c, i) => (
            <TouchableOpacity key={c} testID={`mp-skin-${i}`} onPress={() => set({ skin: i })} style={[styles.swatch, { backgroundColor: c }, look.skin === i && styles.swatchOn]} />
          ))}
        </View>
        <View style={styles.swatchRow}>
          <Text style={styles.lookLabel}>HAIR</Text>
          {HAIR.map((c, i) => (
            <TouchableOpacity key={c} testID={`mp-hair-${i}`} onPress={() => set({ hair: i })} style={[styles.swatch, { backgroundColor: c }, look.hair === i && styles.swatchOn]} />
          ))}
        </View>
        <View style={[styles.swatchRow, { flexWrap: "wrap" }]}>
          <Text style={styles.lookLabel}>STYLE</Text>
          {MP_HAIR_STYLES.map((h, i) => (
            <TouchableOpacity key={h} onPress={() => set({ hairStyle: i })} style={[styles.miniChip, look.hairStyle === i && styles.chipOn]}>
              <Text style={[styles.miniChipText, look.hairStyle === i && { color: theme.colors.accent }]}>{h}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity onPress={() => set({ beard: !look.beard })} style={[styles.miniChip, look.beard && styles.chipOn]} testID="mp-beard">
            <Text style={[styles.miniChipText, look.beard && { color: theme.colors.accent }]}>Beard</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function Chips({ items, value, onPick, testPrefix }) {
  return (
    <View style={styles.chipWrap}>
      {items.map((it) => (
        <TouchableOpacity key={it.id} testID={`${testPrefix}-${it.id}`} onPress={() => onPick(it.id)} style={[styles.chip, value === it.id && styles.chipOn]}>
          <Text style={[styles.chipText, value === it.id && { color: theme.colors.accent }]}>{it.label}</Text>
          {it.sub ? <Text style={styles.chipSub}>{it.sub}</Text> : null}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const useLookSeed = (look, salt) => useMemo(() => findLookSeed(look, faceTraits, { SKIN, HAIR }, salt), [look.skin, look.hair, look.hairStyle, look.beard, salt]); // eslint-disable-line react-hooks/exhaustive-deps

/** First visit: name, position, play style, nation and look. */
function CreatePlayer() {
  const { ut, dispatch } = useUT();
  const [name, setName] = useState("");
  const [role, setRole] = useState("ST");
  const [style, setStyle] = useState("balanced");
  const [nat, setNat] = useState("England");
  const [look, setLook] = useState(DEFAULT_LOOK);
  const faceSeed = useLookSeed(look, "mp");
  const preview = buildMyPlayerCard({ uid: "preview", name: name.trim() || "Your Name", role, style, nat, faceSeed, ovr: MP_START_OVR }, ut.clubName);
  const full = clubRoom(ut) <= 0;

  const create = () => {
    if (!name.trim()) {
      Alert.alert("Name your player", "Give your player a name first.");
      return;
    }
    if (full) {
      Alert.alert("Club full", `Your player takes a club slot (${CLUB_LIMIT} max). Quick sell, list or combine a player in the Club tab first.`);
      return;
    }
    dispatch({ type: "MYPLAYER_CREATE", spec: { name: name.trim(), role, style, nat, look, faceSeed }, at: Date.now() });
  };

  return (
    <View testID="mp-create">
      <LinearGradient colors={["#3A2A0B", "#101A30"]} style={[styles.hero]}>
        <Text style={styles.kicker}>CAREER MODE</Text>
        <Text style={styles.heroTitle}>Create your player</Text>
        <Text style={styles.heroDim}>
          He joins your club at {MP_START_OVR} OVR and can never be sold. The only way to make him better: finish in the top 3 of Division Rivals to earn stars, then spend them on overall.
        </Text>
      </LinearGradient>
      <View style={styles.createTop}>
        <UTCard card={preview} size="md" />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.lookLabel}>NAME</Text>
          <TextInput
            testID="mp-name"
            value={name}
            onChangeText={setName}
            placeholder="Player name"
            placeholderTextColor={theme.colors.textTertiary}
            style={styles.input}
            maxLength={24}
          />
          <Text style={styles.dim}>
            {preview.roles} · {preview.nat}
          </Text>
          <View style={styles.statLine}>
            {(preview.gk || STAT_KEYS.map(([k, l]) => [l, preview[k]])).map(([l, v]) => (
              <View key={l} style={styles.statCell}>
                <Text style={styles.statVal}>{v}</Text>
                <Text style={styles.statKey}>{l}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      <Text style={styles.section}>Position</Text>
      <Chips items={MP_POSITIONS.map((p) => ({ id: p.id, label: p.id, sub: p.label }))} value={role} onPick={setRole} testPrefix="mp-pos" />
      <Text style={styles.section}>Play style</Text>
      <Chips items={MP_STYLES.map((s) => ({ id: s.id, label: s.label, sub: s.desc }))} value={style} onPick={setStyle} testPrefix="mp-style" />
      <Text style={styles.section}>Nation</Text>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {MP_NATIONS.map((n) => (
          <TouchableOpacity key={n} onPress={() => setNat(n)} style={[styles.chip, nat === n && styles.chipOn]}>
            <Text style={[styles.chipText, nat === n && { color: theme.colors.accent }]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <Text style={styles.section}>Look</Text>
      <LookPicker look={look} onChange={setLook} seed={faceSeed} />
      {full && <Text style={[styles.dim, { color: theme.colors.rose }]}>Your club is full ({CLUB_LIMIT}/{CLUB_LIMIT}): make room for him first.</Text>}
      <TouchableOpacity testID="mp-create-btn" style={[styles.bigBtn, (!name.trim() || full) && { opacity: 0.5 }]} onPress={create}>
        <Ionicons name="person-add" size={16} color="#FFFFFF" />
        <Text style={styles.bigBtnText}>Sign {name.trim() || "your player"}</Text>
      </TouchableOpacity>
      <Text style={styles.dim}>Position and play style are permanent. You can rename him or change his look later.</Text>
    </View>
  );
}

/** Name / look / nation editor for an existing player. */
function EditPlayer({ mp, onDone }) {
  const { dispatch } = useUT();
  const [name, setName] = useState(mp.name);
  const [nat, setNat] = useState(mp.nat || "England");
  const [look, setLook] = useState(mp.look || DEFAULT_LOOK);
  const faceSeed = useLookSeed(look, "mp");
  return (
    <View style={styles.card} testID="mp-edit">
      <Text style={styles.lookLabel}>NAME</Text>
      <TextInput value={name} onChangeText={setName} style={styles.input} maxLength={24} placeholderTextColor={theme.colors.textTertiary} />
      <Text style={[styles.lookLabel, { marginTop: 10 }]}>NATION</Text>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
        {MP_NATIONS.map((n) => (
          <TouchableOpacity key={n} onPress={() => setNat(n)} style={[styles.chip, nat === n && styles.chipOn]}>
            <Text style={[styles.chipText, nat === n && { color: theme.colors.accent }]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <LookPicker look={look} onChange={setLook} seed={faceSeed} />
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <TouchableOpacity
          style={[styles.bigBtn, { flex: 1, marginTop: 0 }]}
          testID="mp-edit-save"
          onPress={() => {
            dispatch({ type: "MYPLAYER_EDIT", patch: { name, nat, look, faceSeed } });
            onDone();
          }}
        >
          <Text style={styles.bigBtnText}>Save</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onDone}>
          <Text style={styles.ghostText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function StatBox({ label, value, testID }) {
  return (
    <View style={styles.statBox} testID={testID}>
      <Text style={styles.statBoxVal}>{value}</Text>
      <Text style={styles.statKey}>{label}</Text>
    </View>
  );
}

export default function CareerPlayerView() {
  const { ut, dispatch } = useUT();
  const [editing, setEditing] = useState(false);
  if (!ut.myPlayer) return <CreatePlayer />;
  const mp = normMyPlayer(ut.myPlayer);
  const card = ut.cards[mp.uid] || buildMyPlayerCard(mp, ut.clubName);
  const ovr = card.ovr;
  const cost = starCost(ovr);
  const maxed = ovr >= MP_MAX_OVR;
  const canUp = !maxed && mp.stars >= cost;
  const nextStats = maxed ? null : myPlayerStats(mp.role, mp.style, ovr + 1);
  const totals = myPlayerTotals(mp);
  const cabinet = trophyCabinet(mp.trophies);
  const inXI = (ut.squad?.xi || []).includes(mp.uid);
  const curStats = card.gk || STAT_KEYS.map(([k, l]) => [l, card[k]]);
  const nxtStats = nextStats ? nextStats.gk || STAT_KEYS.map(([k, l]) => [l, nextStats[k]]) : null;
  const notice = mp.notice;

  return (
    <View testID="mp-view">
      {notice && (
        <TouchableOpacity style={styles.notice} onPress={() => dispatch({ type: "MYPLAYER_ACK" })} testID="mp-notice">
          <Ionicons name={notice.trophy ? "trophy" : "star"} size={20} color={theme.colors.gold} />
          <View style={{ flex: 1 }}>
            <Text style={styles.noticeTitle}>
              Season over: {notice.label}
              {notice.stars ? ` · +${notice.stars}★` : ""}
            </Text>
            <Text style={styles.dim}>
              {notice.stars
                ? `${notice.trophy ? `${notice.trophy.title} trophy added to the cabinet. ` : ""}Spend your stars below to raise ${mp.name}'s overall.`
                : "No stars this time: finish in the top 3 to earn them."}
            </Text>
          </View>
          <Ionicons name="close" size={16} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      )}

      <LinearGradient colors={["#3A2A0B", "#101A30"]} style={styles.profile}>
        <UTCard card={card} size="lg" testID="mp-card" />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={styles.kicker}>MY PLAYER</Text>
          <Text style={styles.heroTitle} numberOfLines={2}>{mp.name}</Text>
          <Text style={styles.heroDim}>{card.roles} · {card.nat}</Text>
          <Text style={styles.heroDim}>{inXI ? "In your starting XI" : "Not in your starting XI: add him in the Squad tab"}</Text>
          <View style={styles.starPill} testID="mp-stars">
            <Ionicons name="star" size={13} color={theme.colors.gold} />
            <Text style={styles.starPillText}>{mp.stars} star{mp.stars === 1 ? "" : "s"}</Text>
          </View>
          <View style={styles.lockRow}>
            <Ionicons name="lock-closed" size={11} color="rgba(255,255,255,0.6)" />
            <Text style={styles.heroDim}>Can't be sold, listed, trained or used in SBCs</Text>
          </View>
          <TouchableOpacity onPress={() => setEditing(!editing)} style={styles.editBtn} testID="mp-edit-btn">
            <Ionicons name="create" size={12} color="#FFFFFF" />
            <Text style={styles.editText}>{editing ? "Close editor" : "Edit name & look"}</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
      {editing && <EditPlayer mp={mp} onDone={() => setEditing(false)} />}

      <Text style={styles.section}>Upgrade</Text>
      <View style={styles.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={styles.bigOvr}>{ovr}</Text>
          {!maxed && <Ionicons name="arrow-forward" size={18} color={theme.colors.textTertiary} />}
          {!maxed && <Text style={[styles.bigOvr, { color: theme.colors.accent }]}>{ovr + 1}</Text>}
          <TouchableOpacity testID="mp-upgrade" disabled={!canUp} onPress={() => dispatch({ type: "MYPLAYER_UPGRADE" })} style={[styles.upBtn, !canUp && { opacity: 0.45 }]}>
            <Ionicons name="star" size={14} color="#111111" />
            <Text style={styles.upText}>{maxed ? "Maxed out" : `+1 OVR · ${cost}★`}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.statLine}>
          {curStats.map(([l, v], i) => (
            <View key={l} style={styles.statCell}>
              <Text style={styles.statVal}>{v}</Text>
              {nxtStats && nxtStats[i][1] > v ? <Text style={styles.statUp}>+{nxtStats[i][1] - v}</Text> : <Text style={styles.statUp}> </Text>}
              <Text style={styles.statKey}>{l}</Text>
            </View>
          ))}
        </View>
        <View style={styles.bands}>
          {STAR_BANDS.map((b) => {
            const on = ovr >= b.from && ovr <= b.to;
            return (
              <View key={b.from} style={[styles.band, on && styles.bandOn]}>
                <Text style={[styles.bandRange, on && { color: theme.colors.accent }]}>{b.from}–{b.to + 1}</Text>
                <Text style={styles.bandCost}>{b.cost}★ each</Text>
              </View>
            );
          })}
        </View>
        <Text style={styles.dim}>
          Every point of overall lifts all of his attributes. Stars earned: {mp.starsEarned} · spent: {mp.starsSpent}.
        </Text>
      </View>

      <Text style={styles.section}>Earning stars</Text>
      <View style={styles.card}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[1, 2, 3].map((p) => (
            <View key={p} style={[styles.earnBox, { borderColor: TROPHY_COLOR[p === 1 ? "gold" : p === 2 ? "silver" : "bronze"] }]}>
              <Text style={styles.earnPlace}>{ordinal(p)}</Text>
              <Text style={styles.earnStars}>{starsForFinish(p, ut.division)}★</Text>
            </View>
          ))}
        </View>
        <Text style={styles.dim}>
          Division Rivals season finishes in {divisionLabel(ut.division)} ({FINISH_STARS[1]}/{FINISH_STARS[2]}/{FINISH_STARS[3]} base{divisionStarBonus(ut.division) ? ` + ${divisionStarBonus(ut.division)} division bonus` : ""}). Higher divisions add bonus stars: Div 6–4 +1, Div 3–1 +2, Elite +3. Every top-3 finish also adds a trophy.
        </Text>
      </View>

      <Text style={styles.section}>Career stats</Text>
      <View style={styles.statsRow}>
        <StatBox label="APPS" value={totals.apps} testID="mp-apps" />
        <StatBox label="GOALS" value={totals.goals} testID="mp-goals" />
        <StatBox label="ASSISTS" value={totals.assists} testID="mp-assists" />
        <StatBox label="MOTM" value={totals.motm} />
        <StatBox label="AVG RTG" value={totals.avgRating ? totals.avgRating.toFixed(1) : "–"} />
      </View>
      <View style={[styles.card, { marginTop: 8 }]}>
        {[
          ["Division Rivals", mp.rivals],
          ["3v3 Ladder", mp.ladder],
          ["This season", mp.season],
        ].map(([label, l]) => (
          <View key={label} style={styles.splitRow}>
            <Text style={styles.splitLabel}>{label}</Text>
            <Text style={styles.splitVal}>
              {l.apps} apps · {l.goals} G · {l.assists} A
            </Text>
          </View>
        ))}
      </View>

      <Text style={styles.section}>Trophy cabinet</Text>
      <View style={styles.card} testID="mp-trophies">
        {cabinet.length ? (
          <View style={styles.cabinet}>
            {cabinet.map((t) => (
              <View key={t.title} style={styles.trophy}>
                <Ionicons name={t.kind === "gold" ? "trophy" : "medal"} size={28} color={TROPHY_COLOR[t.kind]} />
                <Text style={styles.trophyTitle} numberOfLines={2}>{t.title}</Text>
                {t.count > 1 && <Text style={styles.trophyCount}>×{t.count}</Text>}
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.dim, { marginTop: 0 }]}>No trophies yet. Finish in the top 3 of a Rivals season to win one.</Text>
        )}
      </View>

      {mp.seasons.length > 0 && (
        <>
          <Text style={styles.section}>Seasons</Text>
          <View style={styles.card}>
            {mp.seasons.slice(0, 12).map((s, i) => (
              <View key={i} style={styles.splitRow}>
                <Text style={styles.splitLabel}>
                  {ordinal(s.position)} · {divisionLabel(s.division)}
                </Text>
                <Text style={styles.splitVal}>
                  {s.apps} apps · {s.goals} G · {s.assists} A{s.stars ? ` · +${s.stars}★` : ""}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = trackStyles({
  hero: { borderRadius: 16, padding: 14 },
  profile: { borderRadius: 16, padding: 12, flexDirection: "row", gap: 12, alignItems: "center" },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.6)" },
  heroTitle: { fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  heroDim: { fontSize: 11, color: "rgba(255,255,255,0.7)", lineHeight: 16, flexShrink: 1 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  card: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 6 },
  createTop: { flexDirection: "row", gap: 12, marginTop: 12, alignItems: "flex-start" },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceSecondary,
    color: theme.colors.textPrimary,
    fontSize: 14,
    fontWeight: "700",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  chipSub: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  miniChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  miniChipText: { fontSize: 10.5, fontWeight: "800", color: theme.colors.textPrimary },
  lookWrap: { flexDirection: "row", gap: 12, alignItems: "center", marginTop: 6 },
  lookLabel: { fontSize: 9.5, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, minWidth: 38 },
  swatchRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: theme.colors.accent, transform: [{ scale: 1.12 }] },
  bigBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14, paddingVertical: 13, borderRadius: 12, backgroundColor: theme.colors.accent },
  bigBtnText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  ghostBtn: { paddingHorizontal: 16, justifyContent: "center", borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  ghostText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  statLine: { flexDirection: "row", gap: 4, marginTop: 8 },
  statCell: { flex: 1, alignItems: "center", paddingVertical: 4, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  statVal: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  statUp: { fontSize: 9, fontWeight: "900", color: theme.colors.accent },
  statKey: { fontSize: 8.5, fontWeight: "800", letterSpacing: 0.6, color: theme.colors.textTertiary },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginBottom: 10, borderRadius: 14, backgroundColor: theme.colors.goldSoft, borderWidth: 1, borderColor: theme.colors.gold },
  noticeTitle: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  starPill: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(255,201,74,0.18)", marginTop: 4 },
  starPillText: { fontSize: 12, fontWeight: "900", color: theme.colors.gold },
  lockRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  editBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 4 },
  editText: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  bigOvr: { fontSize: 30, fontWeight: "900", color: theme.colors.textPrimary },
  upBtn: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.gold },
  upText: { fontSize: 13, fontWeight: "900", color: "#111111" },
  bands: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  band: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  bandOn: { borderColor: theme.colors.accent },
  bandRange: { fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  bandCost: { fontSize: 9.5, fontWeight: "700", color: theme.colors.gold },
  earnBox: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, borderWidth: 1, backgroundColor: theme.colors.surfaceSecondary },
  earnPlace: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  earnStars: { fontSize: 18, fontWeight: "900", color: theme.colors.gold },
  statsRow: { flexDirection: "row", gap: 6 },
  statBox: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  statBoxVal: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  splitRow: { flexDirection: "row", alignItems: "center", paddingVertical: 4, gap: 8 },
  splitLabel: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary, flexShrink: 1 },
  splitVal: { marginLeft: "auto", fontSize: 11.5, fontWeight: "700", color: theme.colors.textTertiary },
  cabinet: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  trophy: { width: 92, alignItems: "center", paddingVertical: 8, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  trophyTitle: { fontSize: 10, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center", marginTop: 4, paddingHorizontal: 4 },
  trophyCount: { fontSize: 11, fontWeight: "900", color: theme.colors.gold, marginTop: 2 },
});
