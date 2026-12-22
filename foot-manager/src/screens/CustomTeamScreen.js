/**
 * CustomTeamScreen — create your own club.
 *
 * Steps: Club (name, short name) → Badge (designer) → Kits (home / away /
 * keeper; a keeper kit too close to an outfield kit blocks moving on) →
 * Squad. A club that uses its own image as the logo skips the badge designer:
 * step 2 becomes Colours (primary / secondary), and the kits come from those
 * colours (kits.deriveKits). Picking an image first asks how much of the
 * photo library to share (pick photos only, or allow access to all photos),
 * like most apps do; once full access is granted it isn't asked again.
 * Squad (customTeam/SquadBuilder, budget = an average club of the league) →
 * the club replaces the league's lowest-rated side (customSquad.lowestRatedTeam:
 * the lowest OVR the team list shows) and the career starts (LeagueSelect handles the
 * INITIALIZE_GAME_WITH_DATA dispatch). The replaced club folds: its players
 * can be signed in the squad builder; the rest leave the game.
 *
 * The starting badge is a preset picked once when the screen opens; typing
 * the name only refills the badge's name / initials text (crest.crestForClub),
 * never re-picks the design.
 *
 * The badge (`crest`) and kits are stored on the team row and end up on the
 * team as team.crest / team.kits (utils/crest.js, utils/kits.js).
 */
