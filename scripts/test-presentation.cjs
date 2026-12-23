// REC18: the browser presentation suite, from the current source: exports the normal web build and the one with the earlier
// daily list, serves both on this computer only, and runs Playwright. The API address of the builds does not exist and
// every request is answered by the tests' fixtures, so no Backend, database or account is reached.
// node scripts/test-presentation.cjs [Playwright arguments]   (--reuse as the first argument keeps the last exports)
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { spawn } = require("node:child_process");
const root = path.resolve(__dirname, ".."), work = path.join(root, ".qa", "presentation");
const args = process.argv.slice(2), reuse = args[0] === "--reuse" && !!args.shift();
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".ttf": "font/ttf", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".css": "text/css", ".mp4": "video/mp4" };
const run = (command, env) => new Promise(done => spawn(command, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, ...env } }).on("exit", code => done(code ?? 1)));

function build(name, home) {
  const temp = path.join(work, `temp-${name}`); fs.mkdirSync(temp, { recursive: true });
  // each export has its own cache: the two builds differ only in an inlined setting
  return run(`npx expo export --platform web --output-dir "${path.join(work, name)}"`, { CI: "1", TEMP: temp, TMP: temp, TMPDIR: temp,
    EXPO_PUBLIC_HOME_RECOMMENDATIONS: home, EXPO_PUBLIC_LOCAL_WEB_API_BASE_URL: "http://127.0.0.1:18099" });
}
const serve = (name, port) => new Promise((ready, failed) => {
  const dir = path.join(work, name);
  const server = http.createServer((q, s) => {
    let file = path.resolve(dir, "." + decodeURIComponent(q.url.split("?")[0]));
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, "index.html");
    const size = fs.statSync(file).size, type = { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes" };
    const range = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? "");         // the video of the first screen is read in parts
    if (range && Number(range[1]) < size) {
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      s.writeHead(206, { ...type, "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(s);
    }
    s.writeHead(200, { ...type, "content-length": size }); fs.createReadStream(file).pipe(s);
  }).on("error", failed).listen(port, "127.0.0.1", () => ready(server));
});
(async () => {
  if (!reuse && (await Promise.all([build("app", ""), build("legacy", "legacy")])).some(Boolean)) process.exit(1);
  const servers = [await serve("app", 18083), await serve("legacy", 18082)];
  const code = await run(`npx playwright test --config playwright.sdk-upgrade.config.ts ${args.map(a => JSON.stringify(a)).join(" ")}`, {});
  servers.forEach(x => x.close()); process.exit(code);
})();
