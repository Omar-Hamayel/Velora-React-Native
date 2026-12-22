// REC18: building blocks of the Health Profile: one card per section with a one-line summary, choices as chips, and a word
// list with suggestions. Sections open one at a time, so the page stays short and there is one thing to save.
import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../components/LocalizedText";
import { i18n, translate } from "../localization/core";
import { Button, Card, Chip, COLORS, IconBadge, IconButton, s, type IconName } from "../v3/ui";
import { addWords, hasWord, toggleWord, VOCABULARY, wordLabel, type VocabularyKind } from "./vocabulary";

export function ProfileSection({ id, icon, title, summary, open, onToggle, children, missing }: { id: string; icon: IconName; title: string; summary: string;
  open: boolean; onToggle: () => void; children: React.ReactNode; missing?: boolean }) {
  return (
    <Card style={open ? styles.open : undefined}>
      <TouchableOpacity testID={`profile-section-${id}`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.head}
        accessibilityLabel={`${title}. ${summary}`}>
        <IconBadge icon={icon} color={missing ? COLORS.amber : COLORS.teal} background={missing ? COLORS.amberTint : COLORS.tealTint} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h2}>{title}</Text>
          <Text style={s.caption} numberOfLines={2}>{summary}</Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={COLORS.gray} />
      </TouchableOpacity>
      {open && <View testID={`profile-section-${id}-content`} style={styles.content}>{children}</View>}
    </Card>);
}

export function Choices<T extends string>({ label, options, value, text, onChange, hint, testID }: { label: string; options: readonly T[]; value: string | null | undefined;
  text: (v: T) => string; onChange: (v: T) => void; hint?: string; testID?: string }) {
  return (
    <View style={{ gap: 8, marginTop: 12 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      {!!hint && <Text style={s.caption}>{hint}</Text>}
      <View style={s.row}>{options.map(o => <Chip key={o} testID={testID ? `${testID}-${o}` : undefined} label={text(o)} active={value === o} onPress={() => onChange(o)} />)}</View>
    </View>);
}

export function WordPicker({ kind, label, value, onChange, hint }: { kind: VocabularyKind; label: string; value: string[]; onChange: (v: string[]) => void; hint?: string }) {
  const [typed, setTyped] = useState("");
  const own = value.filter(v => !hasWord([...VOCABULARY[kind]], v, kind));
  const add = () => { onChange(addWords(kind, value, typed)); setTyped(""); };
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <Text style={styles.label}>{label}</Text>
      {!!hint && <Text style={s.caption}>{hint}</Text>}
      <View style={s.row}>
        {VOCABULARY[kind].map(w => <Chip key={w} testID={`${kind}-${w}`} label={wordLabel(kind, w)} active={hasWord(value, w, kind)} onPress={() => onChange(toggleWord(value, w, kind))} />)}
        {own.map(w => <Chip key={w} testID={`${kind}-own`} icon="close" label={w} active onPress={() => onChange(toggleWord(value, w, kind))} />)}
      </View>
      <View style={styles.addRow}>
        <TextInput testID={`${kind}-input`} style={styles.addInput} value={typed} onChangeText={setTyped} onSubmitEditing={() => typed.trim() && add()} returnKeyType="done"
          accessibilityLabel={translate("rec18.profile.addOther", { field: label })} placeholder={translate("rec18.profile.other")} placeholderTextColor={COLORS.grayLight} maxLength={60} />
        <IconButton icon="add" label={translate("rec18.profile.addOther", { field: label })} size={22} onPress={() => typed.trim() && add()} />
      </View>
    </View>);
}

/** A row that opens another screen, with the current value under its title. */
export function LinkRow({ icon, title, value, onPress, testID }: { icon: IconName; title: string; value?: string | null; onPress?: () => void; testID?: string }) {
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" disabled={!onPress} onPress={onPress} style={styles.link}>
      <Ionicons name={icon} size={20} color={COLORS.teal} />
      <View style={{ flex: 1, gap: 1 }}><Text style={s.h3}>{title}</Text>{!!value && <Text style={s.caption}>{value}</Text>}</View>
      <Ionicons name={i18n.language === "ar" ? "chevron-back" : "chevron-forward"} size={18} color={COLORS.grayLight} />
    </TouchableOpacity>);
}
export function Fact({ label, value }: { label: string; value: string }) {
  return <View style={styles.fact}><Text style={[s.muted, { flex: 1 }]}>{label}</Text><Text style={[s.text, { fontWeight: "600", flexShrink: 1 }]}>{value}</Text></View>;
}

export function SaveBar({ dirty, valid, busy, onSave, onCancel, testID }: { dirty: boolean; valid: boolean; busy: boolean; onSave: () => void; onCancel: () => void; testID: string }) {
  if (!dirty) return null;
  return (
    <View style={styles.save}>
      <Text style={s.caption}>{translate("rec18.profile.notSaved")}</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 2 }}><Button testID={testID} label={translate("rec18.profile.saveChanges")} onPress={onSave} disabled={!valid} busy={busy} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" label={translate("common.cancel")} onPress={onCancel} disabled={busy} /></View>
      </View>
    </View>);
}

const styles = StyleSheet.create({
  open: { borderColor: "#B9DED2" },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  content: { borderTopWidth: 1, borderTopColor: "#EDF0EF", marginTop: 8, paddingTop: 4, paddingBottom: 4 },
  label: { fontSize: 13, fontWeight: "700", color: COLORS.black },
  addRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  addInput: { flex: 1, minHeight: 46, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 13, fontSize: 14, color: COLORS.black },
  link: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: "#F0F2F2" },
  fact: { flexDirection: "row", gap: 12, minHeight: 36, alignItems: "center" },
  save: { marginTop: 16, gap: 8 },
});
