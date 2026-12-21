import React, { useState, useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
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
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { Section, StatTile, Meter, PillTabs, ChipRow, QuickLinks, MiniBars, ordinal, insightStyles as IS } from "../components/InsightBits";
import { SortControl, useSort } from "../components/SortControl";
import {
  loanActions,
  loanListing,
  loanedOut,
  canListForLoan,
  listingWeeksLeft,
  MAX_LOANS_OUT,
} from "../utils/loans";
import {
  activePlayers,
  squadOverview,
  depthChart,
  ageProfile,
  contractTimeline,
  wageStructure,
  moraleBreakdown,
  formFitness,
  registration,
  sortSquad,
  SQUAD_SORTS,
} from "../utils/teamInsights";
import { renewalTerms, RENEW_CONTRACT, SET_ASSISTANT_CONTRACTS, contractAssistant, assistantHandlesContracts, ASSISTANT_RENEW_WEEKS_LEFT } from "../utils/contracts";
import ModalSides from "../components/ModalSides";

const money = (n) => (Math.abs(n || 0) >= 1e9 ? `${((n || 0) / 1e9).toFixed(2)}B` : Math.abs(n || 0) >= 1e6 ? `${((n || 0) / 1e6).toFixed(1)}M` : `${Math.round((n || 0) / 1000)}K`);
const C = theme.colors;
const TABS = [
  { key: "overview", label: "Overview", icon: "analytics" },
  { key: "depth", label: "Depth", icon: "git-network" },
  { key: "contracts", label: "Contracts", icon: "document-text" },
  { key: "market", label: "Sell & Loan", icon: "swap-horizontal" },
];
const GROUP_CHIPS = [
  { key: "ALL", label: "All" },
  { key: "GK", label: "GK" },
  { key: "DEF", label: "DEF" },
  { key: "MID", label: "MID" },
  { key: "FWD", label: "FWD" },
];
const SORT_CHIPS = Object.entries(SQUAD_SORTS).map(([key, v]) => ({ key, label: v.label, dir: v.dir }));
const STATUS_STYLE = {
  gap: { label: "Gap", color: C.rose },
  thin: { label: "Thin", color: C.amber },
  ok: { label: "Covered", color: C.accent },
};
const surname = (name = "") => {
  const parts = String(name).trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || "";
};
/** Rank colour: top third green, bottom third rose, else neutral. */
const rankColor = (rank, size, neutral = false) => {
  if (neutral || !size) return C.textSecondary;
  if (rank <= Math.ceil(size / 3)) return C.accent;
  if (rank > Math.floor((size * 2) / 3)) return C.rose;
  return C.textSecondary;
};

/** One coloured strip split by counts: parts [{ count, color }]. */
function StackBar({ parts, height = 8 }) {
  const total = parts.reduce((s, p) => s + (p.count || 0), 0) || 1;
  return (
    <View style={[styles.stack, { height, borderRadius: height / 2 }]}>
      {parts.filter((p) => p.count > 0).map((p, i) => (
        <View key={i} style={{ flex: p.count / total, backgroundColor: p.color }} />
      ))}
    </View>
  );
}

function Legend({ parts }) {
  return (
    <View style={styles.legend}>
      {parts.map((p) => (
        <View key={p.label} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: p.color }]} />
          <Text style={styles.legendText}>
            {p.label} <Text style={IS.strong}>{p.count}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}
// (Alert is mapped onto window.confirm on web by utils/webAlert.js)
const confirmAction = (title, message, okLabel, onOk) => {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: okLabel, onPress: onOk },
  ]);
};

