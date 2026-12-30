/**
 * LeagueSelectScreen.js
 *
 * League & team selection screen for starting a new game.
 * Loaded when user taps "New Game" — shows available leagues,
 * then within a league shows available teams with real data.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  ActivityIndicator,
  Image,
  FlatList,
  Alert,
  BackHandler,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CareerSetup from "../components/CareerSetup";
import { LinearGradient } from "expo-linear-gradient";
import { TeamBadge } from "../components/UI";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { clubTint } from "../utils/clubTint";
import { getAllTeams, getPlayersForTeams } from "../utils/database";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { useSort, SortArrow } from "../components/SortControl";
import { sortBy as sortList, sortA11yLabel } from "../utils/sorting";
import UnlockSheet, { PriceTag } from "../components/UnlockSheet";
import { useUnlocks } from "../utils/unlocks";
import { proLocked } from "../utils/proStatus";
import { redeemCode } from "../services/purchases";
import { track } from "../services/analytics";

// League list sorts: tap for the natural order, tap again to reverse
const LEAGUE_SORTS = [
  { key: "level", label: "Division", dir: "asc" },
  { key: "name", label: "Name", dir: "asc" },
  { key: "teams", label: "Teams", dir: "desc" },
];
const LEAGUE_SORT_BY = {
  level: { get: (l) => l.league_level, then: (a, b) => String(a.league_name).localeCompare(String(b.league_name)) },
  name: { get: (l) => l.league_name },
  teams: { get: (l) => l.team_count, then: (a, b) => (a.league_level ?? 0) - (b.league_level ?? 0) },
};
import { WORLD_COUNTRIES, countryTiers, tierInEdition } from "../data/worldLeagues";
import { LATEST_EDITION, activeEdition } from "../utils/edition";
import { resolveTierRows, tierDestinations, generatedSquadRows } from "../utils/world";
import { isRealDataCode, fictionalizeTeamRows, fictionalizePlayerRow } from "../utils/fictional";
import { isLicenceRemembered, rememberLicence, setRealNamesWanted, useRealNamesOff } from "../utils/licenceDevice";
import { fictionalLeagueName, fictionalLeagueShort } from "../data/worldLeagues";
import { resetWorldContext, setWorldContext } from "../utils/worldPlayers";
import SplitPanes from "../components/SplitPanes";


// ── Step indicator ──
function StepIndicator({ step, totalSteps, compact }) {
  return (
    <View style={[styles.stepRow, compact && styles.stepRowCompact]}>
      {Array.from({ length: totalSteps }, (_, i) => (
        <View key={i} style={styles.stepContainer}>
          <View
            style={[
              styles.stepDot,
              compact && styles.stepDotCompact,
              i < step && styles.stepDotActive,
              i === step && styles.stepDotCurrent,
            ]}
          >
            <Text
              style={[
                styles.stepDotText,
                i < step && { color: theme.colors.accent },
                i === step && styles.stepDotTextActive,
              ]}
            >
              {i + 1}
            </Text>
          </View>
          {i < totalSteps - 1 && (
            <View
              style={[styles.stepLine, compact && styles.stepLineCompact, i < step && styles.stepLineActive]}
            />
          )}
        </View>
      ))}
    </View>
  );
}

// ── League card ──
function LeagueCard({ league, isSelected, onPress }) {
  const levelLabel =
    league.league_level === 1
      ? "1st Division"
      : league.league_level === 2
        ? "2nd Division"
        : league.league_level === 3
          ? "3rd Division"
          : `${league.league_level}th Division`;

  return (
    <TouchableOpacity
      style={[styles.leagueCard, isSelected && styles.leagueCardSelected]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.leagueCardLeft}>
        <CompetitionLogo name={league.league_name} size={40} />
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.leagueName, isSelected && styles.leagueNameSelected]}
          >
            {league.league_name}
          </Text>
          <Text style={styles.leagueMeta}>
            {levelLabel} • {league.team_count} teams
          </Text>
        </View>
      </View>
      <View style={styles.leagueCardRight}>
        <Ionicons
          name={isSelected ? "checkmark-circle" : "chevron-forward"}
          size={22}
          color={isSelected ? theme.colors.accent : theme.colors.textTertiary}
        />
      </View>
    </TouchableOpacity>
  );
}

// ── Team card ──
function TeamCard({ team, isSelected, onPress, realNames }) {
  const tint = /^#[0-9a-f]{6}$/i.test(team.team_color || "") ? clubTint(team.team_color, team.team_away_color) : theme.colors.textTertiary;

  return (
    <TouchableOpacity
      style={[styles.teamCard, isSelected && styles.teamCardSelected]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      {/* The club's colour, fading out from the right */}
      <LinearGradient
        testID="team-card-tint"
        colors={[theme.alpha(tint, 0.6), theme.alpha(tint, 0.2), theme.alpha(tint, 0)]}
        locations={[0, 0.45, 0.9]}
        start={{ x: 1, y: 0.5 }}
        end={{ x: 0, y: 0.5 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.teamCardLeft}>
        <TeamBadge
          teamName={team.shown_name || team.team_name}
          teamColor={team.team_color}
          logoUrl={realNames ? team.team_logo_url || "" : ""}
          size={46}
        />
        <View style={styles.teamInfo}>
          <Text
            style={[styles.teamName, isSelected && styles.teamNameSelected]}
          >
            {team.shown_name || team.team_name}
          </Text>
          <Text style={styles.teamMeta}>
            {team.generated ? "Generated squad" : `${team.player_count} players`} • OVR {Math.round(team.avg_overall)}
          </Text>
        </View>
      </View>
      {isSelected && (
        <Ionicons
          name="checkmark-circle"
          size={22}
          color={theme.colors.textPrimary}
        />
      )}
    </TouchableOpacity>
  );
}

