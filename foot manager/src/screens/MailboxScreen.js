import React, { useState, useMemo, useEffect, useRef } from "react";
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
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";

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
};

const MailboxScreen = ({ navigation, route }) => {
  const { state, dispatch } = useGame();
  const [selectedMail, setSelectedMail] = useState(null);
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
    setSelectedMail(mail);
    if (!mail.read) dispatch({ type: gameActions.MARK_MAIL_READ, payload: mail.id });
  }, [initialMailId, mailbox, dispatch]);

  const handleOpenMail = (mail) => {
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
        ]}
        onPress={() => handleOpenMail(mail)}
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
          <Text style={styles.mailPreview} numberOfLines={2}>
            {mail.body}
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

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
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

      {/* Mail list */}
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

      {/* Mail Detail Modal */}
      <Modal
        visible={!!selectedMail}
        transparent
        animationType="fade"
        onRequestClose={handleCloseMail}
      >
        <Pressable style={styles.modalOverlay} onPress={handleCloseMail}>
          <Pressable
            style={styles.modalContainer}
            onPress={(e) => e.stopPropagation()}
          >
            {selectedMail && (
              <>
                {/* Close */}
                <TouchableOpacity style={styles.modalClose} onPress={handleCloseMail}>
                  <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                </TouchableOpacity>

                {/* Icon */}
                <View style={styles.modalIconWrap}>
                  {(() => {
                    const typeInfo = MAIL_TYPE_ICONS[selectedMail.type] || MAIL_TYPE_ICONS.general;
                    return (
                      <View style={[styles.modalIcon, { backgroundColor: typeInfo.color + "22" }]}>
                        <Ionicons name={typeInfo.icon} size={28} color={typeInfo.color} />
                      </View>
                    );
                  })()}
                </View>

                {/* Subject */}
                <Text style={styles.modalSubject}>{selectedMail.subject}</Text>
                <Text style={styles.modalTime}>
                  Season {selectedMail.season || "?"}, Week {selectedMail.week || "?"}
                </Text>

                {/* Body */}
                <ScrollView style={styles.modalBodyScroll}>
                  <Text style={styles.modalBody}>{selectedMail.body}</Text>
                </ScrollView>

                {/* Actions */}
                {selectedMail.actions && selectedMail.actions.length > 0 && (
                  <View style={styles.modalActions}>
                    {selectedMail.actions.map((action, i) => (
                      <TouchableOpacity
                        key={i}
                        style={[
                          styles.modalActionBtn,
                          action.primary && styles.modalActionBtnPrimary,
                        ]}
                        onPress={() => handleAction(action)}
                      >
                        <Text
                          style={[
                            styles.modalActionText,
                            action.primary && styles.modalActionTextPrimary,
                          ]}
                        >
                          {action.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* Reply choices for must-read mail */}
                {liveMail?.answered ? (
                  <View style={styles.answeredBox}>
                    <Ionicons name="checkmark-circle" size={15} color={theme.colors.accent} />
                    <Text style={styles.answeredText}>You replied: {liveMail.answered}</Text>
                  </View>
                ) : canAnswer ? (
                  <View style={styles.modalActions}>
                    {(liveMail.choices || []).map((choice, i) => (
                      <TouchableOpacity
                        key={i}
                        testID={`mail-reply-${i}`}
                        style={[styles.modalActionBtn, choice.primary && styles.modalActionBtnPrimary]}
                        onPress={() => answer(liveMail, choice)}
                      >
                        <Text style={[styles.modalActionText, choice.primary && styles.modalActionTextPrimary]}>
                          {choice.label}
                        </Text>
                        {choice.hint ? <Text style={styles.choiceHint}>{choice.hint}</Text> : null}
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 60,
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
  choiceHint: { fontSize: 10.5, fontWeight: "500", color: theme.colors.textTertiary, marginTop: 3 },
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
    textAlign: "center",
    marginBottom: 4,
  },
  modalTime: {
    fontSize: 12,
    color: theme.colors.textTertiary,
    textAlign: "center",
    marginBottom: 16,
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