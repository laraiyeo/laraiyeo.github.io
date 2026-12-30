import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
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
  ScrollView,
  Alert,
  Animated,
  Easing,
  PanResponder,
  Platform,
  Dimensions,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle, choiceBlocks } from "../utils/money";
import { choiceCost } from "../utils/letters";
import { usualWeek, debt } from "../utils/finance";
import { reportForMail, analyseReport, playerForMail, LINE_LABEL, dataForMail, mailPreview } from "../utils/mailReport";
import { getBoardObjective } from "../utils/weekFlow";
import DealMail, { isDealMail } from "../components/play/PcDeals";
import { MailDataView, MailTypeContext, MAIL_DATA_KINDS } from "../components/MailDetail";
import ModalSides from "../components/ModalSides";

const NATIVE_DRIVER = Platform.OS !== "web";
const PLAYER_MAIL_TYPES = new Set(["transfer", "loan", "injury", "suspension"]);

const MAIL_TYPE_ICONS = {  suspension: { icon: "card-outline", color: "#FF3B30" },
  totw: { icon: "star-outline", color: "#FFD700" },
  transfer: { icon: "swap-horizontal-outline", color: "#5E98F7" },
  loan: { icon: "arrow-forward-outline", color: "#AF52DE" },
  academy: { icon: "school-outline", color: "#FF9500" },
  general: { icon: "mail-outline", color: "#8E8E93" },
  finance: { icon: "wallet-outline", color: "#34C759" },
  injury: { icon: "medkit-outline", color: "#FF9500" },
  welcome: { icon: "hand-right-outline", color: "#34C759" },
  match: { icon: "football-outline", color: "#34C759" },
  training: { icon: "barbell-outline", color: "#FF9500" },
  objective: { icon: "flag-outline", color: "#FFD700" },
  award: { icon: "trophy-outline", color: "#FFD700" },
  board: { icon: "briefcase-outline", color: "#5E98F7" },
  cup: { icon: "trophy-outline", color: "#FFB020" },
  dynamics: { icon: "people-outline", color: "#34C759" },
  staff: { icon: "people-circle-outline", color: "#5E98F7" },
  sponsor: { icon: "pricetag-outline", color: "#34C759" },
  fans: { icon: "megaphone-outline", color: "#FF9500" },
};

/**
 * Bottom sheet that slides up over a dimmed backdrop. Close by tapping the
 * backdrop, the close button, Android back, or dragging the grab bar down.
 * Uses the JS driver on web, where the native driver is unavailable.
 */
export function MailSheet({ visible, onClose, header, footer, children }) {
  const height = Dimensions.get("window").height;
  const insets = useSafeAreaInsets();
  // In pixels, below the status bar / notch (the modal is statusBarTranslucent,
  // so a percentage would reach under it), and the reply area gets at most
  // ~45% so a long header plus many choices can't push it out of the sheet.
  const sheetMax = Math.max(320, Math.min(height * 0.92, height - (insets.top || 0) - 12));
  const footerMax = Math.round(sheetMax * 0.48);
  const translateY = useRef(new Animated.Value(height)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  useEffect(() => {
    if (!visible) return;
    closing.current = false;
    translateY.setValue(height);
    fade.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, damping: 24, stiffness: 230, mass: 0.9, useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: NATIVE_DRIVER }),
    ]).start();
  }, [visible]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    Animated.parallel([
      Animated.timing(translateY, { toValue: height, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: NATIVE_DRIVER }),
    ]).start(() => onClose());
  }, [onClose, height]);
  const closeRef = useRef(close);
  closeRef.current = close;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 0.9) closeRef.current();
        else Animated.spring(translateY, { toValue: 0, bounciness: 4, useNativeDriver: NATIVE_DRIVER }).start();
      },
      onPanResponderTerminate: () =>
        Animated.spring(translateY, { toValue: 0, bounciness: 4, useNativeDriver: NATIVE_DRIVER }).start(),
    }),
  ).current;

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} transparent animationType="none" onRequestClose={close} statusBarTranslucent><ModalSides>
      <View style={styles.sheetRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.sheetBackdrop, { opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} testID="mail-sheet-backdrop" />
        </Animated.View>
        <Animated.View style={[styles.sheet, { maxHeight: sheetMax, paddingBottom: Math.max(insets.bottom || 0, Platform.OS === "ios" ? 28 : 14), transform: [{ translateY }] }]} testID="mail-sheet">
          <View {...pan.panHandlers} style={styles.sheetGrab}>
            <View style={styles.sheetHandle} />
            {header}
          </View>
          <TouchableOpacity style={styles.modalClose} onPress={close} testID="mail-sheet-close">
            <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.sheetFooter, { maxHeight: footerMax }]} testID="mail-sheet-footer">
              <ScrollView style={styles.footerScroll} bounces={false} nestedScrollEnabled showsVerticalScrollIndicator={false}>
                {footer}
              </ScrollView>
            </View>
          ) : null}
        </Animated.View>
      </View>
    </ModalSides></Modal>
  );
}

