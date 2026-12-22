import {getCurrentUser,getReminders,getLabResults,getBloodPressureReadings,getMedications} from "../api/authApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {syncDeviceReminders} from "./device";
const listeners=new Set<()=>void>();
let requestVersion=0;
export function remindersChanged() {listeners.forEach(fn=>fn());}
export function subscribeReminders(fn:()=>void) {listeners.add(fn);return ()=>{listeners.delete(fn);};}
// REC18: the phone's notifications follow the server's schedules. A synchronisation that failed (no network, a refused
// cancellation) is remembered on the phone and repeated: after 5, 30 and 120 seconds, when the app opens or returns to the
// foreground, and with the hourly background task.
const PENDING="velora.reminder-sync-pending.v1",RETRY_MS=[5000,30000,120000];
let timer:ReturnType<typeof setTimeout>|null=null;
export async function requestReminderSync(attempt=0):Promise<boolean> {
  if(timer){clearTimeout(timer);timer=null;}
  try {await refreshDeviceReminders();await AsyncStorage.removeItem(PENDING).catch(()=>undefined);remindersChangedQuietly();return true;}
  catch {
    await AsyncStorage.setItem(PENDING,"1").catch(()=>undefined);
    if(attempt<RETRY_MS.length && getCurrentUser())timer=setTimeout(()=>void requestReminderSync(attempt+1),RETRY_MS[attempt]);
    return false;
  }
}
export async function reconcileReminders():Promise<void> {
  if(await AsyncStorage.getItem(PENDING).catch(()=>null))await requestReminderSync();
}
const quiet=new Set<()=>void>();
function remindersChangedQuietly(){quiet.forEach(fn=>fn());}
/** Called after a synchronisation finished (the listener must not start another one). */
export function subscribeReminderSync(fn:()=>void) {quiet.add(fn);return ()=>{quiet.delete(fn);};}
export async function refreshDeviceReminders() {
  const version=++requestVersion;
  const user=getCurrentUser();if(!user)return;
  const [rows,labs,pressure,medications]=await Promise.all([getReminders(),getLabResults(),getBloodPressureReadings(),getMedications()]);
  if(getCurrentUser()?.userId!==user.userId || version!==requestVersion)return;
  await syncDeviceReminders(user.userId,rows,{labs,pressure},medications);
  return {rows,history:{labs,pressure},medications};
}
