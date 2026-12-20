// REC13E screens on the private normal-runtime stack (rec13bw_private_stack.ps1, isolated LocalDB, fictional account with
// SIMULATED Health Connect data). Web rendering of the app (Expo web on :8082), ordinary user, English and Arabic.
//   node scripts/rec13e-screens.mjs <state folder> <output folder> <account key>
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
const [state, out, key] = process.argv.slice(2);
const a = JSON.parse((await fs.readFile(path.join(state, 'accounts.local.json'), 'utf8')).replace(/^\uFEFF/, '')).accounts[key];
if (!a.email.endsWith('@example.invalid')) throw new Error('fictional accounts only');
await fs.mkdir(out, { recursive: true });
// nothing internal may reach an ordinary user: identifiers, decision numbers, raw scores, developer words, snake_case
const banned = /\b(EX[ACE]-\d+|HAB-\d+|WEL-\d+|FDC-\d+|Q\d{2})\b|\b0\.\d{3,}|\b[a-z]+_[a-z_]+\b|undefined|\[object|NaN|developer|testing build|المطور/i;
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
    const seen = {};
    const tabs = lang === 'en' ? { daily_habits: /Daily habits\s*\d*$/, wellness: /Wellness\s*\d*$/ } : { daily_habits: /العادات اليومية\s*\d*$/, wellness: /الصحة العامة\s*\d*$/ };
    await page.getByTestId('home-category-exercise').scrollIntoViewIfNeeded(); await page.getByTestId('home-category-exercise').click();
    const cards = page.locator('[data-testid^="recommendation-card-toggle-"]');
    for (const c of ['exercise', 'daily_habits', 'wellness']) {
      if (c !== 'exercise') await page.getByRole('button', { name: tabs[c] }).first().click({ timeout: 15000 });
      await page.waitForTimeout(1200); await cards.first().waitFor({ timeout: 60000 });
      await cards.first().click(); await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(out, `${lang}-${c}.png`) });
      seen[c] = { cards: await cards.count(), text: await page.locator('body').innerText() };
    }
    await page.getByTestId('recommendations-plan-tab').click(); await page.getByTestId('plan-today-heading').waitFor({ timeout: 60000 });
    await page.waitForTimeout(1500); seen.plan = { text: await page.locator('body').innerText() };
    for (const [name, at] of [['plan-exercise', page.getByText(lang === 'ar' ? /مع الإحماء والتهدئة/ : /with warm-up and cool-down/).nth(3)], ['plan-wellness', page.getByTestId('plan-wellness-day-5')]]) {
      await at.scrollIntoViewIfNeeded({ timeout: 15000 }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${lang}-${name}.png`) });
    }
    for (const [view, v] of Object.entries(seen)) {
      const lines = v.text.split('\n').map(x => x.trim()).filter(Boolean);
      rows.push({ lang, view, cards: v.cards ?? null, lines: lines.length, banned: lines.filter(l => banned.test(l)).slice(0, 5),
        englishOnly: lang === 'ar' ? lines.filter(l => /[A-Za-z]{4,}/.test(l) && !/[\u0600-\u06FF]/.test(l)).slice(0, 8) : undefined,
        dayTotals: view === 'plan' ? lines.filter(l => /with warm-up and cool-down|مع الإحماء والتهدئة/.test(l)).length : undefined });
    }
    await page.close();
  }
} finally { await browser.close(); await fs.writeFile(path.join(out, 'ui.json'), JSON.stringify({ rows, errors }, null, 2)); }
console.log(JSON.stringify({ rows, errors }, null, 1));
if (errors.length || rows.some(r => r.banned.length)) process.exitCode = 1;
