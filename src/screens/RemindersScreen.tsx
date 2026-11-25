import React,{useEffect,useState} from "react";
import {AppState,Platform,ScrollView,StyleSheet,TouchableOpacity,View,Linking} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import LocalizedView from "../components/LocalizedView";
import {Text} from "../components/LocalizedText";
import ErrorBanner from "../components/ErrorBanner";
import ReminderEditor from "../components/ReminderEditor";
import {translate,i18n} from "../localization/core";
import {ApiError,getCurrentUser,getReminders,saveReminder,deleteReminder,getMedications,getUserDiseases,type ReminderRecord,type ReminderKind,type MedicationRecord,type ReminderRequest} from "../api/authApi";
import {notificationPermission,deviceNotificationsEnabled,setDeviceNotificationsEnabled} from "../reminders/device";
import {refreshDeviceReminders,remindersChanged} from "../reminders/sync";

export default function RemindersScreen({onBack,medicationId}:{onBack:()=>void;medicationId?:number}) {
  const [rows,setRows]=useState<ReminderRecord[]>([]),[medications,setMedications]=useState<MedicationRecord[]>([]),[kinds,setKinds]=useState<ReminderKind[]>([]);
  const [editing,setEditing]=useState<{kind:ReminderKind;medicationId?:number;initial?:ReminderRecord}|null>(medicationId ? {kind:"medication",medicationId} : null);
  const [error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
  const [permission,setPermission]=useState<boolean|null>(null);
  const [deviceEnabled,setDeviceEnabled]=useState(true),[notificationBusy,setNotificationBusy]=useState(false);
  async function loadNotificationState() {
    const owner=getCurrentUser()?.userId;
    setPermission(await notificationPermission());
    setDeviceEnabled(owner ? await deviceNotificationsEnabled(owner) : false);
  }
  async function load() {
    try {
      const [s,m,d]=await Promise.all([getReminders(),getMedications(),getUserDiseases()]);
      setRows(s);setMedications(m);setLoaded(true);
      const conditions=d.filter(x=>x.isDiagnosed).map(x=>x.conditionCode);
      setKinds(Array.from(new Set<ReminderKind>([...(conditions.some(c=>c==="type_2_diabetes" || c==="insulin_resistance") ? ["glucose" as const] : []),
        ...(conditions.includes("hypertension") ? ["blood_pressure" as const] : []),"glucose","blood_pressure","lab"])));
      await loadNotificationState();
    } catch(e) {setError(e instanceof ApiError ? e.message : translate("reminders.unavailable"));}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")void loadNotificationState().then(()=>refreshDeviceReminders()).catch(()=>setError(translate("reminders.unavailable")));});
    return ()=>subscription.remove();
  },[]);
  async function toggleNotifications() {
    const owner=getCurrentUser()?.userId;if(!owner || notificationBusy)return;
    setNotificationBusy(true);setError(null);
    try {
      if(permission && deviceEnabled){await setDeviceNotificationsEnabled(owner,false);setDeviceEnabled(false);setNotice(translate("reminders.deviceOff"));}
      else {
        const allowed=await notificationPermission(true);setPermission(allowed);
        if(allowed){await setDeviceNotificationsEnabled(owner,true);setDeviceEnabled(true);await refreshDeviceReminders();setNotice(translate("reminders.permissionOn"));}
        else await Linking.openSettings();
      }
    }catch{setError(translate("reminders.unavailable"));}finally{setNotificationBusy(false);}
  }
  async function save(value:ReminderRequest) {
    if(busy)return;setBusy(true);setError(null);setNotice(null);
    try {await saveReminder(value);setEditing(null);await load();remindersChanged();
      if(deviceEnabled){const allowed=await notificationPermission(true);setPermission(allowed);}
      await refreshDeviceReminders();setNotice(translate("reminders.saved"));
    } catch(e) {setError(e instanceof ApiError ? e.message : translate("reminders.unavailable"));} finally {setBusy(false);}
  }
  const edit=(kind:ReminderKind,id?:number)=>setEditing({kind,medicationId:id,initial:rows.find(r=>r.kind===kind && (r.medicationId ?? undefined)===id)});
  return <LocalizedView style={styles.screen} testID="reminders-screen">
    <LocalizedView layoutDirection="ltr" style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("common.back")} onPress={onBack}><Ionicons name={i18n.language==="ar" ? "arrow-forward":"arrow-back"} size={23} color="#14919B"/></TouchableOpacity>
      <Text accessibilityRole="header" style={styles.title}>{translate("reminders.title")}</Text>
    </LocalizedView>
    <ScrollView contentContainerStyle={styles.content}>
      <Text>{translate("reminders.intro")}</Text>
      <ErrorBanner message={error} onDismiss={()=>setError(null)}/><ErrorBanner message={notice} tone="success" onDismiss={()=>setNotice(null)}/>
      {Platform.OS==="web" ? <Text style={styles.meta}>{translate("reminders.web")}</Text> : <View style={styles.card}>
        <Text>{translate(!deviceEnabled ? "reminders.deviceOff" : permission ? "reminders.permissionOn":"reminders.permissionOff")}</Text>
        <Text style={styles.meta}>{translate("reminders.deliveryInfo")}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={permission===null || notificationBusy} style={styles.button} onPress={()=>void toggleNotifications()}>
          <Text>{translate(notificationBusy ? "common.loading" : permission && deviceEnabled ? "reminders.disableNotifications":"reminders.enableNotifications")}</Text>
        </TouchableOpacity>
      </View>}
      {editing && loaded && <ReminderEditor key={`${editing.kind}:${editing.medicationId ?? ""}:${editing.initial?.id ?? "new"}`} {...editing} busy={busy} onSave={save} onCancel={()=>setEditing(null)}/>}
      {loaded && kinds.map(kind=><View key={kind} testID={`reminder-kind-${kind}`} style={styles.card}>
        <Text style={styles.heading}>{translate(`reminders.kinds.${kind}`)}</Text>
        <Text>{translate(`reminders.questions.${kind}`)}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={()=>edit(kind)}><Text>{translate("reminders.configure")}</Text></TouchableOpacity>
      </View>)}
      {medications.map(m=><View key={m.id} style={styles.card}><Text style={styles.heading}>{m.name}{m.dose ? ` · ${m.dose}`:""}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={()=>edit("medication",m.id)}><Text>{translate("reminders.medicationSchedule")}</Text></TouchableOpacity></View>)}
      {rows.map(r=><View key={r.id} style={styles.card}>
        <Text style={styles.heading}>{r.kind==="medication" ? medications.find(m=>m.id===r.medicationId)?.name : translate(`reminders.kinds.${r.kind}`)}</Text>
        <Text>{translate("reminders.summary",{days:r.intervalDays,time:r.localTime})}</Text>
        <Text style={styles.meta}>{translate("reminders.zone",{zone:r.timeZoneId})}</Text>
        <View style={styles.row}>
          <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={()=>edit(r.kind,r.medicationId ?? undefined)}><Text>{translate("reminders.edit")}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.button} disabled={busy} onPress={()=>void (async()=>{
            setBusy(true);try{await deleteReminder(r.id);await load();remindersChanged();await refreshDeviceReminders();}catch(e){setError(e instanceof ApiError ? e.message : translate("reminders.unavailable"));}finally{setBusy(false);}
          })()}><Text>{translate("reminders.remove")}</Text></TouchableOpacity>
        </View>
      </View>)}
      <Text style={styles.meta}>{translate("reminders.refreshNote")}</Text>
    </ScrollView>
  </LocalizedView>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:"#F5F8F7"},header:{paddingTop:54,padding:20,flexDirection:"row",alignItems:"center",gap:14},title:{flex:1,fontSize:21,fontWeight:"700"},content:{gap:16,padding:20,maxWidth:520,width:"100%",alignSelf:"center",paddingBottom:40},card:{backgroundColor:"white",borderRadius:16,padding:16,gap:10},button:{borderWidth:1,borderColor:"#14919B",padding:12,borderRadius:12},heading:{fontWeight:"700",fontSize:16},meta:{fontSize:12,color:"#6B7280",lineHeight:20},row:{flexDirection:"row",gap:12}});
