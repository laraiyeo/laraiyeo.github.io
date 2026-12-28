/**
 * ClubIdentity — name, shirt colour and crest of the Ultimate Team club, in
 * one full-screen sheet (opened from the club's crest in the header).
 */
import React, { useEffect, useState } from "react";
import { Modal, View, Text, TextInput, TouchableOpacity } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme, trackStyles } from "../styles/theme";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import ModalSides from "../components/ModalSides";
import BadgeEditor from "../components/crest/BadgeEditor";
import { ColorPicker } from "../components/crest/EditorUI";
import { initialsOf } from "../utils/crest";
import { useUT } from "./UTContext";
import { UT_NAME_MAX, utColor, utCrest } from "./utIdentity";

export default function ClubIdentity({ visible, onClose }) {
  const { ut, dispatch } = useUT();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [color, setColor] = useState(null);
  const [crest, setCrest] = useState(null);
  useEffect(() => {
    if (!visible || !ut) return;
    setName(ut.clubName || "");
    setColor(utColor(ut));
    setCrest(utCrest(ut));
    // (only when it opens: typing must not reset the draft)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const ready = !!name.trim();
  const save = () => {
    if (!ready) return;
    dispatch({ type: "IDENTITY", clubName: name, color, crest });
    onClose?.();
  };
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!!visible} animationType="slide" onRequestClose={onClose}>
      <ModalSides solid>
        <View style={[styles.root, { paddingTop: insets.top + 6 }]} testID="ut-identity">
          {/* (the screen behind has a dark header) */}
          <StatusBar style={theme.mode === "light" ? "dark" : "light"} />
          <View style={styles.head}>
            <TouchableOpacity testID="ut-identity-close" style={styles.iconBtn} onPress={onClose} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.title}>Club identity</Text>
            <TouchableOpacity testID="ut-identity-save" style={[styles.save, !ready && { opacity: 0.4 }]} disabled={!ready} onPress={save}>
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
          </View>
          {crest ? (
            <BadgeEditor
              value={crest}
              onChange={setCrest}
              clubName={name}
              shortName={initialsOf(name)}
              topExtra={
                <View style={styles.form}>
                  <TextInput
                    testID="ut-identity-name"
                    value={name}
                    onChangeText={setName}
                    maxLength={UT_NAME_MAX}
                    placeholder="Club name"
                    placeholderTextColor={theme.colors.textTertiary}
                    style={styles.input}
                  />
                  <ColorPicker label="Shirt colour" value={color} onChange={setColor} testID="ut-identity-color" />
                </View>
              }
            />
          ) : null}
        </View>
      </ModalSides>
    </Modal>
  );
}

const styles = trackStyles({
  root: { flex: 1, backgroundColor: theme.colors.primary },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { flex: 1, fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  save: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: theme.colors.accent },
  saveText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  form: { alignSelf: "stretch", paddingHorizontal: 14, gap: 8 },
  input: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary },
});
