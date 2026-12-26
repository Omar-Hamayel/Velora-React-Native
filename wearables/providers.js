import { units } from "./core";
const android = {
  Steps: ["steps"],
  Distance: ["distance"],
  ActiveCaloriesBurned: ["energy"],
  ExerciseSession: ["workout", "activity"],
  HeartRate: ["pulse"],
  RestingHeartRate: ["resting"],
  SleepSession: ["sleepSession", "sleep"],
  Weight: ["weight"],
  BloodPressure: ["systolic", "diastolic"],
  BloodGlucose: ["glucose"],
  OxygenSaturation: ["oxygen"],
};
// REC13B-W: Health Connect has no "active minutes" record. Active minutes come from the active segments of an exercise
// session; a session recorded without segments (common for Samsung Health workouts) counts its own duration, less any
// pause or rest segment, only for continuous aerobic session types. Other session types stay dashboard-only workouts.
const AEROBIC_SESSIONS = [
  "BIKING", "BIKING_STATIONARY", "ELLIPTICAL", "HIKING", "ROWING", "ROWING_MACHINE", "RUNNING", "RUNNING_TREADMILL",
  "STAIR_CLIMBING", "STAIR_CLIMBING_MACHINE", "SWIMMING_OPEN_WATER", "SWIMMING_POOL", "WALKING", "WHEELCHAIR",
];
const ASLEEP_STAGES = [2, 4, 5, 6]; // SLEEPING, LIGHT, DEEP, REM
const BACKGROUND_PERMISSION = { accessType: "read", recordType: "BackgroundAccessPermission" };

