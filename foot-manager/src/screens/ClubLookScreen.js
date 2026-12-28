/**
 * ClubLookScreen — the club's badge, home / away / keeper kits, and the
 * rebrand desk (Office → Club Look).
 *
 * Badge and kit-style changes are free and can be made any time. Changing
 * the club's NAME or COLOURS (home / away shirt colours) is a rebrand: it
 * costs a large fee scaled to the league's money and the club's balance
 * (kits.rebrandFee) and can only be done once per season. Everything is
 * applied in one go by UPDATE_CLUB_LOOK (kits.applyClubLook).
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import CrestBadge from "../components/crest/CrestBadge";
import BadgeEditor from "../components/crest/BadgeEditor";
import { ColorPicker } from "../components/crest/EditorUI";
import KitEditor from "../components/kit/KitEditor";
import KitView from "../components/kit/KitView";
import { generatedCrestSpec, normalizeCrest, readableOn } from "../utils/crest";
import { teamKits, normalizeKits, keeperClash, quoteClubLook, rebrandFee, kitAutoNew, kitAutoAny, KIT_SLOTS } from "../utils/kits";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";

export default function ClubLookScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  // compact: a phone on its side (slim header and save bar); split: the club's
  // look on the left, the design and rebrand desk on the right
  const { compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const [mode, setMode] = useState("overview"); // overview | badge | kits
  const [draft, setDraft] = useState(() => ({
    name: team?.name || "",
    shortName: team?.shortName || "",
    crest: team?.crest || null,
    kits: teamKits(team),
    useOriginalLogo: false,
  }));

  const quote = useMemo(() => (team ? quoteClubLook(state, draft) : null), [state, draft, team]);
  if (!team) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <Text style={styles.dim}>No club loaded.</Text>
      </View>
    );
  }

  const season = state.currentSeason || 1;
  const fee = rebrandFee(state);
  const usedThisSeason = team.lastRebrandSeason === season;
  const kits = normalizeKits(draft.kits);
  const editCrest = draft.crest || generatedCrestSpec(team.name, team.teamColor);
  const changed = quote && (quote.nameChanged || quote.coloursChanged || quote.crestChanged || quote.kitsChanged);
  const keeperBad = keeperClash(kits).clash;
  // New kits every season: which slots (state.kitAutoNew)
  const auto = kitAutoNew(state);
  const autoAny = kitAutoAny(state);

  const setKitColour = (slot, c) => {
    const k = kits[slot];
    const next = {
      ...k,
      primary: c,
      sleeves: { ...k.sleeves, color: k.sleeves.color === k.primary ? c : k.sleeves.color },
      number: { ...k.number, color: readableOn(c) },
    };
    setDraft((d) => ({ ...d, kits: normalizeKits({ ...kits, [slot]: next }) }));
  };

  const save = () => {
    if (!quote || !changed) return;
    if (keeperBad) {
      Alert.alert("Keeper Kit Clash", "The keeper kit is too close in colour to an outfield kit. Change it before saving.");
      return;
    }
    if (quote.blocked) {
      Alert.alert("Can't Save", quote.reason);
      return;
    }
    const apply = () => {
      dispatch({ type: gameActions.UPDATE_CLUB_LOOK, payload: draft });
      navigation.goBack();
    };
    if (quote.fee > 0) {
      const what = quote.nameChanged && quote.coloursChanged ? "name and colours" : quote.nameChanged ? "name" : "colours";
      Alert.alert(
        "Confirm Rebrand",
        `Changing the club's ${what} costs ${formatMoney(quote.fee)}. You won't be able to change the name or colours again until next season.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: `Pay ${formatMoney(quote.fee)}`, onPress: apply },
        ],
      );
    } else apply();
  };

  if (mode === "badge") {
    return (
      <View style={styles.container}>
        <SubHeader insets={insets} title="Club Badge" onBack={() => setMode("overview")} />
        <BadgeEditor
          value={editCrest}
          onChange={(c) => setDraft((d) => ({ ...d, crest: c, useOriginalLogo: false }))}
          clubName={draft.name || team.name}
          shortName={draft.shortName || team.shortName}
          footer={<DoneBar insets={insets} onPress={() => setMode("overview")} label="Done" note="Badge changes are free" />}
        />
      </View>
    );
  }
  if (mode === "kits") {
    return (
      <View style={styles.container}>
        <SubHeader insets={insets} title="Club Kits" onBack={() => setMode("overview")} />
        <KitEditor
          kits={kits}
          onChange={(k) => setDraft((d) => ({ ...d, kits: k }))}
          crest={draft.crest || editCrest}
          clubName={team.name}
          footer={<DoneBar insets={insets} onPress={() => setMode("overview")} label="Done" note="Changing a home or away shirt colour counts as a colour change" />}
        />
      </View>
    );
  }

  const showCrest = draft.useOriginalLogo ? null : draft.crest;
  // The club's look (badge, kits) and the design / rebrand desk: one column,
  // or side by side in split screen (a phone on its side, a tablet)
  const hero = (
        <View style={[styles.hero]}>
          <View style={[styles.heroGlow, { backgroundColor: kits.home.primary }]} />
          {showCrest ? (
            <CrestBadge spec={showCrest} size={118} />
          ) : (
            <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={draft.useOriginalLogo ? team.originalLogoUrl : team.teamLogoUrl} size={118} />
          )}
          <Text style={styles.heroName} numberOfLines={1}>
            {draft.name || team.name}
          </Text>
          <Text style={styles.heroShort}>{(draft.shortName || "").toUpperCase()}</Text>
          <View style={styles.kitRow}>
            {[
              ["home", "Home", 10],
              ["away", "Away", 7],
              ["keeper", "Keeper", 1],
            ].map(([slot, label, num]) => (
              <TouchableOpacity key={slot} style={styles.kitCell} onPress={() => setMode("kits")}>
                <KitView kit={kits[slot]} size={76} number={num} />
                <Text style={styles.kitLabel}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
  );

  const desk = (
      <>
        {/* Design (free) */}
        <Text style={[styles.section, split && { marginTop: 0 }]}>Design · free</Text>
        <View style={styles.card}>
          <Row icon="shield-half-outline" title="Edit badge" sub={draft.crest ? "Designed badge" : team.teamLogoUrl ? "Using the club's logo — a designed badge replaces it" : "Generated badge"} onPress={() => setMode("badge")} testID="cl-edit-badge" />
          <Row icon="shirt-outline" title="Edit kits" sub="Patterns, sleeves, collars, shorts, socks, numbers" onPress={() => setMode("kits")} testID="cl-edit-kits" />
          {team.originalLogoUrl && (draft.crest || team.crest) && !draft.useOriginalLogo ? (
            <Row icon="refresh" title="Restore original logo" sub="Drop the designed badge" onPress={() => setDraft((d) => ({ ...d, crest: null, useOriginalLogo: true }))} />
          ) : null}
        </View>

        {/* New kits every season (kits.renewSeasonKits): a setting, applied at once */}
        <Text style={styles.section}>New kits every season</Text>
        <View style={styles.card} testID="cl-auto-kits">
          <TouchableOpacity
            style={styles.row}
            onPress={() => dispatch({ type: gameActions.SET_KIT_AUTO_NEW, payload: { slot: "all", on: !autoAny } })}
            testID="cl-auto-kits-all"
          >
            <View style={styles.rowIcon}>
              <Ionicons name="sparkles-outline" size={18} color={theme.colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{autoAny ? "On" : "Off"}</Text>
              <Text style={styles.rowSub} numberOfLines={3}>
                {autoAny
                  ? "Each new season the ticked kits are redesigned (the home shirt keeps the club's colours), replacing your own designs for them. A mail shows the changes."
                  : "The club keeps its kits until you change them."}
              </Text>
            </View>
            <Ionicons name={autoAny ? "toggle" : "toggle-outline"} size={30} color={autoAny ? theme.colors.accent : theme.colors.textTertiary} />
          </TouchableOpacity>
          <View style={styles.autoRow}>
            {KIT_SLOTS.map((slot) => {
              const on = auto[slot];
              return (
                <TouchableOpacity
                  key={slot}
                  style={[styles.autoChip, on && styles.autoChipOn]}
                  onPress={() => dispatch({ type: gameActions.SET_KIT_AUTO_NEW, payload: { slot, on: !on } })}
                  testID={`cl-auto-kit-${slot}`}
                >
                  <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={15} color={on ? theme.colors.accent : theme.colors.textTertiary} />
                  <Text style={[styles.autoChipText, on && { color: theme.colors.textPrimary }]}>{slot === "home" ? "Home" : slot === "away" ? "Away" : "Keeper"}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Rebrand (costly) */}
        <Text style={styles.section}>Rebrand · name & colours</Text>
        <View style={styles.card}>
          <View style={[styles.feeBox, usedThisSeason && { borderColor: theme.colors.rose }]}>
            <Ionicons name={usedThisSeason ? "lock-closed" : "cash-outline"} size={18} color={usedThisSeason ? theme.colors.rose : theme.colors.gold} />
            <View style={{ flex: 1 }}>
              <Text style={styles.feeTitle}>{usedThisSeason ? `Already rebranded in season ${season}` : `Rebrand fee ${formatMoney(fee)}`}</Text>
              <Text style={styles.feeSub}>
                {usedThisSeason ? (
                  "The name and colours can be changed again next season."
                ) : (
                  <>
                    {`Name or colours: ${formatMoney(fee)} · both: ${formatMoney(Math.round(fee * 1.5))}. Once per season. Balance `}
                    <Text style={fundsStyle(team.budget)}>{formatMoney(team.budget || 0)}</Text>.
                  </>
                )}
              </Text>
            </View>
          </View>
          <Text style={styles.label}>Club name</Text>
          <TextInput
            style={[styles.input, usedThisSeason && styles.inputOff]}
            editable={!usedThisSeason}
            value={draft.name}
            onChangeText={(t) => setDraft((d) => ({ ...d, name: t.slice(0, 30) }))}
            maxLength={30}
            testID="cl-name"
          />
          <Text style={styles.label}>Short name</Text>
          <TextInput
            style={[styles.input, { width: 120, letterSpacing: 2, textTransform: "uppercase" }, usedThisSeason && styles.inputOff]}
            editable={!usedThisSeason}
            value={draft.shortName}
            onChangeText={(t) => setDraft((d) => ({ ...d, shortName: t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) }))}
            autoCapitalize="characters"
            maxLength={4}
          />
          {usedThisSeason ? (
            <Text style={[styles.dim, { marginTop: 12 }]}>Colours locked until next season.</Text>
          ) : (
            <View style={{ marginTop: 14 }}>
              <ColorPicker label="Home colour" value={kits.home.primary} onChange={(c) => setKitColour("home", c)} />
              <ColorPicker label="Away colour" value={kits.away.primary} onChange={(c) => setKitColour("away", c)} />
            </View>
          )}
        </View>

        <TouchableOpacity
          style={styles.resetBtn}
          onPress={() => setDraft({ name: team.name, shortName: team.shortName || "", crest: team.crest || null, kits: teamKits(team), useOriginalLogo: false })}
        >
          <Ionicons name="arrow-undo-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={styles.resetText}>Discard changes</Text>
        </TouchableOpacity>
      </>
  );

  const bottomPad = (compact ? 80 : 110) + insets.bottom;
  return (
    <View style={styles.container}>
      <SubHeader insets={insets} title="Club Look" onBack={() => navigation.goBack()} />
      {split ? (
        <SplitPanes
          testID="cl-split"
          leftFlex={0.9}
          left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingBottom: bottomPad }]}>{hero}</ScrollView>}
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingBottom: bottomPad }]} keyboardShouldPersistTaps="handled">
              {desk}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingBottom: 110 + insets.bottom }]} keyboardShouldPersistTaps="handled">
          {/* Hero */}
          {hero}
          {desk}
        </ScrollView>
      )}

      {/* Save bar */}
      <View style={[styles.saveBar, compact && styles.barCompact, { paddingBottom: (compact ? 6 : 12) + insets.bottom }, headerEdge]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.saveTitle}>{!changed ? "No changes" : quote.fee > 0 ? `Rebrand: ${formatMoney(quote.fee)}` : "Free changes"}</Text>
          <Text style={[styles.saveSub, (quote?.blocked && changed) || keeperBad ? { color: theme.colors.rose } : null]} numberOfLines={2}>
            {keeperBad
              ? "Keeper kit clashes with an outfield kit"
              : changed && quote.blocked
                ? quote.reason
                : changed
                  ? [quote.nameChanged && "name", quote.coloursChanged && "colours", quote.crestChanged && "badge", quote.kitsChanged && !quote.coloursChanged && "kits"].filter(Boolean).join(" · ")
                  : "Edit the badge, kits, name or colours"}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.saveBtn, (!changed || quote?.blocked || keeperBad) && styles.saveBtnOff]}
          onPress={save}
          disabled={!changed}
          testID="cl-save"
        >
          <Text style={[styles.saveBtnText, (!changed || quote?.blocked || keeperBad) && { color: theme.colors.textSecondary }]}>Save</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function SubHeader({ insets, title, onBack }) {
  const { compact, headerTop } = useScreenSize(); // a phone on its side: a slim bar
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  return (
    <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
      <TouchableOpacity onPress={onBack} style={[styles.backBtn, compact && styles.backBtnCompact]}>
        <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>{title}</Text>
      <View style={{ width: 40 }} />
    </View>
  );
}

