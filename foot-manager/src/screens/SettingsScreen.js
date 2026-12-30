import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  TextInput,
  ActivityIndicator,
  Image,
  Platform,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { difficultyOf, difficultyId, difficultyFacts } from "../utils/difficulty";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { startNextSeason } from "../utils/worldFlow";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { HeaderBackButton } from "../components/BackButton";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { MAIL_CATEGORIES, MAIL_MAX_AGE_WEEKS, getMailSettings, settingsActions } from "../utils/mailSettings";
import { DrawSettingsCard } from "../components/draw/DrawInvite";
import { gameActions } from "../utils/gameState";
import { isRealDataCode, REAL_DATA_CODE } from "../utils/fictional";
import { collectRealNameIds, usesRealNames } from "../utils/realNames";
import { rememberLicence, setRealNamesWanted, useLicence, useRealNamesOff } from "../utils/licenceDevice";
import { fundsColor } from "../utils/money";
import { THEME_MODES } from "../utils/themeMode";
import { useTheme } from "../context/ThemeContext";
import { ICON_PREVIEWS } from "../services/AppIconService";
import { fetchUpdate, updatesSupported, versionText } from "../services/UpdateService";
import { askToRestart } from "../components/AppServices";
import { getActiveSlot } from "../utils/saveSystem";
import { redeemCode, useStore } from "../services/purchases";
import { useSharing, setSharing } from "../services/analytics";
import { useAds, checkAds, showTestAd } from "../services/ads";
import { adsStateText } from "../services/adsHelp";
import { SERVICE } from "../services/gameServices";
import { usePro } from "../utils/proStatus";
import ProRow from "../components/ProRow";

const TOAST_MODES = [
  { key: "all", label: "All mail" },
  { key: "important", label: "Decisions only" },
  { key: "off", label: "Off" },
];

