import React from "react";
import { View } from "react-native";
import ErrorBanner from "./ErrorBanner";
import type { MeasurementAlert } from "../api/authApi";
import { translate } from "../localization/core";

export default function MeasurementNotice({alerts, onDismiss}: {alerts:MeasurementAlert[];onDismiss:()=>void}) {
  return <View>{alerts.map((alert,index)=>{
    const date = new Date(alert.measuredAt.slice(0,10)+"T12:00:00");
    const value = alert.secondValue == null ? String(alert.value) : `${alert.value}/${alert.secondValue}`;
    return <ErrorBanner key={index} tone="warning" onDismiss={onDismiss}
      message={translate(`measurementAlerts.${alert.code}`, {value,unit:alert.unit,date:date.toLocaleDateString()})}/>;
  })}</View>;
}
