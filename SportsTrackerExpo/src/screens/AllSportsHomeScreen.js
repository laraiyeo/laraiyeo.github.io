import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { useTheme } from "../context/ThemeContext";
import { useBetSlip } from "../context/BetSlipContext";
import { BannerAdWrapper } from "../services/ads";
import analyticsService from "../services/AnalyticsService";
import UpdateService from "../services/UpdateService";

import NFLScoreboardScreen from "./nfl/ScoreboardScreen";
import MLBScoreboardScreen from "./mlb/ScoreboardScreen";
import NBAScoreboardScreen from "./nba/ScoreboardScreen";
import WNBAScoreboardScreen from "./wnba/ScoreboardScreen";
import NHLScoreboardScreen from "./nhl/ScoreboardScreen";
import Top5ScoreboardScreen from "./soccer/top5/Top5ScoreboardScreen";
import F1ResultsScreen from "./f1/ResultsScreen";

const { width: WINDOW_WIDTH } = Dimensions.get("window");

const BAR_ITEM_W = 68;
const BAR_HEIGHT = 62;
const HEADER_HEIGHT = 52;
const ACTIVE_SPORT_KEY = "HOME_ACTIVE_SPORT_V1";

// Order shown in the floating sport bar. Esports and WBC are intentionally
// excluded from this screen.
const SPORTS = [
  {
    id: "mlb",
    label: "MLB",
    image: require("../../assets/mlb.png"),
    render: (props) => <MLBScoreboardScreen {...props} forceMilbMode={false} />,
  },
  {
    id: "milb",
    label: "MiLB",
    image: require("../../assets/milb.png"),
    render: (props) => <MLBScoreboardScreen {...props} forceMilbMode />,
  },
  {
    id: "nhl",
    label: "NHL",
    image: require("../../assets/nhl.png"),
    render: (props) => <NHLScoreboardScreen {...props} />,
  },
  {
    id: "nba",
    label: "NBA",
    image: require("../../assets/nba.png"),
    render: (props) => <NBAScoreboardScreen {...props} />,
  },
  {
    id: "nfl",
    label: "NFL",
    image: require("../../assets/nfl.png"),
    render: (props) => <NFLScoreboardScreen {...props} />,
  },
  {
    id: "wnba",
    label: "WNBA",
    image: require("../../assets/wnba.png"),
    render: (props) => <WNBAScoreboardScreen {...props} />,
  },
  {
    id: "soccer",
    label: "Football",
    image: require("../../assets/soccer.png"),
    render: (props) => <Top5ScoreboardScreen {...props} />,
  },
  {
    id: "motorsports",
    label: "Motorsport",
    image: require("../../assets/motorsport.png"),
    render: (props) => <F1ResultsScreen {...props} />,
  },
];

const formatTs = (ts) => {
  try {
    const d = new Date(Number(ts));
    const weekday = d.toLocaleDateString(undefined, { weekday: "short" });
    const day = d.getDate();
    const month = d.toLocaleDateString(undefined, { month: "long" });
    const time = d.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    return `${weekday} ${day} ${month} - ${time}`;
  } catch (e) {
    return "";
  }
};

const getStatusMeta = (status, theme) => {
  if (status === "green")
    return { bg: theme.success, fg: "#fff", icon: "checkmark-circle" };
  if (status === "red")
    return { bg: theme.error, fg: "#fff", icon: "alert-circle" };
  return { bg: theme.warning, fg: "#1a1a1a", icon: "warning" };
};

// Diagonal gradient behind the header so it reads as a modern app bar.
const HeaderGradient = ({ id, color, isDark }) => (
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs>
      <SvgLinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
        <Stop offset="0%" stopColor={color} stopOpacity="1" />
        <Stop
          offset="55%"
          stopColor={color}
          stopOpacity={isDark ? "0.8" : "0.92"}
        />
        <Stop offset="100%" stopColor="#000000" stopOpacity="0.5" />
      </SvgLinearGradient>
    </Defs>
    <Rect width="100%" height="100%" fill={`url(#${id})`} />
  </Svg>
);