export default function TeamManagementScreen({ navigation, route }) {
  const { headerTop, compact, split } = useScreenSize(); // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const [sellPlayer, setSellPlayer] = useState(null);
  const [sellStep, setSellStep] = useState(0); // 0=set price, 1=offers
  const [askingPrice, setAskingPrice] = useState("");
  const [buyerOffers, setBuyerOffers] = useState([]);
  const [loanSheetId, setLoanSheetId] = useState(null);
  const [tab, setTab] = useState(TABS.some((t) => t.key === route?.params?.tab) ? route.params.tab : "overview");
  const { key: sortKey, dir: sortDir, onSort } = useSort("ovr", SQUAD_SORTS.ovr.dir, SORT_CHIPS);
  const [group, setGroup] = useState("ALL");

  const players = playerTeam?.players || [];
  const outOnLoan = useMemo(() => loanedOut(state), [state.teams, state.playerTeam]);
  const listedCount = players.filter((p) => loanListing(state, p.id)).length;
  const pendingOffers = useMemo(
    () => players.reduce((n, p) => n + ((loanListing(state, p.id)?.offers || []).filter((o) => o.status === "pending").length), 0),
    [players, state.loanedPlayers, state.currentWeek, state.currentSeason],
  );

  // ── Derived squad data (utils/teamInsights.js) ──
  const leagueTeams = useMemo(() => {
    const ids = new Set((state.league || []).map((r) => String(r.teamId)));
    const inLeague = state.teams.filter((t) => !t.guest && ids.has(String(t.id)));
    return inLeague.length > 1 ? inLeague : state.teams.filter((t) => !t.guest);
  }, [state.teams, state.league]);
  const active = useMemo(() => activePlayers(playerTeam), [playerTeam]);
  const overview = useMemo(() => squadOverview(playerTeam, leagueTeams), [playerTeam, leagueTeams]);
  const ages = useMemo(() => ageProfile(active), [active]);
  const morale = useMemo(() => moraleBreakdown(active, state.dynamics), [active, state.dynamics]);
  const form = useMemo(() => formFitness(active, state.currentSeason), [active, state.currentSeason]);
  const reg = useMemo(
    () => registration(active, { country: state.leagueData?.country, clubId: state.playerTeam }),
    [active, state.leagueData?.country, state.playerTeam],
  );
  const depth = useMemo(() => (tab === "depth" ? depthChart(active) : null), [tab, active]);
  const contracts = useMemo(() => contractTimeline(active, state.currentSeason), [active, state.currentSeason]);
  const wages = useMemo(
    () => (tab === "contracts" ? wageStructure(active, leagueTeams, state.playerTeam) : null),
    [tab, active, leagueTeams, state.playerTeam],
  );
  const marketList = useMemo(() => sortSquad(players, { sort: sortKey, group, dir: sortDir }), [players, sortKey, group, sortDir]);
  const openPlayer = (p) => navigation.navigate("PlayerDetail", { player: p, team: playerTeam });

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
    // Clubs with room in the squad (30 max, as for the manager)
    const otherTeams = state.teams.filter((t) => t.id !== state.playerTeam && !t.guest && (t.players?.length || 0) < 30);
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
    // Add funds (the buying club pays them)
    dispatch({
      type: "UPDATE_TEAM_BUDGET",
      payload: { teamId: state.playerTeam, amount: offer.amount },
    });
    if (buyer) dispatch({ type: "UPDATE_TEAM_BUDGET", payload: { teamId: buyer.id, amount: -offer.amount } });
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
        <TouchableOpacity style={styles.playerInfo} onPress={() => openPlayer(player)} activeOpacity={0.7}>
          <Text style={styles.playerName} numberOfLines={1}>{player.name}</Text>
          <Text style={styles.playerMeta}>
            {player.position} • {player.overall} OVR • Age {player.age}
          </Text>
          <Text style={styles.playerMeta2} numberOfLines={1}>
            {money(player.value)} • {money(player.wage)}/wk
            {player.isLoan ? "" : ` • ${Math.max(1, Math.round(player.contract ?? 1))}yr left`}
          </Text>
        </TouchableOpacity>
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
                {st.appearances ? ` • ${st.appearances} ${st.appearances === 1 ? "app" : "apps"}` : ""}
              </Text>
            </View>
            <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={28} />
            <Text style={styles.outClub} numberOfLines={1}>{team.shortName || team.name}</Text>
          </View>
        );
      })}
    </View>
  ) : null;

  // ── Overview tab ──
  const size = overview.leagueSize;
  const rankSub = (k) => (size > 1 ? `${ordinal(overview.rank[k])} of ${size}` : null);
  const renderOverview = () => (
    <>
      <LinearGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <TeamBadge teamName={playerTeam?.name} teamColor={playerTeam?.teamColor} logoUrl={playerTeam?.teamLogoUrl} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroKicker}>SQUAD STRENGTH</Text>
            <Text style={styles.heroTitle} numberOfLines={1}>
              {size > 1 ? `${ordinal(overview.rank.top11)} best XI in the league` : `Best XI ${overview.top11}`}
            </Text>
            <Text style={styles.heroSub} numberOfLines={2}>
              Best XI averages {overview.top11} OVR (league {overview.leagueAvg.top11}) · {overview.count} players
              {outOnLoan.length ? ` · ${outOnLoan.length} out on loan` : ""}
            </Text>
          </View>
        </View>
        <View style={[IS.grid, { marginTop: 12 }]}>
          <StatTile value={overview.avgOvr} label="Avg OVR" sub={rankSub("avgOvr")} subColor={rankColor(overview.rank.avgOvr, size)} />
          <StatTile value={overview.avgAge} label="Avg age" sub={size > 1 ? `${ordinal(overview.rank.avgAge)} youngest` : null} />
          <StatTile value={money(overview.value)} label="Squad value" sub={rankSub("value")} subColor={rankColor(overview.rank.value, size)} />
          <StatTile value={money(overview.wageBill)} label="Wages / wk" sub={size > 1 ? `${ordinal(overview.rank.wageBill)} highest` : null} />
        </View>
      </LinearGradient>

      <Section icon="flash" title="Quick links">
        <QuickLinks
          links={[
            { key: "tactics", label: "Tactics", icon: "easel", onPress: () => navigation.navigate("Tactics") },
            { key: "training", label: "Training", icon: "barbell", onPress: () => navigation.navigate("Training") },
            { key: "transfers", label: "Transfers", icon: "swap-horizontal", onPress: () => navigation.navigate("Main", { screen: "Transfers" }) },
            { key: "dressing", label: "Dressing room", icon: "people", onPress: () => navigation.navigate("Dynamics") },
          ]}
        />
      </Section>

      <Section icon="hourglass" iconColor={C.sky} title="Age profile" right={`avg ${ages.avgAge}`}>
        <MiniBars
          bars={ages.bands.map((b, i) => ({
            key: b.key,
            label: b.label,
            value: b.count,
            note: b.count ? `${b.avgOvr} avg` : "—",
            color: [C.violet, C.sky, C.accent, C.accent, C.amber, C.rose][i],
          }))}
          max={ages.max}
          height={64}
        />
        <Text style={[IS.dim, { marginTop: 6 }]}>
          <Text style={IS.strong}>{ages.phases.developing}</Text> developing (≤23) · <Text style={IS.strong}>{ages.phases.peak}</Text> at their peak (24-29) ·{" "}
          <Text style={IS.strong}>{ages.phases.veteran}</Text> veterans (30+)
          {ages.phases.veteran > ages.phases.developing + 3 ? ". An ageing squad: plan for replacements." : ""}
        </Text>
      </Section>

      <Section icon="happy" iconColor={morale.color} title="Dressing room" right="Talk to players" onRight={() => navigation.navigate("Dynamics")}>
        <View style={styles.rowCenter}>
          <Text style={[styles.bigNum, { color: morale.color }]}>{morale.avg}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Squad morale: {morale.label}</Text>
            <StackBar parts={morale.buckets} />
          </View>
        </View>
        <Legend parts={morale.buckets.filter((b) => b.count)} />
        {morale.requests.length > 0 && (
          <Text style={[IS.body, { marginTop: 8, color: C.rose }]}>
            Transfer request{morale.requests.length === 1 ? "" : "s"}: {morale.requests.map((p) => p.name).join(", ")}
          </Text>
        )}
        {morale.unhappy.length > 0 ? (
          <>
            <Text style={IS.subHead}>Unhappy</Text>
            {morale.unhappy.slice(0, 4).map((p) => (
              <TouchableOpacity key={p.id} style={styles.miniRow} onPress={() => openPlayer(p)}>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} color={theme.getPositionColor(p.position) + "22"} />
                <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                <Text style={[styles.miniVal, { color: C.rose }]}>{Math.round(p.morale ?? 0)}</Text>
              </TouchableOpacity>
            ))}
          </>
        ) : (
          <Text style={[IS.dim, { marginTop: 6 }]}>Nobody is unhappy right now.</Text>
        )}
      </Section>

      <Section icon="pulse" iconColor={C.accent} title="Form & fitness" right={`fitness ${form.avgFitness}%`}>
        <StackBar parts={form.condition} />
        <Legend parts={form.condition} />
        {form.rated > 0 ? (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
            <View style={{ flex: 1 }}>
              <Text style={IS.subHead}>In form</Text>
              {form.inForm.length ? (
                form.inForm.map((x) => (
                  <TouchableOpacity key={x.player.id} style={styles.miniRow} onPress={() => openPlayer(x.player)}>
                    <Text style={styles.miniName} numberOfLines={1}>{surname(x.player.name)}</Text>
                    <Text style={[styles.miniVal, { color: theme.getRatingColor(x.avg) }]}>{x.avg.toFixed(1)}</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={IS.dim}>Nobody above 6.8</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={IS.subHead}>Struggling</Text>
              {form.outOfForm.length ? (
                form.outOfForm.map((x) => (
                  <TouchableOpacity key={x.player.id} style={styles.miniRow} onPress={() => openPlayer(x.player)}>
                    <Text style={styles.miniName} numberOfLines={1}>{surname(x.player.name)}</Text>
                    <Text style={[styles.miniVal, { color: theme.getRatingColor(x.avg) }]}>{x.avg.toFixed(1)}</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={IS.dim}>—</Text>
              )}
            </View>
          </View>
        ) : (
          <Text style={[IS.dim, { marginTop: 6 }]}>Form shows here once players have a couple of match ratings this season.</Text>
        )}
        {(form.injured.length > 0 || form.suspended.length > 0) && (
          <>
            <Text style={IS.subHead}>Unavailable</Text>
            {form.injured.map((p) => (
              <View key={p.id} style={styles.miniRow}>
                <Ionicons name="medkit" size={13} color={C.rose} />
                <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                <Text style={[styles.miniVal, { color: C.rose }]}>{p.injured}w</Text>
              </View>
            ))}
            {form.suspended.map((p) => (
              <View key={p.id} style={styles.miniRow}>
                <Ionicons name="square" size={11} color={C.rose} />
                <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                <Text style={[styles.miniVal, { color: C.amber }]}>{p.suspended} match{p.suspended === 1 ? "" : "es"}</Text>
              </View>
            ))}
          </>
        )}
      </Section>

      <Section icon="flag" iconColor={C.gold} title="Squad registration" right={`${reg.nationCount} nationalit${reg.nationCount === 1 ? "y" : "ies"}`}>
        <View style={IS.grid}>
          {reg.country ? <StatTile value={reg.domestic} label={`From ${reg.country}`} /> : null}
          {reg.country ? <StatTile value={reg.foreign} label="Foreign" /> : null}
          <StatTile value={reg.graduates} label="Academy grads" color={reg.graduates ? C.violet : undefined} />
          <StatTile value={reg.under21} label="Under 21" />
          {reg.loanees ? <StatTile value={reg.loanees} label="On loan in" /> : null}
        </View>
        {reg.nations.length > 0 && (
          <View style={[styles.legend, { marginTop: 8 }]}>
            {reg.nations.map((n) => (
              <View key={n.name} style={styles.nationChip}>
                <Text style={styles.nationText}>
                  {n.name} <Text style={IS.strong}>{n.count}</Text>
                </Text>
              </View>
            ))}
          </View>
        )}
      </Section>
    </>
  );

  // ── Depth tab ──
  const renderDepth = () => {
    if (!depth) return null;
    const groups = [
      { key: "GK", label: "Goalkeepers" },
      { key: "DEF", label: "Defence" },
      { key: "MID", label: "Midfield" },
      { key: "FWD", label: "Attack" },
    ];
    const nameOf = (k) => depth.slots.find((s) => s.key === k)?.label.toLowerCase();
    return (
      <>
        <Section icon="git-network" title="Positional depth" right={`${depth.gaps.length} gap${depth.gaps.length === 1 ? "" : "s"} · ${depth.thin.length} thin`}>
          <Text style={IS.body}>
            {depth.gaps.length
              ? `Nobody plays ${depth.gaps.map(nameOf).join(", ")}. `
              : "Every position has someone who can play there. "}
            {depth.thin.length ? `Short on cover at ${depth.thin.map(nameOf).join(", ")}.` : depth.gaps.length ? "" : "Cover looks healthy."}
            {depth.weakest
              ? (() => {
                  const w = depth.slots.find((x) => x.key === depth.weakest);
                  return ` Weakest first choice: ${w.label.toLowerCase()} (${surname(w.players[0].player.name)}, ${w.best}).`;
                })()
              : ""}
          </Text>
          <Text style={[IS.dim, { marginTop: 4 }]}>
            Built from each player's listed positions. Bold = natural position, faded = can cover. Ratings are for that position.
          </Text>
          {(depth.gaps.length > 0 || depth.thin.length > 0) && (
            <TouchableOpacity style={styles.inlineBtn} onPress={() => navigation.navigate("Main", { screen: "Transfers" })}>
              <Ionicons name="search" size={13} color={C.accent} />
              <Text style={styles.inlineBtnText}>Find cover in the transfer market</Text>
            </TouchableOpacity>
          )}
        </Section>
        {groups.map((g) => (
          <Section key={g.key} title={g.label} icon="ellipse" iconColor={theme.getPositionColor(g.key)}>
            {depth.slots
              .filter((s) => s.group === g.key)
              .map((s) => {
                const st = STATUS_STYLE[s.status];
                return (
                  <View key={s.key} style={styles.depthRow} testID={`depth-${s.key}`}>
                    <View style={styles.depthHead}>
                      <Text style={styles.depthKey}>{s.key}</Text>
                      <View style={[IS.pill, { backgroundColor: theme.alpha(st.color, 0.15) }]}>
                        <Text style={[IS.pillText, { color: st.color }]}>{st.label}</Text>
                      </View>
                      <Text style={styles.depthNeed}>
                        {s.players.length}/{s.need}
                      </Text>
                    </View>
                    <View style={styles.depthPlayers}>
                      {s.players.length ? (
                        s.players.slice(0, 6).map((x) => (
                          <TouchableOpacity
                            key={x.player.id}
                            onPress={() => openPlayer(x.player)}
                            style={[styles.depthChip, !x.natural && { opacity: 0.6 }, x.out && { borderColor: C.rose }]}
                          >
                            <Text style={[styles.depthChipName, x.natural && { fontWeight: "900" }]} numberOfLines={1}>
                              {surname(x.player.name)}
                            </Text>
                            <Text style={[styles.depthChipVal, { color: theme.getOverallColor(x.rating) }]}>{x.rating}</Text>
                            {x.out ? <Ionicons name="medkit" size={10} color={C.rose} /> : null}
                          </TouchableOpacity>
                        ))
                      ) : (
                        <Text style={[IS.dim, { color: C.rose }]}>No one listed here</Text>
                      )}
                    </View>
                  </View>
                );
              })}
          </Section>
        ))}
      </>
    );
  };

  // ── New deals (contracts.js): what he asks, then confirm ──
  const offerNewDeal = (p) => {
    const t = renewalTerms(state, p, playerTeam);
    if (!t.willing) {
      Alert.alert("Won't sign", `${p.name}: ${t.reason}.`);
      return;
    }
    confirmAction(
      `New deal for ${p.name}`,
      `He asks ${money(t.wage)}/wk (now ${money(p.wage)}) for ${t.years} more season${t.years > 1 ? "s" : ""}.`,
      "Agree",
      () => dispatch({ type: RENEW_CONTRACT, payload: { playerId: p.id, years: t.years, wage: t.wage } }),
    );
  };

  // ── Contracts tab ──
  const renderContracts = () => {
    const keyIds = new Set(contracts.expiringKey.map((p) => p.id));
    const maxCount = Math.max(1, ...contracts.buckets.map((b) => b.players.length));
    const bucketColor = { now: C.rose, next: C.amber, y3: C.sky, later: C.accent };
    const assistant = contractAssistant(state);
    const delegated = assistantHandlesContracts(state);
    const wantDelegate = !!state.settings?.assistantContracts;
    return (
      <>
        <Section icon="people" iconColor={C.sky} title="Renewals" testID="contracts-assistant">
          <TouchableOpacity
            testID="contracts-assistant-toggle"
            activeOpacity={0.8}
            disabled={!assistant}
            onPress={() => dispatch({ type: SET_ASSISTANT_CONTRACTS, payload: { on: !wantDelegate } })}
            style={[styles.contractRow, { opacity: assistant ? 1 : 0.6 }]}
          >
            <Ionicons name={delegated ? "checkbox" : "square-outline"} size={20} color={delegated ? C.accent : C.textSecondary} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.miniName}>Assistant handles contracts</Text>
              <Text style={styles.playerMeta}>
                {assistant
                  ? delegated
                    ? `${assistant.name} renews ${ASSISTANT_RENEW_WEEKS_LEFT} weeks before the season ends: best players and modest wages first. You get a mail naming anyone skipped, to renew or let go.`
                    : `Let ${assistant.name} renew expiring deals for you, ${ASSISTANT_RENEW_WEEKS_LEFT} weeks before the season ends.`
                  : "Hire an assistant manager in the Club Office to hand renewals over."}
              </Text>
            </View>
          </TouchableOpacity>
        </Section>
        <Section icon="calendar" iconColor={C.amber} title="Contract expiry" right={`${contracts.total} contracts`}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {contracts.buckets.map((b) => (
              <View key={b.key} style={styles.timelineCol}>
                <Text style={[styles.timelineCount, { color: bucketColor[b.key] }]}>{b.players.length}</Text>
                <Meter value={b.players.length / maxCount} color={bucketColor[b.key]} height={5} style={{ flex: 0, alignSelf: "stretch" }} />
                <Text style={styles.timelineLabel} numberOfLines={1}>{b.label}</Text>
                <Text style={styles.timelineSub} numberOfLines={1}>
                  {b.endSeason ? `end of S${b.endSeason}` : "long term"}
                </Text>
                <Text style={styles.timelineSub} numberOfLines={1}>{money(b.wages)}/wk</Text>
              </View>
            ))}
          </View>
          {contracts.expiringKey.length > 0 && (
            <Text style={[IS.body, { marginTop: 10, color: C.amber }]}>
              {contracts.expiringKey.length} of your best XI {contracts.expiringKey.length === 1 ? "is" : "are"} in the last year of {contracts.expiringKey.length === 1 ? "his" : "their"} deal.
            </Text>
          )}
        </Section>
        {contracts.buckets.slice(0, 2).map((b) => (
          <Section key={b.key} icon="time" iconColor={bucketColor[b.key]} title={`Expiring ${b.label.toLowerCase()}`} right={b.players.length ? `${money(b.value)} in value` : null}>
            {b.players.length ? (
              b.players.map((p) => (
                <View key={p.id} style={styles.contractRow}>
                  <TouchableOpacity style={styles.contractMain} onPress={() => openPlayer(p)}>
                    <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={30} color={theme.getPositionColor(p.position) + "22"} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniName} numberOfLines={1}>
                        {p.name}
                        {keyIds.has(p.id) ? <Text style={{ color: C.amber }}> · key</Text> : null}
                      </Text>
                      <Text style={styles.playerMeta} numberOfLines={1}>
                        {p.position} • {p.overall} OVR • {p.age}y • {money(p.wage)}/wk
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {!p.retiring && (
                    <TouchableOpacity testID={`renew-${p.id}`} style={[styles.actionBtn, { backgroundColor: C.accent + "22", marginRight: 6 }]} onPress={() => offerNewDeal(p)}>
                      <Ionicons name="create-outline" size={14} color={C.accent} />
                      <Text style={[styles.actionBtnText, { color: C.accent }]}>Renew</Text>
                    </TouchableOpacity>
                  )}
                  {!p.loanedOut && (
                    <TouchableOpacity style={[styles.actionBtn, { backgroundColor: "#FF3B30" + "22" }]} onPress={() => openSell(p)}>
                      <Ionicons name="cash-outline" size={14} color="#FF3B30" />
                      <Text style={[styles.actionBtnText, { color: "#FF3B30" }]}>Sell</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            ) : (
              <Text style={IS.dim}>Nobody.</Text>
            )}
          </Section>
        ))}
        {wages && (
          <Section icon="wallet" iconColor={C.rose} title="Wage structure" right={wages.leagueSize > 1 ? `${ordinal(wages.rank)} of ${wages.leagueSize}` : null}>
            <View style={IS.grid}>
              <StatTile value={money(wages.bill)} label="Bill / wk" />
              <StatTile value={money(wages.leagueAvgBill)} label="League avg" />
              <StatTile value={money(wages.avgWage)} label="Avg wage" />
              <StatTile value={money(wages.medianWage)} label="Median" />
            </View>
            <View style={[styles.rowCenter, { marginTop: 10 }]}>
              <Text style={styles.rowLabel}>Top 5 earners</Text>
              <Meter value={wages.top5Share} color={C.rose} height={6} />
              <Text style={styles.rowPct}>{Math.round(wages.top5Share * 100)}%</Text>
            </View>
            <Text style={IS.subHead}>Top earners</Text>
            {wages.earners.slice(0, 8).map((e) => (
              <TouchableOpacity key={e.player.id} style={styles.miniRow} onPress={() => openPlayer(e.player)}>
                <Text style={[styles.miniName, { flex: 0, width: 110 }]} numberOfLines={1}>{e.player.name}</Text>
                <Meter value={e.share / Math.max(0.0001, wages.earners[0]?.share || 1)} color={theme.getOverallColor(e.player.overall)} height={5} />
                <Text style={styles.wageVal}>{money(e.wage)}</Text>
              </TouchableOpacity>
            ))}
            {wages.overpaid.length > 0 && (
              <Text style={[IS.dim, { marginTop: 8 }]}>
                Paid like stars, rated below the squad median: <Text style={IS.strong}>{wages.overpaid.map((p) => p.name).join(", ")}</Text>.
              </Text>
            )}
          </Section>
        )}
      </>
    );
  };

  // The sell and loan panels: a pop-up on a phone; on a wide screen the
  // Sell & Loan tab docks them beside the list (like an open mail)
  const sellBody = sellPlayer ? (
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
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 300 }}>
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
  ) : null;
  const loanBody = sheetPlayer && sheetListing ? (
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
        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 340 }}>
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
  ) : null;
  const docked = split && tab === "market";

  // A wide screen: a tab's sections in two columns (first half | second half)
  const columns = (el) => {
    const kids = React.Children.toArray(el?.props?.children);
    const half = Math.ceil(kids.length / 2);
    return [kids.slice(0, half), kids.slice(half)];
  };
  const tabEl = tab === "market" ? null : tab === "overview" ? renderOverview() : tab === "depth" ? renderDepth() : renderContracts();
  const tabCols = split && tabEl ? columns(tabEl) : null;

  const tabsEl = (
    <PillTabs
      tabs={TABS.map((t) => (t.key === "market" && pendingOffers ? { ...t, badge: pendingOffers } : t))}
      active={tab}
      onChange={setTab}
      style={compact ? styles.tabsInline : { paddingTop: 0 }}
    />
  );

  const marketListEl = (
    <FlatList
      data={marketList}
      renderItem={renderPlayerItem}
      keyExtractor={(item) => String(item.id)}
      ListHeaderComponent={
        <View>
          <View style={{ gap: 6, marginBottom: 4 }}>
            <ChipRow items={GROUP_CHIPS} active={group} onChange={setGroup} label="SHOW" />
            <SortControl options={SORT_CHIPS} sortKey={sortKey} dir={sortDir} onSort={onSort} color={C.sky} label="SORT" testID="sell-sort" />
          </View>
          {docked ? null : outHeader}
        </View>
      }
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
      initialNumToRender={12}
      windowSize={7}
    />
  );

  return (
    <View style={styles.container}>
      {/* Sticky top: header + tabs (a phone on its side: one row) */}
      <View style={[styles.stickyTop, compact && styles.stickyTopCompact, headerEdge]}>
        <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <View style={compact ? styles.titleWrapCompact : { alignItems: "center" }}>
            <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]} numberOfLines={1}>Team Management</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {players.length} players · {listedCount} listed · {outOnLoan.length}/{MAX_LOANS_OUT} out on loan
            </Text>
          </View>
          {compact ? tabsEl : <View style={{ width: 40 }} />}
        </View>
        {!compact && tabsEl}
      </View>

      {tab === "market" ? (
        docked ? (
          <SplitPanes
            testID="tm-split"
            leftFlex={1.15}
            left={marketListEl}
            right={
              <ScrollView contentContainerStyle={styles.paneBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {sellBody ? <View style={styles.paneCard} testID="tm-sell-pane">{sellBody}</View> : null}
                {loanBody ? <View style={styles.paneCard} testID="tm-loan-pane">{loanBody}</View> : null}
                {!sellBody && !loanBody ? (
                  <View style={styles.paneEmpty} testID="tm-pane-empty">
                    <Ionicons name="swap-horizontal" size={34} color={theme.colors.textTertiary} />
                    <Text style={styles.paneEmptyText}>Tap Sell, or a player's loan offers, to deal with him here.</Text>
                  </View>
                ) : null}
                {outHeader}
              </ScrollView>
            }
          />
        ) : (
          marketListEl
        )
      ) : tabCols ? (
        <SplitPanes
          testID="tm-split"
          left={
            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
              {tabCols[0]}
            </ScrollView>
          }
          right={
            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
              {tabCols[1]}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {tabEl}
        </ScrollView>
      )}

      {/* Sell Modal */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!docked && !!sellPlayer} transparent animationType="fade" onRequestClose={() => setSellPlayer(null)}><ModalSides>
        <Pressable style={styles.modalOverlay} onPress={() => setSellPlayer(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {sellBody}
          </Pressable>
        </Pressable>
      </ModalSides></Modal>

      {/* Loan listing / offers */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!docked && !!sheetPlayer && !!sheetListing} transparent animationType="fade" onRequestClose={() => setLoanSheetId(null)}><ModalSides>
        <Pressable style={styles.modalOverlay} onPress={() => setLoanSheetId(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {loanBody}
          </Pressable>
        </Pressable>
      </ModalSides></Modal>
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
    paddingBottom: 8,
    paddingHorizontal: 16,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  headerSub: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 1 },
  // A phone on its side: back · title · tabs in one slim row
  stickyTopCompact: { paddingBottom: 6 },
  headerCompact: { paddingBottom: 0, justifyContent: "flex-start", gap: 8 },
  titleWrapCompact: { maxWidth: 210, flexShrink: 1 },
  headerTitleCompact: { fontSize: 16 },
  tabsInline: { flex: 1, paddingTop: 0, paddingHorizontal: 0 },
  // A wide screen: the sell / loan panel docked beside the list
  paneBody: { padding: 14, paddingBottom: 40, gap: 12 },
  paneCard: { backgroundColor: theme.colors.secondary, borderRadius: 16, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  paneEmpty: { alignItems: "center", gap: 8, paddingVertical: 28, paddingHorizontal: 20 },
  paneEmptyText: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center", lineHeight: 17 },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 40, gap: 10, width: "100%", maxWidth: 820, alignSelf: "center" },
  hero: { borderRadius: 16, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  heroKicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary },
  heroTitle: { fontSize: 17, fontWeight: "900", color: C.textPrimary, marginTop: 1 },
  heroSub: { fontSize: 11, color: C.textSecondary, marginTop: 2 },
  stack: { flexDirection: "row", overflow: "hidden", backgroundColor: C.surfaceTertiary, marginTop: 4 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontSize: 10.5, color: C.textSecondary },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 10 },
  bigNum: { fontSize: 28, fontWeight: "900", minWidth: 44 },
  rowTitle: { fontSize: 12.5, fontWeight: "800", color: C.textPrimary },
  rowLabel: { fontSize: 11, fontWeight: "700", color: C.textSecondary, width: 92 },
  rowPct: { fontSize: 11, fontWeight: "900", color: C.textPrimary, width: 36, textAlign: "right" },
  miniRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  miniName: { flex: 1, fontSize: 12, fontWeight: "700", color: C.textPrimary },
  miniVal: { fontSize: 12, fontWeight: "900", color: C.textPrimary },
  wageVal: { fontSize: 11.5, fontWeight: "800", color: C.textSecondary, width: 52, textAlign: "right" },
  nationChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: C.surfaceSecondary },
  nationText: { fontSize: 10.5, color: C.textSecondary },
  inlineBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: C.accentSoft },
  inlineBtnText: { fontSize: 11, fontWeight: "800", color: C.accent },
  depthRow: { paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  depthHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 5 },
  depthKey: { fontSize: 13, fontWeight: "900", color: C.textPrimary, width: 28 },
  depthNeed: { marginLeft: "auto", fontSize: 10.5, fontWeight: "800", color: C.textTertiary },
  depthPlayers: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  depthChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent", maxWidth: "48%" },
  depthChipName: { fontSize: 11, fontWeight: "600", color: C.textPrimary, flexShrink: 1 },
  depthChipVal: { fontSize: 11, fontWeight: "900" },
  timelineCol: { flex: 1, alignItems: "center", gap: 3, padding: 6, borderRadius: 10, backgroundColor: C.surfaceSecondary },
  timelineCount: { fontSize: 20, fontWeight: "900" },
  timelineLabel: { fontSize: 10, fontWeight: "800", color: C.textPrimary },
  timelineSub: { fontSize: 9, fontWeight: "700", color: C.textTertiary },
  contractRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  contractMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  playerMeta2: { fontSize: 10.5, color: C.textSecondary, marginTop: 1 },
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
