import {getCurrentUser,getReminders,getLabResults,getBloodPressureReadings,getMedications} from "../api/authApi";
import {syncDeviceReminders} from "./device";
const listeners=new Set<()=>void>();
let requestVersion=0;
export function remindersChanged() {listeners.forEach(fn=>fn());}
export function subscribeReminders(fn:()=>void) {listeners.add(fn);return ()=>{listeners.delete(fn);};}
export async function refreshDeviceReminders() {
  const version=++requestVersion;
  const user=getCurrentUser();if(!user)return;
  const [rows,labs,pressure,medications]=await Promise.all([getReminders(),getLabResults(),getBloodPressureReadings(),getMedications()]);
  if(getCurrentUser()?.userId!==user.userId || version!==requestVersion)return;
  await syncDeviceReminders(user.userId,rows,{labs,pressure},medications);
  return {rows,history:{labs,pressure},medications};
}
