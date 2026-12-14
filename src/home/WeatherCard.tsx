// REC-12B: compact weather card. Real Open-Meteo conditions from the Backend, only after the user shares an approximate
// location (existing consent flow); nothing is shown or assumed otherwise. States: loading, location not shared,
// permission denied, unavailable, refresh error, ready. Weather is environmental context for outdoor activity
// suggestions only; medical safety restrictions are shown elsewhere and never mixed in here.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { getWeatherConsent, setWeatherConsent, type WeatherState } from "../api/authApi";
import { rememberedWeatherConsent, rememberWeatherConsent, shareWeatherLocation, WeatherLocationError } from "../context/weather";
import { weatherIcon, zoneCity } from "../v3/experience";
import { Card, COLORS, IconButton, s } from "../v3/ui";

type Phase = "loading" | "off" | "ready" | "unavailable" | "error";
const REFRESH_MS = 15 * 60 * 1000;

export default function WeatherCard({ situation, onChanged }: { situation?: Record<string, unknown> | null; onChanged?: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const [phase, setPhase] = useState<Phase>("loading");
  const [w, setW] = useState<WeatherState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const lastShare = useRef(0);
  const mounted = useRef(true);

  const apply = (st: WeatherState) => {
    if (!mounted.current) return;
    setW(st);
    setUpdatedAt(new Date());
    setPhase(!st.weatherConsent ? "off" : st.weatherAvailable ? "ready" : "unavailable");
  };

  const load = useCallback(async (force = false) => {
    setError(null);
    try {
      const st = await getWeatherConsent();
      // a consented location is refreshed silently (no permission prompt) at most every 15 minutes
      if ((st.weatherConsent || await rememberedWeatherConsent()) && (force || Date.now() - lastShare.current > REFRESH_MS)) {
        lastShare.current = Date.now();
        try { apply(await shareWeatherLocation(undefined, false)); return; }
        catch (e) {
          if (force && mounted.current) setError(e instanceof WeatherLocationError ? translate(`recommendationUi.weatherErrors.${e.code}`) : (e as Error).message);
        }
      }
      apply(st);
    } catch (e) {
      if (!mounted.current) return;
      setPhase(prev => (prev === "loading" ? "error" : prev));
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);

  const refresh = async () => { setBusy(true); await load(true); setBusy(false); onChanged?.(); };
  const enable = async () => {
    setBusy(true); setError(null);
    try { const st = await shareWeatherLocation(); await rememberWeatherConsent(st.weatherConsent); lastShare.current = Date.now(); apply(st); onChanged?.(); }
    catch (e) { setError(e instanceof WeatherLocationError ? translate(`recommendationUi.weatherErrors.${e.code}`) : (e as Error).message); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true);
    try { const st = await setWeatherConsent(false); await rememberWeatherConsent(false); apply(st); onChanged?.(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const outdoor = situation?.outdoor_available;
  const reason = typeof situation?.outdoor_reason === "string" ? situation.outdoor_reason : null;
  const condition = w?.weatherCondition ? translate(`experience.weather.${String(w.weatherCondition).toLowerCase()}`,
    { defaultValue: translate(`v3.today.weather.${w.weatherCondition}`, { defaultValue: String(w.weatherCondition) }) }) : null;
  const place = zoneCity(w?.timeZoneId);
  const time = updatedAt?.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });

  return (
    <Card style={{ paddingVertical: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }} testID="weather-card">
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: phase === "ready" ? "#FFF5DB" : "#F1F3F3",
                       alignItems: "center", justifyContent: "center" }}>
          {phase === "loading" ? <ActivityIndicator color={COLORS.teal} />
            : <Ionicons name={(phase === "ready" ? weatherIcon(w?.weatherCondition, w?.isDaytime) : "location-outline") as any} size={24}
                color={phase === "ready" ? "#D69E2E" : COLORS.grayLight} />}
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          {phase === "ready" && <>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text style={{ fontSize: 22, fontWeight: "800", color: COLORS.black }} contentDirection="ltr">
                {typeof w?.temperatureC === "number" ? `${Math.round(w.temperatureC)}°C` : "–"}</Text>
              {!!condition && <Text style={s.muted}>{condition}</Text>}
            </View>
            <Text style={s.caption} numberOfLines={1}>{[place, time ? translate("experience.updated", { time }) : null].filter(Boolean).join(" · ")}</Text>
          </>}
          {phase === "off" && <>
            <Text style={s.h3}>{translate("experience.weatherCard.offTitle")}</Text>
            <Text style={s.caption}>{translate("experience.weatherCard.offText")}</Text>
          </>}
          {phase === "unavailable" && <>
            <Text style={s.h3}>{translate("experience.weatherCard.unavailableTitle")}</Text>
            <Text style={s.caption}>{translate("experience.weatherCard.unavailableText")}</Text>
          </>}
          {phase === "error" && <Text style={s.h3}>{translate("experience.weatherCard.errorTitle")}</Text>}
          {phase === "loading" && <Text style={s.caption}>{translate("experience.weatherCard.loading")}</Text>}
        </View>
        {phase === "off"
          ? <TouchableOpacity accessibilityRole="button" onPress={() => void enable()} disabled={busy}
              style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: COLORS.teal, opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: COLORS.white, fontWeight: "700", fontSize: 12 }}>{translate("experience.weatherCard.enable")}</Text>
            </TouchableOpacity>
          : phase !== "loading" && <IconButton icon="refresh" label={translate("experience.weatherCard.refresh")} busy={busy} onPress={() => void refresh()} />}
      </View>
      {phase === "ready" && typeof outdoor === "boolean" && (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <Ionicons name={outdoor ? "walk-outline" : "home-outline"} size={14} color={outdoor ? COLORS.tealDark : COLORS.amber} />
          <Text style={[s.caption, { color: outdoor ? COLORS.tealDark : COLORS.amber, flex: 1 }]}>
            {outdoor ? translate("experience.weatherCard.outdoorYes")
              : translate("experience.weatherCard.outdoorNo", { why: reason ? translate(`v3.today.outdoorWhy.${reason}`, { defaultValue: reason }) : "" })}</Text>
        </View>)}
      {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}
      {(phase === "ready" || phase === "unavailable") && (
        <TouchableOpacity accessibilityRole="button" onPress={() => void disable()} disabled={busy} hitSlop={6} style={{ alignSelf: "flex-start" }}>
          <Text style={[s.caption, { color: COLORS.gray, textDecorationLine: "underline" }]}>{translate("experience.weatherCard.disable")}</Text>
        </TouchableOpacity>)}
    </Card>
  );
}