const AllSportsHomeScreen = ({ navigation }) => {
  const { theme, colors, isDarkMode } = useTheme();
  const { isPro } = useBetSlip();
  const insets = useSafeAreaInsets();

  const [activeSport, setActiveSport] = useState("mlb");
  const barRef = useRef(null);
  const [adHeight, setAdHeight] = useState(0);

  // ── Error / message banner ──
  const [errors, setErrors] = useState([]);
  const [currentErrorIndex, setCurrentErrorIndex] = useState(0);
  const errorScrollRef = useRef(null);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [selectedError, setSelectedError] = useState(null);
  const [selectedErrorIndex, setSelectedErrorIndex] = useState(0);

  // ── Update prompts ──
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const updateFeatures = ["Bug fixes and performance improvements."];

  const fetchErrors = useCallback(async () => {
    try {
      const res = await fetch(
        "https://sportsheart-main.up.railway.app/api/error",
      );
      if (!res.ok) return;
      const j = await res.json();
      setErrors(j.errors || []);
    } catch (e) {
      console.warn("fetch errors failed", e);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchErrors();
      const id = setInterval(fetchErrors, 15000);
      return () => clearInterval(id);
    }, [fetchErrors]),
  );

  useEffect(() => {
    if (!errors || errors.length === 0) {
      setCurrentErrorIndex(0);
      errorScrollRef.current?.scrollTo?.({ x: 0, animated: false });
      return;
    }
    if (currentErrorIndex >= errors.length) {
      setCurrentErrorIndex(0);
      errorScrollRef.current?.scrollTo?.({ x: 0, animated: false });
      return;
    }
    errorScrollRef.current?.scrollTo?.({
      x: currentErrorIndex * WINDOW_WIDTH,
      animated: false,
    });
  }, [errors, currentErrorIndex]);

  // ── Restore / persist the last selected sport ──
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(ACTIVE_SPORT_KEY)
      .then((val) => {
        if (!mounted || !val) return;
        if (SPORTS.some((s) => s.id === val)) setActiveSport(val);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(ACTIVE_SPORT_KEY, activeSport).catch(() => {});
  }, [activeSport]);

  // ── Update checks ──
  useEffect(() => {
    const checkForUpdateRestart = async () => {
      try {
        const restartResult = await UpdateService.checkAndClearUpdateRestart();
        if (restartResult.didRestart) {
          setTimeout(() => setShowUpdateModal(true), 500);
        }
      } catch (error) {
        console.error("Error checking update restart:", error);
      }
    };

    const setupUpdateCheck = async () => {
      try {
        await UpdateService.checkForUpdatesOnStartup(() => {
          setShowUpdatePrompt(true);
        });
      } catch (error) {
        console.error("Error setting up update check:", error);
      }
    };

    checkForUpdateRestart();
    setupUpdateCheck();
  }, []);

  // Keep the active icon centred in the floating bar
  useEffect(() => {
    const idx = SPORTS.findIndex((s) => s.id === activeSport);
    if (idx < 0) return;
    const x = Math.max(0, idx * BAR_ITEM_W - WINDOW_WIDTH / 2 + BAR_ITEM_W / 2);
    barRef.current?.scrollTo?.({ x, animated: true });
  }, [activeSport]);

  const activeConfig = useMemo(
    () => SPORTS.find((s) => s.id === activeSport) || SPORTS[0],
    [activeSport],
  );

  const handleSportPress = (sport) => {
    if (sport.id === activeSport) return;
    analyticsService.logSportSelection(sport.id);
    setActiveSport(sport.id);
  };

  // Long-press opens the full sport section (standings, search, compare, ...)
  const handleSportLongPress = (sport) => {
    const target = sport.id === "milb" ? "mlb" : sport.id;
    navigation.navigate("SportTabs", { sport: target });
  };

  // `adHeight` is measured at runtime because adaptive banner height varies.
  const floatingBarBottom = adHeight + 12;
  // Sport screens already add 40px of their own bottom padding when embedded,
  // so this only tops up whatever the floating bar (and ad) still cover.
  const contentBottomInset = Math.max(
    0,
    floatingBarBottom + BAR_HEIGHT + 10 - 40,
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* ── Modern gradient header ─────────────────────────────────── */}
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <HeaderGradient
          id="homeHeaderGrad"
          color={colors.primary}
          isDark={isDarkMode}
        />

        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <Text
              allowFontScaling={false}
              style={styles.headerTitle}
              numberOfLines={1}
            >
              SportsHeart
            </Text>
            <View style={styles.headerSubRow}>
              <Text
                allowFontScaling={false}
                style={styles.headerSubtitle}
                numberOfLines={1}
              >
                {activeConfig.label} · Live scores
              </Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() =>
              navigation.navigate("SportTabs", {
                sport: activeSport === "milb" ? "mlb" : activeSport,
              })
            }
            style={styles.headerAction}
            accessibilityLabel={`Open ${activeConfig.label} section`}
          >
            <Ionicons name="chevron-forward" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Message ticker ─────────────────────────────────────────── */}
      {errors.length > 0 && (
        <View
          style={[
            styles.messageBar,
            {
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <ScrollView
            ref={errorScrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => {
              const w =
                e.nativeEvent.layoutMeasurement.width || WINDOW_WIDTH;
              setCurrentErrorIndex(
                Math.round(e.nativeEvent.contentOffset.x / w),
              );
            }}
          >
            {errors.map((err, idx) => {
              const meta = getStatusMeta(err.status, theme);
              return (
                <TouchableOpacity
                  key={err.id || idx}
                  activeOpacity={0.85}
                  onPress={() => {
                    setSelectedErrorIndex(idx);
                    setSelectedError(err);
                    setShowErrorModal(true);
                  }}
                  style={styles.messageCard}
                >
                  <View
                    style={[styles.messageInner, { backgroundColor: meta.bg }]}
                  >
                    <Ionicons
                      name={meta.icon}
                      size={16}
                      color={meta.fg}
                      style={styles.messageIcon}
                    />
                    <View style={styles.messageTextWrap}>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[styles.messageHeader, { color: meta.fg }]}
                      >
                        {err.header}
                      </Text>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[styles.messageBody, { color: meta.fg }]}
                      >
                        {err.message}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color={meta.fg}
                      style={{ opacity: 0.7 }}
                    />
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {errors.length > 1 && (
            <View style={styles.dotsRow}>
              {errors.map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    {
                      backgroundColor:
                        i === currentErrorIndex
                          ? colors.primary
                          : theme.border,
                    },
                    i === currentErrorIndex && styles.dotActive,
                  ]}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* ── Active sport scoreboard ────────────────────────────────── */}
      <View key={activeConfig.id} style={styles.content}>
        {activeConfig.render({
          navigation,
          embedded: true,
          embeddedBottomInset: contentBottomInset,
        })}
      </View>

      {!isPro && (
        <View
          style={styles.adBar}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h && Math.abs(h - adHeight) > 1) setAdHeight(h);
          }}
        >
          <BannerAdWrapper />
        </View>
      )}

      {/* ── Floating sport selector ────────────────────────────────── */}
      <View
        pointerEvents="box-none"
        style={[styles.floatingBarWrapper, { bottom: floatingBarBottom }]}
      >
        <View
          style={[
            styles.floatingBar,
            {
              backgroundColor: isDarkMode
                ? "rgba(30,30,30,0.96)"
                : "rgba(255,255,255,0.96)",
              borderColor: theme.border,
            },
          ]}
        >
          <ScrollView
            ref={barRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.floatingBarContent}
          >
            {SPORTS.map((sport) => {
              const isActive = sport.id === activeConfig.id;
              return (
                <TouchableOpacity
                  key={sport.id}
                  activeOpacity={0.75}
                  onPress={() => handleSportPress(sport)}
                  onLongPress={() => handleSportLongPress(sport)}
                  delayLongPress={350}
                  style={styles.barItem}
                >
                  <View
                    style={[
                      styles.barPill,
                      isActive && {
                        backgroundColor: colors.primary,
                        shadowColor: colors.primary,
                      },
                    ]}
                  >
                    <Image
                      source={sport.image}
                      style={[
                        styles.barIcon,
                        !isActive && { opacity: 0.55 },
                        sport.id === "motorsports" && styles.barIconTall,
                      ]}
                      contentFit="contain"
                    />
                  </View>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[
                      styles.barLabel,
                      {
                        color: isActive ? colors.primary : theme.textTertiary,
                      },
                      isActive && styles.barLabelActive,
                    ]}
                  >
                    {sport.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* ── Error details modal ────────────────────────────────────── */}
      <Modal
        visible={showErrorModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowErrorModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.modalHeader, { borderBottomColor: theme.border }]}
            >
              <Text
                allowFontScaling={false}
                style={[styles.modalTitle, { color: theme.text }]}
              >
                Message
              </Text>
              <TouchableOpacity
                onPress={() => setShowErrorModal(false)}
                style={styles.modalClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              {selectedError ? (
                <>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.modalErrorHeader,
                      {
                        color:
                          selectedError.status === "green"
                            ? theme.success
                            : selectedError.status === "red"
                              ? theme.error
                              : selectedError.status === "yellow"
                                ? theme.warning
                                : theme.text,
                      },
                    ]}
                  >
                    {selectedError.header}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.modalErrorMsg,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {selectedError.message}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[styles.modalErrorTs, { color: theme.textTertiary }]}
                  >
                    {selectedError.ts ? formatTs(selectedError.ts) : ""}
                  </Text>
                </>
              ) : (
                <Text style={{ color: theme.textSecondary }}>No details</Text>
              )}
            </View>

            {errors.length > 1 && (
              <View style={styles.modalNavRow}>
                <TouchableOpacity
                  onPress={() => {
                    const ni = Math.max(0, selectedErrorIndex - 1);
                    setSelectedErrorIndex(ni);
                    setSelectedError(errors[ni]);
                  }}
                  disabled={selectedErrorIndex === 0}
                  style={styles.modalNavBtn}
                >
                  <Ionicons
                    name="chevron-back"
                    size={18}
                    color={
                      selectedErrorIndex === 0
                        ? theme.textTertiary
                        : colors.primary
                    }
                  />
                </TouchableOpacity>

                <Text
                  allowFontScaling={false}
                  style={{ color: theme.textSecondary, alignSelf: "center" }}
                >
                  {selectedErrorIndex + 1} / {errors.length}
                </Text>

                <TouchableOpacity
                  onPress={() => {
                    const ni = Math.min(
                      errors.length - 1,
                      selectedErrorIndex + 1,
                    );
                    setSelectedErrorIndex(ni);
                    setSelectedError(errors[ni]);
                  }}
                  disabled={selectedErrorIndex >= errors.length - 1}
                  style={styles.modalNavBtn}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={
                      selectedErrorIndex >= errors.length - 1
                        ? theme.textTertiary
                        : colors.primary
                    }
                  />
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* ── What's new modal ───────────────────────────────────────── */}
      <Modal
        visible={showUpdateModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowUpdateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.updateModal, { backgroundColor: theme.surface }]}
          >
            <View
              style={[styles.updateHeader, { backgroundColor: colors.primary }]}
            >
              <Text allowFontScaling={false} style={styles.updateTitle}>
                🎉 App Updated!
              </Text>
            </View>
            <View style={styles.updateContent}>
              <Text
                allowFontScaling={false}
                style={[styles.updateSubtitle, { color: theme.text }]}
              >
                What's New
              </Text>
              <View style={styles.featuresList}>
                {updateFeatures.map((feature, index) => (
                  <View key={index} style={styles.featureItem}>
                    <Text
                      allowFontScaling={false}
                      style={[styles.featureBullet, { color: colors.accent }]}
                    >
                      •
                    </Text>
                    <Text
                      allowFontScaling={false}
                      style={[styles.featureText, { color: theme.text }]}
                    >
                      {feature}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={styles.singleButtonContainer}>
              <TouchableOpacity
                style={[
                  styles.updateButtonSingle,
                  { backgroundColor: colors.secondary },
                ]}
                onPress={() => setShowUpdateModal(false)}
              >
                <Text allowFontScaling={false} style={styles.updateButtonText}>
                  Got it, thanks!
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Update available modal ─────────────────────────────────── */}
      <Modal
        visible={showUpdatePrompt}
        transparent
        animationType="fade"
        onRequestClose={() => setShowUpdatePrompt(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.updateModal, { backgroundColor: theme.surface }]}
          >
            <View
              style={[styles.updateHeader, { backgroundColor: colors.primary }]}
            >
              <Text allowFontScaling={false} style={styles.updateTitle}>
                📱 Update Available
              </Text>
            </View>
            <View style={styles.updateContent}>
              <Text
                allowFontScaling={false}
                style={[styles.updateSubtitle, { color: theme.text }]}
              >
                A new version of the app is available. Would you like to update
                now?
              </Text>
              <Text
                allowFontScaling={false}
                style={[
                  styles.updateDescription,
                  { color: theme.textSecondary },
                ]}
              >
                The app will restart automatically after updating.
              </Text>
            </View>
            <View style={styles.updateButtons}>
              <TouchableOpacity
                style={[
                  styles.updateButtonSecondary,
                  { borderColor: colors.primary },
                ]}
                onPress={() => setShowUpdatePrompt(false)}
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.updateButtonSecondaryText,
                    { color: colors.primary },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.updateButton,
                  { backgroundColor: colors.primary },
                ]}
                onPress={async () => {
                  setShowUpdatePrompt(false);
                  const downloadResult = await UpdateService.downloadUpdate();
                  if (downloadResult.success) {
                    await UpdateService.restartApp(true);
                  }
                }}
              >
                <Text allowFontScaling={false} style={styles.updateButtonText}>
                  Update Now
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1 },

  // ── Header ──
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    overflow: "hidden",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: HEADER_HEIGHT,
  },
  headerTitleWrap: { flex: 1, justifyContent: "center" },
  headerTitle: {
    color: "#fff",
    fontSize: 25,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  headerSubRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#4ade80",
    marginRight: 6,
  },
  headerSubtitle: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  headerAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },

  // ── Message ticker ──
  messageBar: {
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  messageCard: {
    width: WINDOW_WIDTH,
    paddingHorizontal: 14,
  },
  messageInner: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  messageIcon: { marginRight: 9 },
  messageTextWrap: { flex: 1, marginRight: 6 },
  messageHeader: { fontSize: 13, fontWeight: "800" },
  messageBody: { fontSize: 11, marginTop: 2, opacity: 0.95 },
  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 7,
    gap: 5,
  },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  dotActive: { width: 14, borderRadius: 3 },

  adBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
  },

  // ── Floating selector ──
  floatingBarWrapper: { position: "absolute", left: 0, right: 0 },
  floatingBar: {
    marginHorizontal: 14,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 12,
    overflow: "hidden",
  },
  floatingBarContent: {
    paddingHorizontal: 8,
    alignItems: "center",
  },
  barItem: {
    width: BAR_ITEM_W,
    alignItems: "center",
    justifyContent: "center",
  },
  barPill: {
    width: 38,
    height: 32,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  barIcon: { width: 26, height: 20 },
  barIconTall: { height: 24 },
  barLabel: {
    fontSize: 9,
    marginTop: 3,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  barLabelActive: { fontWeight: "800" },

  // ── Modals ──
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    width: 360,
    maxWidth: "92%",
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  modalHeader: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
  },
  modalTitle: { fontSize: 16, fontWeight: "800" },
  modalClose: { position: "absolute", right: 14, top: 14 },
  modalBody: { padding: 20, maxHeight: 440, alignItems: "center" },
  modalErrorHeader: {
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "center",
  },
  modalErrorMsg: { marginBottom: 10, textAlign: "center", lineHeight: 20 },
  modalErrorTs: { fontSize: 12, textAlign: "center" },
  modalNavRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  modalNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Update modals ──
  updateModal: {
    width: "85%",
    maxWidth: 400,
    borderRadius: 18,
    overflow: "hidden",
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  updateHeader: { padding: 20, alignItems: "center" },
  updateTitle: { fontSize: 22, fontWeight: "bold", color: "#FFFFFF" },
  updateContent: { padding: 20 },
  updateSubtitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 16,
    textAlign: "center",
  },
  featuresList: { marginBottom: 5 },
  featureItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  featureBullet: { fontSize: 20, marginRight: 12, marginTop: -2 },
  featureText: { fontSize: 16, lineHeight: 22, flex: 1 },
  updateDescription: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginTop: 10,
  },
  updateButtons: { flexDirection: "row", margin: 20, marginTop: 0, gap: 10 },
  updateButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  updateButtonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  updateButtonSecondary: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 2,
  },
  updateButtonSecondaryText: { fontSize: 16, fontWeight: "600" },
  singleButtonContainer: { margin: 20, marginTop: 0 },
  updateButtonSingle: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
});

export default AllSportsHomeScreen;