// ── Country card ──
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
  France: "\u{1F1EB}\u{1F1F7}",
  Turkey: "\u{1F1F9}\u{1F1F7}",
  "Saudi Arabia": "\u{1F1F8}\u{1F1E6}",
  "United States": "\u{1F1FA}\u{1F1F8}",
  Mexico: "\u{1F1F2}\u{1F1FD}",
  Japan: "\u{1F1EF}\u{1F1F5}",
  "South Korea": "\u{1F1F0}\u{1F1F7}",
  Scotland: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
  Switzerland: "\u{1F1E8}\u{1F1ED}",
  Austria: "\u{1F1E6}\u{1F1F9}",
  Greece: "\u{1F1EC}\u{1F1F7}",
  Denmark: "\u{1F1E9}\u{1F1F0}",
  Sweden: "\u{1F1F8}\u{1F1EA}",
  Norway: "\u{1F1F3}\u{1F1F4}",
  Poland: "\u{1F1F5}\u{1F1F1}",
  Croatia: "\u{1F1ED}\u{1F1F7}",
  Colombia: "\u{1F1E8}\u{1F1F4}",
  Uruguay: "\u{1F1FA}\u{1F1FE}",
  Chile: "\u{1F1E8}\u{1F1F1}",
  Russia: "\u{1F1F7}\u{1F1FA}",
  China: "\u{1F1E8}\u{1F1F3}",
  Australia: "\u{1F1E6}\u{1F1FA}",
  "Czech Republic": "\u{1F1E8}\u{1F1FF}",
  Romania: "\u{1F1F7}\u{1F1F4}",
  Hungary: "\u{1F1ED}\u{1F1FA}",
  Ireland: "\u{1F1EE}\u{1F1EA}",
  Wales: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}",
  "South Africa": "\u{1F1FF}\u{1F1E6}",
  Nigeria: "\u{1F1F3}\u{1F1EC}",
  Morocco: "\u{1F1F2}\u{1F1E6}",
  Egypt: "\u{1F1EA}\u{1F1EC}",
  Senegal: "\u{1F1F8}\u{1F1F3}",
  Ghana: "\u{1F1EC}\u{1F1ED}",
  Cameroon: "\u{1F1E8}\u{1F1F2}",
  Ecuador: "\u{1F1EA}\u{1F1E8}",
  Peru: "\u{1F1F5}\u{1F1EA}",
  Paraguay: "\u{1F1F5}\u{1F1FE}",
  Venezuela: "\u{1F1FB}\u{1F1EA}",
  Canada: "\u{1F1E8}\u{1F1E6}",
  "New Zealand": "\u{1F1F3}\u{1F1FF}",
  Israel: "\u{1F1EE}\u{1F1F1}",
  "Bosnia and Herzegovina": "\u{1F1E7}\u{1F1E6}",
  Serbia: "\u{1F1F7}\u{1F1F8}",
  Slovenia: "\u{1F1F8}\u{1F1EE}",
  Slovakia: "\u{1F1F8}\u{1F1F0}",
  Bulgaria: "\u{1F1E7}\u{1F1EC}",
  Finland: "\u{1F1EB}\u{1F1EE}",
  Iceland: "\u{1F1EE}\u{1F1F8}",
  "Northern Ireland": "\u{1F3F4}\u{E0067}\u{E0062}\u{E006E}\u{E0069}\u{E0072}\u{E007F}",
  Albania: "\u{1F1E6}\u{1F1F1}",
  "North Macedonia": "\u{1F1F2}\u{1F1F0}",
  Montenegro: "\u{1F1F2}\u{1F1EA}",
  Cyprus: "\u{1F1E8}\u{1F1FE}",
  Malta: "\u{1F1F2}\u{1F1F9}",
  Luxembourg: "\u{1F1F1}\u{1F1FA}",
  Lithuania: "\u{1F1F1}\u{1F1F9}",
  Latvia: "\u{1F1F1}\u{1F1FB}",
  Estonia: "\u{1F1EA}\u{1F1EA}",
  Georgia: "\u{1F1EC}\u{1F1EA}",
  Armenia: "\u{1F1E6}\u{1F1F2}",
  Azerbaijan: "\u{1F1E6}\u{1F1FF}",
  Kazakhstan: "\u{1F1F0}\u{1F1FF}",
  Uzbekistan: "\u{1F1FA}\u{1F1FF}",
  "Costa Rica": "\u{1F1E8}\u{1F1F7}",
  Panama: "\u{1F1F5}\u{1F1E6}",
  Jamaica: "\u{1F1EF}\u{1F1F2}",
  Honduras: "\u{1F1ED}\u{1F1F3}",
  "El Salvador": "\u{1F1F8}\u{1F1FB}",
  Guatemala: "\u{1F1EC}\u{1F1F1}",
  Cuba: "\u{1F1E8}\u{1F1FA}",
  "Trinidad and Tobago": "\u{1F1F9}\u{1F1F9}",
  Bolivia: "\u{1F1E7}\u{1F1F4}",
  "Ivory Coast": "\u{1F1E8}\u{1F1EE}",
  "DR Congo": "\u{1F1E8}\u{1F1E9}",
  Tunisia: "\u{1F1F9}\u{1F1F3}",
  Algeria: "\u{1F1E9}\u{1F1FF}",
  Angola: "\u{1F1E6}\u{1F1F4}",
  Mali: "\u{1F1F2}\u{1F1F1}",
  "Burkina Faso": "\u{1F1E7}\u{1F1EB}",
  Zambia: "\u{1F1FF}\u{1F1F2}",
  Uganda: "\u{1F1FA}\u{1F1EC}",
  Kenya: "\u{1F1F0}\u{1F1EA}",
  "Sierra Leone": "\u{1F1F8}\u{1F1F1}",
  Togo: "\u{1F1F9}\u{1F1EC}",
  Gabon: "\u{1F1EC}\u{1F1E6}",
  Guinea: "\u{1F1EC}\u{1F1F3}",
  "Guinea-Bissau": "\u{1F1EC}\u{1F1FC}",
  Benin: "\u{1F1E7}\u{1F1EF}",
  Niger: "\u{1F1F3}\u{1F1EA}",
  Chad: "\u{1F1E8}\u{1F1F9}",
  Madagascar: "\u{1F1F2}\u{1F1EC}",
  Mozambique: "\u{1F1F2}\u{1F1FF}",
  Tanzania: "\u{1F1F9}\u{1F1FF}",
  Ethiopia: "\u{1F1EA}\u{1F1F9}",
  Rwanda: "\u{1F1F7}\u{1F1FC}",
  Botswana: "\u{1F1E7}\u{1F1FC}",
  Namibia: "\u{1F1F3}\u{1F1E6}",
  Zimbabwe: "\u{1F1FF}\u{1F1FC}",
  Sudan: "\u{1F1F8}\u{1F1E9}",
  Libya: "\u{1F1F1}\u{1F1FE}",
  Mauritania: "\u{1F1F2}\u{1F1F7}",
  Eritrea: "\u{1F1EA}\u{1F1F7}",
  Somalia: "\u{1F1F8}\u{1F1F4}",
  Djibouti: "\u{1F1E9}\u{1F1EF}",
  Comoros: "\u{1F1F0}\u{1F1F2}",
  Seychelles: "\u{1F1F8}\u{1F1E8}",
  "Sao Tome and Principe": "\u{1F1F8}\u{1F1F9}",
  "Equatorial Guinea": "\u{1F1EC}\u{1F1F6}",
  "Central African Republic": "\u{1F1E8}\u{1F1EB}",
  "Republic of the Congo": "\u{1F1E8}\u{1F1EC}",
  "Papua New Guinea": "\u{1F1F5}\u{1F1EC}",
  Fiji: "\u{1F1EB}\u{1F1EF}",
  "Solomon Islands": "\u{1F1F8}\u{1F1E7}",
  "Vanuatu": "\u{1F1FB}\u{1F1FA}",
  "New Caledonia": "\u{1F1F3}\u{1F1E8}",
  Tahiti: "\u{1F1F9}\u{1F1E8}",
  "American Samoa": "\u{1F1E6}\u{1F1F8}",
  Samoa: "\u{1F1FC}\u{1F1F8}",
  Tonga: "\u{1F1F9}\u{1F1F4}",
  "Cook Islands": "\u{1F1E8}\u{1F1F0}",
  "Chinese Taipei": "\u{1F1F9}\u{1F1FC}",
  Guam: "\u{1F1EC}\u{1F1FA}",
  Macau: "\u{1F1F2}\u{1F1F4}",
  Mongolia: "\u{1F1F2}\u{1F1F3}",
  "North Korea": "\u{1F1F0}\u{1F1F5}",
  Myanmar: "\u{1F1F2}\u{1F1F2}",
  Laos: "\u{1F1F1}\u{1F1E6}",
  Cambodia: "\u{1F1F0}\u{1F1ED}",
  Thailand: "\u{1F1F9}\u{1F1ED}",
  Vietnam: "\u{1F1FB}\u{1F1F3}",
  Malaysia: "\u{1F1F2}\u{1F1FE}",
  Singapore: "\u{1F1F8}\u{1F1EC}",
  Indonesia: "\u{1F1EE}\u{1F1E9}",
  Philippines: "\u{1F1F5}\u{1F1ED}",
  "Hong Kong": "\u{1F1ED}\u{1F1F0}",
  India: "\u{1F1EE}\u{1F1F3}",
  Pakistan: "\u{1F1F5}\u{1F1F0}",
  Bangladesh: "\u{1F1E7}\u{1F1E9}",
  Nepal: "\u{1F1F3}\u{1F1F5}",
  "Sri Lanka": "\u{1F1F1}\u{1F1F0}",
  Maldives: "\u{1F1F2}\u{1F1FB}",
  Bhutan: "\u{1F1E7}\u{1F1F9}",
  Afghanistan: "\u{1F1E6}\u{1F1EB}",
  Iran: "\u{1F1EE}\u{1F1F7}",
  Iraq: "\u{1F1EE}\u{1F1F6}",
  Syria: "\u{1F1F8}\u{1F1FE}",
  Lebanon: "\u{1F1F1}\u{1F1E7}",
  Jordan: "\u{1F1EF}\u{1F1F4}",
  Palestine: "\u{1F1F5}\u{1F1F8}",
  Kuwait: "\u{1F1F0}\u{1F1FC}",
  Bahrain: "\u{1F1E7}\u{1F1ED}",
  Qatar: "\u{1F1F6}\u{1F1E6}",
  UAE: "\u{1F1E6}\u{1F1EA}",
  Oman: "\u{1F1F4}\u{1F1F2}",
  Yemen: "\u{1F1FE}\u{1F1EA}",
  Turkmenistan: "\u{1F1F9}\u{1F1F2}",
  Kyrgyzstan: "\u{1F1F0}\u{1F1EC}",
  Tajikistan: "\u{1F1F9}\u{1F1EF}",
  "Timor-Leste": "\u{1F1F9}\u{1F1F1}",
  Brunei: "\u{1F1E7}\u{1F1F3}",
};

