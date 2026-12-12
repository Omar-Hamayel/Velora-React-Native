const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const { randomBytes, randomUUID, createHmac } = require("node:crypto");
const { createServer } = require("node:net");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { resolve, join } = require("node:path");
(async () => {
  const socket = createServer();
  await new Promise((done) => socket.listen(0, "127.0.0.1", done));
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  const base = "http://127.0.0.1:" + port;
  const secret = randomBytes(48).toString("hex");
  const sql = process.argv.includes("--sqlserver");
  const database = sql ? {
    Wearables__Provider: "sqlserver",
    Wearables__SqlConnection: "Server=(localdb)\\VeLoraWearablesQA;Database=VeloraWearablesQA_browser_" + randomUUID().replaceAll("-", "") + ";Integrated Security=true;Encrypt=false;TrustServerCertificate=false"
  } : { Wearables__Provider: "sqlite", Wearables__DatabasePath: join(mkdtempSync(join(tmpdir(), "rec09b-browser-")), "staging.db") };
  function token(subject) {
    const header = Buffer.from(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        sub: subject,
        iss: "velora-wearables-local",
        aud: "velora-wearables-preview",
        nbf: Math.floor(Date.now() / 1000) - 1,
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    ).toString("base64url");
    const input = header + "." + payload;
    return (
      input +
      "." +
      createHmac("sha256", secret).update(input).digest("base64url")
    );
  }
  const server = spawn(
    "dotnet",
    [
      resolve(
        "../backend/prototypes/Velora.Wearables/bin/Debug/net9.0/Velora.Wearables.dll",
      ),
      "--urls",
      base,
    ],
    {
      env: {
        ...process.env,
        Wearables__JwtKey: secret,
        ...database,
        Wearables__AllowedOrigins__0: "http://127.0.0.1:18941",
        Logging__LogLevel__Default: "Warning",
      },
      stdio: "ignore",
    },
  );
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        ready = (await fetch(base + "/health")).ok;
        if (ready) break;
      } catch {}
      await new Promise((done) => setTimeout(done, 100));
    }
    if (!ready) throw Error("preview server startup failed");
    const access = token("browser-A-" + randomUUID());
    const root = base + "/api/prototype/v1/wearables";
    const headers = {
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    };
    const consentResponse = await fetch(root + "/connections/health_connect", {
      method: "PUT",
      headers,
      body: JSON.stringify({
        consentVersion: "test-v1",
        grantedTypes: ["steps"],
      }),
    });
    const consent = await consentResponse.json();
    const time = new Date().toISOString();
    const upload = await fetch(root + "/batches", {
      method: "POST",
      headers,
      body: JSON.stringify({
        batchId: randomUUID(),
        provider: "health_connect",
        consentId: consent.consentId,
        expectedCursor: 0,
        zone: "UTC",
        deletions: [],
        records: [
          {
            id: "browser-test",
            externalId: "browser-test",
            source: "isolated.browser.fixture",
            type: "steps",
            unit: "count",
            value: 321,
            start: time,
            end: time,
            syncedAt: time,
          },
        ],
      }),
    });
    if (!upload.ok) throw Error("fixture upload rejected");
    browser = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || "msedge",
      headless: true,
    });
    const page = await browser.newPage({
      locale: "en-US",
      timezoneId: "Asia/Hebron",
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:18941");
    await page.getByLabel("Preview API URL").fill(base);
    await page.getByLabel("Local preview access token").fill(access);
    await page.getByText("Sign in to preview server", { exact: true }).click();
    await page
      .getByText("Showing saved server observations", { exact: true })
      .waitFor();
    await page.getByText("321 count", { exact: true }).waitFor();
    await page.getByText("العربية", { exact: true }).click();
    const title = page.getByText("نظرة على صحتك", { exact: true });
    if (
      (await title.evaluate(
        (element) => getComputedStyle(element).textAlign,
      )) !== "right"
    )
      throw Error("Arabic alignment failed");
    await page
      .getByText("تسجيل الخروج / تبديل الحساب", { exact: true })
      .click();
    await page
      .getByLabel("Local preview access token")
      .fill(token("browser-B-" + randomUUID()));
    await page.getByText("تسجيل دخول خادم المعاينة", { exact: true }).click();
    await page
      .getByText("عرض القراءات المحفوظة على الخادم", { exact: true })
      .waitFor();
    if (await page.getByText("321 خطوة", { exact: true }).count())
      throw Error("previous-account value leaked");
    if (errors.length) throw Error(errors.join("\n"));
    console.log(
      "PASS browser authenticated API dashboard (" + (sql ? "SQL Server" : "SQLite") + "): persisted value, Arabic RTL, account switch with missing data",
    );
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null)
      await new Promise((done) => {
        server.once("exit", done);
        server.kill();
      });
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
