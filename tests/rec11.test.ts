import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { memoryQueueStore } from "../wearables/queueStorage";
import { createHealthSync, errorCode } from "../wearables/healthSync";
import { detectCapability } from "../wearables/capability";
import { nativeHealthCapability, nativeProvider } from "../wearables/native";
import { fakeWearableApi } from "./helpers/wearableApi";

// REC-11: Expo Go compatibility. Inside Expo Go the phone's health app cannot be read: the native adapters report
// "expo_go" before any native health module loads, the server dashboard still loads, and nothing is withdrawn.

describe("runtime capability", () => {
  it("detects Expo Go, a native build, and a failing check", () => {
    expect(detectCapability(() => true)).toBe("expo_go");
    expect(detectCapability(() => false)).toBe("native");
    expect(detectCapability(() => { throw Error("no expo"); })).toBe("native");
  });

  it("web and tests have no phone health app", () => {
    expect(nativeHealthCapability()).toBe("unavailable");
    expect(() => nativeProvider()).toThrow("unavailable");
  });

  it("maps Expo Go and native linking errors to user-safe codes", () => {
    expect(errorCode(Error("expo_go"))).toBe("expo_go");
    expect(errorCode(Error("The package 'react-native-health-connect' doesn't seem to be linked. Make sure: ..."))).toBe("unavailable");
    expect(errorCode(Error("NitroModules are not supported in Expo Go!"))).toBe("unavailable");
    expect(errorCode(Error("network down"))).toBe("offline");
  });
});

describe("Expo Go: server dashboard without the native provider", () => {
  function expoGoApp(api = fakeWearableApi()) {
    const userId = randomUUID();
    let nativeCalls = 0;
    const sync = createHealthSync({
      getToken: () => api.token(userId),
      getUser: () => ({ userId }),
      baseUrl: () => api.base,
      storage: memoryQueueStore(),
      uuid: randomUUID,
      nativeProvider: () => { nativeCalls++; throw Error("expo_go"); },
      platformProvider: "Apple Health",
      fetcher: api.fetch,
      zone: () => "UTC",
    });
    return { sync, api, calls: () => nativeCalls };
  }

  it("loads the stored dashboard without touching the native provider", async () => {
    const t = expoGoApp();
    const overview = await t.sync.load();
    expect(overview).toBeTruthy();
    expect(t.calls()).toBe(0);
    expect(t.sync.state().error).toBeNull();
  });

  it("a connect attempt in Expo Go reports expo_go and keeps the dashboard usable", async () => {
    const t = expoGoApp();
    await expect(t.sync.connect()).rejects.toThrow("expo_go");
    expect(t.sync.state().error).toBe("expo_go");
    await t.sync.load();
    expect(t.sync.state().error).toBeNull();
  });
});

describe("Expo Go explanation is translated", () => {
  for (const lang of ["en", "ar"]) {
    it(lang, () => {
      const json = JSON.parse(readFileSync(`src/localization/locales/${lang}.json`, "utf8"));
      expect(json.wearables.status.expo_go).toMatch(/Expo Go/);
      expect(json.wearables.expoGoNote).toMatch(/Expo Go/);
    });
  }
});

// REC-11 (REC-10 item 6): the signed Q05 pre-start glucose check reaches the screen. The Agent already returned it as
// "before_starting"; the app now lists the unmet checks under "Before you start".
import { beforeStarting, directTodaySafety } from "../src/v3/display";
import { todaySafety } from "../src/v3/plan";

describe("before you start", () => {
  const q05 = { question: "Q05", check: "glucose within 30 minutes before starting", satisfied: false,
    en: "Check your glucose within 30 minutes before you start.", ar: "افحص السكر خلال 30 دقيقة قبل البدء." };
  it("lists only unmet checks, in the selected language", () => {
    expect(beforeStarting([q05, { ...q05, satisfied: true, en: "done" }], "en")).toEqual([q05.en]);
    expect(beforeStarting([q05], "ar")).toEqual([q05.ar]);
    expect(beforeStarting(null, "en")).toEqual([]);
  });
  it("direct recommendations and plans carry the request with no findings", () => {
    const t = { status: "per_plan", allowed: true, messages: [], before_starting: [q05] };
    expect(directTodaySafety({ safety: { exercise_today: t } }, "en")?.before).toEqual([q05.en]);
    expect(todaySafety({ release: { safety: { exercise_today: t } } }, "ar")?.before).toEqual([q05.ar]);
  });
  it("is translated", () => {
    for (const lang of ["en", "ar"]) {
      const json = JSON.parse(readFileSync(`src/localization/locales/${lang}.json`, "utf8"));
      expect(json.v3.plan.beforeStarting).toBeTruthy();
    }
  });
});