import React, { useDeferredValue, useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Image, ActivityIndicator, Modal, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { theme } from "../styles/theme";
import { getTeamsInLeague } from "../utils/database";
import { CREST_PRESETS, initialsOf, crestColours, startPresetIndex, crestForClub, normHex, deltaE } from "../utils/crest";
import { kitsFromCrest, deriveKits, keeperClash, normalizeKits } from "../utils/kits";
import { ColorPicker } from "../components/crest/EditorUI";
import CrestBadge from "../components/crest/CrestBadge";
import BadgeEditor from "../components/crest/BadgeEditor";
import KitEditor from "../components/kit/KitEditor";
import KitView from "../components/kit/KitView";
import SquadBuilder from "./customTeam/SquadBuilder";
import { squadAverageOverall, lowestRatedTeam, teamLevelOf, shownTeamOvr } from "../utils/customSquad";
import ModalSides from "../components/ModalSides";

// Copy a picked image into permanent app storage so the logo survives
// cache eviction and app restarts (picker URIs are temporary).
async function persistLogo(uri) {
  try {
    if (!uri || uri.startsWith("http") || uri.startsWith("data:") || uri.startsWith("blob:")) return uri || "";
    const dir = `${FileSystem.documentDirectory}custom_logos/`;
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    const ext = (uri.split(".").pop() || "png").split("?")[0];
    const dest = `${dir}logo_${Date.now()}.${ext}`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch {
    return uri || "";
  }
}

const STEPS = [
  { id: "club", label: "Club" },
  { id: "badge", label: "Badge" },
  { id: "kits", label: "Kits" },
  { id: "squad", label: "Squad" },
];
// A club using its own image picks colours instead of designing a badge
const IMAGE_STEPS = [STEPS[0], { id: "colours", label: "Colours" }, STEPS[2], STEPS[3]];

/** The creation steps: badge designer, or club colours when an image is the logo. */
export const creationSteps = (usingImage) => (usingImage ? IMAGE_STEPS : STEPS);

/** Default kits: from the designed badge, or from the chosen club colours. */
export function kitsForClub({ usingImage, crest, colours, name = "" }) {
  if (usingImage && colours?.primary) return deriveKits({ name, primary: colours.primary, secondary: colours.secondary });
  return kitsFromCrest(crest, name);
}

/** Two club colours read as one when they're this close (kits then use a contrast trim). */
export const coloursTooClose = (c) => !!(c?.primary && c?.secondary && deltaE(normHex(c.primary), normHex(c.secondary)) < 25);

// Full photo-library access, once granted, isn't asked about again this session
let fullPhotoAccess = false;
async function hasFullPhotoAccess() {
  if (fullPhotoAccess) return true;
  if (Platform.OS === "web" || !ImagePicker.getMediaLibraryPermissionsAsync) return false;
  try {
    const p = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (p?.granted && p.accessPrivileges !== "limited") fullPhotoAccess = true;
  } catch {
    /* treat as not granted: ask */
  }
  return fullPhotoAccess;
}

export default function CustomTeamScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { leagueId, leagueName, leagueData, dbTeams, dbPlayers } = route.params || {};

  const [step, setStep] = useState(0);
  const [teamName, setTeamName] = useState("");
  const [shortName, setShortName] = useState("");
  const [shortEdited, setShortEdited] = useState(false);
  // Starting badge design: picked once, never from the name being typed
  const [presetId] = useState(() => CREST_PRESETS[startPresetIndex()].id);
  const [crest, setCrest] = useState(null);
  const [crestFor, setCrestFor] = useState(null); // { name, short } the badge text was filled for
  const [kits, setKits] = useState(null);
  const [kitsEdited, setKitsEdited] = useState(false);
  const [customLogoUri, setCustomLogoUri] = useState(null);
  const [colours, setColours] = useState(null); // { primary, secondary } for a club using its own image
  const [photoAsk, setPhotoAsk] = useState(false);
  const [squad, setSquad] = useState(null);
  const [loading, setLoading] = useState(false);

  const name = teamName.trim();
  const short = (shortEdited ? shortName : initialsOf(name)).trim().toUpperCase().slice(0, 4);
  // The badge preview lags typing by a render (cheap text refill only)
  const shownName = useDeferredValue(name);
  const shownShort = useDeferredValue(short);
  const shownCrest = useMemo(() => crestForClub({ presetId, crest, filledFor: crestFor }, { name: shownName, short: shownShort }), [presetId, crest, crestFor, shownName, shownShort]);
  const crestNow = () => crestForClub({ presetId, crest, filledFor: crestFor }, { name, short });
  const usingImage = !!customLogoUri;
  const steps = creationSteps(usingImage);
  const shownColours = colours || crestColours(shownCrest);
  const accent = usingImage ? shownColours.primary : crestColours(shownCrest).primary;
  const defaultKits = (badge, nm = name) => kitsForClub({ usingImage, crest: badge, colours: colours || crestColours(badge), name: nm });
  // The club the new side replaces (lowest OVR on the team list)
  const replaced = useMemo(() => (dbTeams?.length ? lowestRatedTeam(dbTeams, dbPlayers || []) : null), [dbTeams, dbPlayers]);
  const replacing = useMemo(
    () => (replaced ? { name: replaced.display_name || replaced.team_name, ovr: shownTeamOvr(replaced), level: teamLevelOf(replaced, dbPlayers || []) } : null),
    [replaced, dbPlayers],
  );
  // compact: a phone on its side (header and steps in one slim row); split: the
  // club preview beside the form on the name / colours steps. (After the
  // screen's own state, so their order stays put.)
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch

  // The logo source changed: kits nobody designed by hand follow the new source
  const logoChanged = (uri) => {
    setCustomLogoUri(uri);
    if (!kitsEdited) setKits(null);
    if (uri && !colours) setColours(crestColours(crestNow()));
  };

  const openPicker = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]) logoChanged(result.assets[0].uri);
    } catch {
      Alert.alert("Image", "Could not open the photo library.");
    }
  };

  const handlePickImage = async () => {
    if (await hasFullPhotoAccess()) return openPicker();
    setPhotoAsk(true);
  };

  // "Select photos" opens the system picker (no library permission needed);
  // "All photos" asks for full access first.
  const chooseAccess = async (mode) => {
    setPhotoAsk(false);
    if (mode === "cancel") return;
    // let the sheet close before the picker presents (iOS drops a second modal)
    if (Platform.OS === "ios") await new Promise((r) => setTimeout(r, 400));
    if (mode === "all" && Platform.OS !== "web" && ImagePicker.requestMediaLibraryPermissionsAsync) {
      try {
        const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (p?.granted && p.accessPrivileges !== "limited") fullPhotoAccess = true;
        else if (!p?.granted) {
          Alert.alert("Photo access", "Access to all photos wasn't allowed. You can still choose a photo yourself.", [
            { text: "Cancel", style: "cancel" },
            { text: "Choose photo", onPress: openPicker },
          ]);
          return;
        }
      } catch {
        /* fall through to the picker */
      }
    }
    openPicker();
  };

  const goTo = (n) => {
    if (n >= 1 && !name) {
      Alert.alert("Club Name Required", "Please enter a club name.");
      return;
    }
    const badge = crestNow();
    if (n >= 1) {
      setCrest(badge);
      setCrestFor({ name, short });
      if (usingImage && !colours) setColours(crestColours(badge));
    }
    if (n >= 2 && !kitsEdited) setKits(defaultKits(badge));
    if (n >= 3) {
      // the kits this step will use (re-derived from the badge / colours unless designed by hand)
      const k = normalizeKits(kitsEdited && kits ? kits : defaultKits(badge));
      const c = keeperClash(k);
      if (c.clash) {
        Alert.alert("Keeper Kit Clash", `The keeper kit is too close in colour to the ${c.with} kit. Pick a keeper colour that stands out before moving on.`);
        return;
      }
    }
    setStep(n);
  };

  const handleCreate = async (result) => {
    const players = result?.players || [];
    if (players.length < 11) {
      Alert.alert("Not Enough Players", "You need at least 11 players.");
      return;
    }
    setSquad(players);
    setLoading(true);
    try {
      // The league's lowest-rated club (lowest OVR on the team list) makes way for yours
      const leagueTeams = dbTeams?.length ? dbTeams : await getTeamsInLeague(leagueId);
      const lowestTeam = (dbTeams?.length && replaced) || lowestRatedTeam(leagueTeams, dbPlayers || []);
      if (!lowestTeam) throw new Error("No clubs in the league");
      const logoUrl = customLogoUri ? await persistLogo(customLogoUri) : "";
      // An image logo replaces the badge: no designed crest, so the image shows everywhere
      const finalCrest = logoUrl ? null : crestNow();
      const finalKits = normalizeKits(kits || defaultKits(crestNow()));
      const avgOverall = squadAverageOverall(players);

      const customTeamData = {
        team_id: lowestTeam.team_id,
        team_name: name,
        display_name: name,
        short_name: short || name.substring(0, 3).toUpperCase(),
        symbolic_name: short || name.substring(0, 3).toUpperCase(),
        team_color: finalKits.home.primary,
        team_away_color: finalKits.away.primary,
        team_logo_url: logoUrl,
        league_id: leagueId,
        league_name: leagueName,
        avg_overall: avgOverall,
        player_count: players.length,
        isCustom: true,
        customIcon: null,
        customLogoUri: logoUrl,
        crest: finalCrest,
        kits: finalKits,
        starting_budget: result.startingBudget,
      };

      navigation.navigate("LeagueSelect", {
        customTeam: customTeamData,
        customPlayers: players,
        replaceTeamId: lowestTeam.team_id,
        leagueId,
        leagueName,
        leagueData,
      });
    } catch (err) {
      console.error("Failed to create custom team:", err);
      Alert.alert("Error", "Could not create team. Please try again.");
    }
    setLoading(false);
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <Text style={styles.dim}>Creating {name}…</Text>
      </View>
    );
  }

  // ── Squad step: SquadBuilder brings its own toolbar ──
  if (step === 3) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <StepBar step={step} steps={steps} compact={compact} />
        <View style={{ flex: 1 }}>
          <SquadBuilder
            leagueId={leagueId}
            dbTeams={dbTeams}
            dbPlayers={dbPlayers}
            initialPlayers={squad || undefined}
            replacing={replacing}
            onBack={() => setStep(2)}
            onComplete={handleCreate}
          />
        </View>
      </View>
    );
  }

  const nextBar = (label, onPress, disabled, testID) => (
    <View style={[styles.footer, compact && styles.footerCompact, { paddingBottom: (compact ? 6 : 12) + insets.bottom }, headerEdge]}>
      <TouchableOpacity style={[styles.nextBtn, compact && styles.nextBtnCompact, disabled && styles.nextBtnOff]} onPress={onPress} testID={testID} activeOpacity={0.85}>
        <Text style={[styles.nextText, disabled && { color: theme.colors.textSecondary }]}>{label}</Text>
        <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );

  const keeperBad = step === 2 && kits && keeperClash(normalizeKits(kits)).clash;
  const title = step === 0 ? "Create Your Club" : step === 1 ? (usingImage ? "Club Colours" : "Design Your Badge") : "Design Your Kits";
  const previewKits = normalizeKits(kitsForClub({ usingImage: true, colours: shownColours, name }));
  const logo = usingImage ? <Image source={{ uri: customLogoUri }} style={styles.heroImage} /> : <CrestBadge spec={shownCrest} size={120} />;

  // The name / colours steps: the club preview and the form, one column or
  // side by side (split screen)
  const formStep = (hero, form) =>
    split ? (
      <SplitPanes
        testID="ct-split"
        leftFlex={0.85}
        left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.clubBody}>{hero}</ScrollView>}
        right={
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.clubBody, { paddingTop: 0 }]} keyboardShouldPersistTaps="handled">
            {form}
          </ScrollView>
        }
      />
    ) : (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.clubBody} keyboardShouldPersistTaps="handled">
        {hero}
        {form}
      </ScrollView>
    );

  return (
    <View style={styles.container}>
      {compact ? (
        // A phone on its side: back, title and the steps in one slim row
        <View style={[styles.header, styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
          <TouchableOpacity onPress={() => (step === 0 ? navigation.goBack() : setStep(step - 1))} style={[styles.backBtn, styles.backBtnCompact]} testID="ct-back">
            <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { flexShrink: 1 }]} numberOfLines={1}>{title}</Text>
          <View style={{ flex: 1 }} />
          <StepBar step={step} steps={steps} compact inline />
        </View>
      ) : (
        <>
      <View style={[styles.header, { paddingTop: insets.top + 8 }, headerEdge]}>
        <TouchableOpacity onPress={() => (step === 0 ? navigation.goBack() : setStep(step - 1))} style={styles.backBtn} testID="ct-back">
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.headerTitle}>{title}</Text>
          <Text style={styles.headerSub}>{leagueName || "Custom club"}</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>
      <StepBar step={step} steps={steps} />
        </>
      )}

      {step === 0 && (
        <View style={{ flex: 1 }}>
          {formStep(
            <View style={styles.heroCard}>
              <View style={[styles.heroGlow, { backgroundColor: accent }]} />
              {logo}
              <Text style={styles.heroName} numberOfLines={1}>
                {name || "Your Club"}
              </Text>
              <Text style={styles.heroShort}>{short || "—"}</Text>
              {kits ? (
                <View style={styles.heroKits}>
                  <KitView kit={normalizeKits(kits).home} size={36} number={null} />
                  <KitView kit={normalizeKits(kits).away} size={36} number={null} />
                </View>
              ) : null}
            </View>,
            <>
            <Text style={[styles.sectionLabel, split && { marginTop: 16 }]}>Club name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Harbour Town"
              placeholderTextColor={theme.colors.textTertiary}
              value={teamName}
              onChangeText={setTeamName}
              maxLength={30}
              testID="ct-name"
            />
            <Text style={styles.sectionLabel}>Short name (scoreboards)</Text>
            <TextInput
              style={[styles.input, { width: 120, letterSpacing: 2 }]}
              placeholder={initialsOf(name) || "HTN"}
              placeholderTextColor={theme.colors.textTertiary}
              value={shortEdited ? shortName : initialsOf(name)}
              onChangeText={(t) => {
                setShortEdited(true);
                setShortName(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4));
              }}
              autoCapitalize="characters"
              maxLength={4}
            />

            <Text style={styles.sectionLabel}>Badge</Text>
            <Text style={styles.help}>
              {usingImage
                ? "Your image is the club logo, so there's no badge to design. Next you'll pick your club colours."
                : "Next you'll design a badge: pick a preset, then change the shape, background, emblems, text and border."}
            </Text>
            <View style={styles.imageRow}>
              <TouchableOpacity style={styles.ghostBtn} onPress={handlePickImage} testID="ct-pick-image">
                <Ionicons name="image-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.ghostText}>{customLogoUri ? "Change image" : "Use my own image instead"}</Text>
              </TouchableOpacity>
              {customLogoUri ? (
                <TouchableOpacity style={styles.ghostBtn} onPress={() => logoChanged(null)} testID="ct-remove-image">
                  <Ionicons name="close" size={16} color={theme.colors.rose} />
                  <Text style={[styles.ghostText, { color: theme.colors.rose }]}>Remove image</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {replacing ? (
              <Text style={[styles.help, { marginTop: 14 }]}>
                Your club will take the place of {replacing.name}{replacing.ovr ? ` (OVR ${replacing.ovr})` : ""}, the lowest-rated side in {leagueName || "the league"}.
              </Text>
            ) : null}
            </>,
          )}
          {nextBar(usingImage ? "Pick club colours" : "Design badge", () => goTo(1), !name, "ct-next-0")}
        </View>
      )}

      {step === 1 && usingImage && (
        <View style={{ flex: 1 }}>
          {formStep(
            <View style={styles.heroCard}>
              <View style={[styles.heroGlow, { backgroundColor: shownColours.primary }]} />
              {logo}
              <Text style={styles.heroName} numberOfLines={1}>
                {name || "Your Club"}
              </Text>
              <View style={styles.heroKits}>
                <KitView kit={previewKits.home} size={44} number={null} />
                <KitView kit={previewKits.away} size={44} number={null} />
              </View>
            </View>,
            <>
            <Text style={[styles.help, { marginTop: split ? 16 : 14 }]}>Your club colours set the home and away kits. You can fine-tune the kits next.</Text>
            <ColorPicker
              label="Primary colour"
              value={shownColours.primary}
              onChange={(c) => {
                setColours({ ...shownColours, primary: c });
                setKitsEdited(false);
              }}
              testID="ct-colour-primary"
            />
            <ColorPicker
              label="Secondary colour"
              value={shownColours.secondary}
              onChange={(c) => {
                setColours({ ...shownColours, secondary: c });
                setKitsEdited(false);
              }}
              testID="ct-colour-secondary"
            />
            <View style={styles.imageRow}>
              <TouchableOpacity
                style={styles.ghostBtn}
                onPress={() => {
                  setColours({ primary: shownColours.secondary, secondary: shownColours.primary });
                  setKitsEdited(false);
                }}
                testID="ct-colour-swap"
              >
                <Ionicons name="swap-horizontal" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.ghostText}>Swap colours</Text>
              </TouchableOpacity>
            </View>
            {coloursTooClose(shownColours) ? <Text style={[styles.help, { marginTop: 10, color: theme.colors.gold || theme.colors.textSecondary }]}>These two colours are very close, so the kits will use a contrasting trim instead.</Text> : null}
            </>,
          )}
          {nextBar("Design kits", () => goTo(2), false, "ct-next-1")}
        </View>
      )}

      {step === 1 && !usingImage && (
        <BadgeEditor
          value={shownCrest}
          onChange={(c) => {
            setCrest(c);
            setCrestFor({ name, short });
          }}
          clubName={name}
          shortName={short}
          footer={nextBar("Design kits", () => goTo(2), false, "ct-next-1")}
        />
      )}

      {step === 2 && (
        <KitEditor
          kits={kits || defaultKits(shownCrest)}
          onChange={(k) => {
            setKits(k);
            setKitsEdited(true);
          }}
          crest={usingImage ? null : shownCrest}
          matchKits={usingImage ? kitsForClub({ usingImage, colours: shownColours, name }) : null}
          clubName={name}
          footer={nextBar(keeperBad ? "Fix keeper kit to continue" : "Build squad", () => goTo(3), keeperBad, "ct-next-2")}
        />
      )}

      <PhotoAccessSheet visible={photoAsk} onChoose={chooseAccess} />
    </View>
  );
}

