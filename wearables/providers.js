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
export function androidProvider(api) {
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
      await api.requestPermission(
        Object.keys(android).map((recordType) => ({
          recordType,
          accessType: "read",
        })),
      );
      return readGrants();
    },
    grants: readGrants,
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
              device: r.metadata.device?.model ?? null,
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
                for (const s of r.segments ?? []) {
                  const known = Object.entries(
                    api.ExerciseSegmentType ?? {},
                  ).some(
                    ([name, id]) =>
                      id === s.segmentType &&
                      !["UNKNOWN", "PAUSE", "REST"].includes(name),
                  );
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
                for (const s of r.stages ?? [])
                  if ([2, 4, 5, 6].includes(s.stage))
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
