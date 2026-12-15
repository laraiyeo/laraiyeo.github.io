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
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";

const MAX_LOAN = 5;

export default function TeamManagementScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const [sellPlayer, setSellPlayer] = useState(null);
  const [sellStep, setSellStep] = useState(0); // 0=set price, 1=offers
  const [askingPrice, setAskingPrice] = useState("");
  const [buyerOffers, setBuyerOffers] = useState([]);
  const [loanPlayer, setLoanPlayer] = useState(null);
  const [loanOffers, setLoanOffers] = useState([]);
  const [showLoanOffers, setShowLoanOffers] = useState(null);

  const players = playerTeam?.players || [];
  const loanedList = state.loanedPlayers || [];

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
    const otherTeams = state.teams.filter((t) => t.id !== state.playerTeam);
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
    // Remove player from team
    const updatedPlayers = playerTeam.players.filter(
      (p) => p.id !== sellPlayer.id,
    );
    dispatch({
      type: "UPDATE_TEAM_PLAYERS",
      payload: { teamId: state.playerTeam, players: updatedPlayers },
    });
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
    if (player?.isLoan) return; // already on loan to you
    const currentLoaned = loanedList.filter((l) => l.active).length;
    if (currentLoaned >= MAX_LOAN) {
      Alert.alert("Loan Limit", `You can only have ${MAX_LOAN} players on loan.`);
      return;
    }
    // Add to loan list
    dispatch({
      type: "ADD_LOAN_LISTING",
      payload: {
        playerId: player.id,
        playerName: player.name,
        position: player.position,
        overall: player.overall,
        listedWeek: state.currentWeek,
        listedSeason: state.currentSeason,
        offers: [],
        active: true,
        offerWeek: state.currentWeek + (player.overall >= 75 ? 2 : player.overall >= 65 ? 3 : 4) + Math.floor(Math.random() * 3),
      },
    });
    Alert.alert("Listed for Loan", `${player.name} has been listed for loan. You'll receive offers in a few weeks.`);
  };

  const openLoanOffers = (loanEntry) => {
    // Generate offers if not yet generated
    if (!loanEntry.offers || loanEntry.offers.length === 0) {
      const otherTeams = state.teams.filter((t) => t.id !== state.playerTeam);
      const numOffers = 1 + Math.floor(Math.random() * 3);
      const shuffled = [...otherTeams].sort(() => Math.random() - 0.5);
      const offers = shuffled.slice(0, numOffers).map((team) => ({
        teamId: team.id,
        teamName: team.name || team.displayName,
        teamColor: team.teamColor || theme.colors.accent,
        teamLogoUrl: team.teamLogoUrl,
        duration: 1 + Math.floor(Math.random() * 2), // 1-2 seasons
        loanFee: Math.round((loanEntry.overall * 1000 + Math.random() * 50000) / 1000) * 1000,
      }));
      setLoanOffers(offers);
    } else {
      setLoanOffers(loanEntry.offers);
    }
    setShowLoanOffers(loanEntry);
  };

  const acceptLoanOffer = (offer) => {
    if (!showLoanOffers) return;
    dispatch({
      type: "ACCEPT_LOAN_OFFER",
      payload: {
        playerId: showLoanOffers.playerId,
        teamId: offer.teamId,
        teamName: offer.teamName,
        duration: offer.duration,
        loanFee: offer.loanFee,
        startWeek: state.currentWeek,
        startSeason: state.currentSeason,
      },
    });
    // Add loan fee to budget
    dispatch({
      type: "UPDATE_TEAM_BUDGET",
      payload: { teamId: state.playerTeam, amount: offer.loanFee },
    });
    // Record finance
    dispatch({
      type: "ADD_FINANCE",
      payload: {
        id: `fin_loan_${showLoanOffers.playerId}_${Date.now()}`,
        type: "loan_income",
        description: `Loaned ${showLoanOffers.playerName} to ${offer.teamName} (${offer.duration} season${offer.duration > 1 ? "s" : ""})`,
        amount: offer.loanFee,
        balance: playerTeam.budget + offer.loanFee,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    // Send mail
    dispatch({
      type: "ADD_MAIL",
      payload: {
        id: `mail_loan_${showLoanOffers.playerId}_${Date.now()}`,
        subject: `Loan Deal: ${showLoanOffers.playerName}`,
        body: `${showLoanOffers.playerName} has been loaned to ${offer.teamName} for ${offer.duration} season${offer.duration > 1 ? "s" : ""}. You'll receive $${(offer.loanFee / 1000).toFixed(0)}K as a loan fee.`,
        type: "loan",
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    setShowLoanOffers(null);
    Alert.alert("Loan Complete", `${showLoanOffers.playerName} loaned to ${offer.teamName}!`);
  };

  const getLoanStatus = (playerId) => {
    const entry = loanedList.find((l) => l.playerId === playerId && l.active);
    if (!entry) return null;
    if (entry.onLoan) return { status: "on_loan", team: entry.loanedTo };
    const offersReady = entry.offers && entry.offers.length > 0;
    const pendingOffers = state.pendingLoanOffers?.[playerId];
    if (pendingOffers && pendingOffers.length > 0) {
      return { status: "offers_ready", count: pendingOffers.length };
    }
    return { status: "listed", weeksLeft: Math.max(0, entry.offerWeek - state.currentWeek) };
  };

  const renderPlayerItem = ({ item: player }) => {
    const loanStatus = getLoanStatus(player.id);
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
          {loanStatus?.status === "on_loan" ? (
            <View style={[styles.actionBtn, { backgroundColor: theme.colors.textTertiary + "22" }]}>
              <Text style={[styles.actionBtnText, { color: theme.colors.textTertiary, fontSize: 10 }]}>
                On loan
              </Text>
            </View>
          ) : loanStatus?.status === "offers_ready" ? (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: "#FF9500" + "22", position: "relative" }]}
              onPress={() => {
                const entry = loanedList.find((l) => l.playerId === player.id && l.active);
                if (entry) openLoanOffers(entry);
              }}
            >
              <Ionicons name="mail" size={16} color="#FF9500" />
              <Text style={[styles.actionBtnText, { color: "#FF9500" }]}>Offers</Text>
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{loanStatus.count}</Text>
              </View>
            </TouchableOpacity>
          ) : loanStatus?.status === "listed" ? (
            <View style={[styles.actionBtn, { backgroundColor: "#5E98F7" + "22" }]}>
              <Text style={[styles.actionBtnText, { color: "#5E98F7", fontSize: 10 }]}>
                Listed ({loanStatus.weeksLeft}w)
              </Text>
            </View>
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

  return (
    <View style={styles.container}>
      {/* Header */}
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
          <Text style={styles.statValue}>{loanedList.filter((l) => l.active && !l.onLoan).length}</Text>
          <Text style={styles.statLabel}>Listed</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{loanedList.filter((l) => l.onLoan).length}/{MAX_LOAN}</Text>
          <Text style={styles.statLabel}>On Loan</Text>
        </View>
      </View>

      {/* Player list */}
      <FlatList
        data={players}
        renderItem={renderPlayerItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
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

      {/* Loan Offers Modal */}
      <Modal visible={!!showLoanOffers} transparent animationType="fade" onRequestClose={() => setShowLoanOffers(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowLoanOffers(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {showLoanOffers && (
              <>
                <TouchableOpacity style={styles.modalClose} onPress={() => setShowLoanOffers(null)}>
                  <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                </TouchableOpacity>
                <Text style={styles.modalTitle}>Loan Offers for {showLoanOffers.playerName}</Text>
                <Text style={styles.modalSubtitle}>
                  {showLoanOffers.position} • {showLoanOffers.overall} OVR
                </Text>
                <ScrollView style={{ maxHeight: 300 }}>
                  {loanOffers.map((offer, i) => (
                    <TouchableOpacity
                      key={i}
                      style={styles.offerRow}
                      onPress={() => acceptLoanOffer(offer)}
                    >
                      <View style={styles.offerInfo}>
                        <TeamBadge
                          teamName={offer.teamName}
                          teamColor={offer.teamColor}
                          logoUrl={offer.teamLogoUrl}
                          size={32}
                        />
                        <View>
                          <Text style={styles.offerTeamName} numberOfLines={1}>{offer.teamName}</Text>
                          <Text style={{ fontSize: 11, color: theme.colors.textTertiary }}>
                            {offer.duration} season{offer.duration > 1 ? "s" : ""}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.offerAmount}>
                        ${(offer.loanFee / 1000).toFixed(0)}K
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 60,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  statsBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginTop: 12,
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
  offerAmount: { fontSize: 16, fontWeight: "800", color: theme.colors.success },
});