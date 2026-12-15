import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  Pressable,
  TextInput,
  Alert,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import {
  loanActions,
  loanListing,
  loanedOut,
  canListForLoan,
  listingWeeksLeft,
  MAX_LOANS_OUT,
} from "../utils/loans";

const money = (n) => (Math.abs(n || 0) >= 1e6 ? `$${((n || 0) / 1e6).toFixed(1)}M` : `$${Math.round((n || 0) / 1000)}K`);
// (Alert is mapped onto window.confirm on web by utils/webAlert.js)
const confirmAction = (title, message, okLabel, onOk) => {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: okLabel, onPress: onOk },
  ]);
};

export default function TeamManagementScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const [sellPlayer, setSellPlayer] = useState(null);
  const [sellStep, setSellStep] = useState(0); // 0=set price, 1=offers
  const [askingPrice, setAskingPrice] = useState("");
  const [buyerOffers, setBuyerOffers] = useState([]);
  const [loanSheetId, setLoanSheetId] = useState(null);

  const players = playerTeam?.players || [];
  const outOnLoan = useMemo(() => loanedOut(state), [state.teams, state.playerTeam]);
  const listedCount = players.filter((p) => loanListing(state, p.id)).length;

  // ── Sell Logic ──
  const openSell = (player) => {
    if (player?.isLoan) return; // on loan from another club
    setSellPlayer(player);
    setSellStep(0);
    setAskingPrice(String(Math.round(player.value / 100000) / 10));
    setBuyerOffers([]);
  };

  const generateBuyerOffers = () => {
    const price = (parseFloat(askingPrice) || 0) * 1000000;
    if (price <= 0) {
      Alert.alert("Invalid Price", "Please enter a valid asking price.");
      return;
    }
    // Generate 2-4 interested teams with offers
    const otherTeams = state.teams.filter((t) => t.id !== state.playerTeam && !t.guest);
    const numOffers = 2 + Math.floor(Math.random() * 3);
    const shuffled = [...otherTeams].sort(() => Math.random() - 0.5);
    const offers = shuffled.slice(0, numOffers).map((team) => {
      // Offers are typically 60-100% of asking price
      const ratio = 0.6 + Math.random() * 0.4;
      const willPayFull = Math.random() < 0.15; // 15% chance of full price
      const offerAmount = willPayFull ? price : Math.round(price * ratio);
      return {
        teamId: team.id,
        teamName: team.name || team.displayName,
        teamColor: team.teamColor || theme.colors.accent,
        teamLogoUrl: team.teamLogoUrl,
        amount: offerAmount,
      };
    });
    offers.sort((a, b) => b.amount - a.amount);
    setBuyerOffers(offers);
    setSellStep(1);
  };

  const acceptSellOffer = (offer) => {
    if (!sellPlayer) return;
    const buyer = state.teams.find((t) => t.id === offer.teamId);
    // Remove player from team
    dispatch({
      type: "UPDATE_TEAM_PLAYERS",
      payload: { teamId: state.playerTeam, players: playerTeam.players.filter((p) => p.id !== sellPlayer.id) },
    });
    // He joins the buying club (he used to vanish from the game)
    if (buyer) {
      const history = (sellPlayer.teamHistory || []).map((h, i, arr) =>
        i === arr.length - 1 && !h.endSeason ? { ...h, endSeason: state.currentSeason, endWeek: state.currentWeek } : h,
      );
      dispatch({
        type: "UPDATE_TEAM_PLAYERS",
        payload: {
          teamId: buyer.id,
          players: [
            ...buyer.players.filter((p) => p.id !== sellPlayer.id),
            {
              ...sellPlayer,
              teamId: buyer.id,
              teamName: buyer.name,
              lastTransferSeason: state.currentSeason,
              teamHistory: [
                ...history,
                { teamId: buyer.id, teamName: buyer.name, teamColor: buyer.teamColor || "", teamLogoUrl: buyer.teamLogoUrl || "", startSeason: state.currentSeason, startWeek: state.currentWeek },
              ],
            },
          ],
        },
      });
    }
    if (loanListing(state, sellPlayer.id)) dispatch({ type: loanActions.CANCEL_LOAN_LISTING, payload: { playerId: sellPlayer.id } });
    // Add funds
    dispatch({
      type: "UPDATE_TEAM_BUDGET",
      payload: { teamId: state.playerTeam, amount: offer.amount },
    });
    // Record finance
    dispatch({
      type: "ADD_FINANCE",
      payload: {
        id: `fin_sell_${sellPlayer.id}_${Date.now()}`,
        type: "transfer_out",
        description: `Sold ${sellPlayer.name} to ${offer.teamName}`,
        amount: offer.amount,
        balance: playerTeam.budget + offer.amount,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    // Record transfer history
    dispatch({
      type: "ADD_TRANSFER_HISTORY",
      payload: {
        type: "OUT",
        playerName: sellPlayer.name,
        playerId: sellPlayer.id,
        fromTeam: playerTeam.name || playerTeam.displayName,
        fromTeamId: state.playerTeam,
        toTeam: offer.teamName,
        toTeamId: offer.teamId,
        amount: offer.amount,
        season: state.currentSeason,
        week: state.currentWeek,
      },
    });
    // Send mail
    dispatch({
      type: "ADD_MAIL",
      payload: {
        id: `mail_sell_${sellPlayer.id}_${Date.now()}`,
        subject: `Player Sold: ${sellPlayer.name}`,
        body: `${sellPlayer.name} (${sellPlayer.position}, ${sellPlayer.overall} OVR) has been sold to ${offer.teamName} for $${(offer.amount / 1000000).toFixed(1)}M. The funds have been added to your budget.`,
        type: "transfer",
        playerId: sellPlayer.id,
        data: {
          kind: "transfer",
          direction: "out",
          playerId: sellPlayer.id,
          player: { id: sellPlayer.id, name: sellPlayer.name, position: sellPlayer.position, age: sellPlayer.age, overall: sellPlayer.overall, value: sellPlayer.value, wage: sellPlayer.wage },
          fee: offer.amount,
          from: { id: playerTeam.id, name: playerTeam.name, color: playerTeam.teamColor || "", logo: playerTeam.teamLogoUrl || "" },
          to: { id: offer.teamId, name: offer.teamName, color: buyer?.teamColor || "", logo: buyer?.teamLogoUrl || "" },
        },
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    setSellPlayer(null);
    setSellStep(0);
    Alert.alert(
      "Transfer Complete",
      `${sellPlayer.name} sold to ${offer.teamName} for $${(offer.amount / 1000000).toFixed(1)}M!`,
    );
  };

  // ── Loan Logic ──
  const listForLoan = (player) => {
    const check = canListForLoan(state, player);
    if (!check.ok) {
      Alert.alert("Can't list for loan", check.reason);
      return;
    }
    const w = check.windowWeeks;
    confirmAction(
      `Loan out ${player.name}?`,
      `${check.suitors ? `${check.suitors} club${check.suitors === 1 ? "" : "s"} could give him minutes. ` : "Few clubs would play him, so offers may not come. "}` +
        `Offers arrive in your mail over the next ${w} week${w === 1 ? "" : "s"}. If you haven't accepted one by then, he comes off the loan list.`,
      "List for loan",
      () => dispatch({ type: loanActions.LIST_FOR_LOAN, payload: { playerId: player.id } }),
    );
  };

  const sheetPlayer = loanSheetId ? players.find((p) => p.id === loanSheetId) : null;
  const sheetListing = loanSheetId ? loanListing(state, loanSheetId) : null;
  const sheetOffers = (sheetListing?.offers || []).filter((o) => o.status === "pending");

  const respond = (offer, accept) => {
    if (!sheetPlayer) return;
    if (accept && outOnLoan.length >= MAX_LOANS_OUT) {
      Alert.alert("Loan limit", `You already have ${MAX_LOANS_OUT} players out on loan.`);
      return;
    }
    dispatch({ type: loanActions.RESPOND_LOAN_OFFER, payload: { playerId: sheetPlayer.id, offerId: offer.id, accept } });
    if (accept) {
      setLoanSheetId(null);
      Alert.alert("Loan agreed", `${sheetPlayer.name} joins ${offer.teamName} on loan.`);
    }
  };

  const withdraw = () => {
    if (!sheetPlayer) return;
    dispatch({ type: loanActions.CANCEL_LOAN_LISTING, payload: { playerId: sheetPlayer.id } });
    setLoanSheetId(null);
  };

  const renderPlayerItem = ({ item: player }) => {
    const listing = loanListing(state, player.id);
    const pending = (listing?.offers || []).filter((o) => o.status === "pending").length;
    const weeksLeft = listing ? listingWeeksLeft(state, listing) : 0;
    const posColor = theme.getPositionColor(player.position);
    return (
      <View style={styles.playerRow}>
        <PlayerFace
          name={player.name}
          faceUrl={player.playerFaceUrl}
          playerId={player.id}
          size={40}
          color={posColor + "22"}
        />
        <View style={styles.playerInfo}>
          <Text style={styles.playerName} numberOfLines={1}>{player.name}</Text>
          <Text style={styles.playerMeta}>
            {player.position} • {player.overall} OVR • Age {player.age}
          </Text>
        </View>
        {player.isLoan ? (
          // Borrowed players belong to their parent club: no selling or loaning on
          <View style={[styles.actionBtn, { backgroundColor: "#AF52DE" + "22" }]}>
            <Text style={[styles.actionBtnText, { color: "#AF52DE", fontSize: 10 }]}>
              On loan · back {player.loan?.endWeek ? `wk ${player.loan.endWeek}` : "end of season"}
            </Text>
          </View>
        ) : (
        <View style={styles.actionBtns}>
          {/* Sell button */}
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: "#FF3B30" + "22" }]}
            onPress={() => openSell(player)}
          >
            <Ionicons name="cash-outline" size={16} color="#FF3B30" />
            <Text style={[styles.actionBtnText, { color: "#FF3B30" }]}>Sell</Text>
          </TouchableOpacity>
          {/* Loan button */}
          {player.loanedOut ? (
            // Old saves: a loan agreed before loans out moved players to the borrower; back at the season end
            <View style={[styles.actionBtn, { backgroundColor: theme.colors.violet + "22" }]}>
              <Text style={[styles.actionBtnText, { color: theme.colors.violet, fontSize: 10 }]}>Away on loan</Text>
            </View>
          ) : listing && pending > 0 ? (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: "#FF9500" + "22", position: "relative" }]}
              onPress={() => setLoanSheetId(player.id)}
              testID={`loan-offers-${player.id}`}
            >
              <Ionicons name="mail" size={16} color="#FF9500" />
              <Text style={[styles.actionBtnText, { color: "#FF9500" }]}>Offers</Text>
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{pending}</Text>
              </View>
            </TouchableOpacity>
          ) : listing ? (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: "#5E98F7" + "22" }]}
              onPress={() => setLoanSheetId(player.id)}
            >
              <Ionicons name="time-outline" size={14} color="#5E98F7" />
              <Text style={[styles.actionBtnText, { color: "#5E98F7", fontSize: 10 }]}>
                {weeksLeft > 0 ? `Listed · ${weeksLeft}w left` : "Listed · last week"}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: "#5E98F7" + "22" }]}
              onPress={() => listForLoan(player)}
            >
              <Ionicons name="arrow-forward-outline" size={16} color="#5E98F7" />
              <Text style={[styles.actionBtnText, { color: "#5E98F7" }]}>Loan</Text>
            </TouchableOpacity>
          )}
        </View>
        )}
      </View>
    );
  };

  const outHeader = outOnLoan.length ? (
    <View style={styles.outCard}>
      <View style={styles.outHead}>
        <Ionicons name="airplane-outline" size={13} color={theme.colors.violet} />
        <Text style={styles.outHeadText}>OUT ON LOAN</Text>
      </View>
      {outOnLoan.map(({ player: p, team }) => {
        const st = p.statistics?.[state.currentSeason] || {};
        return (
          <View key={p.id} style={styles.outRow}>
            <PlayerFace name={p.name} playerId={p.id} size={34} color={theme.getPositionColor(p.position) + "22"} />
            <View style={{ flex: 1 }}>
              <Text style={styles.playerName} numberOfLines={1}>{p.name}</Text>
              <Text style={styles.playerMeta} numberOfLines={1}>
                {p.position} • {p.overall} OVR • back {p.loanOut?.endWeek ? `wk ${p.loanOut.endWeek}` : "end of season"}
                {st.appearances ? ` • ${st.appearances} apps` : ""}
              </Text>
            </View>
            <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={28} />
            <Text style={styles.outClub} numberOfLines={1}>{team.shortName || team.name}</Text>
          </View>
        );
      })}
    </View>
  ) : null;

  return (
    <View style={styles.container}>
      {/* Sticky top: header + stats, with room underneath so the list doesn't butt into it */}
      <View style={styles.stickyTop}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Team Management</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Stats bar */}
        <View style={styles.statsBar}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{players.length}</Text>
            <Text style={styles.statLabel}>Squad</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{listedCount}</Text>
            <Text style={styles.statLabel}>Listed</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{outOnLoan.length}/{MAX_LOANS_OUT}</Text>
            <Text style={styles.statLabel}>Out on Loan</Text>
          </View>
        </View>
      </View>

      {/* Player list */}
      <FlatList
        data={players}
        renderItem={renderPlayerItem}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={outHeader}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      />

      {/* Sell Modal */}
      <Modal visible={!!sellPlayer} transparent animationType="fade" onRequestClose={() => setSellPlayer(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setSellPlayer(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {sellPlayer && (
              <>
                <TouchableOpacity style={styles.modalClose} onPress={() => setSellPlayer(null)}>
                  <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                </TouchableOpacity>

                {sellStep === 0 ? (
                  <>
                    <Text style={styles.modalTitle}>Set Asking Price</Text>
                    <Text style={styles.modalSubtitle}>
                      {sellPlayer.name} • {sellPlayer.overall} OVR • Current value: ${(sellPlayer.value / 1000000).toFixed(1)}M
                    </Text>
                    <View style={styles.priceInputRow}>
                      <Text style={styles.dollarSign}>$</Text>
                      <TextInput
                        style={styles.priceInput}
                        value={askingPrice}
                        onChangeText={setAskingPrice}
                        keyboardType="numeric"
                        placeholder="0.0"
                        placeholderTextColor={theme.colors.textTertiary}
                      />
                      <Text style={styles.priceSuffix}>M</Text>
                    </View>
                    <TouchableOpacity style={styles.modalBtn} onPress={generateBuyerOffers}>
                      <Text style={styles.modalBtnText}>Find Buyers</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text style={styles.modalTitle}>Offers for {sellPlayer.name}</Text>
                    <Text style={styles.modalSubtitle}>
                      Asking: ${(parseFloat(askingPrice) || 0).toFixed(1)}M
                    </Text>
                    <ScrollView style={{ maxHeight: 300 }}>
                      {buyerOffers.map((offer, i) => (
                        <TouchableOpacity
                          key={i}
                          style={styles.offerRow}
                          onPress={() => acceptSellOffer(offer)}
                        >
                          <View style={styles.offerInfo}>
                            <TeamBadge
                              teamName={offer.teamName}
                              teamColor={offer.teamColor}
                              logoUrl={offer.teamLogoUrl}
                              size={32}
                            />
                            <Text style={styles.offerTeamName} numberOfLines={1}>{offer.teamName}</Text>
                          </View>
                          <Text style={styles.offerAmount}>
                            ${(offer.amount / 1000000).toFixed(1)}M
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    <TouchableOpacity
                      style={[styles.modalBtn, { backgroundColor: "transparent", borderWidth: 1, borderColor: theme.colors.cardBorder, marginTop: 8 }]}
                      onPress={() => setSellStep(0)}
                    >
                      <Text style={[styles.modalBtnText, { color: theme.colors.textSecondary }]}>Change Price</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Loan listing / offers */}
      <Modal visible={!!sheetPlayer && !!sheetListing} transparent animationType="fade" onRequestClose={() => setLoanSheetId(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setLoanSheetId(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {sheetPlayer && sheetListing && (
              <>
                <TouchableOpacity style={styles.modalClose} onPress={() => setLoanSheetId(null)}>
                  <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                </TouchableOpacity>
                <Text style={styles.modalTitle}>{sheetOffers.length ? "Loan offers" : "On the loan list"}</Text>
                <Text style={styles.modalSubtitle}>
                  {sheetPlayer.name} • {sheetPlayer.position} • {sheetPlayer.overall} OVR •{" "}
                  {listingWeeksLeft(state, sheetListing) > 0
                    ? `listing closes in ${listingWeeksLeft(state, sheetListing)} week${listingWeeksLeft(state, sheetListing) === 1 ? "" : "s"}`
                    : "listing closes after this week"}
                </Text>
                {sheetOffers.length ? (
                  <ScrollView style={{ maxHeight: 340 }}>
                    {sheetOffers.map((offer) => (
                      <View key={offer.id} style={styles.loanOfferCard}>
                        <View style={styles.offerInfo}>
                          <TeamBadge teamName={offer.teamName} teamColor={offer.teamColor} logoUrl={offer.teamLogoUrl} size={34} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.offerTeamName} numberOfLines={1}>{offer.teamName}</Text>
                            <Text style={styles.offerTerms}>
                              {offer.length === "half" && offer.endWeek ? `Until week ${offer.endWeek}` : "Until end of season"} • pays {Math.round(offer.wageShare * 100)}% of wages
                            </Text>
                          </View>
                          <Text style={styles.offerAmount}>{money(offer.fee)}</Text>
                        </View>
                        <View style={styles.offerBtns}>
                          <TouchableOpacity style={[styles.offerBtn, styles.offerBtnGhost]} onPress={() => respond(offer, false)}>
                            <Text style={[styles.offerBtnText, { color: theme.colors.textSecondary }]}>Reject</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.offerBtn, { backgroundColor: theme.colors.accent }]} onPress={() => respond(offer, true)}>
                            <Text style={[styles.offerBtnText, { color: "#04140C" }]}>Accept</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <View style={styles.waitBox}>
                    <Ionicons name="hourglass-outline" size={18} color={theme.colors.textTertiary} />
                    <Text style={styles.waitText}>
                      {(sheetListing.offers || []).length
                        ? "You've answered every offer so far. More may still arrive in your mail before the listing closes."
                        : "No offers yet. Clubs that could use him will write in over the coming weeks; offers arrive in your mail."}
                    </Text>
                  </View>
                )}
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: "transparent", borderWidth: 1, borderColor: theme.colors.cardBorder, marginTop: 12 }]}
                  onPress={withdraw}
                >
                  <Text style={[styles.modalBtnText, { color: theme.colors.error }]}>Take off the loan list</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  stickyTop: {
    backgroundColor: theme.colors.secondary,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 60,
    paddingBottom: 8,
    paddingHorizontal: 16,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  statsBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginTop: 4,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  statItem: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 18, fontWeight: "800", color: theme.colors.textPrimary },
  statLabel: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 10,
  },
  playerInfo: { flex: 1 },
  playerName: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  playerMeta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  actionBtns: { flexDirection: "row", gap: 6 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    position: "relative",
  },
  actionBtnText: { fontSize: 12, fontWeight: "700" },
  notifBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#FF3B30",
    alignItems: "center",
    justifyContent: "center",
  },
  notifBadgeText: { fontSize: 9, fontWeight: "800", color: "#fff" },
  outCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: theme.colors.violet + "55",
  },
  outHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  outHeadText: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.violet },
  outRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  outClub: { maxWidth: 80, fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: theme.colors.secondary,
    borderRadius: 16,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  modalClose: {
    position: "absolute",
    top: 12,
    right: 12,
    zIndex: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginBottom: 4,
    paddingRight: 36,
  },
  modalSubtitle: {
    fontSize: 13,
    color: theme.colors.textTertiary,
    marginBottom: 16,
  },
  priceInputRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    gap: 4,
  },
  dollarSign: { fontSize: 24, fontWeight: "800", color: theme.colors.textPrimary },
  priceInput: {
    fontSize: 32,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    textAlign: "center",
    minWidth: 80,
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.accent,
    paddingVertical: 4,
  },
  priceSuffix: { fontSize: 24, fontWeight: "800", color: theme.colors.textTertiary },
  modalBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  offerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  offerInfo: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  offerTeamName: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  offerTerms: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  offerAmount: { fontSize: 16, fontWeight: "800", color: theme.colors.success },
  loanOfferCard: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  offerBtns: { flexDirection: "row", gap: 8, marginTop: 10 },
  offerBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  offerBtnGhost: { borderWidth: 1, borderColor: theme.colors.cardBorder },
  offerBtnText: { fontSize: 13, fontWeight: "800" },
  waitBox: { flexDirection: "row", gap: 8, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surface },
  waitText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: theme.colors.textSecondary },
});
