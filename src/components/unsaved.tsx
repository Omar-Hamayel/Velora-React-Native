// REC18: leaving a form with unsaved changes asks first, whichever way the user leaves (back button, swipe, tab, Android back).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Modal, Platform, StyleSheet, View } from "react-native";
import { Text } from "./LocalizedText";
import LocalizedView from "./LocalizedView";
import { translate } from "../localization/core";
import { Button, COLORS } from "../v3/ui";

type Leave = () => void;
let ask: ((leave: Leave) => void) | null = null;
/** Runs `leave` now, or after the user confirms when a form on the screen has unsaved changes. */
export function leaveScreen(leave: Leave): void { ask ? ask(leave) : leave(); }

/** Registers the form while it has changes. Returns the dialog to render and a guard for the form's own buttons. */
export function useUnsavedGuard(dirty: boolean): { dialog: React.ReactNode; guard: (leave: Leave) => void } {
  const [pending, setPending] = useState<{ leave: Leave } | null>(null);
  const isDirty = useRef(dirty); isDirty.current = dirty;
  const guard = useCallback((leave: Leave) => { isDirty.current ? setPending({ leave }) : leave(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const mine = (leave: Leave) => setPending({ leave });
    ask = mine;
    return () => { if (ask === mine) ask = null; };
  }, [dirty]);
  const dialog = pending && (
    <ConfirmDialog title={translate("rec18.unsaved.title")} text={translate("rec18.unsaved.text")} confirm={translate("rec18.unsaved.leave")}
      cancel={translate("rec18.unsaved.stay")} danger testID="unsaved-dialog" onCancel={() => setPending(null)}
      onConfirm={() => { const { leave } = pending; setPending(null); isDirty.current = false; ask = null; leave(); }} />);
  return { dialog, guard };
}

export function ConfirmDialog({ title, text, confirm, cancel, onConfirm, onCancel, busy, danger, testID }: { title: string; text: string; confirm: string;
  cancel?: string; onConfirm: () => void; onCancel: () => void; busy?: boolean; danger?: boolean; testID?: string }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onCancel(); }}>
      <LocalizedView style={styles.backdrop}><View testID={testID} style={styles.dialog} accessibilityViewIsModal>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        <Button testID={testID && `${testID}-confirm`} label={confirm} onPress={onConfirm} busy={busy} tone={danger ? "danger" : undefined} />
        <Button testID={testID && `${testID}-cancel`} label={cancel ?? translate("common.cancel")} kind="ghost" onPress={onCancel} disabled={busy} />
      </View></LocalizedView>
    </Modal>);
}

/** The Android back button does what the screen's own back button does (it used to close the app from every screen). */
export function useAndroidBack(onBack: (() => void) | null): void {
  const latest = useRef(onBack); latest.current = onBack;
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (!latest.current) return false; leaveScreen(latest.current); return true; });
    return () => sub.remove();
  }, []);
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 380, backgroundColor: COLORS.white, borderRadius: 22, padding: 22, gap: 12 },
  title: { fontSize: 17, fontWeight: "700", color: COLORS.black },
  text: { fontSize: 14, lineHeight: 21, color: COLORS.gray },
});
