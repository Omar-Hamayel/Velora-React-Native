// REC-10: translated "Used in recommendations" reasons, feedback history and Arabic coverage of the new keys.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { latestFeedback, type FeedbackEntry } from "../src/api/v3Api";
import { i18n, resources } from "../src/localization/core";
import { reasonKey, reasonText } from "../src/wearables/reasonText";

function leaves(node: unknown, prefix = ""): string[] {
  if (node === null || typeof node !== "object") return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

afterEach(async () => { await i18n.changeLanguage("en"); });

describe("wearable reason text", () => {
  it("translates every known Backend sentence and keeps an unknown one in English", async () => {
    expect(reasonKey("used")).toBe("used");
    expect(reasonKey("no activity sample from Apple Health, which does not reveal denied access")).toBe("appleActivityUnknown");
    expect(reasonText("a new reason the app does not know yet")).toBe("a new reason the app does not know yet");
    expect(reasonText(null)).toBe("");
    await i18n.changeLanguage("ar");
    const ar = reasonText("dashboard and monitoring only");
    expect(ar).not.toBe("dashboard and monitoring only");
    expect(/[؀-ۿ]/.test(ar)).toBe(true);
  });
  it("translates the not-used-now prefix with its blocked code", async () => {
    const en = reasonText("not used now: pilot policy real records");
    expect(en.length).toBeGreaterThan(0);
    await i18n.changeLanguage("ar");
    expect(/[؀-ۿ]/.test(reasonText("not used now: pilot policy real records"))).toBe(true);
  });
});

describe("feedback history", () => {
  it("keeps the newest entry per item from a newest-first list", () => {
    const e = (item_id: string, action: FeedbackEntry["action"], recorded_at: string) =>
      ({ item_id, category: "daily_habits" as const, candidate_id: "c", name_en: "n", name_ar: "ن", action, rating: null, recorded_at }) as FeedbackEntry;
    const out = latestFeedback([e("a", "declined", "2026-12-13T08:00:00Z"), e("b", "completed", "2026-12-13T07:00:00Z"),
      e("a", "accepted", "2026-12-12T08:00:00Z")]);
    expect(Object.keys(out).sort()).toEqual(["a", "b"]);
    expect(out.a.action).toBe("declined");
  });
});

describe("REC-10 keys", () => {
  it("has an Arabic value for every new English key", () => {
    const en = resources.en.translation as Record<string, any>;
    const ar = resources.ar.translation as Record<string, any>;
    const sections = [["wearables", "reasons"], ["v3", "activity"], ["v3", "specialists"]];
    for (const path of sections) {
      const enNode = path.reduce((n, k) => n?.[k], en as any);
      const arNode = path.reduce((n, k) => n?.[k], ar as any);
      expect(enNode).toBeTruthy();
      expect(leaves(arNode).sort()).toEqual(leaves(enNode).sort());
    }
    for (const k of ["permissions", "noPermissions", "permissionsApple", "appleDenialNote"])
      expect(typeof ar.wearables[k]).toBe("string");
  });
});