const Section = ({ title, icon, children, tone }) => (
  <View style={styles.ctxCard}>
    <View style={styles.ctxHeadRow}>
      {icon ? <Ionicons name={icon} size={13} color={tone || theme.colors.textTertiary} /> : null}
      <Text style={[styles.ctxHead, tone && { color: tone }]}>{title}</Text>
    </View>
    {children}
  </View>
);

const RatingChip = ({ r }) => (
  <View style={[styles.ratingChip, { backgroundColor: theme.getRatingColor(r) + "26", borderColor: theme.getRatingColor(r) }]}>
    <Text style={[styles.ratingChipText, { color: theme.getRatingColor(r) }]}>{Number(r).toFixed(1)}</Text>
  </View>
);

const PlayerRow = ({ p, rank }) => (
  <View style={styles.perfRow}>
    {rank != null ? <Text style={styles.perfRank}>{rank}</Text> : null}
    <View style={[styles.posPill, { backgroundColor: theme.getPositionColor(p.p) + "33" }]}>
      <Text style={[styles.posPillText, { color: theme.getPositionColor(p.p) }]}>{p.p}</Text>
    </View>
    <Text style={styles.perfName} numberOfLines={1}>{p.n}</Text>
    <RatingChip r={p.r} />
  </View>
);

const STAT_LABEL = { pos: "Possession", sh: "Shots", sot: "On target", xg: "xG", pa: "Passes", tk: "Tackles" };

