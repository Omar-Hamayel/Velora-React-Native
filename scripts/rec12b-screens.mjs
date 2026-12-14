// REC-12B screenshots of the redesigned screens through the real local stack (Metro web on 127.0.0.1:8081, Backend
// 127.0.0.1:5218 on the original database). Signs in only with the fictional QA account rec12b-workflow@example.invalid
// that scripts/rec12b_profile_workflow.py created; its password is read from the launcher's QA account store and never
// printed. Usage: node scripts/rec12b-screens.mjs <output dir>
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2];
if (!out) throw Error("output directory required");
fs.mkdirSync(out, { recursive: true });
const store = JSON.parse(fs.readFileSync("D:/Velora-Evaluation-Workspace/rec10/stack/original/accounts.local.json", "utf8").replace(/^\uFEFF/, ""));
const acc = store.accounts["rec12b-workflow"];
if (!acc || !acc.email.endsWith("@example.invalid")) throw Error("fictional workflow account missing");
const backend = "http://127.0.0.1:5218";
const app = process.env.VELORA_SCREENS_URL ?? "http://127.0.0.1:8081";

async function api(token, method, p, body) {
  const r = await fetch(backend + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return r.ok ? r.json().catch(() => null) : null;
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
for (const lang of (process.env.VELORA_SCREENS_LANGS ?? "en,ar").split(",")) {
  const login = await api(null, "POST", "/api/Identity/Auth/login", { email: acc.email, password: acc.password });
  await api(login.token, "PATCH", "/api/User/User/preferences", { preferredLanguage: lang });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  page.on("pageerror", e => errors.push(`${lang}: ${e.message}`));
  await page.goto(app, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 60 && await page.locator("video").count(); i++) await page.waitForTimeout(1000);   // splash video
  await page.waitForTimeout(1500);
  const start = page.getByText(/^(Get Started|ابدأ الآن)$/);
  if (await start.count()) { await start.first().click(); await page.waitForTimeout(1500); }
  await page.getByPlaceholder(/Enter your email|أدخل البريد/).fill(acc.email);
  await page.getByPlaceholder(/Enter your password|أدخل كلمة المرور/).fill(acc.password);
  await page.getByRole("checkbox").first().click().catch(() => undefined);   // remember me: the session survives a reload
  await page.getByText(/^(Continue|متابعة)$/).first().click();
  await page.waitForTimeout(4000);
  await page.getByTestId("home-category-grid").waitFor({ timeout: 120000 }).catch(() => errors.push(`${lang}: home grid not shown`));
  await page.waitForTimeout(1500);
  const shot = async (name) => { await page.screenshot({ path: path.join(out, `${lang}-${name}.png`) }); };
  const full = async (name) => { await page.screenshot({ path: path.join(out, `${lang}-${name}-full.png`), fullPage: false }); };
  await shot("home");
  // scroll Home to the lower sections
  await page.mouse.move(200, 400);
  for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(800); await shot(`home-${i + 2}`); }
  await page.mouse.wheel(0, -3000); await page.waitForTimeout(500);
  // Recommendations via "View all"
  await page.getByText(/^(View all|عرض الكل)$/).first().click();
  await page.waitForTimeout(6000);
  await shot("recommendations");
  for (const cat of ["daily_habits", "food"]) {
    const label = { daily_habits: "(Daily habits|العادات اليومية)", food: "(Food|الغذاء)" }[cat];
    const chip = page.getByText(new RegExp(`^${label}`)).first();
    if (await chip.count()) { await chip.click(); await page.waitForTimeout(1500); await shot(`recommendations-${cat}`); }
  }
  // open the first card's details
  const habits = page.getByText(/^(Daily habits|العادات اليومية)/).first();
  if (await habits.count()) { await habits.click(); await page.waitForTimeout(1000); }
  const more = page.locator('[aria-expanded="false"]').first();
  if (await more.count()) { await more.click(); await page.waitForTimeout(800); await shot("recommendation-details"); }
  await page.goBack().catch(() => undefined);
  await page.goto(app, { waitUntil: "networkidle" });
  for (let i = 0; i < 60 && await page.locator("video").count(); i++) await page.waitForTimeout(1000);   // splash video
  await page.getByTestId("bottom-nav").waitFor({ timeout: 60000 }).catch(() => undefined); await page.waitForTimeout(2000);
  // Health tab
  await page.getByText(/^(Health|صحتي)$/).last().click();
  await page.waitForTimeout(5000);
  await shot("health");
  await page.mouse.wheel(0, 900); await page.waitForTimeout(800); await shot("health-2");
  await page.close();
}
await browser.close();
// leave the fictional account in English
const login = await api(null, "POST", "/api/Identity/Auth/login", { email: acc.email, password: acc.password });
await api(login.token, "PATCH", "/api/User/User/preferences", { preferredLanguage: "en" });
fs.writeFileSync(path.join(out, "page-errors.json"), JSON.stringify(errors, null, 2));
console.log(`screens written; page errors: ${errors.length}`);
