/**
 * ChangeClubScreen — Settings → "Resign & change club".
 *
 * The manager resigns from the current club and takes over another one at
 * once, either:
 *   • Choose a club: any club, by country and league (the career league's
 *     clubs, and in a world career every other league and country), or
 *   • Random: three clubs picked among those that meet the specifications
 *     (country, league, division, squad strength); Shuffle for three more.
 * Picking a club asks for confirmation. A club of another league moves the
 * career there mid-season (foreignJob.switchLeague): its squads are loaded
 * from the database first, as for a job offer from abroad (SackedModal).
 * Countries that aren't open yet (utils/unlocks.js) show their price: tapping
 * one asks to unlock it, and the random pick leaves them out.
 * The logic lives in utils/changeClub.js; the move is TAKE_JOB { resign: true }.
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { foreignJobNeeds } from "../utils/foreignJob";
import { ANY, LEVEL_FILTERS, STRENGTH_FILTERS, RANDOM_COUNT, canResign, clubDirectory, filterClubs, randomClubs, clubNote } from "../utils/changeClub";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import UnlockSheet, { PriceTag } from "../components/UnlockSheet";
import { useUnlocks } from "../utils/unlocks";

const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

function Chip({ label, active, onPress, testID, price = 0 }) {
  return (
    <TouchableOpacity testID={testID} onPress={onPress} activeOpacity={0.8} style={[styles.chip, active && styles.chipOn, price > 0 && styles.chipShut]}>
      <Text style={[styles.chipText, active && styles.chipTextOn]} numberOfLines={1}>
        {label}
      </Text>
      {price > 0 ? <PriceTag coins={price} style={{ paddingVertical: 2, paddingHorizontal: 6 }} /> : null}
    </TouchableOpacity>
  );
}

function ChipRow({ children }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

export default function ChangeClubScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge();
  const { state, dispatch } = useGame();
  const dir = useMemo(() => clubDirectory(state), [state.world, state.league, state.teams, state.playerTeam, state.leagueData]);
  const { countryOpen, countryPrice } = useUnlocks();
  const [ask, setAsk] = useState(null);
  const priceOf = (c) => (c === dir.homeCountry || countryOpen(c) ? 0 : countryPrice(c));
  const shut = dir.countries.map((c) => priceOf(c.country)).join();
  const openDir = useMemo(() => ({ ...dir, countries: dir.countries.filter((c) => !priceOf(c.country)) }), [dir, shut]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState(route?.params?.mode === "random" ? "random" : "pick");
  const [country, setCountry] = useState(dir.homeCountry || ANY);
  // (random: the whole country to start with; choose: his own league)
  const [league, setLeague] = useState(mode === "random" ? ANY : dir.ownLeague || ANY);
  const [level, setLevel] = useState(ANY);
  const [strength, setStrength] = useState(ANY);
  const [seed, setSeed] = useState(0);
  const [rolled, setRolled] = useState(false);
  const [picked, setPicked] = useState(null);
  const [loading, setLoading] = useState(false);

  const me = (state.teams || []).find((t) => String(t.id) === String(state.playerTeam));
  const allowed = canResign(state);
  const random = mode === "random";

  // Choose mode always shows one league: the country's (own league first when it's there)
  const countryObj = dir.countries.find((c) => c.country === country) || (random ? null : dir.countries[0]);
  const pickLeague = countryObj ? countryObj.leagues.find((l) => l.key === league) || countryObj.leagues.find((l) => l.own) || countryObj.leagues[0] : null;
  const filters = { country: random ? country : countryObj?.country || ANY, league: random ? league : pickLeague?.key || ANY, level: random && league === ANY ? level : ANY, strength: random ? strength : ANY };
  const poolSize = useMemo(() => (random ? filterClubs(openDir, filters).length : 0), [random, openDir, filters.country, filters.league, filters.level, filters.strength]);
  const options = useMemo(() => (random && rolled ? randomClubs(state, filters, seed, RANDOM_COUNT, openDir) : []), [random, rolled, seed, openDir, filters.country, filters.league, filters.level, filters.strength]);

  const setMode2 = (m) => {
    setMode(m);
    setPicked(null);
    if (m === "pick") {
      if (country === ANY) setCountry(dir.homeCountry || dir.countries[0]?.country || ANY);
    } else setLeague(ANY);
  };
  const chooseCountry = (c) => {
    if (c !== ANY && priceOf(c)) return setAsk({ kind: "country", name: c, flag: dir.countries.find((x) => x.country === c)?.flag });
    return showCountry(c);
  };
  const showCountry = (c) => {
    setCountry(c);
    setPicked(null);
    const obj = dir.countries.find((x) => x.country === c);
    setLeague(random || !obj ? ANY : (obj.leagues.find((l) => l.own) || obj.leagues[0]).key);
  };
  const chooseLeague = (k) => {
    setLeague(k);
    setPicked(null);
  };

  const take = async (club) => {
    if (loading || !club) return;
    const need = club.foreign ? foreignJobNeeds(state, club.teamId) : { dbIds: [] };
    let rows = [];
    if (need.dbIds.length) {
      // Another league: its clubs' squads come from the database first
      setLoading(true);
      try {
        rows = await require("../utils/database").getPlayersForTeams(need.dbIds);
      } catch (e) {
        console.warn("Loading the new league's squads failed:", e);
      }
      setLoading(false);
    }
    setPicked(null);
    dispatch({ type: gameActions.TAKE_JOB, payload: { teamId: club.teamId, rows, resign: true } });
    navigation.navigate("Main", { screen: "Home" });
  };

  const renderClub = (c, withNote) => {
    const sel = picked && String(picked.teamId) === String(c.teamId);
    return (
      <TouchableOpacity
        key={String(c.teamId)}
        testID={`cc-club-${c.teamId}`}
        style={[styles.club, sel && styles.clubSel]}
        activeOpacity={0.85}
        disabled={loading}
        onPress={() => setPicked(sel ? null : c)}
      >
        <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.clubName} numberOfLines={1}>{c.name}</Text>
          <Text style={styles.dim} numberOfLines={1}>
            {withNote ? `${c.flag ? `${c.flag} ` : ""}${c.league} · ` : ""}
            {c.played ? `${ord(c.position)} · ` : ""}squad {c.strength} OVR
          </Text>
          {withNote && !!c.note && <Text style={styles.note} numberOfLines={1}>{c.note}</Text>}
        </View>
        <Ionicons name={sel ? "radio-button-on" : "radio-button-off"} size={18} color={sel ? theme.colors.accent : theme.colors.textTertiary} />
      </TouchableOpacity>
    );
  };

  const head = (
    <View style={styles.current} testID="cc-current">
      <Text style={styles.kicker}>YOUR CLUB</Text>
      <Text style={styles.currentName} numberOfLines={1}>{me?.name || "—"}</Text>
      <Text style={styles.dim}>
        {state.leagueData?.leagueName ? `${state.leagueData.leagueName} · ` : ""}Board confidence {state.managerTrust ?? 0}%
      </Text>
      <Text style={[styles.dim, { marginTop: 6 }]}>
        Resign and take over another club straight away. Your record at {me?.name || "your club"} stays on your manager career; the new club starts you with new staff, facilities and objectives.
      </Text>
    </View>
  );

  const controls = (
    <>
      <View style={styles.modeRow}>
        {[
          { key: "pick", label: "Choose a club", icon: "list-outline" },
          { key: "random", label: `Random (${RANDOM_COUNT} options)`, icon: "shuffle-outline" },
        ].map((m) => (
          <TouchableOpacity key={m.key} testID={`cc-mode-${m.key}`} style={[styles.mode, mode === m.key && styles.modeOn]} onPress={() => setMode2(m.key)} activeOpacity={0.85}>
            <Ionicons name={m.icon} size={15} color={mode === m.key ? "#fff" : theme.colors.textSecondary} />
            <Text style={[styles.modeText, mode === m.key && { color: "#fff" }]} numberOfLines={1}>{m.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {dir.countries.length > 1 && (
        <>
          <Text style={styles.label}>Country</Text>
          <ChipRow>
            {random && <Chip label="Any country" active={country === ANY} onPress={() => chooseCountry(ANY)} testID="cc-country-any" />}
            {[...openDir.countries, ...dir.countries.filter((c) => priceOf(c.country))].map((c) => (
              <Chip key={c.country} price={priceOf(c.country)} label={`${c.flag ? `${c.flag} ` : ""}${c.country}`} active={(random ? country : countryObj?.country) === c.country} onPress={() => chooseCountry(c.country)} testID={`cc-country-${c.country}`} />
            ))}
          </ChipRow>
        </>
      )}

      {countryObj && (random || countryObj.leagues.length > 1) && (
        <>
          <Text style={styles.label}>League</Text>
          <ChipRow>
            {random && <Chip label="Any league" active={league === ANY} onPress={() => chooseLeague(ANY)} testID="cc-league-any" />}
            {countryObj.leagues.map((l) => (
              <Chip key={l.key} label={l.name} active={(random ? league : pickLeague?.key) === l.key} onPress={() => chooseLeague(l.key)} testID={`cc-league-${l.key}`} />
            ))}
          </ChipRow>
        </>
      )}

      {random && (
        <>
          {league === ANY && (
            <>
              <Text style={styles.label}>Division</Text>
              <ChipRow>
                {LEVEL_FILTERS.map((f) => (
                  <Chip key={f.key} label={f.label} active={level === f.key} onPress={() => setLevel(f.key)} testID={`cc-level-${f.key}`} />
                ))}
              </ChipRow>
            </>
          )}
          <Text style={styles.label}>Squad</Text>
          <ChipRow>
            {STRENGTH_FILTERS.map((f) => (
              <Chip key={f.key} label={f.label} active={strength === f.key} onPress={() => setStrength(f.key)} testID={`cc-strength-${f.key}`} />
            ))}
          </ChipRow>
          <Text style={[styles.dim, { marginTop: 8, marginHorizontal: 4 }]} testID="cc-pool">
            {poolSize} club{poolSize === 1 ? "" : "s"} match{poolSize === 1 ? "es" : ""} these specifications.
          </Text>
          <TouchableOpacity
            testID="cc-roll"
            style={[styles.primary, { marginTop: 10 }, !poolSize && { opacity: 0.5 }]}
            disabled={!poolSize || loading}
            onPress={() => {
              setPicked(null);
              if (rolled) setSeed((x) => x + 1);
              else setRolled(true);
            }}
          >
            <Ionicons name={rolled ? "shuffle" : "search"} size={15} color="#fff" />
            <Text style={styles.primaryText}>{rolled ? "Shuffle" : `Find ${RANDOM_COUNT} clubs`}</Text>
          </TouchableOpacity>
        </>
      )}
    </>
  );

  const list = random ? (
    <View testID="cc-random">
      {rolled && <Text style={styles.section}>Your options</Text>}
      {rolled && !options.length && <Text style={styles.dim}>No club matches these specifications.</Text>}
      {options.map((c) => renderClub(c, true))}
    </View>
  ) : (
    <View testID="cc-list">
      {pickLeague && (
        <Text style={styles.section}>
          {pickLeague.flag ? `${pickLeague.flag} ` : ""}{pickLeague.name}
        </Text>
      )}
      {(pickLeague?.clubs || []).map((c) => renderClub({ ...c, note: clubNote(c) }, false))}
    </View>
  );

  const confirm = picked ? (
    <View style={[styles.confirm, { paddingBottom: 12 + (split ? 0 : insets.bottom) }]} testID="cc-confirm-card">
      <Text style={styles.confirmText}>
        Resign from <Text style={styles.strong}>{me?.name}</Text> and take over at <Text style={styles.strong}>{picked.name}</Text>
        {picked.foreign ? ` in the ${picked.league}${picked.country ? ` (${picked.country})` : ""}` : ""}?
        {picked.foreign ? " Your career moves to their league now: you play the rest of their season, and your old league carries on without you." : ""} This can't be undone.
      </Text>
      <View style={styles.actions}>
        <TouchableOpacity testID="cc-cancel" style={styles.secondary} disabled={loading} onPress={() => setPicked(null)}>
          <Text style={styles.secondaryText}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="cc-confirm" style={[styles.primary, { flex: 1 }, loading && { opacity: 0.7 }]} disabled={loading} onPress={() => take(picked)}>
          {loading ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="exit-outline" size={15} color="#fff" />}
          <Text style={styles.primaryText}>{loading ? "Moving…" : "Resign & join"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  ) : null;

  const blocked = !allowed.ok ? (
    <View style={styles.current} testID="cc-blocked">
      <Text style={styles.dim}>{allowed.why}</Text>
    </View>
  ) : null;

  return (
    <View style={styles.container} testID="change-club-screen">
      <View style={[styles.header, compact && styles.headerCompact, compact ? { paddingTop: headerTop } : { paddingTop: insets.top + 12 }, headerEdge]}>
        <HeaderBackButton navigation={navigation} testID="cc-back" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.headerTitle, compact && { fontSize: 18 }]} numberOfLines={1}>Change Club</Text>
          {!compact && <Text style={styles.headerSubtitle} numberOfLines={1}>Resign and take over another club</Text>}
        </View>
      </View>
      <UnlockSheet what={ask} onClose={() => setAsk(null)} onDone={(w) => showCountry(w.name)} navigation={navigation} />
      {blocked ||
        (split ? (
          <SplitPanes
            testID="cc-split"
            left={
              <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                {head}
                {controls}
              </ScrollView>
            }
            right={
              <View style={{ flex: 1 }}>
                <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                  {list}
                </ScrollView>
                {confirm}
              </View>
            }
          />
        ) : (
          <View style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
              {head}
              {controls}
              {list}
            </ScrollView>
            {confirm}
          </View>
        ))}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 16, paddingHorizontal: 20, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  headerCompact: { paddingBottom: 6 },
  headerTitle: { fontSize: 26, fontWeight: "800", color: theme.colors.textPrimary },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 3 },
  scroll: { padding: 12, paddingBottom: 40 },
  current: { padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, marginBottom: 12 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.3, color: theme.colors.textTertiary },
  currentName: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  modeRow: { flexDirection: "row", gap: 8 },
  mode: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  modeOn: { backgroundColor: theme.colors.accent },
  modeText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  label: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 6, marginHorizontal: 4 },
  chipRow: { gap: 6, paddingHorizontal: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  chipShut: { paddingVertical: 4, paddingRight: 5 },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent + "22" },
  chipText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.textPrimary },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 4, marginHorizontal: 4 },
  club: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  clubSel: { borderColor: theme.colors.accent },
  clubName: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  note: { fontSize: 11, fontStyle: "italic", color: theme.colors.textSecondary, marginTop: 2 },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  confirm: { padding: 12, backgroundColor: theme.colors.cardBackground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.borderStrong },
  confirmText: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary, textAlign: "center" },
  strong: { fontWeight: "900", color: theme.colors.textPrimary },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondary: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder },
  secondaryText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  primary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 13, fontWeight: "900", color: "#fff" },
});
