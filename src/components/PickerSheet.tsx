// REC18: a small dialog around an iOS picker, or around the in-app fallback.
import React from "react";
import { Modal, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import LocalizedView from "./LocalizedView";
import { translate } from "../localization/core";
import { COLORS } from "../v3/ui";

export default function PickerSheet({ title, onCancel, onDone, children, testID }: { title: string; onCancel: () => void; onDone?: () => void;
  children: React.ReactNode; testID?: string }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <LocalizedView style={styles.backdrop}>
        <View testID={testID} style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title}>{title}</Text>
          {children}
          <View style={styles.actions}>
            <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={styles.action}>
              <Text style={[styles.actionText, { color: COLORS.gray }]}>{translate("common.cancel")}</Text></TouchableOpacity>
            {onDone && <TouchableOpacity testID={testID ? `${testID}-done` : undefined} accessibilityRole="button" onPress={onDone} style={styles.action}>
              <Text style={styles.actionText}>{translate("rec18.picker.done")}</Text></TouchableOpacity>}
          </View>
        </View>
      </LocalizedView>
    </Modal>);
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 380, backgroundColor: COLORS.white, borderRadius: 24, padding: 20, gap: 12 },
  title: { fontSize: 16, fontWeight: "700", color: COLORS.black },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  action: { minHeight: 44, minWidth: 64, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 14, fontWeight: "700", color: COLORS.teal },
});
