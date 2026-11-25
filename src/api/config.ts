// There is deliberately no default backend address, in development included: every build or session
// must name the backend it talks to (EXPO_PUBLIC_API_BASE_URL), so a dev or test session can never
// silently reach whichever backend happens to listen on a well-known local port (which may be
// connected to real user data).
export function resolveApiBaseUrl(configured: string | undefined, platform: string, development: boolean, allowLocalHttp = false,
  web?: { pageOrigin?: string; localApi?: string }): string {
  const value = configured?.trim() ?? "";
  if (!value) throw new Error(`EXPO_PUBLIC_API_BASE_URL is required (no default). Set it in .env.local to the backend this ${development ? "development" : "release"} build should use, e.g. an isolated test backend for local work (${platform === "android" ? "emulator host alias http://10.0.2.2:<port>" : "http://127.0.0.1:<port>"}); see .env.example.`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error("API base URL must be an HTTP(S) origin without credentials, query or fragment.");
  const localHost = ["localhost", "127.0.0.1", "[::1]", "10.0.2.2"].includes(url.hostname);
  // Only the local Metro web session opts into the PC backend. A separately configured
  // HTTP fixture, a phone, or a release build keeps its own selected API.
  if (development && platform === "web" && web?.localApi && web.pageOrigin === "http://localhost:8081" &&
      url.protocol === "https:" && !localHost) {
    const localApi = new URL(web.localApi);
    if (localApi.protocol !== "https:" || !["localhost", "127.0.0.1", "[::1]"].includes(localApi.hostname) ||
        localApi.username || localApi.password || localApi.pathname !== "/" || localApi.search || localApi.hash)
      throw new Error("EXPO_PUBLIC_LOCAL_WEB_API_BASE_URL must be a loopback HTTPS origin.");
    return localApi.origin;
  }
  if (!development && url.protocol !== "https:" && !(allowLocalHttp && localHost)) throw new Error("Release API URL must use HTTPS. Local HTTP export tests require an explicit loopback-only opt-in.");
  return value.replace(/\/+$/, "");
}
