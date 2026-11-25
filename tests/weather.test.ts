import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("react-native",()=>({Platform:{OS:"web"}}));
vi.mock("@react-native-async-storage/async-storage",()=>({default:{getItem:vi.fn(async()=>null),setItem:vi.fn(),removeItem:vi.fn()}}));
import { coarsePosition, shareWeatherLocation, rememberedWeatherConsent, rememberWeatherConsent } from "../src/context/weather";
import { getWeatherConsent, setWeatherConsent, setCurrentUser } from "../src/api/authApi";
import AsyncStorage from "@react-native-async-storage/async-storage";

const fetchMock=vi.fn();
beforeEach(()=>{fetchMock.mockReset();vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);setCurrentUser(null);vi.stubGlobal("fetch",fetchMock);});
afterEach(()=>vi.unstubAllGlobals());
it("rounds coordinates before transmission and rejects malformed locations",()=>{
  expect(coarsePosition(31.53261,35.09982)).toEqual({latitude:31.5,longitude:35.1});
  expect(()=>coarsePosition(NaN,0)).toThrow();
  expect(()=>coarsePosition(91,0)).toThrow();
});
it("never obtains or sends location after permission is denied",async()=>{
  const locate=vi.fn();
  await expect(shareWeatherLocation({requestForegroundPermissionsAsync:async()=>({status:"denied"}),getCurrentPositionAsync:locate,Accuracy:{Balanced:3}})).rejects.toThrow();
  expect(locate).not.toHaveBeenCalled();expect(fetchMock).not.toHaveBeenCalled();
});
it("sends only consent and coarse coordinates to the authenticated backend",async()=>{
  fetchMock.mockResolvedValue(new Response(JSON.stringify({weatherConsent:true}),{status:200}));
  await shareWeatherLocation({requestForegroundPermissionsAsync:async()=>({status:"granted"}),getCurrentPositionAsync:async()=>({coords:{latitude:31.53261,longitude:35.09982}}),Accuracy:{Balanced:3}});
  const [url,options]=fetchMock.mock.calls[0];
  expect(url).toContain("/api/AI/recommendations/context");
  expect(JSON.parse(options.body)).toEqual({useWeather:true,latitude:31.5,longitude:35.1});
});
it("can query consent and revoke without coordinates",async()=>{
  fetchMock.mockImplementation(async()=>new Response(JSON.stringify({weatherConsent:false}),{status:200}));
  await getWeatherConsent();await setWeatherConsent(false);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({useWeather:false});
});

it("refreshes an already permitted location without requesting permission again",async()=>{
  fetchMock.mockResolvedValue(new Response(JSON.stringify({weatherConsent:true}),{status:200}));
  const prompt=vi.fn();
  await shareWeatherLocation({getForegroundPermissionsAsync:async()=>({status:"granted"}),
    requestForegroundPermissionsAsync:prompt,Accuracy:{Balanced:3},
    getCurrentPositionAsync:async()=>({coords:{latitude:31.5,longitude:35.1}})},false);
  expect(prompt).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledOnce();
});
it("reuses granted native permission even on the explicit weather action",async()=>{
  fetchMock.mockResolvedValue(new Response(JSON.stringify({weatherConsent:true}),{status:200}));
  const prompt=vi.fn();
  await shareWeatherLocation({getForegroundPermissionsAsync:async()=>({status:"granted"}),requestForegroundPermissionsAsync:prompt,
    Accuracy:{Balanced:3},getCurrentPositionAsync:async()=>({coords:{latitude:31.5,longitude:35.1}})});
  expect(prompt).not.toHaveBeenCalled();
});
it("remembers only account-scoped consent, and records explicit revocation",async()=>{
  setCurrentUser({userId:"consent-owner",fullName:"Synthetic",email:"test@example.invalid"});
  await rememberWeatherConsent(true);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith("velora.weather-consent.v1:consent-owner","true");
  vi.mocked(AsyncStorage.getItem).mockImplementation(async key=>key.endsWith(":consent-owner") ? "true" : null);
  expect(await rememberedWeatherConsent()).toBe(true);
  setCurrentUser({userId:"other-owner",fullName:"Synthetic",email:"test@example.invalid"});
  expect(await rememberedWeatherConsent()).toBe(false);
  await rememberWeatherConsent(false);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith("velora.weather-consent.v1:other-owner","false");
});

