import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import * as api from "../src/api/authApi";
import * as v3 from "../src/api/v3Api";
import { categoryMessageKey, dataRequestLabel, fittRows, itemName, missingInformation, nutrientLine, parseGrams, precautions,
  reasons } from "../src/v3/display";
import { i18n, resources } from "../src/localization/core";

const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(async () => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); api.setAuthToken("synthetic-token"); await i18n.changeLanguage("en"); });

const item: v3.RecommendationItem = {
  id: "0b0b", candidate_id: "EXC-001", category: "exercise", name_en: "Brisk walking", name_ar: "المشي السريع",
  description_en: "Walking at a brisk pace.", description_ar: "المشي بخطى سريعة.", eligibility_status: "eligible_with_restrictions",
  rank: 1, ranking_score: 0.77, ranking_score_meaning: "preference and context fit only; not a measure of clinical suitability",
  review_status: "clinically_approved", test_only: false,
  restrictions: [{ code: "R1", text_en: "Check glucose before and after", text_ar: "افحص سكر الدم قبل التمرين وبعده" }],
  missing_information: [], personal_reasons: [{ en: "matches your preferences", ar: "يتوافق مع تفضيلاتك" }],
  measurement_explanations: [{ en: "Recorded blood pressure 138 mmHg", ar: "ضغط الدم المسجل 138" }], rule_explanations: [],
  fitt_vp: { frequency_per_week: { value: 4, bound: "maximum" }, session_minutes: { value: 27, bound: "maximum" },
             intensity: { value: null, status: "pending_specialist_review" }, type: { value: "aerobic" },
             progression: { value: null, status: "pending_specialist_review" } },
  medical_clearance: { user_status: "obtained", required_by_rule: [] }, contraindications: [],
};

describe("v3 display helpers", () => {
  it("chooses Arabic text with English fallback", () => {
    expect(itemName(item, "ar")).toBe("المشي السريع");
    expect(itemName({ ...item, name_ar: null }, "ar")).toBe("المشي السريع");
    expect(itemName({ ...item, name_en: "Unknown future activity", name_ar: null }, "ar")).toBe("Unknown future activity");
    expect(reasons(item, "ar")).toEqual(["يتوافق مع تفضيلاتك", "ضغط الدم المسجل 138"]);
  });
  it("shows only rule-set FITT-VP values and marks the rest pending", () => {
    const rows = fittRows(item);
    expect(rows.find(r => r.key === "frequency_per_week")).toEqual({ key: "frequency_per_week", value: "≤ 4", pending: false });
    expect(rows.find(r => r.key === "progression")?.pending).toBe(true);
    expect(fittRows({ ...item, fitt_vp: null })).toEqual([]);
  });
  it("lists precautions from rules only, including a clearance requirement", () => {
    expect(precautions(item, "en")).toEqual(["Check glucose before and after"]);
    const cleared = { ...item, medical_clearance: { required_by_rule: ["R-X"] } };
    expect(precautions(cleared, "en")).toContain("Requires medical clearance before starting.");
  });
  it("maps category statuses and data requests to localized messages", () => {
    expect(categoryMessageKey({ status: "no_approved_recommendation", items: [] })).toBe("v3.status.pendingReview");
    expect(categoryMessageKey({ status: "withheld_test_only", items: [] })).toBe("v3.status.withheld");
    expect(categoryMessageKey({ status: "recommendations_available", items: [item] })).toBeNull();
    expect(dataRequestLabel("fasting_glucose: last value is 180 days old (rule requires <= 45)").key).toBe("v3.measurement.fasting_glucose");
    expect(dataRequestLabel("medication list (class insulin)").key).toBe("v3.missing.medicationList");
    expect(missingInformation(null, { status: "information_required", items: [], data_requests: [{ item: "x" }, { item: "x" }] })).toEqual(["x"]);
  });
  it("keeps unknown nutrients unknown and never guesses grams", () => {
    expect(nutrientLine(null, "g", "en")).toBe("not available");
    expect(nutrientLine(657.04, "mg", "en")).toBe("657 mg");
    expect(parseGrams("١٥٠")).toBe(150);
    expect(parseGrams("150.5")).toBe(150.5);
    expect(parseGrams("abc")).toBeNull();
    expect(parseGrams("0")).toBeNull();
    expect(parseGrams("5000")).toBeNull();
  });
});

