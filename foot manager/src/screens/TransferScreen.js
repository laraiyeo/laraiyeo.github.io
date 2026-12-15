import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  Dimensions,
  FlatList,
  Animated,
  Image,
  Modal,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { generateRandomPlayer } from "../utils/gameState";
import { theme } from "../styles/theme";
import {
  getTransferMarketPlayers,
  getTeamBrandingRows,
  initDatabase,
} from "../utils/database";
import { PlayerFace } from "../components/UI";
import GeneratedCrest from "../components/GeneratedCrest";
import { getScoutAccuracy } from "../utils/staffSystem";
import { fakePlayerName, fakeTeamName } from "../utils/fictional";
import {
  valuationRange,
  ratingRange,
  askingPrice,
  marketLoanTerms,
  sortMarket,
  offerHint,
} from "../utils/scouting";
import { loanActions, loanAsk, loanedIn, MAX_LOANS_IN, MIN_WAGE_SHARE } from "../utils/loans";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Scouting bands and market order live in utils/scouting.js (pure, tested)
export { valuationRange, ratingRange, marketLoanTerms, sortMarket };

/** The six face attributes shown on market cards. */
const FACE_STATS = [
  ["PAC", "pace"],
  ["SHO", "shooting"],
  ["PAS", "passing"],
  ["DEF", "defending"],
  ["DRI", "dribbling"],
  ["PHY", "physical"],
];

/**
 * One scouted attribute: the label, the value (a "62–70" band unless scouting
 * is elite or the player is ours) and a bar that is solid up to the low end and
 * a lighter shade from the low to the high end.
 */
function ScoutedStat({ player, state, label, statKey, style }) {
  const rr = ratingRange(player, state, statKey);
  const color = theme.getRatingColor(rr.mid / 10);
  return (
    <View style={style}>
      <Text style={styles.expandedStatLabel}>{label}</Text>
      <Text
        style={[
          styles.expandedStatValue,
          { color },
          !rr.exact && styles.expandedStatValueRange,
        ]}
      >
        {rr.label}
      </Text>
      <View style={styles.expandedBarBg}>
        <View
          style={[
            styles.expandedBarFill,
            { width: `${Math.min(100, rr.lo)}%`, backgroundColor: color },
          ]}
        />
        {!rr.exact && (
          <View
            testID={`stat-band-${statKey}`}
            style={[
              styles.expandedBarBand,
              {
                left: `${Math.min(100, rr.lo)}%`,
                width: `${Math.max(0, Math.min(100, rr.hi) - rr.lo)}%`,
                backgroundColor: color,
              },
            ]}
          />
        )}
      </View>
    </View>
  );
}

const fmtM = (n) => `$${((n || 0) / 1000000).toFixed(n > 0 && n < 1000000 ? 2 : 1)}M`;
function loanFeeLabel(t) {
  return t.exact ? fmtM(t.fee) : `${fmtM(t.lo)}–${fmtM(t.hi).slice(1)}`;
}
function wageLabel(w) {
  return `$${Math.round((w || 0) / 1000)}K/wk`;
}

/**
 * Club crest shown on a market player. With real names on, the club's real
 * logo (current behaviour); otherwise the generated crest the rest of the game
 * draws for that look-alike club.
 */
function MarketCrest({ player, logoUrl, realNames, size, style }) {
  if (realNames) {
    return logoUrl ? (
      <Image source={{ uri: logoUrl }} style={[style, { width: size, height: size }]} resizeMode="contain" />
    ) : null;
  }
  if (!player?.teamName) return null;
  return (
    <View style={[style, { width: size, height: size }]} pointerEvents="none">
      <GeneratedCrest name={player.teamName} color={player.teamColor} size={size} />
    </View>
  );
}

// ── Team logo cache (query DB once, reuse across renders) ──
let _teamLogoCache = null;
async function getTeamLogoMap() {
  if (_teamLogoCache) return _teamLogoCache;
  try {
    const rows = await getTeamBrandingRows();
    _teamLogoCache = {};
    for (const row of rows) {
      _teamLogoCache[String(row.team_id)] = {
        logoUrl: row.team_logo_url,
        teamName: row.team_name,
        teamColor: row.team_color || "",
      };
    }
    return _teamLogoCache;
  } catch {
    _teamLogoCache = {};
    return _teamLogoCache;
  }
}

