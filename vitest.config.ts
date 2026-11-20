import { defineConfig } from "vitest/config";
// Unit tests mock fetch; the API base URL only needs to be explicit (there is no default) and never reachable.
export default defineConfig({ define: { __DEV__: true }, test: { environment: "node", include: ["tests/**/*.test.ts"], clearMocks: true, fileParallelism: false,
  env: { EXPO_PUBLIC_API_BASE_URL: "http://unit-test.invalid" } } });
