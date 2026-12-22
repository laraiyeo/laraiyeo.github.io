import React, { useEffect, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { offersStale } from "../utils/jobSecurity";
import { foreignJobNeeds } from "../utils/foreignJob";
import { onOpenJobCentre } from "./jobCentre";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";
import ModalSides from "./ModalSides";

const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const TIER_COLOR = { reach: "#F5B942", fit: "#22C55E", safe: "#5AA9F0" };

/**
 * The Job Centre: the clubs that made the sacked manager an offer
 * (jobSecurity.allJobOffers). It doesn't pop up on the sacking: it opens from
 * the Continue button ("Job Centre", components/jobCentre.js) and can be put
 * off ("Later") to look round the squad or the mail first — but the career
 * can't go on until a club is chosen. No appeal or new career from here.
 * Picking a club asks for confirmation first.
 * Offers from abroad (foreign: true) move the career to that league at once
 * (utils/foreignJob.switchLeague): its squads are loaded before the switch.
 */
export default function SackedModal({ navigationRef }) {
  const { state, dispatch } = useGame();
  const [route, setRoute] = useState(null);
  const [picked, setPicked] = useState(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => onOpenJobCentre(() => setOpen(true)), []);
  useEffect(() => {
    if (!navigationRef?.addListener) return undefined;
    return navigationRef.addListener("state", () => setRoute(navigationRef.getCurrentRoute?.()?.name || null));
  }, [navigationRef]);
  const sacked = state.sacked;
  const stale = !!sacked && offersStale(state);
  // Old saves (fewer offers, none from abroad): get the full set
  useEffect(() => {
    if (stale) dispatch({ type: gameActions.REFRESH_JOB_OFFERS });
  }, [stale, dispatch]);
  useEffect(() => {
    if (!sacked) {
      setPicked(null);
      setOpen(false);
    }
  }, [sacked]);
  // Step aside while the manager is picking a new career
  if (!sacked || !open || !state.playerTeam || route === "LeagueSelect" || route === "CustomTeam") return null;
  const team = (id) => (state.teams || []).find((t) => String(t.id) === String(id));
  const offers = Array.isArray(sacked.offers) ? sacked.offers : [];
  const choice = picked != null ? offers.find((o) => String(o.teamId) === String(picked)) : null;
  const why = sacked.reason === "review" ? "after your position was under review and board confidence didn't recover" : "after board confidence hit zero";

  const done = () => {
    if (navigationRef?.isReady?.()) navigationRef.navigate("Main", { screen: "Home" });
  };
  const take = async (o) => {
    if (loading) return;
    const need = o.foreign ? foreignJobNeeds(state, o.teamId) : { dbIds: [] };
    if (!need.dbIds.length) {
      setPicked(null);
      dispatch({ type: gameActions.TAKE_JOB, payload: { teamId: o.teamId } });
      done();
      return;
    }
    // A new league: its clubs' squads come from the database first
    setLoading(true);
    let rows = [];
    try {
      rows = await require("../utils/database").getPlayersForTeams(need.dbIds);
    } catch (e) {
      console.warn("Loading the new league's squads failed:", e);
    }
    setLoading(false);
    setPicked(null);
    dispatch({ type: gameActions.TAKE_JOB, payload: { teamId: o.teamId, rows } });
    done();
  };
  const home = offers.filter((o) => !o.foreign);
  const abroad = offers.filter((o) => o.foreign);
  const renderOffer = (o) => {
    const t = team(o.teamId);
    const sel = choice && String(choice.teamId) === String(o.teamId);
    const tc = TIER_COLOR[o.tier] || theme.colors.textTertiary;
    return (
      <TouchableOpacity
        key={String(o.teamId)}
        testID={`job-${o.teamId}`}
        style={[styles.offer, sel && styles.offerSel]}
        activeOpacity={0.85}
        disabled={loading}
        onPress={() => setPicked(o.teamId)}
      >
        <TeamBadge teamName={t?.name || o.name} teamColor={t?.teamColor || o.color} logoUrl={t?.teamLogoUrl || o.logo} size={34} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {!!o.foreign && !!o.flag && <Text style={{ fontSize: 13 }}>{o.flag}</Text>}
            <Text style={styles.offerName} numberOfLines={1}>{t?.name || o.name}</Text>
            {!!o.tierLabel && <Text style={[styles.tier, { color: tc, borderColor: tc }]}>{o.tierLabel}</Text>}
          </View>
          <Text style={styles.dim} numberOfLines={1}>
            {o.league ? `${o.league} · ` : ""}{o.position ? `${ord(o.position)} · ` : ""}squad {o.strength} OVR
          </Text>
          {!!o.reason && <Text style={styles.reason} numberOfLines={2}>“{o.reason}”</Text>}
        </View>
        <Ionicons name={sel ? "radio-button-on" : "radio-button-off"} size={18} color={sel ? theme.colors.accent : theme.colors.textTertiary} />
      </TouchableOpacity>
    );
  };

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={() => !loading && setOpen(false)}><ModalSides>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="sacked-modal">
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ paddingBottom: 14 }}>
            <View style={styles.head}>
              <View style={styles.icon}>
                <Ionicons name="briefcase" size={22} color="#F0526B" />
              </View>
              <Text style={styles.kicker}>{sacked.reason === "insolvency" ? "A NEW CLUB" : "BOARD DECISION"}</Text>
              <Text style={styles.title}>{sacked.reason === "insolvency" ? "You've moved on" : "You've been sacked"}</Text>
              <Text style={styles.body}>
                {sacked.reason === "insolvency"
                  ? `You left ${sacked.teamName} in the red at the end of season ${sacked.season}. Your next board know it: their confidence in you starts lower than usual.`
                  : `${sacked.teamName} have dismissed you ${why} (season ${sacked.season}, week ${sacked.week}).`}
              </Text>
              <Text style={[styles.body, { marginTop: 6, fontWeight: "700", color: theme.colors.textPrimary }]}>Choose your next club to carry on your career.</Text>
              <Text style={[styles.dim, { marginTop: 4, textAlign: "center" }]}>The season can't go on until you do — take your time.</Text>
            </View>

            <Text style={styles.section}>{abroad.length ? "Job offers at home" : "Job offers"}</Text>
            {offers.length === 0 && <Text style={[styles.dim, { paddingHorizontal: 16 }]}>Your agent is ringing round the clubs…</Text>}
            {home.map(renderOffer)}
            {abroad.length > 0 && (
              <>
                <Text style={styles.section} testID="job-abroad">Job offers abroad</Text>
                <Text style={[styles.dim, { paddingHorizontal: 16 }]}>Your career moves to their league straight away: you take over their remaining fixtures, cup and European ties.</Text>
                {abroad.map(renderOffer)}
              </>
            )}

            {choice ? (
              <View style={styles.confirm} testID="job-confirm">
                <Text style={styles.confirmText}>
                  Take over at <Text style={{ fontWeight: "900", color: theme.colors.textPrimary }}>{team(choice.teamId)?.name || choice.name}</Text>
                  {choice.foreign ? ` in the ${choice.league}${choice.country ? ` (${choice.country})` : ""}` : ""}? You'll start with new staff, facilities and objectives.
                  {choice.foreign ? " Your career switches league mid-season: you play the rest of their season, and your old league carries on without you." : ""}
                </Text>
                <View style={styles.actions}>
                  <TouchableOpacity testID="job-cancel" style={styles.secondary} disabled={loading} onPress={() => setPicked(null)}>
                    <Text style={styles.secondaryText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="job-accept" style={[styles.primary, loading && { opacity: 0.7 }]} disabled={loading} onPress={() => take(choice)}>
                    {loading ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="checkmark" size={15} color="#fff" />}
                    <Text style={styles.primaryText}>{loading ? "Moving abroad…" : "Accept job"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              offers.length > 0 && <Text style={[styles.dim, { textAlign: "center", marginTop: 12 }]}>Tap a club to review the offer.</Text>
            )}
            {!choice && (
              <TouchableOpacity testID="job-later" style={[styles.secondary, { marginHorizontal: 14, marginTop: 12 }]} onPress={() => setOpen(false)}>
                <Ionicons name="time-outline" size={15} color={theme.colors.textPrimary} />
                <Text style={styles.secondaryText}>Later</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

const styles = trackStyles({
  backdrop: { flex: 1, backgroundColor: "rgba(7,7,7,0.88)", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 440, maxHeight: "100%", backgroundColor: theme.colors.cardBackground, borderRadius: theme.borderRadius.lg, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong },
  head: { alignItems: "center", padding: 20, backgroundColor: "rgba(240,82,107,0.08)" },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(240,82,107,0.15)", marginBottom: 10 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: theme.colors.textTertiary },
  title: { fontSize: 21, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary, textAlign: "center", marginTop: 8 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 4, paddingHorizontal: 16 },
  offer: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 14, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  offerSel: { borderColor: theme.colors.accent },
  offerName: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary, flexShrink: 1 },
  tier: { fontSize: 9, fontWeight: "900", letterSpacing: 0.5, textTransform: "uppercase", borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: "hidden" },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  reason: { fontSize: 11, fontStyle: "italic", color: theme.colors.textSecondary, marginTop: 2 },
  confirm: { marginHorizontal: 14, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  confirmText: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary, textAlign: "center" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  secondary: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder },
  secondaryText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  primary: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 13, fontWeight: "900", color: "#fff" },
});
