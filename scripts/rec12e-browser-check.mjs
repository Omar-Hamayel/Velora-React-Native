// Browser QA of the exported fictional preview. No application server or database is contacted.
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.join(root, ".qa/rec12e-web"), out = path.join(root, ".qa/rec12e-screens");
await fs.mkdir(out, { recursive: true });
const mime = { ".html": "text/html", ".js": "application/javascript", ".ttf": "font/ttf", ".png": "image/png", ".json": "application/json" };
const server = http.createServer(async (req, res) => {
  try {
    const p = path.resolve(web, "." + decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname === "/" ? "/index.html" : new URL(req.url, "http://127.0.0.1").pathname));
    if (path.relative(web, p).startsWith("..")) { res.writeHead(403); res.end(); return; }
    const bytes = await fs.readFile(p); res.setHeader("content-type", mime[path.extname(p)] ?? "application/octet-stream"); res.end(bytes);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(18126, "127.0.0.1", resolve); });
let browser;
const results = [], errors = [], unexpected = [];
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  for (const width of [320, 393]) for (const lang of ["en", "ar"]) {
    const page = await browser.newPage({ viewport: { width, height: 852 }, deviceScaleFactor: 1 });
    page.on("pageerror", e => errors.push(`${lang}/${width}: ${e.message}`));
    await page.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith("http://127.0.0.1:18126/")) return route.continue();
      unexpected.push(url); return route.abort();
    });
    await page.goto(`http://127.0.0.1:18126/?lang=${lang}`, { waitUntil: "networkidle" });
    await page.getByText(lang === "ar" ? "معاينة خيالية لاختبار الواجهة" : "Fictional presentation test preview", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const title = page.getByText(lang === "ar" ? "نشاط خيالي بعنوان طويل للتحقق من محاذاة النص عند امتداده إلى أكثر من سطر" : "A fictional activity with a long title to check wrapping", { exact: true });
    const layout = await title.evaluate(el => {
      const textColumn = el.parentElement, row = textColumn.parentElement, icon = row.firstElementChild;
      const bounds = node => { const r = node.getBoundingClientRect(); return { x: r.x, right: r.right, width: r.width }; };
      return { textAlign: getComputedStyle(el).textAlign, direction: getComputedStyle(row).direction,
        title: bounds(el), icon: bounds(icon), horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
    });
    const body = await page.locator("body").innerText();
    const assertions = { directionCorrect: layout.direction === (lang === "ar" ? "rtl" : "ltr"),
      textAligned: layout.textAlign === (lang === "ar" ? "right" : "left"),
      iconOnLeadingEdge: lang === "ar" ? layout.icon.x >= layout.title.right : layout.icon.right <= layout.title.x,
      noHorizontalOverflow: !layout.horizontalOverflow,
      noTechnicalTokens: !/Q99|unknown_internal_field|INTERNAL-PLAN-VERSION|INTERNAL-RULE|ranking_score/.test(body),
      fallbackNotice: lang === "en" || body.includes("بعض التفاصيل معروضة بالإنجليزية"),
      localizedPlan: lang === "en" || ["الفطور", "متوسطة", "الاثنين", "بعد الوجبة", "42.5 غ"].every(t => body.includes(t)) };
    await page.screenshot({ path: path.join(out, `${lang}-${width}.png`) });
    await page.getByText(lang === "ar" ? "وجبة خيالية" : "Fictional meal", { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, `${lang}-${width}-plan.png`) });
    results.push({ lang, width, layout, assertions }); await page.close();
  }
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
const result = { fixtureOnly: true, noApplicationDatabase: true, results, errors, unexpectedRequests: unexpected };
await fs.writeFile(path.join(out, "results.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (errors.length || unexpected.length || results.some(r => Object.values(r.assertions).some(v => !v))) process.exitCode = 1;