const COUNTRY_FLAGS = {
  Argentina: "\u{1F1E6}\u{1F1F7}",
  Brazil: "\u{1F1E7}\u{1F1F7}",
  France: "\u{1F1EB}\u{1F1F7}",
  Germany: "\u{1F1E9}\u{1F1EA}",
  Spain: "\u{1F1EA}\u{1F1F8}",
  Italy: "\u{1F1EE}\u{1F1F9}",
  England: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}",
  Portugal: "\u{1F1F5}\u{1F1F9}",
  Netherlands: "\u{1F1F3}\u{1F1F1}",
  Belgium: "\u{1F1E7}\u{1F1EA}",
  Croatia: "\u{1F1ED}\u{1F1F7}",
  Uruguay: "\u{1F1FA}\u{1F1FE}",
  Colombia: "\u{1F1E8}\u{1F1F4}",
  Mexico: "\u{1F1F2}\u{1F1FD}",
  Japan: "\u{1F1EF}\u{1F1F5}",
  "South Korea": "\u{1F1F0}\u{1F1F7}",
  Morocco: "\u{1F1F2}\u{1F1E6}",
  Senegal: "\u{1F1F8}\u{1F1F3}",
  Nigeria: "\u{1F1F3}\u{1F1EC}",
  Ghana: "\u{1F1EC}\u{1F1ED}",
  Cameroon: "\u{1F1E8}\u{1F1F2}",
  Egypt: "\u{1F1EA}\u{1F1EC}",
  Tunisia: "\u{1F1F9}\u{1F1F3}",
  Algeria: "\u{1F1E9}\u{1F1FF}",
  Denmark: "\u{1F1E9}\u{1F1F0}",
  Sweden: "\u{1F1F8}\u{1F1EA}",
  Norway: "\u{1F1F3}\u{1F1F4}",
  Poland: "\u{1F1F5}\u{1F1F1}",
  Switzerland: "\u{1F1E8}\u{1F1ED}",
  Austria: "\u{1F1E6}\u{1F1F9}",
  "Czech Republic": "\u{1F1E8}\u{1F1FF}",
  Scotland: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
  Wales: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}",
  Türkiye: "\u{1F1F9}\u{1F1F7}",
  Serbia: "\u{1F1F7}\u{1F1F8}",
  Romania: "\u{1F1F7}\u{1F1F4}",
  Hungary: "\u{1F1ED}\u{1F1FA}",
  Greece: "\u{1F1EC}\u{1F1F7}",
  Ireland: "\u{1F1EE}\u{1F1EA}",
  "Ivory Coast": "\u{1F1E8}\u{1F1EE}",
  Paraguay: "\u{1F1F5}\u{1F1FE}",
  Ecuador: "\u{1F1EA}\u{1F1E8}",
  Peru: "\u{1F1F5}\u{1F1EA}",
  Chile: "\u{1F1E8}\u{1F1F1}",
  "United States": "\u{1F1FA}\u{1F1F8}",
  Canada: "\u{1F1E8}\u{1F1E6}",
  Australia: "\u{1F1E6}\u{1F1FA}",
  "Saudi Arabia": "\u{1F1F8}\u{1F1E6}",
  Iran: "\u{1F1EE}\u{1F1F7}",
  "Costa Rica": "\u{1F1E8}\u{1F1F7}",
  Panama: "\u{1F1F5}\u{1F1E6}",
  Venezuela: "\u{1F1FB}\u{1F1EA}",
  "Bosnia and Herzegovina": "\u{1F1E7}\u{1F1E6}",
  Montenegro: "\u{1F1F2}\u{1F1EA}",
  "North Macedonia": "\u{1F1F2}\u{1F1F0}",
  "DR Congo": "\u{1F1E8}\u{1F1E9}",
  Jamaica: "\u{1F1EF}\u{1F1F2}",
  Honduras: "\u{1F1ED}\u{1F1F3}",
  "El Salvador": "\u{1F1F8}\u{1F1FB}",
};
const getCountryFlag = (n) => COUNTRY_FLAGS[n] || "\u{1F3F3}";
// Normalize text for search — strip accents so "Leao" matches "Leão"
const normalizeForSearch = (text) =>
  (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const ITEM_HEIGHT = 72;
const FOCUS_HEIGHT = 200;
const FOCUS_INDEX = 0;
const PAGE_SIZE = 50;
const GRID_CARD_WIDTH = (SCREEN_WIDTH - 36) / 2;
const GRID_FACE = 48;
const REFRESH_RESET_MATCHES = 3;
const REFRESH_STEP = 500;

const TransferScreen = ({ navigation }) => {
  const { state, dispatch } = useGame();
  // Unlicensed saves (no licence code) show look-alike names and crests
  const realNames = state.realNames !== false;
  const [listHeight, setListHeight] = useState(0);
  const [transferMarket, setTransferMarket] = useState([]);
  const [filteredPlayers, setFilteredPlayers] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [positionFilter, setPositionFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("overall"); // overall, value, age
  const [focusedIndex, setFocusedIndex] = useState(FOCUS_INDEX);
  const [viewMode, setViewMode] = useState("list"); // 'list' | 'grid'
  const [page, setPage] = useState(0);
  const [teamLogoMap, setTeamLogoMap] = useState({});
  const flatListRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);

  // Negotiation state
  const [negotiationPlayer, setNegotiationPlayer] = useState(null);
  const [offerFee, setOfferFee] = useState("");
  const [offerWage, setOfferWage] = useState("");
  const [offerContract, setOfferContract] = useState("3");
  const [patience, setPatience] = useState({}); // playerId -> remaining bars (0-3)
  const [cooldowns, setCooldowns] = useState({}); // playerId -> week when cooldown expires
  const [negotiationResult, setNegotiationResult] = useState(null); // null | 'accepted' | 'rejected'
  const [negotiationMessage, setNegotiationMessage] = useState("");
  const [showRecentTransfers, setShowRecentTransfers] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState(null);
  const [transferMode, setTransferMode] = useState("buy"); // 'buy' | 'loan'
  const [loanDuration, setLoanDuration] = useState("season"); // 'season' | 'half'
  const [loanWageShare, setLoanWageShare] = useState(1); // share of his wage you pay
  const scoutAccuracy = getScoutAccuracy(state);
  const [loanFee, setLoanFee] = useState("");

  // Load team logos from DB once
  useEffect(() => {
    getTeamLogoMap().then(setTeamLogoMap);
  }, []);

  const getCurrentTeam = () => {
    if (!state.playerTeam) return null;
    return state.teams.find((team) => team.id === state.playerTeam);
  };

  const generatePermanentMarket = async () => {
    // Wait for the DB rather than silently falling back to random players
    // when the tab is opened before initialisation has finished.
    let dbOk = false;
    try {
      dbOk = !!(await initDatabase());
    } catch {
      dbOk = false;
    }
    if (dbOk) {
      try {
        const currentTeamId = state.playerTeam
          ? parseInt(state.playerTeam, 10)
          : null;
        // Get ALL available players (not just 50)
        const dbPlayers = await getTransferMarketPlayers({
          count: 20000,
          minOverall: 40,
          maxOverall: 99,
          excludeTeamId: currentTeamId,
        });
        // Load team data for logos and colors
        const teamDataMap = await getTeamLogoMap();
        // Unlicensed: the same look-alike names the league/world use
        const leagueTeams = Object.fromEntries((state.teams || []).map((t) => [String(t.id), t]));
        const worldTeams = state.world?.teams || {};
        return dbPlayers.map((p) => {
          const tid = String(p.team_id || 0);
          const dbTeam = teamDataMap[tid] || {};
          const live = leagueTeams[tid];
          const wt = worldTeams[tid];
          const realTeamName = p.team_name || dbTeam.teamName || "";
          const teamData = {
            teamName: realNames
              ? realTeamName || "Unknown"
              : live?.name || wt?.name || fakeTeamName(realTeamName) || "Unknown",
            teamColor: live?.teamColor || dbTeam.teamColor || wt?.color || "",
            logoUrl: realNames ? dbTeam.logoUrl || "" : "",
          };
          const realName = p.short_name || p.long_name || "Unknown";
          return {
            id: String(p.player_id),
            name: realNames ? realName : fakePlayerName(realName),
            position: p.position || "MID",
            age: p.age || 25,
            overall: p.overall || 50,
            potential: p.potential || p.overall || 50,
            pace: p.pace || 50,
            shooting: p.shooting || 50,
            passing: p.passing || 50,
            defending: p.defending || 50,
            dribbling: p.dribbling || 50,
            physical: p.physic || 50,
            value: p.value_eur || 100000,
            wage: p.wage_eur || 5000,
            contract: 1 + Math.floor(Math.random() * 4),
            morale: 75,
            fitness: 100,
            suspended: 0,
            suspensionAge: 0,
            injured: 0,
            yellowCardAccumulation: 0,
            nationality: p.nationality || "",
            preferredFoot: p.preferred_foot || "Right",
            heightCm: p.height_cm || 180,
            weightKg: p.weight_kg || 75,
            skillMoves: p.skill_moves || 2,
            weakFoot: p.weak_foot || 3,
            playerFaceUrl: "", // generated portraits only
            playerTags: p.player_tags || "",
            playerTraits: p.player_traits || "",
            originalPositions: p.original_positions || "",
            positionRatings: (() => {
              try {
                return p.position_ratings ? JSON.parse(p.position_ratings) : {};
              } catch {
                return {};
              }
            })(),
            jerseyNumber: p.jersey_number || 0,
            teamId: tid,
            teamName: teamData.teamName,
            teamColor: teamData.teamColor || "",
            teamLogoUrl: teamData.logoUrl || "",
            teamHistory: [
              {
                teamId: tid,
                teamName: teamData.teamName,
                teamColor: teamData.teamColor || "",
                teamLogoUrl: teamData.logoUrl || "",
                startSeason: 1,
                startWeek: 1,
              },
            ],
          };
        });
      } catch (err) {
        console.warn("Failed to load transfer market from DB:", err);
      }
    }
    const positions = ["GK", "DEF", "MID", "FWD"];
    const players = [];
    for (let i = 0; i < 200; i++) {
      const pos = positions[Math.floor(Math.random() * positions.length)];
      players.push(generateRandomPlayer(pos, [40, 95]));
    }
    return players;
  };

  useEffect(() => {
    setIsLoading(true);
    generatePermanentMarket().then((players) => {
      setTransferMarket(players);
      setIsLoading(false);
    });
  }, [state.currentSeason, realNames]);

  // Sync transferMarket with live team data — runs on market load and team changes.
  // Guarded by a cheap signature so the 18k-player scan only happens when the
  // squad composition actually changed (previously it ran on every state.teams
  // update, which is what made the transfer tab feel sluggish).
  const teamSignatureRef = useRef("");
  useEffect(() => {
    if (transferMarket.length === 0) return;

    const signature = state.teams
      .map((t) => `${t.id}:${t.players?.length || 0}`)
      .join("|");
    const historyLen = (state.transferHistory || []).length;
    const fullSignature = `${signature}#${historyLen}`;
    if (fullSignature === teamSignatureRef.current) return;
    teamSignatureRef.current = fullSignature;

    const playerTeamMap = new Map();
    for (const team of state.teams) {
      for (const p of team.players || []) {
        playerTeamMap.set(p.id, {
          teamId: team.id,
          teamName: team.name || team.displayName,
          teamColor: team.teamColor || "",
          teamLogoUrl: team.teamLogoUrl || "",
        });
      }
    }
    // Build map of most recent transfer fee per player
    const transferFeeMap = new Map();
    for (const t of state.transferHistory || []) {
      // A loan fee says nothing about what a player is worth
      if (t.playerId && t.amount && !t.loan) {
        transferFeeMap.set(t.playerId, t.amount);
      }
    }
    const userTeamId = state.playerTeam;
    setTransferMarket((prev) => {
      let changed = false;
      const updated = prev
        .map((mp) => {
          const teamData = playerTeamMap.get(mp.id);
          // Remove player if they're now on the user's team
          if (teamData && teamData.teamId === userTeamId) {
            changed = true;
            return null;
          }
          // Update team info from live state for ALL players (not just transferred)
          if (
            teamData &&
            (teamData.teamId !== mp.teamId || teamData.teamName !== mp.teamName)
          ) {
            changed = true;
            return {
              ...mp,
              teamId: teamData.teamId,
              teamName: teamData.teamName,
              teamColor: teamData.teamColor,
              teamLogoUrl: teamData.teamLogoUrl,
              // Update value from transfer fee if available
              ...(transferFeeMap.has(mp.id)
                ? { value: transferFeeMap.get(mp.id) }
                : {}),
            };
          }
          // Update value from transfer fee even if team didn't change
          if (transferFeeMap.has(mp.id) && transferFeeMap.get(mp.id) !== mp.value) {
            changed = true;
            return { ...mp, value: transferFeeMap.get(mp.id) };
          }
          return mp;
        })
        .filter(Boolean);
      return changed ? updated : prev;
    });
  }, [transferMarket.length > 0, state.teams, state.transferHistory]);

  useEffect(() => {
    let filtered = [...transferMarket];

    if (searchQuery) {
      const q = normalizeForSearch(searchQuery);
      filtered = filtered.filter((p) => normalizeForSearch(p.name).includes(q));
    }

    if (positionFilter !== "ALL") {
      filtered = filtered.filter((p) => p.position === positionFilter);
    }

    // Order by what the scouts report, never the true rating or value
    filtered = sortMarket(filtered, sortBy, state);

    setFilteredPlayers(filtered);
  }, [transferMarket, searchQuery, positionFilter, sortBy, scoutAccuracy, state.playerTeam]);

  // Get expected wage based on overall
  const getExpectedWage = (ovr) => {
    if (ovr >= 85) return 200000;
    if (ovr >= 80) return 120000;
    if (ovr >= 75) return 75000;
    if (ovr >= 70) return 45000;
    if (ovr >= 65) return 25000;
    if (ovr >= 60) return 15000;
    return 8000;
  };

  // Check if player is on cooldown
  const isOnCooldown = (playerId) => {
    const expiry = cooldowns[playerId];
    if (!expiry) return false;
    if ((state.currentWeek || 1) >= expiry) {
      return false;
    }
    return true;
  };

  // Open negotiation modal
  const openNegotiation = (player) => {
    if (isOnCooldown(player.id)) {
      const expiry = cooldowns[player.id];
      Alert.alert(
        "Player Unavailable",
        `${player.name} is not interested in negotiating. Try again in Week ${expiry}.`,
      );
      return;
    }
    const team = getCurrentTeam();
    if (!team) return;
    if (team.players.length >= 30) {
      Alert.alert("Squad Full", "Maximum squad size is 30 players.");
      return;
    }
    // Initialize patience if not set
    if (!patience[player.id] && patience[player.id] !== 0) {
      setPatience((prev) => ({ ...prev, [player.id]: 3 }));
    }
    setNegotiationPlayer(player);
    // Open at 90% of the scouts' estimate, not of the (hidden) true value
    setOfferFee(String(Math.round((valuationRange(player, state).mid * 0.9) / 10000) / 100));
    setOfferWage(String(getExpectedWage(player.overall)));
    setOfferContract("3");
    setNegotiationResult(null);
    setNegotiationMessage("");
  };

  // Pay the asking price: the top of the scouts' band (always at or above the
  // true value, so the club accepts), never the hidden minimum
  const signImmediately = (player) => {
    const team = getCurrentTeam();
    if (!team) return;
    const price = askingPrice(player, state);
    if (team.budget < price) {
      Alert.alert(
        "Insufficient Funds",
        `You need $${(price / 1000000).toFixed(1)}M but only have $${(team.budget / 1000000).toFixed(1)}M.`,
      );
      return;
    }
    if (team.players.length >= 30) {
      Alert.alert("Squad Full", "Maximum squad size is 30 players.");
      return;
    }
    dispatch({
      type: "BUY_PLAYER",
      payload: { playerId: player.id, player, fee: price },
    });
    // Record finance entry
    dispatch({
      type: "ADD_FINANCE",
      payload: {
        id: `fin_${player.id}_${Date.now()}`,
        type: "transfer_in",
        description: `Signed ${player.name} (${player.position})`,
        amount: -price,
        balance: getCurrentTeam().budget - price,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    // Send mail
    dispatch({
      type: "ADD_MAIL",
      payload: {
        id: `mail_transfer_${player.id}_${Date.now()}`,
        subject: `Transfer Complete: ${player.name}`,
        body: `${player.name} (${player.position}, ${player.overall} OVR) has signed for your team at $${(price / 1000000).toFixed(1)}M. Welcome to the squad!`,
        type: "transfer",
        playerId: player.id,
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    setTransferMarket((prev) => prev.filter((p) => p.id !== player.id));
    setNegotiationPlayer(null);
    Alert.alert("Transfer Complete", `${player.name} has joined your team!`);
  };

  // Attempt to negotiate
  const attemptNegotiation = () => {
    if (!negotiationPlayer) return;
    const team = getCurrentTeam();
    if (!team) return;

    const feeNum = (parseFloat(offerFee) || 0) * 1000000;
    const wageNum = parseInt(offerWage) || 0;
    const contractNum = parseInt(offerContract) || 3;

    if (feeNum <= 0 || wageNum <= 0) {
      setNegotiationResult("rejected");
      setNegotiationMessage("Please enter valid amounts.");
      return;
    }

    if (team.budget < feeNum) {
      setNegotiationResult("rejected");
      setNegotiationMessage("You don't have enough budget for this fee.");
      return;
    }

    const player = negotiationPlayer;
    const expectedFee = player.value;
    const expectedWage = getExpectedWage(player.overall);

    // Scouts' view of the deal: the asking price range and the minimum the
    // selling club would actually accept (not always the headline value).
    const range = valuationRange(player, state);
    const floorFee = range.minAsk;
    const hardSeller = range.sellerMood > 0.62;

    // Calculate acceptance probability
    const feeRatio = feeNum / expectedFee;
    const wageRatio = wageNum / expectedWage;
    const contractBonus = contractNum >= 2 ? 1 : 0.7;
    const score = feeRatio * 0.55 + wageRatio * 0.35 + contractBonus * 0.1;

    // Any offer at or above the club's real minimum has a chance; a lowball
    // below it never lands, however good the wage offer is.
    const belowFloor = feeNum < floorFee;
    const floorBonus = belowFloor ? 0 : 0.1 + (hardSeller ? 0.05 : 0);

    let accepted = false;
    if (belowFloor) {
      accepted = false;
    } else if (score + floorBonus >= 1.0) {
      accepted = true;
    } else if (score + floorBonus >= 0.85) {
      accepted = Math.random() < (hardSeller ? 0.4 : 0.6);
    } else if (score + floorBonus >= 0.7) {
      accepted = Math.random() < (hardSeller ? 0.15 : 0.3);
    } else if (!belowFloor && Math.random() < 0.12) {
      // A cheeky offer at the floor can still be accepted by a motivated club
      accepted = true;
    }

    if (accepted) {
      const signedPlayer = {
        ...player,
        value: feeNum,
        wage: wageNum,
        contract: contractNum,
      };
      dispatch({
        type: "BUY_PLAYER",
        payload: { playerId: player.id, player: signedPlayer },
      });
      // Record finance entry
      dispatch({
        type: "ADD_FINANCE",
        payload: {
          id: `fin_${player.id}_${Date.now()}`,
          type: "transfer_in",
          description: `Signed ${player.name} (${player.position}) via negotiation`,
          amount: -feeNum,
          balance: team.budget - feeNum,
          week: state.currentWeek,
          season: state.currentSeason,
          timestamp: Date.now(),
        },
      });
      // Send mail
      dispatch({
        type: "ADD_MAIL",
        payload: {
          id: `mail_transfer_${player.id}_${Date.now()}`,
          subject: `Transfer Complete: ${player.name}`,
          body: `${player.name} (${player.position}, ${player.overall} OVR) has accepted your offer and signed for your team at $${(feeNum / 1000000).toFixed(1)}M on a ${contractNum}-year contract. Welcome to the squad!`,
          type: "transfer",
          playerId: player.id,
          read: false,
          week: state.currentWeek,
          season: state.currentSeason,
          timestamp: Date.now(),
        },
      });
      setTransferMarket((prev) => prev.filter((p) => p.id !== player.id));
      setNegotiationResult("accepted");
      setNegotiationMessage(
        `${player.name} has accepted your offer and joined your team!`,
      );
    } else {
      const currentPatience = patience[player.id] ?? 3;
      const newPatience = currentPatience - 1;
      setPatience((prev) => ({ ...prev, [player.id]: newPatience }));

      if (newPatience <= 0) {
        const lockWeek = (state.currentWeek || 1) + 2;
        setCooldowns((prev) => ({ ...prev, [player.id]: lockWeek }));
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `${player.name} is no longer interested in negotiating. Try again in Week ${lockWeek}.`,
        );
      } else {
        setNegotiationResult("rejected");
        const responses = belowFloor
          ? [
              `"That's well below what we'd accept."`,
              `"Our valuation is higher than that."`,
              `"You're a long way off with that fee."`,
            ]
          : [
              `"That's not enough for me."`,
              `"I expected a better offer."`,
              `"You'll need to do better than that."`,
              `"I'm worth more than that."`,
            ];
        // Scout-based feedback only: no hidden minimum, no exact figures
        const hint = ` ${offerHint(feeNum, player, state)}`;
        setNegotiationMessage(
          `${responses[Math.floor(Math.random() * responses.length)]}${hint} (${newPatience} patience remaining)`,
        );
      }
    }
  };

  const buyPlayer = (player) => {
    if (transferMode === "loan") {
      openLoanNegotiation(player);
    } else {
      openNegotiation(player);
    }
  };

  // ── Loan Logic ──
  const openLoanNegotiation = (player) => {
    const team = getCurrentTeam();
    if (!team) return;
    if (team.players.length >= 30) {
      Alert.alert("Squad Full", "Maximum squad size is 30 players.");
      return;
    }
    // Players you have borrowed (not the ones you have lent out)
    if (loanedIn(state).length >= MAX_LOANS_IN) {
      Alert.alert("Loan Limit", `You can only have ${MAX_LOANS_IN} players in on loan.`);
      return;
    }
    setNegotiationPlayer(player);
    setLoanDuration("season");
    setLoanWageShare(1);
    // Open a little under the fee the parent club takes outright (see
    // loanAsk) so there is room to negotiate up.
    const ask = loanAsk(player, state, { length: "season", wageShare: 1 });
    setLoanFee(String(Math.max(0.01, Math.round((ask.safeFee * 0.94) / 10000) / 100)));
    setNegotiationResult(null);
    setNegotiationMessage("");
    // Use patience from buy logic, but loan is easier
    if (!patience[player.id] && patience[player.id] !== 0) {
      setPatience((prev) => ({ ...prev, [player.id]: 3 }));
    }
  };

  const attemptLoan = () => {
    if (!negotiationPlayer) return;
    const team = getCurrentTeam();
    if (!team) return;

    const feeNum = Math.round((parseFloat(loanFee) || 0) * 1000000);
    if (loanedIn(state).length >= MAX_LOANS_IN) {
      setNegotiationResult("rejected");
      setNegotiationMessage(`You already have ${MAX_LOANS_IN} players in on loan.`);
      return;
    }

    if (feeNum <= 0) {
      setNegotiationResult("rejected");
      setNegotiationMessage("Please enter a valid loan fee.");
      return;
    }

    if (team.budget < feeNum) {
      setNegotiationResult("rejected");
      setNegotiationMessage("You don't have enough budget for this loan fee.");
      return;
    }

    const player = negotiationPlayer;
    // The parent club wants a share of his value for the time he's away,
    // plus any wage it still pays; 80% of that is accepted outright.
    const ask = loanAsk(player, state, { length: loanDuration, wageShare: loanWageShare });
    const feeRatio = Math.min(feeNum / Math.max(1, ask.expectedFee), 2);

    // Loan acceptance is easier than buying
    let accepted = false;
    if (feeRatio >= 0.8) {
      accepted = true;
    } else if (feeRatio >= 0.5) {
      accepted = Math.random() < 0.65;
    } else if (feeRatio >= 0.3) {
      accepted = Math.random() < 0.35;
    }

    if (accepted) {
      // Moves him from the parent squad, charges only the fee, sets his wage
      // to your share and records when he goes back (utils/loans.js)
      dispatch({
        type: loanActions.LOAN_IN_PLAYER,
        payload: { player, fee: feeNum, wageShare: ask.wageShare, length: loanDuration },
      });
      setTransferMarket((prev) => prev.filter((p) => p.id !== player.id));
      setNegotiationResult("accepted");
      setNegotiationMessage(`${player.name} has accepted your loan offer!`);
    } else {
      const currentPatience = patience[player.id] ?? 3;
      const newPatience = currentPatience - 1;
      setPatience((prev) => ({ ...prev, [player.id]: newPatience }));
      if (newPatience <= 0) {
        const lockWeek = (state.currentWeek || 1) + 2;
        setCooldowns((prev) => ({ ...prev, [player.id]: lockWeek }));
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `${player.name} is no longer interested in your loan offer.`,
        );
      } else {
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `Offer rejected. (${newPatience} patience remaining)`,
        );
      }
    }
  };

  const currentTeam = getCurrentTeam();

  /**
   * The headline price on a card: the scouted transfer value when buying, or
   * the loan fee (what attemptLoan will accept outright) when loaning.
   * `wide` puts spaces and a second "$" in the range.
   */
  const priceLabel = (player, wide = false) => {
    if (transferMode === "loan") return `Loan ${loanFeeLabel(marketLoanTerms(player, state))}`;
    const r = valuationRange(player, state);
    if (r.exact) return `$${(player.value / 1000000).toFixed(1)}M`;
    return wide
      ? `$${(r.lo / 1000000).toFixed(1)}M – $${(r.hi / 1000000).toFixed(1)}M`
      : `$${(r.lo / 1000000).toFixed(1)}–${(r.hi / 1000000).toFixed(1)}M`;
  };

  // Pagination
  const totalPages = Math.ceil(filteredPlayers.length / PAGE_SIZE);
  const pagedPlayers = filteredPlayers.slice(
    page * PAGE_SIZE,
    (page + 1) * PAGE_SIZE,
  );

  // Reset page when filters change
  useEffect(() => {
    setPage(0);
  }, [searchQuery, positionFilter, sortBy, transferMarket]);

  // Grid item renderer
  const renderGridItem = useCallback(
    ({ item: player }) => {
      const posColor = theme.getPositionColor(player.position);
      return (
        <TouchableOpacity
          style={[styles.gridItem, { width: GRID_CARD_WIDTH }]}
          onPress={() => buyPlayer(player)}
          activeOpacity={0.7}
        >
          {/* Picture with the flag (bottom-left) and crest (bottom-right) on its corners */}
          <View style={styles.gridFaceWrap}>
            <PlayerFace
              name={player.name}
              playerId={player.id}
              size={GRID_FACE}
              color={posColor + "22"}
            />
            {player.nationality ? (
              <Text style={styles.gridCountryFlag}>
                {getCountryFlag(player.nationality)}
              </Text>
            ) : null}
            <MarketCrest
              player={player}
              logoUrl={teamLogoMap[player.teamId]?.logoUrl}
              realNames={realNames}
              size={16}
              style={styles.gridTeamLogo}
            />
          </View>
          <Text
            style={[styles.gridPlayerName, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {player.name}
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              marginTop: 2,
            }}
          >
            <View style={[styles.posPill, { backgroundColor: posColor }]}>
              <Text style={styles.posPillText}>
                {player.originalPositions?.split(",")[0]?.trim() ||
                  player.position}
              </Text>
            </View>
            {(() => {
              const rr = ratingRange(player, state);
              return (
                <Text
                  style={[
                    styles.gridOvr,
                    { color: theme.getRatingColor(rr.mid / 10) },
                  ]}
                >
                  {rr.label}
                </Text>
              );
            })()}
          </View>
          <Text
            style={[styles.gridValue, { color: theme.colors.success }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {priceLabel(player)}
          </Text>
        </TouchableOpacity>
      );
    },
    [buyPlayer, transferMode, state],
  );

  // Pagination controls
  const renderPagination = () => {
    return (
      <View style={styles.bottomBar}>
        {/* Left: Recent transfers button */}
        <TouchableOpacity
          style={styles.bottomBarBtn}
          onPress={() => setShowRecentTransfers(true)}
          activeOpacity={0.7}
        >
          <Ionicons
            name="people-outline"
            size={20}
            color={theme.colors.accent}
          />
        </TouchableOpacity>

        {/* Center: Pagination */}
        {totalPages > 1 ? (
          <View style={styles.paginationCenter}>
            <TouchableOpacity
              disabled={page === 0}
              onPress={() => setPage((p) => Math.max(0, p - 1))}
              style={[styles.pageBtn, { opacity: page === 0 ? 0.3 : 1 }]}
            >
              <Ionicons
                name="chevron-back"
                size={18}
                color={theme.colors.accent}
              />
            </TouchableOpacity>
            <Text
              style={[styles.pageText, { color: theme.colors.textSecondary }]}
            >
              {page + 1} / {totalPages}
            </Text>
            <TouchableOpacity
              disabled={page >= totalPages - 1}
              onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              style={[
                styles.pageBtn,
                { opacity: page >= totalPages - 1 ? 0.3 : 1 },
              ]}
            >
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.colors.accent}
              />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}

        {/* Right: Grid/List toggle */}
        <TouchableOpacity
          style={styles.bottomBarBtn}
          onPress={() => setViewMode((v) => (v === "list" ? "grid" : "list"))}
          activeOpacity={0.7}
        >
          <Ionicons
            name={viewMode === "list" ? "grid-outline" : "list-outline"}
            size={20}
            color={theme.colors.accent}
          />
        </TouchableOpacity>
      </View>
    );
  };

  // Handle scroll to track focused item
  const handleScroll = useCallback(
    (event) => {
      const offsetY = event.nativeEvent.contentOffset.y;
      const newIndex = Math.round(offsetY / ITEM_HEIGHT) + FOCUS_INDEX;
      setFocusedIndex(
        Math.min(filteredPlayers.length - 1, Math.max(0, newIndex)),
      );
    },
    [filteredPlayers.length],
  );

  // Render individual player item
  const renderPlayerItem = useCallback(
    ({ item: player, index }) => {
      const isFocused = index === focusedIndex;
      const posColor = theme.getPositionColor(player.position);

      const inspect = () => setInspectPlayer(player);
      return (
        <TouchableOpacity
          style={[styles.playerItem, isFocused && styles.playerItemFocused]}
          onPress={inspect}
          activeOpacity={0.75}
        >
          <PlayerFace
            name={player.name}
            playerId={player.id}
            size={44}
            color={posColor + "22"}
            style={{ marginRight: 12 }}
          />
          {/* Country flag bottom-left of avatar */}
          {player.nationality ? (
            <Text
              style={[
                styles.listCountryFlag,
                {
                  position: "absolute",
                  left: 12 - 2,
                  top: 12 + 44 - 12,
                  zIndex: 10,
                },
              ]}
            >
              {getCountryFlag(player.nationality)}
            </Text>
          ) : null}
          {/* Team crest bottom-right of avatar */}
          <MarketCrest
            player={player}
            logoUrl={teamLogoMap[player.teamId]?.logoUrl}
            realNames={realNames}
            size={14}
            style={[
              styles.listTeamLogo,
              {
                position: "absolute",
                left: 12 + 44 - 12,
                top: 12 + 44 - 12,
                zIndex: 10,
              },
            ]}
          />

          {/* Basic info */}
          <View style={styles.playerInfo}>
            <Text
              style={[
                styles.playerName,
                isFocused && { color: theme.colors.textPrimary },
              ]}
              numberOfLines={1}
            >
              {player.name}
            </Text>
            <View style={styles.playerMeta}>
              <View style={[styles.posPill, { backgroundColor: posColor }]}>
                <Text style={styles.posPillText}>
                  {player.originalPositions?.split(",")[0]?.trim() ||
                    player.position}
                </Text>
              </View>
              <Text style={styles.playerAge}>Age {player.age}</Text>
              <Text style={styles.playerValue}>{priceLabel(player, true)}</Text>
            </View>
          </View>

          {/* OVR (a scouted range unless scouting is elite) */}
          {(() => {
            const rr = ratingRange(player, state);
            const c = theme.getRatingColor(rr.mid / 10);
            return (
              <View
                style={[
                  styles.ovrBadge,
                  { borderColor: c },
                  !rr.exact && styles.ovrBadgeRange,
                ]}
              >
                <Text
                  style={[
                    styles.ovrText,
                    { color: c },
                    !rr.exact && styles.ovrTextRange,
                  ]}
                >
                  {rr.label}
                </Text>
              </View>
            );
          })()}

          {/* Expanded details (only when focused) */}
          {isFocused && (
            <View style={styles.expandedSection}>
              <View style={styles.expandedStats}>
                {FACE_STATS.map(([l, k]) => (
                  <ScoutedStat
                    key={k}
                    player={player}
                    state={state}
                    label={l}
                    statKey={k}
                    style={styles.expandedStat}
                  />
                ))}
              </View>

              <View style={styles.expandedFooter}>
                <View style={styles.expandedFooterItem}>
                  <Ionicons
                    name="cash-outline"
                    size={14}
                    color={theme.colors.success}
                  />
                  <Text style={styles.expandedFooterText}>
                    {priceLabel(player)}
                    {transferMode === "loan" ? ` + ${wageLabel(player.wage)}` : ""}
                  </Text>
                </View>
                <View style={styles.expandedFooterItem}>
                  <Ionicons
                    name="calendar-outline"
                    size={14}
                    color={theme.colors.textTertiary}
                  />
                  <Text style={styles.expandedFooterText}>
                    {player.age} yrs
                  </Text>
                </View>
                <View style={styles.expandedFooterItem}>
                  <Ionicons
                    name="document-text-outline"
                    size={14}
                    color={theme.colors.textTertiary}
                  />
                  <Text style={styles.expandedFooterText}>
                    {player.contract}yr
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.signButton}
                  onPress={() => buyPlayer(player)}
                >
                  <Text style={styles.signButtonText}>SIGN</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </TouchableOpacity>
      );
    },
    [focusedIndex, buyPlayer, transferMode, state],
  );

  if (!currentTeam) {
    return (
      <View style={styles.container}>
        <Text
          style={{
            color: theme.colors.textSecondary,
            textAlign: "center",
            marginTop: 100,
          }}
        >
          No team selected
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Sticky Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Transfer Market</Text>
        <Text style={styles.headerSubtitle}>
          {transferMode === "buy"
            ? `${filteredPlayers.length} players available`
            : "Loan players from other teams"}
        </Text>

        {/* Buy / Loan toggle */}
        <View style={{ flexDirection: "row", marginTop: 10, gap: 8 }}>
          <TouchableOpacity
            style={[
              styles.modeTab,
              transferMode === "buy" && styles.modeTabActive,
            ]}
            onPress={() => setTransferMode("buy")}
          >
            <Text
              style={[
                styles.modeTabText,
                transferMode === "buy" && styles.modeTabTextActive,
              ]}
            >
              Buy Players
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.modeTab,
              transferMode === "loan" && styles.modeTabActive,
            ]}
            onPress={() => setTransferMode("loan")}
          >
            <Text
              style={[
                styles.modeTabText,
                transferMode === "loan" && styles.modeTabTextActive,
              ]}
            >
              Loan Players
            </Text>
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={18} color={theme.colors.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search players..."
            placeholderTextColor={theme.colors.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.colors.textTertiary}
              />
            </TouchableOpacity>
          )}
        </View>

        {/* Filters */}
        <View style={styles.filtersRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersContent}
          >
            {["ALL", "GK", "DEF", "MID", "FWD"].map((pos) => (
              <TouchableOpacity
                key={pos}
                style={[
                  styles.filterChip,
                  positionFilter === pos && styles.filterChipActive,
                ]}
                onPress={() => setPositionFilter(pos)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color:
                        positionFilter === pos
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {pos === "ALL" ? "All" : pos}
                </Text>
              </TouchableOpacity>
            ))}
            <View style={styles.filterDivider} />
            {["overall", "value", "age"].map((s) => (
              <TouchableOpacity
                key={s}
                style={[
                  styles.filterChip,
                  sortBy === s && styles.filterChipActive,
                ]}
                onPress={() => setSortBy(s)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color:
                        sortBy === s
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {s === "overall" ? "OVR" : s === "value" ? "Price" : "Age"}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Budget */}
        <View style={styles.budgetRow}>
          <Text style={styles.budgetLabel}>Budget </Text>
          <Text style={styles.budgetValue}>
            ${(currentTeam.budget / 1000000).toFixed(1)}M
          </Text>
          <Text style={[styles.budgetLabel, { marginLeft: "auto" }]}>
            {filteredPlayers.length} players
          </Text>
        </View>
      </View>

      {/* Loading indicator in body */}
      {isLoading && (
        <View style={{ paddingVertical: 30, alignItems: "center" }}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 13,
              fontWeight: "600",
              marginTop: 10,
            }}
          >
            Loading players...
          </Text>
        </View>
      )}

      {/* Player list/grid with pagination */}
      {viewMode === "list" ? (
        <FlatList
          key="list"
          ref={flatListRef}
          data={pagedPlayers}
          renderItem={renderPlayerItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
          // Room for the last rows to reach the focus slot at the top and show
          // their in-depth stats above the bottom bar.
          ListFooterComponent={
            <View
              style={{
                height: Math.max(
                  FOCUS_HEIGHT,
                  (listHeight || SCREEN_HEIGHT * 0.6) - ITEM_HEIGHT,
                ),
              }}
            />
          }
        />
      ) : (
        <FlatList
          key="grid"
          data={pagedPlayers}
          renderItem={renderGridItem}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 8, paddingHorizontal: 12 }}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 20, gap: 8 }}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Pagination */}
      {renderPagination()}

      {/* Recent Transfers Modal */}
      <Modal
        visible={showRecentTransfers}
        animationType="slide"
        transparent
        onRequestClose={() => setShowRecentTransfers(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowRecentTransfers(false)}
        >
          <Pressable
            style={[styles.modalContainer, { maxHeight: "70%" }]}
            onPress={(e) => e.stopPropagation()}
          >
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setShowRecentTransfers(false)}
            >
              <Ionicons
                name="close"
                size={22}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
            <Text style={[styles.modalPlayerName, { marginBottom: 16 }]}>
              Recent Transfers
            </Text>
            <FlatList
              data={(state.transferHistory || []).slice(-50).reverse()}
              keyExtractor={(_, i) => String(i)}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
              style={{ maxHeight: 400 }}
              ListEmptyComponent={
                <Text
                  style={{
                    color: theme.colors.textTertiary,
                    textAlign: "center",
                    paddingVertical: 20,
                  }}
                >
                  No transfers yet this season.
                </Text>
              }
              renderItem={({ item: t, index: i }) => (
                <View
                  key={i}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    borderBottomWidth:
                      i < Math.min((state.transferHistory || []).length, 50) - 1
                        ? StyleSheet.hairlineWidth
                        : 0,
                    borderBottomColor: theme.colors.cardBorder,
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "700",
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {t.playerName}
                    </Text>
                    <Text
                      style={{ fontSize: 11, color: theme.colors.textTertiary }}
                    >
                      {t.fromTeam || "?"} → {t.toTeam || "?"}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: theme.colors.success,
                    }}
                  >
                    ${(t.amount / 1000000).toFixed(1)}M
                  </Text>
                  <Text
                    style={{ fontSize: 10, color: theme.colors.textTertiary }}
                  >
                    S{t.season}, W{t.week}
                  </Text>
                </View>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Player detail modal — full card info, like the club view */}
      <Modal
        visible={!!inspectPlayer}
        animationType="fade"
        transparent
        onRequestClose={() => setInspectPlayer(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setInspectPlayer(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {inspectPlayer && (() => {
              const p = inspectPlayer;
              const r = valuationRange(p, state);
              const posColor = theme.getPositionColor(p.position);
              return (
                <>
                  <TouchableOpacity style={styles.modalClose} onPress={() => setInspectPlayer(null)}>
                    <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                  <View style={styles.inspectHead}>
                    <View>
                      <PlayerFace name={p.name} playerId={p.id} size={64} color={posColor + "22"} />
                      {p.nationality ? <Text style={styles.inspectFlag}>{getCountryFlag(p.nationality)}</Text> : null}
                      <MarketCrest player={p} logoUrl={teamLogoMap[p.teamId]?.logoUrl} realNames={realNames} size={20} style={styles.inspectLogo} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalPlayerName} numberOfLines={1}>{p.name}</Text>
                      <Text style={styles.modalPlayerInfo}>
                        {p.position} · {p.age} yrs · {ratingRange(p, state).label} OVR · POT {ratingRange({ ...p, potential: p.potential || p.overall }, state, "potential").label}
                      </Text>
                      <Text style={styles.inspectTeam} numberOfLines={1}>{p.teamName || "Free agent"}</Text>
                      <View style={[styles.inspectPriceRow]}>
                        <Text style={styles.inspectPrice}>{priceLabel(p, true)}</Text>
                        <Text style={styles.inspectAsk}>
                          {transferMode === "loan"
                            ? `+ ${wageLabel(p.wage)} wages`
                            : `asking $${(askingPrice(p, state) / 1000000).toFixed(1)}M`}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.inspectStats}>
                    {FACE_STATS.map(([l, k]) => (
                      <ScoutedStat key={k} player={p} state={state} label={l} statKey={k} style={styles.inspectStat} />
                    ))}
                  </View>

                  <View style={styles.inspectMeta}>
                    {[
                      ["Preferred foot", p.preferredFoot || "Right"],
                      ["Height", `${p.heightCm || 180} cm`],
                      ["Weak foot", `${p.weakFoot ?? 3}★`],
                      ["Skill moves", `${p.skillMoves ?? 2}★`],
                      ["Wage", `$${((p.wage || 0) / 1000).toFixed(0)}K/wk`],
                      ["Contract", `${p.contract || 1} yr`],
                    ].map(([l, v]) => (
                      <View key={l} style={styles.inspectMetaRow}>
                        <Text style={styles.inspectMetaLabel}>{l}</Text>
                        <Text style={styles.inspectMetaValue}>{v}</Text>
                      </View>
                    ))}
                  </View>

                  {p.teamName ? (
                    <Text style={styles.inspectFootnote}>Playing for {p.teamName}. Scout reports update as your scouting network improves.</Text>
                  ) : null}

                  <View style={styles.inspectActions}>
                    <TouchableOpacity
                      testID="inspect-offer"
                      style={[styles.modalActionBtn, styles.modalActionBtnPrimary]}
                      onPress={() => { setInspectPlayer(null); buyPlayer(p); }}
                    >
                      <Text style={styles.modalActionTextPrimary}>
                        {transferMode === "loan" ? "Loan offer" : "Make an offer"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Negotiation Modal */}
      <Modal
        visible={!!negotiationPlayer}
        animationType="slide"
        transparent
        onRequestClose={() => setNegotiationPlayer(null)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setNegotiationPlayer(null)}
        >
          <Pressable
            style={styles.modalContainer}
            onPress={(e) => e.stopPropagation()}
          >
            {negotiationPlayer && (
              <>
                {/* Close button - top right */}
                <TouchableOpacity
                  style={styles.modalClose}
                  onPress={() => setNegotiationPlayer(null)}
                >
                  <Ionicons name="close" size={22} color={"#fff"} />
                </TouchableOpacity>

                {/* Header - tap to view player details */}
                <TouchableOpacity
                  style={styles.modalHeader}
                  onPress={() => {
                    setNegotiationPlayer(null);
                    const playerTeam = state.teams.find(
                      (t) => t.id === negotiationPlayer.teamId,
                    );
                    navigation.navigate("PlayerDetail", {
                      player: negotiationPlayer,
                      team: playerTeam || null,
                    });
                  }}
                  activeOpacity={0.7}
                >
                  {/* Player headshot with overlays */}
                  <View style={styles.modalAvatarWrap}>
                    <PlayerFace
                      name={negotiationPlayer.name}
                      playerId={negotiationPlayer.id}
                      size={56}
                      color={
                        theme.getPositionColor(negotiationPlayer.position) +
                        "22"
                      }
                    />
                    {negotiationPlayer.nationality ? (
                      <Text style={styles.modalCountryFlag}>
                        {getCountryFlag(negotiationPlayer.nationality)}
                      </Text>
                    ) : null}
                    <MarketCrest
                      player={negotiationPlayer}
                      logoUrl={teamLogoMap[negotiationPlayer.teamId]?.logoUrl}
                      realNames={realNames}
                      size={18}
                      style={styles.modalTeamLogo}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.modalPlayerName} numberOfLines={1}>
                      {negotiationPlayer.name}
                    </Text>
                    <Text style={styles.modalPlayerInfo}>
                      {negotiationPlayer.position} · {negotiationPlayer.age} yrs
                      · {ratingRange(negotiationPlayer, state).label} OVR
                    </Text>
                    {(() => {
                      if (transferMode !== "loan") {
                        return (
                          <>
                            <View style={styles.modalPriceTag}>
                              <Text style={styles.modalPriceText}>
                                {priceLabel(negotiationPlayer, true)}
                              </Text>
                            </View>
                            <Text style={styles.modalAskHint}>
                              Scout estimate of his value. Asking price {"$"}{(askingPrice(negotiationPlayer, state) / 1000000).toFixed(1)}M; the club may take less.
                            </Text>
                          </>
                        );
                      }
                      const t = marketLoanTerms(negotiationPlayer, state, { length: loanDuration, wageShare: loanWageShare });
                      return (
                        <>
                          <View style={styles.modalPriceTag}>
                            <Text style={styles.modalPriceText}>Loan {loanFeeLabel(t)}</Text>
                          </View>
                          <Text style={styles.modalAskHint}>
                            Scout estimate of the fee his club takes without haggling. You pay {Math.round(loanWageShare * 100)}% of his wage ({wageLabel(t.wage)}) until {t.endWeek ? `week ${t.endWeek}` : "the end of the season"}; he then goes back.
                          </Text>
                        </>
                      );
                    })()}
                  </View>
                </TouchableOpacity>

                {/* Patience bar */}
                <View style={styles.patienceRow}>
                  {[0, 1, 2].map((i) => {
                    const remaining = patience[negotiationPlayer.id] ?? 3;
                    return (
                      <View
                        key={i}
                        style={[
                          styles.patienceBar,
                          {
                            backgroundColor:
                              i < remaining
                                ? remaining === 3
                                  ? "#34C759"
                                  : remaining === 2
                                    ? "#FF9500"
                                    : "#FF3B30"
                                : "rgba(255,255,255,0.1)",
                          },
                        ]}
                      />
                    );
                  })}
                  <Text style={styles.patienceLabel}>
                    {patience[negotiationPlayer.id] ?? 3} negotiations left
                  </Text>
                </View>

                {/* Fee and Wage */}
                <View style={styles.modalInputSection}>
                  <View style={styles.modalInputRow}>
                    {transferMode === "buy" ? (
                      <>
                        <View style={styles.modalInputWrapper}>
                          <Text style={styles.modalInputLabel}>
                            Transfer Fee
                          </Text>
                          <TextInput
                            style={styles.modalInput}
                            value={offerFee}
                            onChangeText={setOfferFee}
                            keyboardType="numeric"
                            placeholder="0.0"
                            placeholderTextColor={theme.colors.textTertiary}
                          />
                          <Text style={styles.modalInputSuffix}>$M</Text>
                        </View>
                        <View style={styles.modalInputWrapper}>
                          <Text style={styles.modalInputLabel}>
                            Wage / Year
                          </Text>
                          <TextInput
                            style={styles.modalInput}
                            value={offerWage}
                            onChangeText={setOfferWage}
                            keyboardType="numeric"
                            placeholder="0"
                            placeholderTextColor={theme.colors.textTertiary}
                          />
                          <Text style={styles.modalInputSuffix}>$/mth.</Text>
                        </View>
                        <View
                          style={[styles.modalInputWrapper, { maxWidth: 80 }]}
                        >
                          <Text style={styles.modalInputLabel}>Contract</Text>
                          <TextInput
                            style={styles.modalInput}
                            value={offerContract}
                            onChangeText={setOfferContract}
                            keyboardType="numeric"
                            placeholder="3"
                            placeholderTextColor={theme.colors.textTertiary}
                          />
                          <Text style={styles.modalInputSuffix}>yrs</Text>
                        </View>
                      </>
                    ) : (
                      <>
                        <View style={styles.modalInputWrapper}>
                          <Text style={styles.modalInputLabel}>Loan Fee</Text>
                          <TextInput
                            style={styles.modalInput}
                            value={loanFee}
                            onChangeText={setLoanFee}
                            keyboardType="numeric"
                            placeholder="0.0"
                            placeholderTextColor={theme.colors.textTertiary}
                          />
                          <Text style={styles.modalInputSuffix}>$M</Text>
                        </View>
                      </>
                    )}
                  </View>
                  {transferMode === "loan" && (
                    <View style={styles.loanOptions}>
                      <Text style={styles.modalInputLabel}>Length</Text>
                      <View style={styles.loanChipRow}>
                        {[["season", "Rest of season"], ["half", "Half season"]].map(([k, l]) => (
                          <TouchableOpacity
                            key={k}
                            testID={`loan-length-${k}`}
                            style={[styles.loanChip, loanDuration === k && styles.loanChipActive]}
                            onPress={() => setLoanDuration(k)}
                          >
                            <Text style={[styles.loanChipText, loanDuration === k && styles.loanChipTextActive]}>{l}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={[styles.modalInputLabel, { marginTop: 8 }]}>Wage you pay</Text>
                      <View style={styles.loanChipRow}>
                        {[1, 0.75, 0.5, MIN_WAGE_SHARE].map((v) => (
                          <TouchableOpacity
                            key={v}
                            testID={`loan-share-${Math.round(v * 100)}`}
                            style={[styles.loanChip, loanWageShare === v && styles.loanChipActive]}
                            onPress={() => setLoanWageShare(v)}
                          >
                            <Text style={[styles.loanChipText, loanWageShare === v && styles.loanChipTextActive]}>{Math.round(v * 100)}%</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  )}
                </View>

                {/* Buttons */}
                <View style={styles.modalButtons}>
                  {negotiationResult === "accepted" ? (
                    <TouchableOpacity
                      style={[
                        styles.modalBtn,
                        { backgroundColor: theme.colors.accent },
                      ]}
                      onPress={() => setNegotiationPlayer(null)}
                    >
                      <Text style={styles.modalBtnText}>Done</Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      {transferMode !== "loan" && (
                      <TouchableOpacity
                        style={[
                          styles.modalBtn,
                          {
                            backgroundColor: "transparent",
                            borderWidth: 1,
                            borderColor: theme.colors.accent,
                          },
                        ]}
                        onPress={() => signImmediately(negotiationPlayer)}
                      >
                        <Text
                          style={[
                            styles.modalBtnText,
                            { color: theme.colors.accent },
                          ]}
                        >
                          Pay asking $
                          {(askingPrice(negotiationPlayer, state) / 1000000).toFixed(1)}M
                        </Text>
                      </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[
                          styles.modalBtn,
                          { backgroundColor: theme.colors.accent },
                        ]}
                        onPress={
                          transferMode === "loan"
                            ? attemptLoan
                            : attemptNegotiation
                        }
                      >
                        <Text style={styles.modalBtnText}>
                          {transferMode === "loan"
                            ? "Make Loan Offer"
                            : "Negotiate"}
                        </Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },

  // Header
  header: {
    paddingTop: 60,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },

  // Mode tabs
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  modeTabActive: {
    backgroundColor: theme.colors.accent + "22",
    borderColor: theme.colors.accent,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  modeTabTextActive: {
    color: theme.colors.accent,
  },

  // Search
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: theme.colors.textPrimary,
    paddingVertical: 0,
  },

  // Filters
  filtersRow: { marginTop: 10 },
  filtersContent: { gap: 6, alignItems: "center" },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  filterChipActive: {
    backgroundColor: theme.colors.accent + "22",
    borderColor: theme.colors.accent + "44",
  },
  filterChipText: { fontSize: 12, fontWeight: "700" },
  filterDivider: {
    width: 1,
    height: 20,
    backgroundColor: theme.colors.cardBorder,
    marginHorizontal: 4,
  },

  // Budget
  budgetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  budgetLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  budgetValue: { fontSize: 16, fontWeight: "800", color: theme.colors.success },

  // List
  listContent: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 40 },

  // Player item
  playerItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 12,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    flexWrap: "wrap",
  },
  playerItemFocused: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.accent + "44",
    borderWidth: 1.5,
    marginBottom: 8,
  },

  // Avatar (PlayerFace handles its own border/clipping)
  playerAvatarText: { fontSize: 15, fontWeight: "800" },
  listCountryFlag: {
    fontSize: 11,
    zIndex: 10,
  },
  listTeamLogo: {
    width: 14,
    height: 14,
    borderRadius: 3,
    zIndex: 10,
  },

  // Info
  playerInfo: { flex: 1 },
  playerName: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  playerMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  posPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
  posPillText: { fontSize: 9, fontWeight: "800", color: "#fff" },
  playerAge: { fontSize: 12, color: theme.colors.textTertiary },
  playerValue: { fontSize: 12, fontWeight: "600", color: theme.colors.success },

  // OVR
  ovrBadge: {
    width: 40,
    height: 40,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    marginLeft: 8,
  },
  ovrText: { fontSize: 16, fontWeight: "800" },
  ovrBadgeRange: { width: "auto", minWidth: 40, paddingHorizontal: 4 },
  ovrTextRange: { fontSize: 12 },

  // Expanded section
  expandedSection: {
    width: "100%",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  expandedStats: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  expandedStat: { width: "30%", alignItems: "center" },
  expandedStatLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  expandedStatValue: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginTop: 2,
  },
  expandedBarBg: {
    width: "100%",
    height: 3,
    backgroundColor: theme.colors.primary,
    borderRadius: 2,
    marginTop: 4,
    overflow: "hidden",
  },
  expandedBarFill: { height: "100%", borderRadius: 2 },
  loanOptions: { marginTop: 10 },
  loanChipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  loanChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.cardBorder },
  loanChipActive: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  loanChipText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  loanChipTextActive: { color: "#fff" },
  // Scouting uncertainty: lighter shade from the low to the high estimate
  expandedBarBand: { position: "absolute", top: 0, bottom: 0, opacity: 0.35 },
  expandedStatValueRange: { fontSize: 13, letterSpacing: -0.2 },

  expandedFooter: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 12,
  },
  expandedFooterItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  expandedFooterText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: "600",
  },
  signButton: {
    marginLeft: "auto",
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 8,
  },
  signButtonText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },

  // Grid view
  gridItem: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  gridPlayerName: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
    textAlign: "center",
  },
  gridOvr: {
    fontSize: 14,
    fontWeight: "800",
  },
  gridValue: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
  },
  gridFaceWrap: {
    position: "relative",
    width: GRID_FACE,
    height: GRID_FACE,
  },
  gridCountryFlag: {
    position: "absolute",
    bottom: -3,
    left: -3,
    fontSize: 12,
    zIndex: 5,
  },
  gridTeamLogo: {
    position: "absolute",
    bottom: -3,
    right: -3,
    width: 16,
    height: 16,
    borderRadius: 3,
    zIndex: 5,
  },

  // Bottom bar (pagination + controls)
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  bottomBarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  paginationCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  pageBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  pageText: {
    fontSize: 13,
    fontWeight: "600",
  },

  // Negotiation modal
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
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    paddingRight: 30,
  },
  modalAvatarWrap: {
    position: "relative",
    width: 56,
    height: 56,
  },
  modalCountryFlag: {
    position: "absolute",
    bottom: -2,
    left: -2,
    fontSize: 14,
    zIndex: 10,
  },
  modalTeamLogo: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    zIndex: 10,
  },
  modalPlayerName: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  modalPlayerInfo: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  modalPriceTag: {
    backgroundColor: "rgba(94,152,247,0.15)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: "flex-start",
    marginTop: 6,
  },
  modalPriceText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.accent,
  },
  modalAskHint: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 3 },
  inspectHead: { flexDirection: "row", gap: 12, alignItems: "flex-start", marginBottom: 12, paddingRight: 24 },
  inspectFlag: { position: "absolute", bottom: 14, left: -3, fontSize: 15 },
  inspectLogo: { position: "absolute", bottom: 14, right: -3, width: 20, height: 20 },
  inspectTeam: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  inspectPriceRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 },
  inspectPrice: { fontSize: 15, fontWeight: "900", color: theme.colors.accent },
  inspectAsk: { fontSize: 10.5, fontWeight: "700", color: theme.colors.textTertiary },
  inspectStats: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  inspectStat: { width: "31%", flexGrow: 1, alignItems: "center", paddingVertical: 6, borderRadius: 9, backgroundColor: theme.colors.surfaceSecondary },
  inspectMeta: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder, paddingTop: 8 },
  inspectMetaRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  inspectMetaLabel: { fontSize: 11, color: theme.colors.textTertiary },
  inspectMetaValue: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary },
  inspectFootnote: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 10, lineHeight: 15 },
  inspectActions: { marginTop: 14 },
  patienceRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -4,
    marginBottom: 12,
    gap: 6,
  },
  patienceBar: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  patienceLabel: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginLeft: 4,
  },
  modalInputSection: {
    marginBottom: 16,
  },
  modalInputRow: {
    flexDirection: "row",
    gap: 8,
  },
  modalInputWrapper: {
    flex: 1,
  },
  modalInputLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  modalInput: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    textAlign: "center",
  },
  modalInputSuffix: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    textAlign: "center",
    marginTop: 2,
  },
  resultBox: {
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
  resultText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  modalButtons: {
    flexDirection: "row",
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#fff",
  },
  modalClose: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 20,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 55, 55, 0.71)",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default TransferScreen;
