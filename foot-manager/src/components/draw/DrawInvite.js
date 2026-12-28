/**
 * DrawInvite — the draw in the mailbox and in Settings.
 *
 *   <DrawMailBlock mail state dispatch nav>{results view}</DrawMailBlock>
 *     A draw invitation (mail.draw.status "pending", see utils/draws.js
 *     attachDraw) hides the results and offers "Attend the draw" (opens the
 *     ceremony; the mail shows the results afterwards) or "Just send me the
 *     results". Once decided — or for any mail whose draw can still be
 *     rebuilt, old saves included — the results show with a "Watch the draw"
 *     link. Nothing here blocks the week: an ignored invitation just waits.
 *
 *   <DrawSettingsCard state dispatch />   Ask me / Always attend / Results only (Settings → Mail)
 */
import React, { useEffect, useMemo, useRef } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import { DRAW_MODES, buildDrawSpec, drawActions, drawRefForMail, getDrawMode, resolveDrawRef } from "../../utils/draws";

const C = theme.colors;

/** The draw behind a mail if the save can still show it: { ref } or null. */
function useMailDraw(mail, state) {
  const raw = drawRefForMail(mail);
  const key = raw ? JSON.stringify(raw.spec ? { id: raw.spec.id || mail?.id } : raw) : "";
  const found = useMemo(() => {
    if (!raw) return null;
    const ref = resolveDrawRef(state, raw);
    if (!ref) return null;
    if (ref.spec) return { ref };
    // Cheap check that the stored draw still exists (built in full only in the Draw screen)
    return buildDrawSpec(state, ref) ? { ref } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state?.cup, state?.world?.europe, state?.world?.cups, state?.currentSeason]);
  return found;
}

