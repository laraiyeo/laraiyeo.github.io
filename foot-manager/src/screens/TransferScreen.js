import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  FlatList,
  Animated,
  Image,
  Modal,
  Pressable,
  ActivityIndicator,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { generateRandomPlayer } from "../utils/gameState";
import { marketFreeAgents, retiredIdSet } from "../utils/retirement";
import { setWorldContext, worldRegens, dbTeamName, worldYearsOf } from "../utils/worldPlayers";
import { worldYouthMarket, careerTakenIds } from "../utils/aiYouth";
import { BASE_YEAR } from "../utils/schedule";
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
  scoutedValue,
  askingPrice,
  marketLoanTerms,
  sortMarket,
  offerHint,
  baseRatingWidth,
} from "../utils/scouting";
import { loanActions, loanAsk, loanedIn, MAX_LOANS_IN, MIN_WAGE_SHARE } from "../utils/loans";
import { recentTransferRows, rowFeeLabel, RECENT_FILTERS, RECENT_SORTS, leagueSeasonOver, seasonTransferMoves, feeText } from "../utils/recentTransfers";
import { diff } from "../utils/difficulty";
import { negotiationOf, unlockLabel, negotiationActions, NEGOTIATION_TRIES, expectedWage, askingTerms, wageTooLow, offerScore } from "../utils/negotiations";
import { withKnown, knownMarketEntries } from "../utils/knownPlayers";
import { useSort, SortArrow } from "../components/SortControl";
import { sortA11yLabel } from "../utils/sorting";
import { MARKET_SORT_DIRS } from "../utils/scouting";
import {
  EMPTY_RANGES,
  OVR_BOUNDS,
  AGE_BOUNDS,
  priceKey,
  isOpenRange,
  activeRangeCount,
  filterMarketByRanges,
  intSteps,
  moneySteps,
  rangeToIndices,
  indicesToRange,
  rangeLabel,
  shownPrice,
  shownLoanFee,
} from "../utils/marketFilters";
import RangeSlider from "../components/RangeSlider";
import { faceAttributes } from "../utils/careerStats";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { flagEmoji } from "../utils/flags";
import useAfterTransition from "../utils/useAfterTransition";
import ModalSides from "../components/ModalSides";


// Scouting bands and market order live in utils/scouting.js (pure, tested)
export { valuationRange, ratingRange, marketLoanTerms, sortMarket };

// Market sort chips; dir = natural direction (OVR high→low, price cheapest first, age youngest first)
const MARKET_SORT_CHIPS = [
  { key: "overall", label: "OVR", dir: MARKET_SORT_DIRS.overall },
  { key: "value", label: "Price", dir: MARKET_SORT_DIRS.value },
  { key: "age", label: "Age", dir: MARKET_SORT_DIRS.age },
];

/**
 * The six face attributes shown on market cards: [label, scouting key, value].
 * Keepers get their goalkeeping attributes (DIV/HAN/KIC/REF/SPD/POS), the same
 * rows and scouting bands as the player screen (careerStats.faceAttributes).
 */
const faceStats = (player) => faceAttributes(player).map((a) => [a.k, a.key, a.v]);

/**
 * One scouted attribute: the label, the value (a "62–70" band unless scouting
 * is elite or the player is ours) and a bar that is solid up to the low end and
 * a lighter shade from the low to the high end.
 */
function ScoutedStat({ player, state, label, statKey, value, style }) {
  // value: a derived figure (keeper attributes) banded with the same seed as the player screen
  const rr = value !== undefined ? scoutedValue(player, state, value, statKey) : ratingRange(player, state, statKey);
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

/** Small crest for a club in the recent-transfers view (real logo, else generated crest). */
function RecentCrest({ club, size, realNames, logoMap }) {
  const logo = realNames ? club?.logoUrl || logoMap?.[club?.id]?.logoUrl : "";
  if (logo) return <Image source={{ uri: logo }} style={{ width: size, height: size }} resizeMode="contain" />;
  if (!club?.name || club.name === "Unknown" || club.name === "Free Agent") {
    return <Ionicons name="person-outline" size={size - 2} color={theme.colors.textTertiary} />;
  }
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      <GeneratedCrest name={club.name} color={club.color} size={size} />
    </View>
  );
}

/** Face with the flag (bottom-left) and the destination club's crest (bottom-right). */
function RecentFace({ r, size, realNames, logoMap }) {
  const posColor = theme.getPositionColor(r.position || "MID");
  const crest = size >= 48 ? 16 : 14;
  return (
    <View style={{ width: size, height: size }}>
      <PlayerFace name={r.playerName} playerId={r.playerId} size={size} color={posColor + "22"} />
      {r.nationality ? <Text style={[styles.cornerFlag, { fontSize: size >= 48 ? 12 : 11 }]}>{getCountryFlag(r.nationality)}</Text> : null}
      <View style={[styles.cornerCrest, { width: crest, height: crest }]} pointerEvents="none">
        <RecentCrest club={r.to} size={crest} realNames={realNames} logoMap={logoMap} />
      </View>
    </View>
  );
}

