import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCurrentUser, setWeatherConsent } from "../api/authApi";
import { Platform } from "react-native";

export class WeatherLocationError extends Error {
  constructor(public code: "permission" | "services" | "timeout" | "unavailable" | "insecure") { super(code); }
}

type Position = {coords:{latitude:number;longitude:number}};

// Only the consent bit is retained, scoped to the signed-in account; never coordinates.
export async function rememberedWeatherConsent():Promise<boolean> {
  const owner=getCurrentUser()?.userId;
  return owner ? await AsyncStorage.getItem(`velora.weather-consent.v1:${encodeURIComponent(owner)}`)==="true" : false;
}
export async function rememberWeatherConsent(enabled:boolean,owner=getCurrentUser()?.userId) {
  if(owner)await AsyncStorage.setItem(`velora.weather-consent.v1:${encodeURIComponent(owner)}`,String(enabled));
}

export function coarsePosition(latitude: number, longitude: number) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
    throw new Error("Invalid location");
  return {latitude:Math.round(latitude * 10) / 10,longitude:Math.round(longitude * 10) / 10};
}

type LocationProvider = {
  hasServicesEnabledAsync?: () => Promise<boolean>;
  getLastKnownPositionAsync?: (options:{maxAge:number;requiredAccuracy:number}) => Promise<Position|null>;
  getForegroundPermissionsAsync?: () => Promise<{status: string}>;
  requestForegroundPermissionsAsync: () => Promise<{status: string}>;
  getCurrentPositionAsync: (options: {accuracy: number}) => Promise<{coords:{latitude:number;longitude:number}}>;
  Accuracy: {Balanced:number};
};

/** Web permission requests must use geolocation itself: Safari may lack permissions.query. */
async function browserPosition(requestPermission:boolean): Promise<Position> {
  if (typeof window !== "undefined" && window.isSecureContext === false) throw new WeatherLocationError("insecure");
  if (typeof navigator === "undefined" || !navigator.geolocation) throw new WeatherLocationError("unavailable");
  if (!requestPermission) {
    const permission = await navigator.permissions?.query({name:"geolocation"}).catch(()=>null);
    if (permission?.state !== "granted") throw new WeatherLocationError("permission");
  }
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,
    error=>reject(new WeatherLocationError(error.code===1 ? "permission" : error.code===3 ? "timeout" : "unavailable")),
    {enableHighAccuracy:false,maximumAge:5*60*1000,timeout:20000}));
}

/** Foreground refresh after app consent; only an explicit action may ask OS permission. */
export async function shareWeatherLocation(provider?: LocationProvider, requestPermission = true) {
  const owner=getCurrentUser()?.userId;
  async function send(position:Position) {
    if(getCurrentUser()?.userId!==owner)throw new WeatherLocationError("unavailable");
    const result=await setWeatherConsent(true,coarsePosition(position.coords.latitude,position.coords.longitude));
    await rememberWeatherConsent(result.weatherConsent,owner);
    return result;
  }
  if (!provider && Platform.OS === "web") {
    const position = await browserPosition(requestPermission);
    return send(position);
  }
  const location = provider ?? await import("expo-location");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let permission=await location.getForegroundPermissionsAsync?.();
    if(permission?.status!=="granted" && requestPermission)permission=await location.requestForegroundPermissionsAsync();
    if (permission?.status !== "granted") throw new WeatherLocationError("permission");
    if (location.hasServicesEnabledAsync && !await location.hasServicesEnabledAsync()) throw new WeatherLocationError("services");
    const recent = await location.getLastKnownPositionAsync?.({maxAge:5*60*1000,requiredAccuracy:10000}).catch(()=>null);
    const position = recent ?? await Promise.race([
      location.getCurrentPositionAsync({accuracy:location.Accuracy.Balanced}),
      new Promise<never>((_,reject) => {timer=setTimeout(() => reject(new WeatherLocationError("timeout")),20000);})
    ]);
    return await send(position);
  } catch (error) {
    if(error instanceof WeatherLocationError) throw error;
    const code=String((error as {code?:unknown})?.code ?? "");
    if(/LOCATION|FOREGROUND.*PERMISSION/.test(code)) {
      throw new WeatherLocationError(/UNAUTHORIZED|PERMISSION/.test(code) ? "permission" :
        /SERVICES_DISABLED|SETTINGS_UNSATISFIED/.test(code) ? "services" : /TIMEOUT/.test(code) ? "timeout" : "unavailable");
    }
    throw error;
  } finally {if (timer) clearTimeout(timer);}
}