/** "How much of your photo library?" — the question most apps ask before a photo pick. */
function PhotoAccessSheet({ visible, onChoose }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  const Opt = ({ icon, title, sub, mode, strong }) => (
    <TouchableOpacity style={[styles.sheetOpt, strong && styles.sheetOptStrong]} onPress={() => onChoose(mode)} testID={`ct-photos-${mode}`} activeOpacity={0.85}>
      <Ionicons name={icon} size={20} color={strong ? "#FFFFFF" : theme.colors.textPrimary} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.sheetOptTitle, strong && { color: "#FFFFFF" }]}>{title}</Text>
        {sub ? <Text style={[styles.sheetOptSub, strong && { color: "#FFFFFF" }]}>{sub}</Text> : null}
      </View>
    </TouchableOpacity>
  );
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={() => onChoose("cancel")}><ModalSides>
      <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => onChoose("cancel")} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <Ionicons name="images-outline" size={28} color={theme.colors.accent} style={{ alignSelf: "center" }} />
        <Text style={styles.sheetTitle}>Choose your club logo</Text>
        <Text style={styles.sheetSub}>How much of your photo library can the game see? You only need one picture.</Text>
        <Opt icon="image-outline" title="Select Photos…" sub="Pick just the image you want" mode="select" strong />
        <Opt icon="albums-outline" title="Allow Access to All Photos" sub="Browse your whole library — you won't be asked again" mode="all" />
        <Opt icon="close" title="Cancel" mode="cancel" />
      </View>
    </ModalSides></Modal>
  );
}

