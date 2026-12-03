import { describe, expect, it } from "vitest";
import { describeFailure, parseBody, statusKey } from "../src/api/errorText";
import { i18n } from "../src/localization/core";

describe("specific error messages", () => {
  it("explains a missing database migration instead of a generic error", async () => {
    await i18n.changeLanguage("en");
    const t = describeFailure(503, { code: "database_schema_outdated", title: "x" }, "GET", "/api/User/Medication", false);
    expect(t).toMatch(/missing a required update/);
  });
  it("names the food service for engine codes on the food route", () => {
    expect(describeFailure(503, { code: "ai_unreachable" }, "POST", "/api/v3/food/analyze", false, "food")).toMatch(/food recognition/i);
    expect(describeFailure(503, { code: "ai_unreachable" }, "GET", "/api/v3/recommendations", false)).toMatch(/recommendation engine/i);
  });
  it("never shows server message text and falls back to the status", () => {
    expect(describeFailure(400, { message: "SECRET_TRACE" }, "POST", "/api/v3/food/meals", false)).not.toContain("SECRET");
    expect(statusKey(401)).toBe("errors.session");
    expect(describeFailure(500, null, "GET", "/x", false)).toMatch(/went wrong/);
  });
  it("adds status, code and route (no query, no body) in development builds", () => {
    const t = describeFailure(503, { code: "ai_timeout" }, "get", "/api/v3/plans?refresh=true", true);
    expect(t).toContain("[HTTP 503 · ai_timeout · GET /api/v3/plans]");
  });
  it("never throws on a non-JSON error page", () => {
    expect(parseBody("<html>413</html>")).toBeNull();
    expect(parseBody("")).toBeNull();
    expect(parseBody('{"a":1}')).toEqual({ a: 1 });
  });
});
