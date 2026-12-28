/**
 * MatchMail.js — the mail a match brought in, on the full-time screen: the
 * report, injuries, the next round's draw, the Team of the Week… Each line
 * opens that mail.
 */
import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { MAIL_TYPE_ICONS } from "./ToastNotification";

const SHOWN = 4;
const waiting = (m) => (m.requiresReply || (Array.isArray(m.choices) && m.choices.length > 0)) && !m.answered;

export default function MatchMail({ mails, navigation }) {
  const [all, setAll] = useState(false);
  if (!mails?.length) return null;
  // Decisions first, then as they came in (newest first)
  const list = [...mails].sort((a, b) => Number(waiting(b)) - Number(waiting(a)));
  const shown = all ? list : list.slice(0, SHOWN);
  return (
    <View testID="post-mail">
      <Text style={styles.head}>New mail from this match</Text>
      <View style={styles.card}>
        {shown.map((m, i) => {
          const type = MAIL_TYPE_ICONS[m.type] || MAIL_TYPE_ICONS.general;
          return (
            <TouchableOpacity key={m.id} testID="post-mail-row" style={[styles.row, i > 0 && styles.line]} activeOpacity={0.7} onPress={() => navigation.navigate("Mailbox", { mailId: m.id })}>
              <View style={[styles.icon, { backgroundColor: `${type.color}26` }]}>
                <Ionicons name={type.icon} size={15} color={type.color} />
              </View>
              <Text style={[styles.subject, m.read && { color: theme.colors.textSecondary }]} numberOfLines={2}>{m.subject}</Text>
              {waiting(m) ? <Text style={styles.reply}>Reply</Text> : null}
              <Ionicons name="chevron-forward" size={15} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          );
        })}
        {list.length > shown.length ? (
          <TouchableOpacity testID="post-mail-all" style={[styles.more, styles.line]} onPress={() => setAll(true)}>
            <Text style={styles.moreText}>Show {list.length - shown.length} more</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = trackStyles({
  head: { fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", color: theme.colors.textTertiary, marginTop: 14, marginBottom: 8 },
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, paddingHorizontal: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  subject: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  reply: { fontSize: 10.5, fontWeight: "800", color: "#FFFFFF", backgroundColor: theme.colors.accent, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: "hidden" },
  more: { alignItems: "center", paddingVertical: 10 },
  moreText: { fontSize: 12.5, fontWeight: "800", color: theme.colors.accent },
});
