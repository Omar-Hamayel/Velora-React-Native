// Existing-account UI evidence. Health records are never edited; the existing language preference is restored.
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
const [state,out,phase='before',fault]=process.argv.slice(2);
if(path.basename(state)!=='original') throw Error('Original account state required');
const base='http://127.0.0.1:5218';
const store=JSON.parse((await fs.readFile(path.join(state,'accounts.local.json'),'utf8')).replace(/^\uFEFF/,''));
const a=store.accounts['rec12b-workflow'];
const login=await (await fetch(base+'/api/Identity/Auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:a.email,password:a.password})})).json();
if(!login.token)throw Error('Existing login failed');
const headers={'content-type':'application/json',authorization:'Bearer '+login.token};
const pref=await (await fetch(base+'/api/User/User/preferences',{headers})).json();
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[];const rows=[];
try {
 for(const lang of phase==='before'?['ar']:['en','ar']) {
  await fetch(base+'/api/User/User/preferences',{method:'PATCH',headers,body:JSON.stringify({preferredLanguage:lang})});
  const page=await browser.newPage({viewport:{width:393,height:852}});
  let injectedGenerationConflicts=0;
  if(fault==='busy-once'&&lang==='en') await page.route('**/api/v3/plans*',async route=>{
   if(route.request().method()==='GET'&&injectedGenerationConflicts===0){injectedGenerationConflicts++;await route.fulfill({status:409,contentType:'application/json',body:'{"message":"Plan refresh is already running; retry shortly."}'});}
   else await route.continue();
  });
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>localStorage.setItem('velora.language.v1',lang),lang);
  await page.goto('http://localhost:8081/',{waitUntil:'networkidle',timeout:120000});
  for(let i=0;i<60&&await page.locator('video').count();i++)await page.waitForTimeout(1000);
  const start=page.getByText(/^(Get Started|ابدأ الآن)$/);if(await start.count())await start.first().click();
  await page.getByPlaceholder(/Enter your email|أدخل البريد/).fill(a.email);
  await page.getByPlaceholder(/Enter your password|أدخل كلمة المرور/).fill(a.password);
  await page.getByText(/^(Continue|متابعة)$/).first().click();
  await page.getByTestId('home-category-grid').waitFor({timeout:120000});await page.waitForTimeout(2000);
  await page.screenshot({path:path.join(out,`${phase}-${lang}-home.png`)});
  const categories=await page.getByTestId('home-category-grid').innerText();
  await page.getByTestId('home-category-food').click();await page.getByTestId('category-status-food').waitFor();
  await page.waitForTimeout(1000);await page.screenshot({path:path.join(out,`${phase}-${lang}-food.png`)});
  const cards=await page.locator('[data-testid^="recommendation-card-toggle-"]').count();
  if(cards){await page.locator('[data-testid^="recommendation-card-toggle-"]').first().click();await page.screenshot({path:path.join(out,`${phase}-${lang}-food-details.png`)});}
  // Open the ordinary plan tab (a horizontal scroll may be needed).
  await page.getByTestId('recommendations-plan-tab').click();
  await page.getByTestId('plan-today-heading').waitFor({timeout:120000});
  const planEnglishFragments=lang==='ar'?(await page.locator('body').innerText()).split('\n').filter(s=>/[A-Za-z]/.test(s)):[];
  await page.screenshot({path:path.join(out,`${phase}-${lang}-plan.png`)});
  for(const [key,label] of [['meals',lang==='ar'?'الوجبات':'Meals'],['exercise',lang==='ar'?'التمارين الرياضية':'Exercise plan']]) {
   const title=page.getByText(label,{exact:true});if(await title.count()){await title.first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,`${phase}-${lang}-${key}.png`)});}
  }
  rows.push({lang,categories,renderedFoodCards:cards,planEnglishFragments,injectedGenerationConflicts});await page.close();
 }
}finally{
 await browser.close();
 await fetch(base+'/api/User/User/preferences',{method:'PATCH',headers,body:JSON.stringify(pref)});
 await fs.writeFile(path.join(out,`${phase}-ui.json`),JSON.stringify({rows,errors},null,2));
}
console.log(JSON.stringify({rows,errors},null,2));
if(errors.length||(phase==='after'&&rows.some(r=>r.planEnglishFragments.length)))process.exitCode=1;
if(fault==='busy-once'&&rows.reduce((n,r)=>n+r.injectedGenerationConflicts,0)!==1)process.exitCode=1;
