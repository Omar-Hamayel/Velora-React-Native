import React,{useEffect,useState} from "react";
import {ActivityIndicator,AppState,Platform,ScrollView,View,Linking} from "react-native";
import LocalizedView from "../components/LocalizedView";
import {Text} from "../components/LocalizedText";
import ErrorBanner from "../components/ErrorBanner";
import ReminderEditor from "../components/ReminderEditor";
import {translate,i18n} from "../localization/core";
import {ApiError,getCurrentUser,getReminders,saveReminder,deleteReminder,getMedications,getUserDiseases,type ReminderRecord,type ReminderKind,type MedicationRecord,type ReminderRequest} from "../api/authApi";
import {notificationPermission,deviceNotificationsEnabled,setDeviceNotificationsEnabled} from "../reminders/device";
import {refreshDeviceReminders,remindersChanged,requestReminderSync} from "../reminders/sync";
import {dateLabel,dateText,timeLabel} from "../v3/timing";
import {uses12Hour} from "../components/nativePicker";
import {doseLabel,isCurrent} from "../medications/dose";
import {ddmmyyyyToIso,isoToDdmmyyyy} from "../components/dateText";
import {Button,Card,COLORS,Header,IconBadge,s,SectionHeader,useBottomInset,type IconName} from "../v3/ui";

const ICON:Record<ReminderKind,IconName>={medication:"medkit-outline",glucose:"water-outline",blood_pressure:"heart-outline",lab:"flask-outline"};