/** price: coins, when the country isn't open yet (utils/unlocks.js). */
function CountryCard({ country, isSelected, onPress, price = 0 }) {
  const flag = country.flag || COUNTRY_FLAGS[country.country] || "\u{1F30D}";
  return (
    <TouchableOpacity
      testID={`country-${country.country}`}
      style={[styles.leagueCard, isSelected && styles.leagueCardSelected]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityLabel={price ? `${country.country}, locked, ${price} coins` : country.country}
    >
      <View style={[styles.leagueCardLeft, price > 0 && { opacity: 0.62 }]}>
        <Text style={{ fontSize: 28 }}>{flag}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.leagueName, isSelected && styles.leagueNameSelected]}>
            {country.country}
          </Text>
          <Text style={styles.leagueMeta}>
            {country.league_count} league{country.league_count > 1 ? "s" : ""} • {country.total_teams} teams
          </Text>
        </View>
      </View>
      <View style={styles.leagueCardRight}>
        {price > 0 ? (
          <PriceTag coins={price} testID={`country-price-${country.country}`} />
        ) : (
          <Ionicons
            name={isSelected ? "checkmark-circle" : "chevron-forward"}
            size={22}
            color={isSelected ? theme.colors.accent : theme.colors.textTertiary}
          />
        )}
      </View>
    </TouchableOpacity>
  );
}

