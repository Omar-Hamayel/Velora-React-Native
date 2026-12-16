import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { homePicks } from "../src/v3/experience";
import { testingCopy } from "../src/localization/rec12f";
import { userFacingText } from "../src/localization/technicalText";
import type { RecommendationsResponse } from "../src/api/v3Api";
const { shortenObjectPaths } = createRequire(import.meta.url)("../plugins/withShortNativePaths.cjs");

describe("REC-12F normal Home", () => {
  it("omits internal citations while preserving dosage, effort, timing and medical names", () => {
    expect(userFacingText("Effort 12-13 (Borg 6-20); warm up 5-10 minutes (Q03, Q08)."))
      .toBe("Effort 12-13 (Borg 6-20); warm up 5-10 minutes.");
    expect(userFacingText("Coenzyme Q10; glucose 90 mg/dL; (ADA 2026)."))
      .toBe("Coenzyme Q10; glucose 90 mg/dL; (ADA 2026).");
  });
  it("shows one already-released item from each available category without changing ranking or safety", () => {
    const categories = Object.fromEntries(["food", "exercise", "daily_habits", "wellness"].map(category => [category,
      { items: [{ id: `${category}-1`, rank: 1 }, { id: `${category}-2`, rank: 2 }] }]));
    const response = { categories } as unknown as RecommendationsResponse;
    const original = JSON.stringify(response);
    expect(homePicks(response).map(x => x.id)).toEqual(["food-1", "exercise-1", "daily_habits-1", "wellness-1"]);
    categories.exercise.items = [];
    expect(homePicks(response).map(x => x.id)).not.toContain("exercise-1");
    categories.exercise.items = [{ id: "exercise-1", rank: 1 }, { id: "exercise-2", rank: 2 }];
    expect(JSON.stringify(response)).toBe(original);
  });
  it("has no Research profiles entry (REC13B-W: internal tools live outside the app)", () => {
    expect(readFileSync("src/screens/HomeScreen.tsx", "utf8")).not.toContain("<ResearchEntryCard");
    expect(readFileSync("App.tsx", "utf8")).not.toMatch(/DeveloperScreen|ResearchProfilesScreen|EvaluationInputScreen/);
  });
  it("provides natural Arabic for every new screening form label", () => {
    expect(Object.keys(testingCopy.ar)).toEqual(Object.keys(testingCopy.en));
    for (const text of Object.values(testingCopy.ar)) expect(text).toMatch(/[\u0600-\u06ff]/);
  });
});
describe("REC-12F recoverable native build configuration", () => {
  it("uses a feasible Windows object-path budget and a project-local Ninja without changing security policies", () => {
    const input = "android {\n    defaultConfig {\n        minSdkVersion 28\n    }\n}";
    const first = shortenObjectPaths(input, "D:/test/.qa/ninja/ninja.exe");
    expect(first).toContain("CMAKE_OBJECT_PATH_MAX=250");
    expect(first).toContain("CMAKE_MAKE_PROGRAM=D:/test/.qa/ninja/ninja.exe");
    const second = shortenObjectPaths(first, "D:/test/.qa/ninja/ninja.exe");
    expect(second.match(/REC12F_SHORT_NATIVE_PATHS/g)).toHaveLength(1);
    expect(second).toContain("minSdkVersion 28");
  });
});