/** Match report: score, the numbers, who stood out and what to work on. */
export function MatchContext({ rep, state }) {
  const me = state.teams?.find((t) => t.id === state.playerTeam);
  const opp = state.teams?.find((t) => t.id === rep.opp);
  const [mine, theirs] = rep.s || [0, 0];
  const tone = mine > theirs ? theme.colors.win : mine === theirs ? theme.colors.draw : theme.colors.loss;
  const a = analyseReport(rep);
  const left = rep.h ? me?.name : opp?.name;
  const right = rep.h ? opp?.name : me?.name;
  const lScore = rep.h ? mine : theirs;
  const rScore = rep.h ? theirs : mine;
  return (
    <View testID="mail-ctx-match">
      <View style={[styles.scoreCard, { borderColor: tone }]}>
        <Text style={styles.scoreTeam} numberOfLines={2}>{left || "Home"}</Text>
        <View style={{ alignItems: "center" }}>
          <Text style={[styles.scoreText, { color: tone }]}>{lScore} – {rScore}</Text>
          <Text style={styles.scoreSub}>{mine > theirs ? "WIN" : mine === theirs ? "DRAW" : "LOSS"} · {rep.n ? "NEUTRAL" : rep.h ? "HOME" : "AWAY"}</Text>
        </View>
        <Text style={[styles.scoreTeam, { textAlign: "right" }]} numberOfLines={2}>{right || "Away"}</Text>
      </View>
      {rep.g?.length ? (
        <View style={styles.scorersRow}>
          <Ionicons name="football-outline" size={12} color={theme.colors.textTertiary} />
          <Text style={styles.scorersText}>{rep.g.map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(", ")}</Text>
        </View>
      ) : null}

      {Object.keys(rep.st || {}).length ? (
        <Section title="THE NUMBERS" icon="stats-chart-outline">
          <View style={styles.statLegend}>
            <Text style={[styles.statLegendText, { color: theme.colors.accent }]}>{me?.shortName || me?.name || "You"}</Text>
            <Text style={styles.statLegendText}>{opp?.shortName || opp?.name || "Them"}</Text>
          </View>
          {Object.entries(rep.st).map(([k, [m, t]]) => {
            const total = m + t || 1;
            return (
              <View key={k} style={styles.statRow}>
                <Text style={[styles.statVal, m > t && styles.statValWin]}>{k === "pos" ? `${Math.round(m)}%` : m}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.statLabel}>{STAT_LABEL[k] || k}</Text>
                  <View style={styles.statBar}>
                    <View style={{ flex: m / total, backgroundColor: theme.colors.accent, borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }} />
                    <View style={{ flex: t / total, backgroundColor: theme.colors.surfaceTertiary, borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
                  </View>
                </View>
                <Text style={[styles.statVal, { textAlign: "right" }, t > m && styles.statValLose]}>{k === "pos" ? `${Math.round(t)}%` : t}</Text>
              </View>
            );
          })}
        </Section>
      ) : null}

      {rep.top?.length ? (
        <Section title={rep.top.length > 1 ? "STRONGEST PLAYERS" : "STRONGEST PLAYER"} icon="star" tone={theme.colors.gold}>
          {rep.top.map((p, i) => <PlayerRow key={p.id ?? i} p={p} rank={i + 1} />)}
        </Section>
      ) : null}

      {(a.weakLine || a.notes.length || rep.low?.length) ? (
        <Section title="WHAT COULD BE BETTER" icon="construct-outline" tone={theme.colors.warning}>
          {Object.keys(rep.lines || {}).length ? (
            <View style={styles.lineGrid}>
              {["GK", "DEF", "MID", "FWD"].filter((l) => rep.lines[l] != null).map((l) => {
                const weak = l === a.weakLine;
                return (
                  <View key={l} style={[styles.lineCell, weak && styles.lineCellWeak]}>
                    <Text style={[styles.lineLabel, weak && { color: theme.colors.warning }]}>{LINE_LABEL[l]}</Text>
                    <Text style={[styles.lineVal, { color: theme.getRatingColor(rep.lines[l]) }]}>{rep.lines[l].toFixed(1)}</Text>
                    {weak ? <Text style={styles.lineWeakTag}>TO WORK ON</Text> : null}
                  </View>
                );
              })}
            </View>
          ) : null}
          {a.notes.length ? (
            <View style={styles.noteChips}>
              {a.notes.map((n) => (
                <View key={n} style={styles.noteChip}><Text style={styles.noteChipText}>{n}</Text></View>
              ))}
            </View>
          ) : null}
          {rep.low?.length ? (
            <View style={{ marginTop: 6 }}>
              <Text style={styles.subHead}>Quietest on the day</Text>
              {rep.low.map((p, i) => <PlayerRow key={p.id ?? i} p={p} />)}
            </View>
          ) : null}
        </Section>
      ) : null}

      {a.tip ? (
        <View style={styles.tipBox} testID="mail-ctx-tip">
          <Ionicons name="bulb-outline" size={15} color={theme.colors.gold} />
          <Text style={styles.tipText}>{a.tip}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The player a transfer / loan / injury / suspension mail is about. */
export function PlayerContext({ hit, state, onOpen }) {
  const { player: p, team } = hit;
  const mine = team?.id === state.playerTeam;
  const posColor = theme.getPositionColor(p.position);
  const facts = [
    ["Age", `${p.age}`],
    ["Value", formatMoney(p.value || 0)],
    ["Wage", `${formatMoney(p.wage || 0)}/wk`],
    ["Contract", `${p.contract || 1} yr`],
  ];
  if (p.isLoan) facts.push(["Loan fee", formatMoney(p.loanFee || 0)]);
  if (p.injured) facts.push(["Injury", `${p.injuryType || "Injured"} · ${p.injured} match${p.injured === 1 ? "" : "es"}`]);
  if (p.suspended) facts.push(["Suspended", `${p.suspended} match${p.suspended === 1 ? "" : "es"}`]);
  return (
    <Section title="PLAYER" icon="person-outline">
      <TouchableOpacity style={styles.pcHead} onPress={onOpen} activeOpacity={0.75} testID="mail-ctx-player">
        <PlayerFace name={p.name} playerId={p.id} size={48} color={posColor + "22"} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.pcName} numberOfLines={1}>{p.name}</Text>
          <Text style={styles.pcSub} numberOfLines={1}>
            {p.position} · {mine ? "Your squad" : team?.name || "Free agent"}
          </Text>
        </View>
        <View style={[styles.pcOvr, { borderColor: theme.getOverallColor(p.overall) }]}>
          <Text style={[styles.pcOvrText, { color: theme.getOverallColor(p.overall) }]}>{p.overall}</Text>
          <Text style={styles.pcOvrLabel}>OVR</Text>
        </View>
      </TouchableOpacity>
      <View style={styles.factGrid}>
        {facts.map(([l, v]) => (
          <View key={l} style={styles.factCell}>
            <Text style={styles.factLabel}>{l}</Text>
            <Text style={styles.factVal} numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

/** Where the money stands: balance, a usual week, and what is owed. */
export function FinanceContext({ state }) {
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const u = usualWeek(state);
  const owed = debt(state);
  const lines = u.lines.slice(0, 5);
  const max = Math.max(1, ...lines.map((l) => Math.abs(l.amount)));
  return (
    <Section title="THE BOOKS" icon="wallet-outline" tone={theme.colors.success}>
      <View style={styles.factGrid}>
        <View style={styles.factCell}><Text style={styles.factLabel}>Balance</Text><Text style={[styles.factVal, fundsStyle(team?.budget)]}>{formatMoney(team?.budget || 0)}</Text></View>
        <View style={styles.factCell}><Text style={styles.factLabel}>Usual week</Text>{u.lines.length ? <Text style={[styles.factVal, { color: u.net >= 0 ? theme.colors.win : theme.colors.loss }]}>{u.net >= 0 ? "+" : ""}{formatMoney(u.net)}</Text> : <Text style={styles.factVal}>No data yet</Text>}</View>
        <View style={styles.factCell}><Text style={styles.factLabel}>In / out</Text><Text style={styles.factVal}>{u.lines.length ? `${formatMoney(u.in)} / ${formatMoney(Math.abs(u.out))}` : "—"}</Text></View>
        <View style={styles.factCell}><Text style={styles.factLabel}>Owed to bank</Text><Text style={styles.factVal}>{owed ? formatMoney(owed) : "Nothing"}</Text></View>
      </View>
      {lines.map((l) => (
        <View key={l.label} style={styles.finRow}>
          <Text style={styles.finLabel} numberOfLines={1}>{l.label}</Text>
          <View style={styles.finBarBg}>
            <View style={{ width: `${(Math.abs(l.amount) / max) * 100}%`, height: "100%", borderRadius: 3, backgroundColor: l.amount >= 0 ? theme.colors.win : theme.colors.loss }} />
          </View>
          <Text style={[styles.finVal, { color: l.amount >= 0 ? theme.colors.win : theme.colors.loss }]}>{l.amount >= 0 ? "+" : ""}{formatMoney(l.amount)}</Text>
        </View>
      ))}
    </Section>
  );
}

/** Board letters: where the manager stands with them. */
export function BoardContext({ state }) {
  const trust = Math.round(state.managerTrust ?? 65);
  const c = trust >= 60 ? theme.colors.win : trust >= 35 ? theme.colors.draw : theme.colors.loss;
  let obj = null;
  try {
    obj = getBoardObjective(state);
  } catch (e) {
    obj = null;
  }
  const objTone = !obj ? null : obj.status === "on_track" ? theme.colors.win : obj.status === "behind" ? theme.colors.draw : obj.status === "failing" ? theme.colors.loss : theme.colors.textSecondary;
  return (
    <Section title="BOARD CONFIDENCE" icon="briefcase-outline">
      <View style={styles.trustRow}>
        <View style={styles.finBarBg}>
          <View style={{ width: `${Math.max(0, Math.min(100, trust))}%`, height: "100%", borderRadius: 3, backgroundColor: c }} />
        </View>
        <Text style={[styles.finVal, { color: c }]}>{trust}%</Text>
      </View>
      {obj ? (
        <View style={styles.factGrid}>
          <View style={styles.factCell}>
            <Text style={styles.factLabel}>Board expects</Text>
            <Text style={styles.factVal} numberOfLines={2}>{obj.label}</Text>
          </View>
          <View style={styles.factCell}>
            <Text style={styles.factLabel}>League position</Text>
            <Text style={[styles.factVal, { color: objTone }]}>
              {obj.pos > 0 ? `${obj.pos}${["th", "st", "nd", "rd"][(obj.pos % 100 > 10 && obj.pos % 100 < 14) || obj.pos % 10 > 3 ? 0 : obj.pos % 10]}` : "—"}
              {obj.status === "on_track" ? " · on track" : obj.status === "behind" ? " · behind" : obj.status === "failing" ? " · failing" : ""}
            </Text>
          </View>
        </View>
      ) : null}
    </Section>
  );
}

/**
 * The open mail docked beside the list (split screen: a phone on its side, a
 * tablet) — the same header, body and reply area as the bottom sheet.
 */
function MailPane({ header, footer, children, onClose }) {
  return (
    <View style={styles.pane} testID="mail-pane">
      <View style={styles.paneHead}>
        <View style={{ flex: 1 }}>{header}</View>
        <TouchableOpacity style={styles.paneClose} onPress={onClose} testID="mail-pane-close">
          <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.sheetScrollContent, { paddingTop: 4 }]} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.sheetFooter, styles.paneFooter]} testID="mail-pane-footer">
          <ScrollView style={styles.footerScroll} bounces={false} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {footer}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const MailboxScreen = ({ navigation, route }) => {
  const { headerTop, split } = useScreenSize(); // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [selectedMail, setSelectedMail] = useState(null);
  // The prose of a mail with a visual card stays folded away until asked for
  const [showText, setShowText] = useState(false);
  const mailbox = state.mailbox || [];
  const initialMailId = route?.params?.mailId;

  const unreadCount = mailbox.filter((m) => !m.read).length;
  const pending = useMemo(
    () => mailbox.filter((m) => m.requiresReply && !m.answered && m.season === state.currentSeason),
    [mailbox, state.currentSeason],
  );

  // Deep-link from the Continue dock into the mail that is blocking the week
  const openedRef = useRef(null);
  useEffect(() => {
    if (!initialMailId || openedRef.current === initialMailId) return;
    const mail = mailbox.find((m) => m.id === initialMailId);
    if (!mail) return;
    openedRef.current = initialMailId;
    setShowText(false);
    setSelectedMail(mail);
    if (!mail.read) dispatch({ type: gameActions.MARK_MAIL_READ, payload: mail.id });
  }, [initialMailId, mailbox, dispatch]);

  const handleOpenMail = (mail) => {
    setShowText(false);
    setSelectedMail(mail);
    if (!mail.read) {
      dispatch({ type: gameActions.MARK_MAIL_READ, payload: mail.id });
    }
  };

  const handleCloseMail = () => {
    setSelectedMail(null);
  };

  const handleReadAll = () => {
    const doIt = () => dispatch({ type: gameActions.MARK_ALL_MAIL_READ });
    if (unreadCount === 0) return;
    if (pending.length && pending.some((m) => !m.read)) {
      if (typeof window === "undefined") {
        Alert.alert(
          "Mark all as read?",
          "Messages that need a reply stay in your inbox until you answer them.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Mark all read", onPress: doIt },
          ],
        );
      } else {
        doIt();
      }
      return;
    }
    doIt();
  };

  const answer = (mail, choice) => {
    dispatch({ type: gameActions.ANSWER_MAIL, payload: { id: mail.id, answer: choice.label } });
    setSelectedMail({ ...mail, read: true, answered: choice.label });
    if (choice.dispatch) dispatch(choice.dispatch);
  };

  // Keep the open message in sync with the store (read/answered flags)
  const liveMail = selectedMail ? mailbox.find((m) => m.id === selectedMail.id) || selectedMail : null;
  const canAnswer = !!(liveMail && liveMail.requiresReply && !liveMail.answered);

  const handleAction = (action) => {
    if (action?.navigate) {
      setSelectedMail(null);
      navigation.navigate(action.navigate, action.params || {});
    } else if (action?.dismiss) {
      setSelectedMail(null);
    }
  };

  const renderMailItem = ({ item: mail }) => {
    const typeInfo = MAIL_TYPE_ICONS[mail.type] || MAIL_TYPE_ICONS.general;
    const needsReply = mail.requiresReply && !mail.answered;
    return (
      <TouchableOpacity
        style={[
          styles.mailItem,
          !mail.read && styles.mailItemUnread,
          needsReply && styles.mailItemMustRead,
          split && selectedMail?.id === mail.id && styles.mailItemOpen,
        ]}
        onPress={() => handleOpenMail(mail)}
        testID={`mail-row-${mail.id}`}
        activeOpacity={0.7}
      >
        <View style={[styles.mailIcon, { backgroundColor: typeInfo.color + "22" }]}>
          <Ionicons name={typeInfo.icon} size={20} color={typeInfo.color} />
          {!mail.read && <View style={styles.unreadDot} />}
        </View>
        <View style={styles.mailContent}>
          <View style={styles.mailSubjectRow}>
            <Text
              style={[styles.mailSubject, !mail.read && styles.mailSubjectUnread]}
              numberOfLines={1}
            >
              {mail.subject}
            </Text>
            {needsReply && (
              <View style={styles.replyPill}>
                <Text style={styles.replyPillText}>REPLY</Text>
              </View>
            )}
            {mail.answered && <Ionicons name="checkmark-done" size={13} color={theme.colors.accent} />}
          </View>
          <Text style={styles.mailPreview} numberOfLines={1}>
            {mailPreview(mail)}
          </Text>
          <Text style={styles.mailTime}>
            S{mail.season || "?"}, W{mail.week || "?"}
            {mail.answered ? ` · You: ${mail.answered}` : ""}
          </Text>
        </View>
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.colors.textTertiary}
        />
      </TouchableOpacity>
    );
  };

  // What an open mail shows: in the bottom sheet, or docked beside the list (split screen)
  const mailHeader = (
          selectedMail ? (
            <View style={styles.sheetHeader}>
              {(() => {
                const typeInfo = MAIL_TYPE_ICONS[selectedMail.type] || MAIL_TYPE_ICONS.general;
                return (
                  <View style={[styles.sheetIcon, { backgroundColor: typeInfo.color + "22" }]}>
                    <Ionicons name={typeInfo.icon} size={22} color={typeInfo.color} />
                  </View>
                );
              })()}
              <View style={{ flex: 1, paddingRight: 36 }}>
                <Text style={styles.modalSubject} numberOfLines={2}>{selectedMail.subject}</Text>
                <Text style={styles.modalTime}>
                  {selectedMail.sender ? `From ${selectedMail.sender} · ` : ""}Season {selectedMail.season || "?"}, Week {selectedMail.week || "?"}
                </Text>
              </View>
            </View>
          ) : null
  );
  const mailFooter = (
          liveMail && (liveMail.actions?.length || liveMail.answered || canAnswer || liveMail.link?.screen) ? (
            <View>
              {/* Actions */}
              {liveMail.actions && liveMail.actions.length > 0 && (
                <View style={styles.modalActions}>
                  {liveMail.actions.map((action, i) => (
                    <TouchableOpacity
                      key={i}
                      style={[styles.modalActionBtn, action.primary && styles.modalActionBtnPrimary]}
                      onPress={() => handleAction(action)}
                    >
                      <Text style={[styles.modalActionText, action.primary && styles.modalActionTextPrimary]}>
                        {action.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* Reply choices for must-read mail */}
              {liveMail.answered ? (
                <View>
                  <View style={styles.answeredBox}>
                    <Ionicons name="checkmark-circle" size={15} color={theme.colors.accent} />
                    <Text style={styles.answeredText}>You replied: {liveMail.answered}</Text>
                  </View>
                  {liveMail.outcome?.length ? (
                    <View style={styles.outcomeBox} testID="mail-outcome">
                      <Text style={styles.outcomeHead}>WHAT HAPPENED</Text>
                      <View style={styles.outcomeChips}>
                        {liveMail.outcome.map((o, i) => (
                          <View key={i} style={styles.outcomeChip}>
                            <Text style={styles.outcomeText}>{o}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : canAnswer ? (
                <View style={styles.modalActions}>
                  <Text style={styles.pickNote}>Pick one: it can't be taken back.</Text>
                  {(() => {
                    // Replies that cost money the club doesn't have stay shut (money.js)
                    const blocks = choiceBlocks(state, liveMail.choices || [], (c) => choiceCost(state, c));
                    return (liveMail.choices || []).map((choice, i) => (
                      <TouchableOpacity
                        key={i}
                        testID={`mail-reply-${i}`}
                        disabled={!!blocks[i]}
                        style={[styles.modalActionBtn, choice.primary && !blocks[i] && styles.modalActionBtnPrimary, blocks[i] && { opacity: 0.5 }]}
                        onPress={() => answer(liveMail, choice)}
                      >
                        <Text style={[styles.modalActionText, choice.primary && !blocks[i] && styles.modalActionTextPrimary]}>
                          {choice.label}
                        </Text>
                        {choice.hint ? <Text style={[styles.choiceHint, choice.primary && !blocks[i] && styles.choiceHintPrimary]}>{choice.hint}</Text> : null}
                        {blocks[i] ? (
                          <Text style={[styles.choiceHint, { color: theme.colors.error }]} testID={`mail-reply-${i}-blocked`}>
                            {blocks[i]}
                          </Text>
                        ) : null}
                      </TouchableOpacity>
                    ));
                  })()}
                </View>
              ) : null}
              {liveMail.link?.screen ? (
                <TouchableOpacity style={styles.linkBtn} onPress={() => handleAction({ navigate: liveMail.link.screen, params: liveMail.link.params })} testID="mail-link">
                  <Ionicons name="open-outline" size={14} color={theme.colors.accent} />
                  <Text style={styles.linkText}>Go to {({ Office: "the Club Office", Clubhouse: "the Clubhouse", Stadium: "the ground", Sponsors: "Sponsors", Academy: "the Academy" })[liveMail.link.screen] || liveMail.link.screen}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null
  );
  const mailBody = liveMail ? (
          (() => {
            const nav = (screen, params) => handleAction({ navigate: screen, params: params || {} });
            // The visual card for this mail, if it has one: the match report, or
            // the structured payload (or one rebuilt from the save for old mail)
            let rich = null;
            if (liveMail.type === "match") {
              const rep = reportForMail(liveMail, state);
              // A home game's gate rides along in its match report (one mail per match)
              const gate = liveMail.gate ? <MailDataView data={{ ...liveMail.gate, kind: "gate" }} state={state} dispatch={dispatch} nav={nav} mail={liveMail} /> : null;
              rich = rep || gate ? (
                <>
                  {rep ? <MatchContext rep={rep} state={state} /> : null}
                  {gate}
                </>
              ) : null;
            } else {
              const data = dataForMail(liveMail, state);
              if (data && MAIL_DATA_KINDS.has(data.kind)) {
                rich = (
                  <>
                    <MailDataView data={data} state={state} dispatch={dispatch} nav={nav} mail={liveMail} />
                    {liveMail.type === "board" ? <BoardContext state={state} /> : null}
                  </>
                );
              }
            }
            // A question that needs an answer always shows its text
            // (a draw invitation shows its own text in the invitation card)
            const textFirst = (!rich && liveMail.draw?.status !== "pending") || (liveMail.requiresReply && !liveMail.answered);
            // A mail whose card carries the detail (players, tournaments) leads with its short summary
            const short = rich && liveMail.summary ? liveMail.summary : null;
            return (
              <>
                {textFirst || short ? <Text style={styles.modalBody}>{short || liveMail.body}</Text> : null}
                {rich || <MailContextFallback mail={liveMail} state={state} nav={nav} dispatch={dispatch} onPlayer={(hit) => handleAction({ navigate: "PlayerDetail", params: { player: hit.player, team: hit.team } })} />}
                {(!textFirst || short) && liveMail.body ? (
                  <View>
                    <TouchableOpacity style={styles.detailsBtn} onPress={() => setShowText((v) => !v)} activeOpacity={0.75} testID="mail-details-toggle">
                      <Ionicons name="document-text-outline" size={13} color={theme.colors.textSecondary} />
                      <Text style={styles.detailsBtnText}>{showText ? "Hide details" : "Details"}</Text>
                      <Ionicons name={showText ? "chevron-up" : "chevron-down"} size={13} color={theme.colors.textTertiary} />
                    </TouchableOpacity>
                    {showText ? <Text style={[styles.modalBody, styles.detailsText]}>{liveMail.body}</Text> : null}
                  </View>
                ) : null}
              </>
            );
          })()
        ) : null;

  const listEl = (
    <>
      {mailbox.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="mail-open-outline" size={48} color={theme.colors.textTertiary} />
          <Text style={styles.emptyText}>No messages yet</Text>
          <Text style={styles.emptySubtext}>
            You'll receive updates about suspensions, team of the week, transfers, and more.
          </Text>
        </View>
      ) : (
        <FlatList
          data={mailbox}
          renderItem={renderMailItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Mailbox</Text>
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount}</Text>
            </View>
          )}
        </View>
        <TouchableOpacity
          testID="mail-read-all"
          style={[styles.readAllBtn, unreadCount === 0 && { opacity: 0.4 }]}
          onPress={handleReadAll}
          disabled={unreadCount === 0}
        >
          <Ionicons name="checkmark-done" size={15} color={theme.colors.accent} />
          <Text style={styles.readAllText}>Read all</Text>
        </TouchableOpacity>
      </View>

      {pending.length > 0 && (
        <View style={styles.mustReadBanner}>
          <Ionicons name="alert-circle" size={15} color="#FFC94A" />
          <Text style={styles.mustReadText}>
            {pending.length} message{pending.length === 1 ? "" : "s"} need{pending.length === 1 ? "s" : ""} a reply before the week can move on
          </Text>
        </View>
      )}

      {/* Mail list; on a wide screen the open mail sits beside it, like an email app */}
      {split ? (
        <SplitPanes
          testID="mail-split"
          leftFlex={1}
          rightFlex={1.25}
          left={listEl}
          right={
            liveMail ? (
              <MailPane header={mailHeader} footer={mailFooter} onClose={handleCloseMail}>
                {mailBody}
              </MailPane>
            ) : (
              <View style={styles.paneEmpty} testID="mail-pane-empty">
                <Ionicons name="mail-open-outline" size={40} color={theme.colors.textTertiary} />
                <Text style={styles.emptySubtext}>Pick a message to read it here.</Text>
              </View>
            )
          }
        />
      ) : (
        listEl
      )}

      <MailSheet visible={!split && !!selectedMail} onClose={handleCloseMail} header={mailHeader} footer={mailFooter}>
        {mailBody}
      </MailSheet>
    </View>
  );
};

/** Context for mail without a visual card: the player, the books, the board, or live club context. */
function MailContextFallback({ mail: liveMail, state, nav, onPlayer, dispatch }) {
  // A player career has deals of its own: never the club's sponsors, or whoever the text mentions
  if (isDealMail(state, liveMail)) return <DealMail mail={liveMail} state={state} nav={nav} dispatch={dispatch} />;
  if (PLAYER_MAIL_TYPES.has(liveMail.type)) {
    const hit = playerForMail(liveMail, state);
    return hit ? <PlayerContext hit={hit} state={state} onOpen={() => onPlayer(hit)} /> : null;
  }
  if (liveMail.type === "finance") return <FinanceContext state={state} />;
  if (liveMail.type === "board") return <BoardContext state={state} />;
  return <MailTypeContext mail={liveMail} state={state} nav={nav} dispatch={dispatch} />;
}

const styles = trackStyles({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  badge: {
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#fff",
  },
  readAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  readAllText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  mustReadBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "rgba(255,201,74,0.12)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,201,74,0.5)",
  },
  mustReadText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: "#FFC94A" },
  mailSubjectRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  replyPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: "rgba(255,201,74,0.18)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,201,74,0.6)",
  },
  replyPillText: { fontSize: 8.5, fontWeight: "900", letterSpacing: 0.6, color: "#FFC94A" },
  answeredBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.accent,
  },
  answeredText: { fontSize: 12, fontWeight: "700", color: theme.colors.accent },
  senderLine: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary, marginBottom: 8 },
  pickNote: { width: "100%", fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
  outcomeBox: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  outcomeHead: { fontSize: 9, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, marginBottom: 6 },
  outcomeChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  outcomeChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceTertiary },
  outcomeText: { fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.colors.accentSoft },
  linkText: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  detailsBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  detailsBtnText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  detailsText: { marginTop: 8, fontSize: 13, lineHeight: 19 },
  choiceHint: { fontSize: 10.5, fontWeight: "500", color: theme.colors.textTertiary, marginTop: 3 },
  choiceHintPrimary: { color: "rgba(255,255,255,0.82)" }, // (on the red button)
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  mailItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 12,
  },
  mailItemUnread: {
    borderColor: theme.colors.accent + "44",
    borderWidth: 1,
  },
  mailItemMustRead: {
    borderColor: "rgba(255,201,74,0.65)",
    borderWidth: 1,
    backgroundColor: "rgba(255,201,74,0.06)",
  },
  mailIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  unreadDot: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#5E98F7",
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  mailContent: {
    flex: 1,
  },
  mailSubject: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  mailSubjectUnread: {
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  mailPreview: {
    fontSize: 12,
    color: theme.colors.textTertiary,
    marginTop: 2,
    lineHeight: 16,
  },
  mailTime: {
    fontSize: 10,
    color: theme.colors.textTertiary,
    marginTop: 4,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  emptySubtext: {
    fontSize: 13,
    color: theme.colors.textTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
  // Bottom sheet
  sheetRoot: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  sheetBackdrop: { backgroundColor: "rgba(0,0,0,0.62)" },
  sheet: {
    width: "100%",
    maxWidth: 560,
    maxHeight: "90%",
    backgroundColor: theme.colors.secondary,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: theme.colors.cardBorder,
    paddingBottom: Platform.OS === "ios" ? 28 : 14,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  sheetGrab: { paddingTop: 8, paddingHorizontal: 18, paddingBottom: 10 },
  sheetHandle: { alignSelf: "center", width: 42, height: 5, borderRadius: 3, backgroundColor: theme.colors.borderStrong || "rgba(255,255,255,0.25)", marginBottom: 12 },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  sheetScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  // Split screen: the open mail docked beside the list
  pane: { flex: 1, backgroundColor: theme.colors.secondary },
  paneHead: { flexDirection: "row", alignItems: "flex-start", paddingTop: 12, paddingBottom: 8, paddingLeft: 2 },
  paneClose: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary, marginRight: 12 },
  paneFooter: { maxHeight: "48%" },
  paneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  mailItemOpen: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  footerScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  sheetScrollContent: { paddingHorizontal: 18, paddingBottom: 14, gap: 12 },
  sheetFooter: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  // Context panels
  ctxCard: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  ctxHeadRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  ctxHead: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary },
  subHead: { fontSize: 10.5, fontWeight: "800", color: theme.colors.textTertiary, marginBottom: 2 },
  scoreCard: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, backgroundColor: theme.colors.surface },
  scoreTeam: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  scoreText: { fontSize: 30, fontWeight: "900", letterSpacing: 1 },
  scoreSub: { fontSize: 9.5, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, marginTop: 2 },
  scorersRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 4 },
  scorersText: { flex: 1, fontSize: 11.5, color: theme.colors.textSecondary },
  statLegend: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  statLegendText: { fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary },
  statRow: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingVertical: 4 },
  statVal: { width: 40, fontSize: 13, fontWeight: "800", color: theme.colors.textSecondary },
  statValWin: { color: theme.colors.textPrimary },
  statValLose: { color: theme.colors.textPrimary },
  statLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, textAlign: "center", marginBottom: 3 },
  statBar: { flexDirection: "row", height: 6, gap: 2 },
  perfRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  perfRank: { width: 14, fontSize: 12, fontWeight: "900", color: theme.colors.textTertiary, textAlign: "center" },
  perfName: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  posPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, minWidth: 34, alignItems: "center" },
  posPillText: { fontSize: 9.5, fontWeight: "900" },
  ratingChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, minWidth: 40, alignItems: "center" },
  ratingChipText: { fontSize: 12, fontWeight: "900" },
  lineGrid: { flexDirection: "row", gap: 6 },
  lineCell: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  lineCellWeak: { borderColor: theme.colors.warning, backgroundColor: (theme.colors.amberSoft || theme.colors.surfaceSecondary) },
  lineLabel: { fontSize: 9.5, fontWeight: "800", color: theme.colors.textTertiary },
  lineVal: { fontSize: 16, fontWeight: "900", marginTop: 2 },
  lineWeakTag: { fontSize: 7.5, fontWeight: "900", letterSpacing: 0.8, color: theme.colors.warning, marginTop: 2 },
  noteChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  noteChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceTertiary },
  noteChipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
  tipBox: { flexDirection: "row", gap: 8, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: theme.colors.goldSoft || theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.gold },
  tipText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: theme.colors.textPrimary },
  pcHead: { flexDirection: "row", alignItems: "center" },
  pcName: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary },
  pcSub: { fontSize: 11.5, color: theme.colors.textTertiary, marginTop: 2 },
  pcOvr: { width: 46, height: 46, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  pcOvrText: { fontSize: 17, fontWeight: "900" },
  pcOvrLabel: { fontSize: 7.5, fontWeight: "900", color: theme.colors.textTertiary, letterSpacing: 0.6 },
  factGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  factCell: { width: "48%", flexGrow: 1, padding: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  factLabel: { fontSize: 9.5, fontWeight: "800", color: theme.colors.textTertiary },
  factVal: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 2 },
  finRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  finLabel: { width: 96, fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  finBarBg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceSecondary, overflow: "hidden" },
  finVal: { width: 70, textAlign: "right", fontSize: 11.5, fontWeight: "800" },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 10 },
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
    maxHeight: "80%",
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
  modalIconWrap: {
    alignItems: "center",
    marginBottom: 12,
  },
  modalIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSubject: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  modalTime: {
    fontSize: 11.5,
    color: theme.colors.textTertiary,
  },
  modalBodyScroll: {
    maxHeight: 200,
    marginBottom: 16,
  },
  modalBody: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  modalActions: {
    gap: 8,
    marginBottom: 4,
  },
  modalActionBtn: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    backgroundColor: "transparent",
  },
  modalActionBtnPrimary: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  modalActionText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  modalActionTextPrimary: {
    color: "#fff",
  },
});

export default MailboxScreen;