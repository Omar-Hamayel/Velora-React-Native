import type {ReminderRecord,LabResultRecord,BloodPressureReadingRecord,MedicationRecord} from "../api/authApi";

export function dateInZone(date:Date,zone:string):string {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",numberingSystem:"latn"}).formatToParts(date);
  return ["year","month","day"].map(key=>parts.find(p=>p.type===key)!.value).join("-");
}
function addDays(day:string,n:number):string {const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function daysBetween(a:string,b:string):number {return Math.round((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/86400000);}
/** Preserve the chosen wall clock across DST. Skip nonexistent local times instead of inventing an hour. */
export function occurrence(day:string,clock:string,zone:string):Date|null {
  const target=Date.parse(day+"T"+clock+":00Z");let epoch=target;
  const format=new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",numberingSystem:"latn"});
  for(let n=0;n<5;n++) {
    const parts=format.formatToParts(new Date(epoch));const value=(k:string)=>parts.find(p=>p.type===k)!.value;
    const actual=`${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}:00Z`;
    const delta=target-Date.parse(actual);if(delta===0)return new Date(epoch);epoch+=delta;
  }
  return null;
}
/** The day of a stored reading in the reminder's time zone: an instant is converted, a date without a time is that date. */
export function readingDay(raw:string|null|undefined,zone:string):string|null {
  if(!raw || raw.startsWith("0001"))return null;
  if(raw.length<=10 || /T00:00(:00(\.0+)?)?Z?$/.test(raw))return raw.slice(0,10);
  const at=new Date(/Z$|[+-]\d\d:\d\d$/.test(raw) ? raw : raw+"Z");
  return Number.isNaN(+at) ? raw.slice(0,10) : dateInZone(at,zone);
}
export type MeasurementHistory={labs:LabResultRecord[];pressure:BloodPressureReadingRecord[]};
export function recordedForDay(r:ReminderRecord,day:string,history:MeasurementHistory):boolean {
  if(r.kind==="medication")return false;
  if(r.kind==="blood_pressure")return history.pressure.some(p=>readingDay(p.measuredAt,r.timeZoneId)===day);
  return history.labs.some(p=>readingDay(p.testDate,r.timeZoneId)===day && (r.kind==="lab" || p.fastingGlucose!=null || p.randomGlucose!=null || p.ogtt!=null));
}
export function dueToday(r:ReminderRecord,now:Date,history:MeasurementHistory):boolean {
  const day=dateInZone(now,r.timeZoneId),gap=daysBetween(r.startDate,day);
  return r.enabled && r.kind!=="medication" && gap>=0 && gap%r.intervalDays===0 && !recordedForDay(r,day,history);
}
export function plannedNotifications(rows:ReminderRecord[],now:Date,history:MeasurementHistory,medications:MedicationRecord[]=[]) {
  const output:{reminder:ReminderRecord;at:Date}[]=[];
  for(const r of rows) {
    if(!r.enabled || !Number.isInteger(r.intervalDays) || r.intervalDays<1 || r.intervalDays>365 || !/^\d{4}-\d{2}-\d{2}$/.test(r.startDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.localTime))continue;
    const medication=r.kind==="medication" ? medications.find(m=>m.id===r.medicationId) : undefined;
    // REC18: a reminder never outlives its medicine: none for a deleted medicine, none after its last day
    if(r.kind==="medication" && !medication)continue;
    const lastDay=[medication?.endDate,r.medicationEndDate].filter((d):d is string=>!!d).map(d=>d.slice(0,10)).sort()[0];
    const today=dateInZone(now,r.timeZoneId),elapsed=Math.max(0,daysBetween(r.startDate,today));
    const first=addDays(r.startDate,Math.ceil(elapsed/r.intervalDays)*r.intervalDays);
    for(let n=0;n<60;n++) {
      const day=addDays(first,n*r.intervalDays);
      if(medication && ((medication.startDate && day<medication.startDate.slice(0,10)) || (lastDay && day>lastDay)))continue;
      const at=occurrence(day,r.localTime,r.timeZoneId);
      if(at && at>now && !recordedForDay(r,day,history))output.push({reminder:r,at});
    }
  }
  return output.sort((a,b)=>+a.at-+b.at || a.reminder.id-b.reminder.id).slice(0,60);
}
