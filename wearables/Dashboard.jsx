import React, { useCallback, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  Text,
  View,
  Pressable,
  StyleSheet,
} from "react-native";
import {
  localDay,
  daysEnding,
  total,
  nightSleep,
  sleepIntervals,
  units,
  session,
} from "./core";
import { nativeProvider } from "./native";
import ServerPanel from "./ServerPanel";

const fields = [
  ["walking", "Recorded walking distance today", "مسافة المشي المسجّلة اليوم"],
  ["steps", "Steps today", "خطوات اليوم"],
  ["distance", "Distance today", "مسافة اليوم"],
  ["energy", "Active energy", "طاقة النشاط"],
  ["activity", "Active minutes", "دقائق النشاط"],
  ["workout", "Latest exercise session", "آخر جلسة تمرين"],
  ["pulse", "Latest heart rate", "آخر نبض"],
  ["resting", "Resting heart rate", "نبض الراحة"],
  ["sleep", "Last night’s sleep", "نوم الليلة الماضية"],
  ["weight", "Latest weight", "آخر وزن"],
  ["systolic", "Latest systolic pressure", "آخر ضغط انقباضي"],
  ["diastolic", "Latest diastolic pressure", "آخر ضغط انبساطي"],
  ["glucose", "Latest glucose", "آخر قراءة سكر"],
  ["oxygen", "Blood oxygen", "تشبع الأكسجين"],
];
const arUnits = {
  count: "خطوة",
  km: "كم",
  kcal: "سعرة",
  min: "دقيقة",
  bpm: "نبضة/د",
  kg: "كغ",
  mmHg: "ملم زئبق",
  "mg/dL": "ملغ/دل",
  "%": "٪",
};
const empty = { rows: [], syncedAt: null };
export default function Dashboard() {
  const [ar, language] = useState(
    Intl.DateTimeFormat().resolvedOptions().locale.startsWith("ar"),
  );
  const [provider, setProvider] = useState(null),
    [status, setStatus] = useState("idle"),
    [data, setData] = useState(empty),
    [busy, setBusy] = useState(false);
  const active = useRef(null),
    lock = useRef(false);
  const [server, setServer] = useState(null);
  const nativeGeneration = useRef(0);
  const resetProvider = useCallback(() => {
    nativeGeneration.current++;
    active.current = null;
    setProvider(null);
    setData(empty);
    setStatus("idle");
  }, []);
  const resetAccount = useCallback(() => {
    resetProvider();
    setServer(null);
  }, [resetProvider]);
  const showServer = useCallback((value) => setServer(value), []);
  const visible = server
    ? {
        rows: server.history.map((item) => ({
          ...item.record,
          provider: item.provider,
        })),
        syncedAt: server.overview.lastSuccessfulSync,
      }
    : data;
  const tx = (en, arabic) => (ar ? arabic : en),
    locale = ar ? "ar" : "en",
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = localDay(new Date(), zone),
    fmt = (v) =>
      v == null
        ? tx("No data", "لا توجد بيانات")
        : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v);
  const label = (s, style) => (
    <Text
      style={[
        styles.text,
        {
          textAlign: ar ? "right" : "left",
          writingDirection: ar ? "rtl" : "ltr",
        },
        style,
      ]}
    >
      {s}
    </Text>
  );
  const button = (s, fn, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={fn}
      style={[styles.button, disabled && { opacity: 0.5 }]}
    >
      {label(s, { color: "#fff", textAlign: "center" })}
    </Pressable>
  );
  async function sync(mode) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const generation = nativeGeneration.current;
    try {
      if (mode) {
        active.current = null;
        setData(empty);
        setProvider(null);
        const p =
          mode === "demo" && __DEV__
            ? require("./mock").mockProvider()
            : nativeProvider();
        const g = await p.connect();
        if (generation !== nativeGeneration.current) return;
        if (!g.length) throw Error("permission");
        active.current = session("local-preview", p);
        setProvider(p.name);
      }
      const next = await active.current.sync("local-preview");
      if (generation !== nativeGeneration.current) return;
      setData(next);
      setStatus(next.rows.length ? "connected" : "empty");
    } catch (e) {
      if (generation !== nativeGeneration.current) return;
      setData(active.current?.snapshot() ?? empty);
      setStatus(
        ["permission", "unavailable"].includes(e.message)
          ? e.message
          : "failed",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const msg = {
    idle: tx("Disconnected", "غير متصل"),
    connected: tx("Connected", "متصل"),
    empty: tx(
      "No accessible records. Check permissions and source app.",
      "لا توجد سجلات متاحة. تحقق من الأذونات وتطبيق المصدر.",
    ),
    permission: tx("Read permission required", "يلزم السماح بالقراءة"),
    unavailable: tx(
      "Health provider unavailable on this device",
      "خدمة الصحة غير متاحة على هذا الجهاز",
    ),
    failed: tx("Sync failed. Try again.", "تعذرت المزامنة. حاول مجددًا."),
  };
  const latest = (type) =>
    visible.rows
      .filter((r) => r.type === type)
      .sort((a, b) => Date.parse(b.end) - Date.parse(a.end))[0];
  return (
    <ScrollView
      style={{ backgroundColor: "#f4faf8" }}
      contentContainerStyle={[styles.page, { direction: ar ? "rtl" : "ltr" }]}
    >
      {button(ar ? "English" : "العربية", () => language(!ar))}
      {label(tx("Health overview", "نظرة على صحتك"), styles.title)}
      <ServerPanel
        ar={ar}
        snapshot={data}
        provider={provider}
        zone={zone}
        nativeStatus={status}
        onAccount={resetAccount}
        onOverview={showServer}
        onDisconnect={resetProvider}
      />
      {server &&
        label(
          tx(
            "Showing saved server observations",
            "عرض القراءات المحفوظة على الخادم",
          ),
        )}
      {server &&
        server.overview.connections.map((connection) => (
          <View key={connection.provider}>
            {label(
              connection.provider +
                " · " +
                (connection.active
                  ? tx("Connected", "متصل")
                  : tx("Consent withdrawn", "الموافقة مسحوبة")),
            )}
          </View>
        ))}
      {label(
        provider === "Demo"
          ? tx("Development data · Demo", "بيانات تطوير تجريبية")
          : (provider ?? tx("Health provider", "مصدر البيانات")),
        styles.bold,
      )}
      {label(msg[status])}
      {label(
        tx("Last sync", "آخر مزامنة") +
          " · " +
          (visible.syncedAt
            ? new Date(visible.syncedAt).toLocaleString(locale)
            : "—"),
      )}
      {button(
        busy
          ? tx("Syncing…", "جارٍ المزامنة…")
          : status === "permission"
            ? tx("Review permissions", "مراجعة الأذونات")
            : provider
              ? tx("Sync now", "مزامنة الآن")
              : tx("Connect health provider", "ربط تطبيق الصحة"),
        () => sync(provider && status !== "permission" ? null : "native"),
        busy,
      )}
      {__DEV__ &&
        !server &&
        !provider &&
        button(
          tx("Preview development data", "عرض بيانات تجريبية"),
          () => sync("demo"),
          busy,
        )}
      {provider &&
        !server &&
        button(
          tx("Disconnect and clear", "قطع الاتصال ومسح البيانات"),
          () => {
            active.current = null;
            setProvider(null);
            setData(empty);
            setStatus("idle");
          },
          busy,
        )}
      {fields.map(([type, en, arabic]) => {
        const daily = [
          "steps",
          "walking",
          "distance",
          "energy",
          "activity",
        ].includes(type);
        const agg = daily
          ? server
            ? server.overview.dailyTotals.find((item) => item.type === type)
                ?.total
            : total(visible.rows, type, today, zone)
          : null;
        const matching =
          type === "sleep"
            ? sleepIntervals(visible.rows, today, zone)
            : visible.rows.filter((x) => x.type === type);
        const r = type === "sleep" ? matching.at(-1) : latest(type),
          v = daily
            ? agg.value
            : type === "sleep"
              ? nightSleep(visible.rows, today, zone)
              : r?.value;
        const sources = daily
          ? [
              ...new Set(
                matching
                  .filter((x) => localDay(x.end, zone) === today)
                  .map((x) => x.source),
              ),
            ].join(", ")
          : type === "sleep"
            ? [...new Set(matching.map((x) => x.source))].join(", ")
            : r?.source;
        return (
          <View key={type} style={styles.card}>
            {label(tx(en, arabic), styles.bold)}
            {label(
              fmt(v) +
                (v == null
                  ? ""
                  : " " + (ar ? arUnits[units[type]] : units[type])),
              styles.value,
            )}
            {!!sources && label(sources)}
            {!daily && r && label(new Date(r.end).toLocaleString(locale))}
            {type === "distance" &&
              label(
                Platform.OS === "ios"
                  ? tx("Walking and running combined", "المشي والجري معًا")
                  : tx("All recorded movement", "إجمالي الحركة المسجلة"),
              )}
            {(agg?.skipped > 0 || agg?.partial) &&
              label(
                tx(
                  "Partial total · recorded intervals only",
                  "مجموع جزئي · الفترات المسجّلة فقط",
                ),
              )}
          </View>
        );
      })}
      <View style={styles.card}>
        {label(
          tx("Steps · last seven days", "الخطوات خلال آخر سبعة أيام"),
          styles.bold,
        )}
        {daysEnding(today).map((d, index) => (
          <View key={d}>
            {label(
              d +
                "   " +
                fmt(
                  server
                    ? server.overview.steps[index].value
                    : total(visible.rows, "steps", d, zone).value,
                ),
            )}
          </View>
        ))}
        {server &&
          label(
            tx(
              "Observed intervals only · daily coverage may be incomplete",
              "الفترات المسجّلة فقط · تغطية اليوم قد تكون ناقصة",
            ),
          )}
      </View>
      {label(
        tx(
          "Records stay in memory on this device until you disconnect or close the preview.",
          "تبقى السجلات في ذاكرة هذا الجهاز حتى قطع الاتصال أو إغلاق المعاينة.",
        ),
      )}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    padding: 18,
    paddingTop: 54,
    paddingBottom: 40,
    gap: 10,
  },
  text: { fontSize: 15, color: "#344744" },
  title: { fontSize: 30, fontWeight: "700", color: "#0F7A82" },
  bold: { fontWeight: "700" },
  value: { fontSize: 23, color: "#0F7A82" },
  button: { backgroundColor: "#0F7A82", padding: 12, borderRadius: 12 },
  card: { backgroundColor: "white", borderRadius: 16, padding: 16, gap: 5 },
});