function DoneBar({ insets, onPress, label, note }) {
  const { compact } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  return (
    <View style={[styles.saveBar, compact && styles.barCompact, { position: "relative", paddingBottom: (compact ? 6 : 12) + insets.bottom }, headerEdge]}>
      <Text style={[styles.saveSub, { flex: 1 }]}>{note}</Text>
      <TouchableOpacity style={styles.saveBtn} onPress={onPress}>
        <Text style={styles.saveBtnText}>{label}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Row({ icon, title, sub, onPress, testID }) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} testID={testID}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={theme.colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub} numberOfLines={2}>
          {sub}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
    </TouchableOpacity>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  dim: { fontSize: 12, color: theme.colors.textTertiary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 10,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerCompact: { paddingBottom: 4 },
  backBtnCompact: { width: 34, height: 34 },
  barCompact: { paddingTop: 6 },
  headerTitle: { fontSize: 17, fontWeight: "800", color: theme.colors.textPrimary },
  body: { padding: 16 },
  hero: {
    alignItems: "center",
    paddingVertical: 20,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    overflow: "hidden",
  },
  heroGlow: { position: "absolute", top: -70, width: 300, height: 170, borderRadius: 150, opacity: 0.2 },
  heroName: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 10, maxWidth: "90%" },
  heroShort: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 3, marginTop: 2 },
  kitRow: { flexDirection: "row", alignItems: "flex-end", gap: 18, marginTop: 14 },
  kitCell: { alignItems: "center" },
  kitLabel: { fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary, marginTop: 4, textTransform: "uppercase", letterSpacing: 0.6 },
  section: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 22,
    marginBottom: 8,
  },
  card: { borderRadius: 16, padding: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft },
  rowTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  rowSub: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 1 },
  feeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.gold,
    backgroundColor: theme.colors.goldSoft,
    marginBottom: 6,
  },
  feeTitle: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  feeSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, lineHeight: 15 },
  label: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase", letterSpacing: 0.8, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: theme.colors.secondary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  inputOff: { opacity: 0.5 },
  autoRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  autoChip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.secondary },
  autoChipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  autoChipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary },
  resetBtn: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 6, marginTop: 18, padding: 8 },
  resetText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  saveBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  saveTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  saveSub: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  saveBtn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  saveBtnOff: { backgroundColor: theme.colors.disabled },
  saveBtnText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
});
