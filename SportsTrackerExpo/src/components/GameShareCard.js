import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Dimensions,
  Alert,
} from "react-native";
// expo-image (not react-native's Image) so SVG team logos — e.g. NHL — render.
import { Image } from "expo-image";
import Svg, { Rect, Defs, LinearGradient, Stop } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import ViewShot from "react-native-view-shot";
import * as Sharing from "expo-sharing";

const { width: SCREEN_W } = Dimensions.get("window");

/* ────────────────────────────────────────────────────────────────────────────
 * Helpers
 * ────────────────────────────────────────────────────────────────────────── */

const getTextOnColor = (hex) => {
  if (!hex) return "#fff";
  const h = String(hex).replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return "#fff";
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#111" : "#fff";
};

const toNum = (v) => {
  if (v == null) return 0;
  const s = String(v);
  const slash = s.match(/^(\d+)\s*-\s*(\d+)$/);
  if (slash) return parseInt(slash[1], 10) || 0;
  const n = parseFloat(s.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const initialsOf = (name) =>
  String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "?";

/* ────────────────────────────────────────────────────────────────────────────
 * Card sub-components
 * ────────────────────────────────────────────────────────────────────────── */

const TeamBlock = ({ team, team1, theme, side, sport }) => {
  const winner = team?.winner;
  const opponentWon = team1?.winner === true;
  const dim = winner === false && opponentWon;
  const isNhl = sport === "nhl";
  const logoNode = team?.logo ? (
    <Image
      source={{ uri: team.logo }}
      style={[
        styles.teamLogo,
        isNhl && styles.teamLogoNhl,
        dim && { opacity: 0.65 },
      ]}
      contentFit="contain"
      cachePolicy="memory-disk"
    />
  ) : (
    <View
      style={[
        styles.teamLogo,
        isNhl && styles.teamLogoNhl,
        styles.teamLogoFallback,
      ]}
    >
      <Text style={[styles.teamLogoFallbackText, { color: theme.text }]}>
        {team?.abbr || "?"}
      </Text>
    </View>
  );
  const scoreNode = (
    <Text
      style={[styles.teamScore, { color: theme.text }, dim && { opacity: 0.65 }]}
    >
      {team?.score ?? "-"}
    </Text>
  );
  return (
    <View style={styles.teamBlock}>
      {/* Logo + score on the same line (matches the game header).
          Away (left) = [logo][score]; Home (right) = [score][logo]. */}
      <View style={styles.teamLogoScoreRow}>
        {side === "home" ? (
          <>
            {scoreNode}
            {logoNode}
          </>
        ) : (
          <>
            {logoNode}
            {scoreNode}
          </>
        )}
      </View>
      <Text
        style={[styles.teamName, { color: theme.text }, dim && { opacity: 0.65 }]}
        numberOfLines={2}
      >
        {team?.name || team?.abbr || ""}
      </Text>
      {!!team?.record && (
        <Text
          style={[styles.teamRecord, { color: theme.textSecondary }, dim && { opacity: 0.65 }]}
          numberOfLines={1}
        >
          {team.record}
        </Text>
      )}
    </View>
  );
};

const LinescoreTable = ({ linescore, awayColor, homeColor, theme }) => {
  if (!linescore) return null;
  const labels = linescore.labels || [];
  const away = linescore.away || [];
  const home = linescore.home || [];
  const totalLabels = linescore.totalLabels || ["T"];
  const totals = linescore.totals || {};
  if (labels.length === 0) return null;

  const headerBg = theme.surfaceSecondary || "rgba(128,128,128,0.08)";
  const borderCol = theme.border || "rgba(128,128,128,0.2)";

  const cell = (content, key, extra) => (
    <View key={key} style={[styles.lsCell, extra]}>
      {content}
    </View>
  );

  return (
    <View style={styles.lsWrap}>
      {/* label column */}
      <View style={styles.lsLabelCol}>
        <View
          style={[
            styles.lsCell,
            { backgroundColor: headerBg, borderBottomColor: borderCol },
          ]}
        />
        <View
          style={[
            styles.lsCell,
            { borderBottomColor: awayColor, borderBottomWidth: 2 },
          ]}
        >
          <Text style={[styles.lsAbbr, { color: theme.text }]} numberOfLines={1}>
            {linescore.awayAbbr || ""}
          </Text>
        </View>
        <View
          style={[
            styles.lsCell,
            { borderBottomColor: homeColor, borderBottomWidth: 2 },
          ]}
        >
          <Text style={[styles.lsAbbr, { color: theme.text }]} numberOfLines={1}>
            {linescore.homeAbbr || ""}
          </Text>
        </View>
      </View>

      {/* period columns */}
      <View style={{ flex: 1 }}>
        <View style={styles.lsRow}>
          {labels.map((lbl, i) =>
            cell(
              <Text style={[styles.lsPeriod, { color: theme.textSecondary }]}>
                {lbl}
              </Text>,
              `lh-${i}`,
              {
                flex: 1,
                backgroundColor: headerBg,
                borderBottomColor: borderCol,
              },
            ),
          )}
        </View>
        <View style={styles.lsRow}>
          {labels.map((_, i) =>
            cell(
              <Text style={[styles.lsVal, { color: theme.text }]}>
                {away[i] ?? "-"}
              </Text>,
              `la-${i}`,
              { flex: 1, borderBottomColor: awayColor, borderBottomWidth: 2 },
            ),
          )}
        </View>
        <View style={styles.lsRow}>
          {labels.map((_, i) =>
            cell(
              <Text style={[styles.lsVal, { color: theme.text }]}>
                {home[i] ?? "-"}
              </Text>,
              `lhm-${i}`,
              { flex: 1, borderBottomColor: homeColor, borderBottomWidth: 2 },
            ),
          )}
        </View>
      </View>

      {/* totals */}
      <View style={[styles.lsTotals, { borderLeftColor: borderCol }]}>
        <View
          style={[
            styles.lsTotalsRow,
            { backgroundColor: headerBg, borderBottomColor: borderCol },
          ]}
        >
          {totalLabels.map((lbl, i) => (
            <View key={`th-${i}`} style={styles.lsTotalCell}>
              <Text style={[styles.lsPeriod, { color: theme.textSecondary }]}>
                {lbl}
              </Text>
            </View>
          ))}
        </View>
        <View
          style={[
            styles.lsTotalsRow,
            { borderBottomColor: awayColor, borderBottomWidth: 2 },
          ]}
        >
          {(totals.away || []).map((v, i) => (
            <View key={`ta-${i}`} style={styles.lsTotalCell}>
              <Text style={[styles.lsVal, { color: theme.text }]}>
                {v ?? "-"}
              </Text>
            </View>
          ))}
        </View>
        <View
          style={[
            styles.lsTotalsRow,
            { borderBottomColor: homeColor, borderBottomWidth: 2 },
          ]}
        >
          {(totals.home || []).map((v, i) => (
            <View key={`thm-${i}`} style={styles.lsTotalCell}>
              <Text style={[styles.lsVal, { color: theme.text }]}>
                {v ?? "-"}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
};

const reverseOrder = {
    "turnovers": true,
    "sacks": true,
    "to": true,
    "giveaways": true,
    "yellow": true
}

const StatRows = ({ rows, awayColor, homeColor, theme }) => {
  if (!rows || rows.length === 0) return null;
  return (
    <View style={styles.statRows}>
      {rows.map((row, i) => {
        const aNum = row.awayNum != null ? row.awayNum : toNum(row.away);
        const hNum = row.homeNum != null ? row.homeNum : toNum(row.home);
        const total = aNum + hNum;
        const awayShare = total > 0 ? aNum / total : 0.5;
        const reverse = reverseOrder[row.label.toLowerCase()] || false;
        const percent = row.label.includes("%");
        return (
          <View key={`${row.label}-${i}`} style={styles.statRow}>
            <Text style={[styles.statVal, { color: theme.text }]} numberOfLines={1}>
              {row.away != null ? (percent ? `${(Number(row.away) * (String(row.away).startsWith("0") ? 100 : 1)).toFixed(1)}%` : row.away) : "-"}

            </Text>
            <View style={styles.statMid}>
              <View
                style={[
                  styles.statBarTrack,
                  { backgroundColor: theme.surfaceSecondary || "rgba(128,128,128,0.15)" },
                ]}
              >
                <View
                  style={{
                    flex: Math.max(0.000, reverse ? 1 - awayShare : awayShare),
                    backgroundColor: awayColor,
                  }}
                />
                {(awayShare !== 0 && awayShare !== 1) ? (
                <View
                  style={[
                    styles.statBarDivider,
                    { backgroundColor: theme.border || "rgba(128,128,128,0.4)" },
                  ]}
                />
                ) : null}
                <View
                  style={{
                    flex: Math.max(0.000, reverse ? awayShare : 1 - awayShare),
                    backgroundColor: homeColor,
                  }}
                />
              </View>
              <Text
                style={[styles.statLabel, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {row.label}
              </Text>
            </View>
            <Text
              style={[styles.statVal, { color: theme.text, textAlign: "right" }]}
              numberOfLines={1}
            >
              {row.home != null ? (percent ? `${(Number(row.home) * (String(row.home).startsWith("0") ? 100 : 1)).toFixed(1)}%` : row.home) : "-"}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const PlayerPanel = ({ player, teamColor, theme, sport }) => {
  const stats = (player?.stats || []).slice(0, 6);
  const teamName = player?.teamName || player?.teamAbbr || "";
  const teamLogo = player?.teamLogo || null;
  const isNhl = sport === "nhl";
  const position = String(player?.position || "").trim();
  return (
    <View style={styles.playerPanel}>
      {/* Headshot (+ position badge overlay) */}
      <View style={styles.playerHeadshotWrap}>
        {player?.headshot ? (
          <Image
            source={{ uri: player.headshot }}
            style={[
              styles.playerHeadshot,
              { borderColor: teamColor, backgroundColor: `${teamColor}33` },
            ]}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View
            style={[
              styles.playerHeadshot,
              {
                borderColor: teamColor,
                backgroundColor: `${teamColor}33`,
                alignItems: "center",
                justifyContent: "center",
              },
            ]}
          >
            <Text style={[styles.playerInitials, { color: theme.text }]}>
              {initialsOf(player?.name)}
            </Text>
          </View>
        )}
        {!!position && (
          <View
            style={[
              styles.positionBadge,
              {
                backgroundColor: teamColor,
                borderColor: theme.surface,
              },
            ]}
          >
            <Text
              style={[
                styles.positionBadgeText,
                { color: getTextOnColor(teamColor) },
              ]}
              numberOfLines={1}
            >
              {position}
            </Text>
          </View>
        )}
      </View>

      {/* Name */}
      <Text
        style={[styles.playerName, { color: theme.text }]}
        numberOfLines={1}
      >
        {player?.name || "Select a player"}
      </Text>

      {/* Team */}
      <View style={styles.playerTeamRow}>
        {!!teamLogo && (
          <Image
            source={{ uri: teamLogo }}
            style={[
              styles.playerTeamLogo,
              isNhl && styles.playerTeamLogoNhl,
            ]}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
        )}
        <Text
          style={[styles.playerTeamName, { color: theme.textSecondary }]}
          numberOfLines={1}
        >
          {[player?.jersey ? `#${player.jersey}` : "", teamName]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>

      {/* Stats — 2 rows × 3 columns */}
      {stats.length > 0 && (
        <View style={styles.playerStatsGrid}>
          {stats.map((s, i) => (
            <View key={`${s.label}-${i}`} style={styles.playerStatCell}>
              <Text style={[styles.playerStatVal, { color: s.label === "+/-" ? s.value < 0 ? theme.error : s.value > 0 ? theme.success : theme.text : theme.text }]}>
                {s.label === "+/-" ? (s.value > 0 && !s.value.includes("+") ? `+${s.value}` : s.value < 0 ? `${s.value}` : "0") : s.value ?? "-"}
              </Text>
              <Text
                style={[styles.playerStatLbl, { color: theme.textSecondary }]}
              >
                {s.label}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const PlayerPicker = ({
  label,
  players,
  selectedId,
  onSelect,
  color,
  theme,
}) => {
  if (!players || players.length === 0) return null;
  return (
    <View style={styles.pickerBlock}>
      <Text style={[styles.pickerLabel, { color: theme.textSecondary }]}>
        {label}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pickerScroll}
      >
        {players.map((p) => {
          const active = String(p.id) === String(selectedId);
          return (
            <TouchableOpacity
              key={String(p.id)}
              onPress={() => onSelect(p.id)}
              activeOpacity={0.8}
              style={[
                styles.pickerChip,
                {
                  backgroundColor: active ? color : theme.surfaceSecondary,
                  borderColor: active ? color : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.pickerChipText,
                  { color: active ? getTextOnColor(color) : theme.text },
                ]}
                numberOfLines={1}
              >
                {p.shortName || p.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
 * Main modal
 * ────────────────────────────────────────────────────────────────────────── */

const GameShareCardModal = ({ visible, onClose, model, theme, colors }) => {
  const cardRef = useRef(null);
  const [mode, setMode] = useState("team");
  const [awayPlayerId, setAwayPlayerId] = useState(null);
  const [homePlayerId, setHomePlayerId] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [headerSize, setHeaderSize] = useState({ w: 0, h: 0 });

  const cardWidth = Math.min(SCREEN_W - 48, 540);

  const awayPlayers = model?.players?.away || [];
  const homePlayers = model?.players?.home || [];

  // Reset selections whenever the modal opens for a new game
  useEffect(() => {
    if (!visible) {
      setSharing(false);
      return;
    }
    setMode("team");
    setAwayPlayerId(awayPlayers[0]?.id ?? null);
    setHomePlayerId(homePlayers[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, model?.key]);

  const awayPlayer = useMemo(
    () =>
      awayPlayers.find((p) => String(p.id) === String(awayPlayerId)) ||
      awayPlayers[0] ||
      null,
    [awayPlayers, awayPlayerId],
  );
  const homePlayer = useMemo(
    () =>
      homePlayers.find((p) => String(p.id) === String(homePlayerId)) ||
      homePlayers[0] ||
      null,
    [homePlayers, homePlayerId],
  );

  const header = model?.header || {};
  const awayColor = header.awayColor || colors?.primary || "#333";
  const homeColor = header.homeColor || colors?.secondary || "#666";

  // Scheduled games already print the kickoff time as the main status line, so
  // only render the part of the date/time row that adds information.
  // (statusSub is not rendered in the card, so it is not considered here.)
  const statusMainStr = String(header.statusMain || "");
  const timeRe = /\d{1,2}:\d{2}\s*(AM|PM)/i;
  const dateTimeStr = String(header.dateTime || "");
  const dateOnlyStr = dateTimeStr.includes("·")
    ? dateTimeStr.split("·").pop().trim()
    : dateTimeStr;
  const statusHasTime = timeRe.test(statusMainStr);
  const statusHasDate = !!dateOnlyStr && statusMainStr.includes(dateOnlyStr);
  const dateTimeDisplay = statusHasTime
    ? statusHasDate
      ? ""
      : dateOnlyStr
    : dateTimeStr;
  const showDateTime = !!dateTimeDisplay;

  const handleShare = async () => {
    if (sharing || !cardRef.current) return;
    try {
      setSharing(true);
      await new Promise((r) => setTimeout(r, 300));
      const uri = await cardRef.current.capture();
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        dialogTitle: "Share Game",
      });
    } catch (e) {
      console.warn("[GameShareCard] share failed", e);
      Alert.alert("Error", "Failed to share the card.");
    } finally {
      setSharing(false);
    }
  };

  if (!model) return null;

  const footerLeft =
    mode === "team"
      ? model.teamStatsLabel || "Team Stats"
      : model.playerModeLabel || "Player vs";

  return (
    <Modal
      visible={!!visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* ── Captured card ── */}
          <ViewShot
            ref={cardRef}
            options={{ format: "png", quality: 1 }}
            style={{ overflow: "hidden", borderRadius: 0 }}
          >
            <View
              style={[
                styles.card,
                { width: cardWidth, backgroundColor: theme.surface },
              ]}
            >
              {/* Header */}
              <View
                style={styles.header}
                onLayout={(e) =>
                  setHeaderSize({
                    w: e.nativeEvent.layout.width,
                    h: e.nativeEvent.layout.height,
                  })
                }
              >
                <Svg
                  style={StyleSheet.absoluteFill}
                  width={headerSize.w || cardWidth}
                  height={headerSize.h || 120}
                >
                  <Defs>
                    <LinearGradient
                      id="gscHeaderGrad"
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <Stop
                        offset="0%"
                        stopColor={awayColor}
                        stopOpacity="0.32"
                      />
                      <Stop
                        offset="42%"
                        stopColor={theme.surface}
                        stopOpacity="0"
                      />
                      <Stop
                        offset="58%"
                        stopColor={theme.surface}
                        stopOpacity="0"
                      />
                      <Stop
                        offset="100%"
                        stopColor={homeColor}
                        stopOpacity="0.32"
                      />
                    </LinearGradient>
                  </Defs>
                  <Rect
                    width={headerSize.w || cardWidth}
                    height={headerSize.h || 120}
                    fill="url(#gscHeaderGrad)"
                  />
                </Svg>

                <Text
                  style={[
                    styles.leagueText,
                    { color: theme.textTertiary || theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {header.topText || ""}
                </Text>

                <View style={styles.teamsRow}>
                  <TeamBlock
                    team={header.away}
                    team1={header.home}
                    theme={theme}
                    side="away"
                    sport={model.sport}
                  />
                  <View style={styles.statusCol}>
                    <Text style={[styles.statusMain, { color: theme.text }]}>
                      {header.statusMain || ""}
                    </Text>
                    {showDateTime && (
                      <Text
                        style={[styles.statusDate, { color: theme.textTertiary }]}
                        numberOfLines={1}
                      >
                        {dateTimeDisplay}
                      </Text>
                    )}
                  </View>
                  <TeamBlock
                    team={header.home}
                    team1={header.away}
                    theme={theme}
                    side="home"
                    sport={model.sport}
                  />
                </View>
              </View>

              {/* Accent bar */}
              <View style={styles.accentBar}>
                <View style={{ flex: 1, backgroundColor: awayColor }} />
                <View style={{ flex: 1, backgroundColor: homeColor }} />
              </View>

              {/* Body */}
              {mode === "team" ? (
                <View style={styles.body}>
                  <LinescoreTable
                    linescore={model.linescore}
                    awayColor={awayColor}
                    homeColor={homeColor}
                    theme={theme}
                  />
                  <StatRows
                    rows={model.teamStats}
                    awayColor={awayColor}
                    homeColor={homeColor}
                    theme={theme}
                  />
                </View>
              ) : (
                <View style={styles.playerVsRow}>
                  <View style={styles.playerVsSide}>
                    <PlayerPanel
                      player={awayPlayer}
                      teamColor={awayColor}
                      theme={theme}
                      sport={model.sport}
                    />
                  </View>
                  <View style={styles.vsDivider}>
                    <View
                      style={[styles.vsLine, { backgroundColor: theme.border }]}
                    />
                    <View
                      style={[
                        styles.vsBadge,
                        {
                          backgroundColor: theme.surfaceSecondary,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.vsText, { color: theme.text }]}>
                        vs
                      </Text>
                    </View>
                    <View
                      style={[styles.vsLine, { backgroundColor: theme.border }]}
                    />
                  </View>
                  <View style={styles.playerVsSide}>
                    <PlayerPanel
                      player={homePlayer}
                      teamColor={homeColor}
                      theme={theme}
                      sport={model.sport}
                    />
                  </View>
                </View>
              )}

              {/* Footer */}
              <View
                style={[styles.footer, { borderTopColor: theme.border }]}
              >
                <Text
                  style={[styles.footerLeft, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {footerLeft}
                </Text>
                <Text style={[styles.footerBrand, { color: theme.text }]}>
                  SportsHeart{" "}
                  <Ionicons
                    name="heart"
                    size={10}
                    color={colors?.primary || "#e11d48"}
                  />
                </Text>
              </View>
            </View>
          </ViewShot>

          {/* ── Mode toggle ── */}
          <View style={styles.modeToggle}>
            <TouchableOpacity
              onPress={() => setMode("team")}
              activeOpacity={0.85}
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    mode === "team" ? colors?.primary : theme.surfaceSecondary,
                  borderColor: mode === "team" ? colors?.primary : theme.border,
                },
              ]}
            >
              <Ionicons
                name="stats-chart"
                size={14}
                color={mode === "team" ? "#fff" : theme.text}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  { color: mode === "team" ? "#fff" : theme.text },
                ]}
              >
                {model.teamStatsLabel || "Team Stats"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMode("player")}
              activeOpacity={0.85}
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    mode === "player"
                      ? colors?.primary
                      : theme.surfaceSecondary,
                  borderColor:
                    mode === "player" ? colors?.primary : theme.border,
                },
              ]}
            >
              <Ionicons
                name="people"
                size={14}
                color={mode === "player" ? "#fff" : theme.text}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  { color: mode === "player" ? "#fff" : theme.text },
                ]}
              >
                {model.playerModeLabel || "Player vs"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* ── Player pickers ── */}
          {mode === "player" && !model.lockPlayers && (
            <View style={styles.pickers}>
              <PlayerPicker
                label={header.away?.abbr || "Away"}
                players={awayPlayers}
                selectedId={awayPlayerId}
                onSelect={setAwayPlayerId}
                color={awayColor}
                theme={theme}
              />
              <PlayerPicker
                label={header.home?.abbr || "Home"}
                players={homePlayers}
                selectedId={homePlayerId}
                onSelect={setHomePlayerId}
                color={homeColor}
                theme={theme}
              />
            </View>
          )}

          {/* ── Actions ── */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={[
                styles.actionBtn,
                { backgroundColor: colors?.primary || "#e11d48" },
              ]}
              onPress={handleShare}
              disabled={sharing}
              activeOpacity={0.85}
            >
              <Ionicons name="share-outline" size={18} color="#fff" />
              <Text style={styles.actionBtnText}>
                {sharing ? "Sharing…" : "Share"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.actionBtn,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: theme.border,
                },
              ]}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Ionicons name="close" size={18} color={theme.text} />
              <Text style={[styles.actionBtnText, { color: theme.text }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
 * Styles
 * ────────────────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
  },
  scroll: { flex: 1, width: "100%" },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  card: {
    borderRadius: 0,
    overflow: "hidden",
  },

  /* header */
  header: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    overflow: "hidden",
  },
  leagueText: {
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
  },
  teamsRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  teamBlock: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  teamLogoScoreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  teamLogo: { width: 40, height: 40 },
  // NHL crests are wide, so give them a little more room than the other sports.
  teamLogoNhl: { width: 40, height: 40, transform: [{ scale: 1.7 }] },
  teamLogoFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  teamLogoFallbackText: { fontSize: 14, fontWeight: "800" },
  teamScore: { fontSize: 26, fontWeight: "800", lineHeight: 30 },
  teamName: {
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 8,
    lineHeight: 14,
  },
  teamRecord: { fontSize: 9, fontWeight: "500" },
  statusCol: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  statusMain: { fontSize: 14, fontWeight: "800", textAlign: "center" },
  statusSub: {
    fontSize: 10,
    textAlign: "center",
    marginTop: 2,
    lineHeight: 13,
  },
  statusDate: {
    fontSize: 9,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 3,
  },
  accentBar: { flexDirection: "row", height: 3 },

  /* body */
  body: { paddingHorizontal: 12, paddingVertical: 12 },

  /* linescore */
  lsWrap: { flexDirection: "row", marginBottom: 12 },
  lsLabelCol: { width: 40 },
  lsCell: {
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "transparent",
  },
  lsAbbr: { fontSize: 10, fontWeight: "800" },
  lsRow: { flexDirection: "row" },
  lsPeriod: { fontSize: 9, fontWeight: "700" },
  lsVal: { fontSize: 11, fontWeight: "700" },
  lsTotals: { borderLeftWidth: 1 },
  lsTotalsRow: {
    flexDirection: "row",
    height: 26,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "transparent",
  },
  lsTotalCell: { width: 24, alignItems: "center" },

  /* stat rows */
  statRows: { gap: 8 },
  statRow: { flexDirection: "row", alignItems: "center" },
  statVal: { width: 46, fontSize: 12, fontWeight: "700" },
  statMid: { flex: 1, marginHorizontal: 8, alignItems: "center" },
  statBarTrack: {
    flexDirection: "row",
    height: 5,
    borderRadius: 3,
    overflow: "hidden",
    width: "100%",
  },
  statBarDivider: {
    width: 3,
    height: "100%",
  },
  statLabel: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    marginTop: 3,
  },

  /* player vs */
  playerVsRow: {
    flexDirection: "row",
    alignItems: "stretch",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  playerVsSide: {
    flex: 1,
    minWidth: 0,
  },
  playerPanel: {
    paddingVertical: 4,
    alignItems: "center",
  },
  playerHeadshotWrap: {
    position: "relative",
  },
  playerHeadshot: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    backgroundColor: "rgba(128,128,128,0.1)",
  },
  positionBadge: {
    position: "absolute",
    right: -4,
    bottom: -2,
    minWidth: 20,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  positionBadgeText: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  playerInitials: { fontSize: 16, fontWeight: "800" },
  playerName: {
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 7,
  },
  playerTeamRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 3,
  },
  playerTeamLogo: { width: 14, height: 14 },
  playerTeamLogoNhl: { width: 14, height: 14, transform: [{ scale: 1.7 }] },
  playerTeamName: { fontSize: 10, fontWeight: "600", flexShrink: 1 },
  playerStatsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    width: "100%",
  },
  playerStatCell: {
    width: "33.333%",
    alignItems: "center",
    paddingVertical: 5,
  },
  playerStatVal: { fontSize: 13, fontWeight: "800" },
  playerStatLbl: {
    fontSize: 7,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    marginTop: 1,
  },
  vsDivider: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 6,
  },
  vsLine: { flex: 1, width: StyleSheet.hairlineWidth },
  vsBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 8,
  },
  vsText: { fontSize: 10, fontWeight: "800", fontStyle: "italic" },

  /* footer */
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  footerLeft: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  footerBrand: { fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },

  /* controls */
  modeToggle: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
    width: "100%",
    maxWidth: 540,
  },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  modeBtnText: { fontSize: 12, fontWeight: "700" },
  pickers: { width: "100%", maxWidth: 540, marginTop: 12, gap: 8 },
  pickerBlock: { gap: 4 },
  pickerLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  pickerScroll: { gap: 8, paddingVertical: 2 },
  pickerChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 150,
  },
  pickerChipText: { fontSize: 11, fontWeight: "700" },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    width: "100%",
    maxWidth: 540,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  actionBtnText: { fontSize: 14, fontWeight: "700", color: "#fff" },
});

export default GameShareCardModal;
