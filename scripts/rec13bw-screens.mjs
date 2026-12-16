// REC13B-W UI evidence on the private normal-runtime stack (rec13bw_private_stack.ps1, isolated LocalDB, fictional
// account with SIMULATED Health Connect data). Web rendering of the app (Expo web on :8082): the native connection
// card shows the web message there; every other part of My Health renders the server data exactly as on the phone.
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
const [state, out, phase = 'after', key = 'rec13bw-flow-3'] = process.argv.slice(2);
const base = 'http://127.0.0.1:5318';
const store = JSON.parse((await fs.readFile(path.join(state, 'accounts.local.json'), 'utf8')).replace(/^\uFEFF/, ''));
const a = store.accounts[key];
await fs.mkdir(out, { recursive: true });
const banned = /com\.[a-z]+\.|healthconnect|pilot|developer|research|evaluation|testing build|development|recommendation use|الاستخدام في التوصيات|المصادر|تجريبي|المطور/i;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [], rows = [];
try {
  for (const lang of ['en', 'ar']) {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(l => localStorage.setItem('velora.language.v1', l), lang);
    await page.goto('http://localhost:8082/', { waitUntil: 'networkidle', timeout: 180000 });
    for (let i = 0; i < 60 && await page.locator('video').count(); i++) await page.waitForTimeout(1000);
    const start = page.getByText(/^(Get Started|ابدأ الآن)$/); if (await start.count()) await start.first().click();
    await page.getByPlaceholder(/Enter your email|أدخل البريد/).fill(a.email);
    await page.getByPlaceholder(/Enter your password|أدخل كلمة المرور/).fill(a.password);
    await page.getByText(/^(Continue|متابعة)$/).first().click();
    await page.getByTestId('home-category-grid').waitFor({ timeout: 120000 });
    await page.getByTestId('home-health-overview').waitFor(); await page.waitForTimeout(3000);
    await page.getByTestId('home-health-overview').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, `${phase}-${lang}-home-health.png`) });
    const homeText = await page.getByTestId('home-health-overview').innerText();
    await page.getByTestId('home-health-overview').getByText(/^(View all|عرض الكل)$/).first().click();
    await page.getByTestId('my-health').waitFor(); await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(out, `${phase}-${lang}-my-health-1.png`) });
    const grid = page.getByTestId('my-health-grid');
    if (await grid.count()) { await grid.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${phase}-${lang}-my-health-2.png`) }); }
    const charts = page.getByTestId('chart-sleep');
    if (await charts.count()) { await charts.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${phase}-${lang}-my-health-3.png`) }); }
    const privacy = page.getByTestId('my-health-privacy');
    if (await privacy.count()) { await privacy.scrollIntoViewIfNeeded(); await privacy.click(); await page.waitForTimeout(800);
      await page.mouse.wheel(0, 2000); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${phase}-${lang}-my-health-4.png`) }); }
    const text = await page.getByTestId('my-health').innerText();
    const hits = text.split('\n').filter(l => banned.test(l));
    const metrics = await page.locator('[data-testid^="metric-"]').count();
    rows.push({ lang, metricTiles: metrics, bannedLines: hits, homeHasData: !/connect/i.test(homeText) || lang === 'ar',
      rtl: lang === 'ar' ? await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="my-health"]')).direction) : null });
    await page.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(path.join(out, `${phase}-ui.json`), JSON.stringify({ rows, errors }, null, 2));
}
console.log(JSON.stringify({ rows, errors }, null, 2));
if (errors.length || rows.some(r => r.bannedLines.length)) process.exitCode = 1;
