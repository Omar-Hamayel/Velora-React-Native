// REC-09C: one VeLora app with the wearable integration built in. app.json keeps the existing settings and plugins;
// this file adds what HealthKit and Health Connect need (native modules, read permissions, development client and
// secure storage). Identifiers default to development identifiers until the owner chooses the release identity:
//   VELORA_IOS_BUNDLE_ID, VELORA_ANDROID_PACKAGE
//   EXPO_PUBLIC_ALLOW_LOCAL_HTTP=true   cleartext HTTP to a LAN development Backend (development builds only)
const HEALTH_CONNECT_READ = [
  "STEPS",
  "DISTANCE",
  "ACTIVE_CALORIES_BURNED",
  "EXERCISE",
  "HEART_RATE",
  "RESTING_HEART_RATE",
  "SLEEP",
  "WEIGHT",
  "BLOOD_PRESSURE",
  "BLOOD_GLUCOSE",
  "OXYGEN_SATURATION",
  "HEALTH_DATA_IN_BACKGROUND",
].map((p) => "android.permission.health.READ_" + p);

const pluginName = (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin);

module.exports = ({ config }) => {
  const added = [
    ["./plugins/withShortNativePaths.cjs", { ninjaPath: process.env.VELORA_NINJA }],
    [
      "@kingstinct/react-native-healthkit",
      {
        background: false,
        NSHealthShareUsageDescription:
          "VeLora reads the health records you choose, to show your dashboard and personalise your recommendations.",
        NSHealthUpdateUsageDescription: false,
      },
    ],
    "react-native-health-connect",
    "expo-dev-client",
    "expo-secure-store",
    // REC13B-W: scheduled background synchronisation of the health platform (WorkManager / BGTaskScheduler)
    "expo-background-task",
    [
      "expo-build-properties",
      {
        android: {
          minSdkVersion: 28,
          usesCleartextTraffic: process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP === "true",
        },
      },
    ],
  ];
  const existing = config.plugins ?? [];
  const names = new Set(existing.map(pluginName));
  return {
    ...config,
    name: "VeLora",
    ios: {
      ...config.ios,
      bundleIdentifier: process.env.VELORA_IOS_BUNDLE_ID || "org.velora.app.dev",
    },
    android: {
      ...config.android,
      package: process.env.VELORA_ANDROID_PACKAGE || "org.velora.app.dev",
      permissions: [
        ...new Set([...(config.android?.permissions ?? []), ...HEALTH_CONNECT_READ]),
      ],
    },
    plugins: [
      ...existing,
      ...added.filter((plugin) => !names.has(pluginName(plugin))),
    ],
  };
};
