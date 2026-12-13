module.exports = ({ config }) =>
  process.env.EXPO_PUBLIC_WEARABLE_PREVIEW !== "1"
    ? config
    : {
        ...config,
        name: "VeLora Health Preview",
        slug: "velora-health-preview",
        updates: { enabled: false },
        ios: {
          ...config.ios,
          bundleIdentifier: "org.velora.wearables.preview",
        },
        android: {
          ...config.android,
          package: "org.velora.wearables.preview",
          permissions: [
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
          ].map((p) => "android.permission.health.READ_" + p),
        },
        plugins: [
          [
            "@kingstinct/react-native-healthkit",
            {
              background: false,
              NSHealthShareUsageDescription:
                "Read selected health records for your private VeLora dashboard.",
              NSHealthUpdateUsageDescription: false,
            },
          ],
          "react-native-health-connect",
          "expo-dev-client",
          "expo-secure-store",
          [
            "expo-build-properties",
            {
              android: {
                minSdkVersion: 28,
                usesCleartextTraffic:
                  process.env.EXPO_PUBLIC_WEARABLE_ALLOW_HTTP === "1",
              },
            },
          ],
        ],
      };