export function androidProvider(api) {
  const aerobic = new Set(
    AEROBIC_SESSIONS.map((name) => api.ExerciseType?.[name]).filter((x) => x !== undefined),
  );
  const segmentName = (id) => Object.entries(api.ExerciseSegmentType ?? {}).find(([, value]) => value === id)?.[0];
  const backgroundAvailable = async () => {
    try {
      return (await api.getFeatureStatus?.(api.HealthConnectFeature?.READ_HEALTH_DATA_IN_BACKGROUND ?? 1)) ===
        (api.FeatureStatus?.AVAILABLE ?? 2);
    } catch {
      return false;
    }
  };
  const readGrants = async () => {
    const granted = (await api.getGrantedPermissions())
      .filter((p) => p.accessType === "read")
      .flatMap((p) => android[p.recordType] || []);
    return granted.includes("distance") && granted.includes("workout")
      ? [...granted, "walking"]
      : granted;
  };
  return {
    name: "Health Connect",
    async connect() {
      if (!(await api.initialize())) throw Error("unavailable");
      const permissions = Object.keys(android).map((recordType) => ({
        recordType,
        accessType: "read",
      }));
      // Background reading (Health Connect feature, Android 14+): requested in the same sheet when the phone supports
      // it, so the app can also synchronise while it is closed. Without it only foreground synchronisation runs.
      if (await backgroundAvailable()) permissions.push(BACKGROUND_PERMISSION);
      await api.requestPermission(permissions);
      return readGrants();
    },
    grants: readGrants,
    /** Whether Health Connect lets this app read while it is in the background. */
    async backgroundGranted() {
      try {
        return (await api.getGrantedPermissions()).some(
          (p) => p.recordType === "BackgroundAccessPermission",
        );
      } catch {
        return false;
      }
    },
    /** The phone's Health Connect settings (data sources and app permissions). */
    openSettings() {
      api.openHealthConnectSettings?.();
    },
    // Reopen after an app restart without showing the permission sheet again.
    async resume() {
      if (!(await api.initialize())) throw Error("unavailable");
      return readGrants();
    },
    async changes(token, grants, from) {
      const recordTypes = Object.keys(android).filter((k) =>
        android[k].some((t) => grants.includes(t)),
      );
      let rescan = !token,
        page;
      do {
        page = await api.getChanges(
          token ? { changesToken: token } : { recordTypes },
        );
        if (page.changesTokenExpired) {
          page = await api.getChanges({ recordTypes });
          rescan = true;
        }
        if (
          page.deletionChanges.length ||
          page.upsertionChanges.some(
            ({ record }) =>
              Date.parse(record.startTime ?? record.time) < Date.parse(from),
          )
        )
          rescan = true;
        token = page.nextChangesToken;
      } while (page.hasMore);
      return { token, rescan };
    },
    async read(startTime, endTime, grants) {
      const out = [];
      for (const [kind, types] of Object.entries(android)) {
        if (!types.some((t) => grants.includes(t))) continue;
        let pageToken;
        do {
          const page = await api.readRecords(kind, {
            timeRangeFilter: { operator: "between", startTime, endTime },
            pageSize: 1000,
            pageToken,
          });
          for (const r of page.records) {
            const start = r.startTime ?? r.time,
              end = r.endTime ?? r.time;
            const base = {
              start,
              end,
              id: r.metadata.id,
              externalId: r.metadata.id,
              source: r.metadata.dataOrigin,
              // an app may record a device without a model; an empty name is "not given", not an invalid record
              device: r.metadata.device?.model?.trim() ? r.metadata.device.model : null,
              recordingMethod:
                ["unknown", "actively_recorded", "automatic", "manual"][
                  r.metadata.recordingMethod ?? 0
                ] ?? "unknown",
              sourceModifiedAt: r.metadata.lastModifiedTime,
            };
            const put = (type, value, extra = {}) =>
              out.push({ ...base, type, value, unit: units[type], ...extra });
            switch (kind) {
              case "Steps":
                put("steps", r.count);
                break;
              case "Distance":
                put("distance", r.distance.inKilometers, {
                  context: "all locomotion",
                });
                break;
              case "ActiveCaloriesBurned":
                put("energy", r.energy.inKilocalories);
                break;
              case "Weight":
                put("weight", r.weight.inKilograms);
                break;
              case "OxygenSaturation":
                put("oxygen", r.percentage);
                break;
              case "BloodGlucose":
                put("glucose", r.level.inMilligramsPerDeciliter, {
                  mealRelation:
                    [
                      "unknown",
                      "general",
                      "fasting",
                      "before_meal",
                      "after_meal",
                    ][r.relationToMeal ?? 0] ?? "unknown",
                });
                break;
              case "BloodPressure":
                put("systolic", r.systolic.inMillimetersOfMercury, {
                  pairId: base.externalId,
                });
                put("diastolic", r.diastolic.inMillimetersOfMercury, {
                  pairId: base.externalId,
                });
                break;
              case "RestingHeartRate":
                put("resting", r.beatsPerMinute);
                break;
              case "HeartRate":
                for (const s of r.samples)
                  put("pulse", s.beatsPerMinute, {
                    start: s.time,
                    end: s.time,
                    id: base.id + "@" + s.time,
                  });
                break;
              case "ExerciseSession":
                put("workout", (Date.parse(end) - Date.parse(start)) / 60000, {
                  exerciseType: r.exerciseType,
                  exercise: {
                    activityCode: String(r.exerciseType),
                    sessionId: base.externalId,
                  },
                });
                {
                  const segments = r.segments ?? [];
                  const minutes = (x) => (Date.parse(x.endTime) - Date.parse(x.startTime)) / 60000;
                  const active = segments.filter((x) => {
                    const name = segmentName(x.segmentType);
                    return name && !["UNKNOWN", "PAUSE", "REST"].includes(name);
                  });
                  if (!active.length && aerobic.has(r.exerciseType)) {
                    const paused = segments
                      .filter((x) => ["PAUSE", "REST"].includes(segmentName(x.segmentType)))
                      .reduce((sum, x) => sum + Math.max(0, minutes(x)), 0);
                    const value = (Date.parse(end) - Date.parse(start)) / 60000 - paused;
                    if (value > 0)
                      put("activity", value, {
                        id: base.id + "@session",
                        context: "aerobic exercise session without segments",
                        exercise: {
                          activityCode: String(r.exerciseType),
                          sessionId: base.externalId,
                        },
                      });
                  }
                }
                for (const s of r.segments ?? []) {
                  const name = segmentName(s.segmentType);
                  const known = !!name && !["UNKNOWN", "PAUSE", "REST"].includes(name);
                  if (known)
                    put(
                      "activity",
                      (Date.parse(s.endTime) - Date.parse(s.startTime)) / 60000,
                      {
                        start: s.startTime,
                        end: s.endTime,
                        id: base.id + "@" + s.startTime,
                        segment: s.segmentType,
                        exercise: {
                          activityCode: String(s.segmentType),
                          sessionId: base.externalId,
                        },
                      },
                    );
                }
                break;
              case "SleepSession":
                put(
                  "sleepSession",
                  (Date.parse(end) - Date.parse(start)) / 60000,
                  { sleep: { stage: null, sessionId: base.externalId } },
                );
                // A session recorded without stages is the sleep period itself (Health Connect); it counts as
                // asleep time. A staged session counts only its asleep stages (awake and out-of-bed are left out).
                if (!(r.stages ?? []).length)
                  put(
                    "sleep",
                    (Date.parse(end) - Date.parse(start)) / 60000,
                    {
                      id: base.id + "@session",
                      context: "sleep session without stages",
                      sleep: { stage: "unstaged", sessionId: base.externalId },
                    },
                  );
                for (const s of r.stages ?? [])
                  if (ASLEEP_STAGES.includes(s.stage))
                    put(
                      "sleep",
                      (Date.parse(s.endTime) - Date.parse(s.startTime)) / 60000,
                      {
                        start: s.startTime,
                        end: s.endTime,
                        id: base.id + "@" + s.startTime,
                        stage: s.stage,
                        sleep: {
                          stage: String(s.stage),
                          sessionId: base.externalId,
                        },
                      },
                    );
                break;
            }
          }
          pageToken = page.pageToken;
        } while (pageToken);
      }
      const walks = out.filter(
        (r) => r.type === "workout" && r.exerciseType === 79,
      );
      for (const r of out.filter((r) => r.type === "distance"))
        if (
          walks.some(
            (w) =>
              w.source === r.source &&
              Date.parse(w.start) <= Date.parse(r.start) &&
              Date.parse(r.end) <= Date.parse(w.end),
          )
        )
          out.push({
            ...r,
            type: "walking",
            context: "within walking session",
          });
      return out;
    },
  };
}
const quantities = {
  steps: ["StepCount", "count"],
  distance: ["DistanceWalkingRunning", "km"],
  energy: ["ActiveEnergyBurned", "kcal"],
  activity: ["AppleExerciseTime", "min"],
  pulse: ["HeartRate", "count/min"],
  resting: ["RestingHeartRate", "count/min"],
  weight: ["BodyMass", "kg"],
  systolic: ["BloodPressureSystolic", "mmHg"],
  diastolic: ["BloodPressureDiastolic", "mmHg"],
  glucose: ["BloodGlucose", "mg/dL"],
  oxygen: ["OxygenSaturation", "%"],
};
export function appleProvider(api) {
  let requested = false;
  const sleep = "HKCategoryTypeIdentifierSleepAnalysis";
  const grants = async () => (requested ? Object.keys(units) : []);
  return {
    name: "Apple Health",
    fullRefresh: true,
    grants,
    async connect() {
      if (!api.isHealthDataAvailable()) throw Error("unavailable");
      await api.requestAuthorization({
        toRead: [
          ...Object.values(quantities).map(
            ([id]) => "HKQuantityTypeIdentifier" + id,
          ),
          sleep,
          "HKWorkoutTypeIdentifier",
        ],
      });
      requested = true;
      return grants(); // Apple conceals per-type read denial.
    },
    // HealthKit shows no sheet again for types already decided, so resuming repeats the same request.
    async resume() {
      return this.connect();
    },
    /** The Health app (read access is changed there: Sharing > Apps > VeLora). */
    openSettings() {
      const { Linking } = require("react-native");
      Linking.openURL("x-apple-health://").catch(() => Linking.openSettings());
    },
    async read(from, to) {
      const opts = {
        limit: 0,
        filter: { date: { startDate: new Date(from), endDate: new Date(to) } },
      };
      const out = [];
      function put(type, r, value, extra = {}) {
        out.push({
          type,
          id: r.uuid,
          externalId: r.uuid,
          source: r.sourceRevision.source.bundleIdentifier,
          recordingMethod:
            r.metadata?.HKWasUserEntered === true ? "manual" : "unknown",
          device: r.device?.model ?? r.sourceRevision.productType ?? null,
          start: r.startDate,
          end: r.endDate,
          value,
          unit: units[type],
          ...extra,
        });
      }
      for (const [type, [suffix, unit]] of Object.entries(quantities)) {
        for (const r of await api.queryQuantitySamples(
          "HKQuantityTypeIdentifier" + suffix,
          { ...opts, unit },
        )) {
          put(type, r, type === "oxygen" ? r.quantity * 100 : r.quantity, {
            context: type === "distance" ? "walking and running" : null,
          });
        }
      }
      for (const r of await api.queryCategorySamples(sleep, opts)) {
        const duration = (+r.endDate - +r.startDate) / 60000;
        if (r.value === 0)
          put("sleepSession", r, duration, {
            sleep: { stage: "in_bed", sessionId: r.uuid },
          });
        if ([1, 3, 4, 5].includes(r.value))
          put("sleep", r, duration, {
            stage: r.value,
            sleep: { stage: String(r.value), sessionId: null },
          });
      }
      for (const r of await api.queryWorkoutSamples(opts)) {
        put("workout", r, r.duration.quantity / 60, {
          exerciseType: r.workoutActivityType,
          exercise: {
            activityCode: String(r.workoutActivityType),
            sessionId: r.uuid,
          },
        });
        if (r.workoutActivityType === 52 && r.totalDistance?.unit === "meters")
          put("walking", r, r.totalDistance.quantity, {
            unit: "m",
            context: "walking workout",
          });
      }
      return out;
    },
  };
}