function RecentEmpty({ filtered }) {
  return (
    <View style={styles.recentEmpty}>
      <Ionicons name="swap-horizontal-outline" size={36} color={theme.colors.textTertiary} />
      <Text style={styles.recentEmptyTitle}>{filtered ? "No transfers match" : "No transfers yet"}</Text>
      <Text style={styles.recentEmptyText}>
        {filtered ? "Try another filter or search." : "Signings, sales and loans across the league show up here with their fees and contracts."}
      </Text>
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
const getCountryFlag = (n) => COUNTRY_FLAGS[n] || flagEmoji(n) || "\u{1F3F3}";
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
const GRID_FACE = 48;
const REFRESH_RESET_MATCHES = 3;
const REFRESH_STEP = 500;

const MARKET_PANES = { leftFlex: 1.35, rightFlex: 1 };
const NEGOTIATION_LOCK_TEXT = "a couple of weeks";

const TransferMarket = ({ navigation, route }) => {
  const { headerTop, compact, split } = useScreenSize(); // status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  // Re-measured on rotation (was read once at load)
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useScreenSize();
  // Wide landscape (split): the market as a grid on the left, the tapped
  // player's scout report (and the offer button) docked on the right
  const marketSplit = split;
  const GRID_W = marketSplit ? Math.floor(paneWidths(SCREEN_WIDTH, MARKET_PANES).left) : SCREEN_WIDTH;
  // Two cards a row on a phone, three or four on a wide (landscape / tablet) screen
  const GRID_COLS = marketSplit
    ? Math.max(2, Math.min(4, Math.floor((GRID_W - 24 + 8) / 150)))
    : SCREEN_WIDTH >= 1000 ? 4 : SCREEN_WIDTH >= 700 ? 3 : 2;
  const GRID_CARD_WIDTH = (GRID_W - 28 - 8 * (GRID_COLS - 1)) / GRID_COLS;
  const { state, dispatch } = useGame();
  // Unlicensed saves (no licence code) show look-alike names and crests
  const realNames = state.realNames !== false;
  const [listHeight, setListHeight] = useState(0);
  const [transferMarket, setTransferMarket] = useState([]);
  const [filteredPlayers, setFilteredPlayers] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [positionFilter, setPositionFilter] = useState("ALL");
  // Market sort: overall | value | age — tap the active chip to reverse it
  const { key: sortBy, dir: sortDir, onSort: setSortBy } = useSort("overall", "desc", MARKET_SORT_CHIPS);
  // OVR / price / age ranges (utils/marketFilters.js). Kept while the screen
  // is mounted; the sheet edits a draft and applies it in one go.
  const [ranges, setRanges] = useState(EMPTY_RANGES);
  const [rangeDraft, setRangeDraft] = useState(null); // non-null while the sheet is open
  const [focusedIndex, setFocusedIndex] = useState(FOCUS_INDEX);
  const [viewMode, setViewMode] = useState("list"); // 'list' | 'grid'
  const effViewMode = marketSplit ? "grid" : viewMode; // split: always the grid
  const [page, setPage] = useState(0);
  const [teamLogoMap, setTeamLogoMap] = useState({});
  const flatListRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);

  // Negotiation state
  const [negotiationPlayer, setNegotiationPlayer] = useState(null);
  const [offerFee, setOfferFee] = useState("");
  const [offerWage, setOfferWage] = useState("");
  const [offerContract, setOfferContract] = useState("3");
  // Tries left with each player live in the game state (utils/negotiations.js),
  // so leaving the screen or reloading never resets them
  const [seasonMovesOpen, setSeasonMovesOpen] = useState(false);
  const [seasonMovesTeam, setSeasonMovesTeam] = useState(null); // expanded club in the season review
  const [negotiationResult, setNegotiationResult] = useState(null); // null | 'accepted' | 'rejected'
  const [negotiationMessage, setNegotiationMessage] = useState("");
  // Recent transfers view (transferMode "recent"): which moves and in what order
  const [recentFilter, setRecentFilter] = useState("all");
  const { key: recentSort, dir: recentDir, onSort: setRecentSort } = useSort("date", "desc", RECENT_SORTS);
  const [inspectPlayer, setInspectPlayer] = useState(null);
  const [transferMode, setTransferMode] = useState("buy"); // 'buy' | 'loan' | 'recent'
  const [loanDuration, setLoanDuration] = useState("season"); // 'season' | 'half'
  const [loanWageShare, setLoanWageShare] = useState(1); // share of his wage you pay
  // Memo key for everything drawn from the scouting bands: the scout (Eye,
  // morale), the network level and the transfer history (players once at the club)
  const scoutAccuracy = `${getScoutAccuracy(state)}|${baseRatingWidth(state)}|${(state.transferHistory || []).length}`;
  const [loanFee, setLoanFee] = useState("");
  const rangeMode = transferMode === "loan" ? "loan" : "buy";

  // The Scout screen opens a reported player here: search the market for him
  useEffect(() => {
    const q = route?.params?.search;
    if (!q) return;
    setTransferMode("buy");
    setPositionFilter("ALL");
    setSearchQuery(String(q));
  }, [route?.params?.search, route?.params?.at]);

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
        // Get ALL available players (not just 50), aged for this career
        // (utils/worldPlayers.js); the world's retirees come too, for their regens
        setWorldContext(state);
        const dbPlayers = await getTransferMarketPlayers({
          count: 20000,
          minOverall: 40,
          maxOverall: 99,
          excludeTeamId: currentTeamId,
          keepRetired: true,
        });
        // Load team data for logos and colors
        const teamDataMap = await getTeamLogoMap();
        // Unlicensed: the same look-alike names the league/world use
        const leagueTeams = Object.fromEntries((state.teams || []).map((t) => [String(t.id), t]));
        const worldTeams = state.world?.teams || {};
        // Look-alike club names once per club, not once per player (18k rows)
        const fakeClubs = new Map();
        const fakeClub = (name, color) => {
          const k = `${name}|${color}`;
          if (!fakeClubs.has(k)) fakeClubs.set(k, fakeTeamName(name, color));
          return fakeClubs.get(k);
        };
        return dbPlayers.map((p) => {
          const tid = String(p.team_id || 0);
          const dbTeam = teamDataMap[tid] || {};
          const live = leagueTeams[tid];
          const wt = worldTeams[tid];
          const realTeamName = p.team_name || dbTeam.teamName || "";
          const teamData = {
            teamName: realNames
              ? realTeamName || "Unknown"
              : live?.name || wt?.name || fakeClub(realTeamName, dbTeam.teamColor) || "Unknown",
            teamColor: live?.teamColor || dbTeam.teamColor || wt?.color || "",
            logoUrl: realNames ? dbTeam.logoUrl || "" : "",
          };
          const realName = p.short_name || p.long_name || "Unknown";
          return {
            id: String(p.player_id),
            name: realNames ? realName : fakePlayerName(realName, p.nationality),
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
            // Announced in January that this season is his last: he still plays it out
            ...(p.retired_season != null ? { worldRetired: p.retired_season, ...(p.retired_season >= (state.currentSeason || 1) ? { retiring: { year: BASE_YEAR + p.retired_season, season: p.retired_season } } : {}) } : {}),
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
      // Retired players leave the database-built market; their regens join
      // it as free agents (retirement.js)
      const retired = retiredIdSet(state);
      // The rest of the world retires too (worldPlayers.js): gone from the
      // market after his last season, back as a regen a season later
      const season = state.currentSeason || 1;
      const goneWorld = players.filter((p) => p.worldRetired != null && season > p.worldRetired);
      const active = goneWorld.length ? players.filter((p) => !(p.worldRetired != null && season > p.worldRetired)) : players;
      const listed = retired.size ? active.filter((p) => !retired.has(String(p.id))) : active;
      const taken = new Set([...(state.teams || []).flatMap((t) => (t.players || []).map((p) => String(p.id))), ...(state.freeAgents || []).map((p) => String(p.id)), ...(state.retiredIds || []).map(String)]);
      // …and the youngsters other leagues' clubs brought through (aiYouth.js)
      const regens = [...worldRegens(goneWorld, { season, taken }), ...worldYouthMarket(state, { taken: careerTakenIds(state), realNames, dbName: dbTeamName })];
      // Players of the career's other clubs the database doesn't have (academy
      // graduates, regens, signings of generated players) — the old club's too
      // after a change of job
      const have = new Set([...listed, ...regens].map((p) => String(p.id)));
      const mine = String(state.playerTeam);
      const liveOnly = [];
      for (const t of state.teams || []) {
        if (t.guest || String(t.id) === mine) continue;
        for (const p of t.players || []) {
          if (have.has(String(p.id)) || retired.has(String(p.id))) continue;
          liveOnly.push({ ...p, id: String(p.id), teamId: t.id, teamName: t.name || t.displayName, teamColor: t.teamColor || "", teamLogoUrl: t.teamLogoUrl || "", teamHistory: p.teamHistory || [] });
        }
      }
      // Players who have been through the club and left the league: the
      // figures the manager knew, not the database's (knownPlayers.js)
      const known = state.knownPlayers ? listed.map((p) => withKnown(state, p)) : listed;
      // A fresh list from the database: sync it with the live squads again
      teamSignatureRef.current = "";
      removedRef.current = new Map();
      const base = [...marketFreeAgents(state), ...regens, ...liveOnly, ...known];
      // …and known players the database can't list (the first squad's, sold abroad)
      const missing = state.knownPlayers ? knownMarketEntries(state, new Set(base.map((p) => String(p.id)))) : [];
      setTransferMarket(missing.length ? [...base, ...missing] : base);
      // (loaded once the list below is filtered and sorted from it: no "no players match" in between)
    });
    // (a new job: the market is rebuilt without the new club, and with the old
    // one; a New Year: the world's players a year older, worldPlayers.js)
  }, [state.currentSeason, realNames, state.playerTeam, worldYearsOf(state)]);

  // Sync transferMarket with live team data — runs on market load and team changes.
  // Guarded by a cheap signature so the 18k-player scan only happens when the
  // squad composition actually changed (previously it ran on every state.teams
  // update, which is what made the transfer tab feel sluggish).
  const teamSignatureRef = useRef("");
  // Market players who joined the manager's squad (taken off the list): back
  // on it when they leave again — a loan over, a sale — without a rebuild
  const removedRef = useRef(new Map());
  useEffect(() => {
    if (transferMarket.length === 0) return;

    const signature = state.teams
      .map((t) => `${t.id}:${t.players?.length || 0}`)
      .join("|");
    const historyLen = (state.transferHistory || []).length;
    // Seasons and birthdays change ratings without changing squad sizes
    const worldMoves = state.world?.moves || [];
    const fullSignature = `${signature}#${historyLen}#${state.currentSeason}#${state.agedAt?.season || 0}.${state.agedAt?.week || 0}#${worldMoves.length}.${state.currentWeek}`;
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
          live: p,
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
    // The rest of the world's deals (worldMarket.js): a player sold or loaned
    // between other leagues' clubs is listed at his club now, crest and all
    const worldNow = setWorldContext(state).moved || new Map();
    const worldTeams = state.world?.teams || {};
    const worldClub = (club) => {
      const wt = worldTeams[club];
      if (!wt) return null;
      return {
        teamId: club,
        teamName: realNames ? dbTeamName(club) || wt.name : wt.name,
        teamColor: wt.color || "",
        teamLogoUrl: realNames ? teamLogoMap?.[club]?.logoUrl || wt.logo || "" : "",
      };
    };
    const userTeamId = state.playerTeam;
    // Back on the list: players who were taken off it for joining the
    // manager's squad and have since left it (a loan over, sold, released)
    const back = [];
    for (const [id, mp] of removedRef.current) {
      const now = playerTeamMap.get(id);
      if (now && now.teamId === userTeamId) continue;
      removedRef.current.delete(id);
      if (!now && (state.freeAgents || []).some((f) => String(f.id) === String(id))) continue;
      back.push(now ? mp : withKnown(state, mp));
    }
    // Known players on no list at all (sold abroad from the first squad)
    const knownMissing = state.knownPlayers ? knownMarketEntries(state) : [];
    if (knownMissing.length) back.push(...knownMissing);
    setTransferMarket((prev) => {
      let changed = false;
      const have = back.length ? new Set(prev.map((p) => String(p.id))) : null;
      const add = back.length ? back.filter((p) => { const k = String(p.id); if (have.has(k)) return false; have.add(k); return true; }) : [];
      const base = add.length ? [...prev, ...add] : prev;
      if (base !== prev) changed = true;
      const updated = base
        .map((mp) => {
          let teamData = playerTeamMap.get(mp.id);
          if (!teamData && worldNow.size) {
            const club = worldNow.get(String(mp.id));
            const wc = club != null && String(mp.teamId) !== club ? worldClub(club) : null;
            if (wc) {
              changed = true;
              const hist = [...(mp.teamHistory || [])];
              const lastH = hist[hist.length - 1];
              if (lastH && !lastH.endSeason) hist[hist.length - 1] = { ...lastH, endSeason: state.currentSeason, endWeek: state.currentWeek };
              hist.push({ teamId: wc.teamId, teamName: wc.teamName, teamColor: wc.teamColor, teamLogoUrl: wc.teamLogoUrl, startSeason: state.currentSeason, startWeek: state.currentWeek });
              return { ...mp, ...wc, teamHistory: hist };
            }
          }
          // Remove player if they're now on the user's team
          if (teamData && teamData.teamId === userTeamId) {
            changed = true;
            removedRef.current.set(mp.id, mp);
            return null;
          }
          // The database row is the player as he was at the start of the
          // career: a league player has aged, developed and been revalued
          // since, so the market shows (and prices) the live player
          const lv = teamData?.live;
          if (lv && (lv.overall !== mp.overall || lv.age !== mp.age || lv.potential !== mp.potential || lv.value !== mp.value || lv.position !== mp.position)) {
            changed = true;
            mp = {
              ...mp,
              overall: lv.overall,
              potential: lv.potential ?? mp.potential,
              age: lv.age,
              value: lv.value ?? mp.value,
              wage: lv.wage ?? mp.wage,
              contract: lv.contract ?? mp.contract,
              position: lv.position || mp.position,
              pace: lv.pace ?? mp.pace,
              shooting: lv.shooting ?? mp.shooting,
              passing: lv.passing ?? mp.passing,
              defending: lv.defending ?? mp.defending,
              dribbling: lv.dribbling ?? mp.dribbling,
              physical: lv.physical ?? mp.physical,
              positionRatings: lv.positionRatings || mp.positionRatings,
              injured: lv.injured ?? 0,
            };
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
  }, [transferMarket.length > 0, state.teams, state.transferHistory, state.world?.moves, teamLogoMap]);

  useEffect(() => {
    let filtered = [...transferMarket];

    if (searchQuery) {
      const q = normalizeForSearch(searchQuery);
      filtered = filtered.filter((p) => normalizeForSearch(p.name).includes(q));
    }

    if (positionFilter !== "ALL") {
      filtered = filtered.filter((p) => p.position === positionFilter);
    }

    // OVR / price / age ranges, on the scouted figures the cards show
    filtered = filterMarketByRanges(filtered, ranges, state, rangeMode);

    // Order by what the scouts report, never the true rating or value
    filtered = sortMarket(filtered, sortBy, state, sortDir);

    setFilteredPlayers(filtered);
    if (transferMarket.length) setIsLoading(false);
  }, [transferMarket, searchQuery, positionFilter, sortBy, sortDir, scoutAccuracy, state.playerTeam, state.scoutKnowledge, ranges, rangeMode]);

  // A signing leaves the list (and comes back on it when he leaves the club again)
  const takeOffMarket = (player) => {
    removedRef.current.set(player.id, player);
    setTransferMarket((prev) => prev.filter((p) => p.id !== player.id));
  };

  // Talks shut after NEGOTIATION_TRIES rejected offers (buying and loaning alike)
  const talksShut = (player) => {
    const n = negotiationOf(state, player.id);
    if (!n.locked) return false;
    Alert.alert("Player Unavailable", `${player.name} is not interested in talking. Try again in ${unlockLabel(state, n)}.`);
    return true;
  };

  // Open negotiation modal
  const openNegotiation = (player) => {
    if (talksShut(player)) return;
    const team = getCurrentTeam();
    if (!team) return;
    if (team.players.length >= 30) {
      Alert.alert("Squad Full", "Maximum squad size is 30 players.");
      return;
    }
    setNegotiationPlayer(player);
    // Open at 90% of the scouts' estimate, not of the (hidden) true value
    setOfferFee(String(Math.round((valuationRange(player, state).mid * 0.9) / 10000) / 100));
    setOfferWage(String(expectedWage(player)));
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
      // On the wage he asks for, not the one he left behind
      payload: { playerId: player.id, player: { ...player, ...askingTerms(player) }, fee: price },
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
        body: `${player.name} (${player.position}, ${player.overall} OVR) has signed for your team at $${(price / 1000000).toFixed(1)}M on ${wageLabel(askingTerms(player).wage)}, a ${askingTerms(player).contract}-year contract. Welcome to the squad!`,
        type: "transfer",
        playerId: player.id,
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: Date.now(),
      },
    });
    takeOffMarket(player);
    setNegotiationPlayer(null);
    Alert.alert("Transfer Complete", `${player.name} has joined your team!`);
  };

  // Attempt to negotiate
  const attemptNegotiation = () => {
    if (!negotiationPlayer) return;
    const team = getCurrentTeam();
    if (!team) return;
    // No more offers once talks are shut (the modal can stay open)
    const talks = negotiationOf(state, negotiationPlayer.id);
    if (talks.locked || talks.left <= 0) {
      setNegotiationResult("rejected");
      setNegotiationMessage(`${negotiationPlayer.name} is no longer interested in negotiating. Try again in ${unlockLabel(state, talks) || "a couple of weeks"}.`);
      return;
    }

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
    const expectedFee = Math.round((player.value || 0) * diff(state, "ask")); // (difficulty.js: harder sellers)
    const wantWage = expectedWage(player);
    // Under the wage floor he says no, whatever the fee
    const lowWage = wageTooLow(player, wageNum);

    // Scouts' view of the deal: the asking price range and the minimum the
    // selling club would actually accept (not always the headline value).
    const range = valuationRange(player, state);
    const floorFee = range.minAsk;
    const hardSeller = range.sellerMood > 0.62;

    // Calculate acceptance probability (fee and wage both capped: overpaying
    // one can't buy the other)
    const score = offerScore({ fee: feeNum, value: expectedFee, wage: wageNum, expected: wantWage, years: contractNum });

    // Any offer at or above the club's real minimum has a chance; a lowball
    // below it never lands, however good the wage offer is.
    const belowFloor = feeNum < floorFee;
    const floorBonus = belowFloor ? 0 : 0.1 + (hardSeller ? 0.05 : 0);

    let accepted = false;
    if (belowFloor || lowWage) {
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
      takeOffMarket(player);
      setNegotiationResult("accepted");
      setNegotiationMessage(
        `${player.name} has accepted your offer and joined your team!`,
      );
    } else {
      const newPatience = talks.left - 1;
      dispatch({ type: negotiationActions.NEGOTIATION_REJECTED, payload: { playerId: player.id } });

      if (newPatience <= 0) {
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `${player.name} is no longer interested in negotiating. Try again in ${NEGOTIATION_LOCK_TEXT}.`,
        );
      } else if (lowWage) {
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `"I won't move for that wage." The wage is the sticking point: he's looking for around ${wageLabel(wantWage)}. (${newPatience} ${newPatience === 1 ? "try" : "tries"} left)`,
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
          `${responses[Math.floor(Math.random() * responses.length)]}${hint} (${newPatience} ${newPatience === 1 ? "try" : "tries"} left)`,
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
    // Free agents (retired players' regens) have no club to borrow from
    if (player?.regen && player.teamId == null) {
      Alert.alert("Free Agent", `${player.name} is a free agent: sign him outright instead.`);
      return;
    }
    if (talksShut(player)) return;
    setNegotiationPlayer(player);
    setLoanDuration("season");
    setLoanWageShare(1);
    // Open a little under the fee the parent club takes outright (see
    // loanAsk) so there is room to negotiate up.
    const ask = loanAsk(player, state, { length: "season", wageShare: 1 });
    setLoanFee(String(Math.max(0.01, Math.round((ask.safeFee * 0.94) / 10000) / 100)));
    setNegotiationResult(null);
    setNegotiationMessage("");
  };

  const attemptLoan = () => {
    if (!negotiationPlayer) return;
    const team = getCurrentTeam();
    if (!team) return;

    const feeNum = Math.round((parseFloat(loanFee) || 0) * 1000000);
    const talks = negotiationOf(state, negotiationPlayer.id);
    if (talks.locked || talks.left <= 0) {
      setNegotiationResult("rejected");
      setNegotiationMessage(`${negotiationPlayer.name}'s club won't hear another loan offer yet. Try again in ${unlockLabel(state, talks) || "a couple of weeks"}.`);
      return;
    }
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
      takeOffMarket(player);
      setNegotiationResult("accepted");
      setNegotiationMessage(`${player.name} has accepted your loan offer!`);
    } else {
      const newPatience = talks.left - 1;
      dispatch({ type: negotiationActions.NEGOTIATION_REJECTED, payload: { playerId: player.id } });
      if (newPatience <= 0) {
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `${player.name} is no longer interested in your loan offer. Try again in ${NEGOTIATION_LOCK_TEXT}.`,
        );
      } else {
        setNegotiationResult("rejected");
        setNegotiationMessage(
          `Offer rejected. (${newPatience} ${newPatience === 1 ? "try" : "tries"} left)`,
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

  // Recent transfers: every move on record, joined with the player's contract
  const isRecent = transferMode === "recent";
  const recentRows = useMemo(
    () => (isRecent ? recentTransferRows(state, { filter: recentFilter, query: searchQuery, sort: recentSort, dir: recentDir }) : []),
    [isRecent, state.transferHistory, state.teams, state.playerTeam, state.currentSeason, state.world?.moves, recentFilter, recentSort, recentDir, searchQuery],
  );

  // Season review: every league club's business, once the league season is over
  const seasonOver = leagueSeasonOver(state);
  const seasonMoves = useMemo(
    () => (seasonMovesOpen && seasonOver ? seasonTransferMoves(state) : []),
    [seasonMovesOpen, seasonOver, state.transferHistory, state.teams, state.league, state.currentSeason],
  );

  // ── Range filters (OVR / price / age) ──
  const pk = priceKey(rangeMode);
  const priceTitle = rangeMode === "loan" ? "Loan fee" : "Price";
  const rangeCount = activeRangeCount(ranges, rangeMode);
  const activeRangeChips = [
    ["ovr", "OVR", (v) => String(v)],
    [pk, priceTitle, formatMoney],
    ["age", "Age", (v) => String(v)],
  ]
    .filter(([k]) => !isOpenRange(ranges[k]))
    .map(([key, label, fmt]) => ({ key, label: `${label} ${rangeLabel(ranges[key], fmt)}` }));
  const sheetOpen = !!rangeDraft;
  // The price slider runs from nothing to the dearest player on the market
  const priceSteps = useMemo(() => {
    if (!sheetOpen) return moneySteps(0);
    const price = rangeMode === "loan" ? shownLoanFee : shownPrice;
    return moneySteps(transferMarket.reduce((m, p) => Math.max(m, price(p, state)), 0));
  }, [sheetOpen, transferMarket, rangeMode, scoutAccuracy]);
  // Live count for the sheet's button: the list's other filters plus the draft
  const draftCount = useMemo(() => {
    if (!rangeDraft) return 0;
    let list = transferMarket;
    if (searchQuery) {
      const q = normalizeForSearch(searchQuery);
      list = list.filter((p) => normalizeForSearch(p.name).includes(q));
    }
    if (positionFilter !== "ALL") list = list.filter((p) => p.position === positionFilter);
    return filterMarketByRanges(list, rangeDraft, state, rangeMode).length;
  }, [rangeDraft, transferMarket, searchQuery, positionFilter, rangeMode, scoutAccuracy]);

  const renderRangeRow = (key, label, steps, fmt, presets) => {
    const r = rangeDraft?.[key] || [null, null];
    const [a, b] = rangeToIndices(r, steps);
    const same = (x) => x[0] === r[0] && x[1] === r[1];
    const setKey = (v) => setRangeDraft((d) => ({ ...d, [key]: v }));
    return (
      <View style={styles.rangeBlock} key={key}>
        <View style={styles.rangeHead}>
          <Text style={styles.rangeTitle}>{label}</Text>
          <Text style={[styles.rangeValue, !isOpenRange(r) && { color: theme.colors.accent }]}>{rangeLabel(r, fmt)}</Text>
        </View>
        <RangeSlider
          steps={steps.length}
          low={a}
          high={b}
          onChange={(ix) => setKey(indicesToRange(ix, steps))}
          testID={`range-slider-${key}`}
        />
        <View style={styles.rangeEnds}>
          <Text style={styles.rangeEndText}>{fmt(steps[0])}</Text>
          <Text style={styles.rangeEndText}>{fmt(steps[steps.length - 1])}{key === "ovr" ? "" : "+"}</Text>
        </View>
        {presets.length > 0 && (
          <View style={styles.presetRow}>
            {presets.map(([pl, pv]) => (
              <TouchableOpacity
                key={pl}
                style={[styles.presetChip, same(pv) && styles.filterChipActive]}
                onPress={() => setKey(same(pv) ? [null, null] : pv)}
              >
                <Text style={[styles.presetText, same(pv) && { color: theme.colors.textPrimary }]}>{pl}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderRangeSheet = () => {
    const budget = Math.max(0, currentTeam?.budget || 0);
    const pricePresets = budget > 0
      ? [
          ["Within budget", [null, budget]],
          ["Half the budget", [null, Math.round(budget / 2)]],
          ["A tenth", [null, Math.round(budget / 10)]],
        ]
      : [];
    return (
      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={sheetOpen} transparent animationType="fade" onRequestClose={() => setRangeDraft(null)}><ModalSides>
        <Pressable style={styles.sheetOverlay} onPress={() => setRangeDraft(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()} testID="transfer-range-sheet">
            <View style={styles.sheetHead}>
              <Ionicons name="options-outline" size={16} color={theme.colors.accent} />
              <Text style={styles.sheetTitle}>Filter the market</Text>
              <TouchableOpacity testID="transfer-range-reset" onPress={() => setRangeDraft({ ...EMPTY_RANGES })}>
                <Text style={styles.sheetReset}>Reset</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sheetNote}>
              Uses your scouts' estimates (the middle of each range shown){rangeMode === "loan" ? ". Price is the loan fee." : "."}
            </Text>
            {rangeDraft && (
              <>
                {renderRangeRow("ovr", "Overall", intSteps(OVR_BOUNDS), (v) => String(v), [
                  ["70+", [70, null]],
                  ["75+", [75, null]],
                  ["80+", [80, null]],
                  ["85+", [85, null]],
                ])}
                {renderRangeRow(pk, priceTitle, priceSteps, formatMoney, pricePresets)}
                {renderRangeRow("age", "Age", intSteps(AGE_BOUNDS), (v) => String(v), [
                  ["U21", [null, 21]],
                  ["U23", [null, 23]],
                  ["24–29", [24, 29]],
                  ["30+", [30, null]],
                ])}
              </>
            )}
            <TouchableOpacity
              testID="transfer-range-apply"
              style={[styles.sheetApply, draftCount === 0 && { opacity: 0.6 }]}
              onPress={() => {
                setRanges({ ...EMPTY_RANGES, ...rangeDraft });
                setRangeDraft(null);
              }}
            >
              <Text style={styles.sheetApplyText}>
                {draftCount ? `Show ${draftCount} player${draftCount === 1 ? "" : "s"}` : "No players match — apply anyway"}
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </ModalSides></Modal>
    );
  };

  // Empty market list: say why, and offer the way back when ranges did it
  const marketEmpty = isLoading || !transferMarket.length ? null : (
    <View style={styles.marketEmpty} testID="transfer-market-empty">
      <Ionicons name="funnel-outline" size={26} color={theme.colors.textTertiary} />
      <Text style={styles.recentEmptyTitle}>No players match</Text>
      {rangeCount > 0 && (
        <TouchableOpacity style={styles.marketEmptyBtn} onPress={() => setRanges(EMPTY_RANGES)}>
          <Text style={styles.marketEmptyBtnText}>Clear range filters</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  // Pagination (the market or the recent transfers, whichever is showing)
  const activeCount = isRecent ? recentRows.length : filteredPlayers.length;
  const totalPages = Math.ceil(activeCount / PAGE_SIZE);
  const pagedPlayers = filteredPlayers.slice(
    page * PAGE_SIZE,
    (page + 1) * PAGE_SIZE,
  );
  const pagedRecent = recentRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  // Reset page when filters change
  useEffect(() => {
    setPage(0);
  }, [searchQuery, positionFilter, sortBy, sortDir, transferMarket, transferMode, recentFilter, recentSort, recentDir, ranges]);

  // Tapping a recent transfer opens the player: his page if he's in a league
  // squad, else his market card, else a short note.
  const openRecentRow = (r) => {
    if (r.live) {
      navigation.navigate("PlayerDetail", { player: r.live.player, team: r.live.team });
      return;
    }
    const mp = transferMarket.find((p) => String(p.id) === String(r.playerId));
    if (mp) {
      setInspectPlayer(mp);
      return;
    }
    Alert.alert(r.playerName, `${r.to.name === "Free Agent" ? "Released" : `Now at ${r.to.name}`}. No more details on file for him.`);
  };

  const KIND_STYLE = {
    in: { label: "IN", color: theme.colors.success },
    out: { label: "OUT", color: theme.colors.rose },
    league: { label: "LEAGUE", color: theme.colors.sky },
    world: { label: "WORLD", color: theme.colors.gold || theme.colors.warning || theme.colors.sky },
  };
  const kindTag = (r) => (r.loan ? { label: r.loanReturn ? "LOAN END" : `LOAN ${KIND_STYLE[r.kind].label}`, color: theme.colors.violet } : KIND_STYLE[r.kind]);
  const wageText = (w) => (w == null ? "—" : wageLabel(w));
  const dateText = (r) => (r.season != null ? `S${r.season} · W${r.week ?? "?"}` : "—");


  const renderRecentItem = ({ item: r }) => {
    const tag = kindTag(r);
    const posColor = theme.getPositionColor(r.position || "MID");
    return (
      <TouchableOpacity style={styles.playerItem} onPress={() => openRecentRow(r)} activeOpacity={0.75} testID={`recent-${r.key}`}>
        <View style={{ marginRight: 12 }}>
          <RecentFace r={r} size={44} realNames={realNames} logoMap={teamLogoMap} />
        </View>
        <View style={styles.playerInfo}>
          <Text style={[styles.playerName, { color: theme.colors.textPrimary }]} numberOfLines={1}>
            {r.playerName}
          </Text>
          <View style={styles.playerMeta}>
            {r.position ? (
              <View style={[styles.posPill, { backgroundColor: posColor }]}>
                <Text style={styles.posPillText}>{r.originalPositions?.split(",")[0]?.trim() || r.position}</Text>
              </View>
            ) : null}
            {r.age != null ? <Text style={styles.playerAge}>Age {r.age}</Text> : null}
            <Text style={styles.playerValue}>{rowFeeLabel(r)}</Text>
          </View>
        </View>
        <View style={[styles.kindBadge, { borderColor: tag.color, backgroundColor: tag.color + "1F" }]}>
          <Text style={[styles.kindBadgeText, { color: tag.color }]}>{tag.label}</Text>
        </View>

        {/* Contract details in place of the market's scouted stats */}
        <View style={styles.expandedSection}>
          <View style={styles.recentMove}>
            <RecentCrest club={r.from} size={16} realNames={realNames} logoMap={teamLogoMap} />
            <Text style={styles.recentClub} numberOfLines={1}>
              {r.from.name}
            </Text>
            <Ionicons name="arrow-forward" size={13} color={theme.colors.textTertiary} />
            <RecentCrest club={r.to} size={16} realNames={realNames} logoMap={teamLogoMap} />
            <Text style={styles.recentClub} numberOfLines={1}>
              {r.to.name}
            </Text>
          </View>
          <View style={styles.contractGrid}>
            {(r.loanTerms
              ? [
                  ["Loan fee", rowFeeLabel({ ...r, loan: false, loanReturn: false, fee: r.loanTerms.fee })],
                  ["Wage", `${wageText(r.wage)}${r.loanTerms.wageShare < 1 ? ` (${Math.round(r.loanTerms.wageShare * 100)}%)` : ""}`],
                  ["Loan until", r.loanTerms.until],
                  ["Date", dateText(r)],
                ]
              : [
                  [r.loan ? "Loan fee" : "Fee", r.loanReturn ? "—" : rowFeeLabel({ ...r, loan: false })],
                  ["Wage", wageText(r.wage)],
                  ["Contract", r.contractYears != null ? `${r.contractYears} yr${r.contractYears === 1 ? "" : "s"} · ${r.expiry}` : "—"],
                  ["Date", dateText(r)],
                ]
            ).map(([l, v]) => (
              <View key={l} style={styles.contractCell}>
                <Text style={styles.expandedStatLabel}>{l}</Text>
                <Text style={styles.contractValue} numberOfLines={1}>
                  {v}
                </Text>
              </View>
            ))}
          </View>
          {r.now ? <Text style={styles.recentNote}>Now at {r.now.name} — contract shown is his current one.</Text> : null}
        </View>
      </TouchableOpacity>
    );
  };

  const renderRecentGridItem = ({ item: r }) => {
    const tag = kindTag(r);
    const posColor = theme.getPositionColor(r.position || "MID");
    return (
      <TouchableOpacity style={[styles.gridItem, { width: GRID_CARD_WIDTH }]} onPress={() => openRecentRow(r)} activeOpacity={0.7}>
        <RecentFace r={r} size={GRID_FACE} realNames={realNames} logoMap={teamLogoMap} />
        <Text style={[styles.gridPlayerName, { color: theme.colors.textPrimary }]} numberOfLines={1}>
          {r.playerName}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
          {r.position ? (
            <View style={[styles.posPill, { backgroundColor: posColor }]}>
              <Text style={styles.posPillText}>{r.originalPositions?.split(",")[0]?.trim() || r.position}</Text>
            </View>
          ) : null}
          <Text style={[styles.kindBadgeText, { color: tag.color }]}>{tag.label}</Text>
        </View>
        <Text style={[styles.gridValue, { color: theme.colors.success }]} numberOfLines={1} adjustsFontSizeToFit>
          {rowFeeLabel(r)}
        </Text>
        <View style={[styles.recentMove, { marginTop: 6, justifyContent: "center" }]}>
          <RecentCrest club={r.from} size={14} realNames={realNames} logoMap={teamLogoMap} />
          <Ionicons name="arrow-forward" size={11} color={theme.colors.textTertiary} />
          <RecentCrest club={r.to} size={14} realNames={realNames} logoMap={teamLogoMap} />
        </View>
        <Text style={styles.gridContract} numberOfLines={1}>
          {r.loanTerms ? `${wageText(r.wage)} · until ${r.loanTerms.until}` : r.contractYears != null ? `${wageText(r.wage)} · ${r.contractYears}yr` : wageText(r.wage)}
        </Text>
        <Text style={styles.gridDate}>{dateText(r)}</Text>
      </TouchableOpacity>
    );
  };

  // Grid item renderer
  const renderGridItem = useCallback(
    ({ item: player }) => {
      const posColor = theme.getPositionColor(player.position);
      return (
        <TouchableOpacity
          style={[styles.gridItem, { width: GRID_CARD_WIDTH }, marketSplit && inspectPlayer?.id === player.id && styles.gridItemOn]}
          // The player's card first (offer button on it), as the list view does
          onPress={() => setInspectPlayer(player)}
          activeOpacity={0.7}
          testID={`market-grid-${player.id}`}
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
    [buyPlayer, transferMode, state, GRID_CARD_WIDTH, marketSplit, inspectPlayer?.id],
  );

  // Pagination controls
  const renderPagination = () => {
    return (
      <View style={[styles.bottomBar, headerEdge]}>
        {/* Left: Recent transfers view (and back to the market) */}
        <TouchableOpacity
          style={[styles.bottomBarBtn, isRecent && styles.bottomBarBtnOn]}
          onPress={() => setTransferMode((m) => (m === "recent" ? "buy" : "recent"))}
          activeOpacity={0.7}
          testID="recent-transfers-toggle"
        >
          <Ionicons
            name={isRecent ? "cart-outline" : "swap-horizontal-outline"}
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
              <Text style={styles.playerValue} numberOfLines={1}>{priceLabel(player, true)}</Text>
            </View>
          </View>

          {/* OVR (a scouted range unless he is or was at the club) */}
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
                {faceStats(player).map(([l, k, v]) => (
                  <ScoutedStat
                    key={k}
                    player={player}
                    state={state}
                    label={l}
                    statKey={k}
                    value={v}
                    style={styles.expandedStat}
                  />
                ))}
              </View>

              <View style={styles.expandedFooter}>
                {/* Facts take what is left beside the button (wrap, then truncate) — SIGN never leaves the card */}
                <View style={styles.expandedFooterInfo}>
                  <View style={[styles.expandedFooterItem, styles.expandedFooterItemShrink]}>
                    <Ionicons
                      name="cash-outline"
                      size={14}
                      color={theme.colors.success}
                    />
                    <Text style={[styles.expandedFooterText, styles.expandedFooterTextShrink]} numberOfLines={1}>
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

  // The market's lists (recent transfers / loading / players): full width, or the left pane when split
  const marketBody = (
    <>
      {/* Recent transfers: the market's list/grid, with contract details */}
      {isRecent ? (
        effViewMode === "list" ? (
          <FlatList
            key="recent-list"
            data={pagedRecent}
            renderItem={renderRecentItem}
            keyExtractor={(r) => r.key}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={<RecentEmpty filtered={recentFilter !== "all" || !!searchQuery} />}
          />
        ) : (
          <FlatList
            key={`recent-grid-${GRID_COLS}`}
            data={pagedRecent}
            renderItem={renderRecentGridItem}
            keyExtractor={(r) => r.key}
            numColumns={GRID_COLS}
            columnWrapperStyle={{ gap: 8, paddingHorizontal: 12 }}
            contentContainerStyle={{ paddingTop: 8, paddingBottom: 20, gap: 8 }}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={<RecentEmpty filtered={recentFilter !== "all" || !!searchQuery} />}
          />
        )
      ) : null}

      {/* Loading indicator in body */}
      {!isRecent && isLoading && (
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
      {isRecent ? null : effViewMode === "list" ? (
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
          ListEmptyComponent={marketEmpty}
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
          key={`grid-${GRID_COLS}`}
          data={pagedPlayers}
          renderItem={renderGridItem}
          keyExtractor={(item) => item.id}
          numColumns={GRID_COLS}
          columnWrapperStyle={{ gap: 8, paddingHorizontal: 12 }}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 20, gap: 8 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={marketEmpty}
        />
      )}

    </>
  );

  // The player's scout report: a pop-up on a phone, docked beside the grid when split
  const renderInspect = (p, docked) => {
    const r = valuationRange(p, state);
    const posColor = theme.getPositionColor(p.position);
    return (
      <>
        <TouchableOpacity style={styles.modalClose} onPress={() => setInspectPlayer(null)} testID={docked ? "inspect-pane-close" : undefined}>
          <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
        </TouchableOpacity>
        <View style={styles.inspectHead}>
          <View style={styles.inspectFaceWrap}>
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
          {faceStats(p).map(([l, k, v]) => (
            <ScoutedStat key={k} player={p} state={state} label={l} statKey={k} value={v} style={styles.inspectStat} />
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
            onPress={() => { if (!docked) setInspectPlayer(null); buyPlayer(p); }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={transferMode === "loan" ? "swap-horizontal" : "cash-outline"}
              size={17}
              color="#FFFFFF"
            />
            <Text style={styles.modalActionTextPrimary}>
              {transferMode === "loan" ? "Make a loan offer" : "Make an offer"}
            </Text>
          </TouchableOpacity>
        </View>
      </>
    );
  };

  return (
    <View style={styles.container}>
      {/* Sticky Header */}
      <View style={[styles.header, { paddingTop: headerTop }, compact && { paddingBottom: 6 }, headerEdge]}>
        {/* A phone on its side: title, Buy/Loan/Recent and search share one row */}
        <View style={compact ? styles.compactTop : null}>
        <Text style={[styles.headerTitle, compact && { fontSize: 18 }]}>{compact ? "Transfers" : "Transfer Market"}</Text>
        {compact ? null : <Text style={styles.headerSubtitle}>
          {transferMode === "buy"
            ? isLoading ? "Loading players…" : `${filteredPlayers.length.toLocaleString("en-US")} player${filteredPlayers.length === 1 ? "" : "s"} available`
            : transferMode === "loan"
              ? "Loan players from other teams"
              : "Every deal on record, with the contract terms"}
        </Text>}

        {/* Buy / Loan / Recent toggle */}
        <View style={compact ? { flexDirection: "row", gap: 6, flex: 1.2 } : { flexDirection: "row", marginTop: 10, gap: 8 }}>
          {[
            ["buy", "Buy Players"],
            ["loan", "Loan Players"],
            ["recent", "Recent"],
          ].map(([m, label]) => (
            <TouchableOpacity
              key={m}
              testID={`transfer-mode-${m}`}
              style={[styles.modeTab, transferMode === m && styles.modeTabActive]}
              onPress={() => setTransferMode(m)}
            >
              <Text
                style={[styles.modeTabText, transferMode === m && styles.modeTabTextActive]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Search */}
        <View style={[styles.searchContainer, compact && styles.searchCompact]}>
          <Ionicons name="search" size={18} color={theme.colors.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder={isRecent ? "Search players or clubs..." : "Search players..."}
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

        </View>

        {/* Filters */}
        <View style={[styles.filtersRow, compact && { marginTop: 6 }]}>
          <ScrollView showsVerticalScrollIndicator={false}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersContent}
          >
            {isRecent ? (
              <>
                {/* The league's season of transfers, club by club: only once the season is over */}
                <TouchableOpacity
                  testID="season-moves-btn"
                  style={[styles.filterChip, { flexDirection: "row", alignItems: "center", gap: 4 }, seasonOver ? styles.seasonChipOn : { opacity: 0.55 }]}
                  onPress={() =>
                    seasonOver
                      ? setSeasonMovesOpen(true)
                      : Alert.alert("Season review", "Every club's transfer business opens here once the league season is over (after the final matchday).")
                  }
                  accessibilityLabel={seasonOver ? "Season review: every league club's transfers" : "Season review: opens at the end of the season"}
                >
                  <Ionicons name={seasonOver ? "list-outline" : "lock-closed-outline"} size={13} color={seasonOver ? theme.colors.accent : theme.colors.textTertiary} />
                  <Text style={[styles.filterChipText, { color: seasonOver ? theme.colors.accent : theme.colors.textTertiary }]}>Season review</Text>
                </TouchableOpacity>
                <View style={styles.filterDivider} />
                {RECENT_FILTERS.map((f) => (
                  <TouchableOpacity
                    key={f.key}
                    testID={`recent-filter-${f.key}`}
                    style={[styles.filterChip, recentFilter === f.key && styles.filterChipActive]}
                    onPress={() => setRecentFilter(f.key)}
                  >
                    <Text style={[styles.filterChipText, { color: recentFilter === f.key ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                ))}
                <View style={styles.filterDivider} />
                {RECENT_SORTS.map((s) => (
                  <TouchableOpacity
                    key={s.key}
                    testID={`recent-sort-${s.key}`}
                    style={[styles.filterChip, recentSort === s.key && styles.filterChipActive, { flexDirection: "row", alignItems: "center", gap: 3 }]}
                    onPress={() => setRecentSort(s.key)}
                    accessibilityRole="button"
                    accessibilityLabel={sortA11yLabel(s.label, s.key, recentSort === s.key, recentDir)}
                  >
                    <Text style={[styles.filterChipText, { color: recentSort === s.key ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
                      {s.label}
                    </Text>
                    {recentSort === s.key ? <SortArrow dir={recentDir} size={11} color={theme.colors.textPrimary} /> : null}
                  </TouchableOpacity>
                ))}
              </>
            ) : (
            <>
            {/* Range filters: opens the sheet; set ranges show as clearable chips */}
            <TouchableOpacity
              testID="transfer-range-filters"
              style={[styles.filterChip, styles.rangeChip, rangeCount > 0 && styles.filterChipActive]}
              onPress={() => setRangeDraft({ ...EMPTY_RANGES, ...ranges })}
            >
              <Ionicons name="options-outline" size={14} color={rangeCount ? theme.colors.accent : theme.colors.textSecondary} />
              <Text style={[styles.filterChipText, { color: rangeCount ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
                Filters
              </Text>
              {rangeCount > 0 && (
                <View style={styles.rangeBadge}>
                  <Text style={styles.rangeBadgeText}>{rangeCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            {activeRangeChips.map((c) => (
              <TouchableOpacity
                key={c.key}
                testID={`transfer-range-chip-${c.key}`}
                style={[styles.filterChip, styles.rangeChip, styles.filterChipActive]}
                onPress={() => setRanges((r) => ({ ...r, [c.key]: [null, null] }))}
              >
                <Text style={[styles.filterChipText, { color: theme.colors.textPrimary }]}>{c.label}</Text>
                <Ionicons name="close" size={12} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            ))}
            <View style={styles.filterDivider} />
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
            {MARKET_SORT_CHIPS.map(({ key: s, label }) => (
              <TouchableOpacity
                key={s}
                testID={`market-sort-${s}`}
                style={[
                  styles.filterChip,
                  sortBy === s && styles.filterChipActive,
                  { flexDirection: "row", alignItems: "center", gap: 3 },
                ]}
                onPress={() => setSortBy(s)}
                accessibilityRole="button"
                accessibilityLabel={sortA11yLabel(label, s, sortBy === s, sortDir)}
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
                  {label}
                </Text>
                {sortBy === s ? <SortArrow dir={sortDir} size={11} color={theme.colors.textPrimary} /> : null}
              </TouchableOpacity>
            ))}
            </>
            )}
          </ScrollView>
        </View>

        {/* Budget */}
        <View style={[styles.budgetRow, compact && { marginTop: 4 }]}>
          <Text style={styles.budgetLabel}>Budget </Text>
          <Text style={[styles.budgetValue, fundsStyle(currentTeam.budget)]} testID="transfer-balance">
            ${(currentTeam.budget / 1000000).toFixed(1)}M
          </Text>
          <Text style={[styles.budgetLabel, { marginLeft: "auto" }]}>
            {isRecent ? `${recentRows.length} transfer${recentRows.length === 1 ? "" : "s"}` : isLoading ? "" : `${filteredPlayers.length.toLocaleString("en-US")} player${filteredPlayers.length === 1 ? "" : "s"}`}
          </Text>
          {/* Split view has no bottom bar: the page controls sit at the end of this line */}
          {marketSplit && totalPages > 1 ? (
            <View style={[styles.pageInline, { marginLeft: 12 }]} testID="transfer-page-inline">
              <TouchableOpacity
                testID="transfer-page-prev"
                disabled={page === 0}
                onPress={() => setPage((p) => Math.max(0, p - 1))}
                style={[styles.pageBtnSmall, { opacity: page === 0 ? 0.3 : 1 }]}
              >
                <Ionicons name="chevron-back" size={15} color={theme.colors.accent} />
              </TouchableOpacity>
              <Text style={[styles.budgetLabel, { color: theme.colors.textSecondary }]}>
                {page + 1} / {totalPages}
              </Text>
              <TouchableOpacity
                testID="transfer-page-next"
                disabled={page >= totalPages - 1}
                onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                style={[styles.pageBtnSmall, { opacity: page >= totalPages - 1 ? 0.3 : 1 }]}
              >
                <Ionicons name="chevron-forward" size={15} color={theme.colors.accent} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>

      {marketSplit ? (
        <SplitPanes
          testID="transfer-split"
          {...MARKET_PANES}
          left={<View style={{ flex: 1 }}>{marketBody}</View>}
          right={
            inspectPlayer ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.inspectPane} testID="inspect-pane">
                {renderInspect(inspectPlayer, true)}
              </ScrollView>
            ) : (
              <View style={styles.paneEmpty} testID="inspect-pane-empty">
                <Ionicons name="person-circle-outline" size={40} color={theme.colors.textTertiary} />
                <Text style={styles.paneEmptyText}>Tap a player to see their scout report and make an offer.</Text>
              </View>
            )
          }
        />
      ) : (
        marketBody
      )}

      {/* Pagination (split: it sits in the budget line under the filters) */}
      {marketSplit ? null : renderPagination()}

      {/* OVR / price / age range filters */}
      {renderRangeSheet()}

      {/* Player detail modal — full card info, like the club view */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS}
        visible={!marketSplit && !!inspectPlayer}
        animationType="fade"
        transparent
        onRequestClose={() => setInspectPlayer(null)}
      ><ModalSides>
        <Pressable style={styles.modalOverlay} onPress={() => setInspectPlayer(null)}>
          <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
            {inspectPlayer && !marketSplit ? renderInspect(inspectPlayer, false) : null}
          </Pressable>
        </Pressable>
      </ModalSides></Modal>

      {/* Negotiation Modal */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS}
        visible={!!negotiationPlayer}
        animationType="slide"
        transparent
        onRequestClose={() => setNegotiationPlayer(null)}
      ><ModalSides>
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
                            <Text style={styles.modalAskHint} testID="negotiation-wage">
                              He earns {wageLabel(negotiationPlayer.wage)} now and wants about {wageLabel(expectedWage(negotiationPlayer))} to move.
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

                {/* Tries left (utils/negotiations.js: kept in the save) */}
                <View style={styles.patienceRow} testID="negotiation-tries">
                  {Array.from({ length: NEGOTIATION_TRIES }, (_, i) => i).map((i) => {
                    const remaining = negotiationOf(state, negotiationPlayer.id).left;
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
                    {(() => {
                      const n = negotiationOf(state, negotiationPlayer.id);
                      return n.locked ? `Talks shut until ${unlockLabel(state, n)}` : `${n.left} of ${NEGOTIATION_TRIES} offers left`;
                    })()}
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
                            Wage / Week
                          </Text>
                          <TextInput
                            style={styles.modalInput}
                            value={offerWage}
                            onChangeText={setOfferWage}
                            keyboardType="numeric"
                            placeholder="0"
                            placeholderTextColor={theme.colors.textTertiary}
                          />
                          <Text style={styles.modalInputSuffix}>$/wk</Text>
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
                        <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: "600", marginTop: 1 }} testID="pay-asking-wage">
                          {wageLabel(askingTerms(negotiationPlayer).wage)} · 3 yrs
                        </Text>
                      </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        testID="negotiate-btn"
                        style={[
                          styles.modalBtn,
                          { backgroundColor: theme.colors.accent },
                          negotiationOf(state, negotiationPlayer.id).left <= 0 && { opacity: 0.4 },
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
      </ModalSides></Modal>
      {/* Season review: the league's transfers club by club (end of season only) */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={seasonMovesOpen && seasonOver} transparent animationType="fade" onRequestClose={() => setSeasonMovesOpen(false)}><ModalSides>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSeasonMovesOpen(false)} />
          <View style={[styles.modalContainer, styles.reviewSheet]} testID="season-moves">
            <TouchableOpacity style={styles.modalClose} onPress={() => setSeasonMovesOpen(false)}>
              <Ionicons name="close" size={22} color={"#fff"} />
            </TouchableOpacity>
            <Text style={styles.reviewTitle}>Season {state.currentSeason} transfers</Text>
            <Text style={styles.reviewSub}>Every club in your league: who came in, who left and what it cost. Tap a club.</Text>
            <ScrollView style={styles.reviewScroll} showsVerticalScrollIndicator={false} testID="season-moves-scroll">
              {seasonMoves.map((c) => {
                const open = seasonMovesTeam === String(c.team.id);
                const mine = String(c.team.id) === String(state.playerTeam);
                const row = (r, dir) => (
                  <View key={r.key} style={styles.reviewRow}>
                    <Ionicons name={dir === "in" ? "arrow-up" : "arrow-down"} size={13} color={dir === "in" ? "#34C759" : "#FF3B30"} />
                    <Text style={styles.reviewPos}>{r.position}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reviewName} numberOfLines={1}>{r.playerName}{r.overall != null ? ` · ${r.overall}` : ""}{r.age != null ? ` · ${r.age}y` : ""}</Text>
                      <Text style={styles.reviewOther} numberOfLines={1}>{dir === "in" ? "from" : "to"} {r.other?.name || "Unknown"}{r.week != null ? ` · Wk ${r.week}` : ""}</Text>
                    </View>
                    <Text style={[styles.reviewFee, r.loan && { color: "#AF52DE" }]}>{r.loan ? `Loan · ${feeText(r.fee)}` : feeText(r.fee)}</Text>
                  </View>
                );
                return (
                  <View key={String(c.team.id)} style={[styles.reviewCard, mine && { borderColor: theme.colors.accent + "66" }]}>
                    <TouchableOpacity
                      testID={`season-moves-team-${c.team.id}`}
                      style={styles.reviewHead}
                      onPress={() => setSeasonMovesTeam(open ? null : String(c.team.id))}
                      activeOpacity={0.7}
                    >
                      <RecentCrest club={c.team} size={22} realNames={realNames} logoMap={teamLogoMap} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.reviewClub} numberOfLines={1}>{c.team.name}{mine ? " (you)" : ""}</Text>
                        <Text style={styles.reviewCounts}>{c.ins.length} in · {c.outs.length} out</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={[styles.reviewNet, { color: c.net >= 0 ? "#34C759" : "#FF3B30" }]}>{c.net >= 0 ? "+" : "−"}{feeText(Math.abs(c.net)).replace("Free", "$0")}</Text>
                        <Text style={styles.reviewCounts}>net</Text>
                      </View>
                      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={theme.colors.textTertiary} />
                    </TouchableOpacity>
                    {open ? (
                      <View style={{ marginTop: 6 }}>
                        <Text style={styles.reviewLine}>Spent {feeText(c.spent).replace("Free", "$0")} · Received {feeText(c.received).replace("Free", "$0")}</Text>
                        {c.count === 0 ? <Text style={styles.reviewOther}>No transfers this season.</Text> : null}
                        {c.ins.map((r) => row(r, "in"))}
                        {c.outs.map((r) => row(r, "out"))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </ModalSides></Modal>
    </View>
  );
};

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },

  // Header
  header: {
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
  compactTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  searchCompact: { flex: 1, marginTop: 0, paddingVertical: 5 },
  filtersContent: { gap: 6, alignItems: "center", paddingVertical: 1 },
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
  seasonChipOn: { borderColor: theme.colors.accent + "66" },
  // Season review pop-up (scrolls in portrait: a plain card, capped height)
  reviewSheet: { maxHeight: "88%", maxWidth: 520 },
  reviewScroll: { flexGrow: 0, flexShrink: 1 },
  reviewTitle: { fontSize: 18, fontWeight: "800", color: theme.colors.textPrimary, paddingRight: 36 },
  reviewSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4, marginBottom: 10 },
  reviewCard: { borderWidth: 1, borderColor: theme.colors.cardBorder, borderRadius: 12, padding: 10, marginBottom: 8, backgroundColor: theme.colors.surface },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  reviewClub: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  reviewCounts: { fontSize: 11, color: theme.colors.textTertiary },
  reviewNet: { fontSize: 13, fontWeight: "800" },
  reviewLine: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 4 },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  reviewPos: { width: 30, fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary },
  reviewName: { fontSize: 13, fontWeight: "600", color: theme.colors.textPrimary },
  reviewOther: { fontSize: 11, color: theme.colors.textTertiary },
  reviewFee: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  filterDivider: {
    width: 1,
    height: 20,
    backgroundColor: theme.colors.cardBorder,
    marginHorizontal: 4,
  },
  rangeChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11 },
  rangeBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.accent,
  },
  rangeBadgeText: { fontSize: 10, fontWeight: "900", color: "#FFFFFF" },

  // Range filter sheet
  sheetOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.colors.secondary,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 30,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  sheetTitle: { flex: 1, fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  sheetReset: { fontSize: 13, fontWeight: "800", color: theme.colors.accent, paddingVertical: 4, paddingLeft: 10 },
  sheetNote: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 4, marginBottom: 6, lineHeight: 15 },
  sheetApply: {
    marginTop: 14,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: theme.colors.accent,
  },
  sheetApplyText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  rangeBlock: {
    marginTop: 10,
    padding: 12,
    paddingBottom: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  rangeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rangeTitle: { fontSize: 12, fontWeight: "900", color: theme.colors.textSecondary, letterSpacing: 0.4, textTransform: "uppercase" },
  rangeValue: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  rangeEnds: { flexDirection: "row", justifyContent: "space-between", marginTop: -4, paddingHorizontal: 12 },
  rangeEndText: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  presetText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  marketEmpty: { alignItems: "center", paddingVertical: 40, paddingHorizontal: 30, gap: 8 },
  marketEmptyBtn: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: theme.colors.accent + "22",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  marketEmptyBtnText: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },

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
  // minWidth 0: long names / price ranges truncate instead of pushing the OVR badge off the card (web)
  playerInfo: { flex: 1, minWidth: 0 },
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
  playerValue: { flexShrink: 1, minWidth: 0, fontSize: 12, fontWeight: "600", color: theme.colors.success },

  // OVR
  ovrBadge: {
    width: 40,
    height: 40,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    marginLeft: 8,
    flexShrink: 0,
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
  expandedFooterInfo: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 },
  expandedFooterItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  expandedFooterItemShrink: { flexShrink: 1, minWidth: 0, maxWidth: "100%" },
  expandedFooterTextShrink: { flexShrink: 1, minWidth: 0 },
  expandedFooterText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: "600",
  },
  signButton: {
    marginLeft: "auto",
    flexShrink: 0,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 8,
  },
  signButtonText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  // Grid view
  gridItemOn: { borderColor: theme.colors.accent, borderWidth: 1.5, backgroundColor: theme.colors.accentSoft },
  pageInline: { flexDirection: "row", alignItems: "center", gap: 10 },
  pageBtnSmall: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: theme.colors.accent, alignItems: "center", justifyContent: "center" },
  paneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  paneEmptyText: { fontSize: 13, color: theme.colors.textTertiary, textAlign: "center" },
  inspectPane: { padding: 16, paddingBottom: 32 },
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
  // The face is exactly 64×64 so the flag and crest sit on its bottom corners
  inspectFaceWrap: { position: "relative", width: 64, height: 64 },
  inspectFlag: { position: "absolute", bottom: -4, left: -4, fontSize: 15, lineHeight: 19, zIndex: 5 },
  inspectLogo: { position: "absolute", bottom: -3, right: -3, width: 20, height: 20, zIndex: 5 },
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
  inspectActions: { marginTop: 16, alignItems: "center" },
  modalActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minWidth: 220,
    paddingVertical: 13,
    paddingHorizontal: 28,
    borderRadius: 12,
  },
  modalActionBtnPrimary: { backgroundColor: theme.colors.accent },
  modalActionTextPrimary: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },

  // Recent transfers view
  bottomBarBtnOn: { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
  kindBadge: {
    minWidth: 44,
    paddingHorizontal: 6,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  kindBadgeText: { fontSize: 10, fontWeight: "900", letterSpacing: 0.4 },
  recentMove: { flexDirection: "row", alignItems: "center", gap: 5 },
  recentClub: { flexShrink: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  contractGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  contractCell: {
    width: "48%",
    flexGrow: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  contractValue: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 2 },
  recentNote: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 8 },
  cornerFlag: { position: "absolute", bottom: -3, left: -3, zIndex: 5 },
  cornerCrest: { position: "absolute", bottom: -3, right: -3, zIndex: 5, alignItems: "center", justifyContent: "center" },
  gridContract: { fontSize: 10.5, fontWeight: "600", color: theme.colors.textSecondary, marginTop: 4 },
  gridDate: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 2 },
  recentEmpty: { alignItems: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 8 },
  recentEmptyTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  recentEmptyText: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center", lineHeight: 18 },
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

// The market is the heaviest tab to build: show its frame on the tap and
// fill it in straight after, so the tab switch lands at once and a quick tap
// on another tab is never queued behind the market's first render.
const TransferScreen = (props) => {
  const { headerTop } = useScreenSize(); // status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const ready = useAfterTransition();
  if (ready) return <TransferMarket {...props} />;
  return (
    <View style={styles.container} testID="transfers-loading">
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        <Text style={styles.headerTitle}>Transfer Market</Text>
      </View>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    </View>
  );
};

export default TransferScreen;