it("does not re-prompt or obtain a location when permission was revoked",async()=>{
  const prompt=vi.fn(),locate=vi.fn();
  await expect(shareWeatherLocation({getForegroundPermissionsAsync:async()=>({status:"denied"}),
    requestForegroundPermissionsAsync:prompt,Accuracy:{Balanced:3},getCurrentPositionAsync:locate},false)).rejects.toThrow();
  expect(prompt).not.toHaveBeenCalled();expect(locate).not.toHaveBeenCalled();expect(fetchMock).not.toHaveBeenCalled();
});

it("uses browser geolocation even when the permissions-query API is unavailable",async()=>{
  fetchMock.mockResolvedValue(new Response(JSON.stringify({weatherConsent:true}),{status:200}));
  const locate=vi.fn((success:any)=>success({coords:{latitude:31.5326,longitude:35.0998}}));
  vi.stubGlobal("window",{isSecureContext:true});
  vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:locate}});
  await shareWeatherLocation();
  expect(locate).toHaveBeenCalledOnce();
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({useWeather:true,latitude:31.5,longitude:35.1});
});
it.each([[1,"permission"],[2,"unavailable"],[3,"timeout"]])("reports browser location error %s accurately",async(code,expected)=>{
  vi.stubGlobal("window",{isSecureContext:true});
  vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:(_:any,failure:any)=>failure({code})}});
  await expect(shareWeatherLocation()).rejects.toMatchObject({code:expected});
  expect(fetchMock).not.toHaveBeenCalled();
});
it("explains insecure LAN browser access without requesting coordinates",async()=>{
  vi.stubGlobal("window",{isSecureContext:false});
  await expect(shareWeatherLocation()).rejects.toMatchObject({code:"insecure"});
  expect(fetchMock).not.toHaveBeenCalled();
});
it("does not prompt automatically on browsers without permission-query support",async()=>{
  const locate=vi.fn();vi.stubGlobal("window",{isSecureContext:true});
  vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:locate}});
  await expect(shareWeatherLocation(undefined,false)).rejects.toMatchObject({code:"permission"});
  expect(locate).not.toHaveBeenCalled();expect(fetchMock).not.toHaveBeenCalled();
});
it("reports disabled native location services before obtaining or transmitting coordinates",async()=>{
  const locate=vi.fn();
  await expect(shareWeatherLocation({requestForegroundPermissionsAsync:async()=>({status:"granted"}),
    hasServicesEnabledAsync:async()=>false,getCurrentPositionAsync:locate,Accuracy:{Balanced:3}})).rejects.toMatchObject({code:"services"});
  expect(locate).not.toHaveBeenCalled();expect(fetchMock).not.toHaveBeenCalled();
});
it("uses only a recent bounded-accuracy native position after permission",async()=>{
  fetchMock.mockResolvedValue(new Response(JSON.stringify({weatherConsent:true}),{status:200}));
  const cached=vi.fn(async()=>({coords:{latitude:31.5326,longitude:35.0998}})),locate=vi.fn();
  await shareWeatherLocation({requestForegroundPermissionsAsync:async()=>({status:"granted"}),
    getLastKnownPositionAsync:cached,getCurrentPositionAsync:locate,Accuracy:{Balanced:3}});
  expect(cached).toHaveBeenCalledWith({maxAge:300000,requiredAccuracy:10000});
  expect(locate).not.toHaveBeenCalled();expect(fetchMock).toHaveBeenCalledOnce();
});

it.each([["ERR_LOCATION_SERVICES_DISABLED","services"],["ERR_LOCATION_SETTINGS_UNSATISFIED","services"],
  ["ERR_LOCATION_UNAUTHORIZED","permission"],["ERR_LOCATION_UNAVAILABLE","unavailable"]])("maps native %s to actionable feedback",async(code,expected)=>{
  await expect(shareWeatherLocation({requestForegroundPermissionsAsync:async()=>({status:"granted"}),
    getCurrentPositionAsync:async()=>{throw Object.assign(new Error("Native failure"),{code});},Accuracy:{Balanced:3}})).rejects.toMatchObject({code:expected});
  expect(fetchMock).not.toHaveBeenCalled();
});
