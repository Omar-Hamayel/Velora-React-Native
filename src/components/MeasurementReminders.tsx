import React,{useEffect,useState} from "react";
import {TouchableOpacity,View,AppState} from "react-native";
import {Text} from "./LocalizedText";
import {translate} from "../localization/core";
import {refreshDeviceReminders,subscribeReminders} from "../reminders/sync";
import {dueToday} from "../reminders/planner";
import type {ReminderKind} from "../api/authApi";

export default function MeasurementReminders({onOpen}:{onOpen:(kind:ReminderKind)=>void}) {
  const [due,setDue]=useState<ReminderKind[]>([]);
  useEffect(()=>{
    let mounted=true;
    async function refresh(){try{const data=await refreshDeviceReminders();if(data && mounted)setDue(data.rows.filter(r=>dueToday(r,new Date(),data.history)).map(r=>r.kind));}catch{/* Optional reminders never block the saved profile or plan. */}}
    void refresh();const unsubscribe=subscribeReminders(()=>void refresh());
    const sub=AppState.addEventListener("change",s=>{if(s==="active")void refresh();});
    const timer=setInterval(()=>{if(AppState.currentState==="active")void refresh();},5*60*1000);
    return()=>{mounted=false;unsubscribe();sub.remove();clearInterval(timer);};
  },[]);
  return <View style={{gap:8}}>{due.map(kind=><TouchableOpacity key={kind} accessibilityRole="button" onPress={()=>onOpen(kind)}
    style={{padding:14,borderRadius:14,backgroundColor:"#FFF7E5",borderWidth:1,borderColor:"#E6C46A"}}>
    <Text>{translate("reminders.due",{kind:translate(`reminders.kinds.${kind}`)})}</Text>
  </TouchableOpacity>)}</View>;
}