function StepBar({ step, steps = STEPS, compact = false, inline = false }) {
  return (
    <View style={[styles.stepBar, compact && styles.stepBarCompact, inline && styles.stepBarInline]}>
      {steps.map((s, i) => {
        const done = i < step;
        const on = i === step;
        return (
          <View key={s.id} style={styles.stepItem}>
            <View style={[styles.stepDot, done && styles.stepDotDone, on && styles.stepDotOn]}>
              {done ? <Ionicons name="checkmark" size={11} color="#FFFFFF" /> : <Text style={[styles.stepNum, on && { color: "#FFFFFF" }]}>{i + 1}</Text>}
            </View>
            <Text style={[styles.stepLabel, (on || done) && { color: theme.colors.textPrimary }]}>{s.label}</Text>
            {i < steps.length - 1 ? <View style={[styles.stepLine, done && { backgroundColor: theme.colors.accent }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  center: { justifyContent: "center", alignItems: "center" },
  dim: { color: theme.colors.textSecondary, marginTop: 12 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 8,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.secondary,
  },
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerCompact: { gap: 6, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  backBtnCompact: { width: 34, height: 34 },
  stepBarCompact: { paddingTop: 2, paddingBottom: 6 },
  stepBarInline: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, borderBottomWidth: 0 },
  footerCompact: { paddingTop: 6 },
  nextBtnCompact: { paddingVertical: 10 },
  headerTitle: { fontSize: 17, fontWeight: "800", color: theme.colors.textPrimary },
  headerSub: { fontSize: 11, fontWeight: "600", color: theme.colors.textTertiary, marginTop: 1 },
  stepBar: {
    flexDirection: "row",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingBottom: 10,
    paddingTop: 4,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  stepItem: { flexDirection: "row", alignItems: "center" },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceTertiary,
  },
  stepDotOn: { backgroundColor: theme.colors.accent },
  stepDotDone: { backgroundColor: theme.colors.accentDark },
  stepNum: { fontSize: 10, fontWeight: "900", color: theme.colors.textSecondary },
  stepLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary, marginLeft: 5 },
  stepLine: { width: 18, height: 2, borderRadius: 1, backgroundColor: theme.colors.surfaceTertiary, marginHorizontal: 6 },
  clubBody: { padding: 16, paddingBottom: 30 },
  heroCard: {
    alignItems: "center",
    paddingVertical: 20,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    overflow: "hidden",
  },
  heroGlow: { position: "absolute", top: -60, width: 260, height: 160, borderRadius: 130, opacity: 0.18 },
  heroImage: { width: 120, height: 120, borderRadius: 16 },
  heroName: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 12, maxWidth: "90%" },
  heroShort: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 3, marginTop: 2 },
  heroKits: { flexDirection: "row", gap: 10, marginTop: 10 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 20,
    marginBottom: 8,
  },
  input: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  help: { fontSize: 12, color: theme.colors.textTertiary, lineHeight: 17, marginBottom: 10 },
  imageRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.surface,
  },
  ghostText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: theme.colors.accent,
  },
  nextBtnOff: { backgroundColor: theme.colors.disabled },
  nextText: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    gap: 8,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  sheetTitle: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center", marginTop: 4 },
  sheetSub: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center", lineHeight: 17, marginBottom: 6 },
  sheetOpt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  sheetOptStrong: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  sheetOptTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  sheetOptSub: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 1 },
});
