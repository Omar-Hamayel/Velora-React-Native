import {describe,it,expect} from "vitest";
import {plannedNotifications,dueToday,occurrence} from "../src/reminders/planner";
import {exerciseMessageKey} from "../src/screening/exerciseMessage";
import type {ReminderRecord} from "../src/api/authApi";
const base:ReminderRecord={id:1,kind:"glucose",intervalDays:1,startDate:"2026-11-22",localTime:"08:30",timeZoneId:"Asia/Hebron",enabled:true};
const history={labs:[],pressure:[]};
describe("user-chosen calendar reminders",()=>{
  it.each([1,2,3,7])("schedules every %s days at the chosen local time",intervalDays=>{
    const result=plannedNotifications([{...base,intervalDays}],new Date("2026-11-22T00:00:00Z"),history);
    expect(result).toHaveLength(60);
    const days=result.slice(0,3).map(x=>x.at.toISOString());
    expect(days).toEqual([0,1,2].map(n=>new Date(Date.UTC(2026,10,22+n*intervalDays,6,30)).toISOString()));
  });
  it("does not schedule before a future start or replay a past notification",()=>{
    const result=plannedNotifications([{...base,startDate:"2026-12-01"}],new Date("2026-11-22T12:00:00Z"),history);
    expect(result[0].at.toISOString()).toBe("2026-12-01T06:30:00.000Z");
    expect(plannedNotifications([base],new Date("2026-11-22T10:00:00Z"),history)[0].at.toISOString()).toBe("2026-11-23T06:30:00.000Z");
  });
  it("suppresses a measured day's reminder and due banner without suppressing tomorrow",()=>{
    const h={labs:[{id:5,testDate:"2026-11-22",fastingGlucose:105,homair:null,createdAt:"",updatedAt:null}],pressure:[]};
    expect(dueToday(base,new Date("2026-11-22T10:00:00Z"),history)).toBe(true);
    expect(dueToday(base,new Date("2026-11-22T10:00:00Z"),h)).toBe(false);
    expect(plannedNotifications([base],new Date("2026-11-22T00:00:00Z"),h)[0].at.toISOString()).toBe("2026-11-23T06:30:00.000Z");
    expect(dueToday(base,new Date("2026-11-23T10:00:00Z"),h)).toBe(true);
  });
  it("does not mistake cholesterol or HbA1c alone for a daily glucose reading",()=>{
    const h={labs:[{id:6,testDate:"2026-11-22",hbA1c:6.1,totalCholesterol:180,homair:null,createdAt:"",updatedAt:null}],pressure:[]};
    expect(dueToday(base,new Date("2026-11-22T10:00:00Z"),h)).toBe(true);
    expect(dueToday({...base,kind:"lab"},new Date("2026-11-22T10:00:00Z"),h)).toBe(false);
  });
  it("respects medication end dates and deleted medications",()=>{
    const r={...base,kind:"medication" as const,medicationId:7};
    const medications=[{id:7,name:"Synthetic",startDate:"2026-11-22",endDate:"2026-11-23",createdAt:"",updatedAt:null}];
    expect(plannedNotifications([r],new Date("2026-11-22T00:00:00Z"),history,medications)).toHaveLength(2);
    expect(plannedNotifications([r],new Date("2026-11-22T00:00:00Z"),history,[])).toEqual([]);
  });
  it("bounds the entire device queue and rejects disabled/invalid schedules",()=>{
    expect(plannedNotifications([base,{...base,id:2,kind:"blood_pressure"}],new Date("2026-11-22T00:00:00Z"),history)).toHaveLength(60);
    expect(plannedNotifications([{...base,enabled:false},{...base,intervalDays:0}],new Date(),history)).toEqual([]);
  });
  it("keeps wall-clock time across DST and skips nonexistent times",()=>{
    expect(occurrence("2026-03-07","08:30","America/New_York")?.toISOString()).toBe("2026-03-07T13:30:00.000Z");
    expect(occurrence("2026-03-09","08:30","America/New_York")?.toISOString()).toBe("2026-03-09T12:30:00.000Z");
    expect(occurrence("2026-03-08","02:30","America/New_York")).toBeNull();
  });
});
it.each([["GLUCOSE_REQUIRES_EXERCISE_REVIEW","glucose"],["BLOOD_PRESSURE_REQUIRES_EXERCISE_REVIEW","pressure"],
  ["WARNING_SYMPTOM_REPORTED:unusual_fatigue","symptoms"],["SCREENING_OUTDATED","stale"],["SCREENING_INCOMPLETE","incomplete"],
  ["ACSM_MEDICAL_CLEARANCE_RECOMMENDED","clearance"],["SCREENING_CONFLICTING_ANSWERS","conflict"]])("explains exercise hold %s",(code,key)=>{
  expect(exerciseMessageKey([code])).toBe("recommendationUi.exerciseHolds."+key);
});