// ── Main Screen ──
// Unlicensed saves show generic division names ("English First Division")
const tierAsLeague = (t, teamCount, realNames = true) => ({
  league_id: t.key,
  league_name: realNames ? t.name : fictionalLeagueName(t),
  league_short_name: (realNames ? t.short : fictionalLeagueShort(t)) || "",
  league_level: t.level,
  team_count: teamCount ?? t.size,
  country: t.country,
});

export default function LeagueSelectScreen({ navigation, route }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  // A new career is made from the newest database (edition.js); backing out
  // hands it back to the career that is loaded
  const [edition] = useState(() => {
    resetWorldContext();
    return activeEdition();
  });
  const career = useRef(state);
  career.current = state;
  useEffect(() => () => void setWorldContext(career.current), []);
  const hero = route?.params?.playerCareer || null; // a player career: CreatePlayerScreen's player looks for a club
  const [setup, setSetup] = useState(route?.params?.setup || { difficulty: "normal", developer: false }); // CareerSetup.js
  const [step, setStep] = useState(0); // 0 = country, 1 = league, 2 = team
  const [loading, setLoading] = useState(true);
  const [allTeams, setAllTeams] = useState([]);
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [selectedLeague, setSelectedLeague] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const { key: sortBy, dir: sortDir, onSort: setSortBy } = useSort("level", "asc", LEAGUE_SORTS); // level, name, teams
  const [code, setCode] = useState("");
  // Accepted once on this device (here or in Settings): new careers start licensed
  const [deviceLicence, setDeviceLicence] = useState(false);
  const codeOk = isRealDataCode(code);
  // … unless real names are switched off (the switch here and the one in Settings are the same)
  const namesOff = useRealNamesOff();
  const realNames = codeOk || (deviceLicence && !namesOff && !code.trim());
  useEffect(() => {
    let live = true;
    isLicenceRemembered().then((v) => live && setDeviceLicence(v));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (codeOk && !deviceLicence) {
      rememberLicence();
      setRealNamesWanted(true);
      setDeviceLicence(true);
      setCode("");
      redeemCode(code); // (the same code as in Settings: Pro and its coins too)
    }
  }, [codeOk]);

  // Every DB club once – divisions are resolved from the world definition
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        setAllTeams((await getAllTeams()) || []);
      } catch (err) {
        console.error("Failed to load teams:", err);
        Alert.alert("Database Error", "Could not load club data.");
      }
      setLoading(false);
    })();
  }, []);

  // Countries that aren't open yet have a price (utils/unlocks.js); the open ones come first
  const { countryOpen, countryPrice } = useUnlocks();
  const [ask, setAsk] = useState(null);
  const priceOf = (c) => (countryOpen(c.country) ? 0 : countryPrice(c.country));
  const allCountries = useMemo(
    () =>
      WORLD_COUNTRIES.map((c) => ({
        country: c.country,
        flag: c.flag,
        // (searching "Eliteserien" finds Norway)
        search: [c.country, ...c.tiers.map((t) => t.name)].join(" ").toLowerCase(),
        ...((tiers) => ({ league_count: tiers.length, total_teams: tiers.reduce((s, t) => s + t.size, 0) }))(c.tiers.map((t) => tierInEdition(t, edition)).filter(Boolean)),
      })),
    [edition],
  );
  const countries = [...allCountries.filter((c) => !priceOf(c)), ...allCountries.filter(priceOf)];
  const shut = allCountries.filter(priceOf).length;

  const leagues = useMemo(
    () => (selectedCountry ? countryTiers(selectedCountry.country).map((t) => tierInEdition(t, edition)).filter(Boolean).map((t) => tierAsLeague(t, undefined, realNames)) : []),
    [selectedCountry, realNames, edition],
  );
  // The picked league follows the licence code typed afterwards
  useEffect(() => {
    if (!selectedLeague) return;
    const t = countryTiers(selectedLeague.country || selectedCountry?.country).find((x) => x.key === selectedLeague.league_id);
    if (t) {
      const next = tierAsLeague(t, selectedLeague.team_count, realNames);
      if (next.league_name !== selectedLeague.league_name) setSelectedLeague({ ...selectedLeague, ...next });
    }
  }, [realNames]);

  // Raw rows (sent to the reducer) + display rows (unlicensed look-alike names)
  const teams = useMemo(() => {
    if (!selectedLeague || !allTeams.length) return [];
    const rows = resolveTierRows(selectedLeague.league_id, allTeams);
    // Same bulk naming the new career uses, so the names here match the game
    const shownRows = realNames ? rows : fictionalizeTeamRows(rows);
    return rows.map((r, i) => {
      const shown = shownRows[i] || r;
      return { ...r, shown_name: shown.display_name || shown.team_name };
    });
  }, [selectedLeague, allTeams, realNames]);

  const loadTierPlayers = async (rows) => {
    const dbIds = rows.filter((t) => !t.generated).map((t) => t.team_id);
    // A new career: the database as it is (not aged for a loaded career)
    resetWorldContext();
    const players = dbIds.length ? await getPlayersForTeams(dbIds) : [];
    return players || [];
  };

  const startCareer = async ({ league, team, rows, players, customTeamOverride }) => {
    dispatch({
      type: gameActions.INITIALIZE_GAME_WITH_DATA,
      payload: {
        selectedLeague: { ...league, team_count: rows.length, destinations: tierDestinations(league.league_id, [], rows.length) },
        selectedTeam: team,
        dbTeams: rows,
        dbPlayers: players,
        worldTeams: allTeams,
        realNames,
        customTeamOverride,
        edition: LATEST_EDITION,
        // How the career is played (CareerSetup.js)
        difficulty: setup.difficulty,
        developer: setup.developer && !proLocked(),
        ...(hero ? { playerCareer: hero } : {}),
      },
    });
    track("career_started", { kind: hero ? "player" : customTeamOverride ? "custom club" : "career", country: league.country || "", difficulty: setup.difficulty, developer: !!setup.developer });
    navigation.navigate("Main");
  };

  // Handle custom team data from CustomTeamScreen
  useEffect(() => {
    const params = route.params;
    if (!params?.customTeam || !params?.customPlayers || !allTeams.length) return;
    const { customTeam, customPlayers, replaceTeamId, leagueData: ld } = params;
    navigation.setParams({ customTeam: null, customPlayers: null });
    (async () => {
      setLoading(true);
      try {
        const league = ld || selectedLeague;
        const rows = resolveTierRows(league.league_id, allTeams);
        const others = await loadTierPlayers(rows.filter((t) => String(t.team_id) !== String(replaceTeamId)));
        await startCareer({
          league,
          team: customTeam,
          rows: rows.map((t) => (String(t.team_id) === String(replaceTeamId) ? { ...t, ...customTeam, generated: false } : t)),
          // The picks stay in their clubs' rows: INITIALIZE_GAME_WITH_DATA takes them off
          // (customSquad.applySquadToWorld: fee paid, a replacement promoted)
          players: others,
          customTeamOverride: { teamId: replaceTeamId, team: customTeam, players: customPlayers },
        });
      } catch (err) {
        console.error("Failed to initialize custom team:", err);
        Alert.alert("Error", "Could not create custom team.");
      }
      setLoading(false);
    })();
  }, [route.params, allTeams]);

  // ── Handlers ──
  const handleSelectCountry = (country) => {
    if (priceOf(country)) return setAsk({ kind: "country", name: country.country, flag: country.flag });
    return openCountry(country);
  };
  const openCountry = (country) => {
    setSelectedCountry(country);
    setSelectedLeague(null);
    setSelectedTeam(null);
    setSearchQuery("");
    setStep(1);
  };

  /** Just unlocked: straight on to its leagues. */
  const handleOpened = (name) => {
    const c = allCountries.find((x) => x.country === name);
    if (c) openCountry(c);
  };

  const handleSelectLeague = (league) => {
    setSelectedLeague(league);
    setSelectedTeam(null);
    setStep(2);
  };

  const handleConfirm = async () => {
    if (!selectedLeague || !selectedTeam) {
      Alert.alert("Selection Required", "Please select both a league and a team.");
      return;
    }
    setLoading(true);
    try {
      const rows = teams.map(({ shown_name, ...r }) => r);
      const team = rows.find((r) => String(r.team_id) === String(selectedTeam.team_id));
      const players = await loadTierPlayers(rows);
      await startCareer({ league: selectedLeague, team, rows, players });
    } catch (err) {
      console.error("Failed to initialize game:", err);
      Alert.alert("Error", "Could not load league data. Please try again.");
    }
    setLoading(false);
  };

  const openCustomTeam = async () => {
    setLoading(true);
    try {
      const rows = teams.map(({ shown_name, ...r }) => r);
      let players = await loadTierPlayers(rows);
      rows.filter((t) => t.generated).forEach((t) => players.push(...generatedSquadRows(t, t.nationality)));
      let shownRows = rows;
      if (!realNames) {
        shownRows = fictionalizeTeamRows(rows);
        const names = Object.fromEntries(shownRows.map((t) => [String(t.team_id), t.display_name]));
        // Generated clubs' squads already have made-up names: only real players get the look-alike treatment
        const generatedIds = new Set(rows.filter((t) => t.generated).map((t) => String(t.team_id)));
        players = players.map((p) => (generatedIds.has(String(p.team_id)) ? { ...p, team_name: names[String(p.team_id)] || p.team_name } : fictionalizePlayerRow(p, names)));
      }
      navigation.navigate("CustomTeam", {
        leagueId: selectedLeague.league_id,
        leagueName: selectedLeague.league_name,
        leagueData: selectedLeague,
        dbTeams: shownRows,
        dbPlayers: players,
      });
    } catch (err) {
      Alert.alert("Error", "Could not load player data.");
    }
    setLoading(false);
  };

  const handleBack = () => {
    if (step === 2) {
      setStep(1);
      setSelectedTeam(null);
    } else if (step === 1) {
      setStep(0);
      setSelectedLeague(null);
      setSelectedTeam(null);
    } else {
      navigation.goBack();
    }
  };

  // Android's back button goes back a step, like the arrow in the header (it used to leave the app)
  const backRef = useRef(handleBack);
  backRef.current = handleBack;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!navigation.isFocused()) return false;
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  // ── Render ──
  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <Text style={styles.loadingText}>{step === 0 ? "Loading leagues..." : "Loading team data..."}</Text>
      </View>
    );
  }

  const codeHintEl = (
    <Text style={[styles.codeHint, compact && { marginTop: 4, marginBottom: 2 }]}>
      {realNames
        ? "This save will use real club names, player names and logos."
        : deviceLicence
          ? "This save will use look-alike names and generated crests. You can change it later in Settings."
          : "Without a licence code, clubs and players use look-alike names and generated crests."}
    </Text>
  );

  const goToCountries = () => {
    setStep(0);
    setSelectedLeague(null);
    setSelectedTeam(null);
  };
  const goToLeagues = () => {
    setStep(1);
    setSelectedTeam(null);
  };

  // Step 1: the leagues (sort chips + list)
  const leaguesEl = (
    <>
      <View style={[styles.sortRow, compact && { marginTop: 8, marginBottom: 6 }]}>
        {LEAGUE_SORTS.map((s) => (
          <TouchableOpacity
            key={s.key}
            testID={`league-sort-${s.key}`}
            style={[styles.sortChip, sortBy === s.key && styles.sortChipActive, { flexDirection: "row", alignItems: "center", gap: 4 }]}
            onPress={() => setSortBy(s.key)}
            accessibilityRole="button"
            accessibilityLabel={sortA11yLabel(s.label, s.key, sortBy === s.key, sortDir)}
          >
            <Text style={[styles.sortChipText, sortBy === s.key && styles.sortChipTextActive]}>{s.label}</Text>
            {sortBy === s.key ? <SortArrow dir={sortDir} size={12} /> : null}
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={sortList(leagues, sortBy, sortDir, LEAGUE_SORT_BY)}
        keyExtractor={(item) => String(item.league_id)}
        renderItem={({ item }) => (
          <LeagueCard league={item} isSelected={selectedLeague?.league_id === item.league_id} onPress={() => handleSelectLeague(item)} />
        )}
        contentContainerStyle={[styles.listContent, split && { paddingBottom: 30 }]}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={
          leagues.length > 1 ? (
            <Text style={styles.codeHint}>Every division plays its real 2027/28 format: promotion places, play-offs and relegation.</Text>
          ) : null
        }
      />
    </>
  );

  // Step 2: the clubs (custom team, list, start button)
  const teamsEl = (
    <>
      {hero ? (
        <Text style={styles.codeHint}>Where does {hero.name} start? A smaller club means more minutes; a bigger one, better team-mates and a longer wait.</Text>
      ) : (
        <>
          <CareerSetup value={setup} onChange={setSetup} />
          <TouchableOpacity style={[styles.customBtn, compact && styles.customBtnCompact]} onPress={openCustomTeam}>
            <Ionicons name="add-circle-outline" size={20} color={theme.colors.accent} />
            <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.accent }}>Create Custom Team</Text>
          </TouchableOpacity>
        </>
      )}
      <FlatList
        data={teams}
        keyExtractor={(item) => String(item.team_id)}
        renderItem={({ item }) => (
          <TeamCard team={item} realNames={realNames} isSelected={selectedTeam?.team_id === item.team_id} onPress={() => setSelectedTeam(item)} />
        )}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />
      {selectedTeam && (
        <View style={[styles.confirmContainer, compact && styles.confirmContainerCompact, headerEdge]}>
          <TouchableOpacity style={[styles.confirmButton, compact && { paddingVertical: 11 }]} onPress={handleConfirm} testID="start-career">
            <Ionicons name="play" size={20} color="#fff" />
            <Text style={styles.confirmText}>{hero ? "Sign for" : "Start with"} {selectedTeam.shown_name || selectedTeam.team_name}</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>{step === 0 ? "Select Country" : step === 1 ? "Select League" : "Select Team"}</Text>
        {compact ? (
          // A phone on its side: the steps and what's picked so far sit in the header row
          <>
            <StepIndicator step={step} totalSteps={3} compact />
            <View style={styles.crumbs}>
              {step >= 1 && selectedCountry ? (
                <TouchableOpacity style={styles.crumb} onPress={goToCountries}>
                  <Text style={{ fontSize: 15 }}>{selectedCountry.flag || "\u{1F30D}"}</Text>
                  <Text style={styles.selectedBannerText} numberOfLines={1}>{selectedCountry.country}</Text>
                </TouchableOpacity>
              ) : null}
              {step === 2 && selectedLeague ? (
                <>
                  <Ionicons name="chevron-forward" size={12} color={theme.colors.textTertiary} />
                  <TouchableOpacity style={[styles.crumb, { flexShrink: 1 }]} onPress={goToLeagues}>
                    <CompetitionLogo name={selectedLeague.league_name} size={18} />
                    <Text style={[styles.selectedBannerText, { flexShrink: 1 }]} numberOfLines={1}>{selectedLeague.league_name}</Text>
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          </>
        ) : (
          <View style={styles.backButton} />
        )}
      </View>

      {compact ? null : <StepIndicator step={step} totalSteps={3} />}

      {/* Selected banners */}
      {!compact && step >= 1 && selectedCountry && (
        <View style={styles.selectedBanner}>
          <Text style={{ fontSize: 18 }}>{selectedCountry.flag || "\u{1F30D}"}</Text>
          <Text style={styles.selectedBannerText}>{selectedCountry.country}</Text>
          <TouchableOpacity onPress={goToCountries}>
            <Text style={styles.changeLink}>Change</Text>
          </TouchableOpacity>
        </View>
      )}
      {!compact && step === 2 && selectedLeague && (
        <View style={styles.selectedBanner}>
          <CompetitionLogo name={selectedLeague.league_name} size={24} />
          <Text style={styles.selectedBannerText}>{selectedLeague.league_name}</Text>
          <TouchableOpacity onPress={goToLeagues}>
            <Text style={styles.changeLink}>Change</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Step 0: Country Selection */}
      {step === 0 && (
        <>
          {/* (a phone on its side: the licence and the search side by side) */}
          <View style={compact ? styles.toolsRow : null}>
            <View style={[styles.codeBox, compact && styles.toolCompact]} testID="licence-box">
              <Ionicons name={realNames ? "lock-open" : "key"} size={16} color={realNames ? theme.colors.accent : theme.colors.textTertiary} />
              {deviceLicence ? (
                <>
                  <Text style={styles.searchInput}>Real names & logos</Text>
                  <Switch
                    testID="licence-switch"
                    accessibilityLabel="Real names and logos"
                    value={realNames}
                    onValueChange={setRealNamesWanted}
                    trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
                    thumbColor="#fff"
                  />
                </>
              ) : (
                <TextInput
                  testID="licence-code"
                  style={styles.searchInput}
                  placeholder="Licence code (optional)"
                  placeholderTextColor={theme.colors.textTertiary}
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              )}
            </View>
            {compact ? null : codeHintEl}
            <View style={[styles.searchBar, compact && styles.toolCompact]}>
              <Ionicons name="search" size={18} color={theme.colors.textTertiary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search countries or leagues..."
                placeholderTextColor={theme.colors.textTertiary}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery("")}>
                  <Ionicons name="close-circle" size={18} color={theme.colors.textTertiary} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
          {compact ? codeHintEl : null}
          <FlatList
            // Split screen: two columns of countries (a new key: numColumns can't change on the fly)
            key={split ? "countries-2" : "countries-1"}
            numColumns={split ? 2 : 1}
            columnWrapperStyle={split ? { gap: 6 } : undefined}
            data={countries.filter((c) => !searchQuery || c.search.includes(searchQuery.trim().toLowerCase()))}
            keyExtractor={(item) => item.country}
            renderItem={({ item }) => {
              const card = <CountryCard country={item} isSelected={selectedCountry?.country === item.country} price={priceOf(item)} onPress={() => handleSelectCountry(item)} />;
              return split ? <View style={styles.gridCell}>{card}</View> : card;
            }}
            contentContainerStyle={[styles.listContent, compact && { paddingTop: 6 }]}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              shut && !searchQuery ? (
                <Text style={styles.openLine} testID="countries-open">
                  {countries.length - shut} of {countries.length} countries are open. The others are unlocked once with coins, for all your saves, or all together with Pro.
                </Text>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="search" size={48} color={theme.colors.textTertiary} />
                <Text style={styles.emptyText}>No countries found</Text>
              </View>
            }
          />
        </>
      )}

      {/* Split screen (a phone on its side, a tablet): the leagues | the picked league's clubs */}
      {step >= 1 && split && (
        <SplitPanes
          testID="league-select-split"
          leftFlex={0.9}
          left={leaguesEl}
          right={
            step === 2 ? (
              teamsEl
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="trophy-outline" size={40} color={theme.colors.textTertiary} />
                <Text style={styles.emptyText}>Pick a league to see its clubs</Text>
              </View>
            )
          }
        />
      )}

      {/* Step 1: League Selection */}
      {step === 1 && !split && leaguesEl}

      {/* Step 2: Team Selection */}
      {step === 2 && !split && teamsEl}
      <UnlockSheet what={ask} onClose={() => setAsk(null)} onDone={(w) => handleOpened(w.name)} navigation={navigation} />
    </View>
  );
}

const styles = trackStyles({
  codeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.surface,
  },
  openLine: { marginBottom: 8, marginHorizontal: 2, fontSize: 12.5, lineHeight: 18, color: theme.colors.textSecondary },
  codeHint: { marginHorizontal: 18, marginTop: 6, fontSize: 11, lineHeight: 16, color: theme.colors.textTertiary },
  customBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
    borderStyle: "dashed",
    backgroundColor: theme.colors.accent + "10",
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: theme.colors.textSecondary,
    marginTop: 12,
    fontSize: 14,
  },
  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  // A phone on its side: one slim header row (back · title · steps · what's picked)
  headerCompact: { justifyContent: "flex-start", gap: 10, paddingBottom: 6 },
  headerTitleCompact: { fontSize: 17 },
  stepRowCompact: { paddingVertical: 0, paddingHorizontal: 0 },
  stepDotCompact: { width: 22, height: 22, borderRadius: 11 },
  stepLineCompact: { width: 18 },
  crumbs: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, minWidth: 0 },
  crumb: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.accent + "15" },
  toolsRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, marginTop: 8 },
  toolCompact: { flex: 1, marginHorizontal: 0, marginTop: 0, marginBottom: 0, paddingVertical: 8 },
  customBtnCompact: { marginTop: 8, paddingVertical: 8 },
  confirmContainerCompact: { paddingVertical: 8, paddingBottom: 10 },
  // Split screen: two countries a row
  gridCell: { flex: 1, maxWidth: "50%" },
  // Steps
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 32,
  },
  stepContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 2,
    borderColor: theme.colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotActive: {
    backgroundColor: theme.colors.accent + "33",
    borderColor: theme.colors.accent,
  },
  stepDotCurrent: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  stepDotText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  stepDotTextActive: {
    color: "#fff",
  },
  stepLine: {
    width: 48,
    height: 2,
    backgroundColor: theme.colors.cardBorder,
    marginHorizontal: 4,
  },
  stepLineActive: {
    backgroundColor: theme.colors.accent,
  },
  // Selected banner
  selectedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.accent + "15",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
    gap: 8,
  },
  selectedBannerText: {
    color: theme.colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  changeLink: {
    color: theme.colors.textTertiary,
    fontSize: 13,
    textDecorationLine: "underline",
  },
  // Search
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: theme.colors.textPrimary,
    fontSize: 14,
    padding: 0,
  },
  // Sort
  sortRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    // Breathing room below the "selected country" banner
    marginTop: 14,
    marginBottom: 10,
    gap: 8,
  },
  sortChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  sortChipActive: {
    backgroundColor: theme.colors.accent + "22",
    borderColor: theme.colors.accent,
  },
  sortChipText: {
    color: theme.colors.textTertiary,
    fontSize: 12,
    fontWeight: "600",
  },
  sortChipTextActive: {
    color: theme.colors.accent,
  },
  // List
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
    gap: 6,
  },
  // League card
  leagueCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.colors.secondary,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  leagueCardSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent + "10",
  },
  leagueCardLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  leagueCardRight: {},
  leagueName: {
    color: theme.colors.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
  leagueNameSelected: {
    color: theme.colors.accent,
  },
  leagueMeta: {
    color: theme.colors.textTertiary,
    fontSize: 12,
    marginTop: 2,
  },
  // Team card
  teamCard: {
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.colors.secondary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  teamCardSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent + "10",
  },
  teamCardLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 12,
  },
  teamInfo: {
    flex: 1,
  },
  teamName: {
    color: theme.colors.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
  teamNameSelected: {
    color: theme.colors.accent,
  },
  teamMeta: {
    color: theme.colors.textTertiary,
    fontSize: 12,
    marginTop: 2,
  },
  // Empty state
  emptyState: {
    alignItems: "center",
    paddingVertical: 60,
    gap: 12,
  },
  emptyText: {
    color: theme.colors.textTertiary,
    fontSize: 14,
  },
  // Confirm
  confirmContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingBottom: 32,
    backgroundColor: theme.colors.primary,
    borderTopWidth: 1,
    borderTopColor: theme.colors.cardBorder,
  },
  confirmButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.accent,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  confirmText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