describe("v3 API client", () => {
  it("requests all four categories with the JWT and never sends a user id", async () => {
    fetchMock.mockResolvedValueOnce(ok({ run_id: "r", categories: {} }));
    await v3.getRecommendationsV3();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/v3/recommendations?categories=food%2Cexercise%2Cdaily_habits%2Cwellness");
    expect(init.headers.Authorization).toBe("Bearer synthetic-token");
    expect(String(url)).not.toContain("user");
  });
  it("sends feedback with an allowed action and rating", async () => {
    fetchMock.mockResolvedValueOnce(ok({ item_id: "i", action: "rated" }));
    await v3.sendRecommendationFeedback("i", "rated", 4);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "rated", rating: 4 });
  });
  it("uploads the photo as multipart through the Backend with XMLHttpRequest (not expo/fetch)", async () => {
    const sent: any[] = [];
    class FakeXhr {
      static last: FakeXhr; status = 0; responseText = ""; timeout = 0; headers: Record<string, string> = {}; url = "";
      upload: any = {}; onload: any; onerror: any; ontimeout: any;
      constructor() { FakeXhr.last = this; }
      open(_m: string, url: string) { this.url = url; }
      setRequestHeader(k: string, v: string) { this.headers[k] = v; }
      send(body: any) { sent.push(body); this.upload.onload?.(); this.status = 200;
        this.responseText = JSON.stringify({ analysis_id: "a", candidates: [], abstained: true, image_retained: false }); this.onload(); }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const stages: string[] = [];
    const r = await v3.analyzeFoodPhoto({ uri: "file:///var/x/photo.jpg", mimeType: "image/jpeg", name: "meal.jpg" }, false, st => stages.push(st));
    expect(FakeXhr.last.url).toContain("/api/v3/food/analyze");
    expect(sent[0]).toBeInstanceOf(FormData);
    expect(FakeXhr.last.headers.Authorization).toBe("Bearer synthetic-token");
    expect(Object.keys(FakeXhr.last.headers).map(k => k.toLowerCase())).not.toContain("content-type");   // boundary set by XHR
    expect(stages).toEqual(["uploading", "recognizing"]);
    expect(r.image_retained).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("maps a rate limit, a timeout and a dropped connection to specific messages", async () => {
    const make = (outcome: "429" | "timeout" | "network") => class {
      status = 0; responseText = ""; timeout = 0; upload: any = {}; onload: any; onerror: any; ontimeout: any;
      open() {} setRequestHeader() {}
      send() { if (outcome === "429") { this.status = 429; this.onload(); } else if (outcome === "timeout") this.ontimeout(); else this.onerror(); }
    };
    vi.stubGlobal("XMLHttpRequest", make("429"));
    await expect(v3.analyzeFoodPhoto({ uri: "file:///x.jpg" })).rejects.toMatchObject({ status: 429 });
    vi.stubGlobal("XMLHttpRequest", make("timeout"));
    await expect(v3.analyzeFoodPhoto({ uri: "file:///x.jpg" })).rejects.toMatchObject({ status: 504 });
    vi.stubGlobal("XMLHttpRequest", make("network"));
    await expect(v3.analyzeFoodPhoto({ uri: "file:///x.jpg" })).rejects.toMatchObject({ status: 0 });
  });
  it("sends measurements in canonical units", async () => {
    fetchMock.mockResolvedValueOnce(ok({ id: 1 }));
    await v3.addMeasurementV3("daily_steps", 6000, "2026-11-28T08:00:00Z", "device");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ unit: "steps/day", valueStatus: "observed" });
  });
});

it("has the same v3 keys in English and Arabic, with Arabic text for every key", () => {
  const flat = (o: Record<string, unknown>, p = ""): Record<string, string> => Object.entries(o).reduce((acc, [k, v]) =>
    ({ ...acc, ...(typeof v === "object" ? flat(v as Record<string, unknown>, `${p}${k}.`) : { [`${p}${k}`]: String(v) }) }), {});
  const en = flat((resources.en.translation as any).v3);
  const ar = flat((resources.ar.translation as any).v3);
  expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  for (const [k, v] of Object.entries(ar)) if (!/versions|rate/.test(k)) expect(v, k).toMatch(/[؀-ۿ]/);
});