export default function RemindersScreen({onBack,medicationId}:{onBack:()=>void;medicationId?:number}) {
  const [rows,setRows]=useState<ReminderRecord[]>([]),[medications,setMedications]=useState<MedicationRecord[]>([]),[kinds,setKinds]=useState<ReminderKind[]>([]);
  const [editing,setEditing]=useState<{kind:ReminderKind;medicationId?:number;initial?:ReminderRecord}|null>(medicationId ? {kind:"medication",medicationId} : null);
  const [error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
  const [permission,setPermission]=useState<boolean|null>(null),[removing,setRemoving]=useState<number|null>(null),bottom=useBottomInset();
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
      await requestReminderSync();setNotice(translate("reminders.saved"));   // a failed device update is repeated later
    } catch(e) {setError(e instanceof ApiError ? e.message : translate("reminders.unavailable"));} finally {setBusy(false);}
  }
  const edit=(kind:ReminderKind,id?:number)=>setEditing({kind,medicationId:id,initial:rows.find(r=>r.kind===kind && (r.medicationId ?? undefined)===id)});
  async function remove(r:ReminderRecord) {
    setBusy(true);setRemoving(null);
    try{await deleteReminder(r.id);await load();remindersChanged();await requestReminderSync();}
    catch(e){setError(e instanceof ApiError ? e.message : translate("reminders.unavailable"));}finally{setBusy(false);}
  }
  const today=ddmmyyyyToIso(dateText(new Date()))!,current=medications.filter(m=>isCurrent(m,today));
  const scheduled=(kind:ReminderKind,id?:number)=>rows.some(r=>r.kind===kind && (r.medicationId ?? undefined)===id);
  const line=(icon:IconName,title:string,text:string,action:React.ReactNode,key:string|number,testID?:string)=><Card key={key}><View testID={testID} style={{gap:10}}>
    <View style={{flexDirection:"row",gap:12,alignItems:"center"}}><IconBadge icon={icon}/><View style={{flex:1,gap:2}}><Text style={s.h3}>{title}</Text>{!!text && <Text style={s.caption}>{text}</Text>}</View></View>{action}</View></Card>;
  return <LocalizedView style={s.screen} testID="reminders-screen">
    <Header title={translate("reminders.title")} onBack={onBack}/>
    <ScrollView contentContainerStyle={[s.body,{width:"100%",maxWidth:560,alignSelf:"center",paddingBottom:48+bottom}]} keyboardShouldPersistTaps="handled">
      <Text style={s.caption}>{translate("reminders.intro")}</Text>
      <ErrorBanner message={error} onDismiss={()=>setError(null)}/><ErrorBanner message={notice} tone="success" onDismiss={()=>setNotice(null)}/>
      {Platform.OS==="web" ? <Text style={s.caption}>{translate("reminders.web")}</Text> : !editing && <Card tone={permission && deviceEnabled ? "soft":"notice"}>
        <Text style={s.h3}>{translate(!deviceEnabled ? "reminders.deviceOff" : permission ? "reminders.permissionOn":"reminders.permissionOff")}</Text>
        <Text style={s.caption}>{translate("reminders.deliveryInfo")}</Text>
        <Button kind="ghost" disabled={permission===null} busy={notificationBusy} onPress={()=>void toggleNotifications()}
          label={translate(permission && deviceEnabled ? "reminders.disableNotifications":"reminders.enableNotifications")}/>
      </Card>}
      {!loaded && !error && <ActivityIndicator color={COLORS.teal} accessibilityLabel={translate("common.loading")}/>}
      {editing && loaded && <>
        <Text style={s.h2}>{editing.kind==="medication" ? medications.find(m=>m.id===editing.medicationId)?.name ?? "" : translate(`reminders.kinds.${editing.kind}`)}</Text>
        <ReminderEditor key={`${editing.kind}:${editing.medicationId ?? ""}:${editing.initial?.id ?? "new"}`} {...editing} busy={busy} onSave={save} onCancel={()=>setEditing(null)}/></>}
      {!editing && loaded && <>
        {rows.length>0 && <SectionHeader title={translate("rec18.reminder.saved")}/>}
        {rows.map(r=>line(ICON[r.kind],(r.kind==="medication" ? medications.find(m=>m.id===r.medicationId)?.name ?? r.medicationName : null) ?? translate(`reminders.kinds.${r.kind}`),
          [[1,2,3,7].includes(r.intervalDays) ? translate("rec18.reminder.everyAt",{every:translate(`reminders.every${r.intervalDays}`),time:timeLabel(r.localTime,i18n.language,uses12Hour())})
            : translate("reminders.summary",{days:r.intervalDays,time:timeLabel(r.localTime,i18n.language,uses12Hour())}),r.medicationEndDate ? translate("rec18.reminder.until",{date:dateLabel(isoToDdmmyyyy(r.medicationEndDate),i18n.language)}) : "",
            r.timeZoneId!==Intl.DateTimeFormat().resolvedOptions().timeZone ? translate("reminders.zone",{zone:r.timeZoneId}) : ""].filter(Boolean).join(" · "),
          removing===r.id ? <><Text style={s.text}>{translate("rec18.reminder.confirmRemove")}</Text>
            <View style={s.row}><Button testID={`reminder-remove-yes-${r.id}`} kind="ghost" tone="danger" label={translate("reminders.remove")} onPress={()=>void remove(r)} busy={busy}/><Button kind="ghost" label={translate("common.cancel")} onPress={()=>setRemoving(null)}/></View></>
          : <View style={s.row}><Button kind="ghost" icon="create-outline" label={translate("reminders.edit")} onPress={()=>edit(r.kind,r.medicationId ?? undefined)}/>
            <Button testID={`reminder-remove-${r.id}`} kind="ghost" tone="danger" icon="trash-outline" label={translate("reminders.remove")} disabled={busy} onPress={()=>setRemoving(r.id)}/></View>,r.id,`reminder-row-${r.id}`))}
        {current.some(m=>!scheduled("medication",m.id)) && <SectionHeader title={translate("rec18.med.title")}/>}
        {current.filter(m=>!scheduled("medication",m.id)).map(m=>line(ICON.medication,m.name,doseLabel(m,translate),
          <Button testID={`reminder-medication-${m.id}`} kind="ghost" icon="alarm-outline" label={translate("reminders.medicationSchedule")} onPress={()=>edit("medication",m.id)}/>,m.id))}
        {kinds.some(k=>!scheduled(k)) && <SectionHeader title={translate("rec18.reminder.measurements")}/>}
        {kinds.filter(k=>!scheduled(k)).map(kind=>line(ICON[kind],translate(`reminders.kinds.${kind}`),translate(`reminders.questions.${kind}`),
          <Button kind="ghost" icon="alarm-outline" label={translate("reminders.configure")} onPress={()=>edit(kind)}/>,kind,`reminder-kind-${kind}`))}
        <Text style={s.caption}>{translate("reminders.refreshNote")}</Text>
      </>}
    </ScrollView>
  </LocalizedView>;
}
