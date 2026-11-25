import { expect, it } from "vitest";
import { resolveApiBaseUrl } from "../src/api/config";

const hostedApi = "https://api.example.invalid";
const pcWeb = { pageOrigin: "http://localhost:8081", localApi: "https://localhost:7181" };

it("uses the local backend only for the opted-in desktop web development session", () => {
  expect(resolveApiBaseUrl(hostedApi, "web", true, false, pcWeb)).toBe(pcWeb.localApi);
  for (const platform of ["ios", "android"])
    expect(resolveApiBaseUrl(hostedApi, platform, true, false, pcWeb)).toBe(hostedApi);
  expect(resolveApiBaseUrl(hostedApi, "web", false, false, pcWeb)).toBe(hostedApi);
  expect(resolveApiBaseUrl(hostedApi, "web", true, false, { ...pcWeb, pageOrigin: "https://example.invalid" })).toBe(hostedApi);
  const fixture = "http://127.0.0.1:18081";
  expect(resolveApiBaseUrl(fixture, "web", true, false, pcWeb)).toBe(fixture);
});

it("requires a loopback HTTPS origin for the local web override", () => {
  for (const localApi of ["http://localhost:7181", "https://example.invalid", "https://localhost:7181/?key=1"])
    expect(() => resolveApiBaseUrl(hostedApi, "web", true, false, { ...pcWeb, localApi })).toThrow();
});

it("uses the configured public HTTPS backend on a physical Android device", () => {
  expect(resolveApiBaseUrl("https://api.example.invalid/", "android", false)).toBe("https://api.example.invalid");
});
it("requires a configured URL and rejects public HTTP in release", () => {
  expect(() => resolveApiBaseUrl(undefined, "android", false)).toThrow();
  expect(() => resolveApiBaseUrl("http://203.0.113.10", "android", false, true)).toThrow();
});
it("rejects credentials, query strings and fragments in the public origin", () => {
  for (const value of ["https://user:password@api.example.invalid", "https://api.example.invalid?token=secret", "https://api.example.invalid#token"]) {
    expect(() => resolveApiBaseUrl(value, "android", false)).toThrow();
  }
});
