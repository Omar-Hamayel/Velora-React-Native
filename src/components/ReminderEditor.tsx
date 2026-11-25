import React,{useState} from "react";
import {StyleSheet,TouchableOpacity,View} from "react-native";
import {Text,TextInput} from "./LocalizedText";
import DateInput,{isoToDdmmyyyy,ddmmyyyyToIso,isValidOrEmptyDate} from "./DateInput";
import {translate,normalizeDigits} from "../localization/core";
import type {ReminderRecord,ReminderRequest,ReminderKind} from "../api/authApi";
import {dateInZone} from "../reminders/planner";

export default function ReminderEditor({kind,medicationId,initial,onSave,onCancel,busy}: {
  kind:ReminderKind;medicationId?:number;initial?:ReminderRecord;onSave:(value:ReminderRequest)=>void;onCancel:()=>void;busy:boolean;
}) {
  const zone=initial?.timeZoneId ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const [interval,setInterval]=useState(initial ? String(initial.intervalDays) : "");
  const [clock,setClock]=useState(initial?.localTime ?? "");
  const [day,setDay]=useState(isoToDdmmyyyy(initial?.startDate ?? dateInZone(new Date(),zone)));
  const valid=Number.isInteger(Number(interval)) && +interval>=1 && +interval<=365 && /^([01]\d|2[0-3]):[0-5]\d$/.test(clock) && day!=="" && isValidOrEmptyDate(day);
  return <View style={styles.card} testID="reminder-editor">
    <Text style={styles.title}>{translate("reminders.chooseSchedule")}</Text>
    <Text>{translate("reminders.frequency")}</Text>
    <View style={styles.row}>{[1,2,3,7].map(n=><TouchableOpacity key={n} accessibilityRole="radio" accessibilityState={{selected:+interval===n}}
      style={[styles.choice,+interval===n && styles.selected]} onPress={()=>setInterval(String(n))}><Text>{translate(`reminders.every${n}`)}</Text></TouchableOpacity>)}</View>
    <TextInput accessibilityLabel={translate("reminders.intervalDays")} placeholder={translate("reminders.intervalDays")} keyboardType="number-pad" value={interval} onChangeText={setInterval} style={styles.input}/>
    <Text>{translate("reminders.time")}</Text>
    <TextInput accessibilityLabel={translate("reminders.time")} placeholder="HH:mm" contentDirection="ltr" value={clock} onChangeText={v=>setClock(normalizeDigits(v))} style={styles.input}/>
    <DateInput label={translate("reminders.startDate")} value={day} onChangeText={setDay} invalid={!isValidOrEmptyDate(day)}/>
    <Text style={styles.meta}>{translate("reminders.zone",{zone})}</Text>
    <View style={styles.row}>
      <TouchableOpacity accessibilityRole="button" disabled={!valid || busy} style={[styles.choice,styles.selected,(!valid || busy) && {opacity:0.4}]}
        onPress={()=>onSave({kind,medicationId:medicationId ?? null,intervalDays:+interval,startDate:ddmmyyyyToIso(day)!,localTime:clock,timeZoneId:zone,enabled:true})}><Text>{translate("common.save")}</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={styles.choice}><Text>{translate("common.cancel")}</Text></TouchableOpacity>
    </View>
  </View>;
}
const styles=StyleSheet.create({card:{padding:16,borderRadius:18,backgroundColor:"white",gap:12,borderWidth:1,borderColor:"#DDE7E3"},title:{fontSize:17,fontWeight:"700"},row:{flexDirection:"row",flexWrap:"wrap",gap:8},choice:{padding:12,borderRadius:12,borderWidth:1,borderColor:"#DDE7E3"},selected:{backgroundColor:"#E3F7F1",borderColor:"#14919B"},input:{minHeight:46,borderWidth:1,borderColor:"#CCD6D2",borderRadius:10,padding:12},meta:{fontSize:12,color:"#6B7280"}});
