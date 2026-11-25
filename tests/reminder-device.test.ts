import {beforeEach,afterEach,it,expect,vi} from "vitest";
const fake=vi.hoisted(()=>({store:new Map<string,string>(),pending:new Map<string,any>(),presented:[] as any[],allowed:true,schedule:vi.fn(),cancel:vi.fn(),dismiss:vi.fn(),handlerConfig:null as any,handler:vi.fn(),request:vi.fn()}));
vi.mock("@react-native-async-storage/async-storage",()=>({default:{getItem:async(key:string)=>fake.store.get(key) ?? null,setItem:async(key:string,value:string)=>{fake.store.set(key,value);}}}));
vi.mock("react-native",()=>({Platform:{OS:"ios"}}));
vi.mock("../src/localization/core",()=>({translate:(key:string)=>key,i18n:{language:"en"}}));
vi.mock("expo-notifications",()=>({
  setNotificationHandler:(handler:any)=>{fake.handler(handler);fake.handlerConfig=handler;},
  getPermissionsAsync:async()=>({granted:fake.allowed}),requestPermissionsAsync:async()=>{fake.request();return {granted:fake.allowed};},
  IosAuthorizationStatus:{PROVISIONAL:3},SchedulableTriggerInputTypes:{DATE:"date"},
  getAllScheduledNotificationsAsync:async()=>Array.from(fake.pending.values()),getPresentedNotificationsAsync:async()=>fake.presented,
  scheduleNotificationAsync:async(item:any)=>{fake.schedule(item);fake.pending.set(item.identifier,item);return item.identifier;},
  cancelScheduledNotificationAsync:async(id:string)=>{fake.cancel(id);fake.pending.delete(id);},dismissNotificationAsync:fake.dismiss,
}));
import {syncDeviceReminders,clearDeviceReminders,deviceNotificationsEnabled,setDeviceNotificationsEnabled,notificationPermission} from "../src/reminders/device";
const row={id:1,kind:"glucose" as const,intervalDays:1,startDate:"2026-11-22",localTime:"08:30",timeZoneId:"UTC",enabled:true};
beforeEach(async()=>{await clearDeviceReminders();fake.store.clear();fake.pending.clear();fake.presented=[];fake.allowed=true;fake.schedule.mockClear();fake.cancel.mockClear();fake.dismiss.mockClear();fake.request.mockClear();vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-22T00:00:00Z"));});
afterEach(()=>vi.useRealTimers());
it("schedules local OS notifications once and repeated sync is idempotent",async()=>{
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.schedule).toHaveBeenCalledTimes(60);
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.schedule).toHaveBeenCalledTimes(60);
});
it("removes reminders after a reading and removes them all on logout",async()=>{
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  const today=Array.from(fake.pending.values())[0].identifier;
  fake.presented=[{request:fake.pending.get(today)}];
  await syncDeviceReminders("synthetic-owner",[row],{labs:[{id:1,testDate:"2026-11-22",fastingGlucose:110,homair:null,createdAt:"",updatedAt:null}],pressure:[]},[]);
  expect(fake.pending.has(today)).toBe(false);
  expect(fake.dismiss).toHaveBeenCalledWith(today);
  await clearDeviceReminders();expect(fake.pending.size).toBe(0);
});
it("does not schedule when device permission is denied",async()=>{
  fake.allowed=false;await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.schedule).not.toHaveBeenCalled();
});
it("turning off persists per owner and automatic refresh cannot re-enable notifications",async()=>{
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.pending.size).toBe(60);
  await setDeviceNotificationsEnabled("synthetic-owner",false);
  expect(fake.pending.size).toBe(0);
  expect(await deviceNotificationsEnabled("synthetic-owner")).toBe(false);
  expect(await deviceNotificationsEnabled("other-owner")).toBe(true);
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.pending.size).toBe(0);
  await setDeviceNotificationsEnabled("synthetic-owner",true);
  await syncDeviceReminders("synthetic-owner",[row],{labs:[],pressure:[]},[]);
  expect(fake.pending.size).toBe(60);
});
it("does not repeat a granted permission request and enables foreground banners",async()=>{
  await notificationPermission(true);
  expect(fake.request).not.toHaveBeenCalled();
  const handler=fake.handlerConfig;
  expect(handler).toBeDefined();
  expect(await handler.handleNotification()).toMatchObject({shouldShowBanner:true,shouldShowList:true});
});
it("cleans a previous owner's queue and keeps health/medication details out of notification text",async()=>{
  await syncDeviceReminders("previous-owner",[row],{labs:[],pressure:[]},[]);
  await syncDeviceReminders("new-owner",[{...row,id:2,kind:"medication",medicationId:20}],{labs:[],pressure:[]},[
    {id:20,name:"Sensitive medicine",dose:"Sensitive dose",startDate:"2026-11-22",createdAt:"",updatedAt:null}
  ]);
  expect(fake.cancel).toHaveBeenCalledTimes(60);
  expect(JSON.stringify(Array.from(fake.pending.values()))).not.toMatch(/Sensitive|new-owner|previous-owner/);
});
