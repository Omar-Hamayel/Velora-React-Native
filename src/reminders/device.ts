import {Platform} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {translate,i18n} from "../localization/core";
import {plannedNotifications,recordedForDay,dateInZone,type MeasurementHistory} from "./planner";
import type {ReminderRecord,MedicationRecord} from "../api/authApi";

let chain=Promise.resolve();let revision=0;
export async function deviceNotificationsEnabled(userId:string):Promise<boolean> {
  return await AsyncStorage.getItem(`velora.reminders-enabled.v1:${encodeURIComponent(userId)}`)!=="false";
}
export async function setDeviceNotificationsEnabled(userId:string,enabled:boolean):Promise<void> {
  await AsyncStorage.setItem(`velora.reminders-enabled.v1:${encodeURIComponent(userId)}`,String(enabled));
  if(!enabled)await clearDeviceReminders();
}
let handlerInstalled=false;
async function notifications() {
  const n=await import("expo-notifications");
  if(!handlerInstalled){
    n.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})});
    handlerInstalled=true;
  }
  return n;
}
export async function initializeReminderPresentation():Promise<void> {
  if(Platform.OS!=="web")await notifications();
}
export async function notificationPermission(ask=false):Promise<boolean> {
  if(Platform.OS==="web")return false;
  const n=await notifications();
  if(Platform.OS==="android")await n.setNotificationChannelAsync("velora-reminders",{name:translate("reminders.title"),importance:n.AndroidImportance.DEFAULT});
  let permission=await n.getPermissionsAsync();
  if(ask && !permission.granted && permission.ios?.status!==n.IosAuthorizationStatus.PROVISIONAL)permission=await n.requestPermissionsAsync();
  return permission.granted || permission.ios?.status===n.IosAuthorizationStatus.PROVISIONAL;
}
export function clearDeviceReminders():Promise<void> {
  revision++;
  chain=chain.catch(()=>{}).then(async()=>{
    if(Platform.OS==="web")return;
    const n=await import("expo-notifications");
    for(const item of await n.getAllScheduledNotificationsAsync())if(item.content.data?.veloraReminder===true)await n.cancelScheduledNotificationAsync(item.identifier);
    for(const item of await n.getPresentedNotificationsAsync())if(item.request.content.data?.veloraReminder===true)await n.dismissNotificationAsync(item.request.identifier);
  });return chain;
}
type Notifications=Awaited<ReturnType<typeof notifications>>;
const ours=(data:Record<string,unknown>|undefined|null)=>data?.veloraReminder===true;
/** Cancels the scheduled and dismisses the shown notifications that match. One failure does not stop the others; it is
 * reported at the end so that the caller tries again. */
async function removeWhere(n:Notifications,match:(id:string,data:Record<string,unknown>)=>boolean):Promise<void> {
  let failed:unknown=null;
  for(const item of await n.getAllScheduledNotificationsAsync()) {
    const data=item.content.data as Record<string,unknown>|undefined;
    if(ours(data) && match(item.identifier,data!))try{await n.cancelScheduledNotificationAsync(item.identifier);}catch(e){failed=e;}
  }
  for(const item of await n.getPresentedNotificationsAsync()) {
    const data=item.request.content.data as Record<string,unknown>|undefined;
    if(ours(data) && match(item.request.identifier,data!))try{await n.dismissNotificationAsync(item.request.identifier);}catch(e){failed=e;}
  }
  if(failed)throw failed;
}
/** REC18: a deleted or finished medicine stops at once on this phone, by the ids of the medicine and of its reminders. */
export function cancelMedicationNotifications(medicationId:number,reminderIds:number[]=[]):Promise<void> {
  chain=chain.catch(()=>{}).then(async()=>{
    if(Platform.OS==="web")return;
    await removeWhere(await notifications(),(_id,data)=>data.medicationId===medicationId || reminderIds.includes(data.reminderId as number));
  });return chain;
}
// Notifications have generic lock-screen text: medication names/health values stay inside the authenticated app.
export function syncDeviceReminders(userId:string,rows:ReminderRecord[],history:MeasurementHistory,medications:MedicationRecord[]):Promise<void> {
  const expected=revision;
  chain=chain.catch(()=>{}).then(async()=>{
    if(Platform.OS==="web" || expected!==revision)return;
    const n=await notifications(),allowed=await deviceNotificationsEnabled(userId) && await notificationPermission();
    const desired=allowed ? plannedNotifications(rows,new Date(),history,medications) : [];
    const owner=Array.from(userId).reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261).toString(16);
    const identifier=(r:number,t:number)=>`velora:${owner}:${r}:${t}:${i18n.language}`;
    const ids=new Set(desired.map(p=>identifier(p.reminder.id,+p.at)));
    const existing=await n.getAllScheduledNotificationsAsync();
    let failed:unknown=null;
    for(const item of existing)if(item.content.data?.veloraReminder===true && !ids.has(item.identifier))
      try{await n.cancelScheduledNotificationAsync(item.identifier);}catch(e){failed=e;}
    for(const delivered of await n.getPresentedNotificationsAsync()) {
      const data=delivered.request.content.data;if(data?.veloraReminder!==true)continue;
      const row=rows.find(r=>r.id===data.reminderId);
      if(!row?.enabled || !delivered.request.identifier.startsWith(`velora:${owner}:`) ||
        (typeof data.occurrenceDay==="string" && recordedForDay(row,data.occurrenceDay,history)))await n.dismissNotificationAsync(delivered.request.identifier);
    }
    for(const p of desired) {
      if(expected!==revision)return;
      const id=identifier(p.reminder.id,+p.at);
      if(existing.some(x=>x.identifier===id))continue;
      await n.scheduleNotificationAsync({identifier:id,content:{title:translate("reminders.notificationTitle"),
        body:translate(p.reminder.kind==="medication" ? "reminders.medicationBody" : "reminders.measurementBody"),
        sound:"default",data:{veloraReminder:true,reminderId:p.reminder.id,medicationId:p.reminder.medicationId ?? null,occurrenceDay:dateInZone(p.at,p.reminder.timeZoneId)}},
        trigger:{type:n.SchedulableTriggerInputTypes.DATE,date:p.at,channelId:"velora-reminders"}});
    }
    if(failed)throw failed;
  });return chain;
}
