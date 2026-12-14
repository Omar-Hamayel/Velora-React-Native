// Real normal-account UI on the isolated REC-12F deployment. Refuses a clinical/original deployment.
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
const state = process.argv[2], out = process.argv[3];
if (!state || !out) throw Error("Usage: node scripts/rec12f-screens.mjs <private state directory> <screens output>");
const backend = "http://127.0.0.1:5218";
if (!(await (await fetch(backend + "/api/v3/deployment")).json()).testing_deployment) throw Error("Refusing non-testing deployment");
const store = JSON.parse((await fs.readFile(path.join(state, "accounts.local.json"), "utf8")).replace(/^\uFEFF/, ""));
const account = store.accounts["rec12f-15"];
if (!account?.email.endsWith("@example.invalid")) throw Error("Fictional normal account missing");
await fs.mkdir(out, { recursive: true });
const errors = [], results = [];
const browser = await chromium.launch({ channel: "msedge", headless: true });
let currentPage;
try {
  for (const lang of ["en", "ar"]) {
    const loginResponse = await fetch(backend + "/api/Identity/Auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: account.email, password: account.password }) });
    const login = await loginResponse.json(); if (!loginResponse.ok || !login.token) throw Error("Test account login failed");
    await fetch(backend + "/api/User/User/preferences", { method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer " + login.token }, body: JSON.stringify({ preferredLanguage: lang }) });
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
    currentPage = page;
    page.on("pageerror", e => errors.push(`${lang}: ${e.message}`));
    await page.addInitScript(({ language }) => { localStorage.setItem("velora.language.v1", language); }, { language: lang });
    await page.goto("http://localhost:8081/", { waitUntil: "networkidle", timeout: 120000 });
    for (let i = 0; i < 60 && await page.locator("video").count(); i++) await page.waitForTimeout(1000);
    const start = page.getByText(/^(Get Started|ابدأ الآن)$/);
    if (await start.count()) await start.first().click();
    await page.getByPlaceholder(/Enter your email|أدخل البريد/).fill(account.email);
    await page.getByPlaceholder(/Enter your password|أدخل كلمة المرور/).fill(account.password);
    await page.getByText(/^(Continue|متابعة)$/).first().click();
    await page.getByTestId("home-category-grid").waitFor({ timeout: 120000 });
    await page.getByTestId("testing-build-notice").waitFor();
    await page.waitForTimeout(1500);
    const categories = await page.getByTestId("home-category-grid").innerText();
    await page.getByTestId("home-category-grid").screenshot({ path: path.join(out, `${lang}-home-categories.png`) });
    await page.screenshot({ path: path.join(out, `${lang}-home.png`) });
    const noResearch = await page.getByTestId("home-research-entry").count() === 0;
    await page.getByTestId("home-category-exercise").click();
    const firstCard = page.locator('[data-testid^="recommendation-card-toggle-"]').first();
    await firstCard.waitFor({ timeout: 120000 });
    await firstCard.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, `${lang}-exercise.png`) });
    const body = await page.locator("body").innerText();
    const noTechnical = !/ranking_score|clinical_rule_version|research_evaluation|graduation_research|Q\d\d|LightGBM|XGBoost/.test(body);
    results.push({ lang, categories, noResearchEntry: noResearch, noTechnicalMetadata: noTechnical });
    await page.close();
  }
} catch(e) {
  await currentPage?.screenshot({path:path.join(out,"failure.png")}).catch(()=>undefined);
  throw e;
} finally { await browser.close(); }
await fs.writeFile(path.join(out, "results.json"), JSON.stringify({ results, errors }, null, 2));
console.log(JSON.stringify({ results, errors }, null, 2));
if (errors.length || results.some(r => !r.noResearchEntry || !r.noTechnicalMetadata)) process.exitCode = 1;
