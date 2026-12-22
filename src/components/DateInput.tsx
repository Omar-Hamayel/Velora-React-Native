import { translate, i18n } from "../localization/core";
import React, { useState } from "react";
import { Keyboard, Modal, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import LocalizedView from "./LocalizedView";
import { ddmmyyyyToIso, isValidOrEmptyDate } from "./dateText";
import PickerField from "./PickerField";
import PickerSheet from "./PickerSheet";
import { nativePicker } from "./nativePicker";
import { dateLabel, dateText } from "../v3/timing";
import { Ionicons } from "@expo/vector-icons";

const COLORS = { black: "#1A1A1A", gray: "#6B7280" };

export { ddmmyyyyToIso, isoToDdmmyyyy, isValidOrEmptyDate } from "./dateText";

export default function DateInput({
  label,
  value,
  onChangeText,
  invalid = false,
  minimumDate,
  maximumDate,
  initialDate,
  errorMessage,
  optional = false,
  hint,
  testID = "date-input",
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  invalid?: boolean;
  minimumDate?: Date;
  maximumDate?: Date;
  initialDate?: Date;
  errorMessage?: string;
  /** an optional date can be cleared */
  optional?: boolean;
  hint?: string;
  testID?: string;
}) {
  // REC18: the platform's own picker; the in-app calendar below is the fallback of the web preview and of older builds
  const native = nativePicker();
  const [iosDraft, setIosDraft] = useState<Date | null>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(new Date());
  const [mode, setMode] = useState<"days" | "months" | "years">("days");
  const locale = i18n.language === "ar" ? "ar" : "en";
  const dateNumber = (date: Date) => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const allowed = (date: Date) => (!minimumDate || dateNumber(date) >= dateNumber(minimumDate)) && (!maximumDate || dateNumber(date) <= dateNumber(maximumDate));
  const openCalendar = () => {
    Keyboard.dismiss();
    const iso = value && isValidOrEmptyDate(value) ? ddmmyyyyToIso(value) : undefined;
    let selected = iso ? new Date(Number(iso.slice(0,4)), Number(iso.slice(5,7))-1, Number(iso.slice(8,10)), 12) : initialDate ?? new Date();
    if (maximumDate && dateNumber(selected) > dateNumber(maximumDate)) selected = maximumDate;
    if (minimumDate && dateNumber(selected) < dateNumber(minimumDate)) selected = minimumDate;
    if (native && Platform.OS === "android") {
      // a date of birth starts on the list of years
      native.DateTimePickerAndroid.open({ mode: "date", value: selected, minimumDate, maximumDate, startOnYearSelection: !value && !!initialDate,
        onValueChange: (_event, date) => onChangeText(dateText(date)) });
      return;
    }
    if (native && Platform.OS === "ios") { setIosDraft(selected); return; }
    setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1, 12));
    setMode("days"); setOpen(true);
  };
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const dayCount = new Date(year, monthIndex + 1, 0).getDate();
  const yearStart = minimumDate?.getFullYear() ?? 1900;
  const yearEnd = maximumDate?.getFullYear() ?? Math.max(new Date().getFullYear() + 20, year);
  const monthAllowed = (targetYear: number, targetMonth: number) =>
    (!minimumDate || dateNumber(new Date(targetYear, targetMonth + 1, 0)) >= dateNumber(minimumDate)) &&
    (!maximumDate || dateNumber(new Date(targetYear, targetMonth, 1)) <= dateNumber(maximumDate));
  const selectedDate = (day: number) => `${String(day).padStart(2,"0")}/${String(monthIndex+1).padStart(2,"0")}/${year}`;
  const Ios = native && Platform.OS === "ios" ? native.default : null;
  return (
    <>
      <PickerField label={label} value={isValidOrEmptyDate(value) ? dateLabel(value, locale) : value} placeholder={translate("rec18.picker.chooseDate")}
        icon="calendar-outline" onPress={openCalendar} onClear={optional ? () => onChangeText("") : undefined}
        clearLabel={translate("rec18.picker.clearDate")} invalid={invalid} error={errorMessage ?? translate("rec18.picker.chooseValidDate")}
        hint={hint} testID={testID} openLabel={translate("dateUi.open", { field: label })} />
      {iosDraft && Ios && (
        <PickerSheet title={label} onCancel={() => setIosDraft(null)} onDone={() => { onChangeText(dateText(iosDraft)); setIosDraft(null); }}>
          <Ios mode="date" display={initialDate ? "spinner" : "inline"} value={iosDraft} minimumDate={minimumDate} maximumDate={maximumDate}
            locale={locale} themeVariant="light" accentColor="#14919B" onValueChange={(_event, date) => setIosDraft(date)} />
        </PickerSheet>)}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <LocalizedView style={styles.backdrop}><View testID="date-calendar" style={styles.calendar} accessibilityViewIsModal>
          <Text style={styles.calendarTitle}>{label}</Text>
          <View style={styles.calendarHeader}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("dateUi.previousMonth")}
              disabled={!monthAllowed(year,monthIndex-1)} style={[styles.calendarButton,!monthAllowed(year,monthIndex-1)&&styles.disabled]}
              onPress={() => {setMonth(new Date(year,monthIndex-1,1,12));setMode("days");}}>
              <Ionicons name={locale === "ar" ? "chevron-forward" : "chevron-back"} size={22} color="#14919B" />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("dateUi.chooseMonth")}
              onPress={() => setMode("months")} style={styles.headingButton}>
              <Text style={styles.monthHeading}>{new Intl.DateTimeFormat(locale,{month:"long"}).format(month)}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("dateUi.chooseYear")}
              onPress={() => setMode("years")} style={styles.headingButton}><Text style={styles.monthHeading}>{year}</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("dateUi.nextMonth")}
              disabled={!monthAllowed(year,monthIndex+1)} style={[styles.calendarButton,!monthAllowed(year,monthIndex+1)&&styles.disabled]}
              onPress={() => {setMonth(new Date(year,monthIndex+1,1,12));setMode("days");}}>
              <Ionicons name={locale === "ar" ? "chevron-back" : "chevron-forward"} size={22} color="#14919B" />
            </TouchableOpacity>
          </View>
          {mode === "years" ? <ScrollView style={styles.choicesScroll}><View style={styles.choicesGrid}>
            {Array.from({length:yearEnd-yearStart+1},(_,index)=>yearEnd-index).map(option =>
              <TouchableOpacity accessibilityRole="button" key={option} accessibilityLabel={String(option)}
                style={[styles.choice,option===year&&styles.chosen]} onPress={() => {setMonth(new Date(option,monthIndex,1,12));setMode("months");}}>
                <Text>{option}</Text></TouchableOpacity>)}
          </View></ScrollView> : mode === "months" ? <View style={styles.choicesGrid}>
            {Array.from({length:12},(_,index)=>index).map(option => <TouchableOpacity accessibilityRole="button" key={option}
              disabled={!monthAllowed(year,option)} style={[styles.choice,!monthAllowed(year,option)&&styles.disabled,option===monthIndex&&styles.chosen]}
              onPress={() => {setMonth(new Date(year,option,1,12));setMode("days");}}>
              <Text>{new Intl.DateTimeFormat(locale,{month:"short"}).format(new Date(year,option,1))}</Text></TouchableOpacity>)}
          </View> : <View style={styles.daysGrid}>
            {Array.from({length:7},(_,index)=>index).map(index => <View key={`week-${index}`} style={styles.day}>
              <Text style={styles.weekday}>{new Intl.DateTimeFormat(locale,{weekday:"short"}).format(new Date(2024,0,7+index))}</Text></View>)}
            {Array.from({length:firstDay},(_,index)=><View key={`empty-${index}`} style={styles.day} />)}
            {Array.from({length:dayCount},(_,index)=>index+1).map(day => {
              const date = new Date(year,monthIndex,day,12), disabled = !allowed(date);
              return <TouchableOpacity key={day} accessibilityRole="button" accessibilityLabel={`${translate("dateUi.chooseDay")} ${ddmmyyyyToIso(selectedDate(day))}`}
                accessibilityState={{selected:value===selectedDate(day),disabled}} disabled={disabled}
                style={[styles.day,value===selectedDate(day)&&styles.chosen,disabled&&styles.disabled]}
                onPress={() => {onChangeText(selectedDate(day));setOpen(false);}}><Text>{day}</Text></TouchableOpacity>;
            })}
          </View>}
          <TouchableOpacity accessibilityRole="button" onPress={() => setOpen(false)} style={styles.closeButton}>
            <Text style={styles.monthHeading}>{translate("common.cancel")}</Text>
          </TouchableOpacity>
        </View></LocalizedView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  calendarButton: {minWidth:40,minHeight:40,alignItems:"center",justifyContent:"center"},
  backdrop: {flex:1,backgroundColor:"rgba(0,0,0,0.45)",alignItems:"center",justifyContent:"center",padding:20},
  calendar: {width:"100%",maxWidth:380,backgroundColor:"white",borderRadius:24,padding:20,gap:12},
  calendarTitle: {fontSize:16,fontWeight:"700",color:COLORS.black},
  calendarHeader: {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:2},
  headingButton: {paddingVertical:10,paddingHorizontal:4},
  monthHeading: {fontSize:14,fontWeight:"700",color:"#14919B"},
  daysGrid: {flexDirection:"row",flexWrap:"wrap"},
  day: {width:"14.2857%",height:42,alignItems:"center",justifyContent:"center",borderRadius:12},
  weekday: {fontSize:11,color:COLORS.gray},
  choicesScroll: {maxHeight:280},
  choicesGrid: {flexDirection:"row",flexWrap:"wrap"},
  choice: {width:"33.3333%",minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:12},
  chosen: {backgroundColor:"#DDF3ED"},
  disabled: {opacity:0.3},
  closeButton: {alignSelf:"flex-end",paddingHorizontal:14,paddingVertical:12},
});