/** Mail pop-ups and which kinds of mail are delivered at all. */
function MailSettings({ state, dispatch }) {
  const mail = getMailSettings(state);
  const [open, setOpen] = useState(false);
  const mutedCount = MAIL_CATEGORIES.filter((c) => mail.muted[c.key]).length;
  const set = (payload) => dispatch({ type: settingsActions.UPDATE_MAIL_SETTINGS, payload });
  return (
    <>
      <View style={styles.card} testID="settings-mail">
        <View style={styles.mailHead}>
          <View style={styles.iconCircle}>
            <Ionicons name="notifications-outline" size={20} color={theme.colors.accent} />
          </View>
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>Mail pop-ups</Text>
            <Text style={styles.settingSubtitle}>
              {mail.toasts === "off"
                ? "No banners: new mail waits quietly in the inbox"
                : mail.toasts === "important"
                  ? "Only mail that needs a decision pops up"
                  : "Every new mail drops in as a banner"}
            </Text>
          </View>
        </View>
        <View style={styles.segment}>
          {TOAST_MODES.map((m) => {
            const on = mail.toasts === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                testID={`settings-toasts-${m.key}`}
                style={[styles.segmentBtn, on && styles.segmentBtnOn]}
                onPress={() => set({ toasts: m.key })}
                activeOpacity={0.8}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.settingRow} testID="settings-mail-autodelete">
        <View style={styles.iconCircle}>
          <Ionicons name="trash-bin-outline" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Clear out old mail</Text>
          <Text style={styles.settingSubtitle}>
            {mail.autoDelete
              ? `Mail older than ${MAIL_MAX_AGE_WEEKS} weeks is deleted as the weeks go by. Anything still waiting on a decision stays.`
              : "Mail is kept until the inbox fills up (newest 200)"}
          </Text>
        </View>
        <Switch
          testID="settings-mail-autodelete-switch"
          value={mail.autoDelete}
          onValueChange={(v) => set({ autoDelete: v })}
          trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
          thumbColor="#fff"
        />
      </View>

      <DrawSettingsCard state={state} dispatch={dispatch} />

      <TouchableOpacity style={styles.settingRow} onPress={() => setOpen((v) => !v)} activeOpacity={0.7} testID="settings-mail-types">
        <View style={styles.iconCircle}>
          <Ionicons name="mail-unread-outline" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Mail you receive</Text>
          <Text style={styles.settingSubtitle}>
            {mutedCount ? `${mutedCount} kind${mutedCount === 1 ? "" : "s"} of mail turned off` : "Receiving every kind of mail"}
          </Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textTertiary} />
      </TouchableOpacity>

      {open ? (
        <View style={[styles.card, { paddingVertical: 4 }]}>
          {MAIL_CATEGORIES.map((c, i) => (
            <View key={c.key} style={[styles.mailCatRow, i > 0 && styles.mailCatDivider]}>
              <Ionicons name={c.icon} size={17} color={mail.muted[c.key] ? theme.colors.textTertiary : theme.colors.accent} />
              <View style={styles.settingText}>
                <Text style={[styles.mailCatTitle, mail.muted[c.key] && { color: theme.colors.textTertiary }]}>{c.label}</Text>
                <Text style={styles.mailCatDesc}>{c.desc}</Text>
              </View>
              <Switch
                testID={`settings-mail-${c.key}`}
                value={!mail.muted[c.key]}
                onValueChange={(v) => set({ muted: { [c.key]: !v } })}
                trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
                thumbColor="#fff"
              />
            </View>
          ))}
          <View style={styles.mailNote}>
            <Ionicons name="lock-closed-outline" size={12} color={theme.colors.textTertiary} />
            <Text style={styles.mailNoteText}>
              Mail that needs a decision always arrives: replies, loan offers, board warnings and job news.
            </Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

/**
 * Licence code → real club names, player names, logos and competition names
 * for this save, converted in place (realNames.js): no new career needed.
 */
/** Dark / light mode (SportsHeart red either way); the app icon follows. */
function AppearanceSettings() {
  const { mode, setMode } = useTheme();
  return (
    <View style={styles.card} testID="settings-appearance">
      <View style={styles.settingRow}>
        <View style={styles.iconCircle}>
          <Ionicons name={mode === "light" ? "sunny-outline" : "moon-outline"} size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Theme</Text>
          <Text style={styles.settingSubtitle}>{mode === "light" ? "Light mode" : "Dark mode"} · the app icon changes with it</Text>
        </View>
      </View>
      <View style={styles.themeRow}>
        {THEME_MODES.map((m) => {
          const on = mode === m.key;
          return (
            <TouchableOpacity
              key={m.key}
              testID={`settings-theme-${m.key}`}
              style={[styles.themeOption, on && styles.themeOptionOn]}
              activeOpacity={0.8}
              onPress={() => !on && setMode(m.key)}
              accessibilityLabel={`${m.label} mode, ${m.label.toLowerCase()} app icon`}
            >
              {/* The home-screen icon this mode uses */}
              <View style={[styles.themeIconWrap, on && styles.themeIconWrapOn]}>
                <Image source={ICON_PREVIEWS[m.key]} style={styles.themeIcon} resizeMode="cover" testID={`settings-theme-icon-${m.key}`} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.themeLabel, on && { color: theme.colors.accent }]}>{m.label}</Text>
                <Text style={styles.themeSub}>{on ? "In use" : "Tap to switch"}</Text>
              </View>
              {on && <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Real names & logos, on or off. The licence code opens the switch; from then
 * on it goes both ways without the code. It changes the open career (all of
 * it: utils/realNames.js) and what new careers and Ultimate Team use.
 */
function RealNamesSettings({ state, dispatch }) {
  const career = !!state.playerTeam;
  const remembered = useLicence();
  const namesOff = useRealNamesOff();
  const isReal = career ? usesRealNames(state) : remembered && !namesOff;
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const change = async (on, entered = REAL_DATA_CODE) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (career && on !== usesRealNames(state)) {
        // (loaded on demand: the database module pulls in expo-sqlite)
        const { getAllTeams, getPlayerNamesByIds } = require("../utils/database");
        const { playerIds } = collectRealNameIds(state);
        const [teams, players] = await Promise.all([getAllTeams(), getPlayerNamesByIds(playerIds)]);
        if (!teams?.length) throw new Error("no club data");
        const rows = { teams, players: players || [] };
        dispatch(on ? { type: gameActions.APPLY_REAL_NAMES, payload: { code: entered, ...rows } } : { type: gameActions.REMOVE_REAL_NAMES, payload: rows });
      }
      // (a career with real names has had the code: it isn't asked for again)
      await rememberLicence();
      await setRealNamesWanted(on);
    } catch (e) {
      setError("Couldn't read the club database. Please try again.");
      setBusy(false);
      return;
    }
    setBusy(false);
  };
  const unlock = async () => {
    if (!isRealDataCode(code)) return setError(code.trim() ? "That code isn't valid. Check it and try again." : "Enter the licence code first.");
    await change(true, code);
    await redeemCode(code); // (the same code: Pro and its coins too)
    return setCode("");
  };

  const open = isReal || remembered;
  return (
    <View style={styles.card} testID="settings-realnames">
      <View style={styles.mailHead}>
        <View style={styles.iconCircle}>
          <Ionicons name={open ? "shield-checkmark-outline" : "key"} size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Real names & logos</Text>
          <Text style={styles.settingSubtitle}>
            {busy
              ? "Changing names..."
              : isReal
                ? "On: real clubs, players, logos and competitions."
                : open
                  ? "Off: look-alike names and generated crests."
                  : "This save uses look-alike names and generated crests. Enter the licence code for real clubs, players, logos and competitions."}
          </Text>
        </View>
        {!open ? null : busy ? (
          <ActivityIndicator size="small" color={theme.colors.accent} />
        ) : (
          <Switch
            testID="settings-realnames-switch"
            accessibilityLabel="Real names and logos"
            value={isReal}
            onValueChange={(v) => change(v)}
            trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
            thumbColor="#fff"
          />
        )}
      </View>
      {open ? null : (
        <View style={styles.codeRow}>
          <TextInput
            testID="settings-realnames-code"
            style={[styles.codeInput, !!error && { borderColor: theme.colors.error }]}
            placeholder="Licence code"
            placeholderTextColor={theme.colors.textTertiary}
            value={code}
            onChangeText={(v) => {
              setCode(v);
              if (error) setError("");
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            onSubmitEditing={() => unlock()}
            returnKeyType="done"
          />
          <TouchableOpacity
            style={[styles.unlockBtn, busy && { opacity: 0.6 }]}
            onPress={() => unlock()}
            activeOpacity={0.8}
            disabled={busy}
            testID="settings-realnames-unlock"
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text style={styles.unlockText}>{busy ? "Converting..." : "Unlock"}</Text>
          </TouchableOpacity>
        </View>
      )}
      {error ? (
        <Text style={styles.codeError} testID="settings-realnames-error">
          {error}
        </Text>
      ) : null}
      <Text style={[styles.mailNoteText, { marginTop: 10 }]}>
        {career
          ? "Changes this career, Ultimate Team and the careers you start from now on. Your progress is kept. Your own custom club, anything you renamed in Club Look and youth players keep their names."
          : "Changes Ultimate Team and the careers you start from now on. A saved career has its own switch: open it and come back here."}
      </Text>
    </View>
  );
}

/** A code that gives Pro and pays coins (config/monetization.js). */
function BonusCode() {
  const { code: used } = useStore();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const redeem = async () => {
    const r = await redeemCode(code);
    if (!r.ok) return setError(r.message);
    setCode("");
    setError("");
    return Alert.alert("Code accepted", `Pro is on, for good, and ${r.coins.toLocaleString("en-US")} coins are in your balance.${r.names ? " Ultimate Team now shows real players and clubs. For a career, use Real names & logos below." : ""}`);
  };
  return (
    <View style={styles.card} testID="settings-code">
      <View style={styles.mailHead}>
        <View style={styles.iconCircle}>
          <Ionicons name={used ? "checkmark" : "gift-outline"} size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>{used ? "Code used" : "Enter a code"}</Text>
          <Text style={styles.settingSubtitle}>{used ? "Pro is on and the coins have been paid into your balance." : "Got a code for Pro or coins? Type it here."}</Text>
        </View>
      </View>
      {used ? null : (
        <View style={styles.codeRow}>
          <TextInput
            testID="settings-code-input"
            style={[styles.codeInput, !!error && { borderColor: theme.colors.error }]}
            placeholder="Code"
            placeholderTextColor={theme.colors.textTertiary}
            value={code}
            onChangeText={(t) => {
              setCode(t);
              if (error) setError("");
            }}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={redeem}
            returnKeyType="done"
          />
          <TouchableOpacity style={[styles.unlockBtn, { marginBottom: 0 }]} onPress={redeem} activeOpacity={0.8} testID="settings-code-redeem">
            <Text style={styles.unlockText}>Redeem</Text>
          </TouchableOpacity>
        </View>
      )}
      {error ? <Text style={styles.codeError} testID="settings-code-error">{error}</Text> : null}
    </View>
  );
}

/** Anonymous usage figures (services/analytics.js): on or off. */
function UsageRow() {
  const { on } = useSharing();
  return (
    <View style={styles.settingRow} testID="settings-usage">
      <View style={styles.iconCircle}>
        <Ionicons name="stats-chart-outline" size={20} color={theme.colors.accent} />
      </View>
      <View style={styles.settingText}>
        <Text style={styles.settingTitle}>Share usage data</Text>
        <Text style={styles.settingSubtitle}>Which screens and game modes are used goes to Google Analytics under a random number, never your name or anything you type.</Text>
      </View>
      <Switch testID="settings-usage-switch" value={on} onValueChange={setSharing} trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }} thumbColor="#fff" />
    </View>
  );
}

/** What the ads are doing, in plain words, and one of Google's test ads (with Pro, and while developing). */
function AdsCheck() {
  const ads = useAds();
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const { title, text } = adsStateText(ads);
  const run = async (what, job, done) => {
    if (busy) return;
    setBusy(what);
    setNote(null);
    const r = await job();
    setBusy(null);
    setNote(r.ok ? done : `${r.message}${r.code ? ` (${r.code}${r.raw ? `: ${r.raw}` : ""})` : ""}`);
  };
  const here = ads.state !== "missing";
  const facts = here
    ? [
        `${ads.games} finished match${ads.games === 1 ? "" : "es"} since the last ad, one is due after ${ads.every}`,
        ads.consent ? `Consent: ${String(ads.consent.status).toLowerCase().replace(/_/g, " ")}` : null,
        ads.test ? "Using Google's test ad unit (a development build)" : "Using the app's own ad unit",
        ads.error ? `Last error: ${ads.error.code}${ads.error.message ? `, ${ads.error.message}` : ""}` : null,
      ].filter(Boolean)
    : [];
  return (
    <View style={styles.card} testID="settings-ads">
      <View style={styles.mailHead}>
        <View style={styles.iconCircle}>
          <Ionicons name="megaphone-outline" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Ads check: {title}</Text>
          <Text style={styles.settingSubtitle}>{text}</Text>
        </View>
      </View>
      {facts.map((f) => (
        <Text key={f} style={styles.mailNoteText}>{f}</Text>
      ))}
      {here ? (
        <View style={styles.adsRow}>
          {[
            ["ask", "Ask for a real ad", () => run("ask", checkAds, "Google sent an ad for the app's own ad unit: ads work. It wasn't shown.")],
            ["test", "Open a test ad", () => run("test", showTestAd, "The test ad opened and closed: ads work in this version of the app.")],
          ].map(([id, label, go]) => (
            <TouchableOpacity key={id} testID={`settings-ads-${id}`} style={[styles.unlockBtn, styles.adsBtn, busy && { opacity: 0.6 }]} onPress={go} disabled={!!busy} activeOpacity={0.8}>
              {busy === id ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Text style={styles.unlockText}>{busy === id ? "Asking..." : label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {note ? <Text style={[styles.settingSubtitle, { marginTop: 8 }]} testID="settings-ads-note">{note}</Text> : null}
    </View>
  );
}

/** Look for a new version of the game (a release build; nothing elsewhere). */
function UpdateRow({ flushSave }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!updatesSupported()) return null;
  const look = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const r = await fetchUpdate();
    setBusy(false);
    if (r.state === "ready") askToRestart(flushSave);
    else setNote(r.state === "none" ? "You have the newest version." : "Couldn't look for updates. Check your connection.");
  };
  return (
    <>
      <TouchableOpacity testID="settings-update" style={[styles.unlockBtn, { marginTop: 12 }, busy && { opacity: 0.6 }]} onPress={look} disabled={busy} activeOpacity={0.8}>
        {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="cloud-download-outline" size={16} color="#FFFFFF" />}
        <Text style={styles.unlockText}>{busy ? "Looking..." : "Check for updates"}</Text>
      </TouchableOpacity>
      {note ? <Text style={styles.mailNoteText}>{note}</Text> : null}
    </>
  );
}

const SettingsScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch, resetGame, exitToMenu, flushSave } = useGame();
  const { pro } = usePro();
  const [wiping, setWiping] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const licensed = useLicence();

  // Save, close the career and show the home menu with the save slots
  const handleHomeMenu = async () => {
    if (leaving || wiping) return;
    setLeaving(true);
    try {
      await exitToMenu();
      navigation.reset({ index: 0, routes: [{ name: "Main", params: { screen: "Home" } }] });
    } catch (e) {
      setLeaving(false);
      Alert.alert("Couldn't save", "The career is still open and nothing is lost. Free some space on the device and try again.");
    }
  };

  // Wipe the career and go straight to picking a new club: the stack is
  // rebuilt as [title screen, league select] so nothing from the old career
  // stays mounted, and Back from the picker lands on the title screen.
  const handleDeleteData = () => {
    if (wiping) return;
    Alert.alert(
      "Delete this career?",
      `Everything in ${playerTeam?.displayName || playerTeam?.name || "this career"} (save slot ${getActiveSlot()}) is deleted for good, then you pick a club for a new one. Your other saves, Ultimate Team and your coins stay.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete career",
          style: "destructive",
          onPress: async () => {
            setWiping(true);
            try {
              await resetGame();
              navigation.reset({
                index: 1,
                routes: [{ name: "Main", params: { screen: "Home" } }, { name: "LeagueSelect" }],
              });
            } catch (e) {
              setWiping(false);
              Alert.alert("Error", "Failed to delete save data.");
            }
          },
        },
      ],
    );
  };

  const handleResetSeason = () => {
    // (it ends the season where it stands: say so, it can't be undone)
    const left = (state.matches || []).filter((m) => !m.played && !m.isFriendly && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam)).length;
    Alert.alert(
      `End season ${state.currentSeason} now?`,
      left
        ? `You still have ${left} match${left === 1 ? "" : "es"} to play. They are abandoned: the table as it stands is final for prize money, promotion, relegation and the awards. This can't be undone.`
        : "Close out the season and start the next one.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "End season",
          style: "destructive",
          onPress: async () => {
            await startNextSeason(state, dispatch);
            Alert.alert("New season", `Season ${state.currentSeason + 1} has started.`);
          },
        },
      ],
    );
  };

  const SettingRow = ({ icon, title, subtitle, onPress, danger, right, testID }) => (
    <TouchableOpacity
      style={styles.settingRow}
      onPress={onPress}
      activeOpacity={0.7}
      testID={testID}
    >
      <View
        style={[
          styles.iconCircle,
          danger && { backgroundColor: theme.colors.error + "22" },
        ]}
      >
        <Ionicons
          name={icon}
          size={20}
          color={danger ? theme.colors.error : theme.colors.accent}
        />
      </View>
      <View style={styles.settingText}>
        <Text
          style={[styles.settingTitle, danger && { color: theme.colors.error }]}
        >
          {title}
        </Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
      {right || (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.colors.textTertiary}
        />
      )}
    </TouchableOpacity>
  );

  const InfoCard = ({ label, value, color }) => (
    <View style={styles.infoCard}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, color ? { color } : null]}>{value}</Text>
    </View>
  );

  // The sections, in groups: one scroll on a phone, two columns on a wide
  // screen (game & club | mail & licence preferences)
  const clubEl = (
    <>
        {/* Home menu, guide, coins */}
        <View style={[styles.sectionBubble, { marginTop: 6 }]}>
          <Text style={styles.sectionBubbleText}>Game</Text>
        </View>
        {playerTeam ? (
          <SettingRow
            icon="home-outline"
            title="Home Menu"
            subtitle={leaving ? "Saving..." : "Save, close this career and go to your save slots"}
            onPress={handleHomeMenu}
            testID="settings-home-menu"
          />
        ) : null}
        <SettingRow icon="book-outline" title="How to Play" subtitle="The guide: every part of the game explained" onPress={() => navigation.navigate("Guide")} testID="settings-guide" />
        <SettingRow icon="trophy-outline" title="Achievements" subtitle={Platform.OS === "web" ? "What you have earned, and your records" : `What you have earned, your records, and ${SERVICE}`} onPress={() => navigation.navigate("Achievements")} testID="settings-achievements" />
        <SettingRow icon="server-outline" title="Coins & Store" subtitle="Your coins, what they open, coin packs and removing ads" onPress={() => navigation.navigate("Coins")} testID="settings-coins" />
        <ProRow navigation={navigation} from="settings" testID="settings-pro" style={{ marginBottom: 8 }} />
        <BonusCode />

        {playerTeam ? (
        <>
        {/* Game Info Section */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Game Info</Text>
        </View>

        <View style={styles.infoGrid}>
          <InfoCard label="Team" value={playerTeam?.name || "None"} />
          <InfoCard label="Season" value={`${state.currentSeason}`} />
          <InfoCard
            label="Week"
            value={`${state.currentWeek}/${state.matches.length > 0 ? Math.max(...state.matches.map((m) => m.week)) : 38}`}
          />
          <InfoCard
            label="Budget"
            value={
              playerTeam ? `$${(playerTeam.budget / 1000000).toFixed(1)}M` : "-"
            }
            color={fundsColor(playerTeam?.budget)}
          />
          <InfoCard
            label="Squad Size"
            value={playerTeam ? `${playerTeam.players.length}` : "-"}
          />
          <InfoCard label="Manager Trust" value={`${state.managerTrust}%`} />
        </View>
        </>
        ) : null}

        {/* Team Info Section */}
        {playerTeam && (
          <>
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>Team Settings</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.teamHeader}>
                <TeamBadge
                  teamName={playerTeam.displayName || playerTeam.name}
                  teamColor={playerTeam.teamColor}
                  logoUrl={playerTeam.teamLogoUrl}
                  size={48}
                  style={{
                    borderColor: playerTeam.teamColor || theme.colors.accent,
                  }}
                />
                <View>
                  <Text style={styles.teamName}>
                    {playerTeam.displayName || playerTeam.name}
                  </Text>
                  <Text style={styles.teamInfo}>
                    {[playerTeam.shortName, playerTeam.symbolicName].find((x) => x && x !== (playerTeam.displayName || playerTeam.name)) ? `${[playerTeam.shortName, playerTeam.symbolicName].find((x) => x && x !== (playerTeam.displayName || playerTeam.name))} | ` : ""}OVR{" "}
                    {Math.round(
                      playerTeam.players.reduce((s, p) => s + p.overall, 0) /
                        playerTeam.players.length,
                    )}
                  </Text>
                </View>
              </View>
            </View>

            {state.pc ? null : (
              <>
                <SettingRow
                  icon="options-outline"
                  title="Tactics & Formation"
                  subtitle={`Current: ${playerTeam.formation}`}
                  onPress={() => navigation.navigate("Tactics")}
                />
                <SettingRow
                  icon="briefcase-outline"
                  title="Manager Career"
                  subtitle="Your career year by year: clubs, leagues, cups, Europe and summer tournaments"
                  onPress={() => navigation.navigate("ManagerCareer")}
                  testID="settings-manager-career"
                />
              </>
            )}
            <View style={[styles.card, { marginTop: 8 }]} testID="settings-difficulty">
              <Text style={styles.teamName}>Difficulty: {difficultyOf(state).label}</Text>
              <Text style={styles.teamInfo}>{difficultyFacts(difficultyId(state), { player: !!state.pc }).join(" · ")}</Text>
              <Text style={[styles.teamInfo, { marginTop: 4 }]}>Chosen when this career started. It stays the same for the whole career.</Text>
            </View>
            {state.developer?.on ? (
              <SettingRow icon="code-slash-outline" title="Developer" subtitle={state.pc && !state.pc.retired ? "Change anything about your player, your career and your club" : "Change anything about your club and its players"} onPress={() => navigation.navigate("Developer")} testID="settings-developer" />
            ) : null}
            {!state.sacked && !state.pc && (
              <SettingRow
                icon="swap-horizontal-outline"
                title="Resign & Change Club"
                subtitle="Leave your club and take over another: pick one yourself, or get 3 random options by country, league or squad"
                onPress={() => navigation.navigate("ChangeClub")}
                testID="settings-change-club"
              />
            )}
          </>
        )}
    </>
  );
  const prefsEl = (
    <>
        {/* Appearance: dark / light */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Appearance</Text>
        </View>
        <AppearanceSettings />

        {playerTeam ? (
        <>
        {/* Mail & notifications */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Mail & Notifications</Text>
        </View>
        <MailSettings state={state} dispatch={dispatch} />
        </>
        ) : null}

        {/* Real names & logos: this career, Ultimate Team and new careers */}
        {state.playerTeam || licensed ? (
          <>
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>Real Names & Logos</Text>
            </View>
            <RealNamesSettings state={state} dispatch={dispatch} />
          </>
        ) : null}
    </>
  );
  const dangerEl = (
    <>
        {playerTeam ? (
        <>
        {/* Danger Zone */}
        <View
          style={[
            styles.sectionBubble,
            { backgroundColor: theme.colors.error + "22" },
          ]}
        >
          <Text
            style={[styles.sectionBubbleText, { color: theme.colors.error }]}
          >
            Danger Zone
          </Text>
        </View>

        <SettingRow
          testID="settings-end-season"
          icon="refresh-outline"
          title="End Season Now"
          subtitle="Skip the rest of this season: the table as it stands is final"
          onPress={handleResetSeason}
          danger
        />

        <SettingRow
          icon="trash-outline"
          title="Delete This Career"
          subtitle={wiping ? "Deleting..." : "Erase this save and start a new career in its slot"}
          onPress={handleDeleteData}
          danger
        />
        </>
        ) : null}

        {/* Privacy and ads */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>{pro || __DEV__ ? "Privacy & Ads" : "Privacy"}</Text>
        </View>
        <UsageRow />
        {pro || __DEV__ ? <AdsCheck /> : null}

        {/* About Section */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>About</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.aboutTitle}>SportsHeart Football Manager</Text>
          <Text style={styles.aboutText} testID="settings-version">Version {versionText()}</Text>
          <Text style={styles.aboutText}>
            Manage your team, set tactics, make transfers, and lead your club to
            glory!
          </Text>
          <UpdateRow flushSave={flushSave} />
        </View>
    </>
  );

  return (
    <View style={styles.container}>
      {/* Header (a phone on its side: one slim row, no subtitle) */}
      <View style={[styles.header, compact && styles.headerCompact, compact ? { paddingTop: headerTop } : { paddingTop: insets.top + 12 }, headerEdge]}>
        <HeaderBackButton navigation={navigation} testID="settings-back" />
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]} numberOfLines={1}>Settings</Text>
          {!compact && <Text style={styles.headerSubtitle} numberOfLines={1}>Manage your game</Text>}
        </View>
      </View>

      {split ? (
        <SplitPanes
          testID="settings-split"
          left={
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              {clubEl}
              {dangerEl}
              <View style={{ height: 40 }} />
            </ScrollView>
          }
          right={
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              {prefsEl}
              <View style={{ height: 40 }} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {clubEl}
          {prefsEl}
          {dangerEl}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </View>
  );
};

const styles = trackStyles({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 12, // + the safe-area top inset, set inline
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  adsRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  adsBtn: { flex: 1, justifyContent: "center", marginBottom: 0 },
  // A phone on its side: a slim header
  headerCompact: { paddingBottom: 6 },
  headerTitleCompact: { fontSize: 18 },
  headerText: { flex: 1, minWidth: 0 },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  sectionBubble: {
    backgroundColor: theme.colors.accent + "22",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignSelf: "flex-start",
    marginTop: 20,
    marginBottom: 12,
  },
  sectionBubbleText: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    color: theme.colors.accent,
  },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  infoCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    minWidth: "30%",
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  teamHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  teamBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.accent + "33",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  teamBadgeText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  teamName: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  teamInfo: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  themeRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  themeOption: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1.5, borderColor: "transparent" },
  themeOptionOn: { borderColor: theme.colors.accent },
  themeIconWrap: { width: 48, height: 48, borderRadius: 12, overflow: "hidden", borderWidth: 1.5, borderColor: theme.colors.borderStrong },
  themeIconWrapOn: { borderColor: theme.colors.accent },
  themeIcon: { width: "100%", height: "100%" },
  themeLabel: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  themeSub: { fontSize: 11, fontWeight: "600", color: theme.colors.textTertiary, marginTop: 1 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.accent + "22",
    alignItems: "center",
    justifyContent: "center",
  },
  settingText: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  settingSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  mailHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  segment: {
    flexDirection: "row",
    marginTop: 12,
    padding: 3,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceSecondary,
    gap: 3,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  segmentBtnOn: { backgroundColor: theme.colors.accent },
  segmentText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  segmentTextOn: { color: "#FFFFFF", fontWeight: "800" },
  mailCatRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  mailCatDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  mailCatTitle: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  mailCatDesc: { fontSize: 11.5, color: theme.colors.textTertiary, marginTop: 1 },
  mailNote: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingTop: 8, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  mailNoteText: { flex: 1, fontSize: 11, lineHeight: 15, color: theme.colors.textTertiary },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, marginBottom: 8 },
  codeInput: {
    flex: 1,
    color: theme.colors.textPrimary,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  unlockBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.accent,
    marginBottom: 8,
  },
  unlockText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  codeError: { fontSize: 12, color: theme.colors.error, marginBottom: 6 },
  aboutTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  aboutText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginTop: 4,
  },
});

export default SettingsScreen;