export function DrawInviteCard({ mail, state, dispatch, nav, available }) {
  const mode = getDrawMode(state);
  const ref = available?.ref || null;
  const comp = mail?.data?.cup || mail?.data?.comp || "";
  const attend = () => ref && nav && nav("Draw", { ref, mailId: mail.id });
  const skip = () => dispatch && dispatch({ type: drawActions.RESOLVE_DRAW_MAIL, payload: { id: mail.id, how: "skipped" } });
  const setMode = (m) => dispatch && dispatch({ type: drawActions.UPDATE_DRAW_SETTINGS, payload: { mode: m } });
  // "Always attend": opening the invitation goes straight to the ceremony (not
  // when the manager has just picked "Always attend" on this card)
  const fired = useRef(false);
  const modeAtOpen = useRef(mode).current;
  useEffect(() => {
    if (modeAtOpen !== "always" || !ref || fired.current) return;
    fired.current = true;
    attend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeAtOpen, !!ref]);
  return (
    <View style={s.card} testID="draw-invite">
      <View style={s.head}>
        <Ionicons name="albums-outline" size={14} color={C.gold} />
        <Text style={s.headText} numberOfLines={1}>{(comp ? `${comp} · ` : "").toUpperCase()}THE DRAW</Text>
      </View>
      <Text style={s.title}>{mail?.draw?.title ? `${mail.draw.title[0].toUpperCase()}${mail.draw.title.slice(1)}` : "The draw"}</Text>
      <Text style={s.body}>{mail?.body}</Text>
      {ref ? (
        <TouchableOpacity style={[s.btn, s.btnPrimary]} onPress={attend} activeOpacity={0.85} testID="draw-attend">
          <Ionicons name="videocam" size={16} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={[s.btnText, { color: "#FFFFFF" }]}>Attend the draw</Text>
            <Text style={[s.btnHint, { color: "rgba(255,255,255,0.8)" }]}>Watch the balls come out, live</Text>
          </View>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity style={s.btn} onPress={skip} activeOpacity={0.85} testID="draw-skip-results">
        <Ionicons name="mail-open-outline" size={16} color={C.textPrimary} />
        <View style={{ flex: 1 }}>
          <Text style={s.btnText}>Just send me the results</Text>
          <Text style={s.btnHint}>See the draw in this mail straight away</Text>
        </View>
      </TouchableOpacity>
      <View style={s.prefRow}>
        <Text style={s.prefLabel}>Next time:</Text>
        {DRAW_MODES.map((m) => (
          <TouchableOpacity key={m.key} style={[s.pref, mode === m.key && s.prefOn]} onPress={() => setMode(m.key)} testID={`draw-pref-${m.key}`}>
            <Text style={[s.prefText, mode === m.key && { color: C.gold }]}>{m.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

/** Results with a replay link, or the invitation while the manager hasn't chosen. */
export function DrawMailBlock({ mail, state, dispatch, nav, children }) {
  const available = useMailDraw(mail, state);
  if (mail?.draw?.status === "pending") return <DrawInviteCard mail={mail} state={state} dispatch={dispatch} nav={nav} available={available} />;
  return (
    <>
      {children}
      {available && nav ? (
        <TouchableOpacity style={s.link} onPress={() => nav("Draw", { ref: available.ref })} activeOpacity={0.8} testID="draw-watch">
          <Ionicons name="albums-outline" size={13} color={C.accent} />
          <Text style={s.linkText}>{mail?.draw?.status === "attended" ? "Watch the draw again" : "Watch the draw"}</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
}

/** Settings: what happens when a draw is made. */
export function DrawSettingsCard({ state, dispatch }) {
  const mode = getDrawMode(state);
  return (
    <View style={s.setCard} testID="settings-draws">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={s.setIcon}>
          <Ionicons name="albums-outline" size={20} color={C.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.setTitle}>Cup & European draws</Text>
          <Text style={s.setSub}>
            {mode === "always"
              ? "Opening a draw mail takes you straight to the ceremony"
              : mode === "never"
                ? "Draw mails arrive with the results (you can still watch them)"
                : "Each draw mail asks: attend the draw or just get the results"}
          </Text>
        </View>
      </View>
      <View style={s.segment}>
        {DRAW_MODES.map((m) => (
          <TouchableOpacity
            key={m.key}
            style={[s.segBtn, mode === m.key && s.segOn]}
            onPress={() => dispatch && dispatch({ type: drawActions.UPDATE_DRAW_SETTINGS, payload: { mode: m.key } })}
            testID={`settings-draws-${m.key}`}
          >
            <Text style={[s.segText, mode === m.key && { color: "#FFFFFF" }]}>{m.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const s = trackStyles({
  card: { marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.goldSoft },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  headText: { fontSize: 11, fontWeight: "900", color: C.gold, letterSpacing: 1, flex: 1 },
  title: { marginTop: 6, fontSize: 18, fontWeight: "900", color: C.textPrimary },
  body: { marginTop: 6, fontSize: 13, lineHeight: 19, color: C.textSecondary },
  btn: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: C.cardBorder },
  btnPrimary: { backgroundColor: C.accent, borderColor: C.accent },
  btnText: { fontSize: 14, fontWeight: "900", color: C.textPrimary },
  btnHint: { fontSize: 11, fontWeight: "600", color: C.textTertiary, marginTop: 1 },
  prefRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 12 },
  prefLabel: { fontSize: 11, fontWeight: "700", color: C.textTertiary },
  pref: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: C.cardBorder },
  prefOn: { borderColor: C.gold, backgroundColor: C.goldSoft },
  prefText: { fontSize: 11, fontWeight: "800", color: C.textSecondary },
  link: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: C.accentSoft },
  linkText: { fontSize: 12, fontWeight: "800", color: C.accent },
  setCard: { backgroundColor: C.surface, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  setIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.accentSoft },
  setTitle: { fontSize: 15, fontWeight: "800", color: C.textPrimary },
  setSub: { fontSize: 12, color: C.textSecondary, marginTop: 2 },
  segment: { flexDirection: "row", marginTop: 12, borderRadius: 10, backgroundColor: C.surfaceSecondary, padding: 3 },
  segBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8 },
  segOn: { backgroundColor: C.accent },
  segText: { fontSize: 12, fontWeight: "800", color: C.textSecondary },
});
