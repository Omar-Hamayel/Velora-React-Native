import { test, expect, type Page } from "@playwright/test";
import en from "../../src/localization/locales/en.json";
import ar from "../../src/localization/locales/ar.json";
import ar18 from "../../src/localization/locales/rec18.ar.json";
import { fakeWearableApi } from "../helpers/wearableApi";

const fixtureHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
};

// The tests tagged @legacy-list cover the earlier daily list, which EXPO_PUBLIC_HOME_RECOMMENDATIONS=legacy still restores;
// they run on a build with that setting. All others run on the normal build (scripts/test-presentation.cjs makes both).
const WEARABLES = fakeWearableApi(); // no phone is connected
const LEGACY = { tag: "@legacy-list" };

/** Routes added since REC-08, each with a small valid answer for an account without results. Null: not one of them. */
function newerRoute(path: string, method: string): unknown {
  if (method === "GET" && path === "/api/v1/wearables/dashboard") return { today: new Date().toISOString().slice(0, 10), connections: [], dailyTotals: [], steps: [], activity: [], sleep: [],
    latestDetailed: [], bloodPressure: null, unpairedBloodPressure: false, lastSuccessfulSync: null, verifications: [], sources: [],
    recommendationUse: { allowed: false, blockedReason: null, metrics: [] } };
  if (path.startsWith("/api/v1/wearables")) return WEARABLES.route("synthetic", method, path.slice("/api/v1/wearables".length), new URLSearchParams({ zone: "UTC" }), null);
  if (method !== "GET") return null;
  const run = { run_id: "synthetic", requested_at: new Date().toISOString(), cached: false, mode: "production", test_only: false, approved_rule_count: 1 };
  if (path === "/api/v3/recommendations") return { ...run, withheld: false, clinical_rule_version: "synthetic", context_warnings: [], disclaimer: "", safety: null, situation: null,
    categories: Object.fromEntries(["food", "exercise", "daily_habits", "wellness"].map(c => [c, { status: "no_approved_recommendation", items: [] }])) };
  if (path === "/api/v3/plans") return { ...run, status: "withheld_pending_rule_approval", plan: null };
  if (path === "/api/v3/health-profile/measurements") return { measurements: [] };
  if (path === "/api/v3/health-profile") return { medication_list_status: "unknown", complication_status: "unknown", medical_clearance_status: "unknown", fitness_level: "unknown",
    allergies: [], physical_limitations: [], dietary_pattern: null, dietary_restrictions: [], food_preferences: [], exercise_preferences: [], dislikes: [], available_equipment: [],
    available_minutes_per_day: null, indoor_outdoor_preference: null, complications: [], medications: [], measurements: [],
    vocabulary: { medication_classes: [], complications: [], measurements: [] } };
  return null;
}
const settled = (page: Page) => expect(page.getByTestId("navigation-transition")).toHaveCount(0);
async function homeReady(page: Page) {
  await expect(page.getByTestId("home-category-grid")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("launch-splash")).toHaveCount(0);
  await settled(page);
}
/** Chooses a day in the calendar of a date field: year, month, day. */
async function pickDate(page: Page, field: string, iso: string, language: "en" | "ar") {
  const [y, m] = iso.split("-").map(Number), text = (language === "ar" ? ar : en).dateUi;
  await page.getByTestId(field).click();
  await page.getByRole("button", { name: text.chooseYear, exact: true }).click();
  await page.getByRole("button", { name: String(y), exact: true }).click();
  await page.getByRole("button", { name: new Intl.DateTimeFormat(language, { month: "short" }).format(new Date(y, m - 1, 1)), exact: true }).click();
  await page.getByRole("button", { name: `${text.chooseDay} ${iso}`, exact: true }).click();
  await expect(page.getByTestId("date-calendar")).toHaveCount(0);
  await expect(page.getByTestId(field)).toContainText(shownDate(iso, language));
}
const shownDate = (iso: string, language: "en" | "ar") => { const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" }).format(new Date(y, m - 1, d)); };
async function pickTime(page: Page, field: string, hour: number, minute: number) {
  await page.getByTestId(field).click();
  await page.getByTestId(`${field}-hour-${hour}`).click();
  await page.getByTestId(`${field}-minute-${minute}`).click();
  await page.getByTestId(`${field}-sheet-done`).click();
}

// SDK/rendering regression only. These API fixtures never contact a real backend, SQL or patient account.
test("restored Home renders localized catalog content, keeps feedback and changes direction", LEGACY, async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const calls: { path: string; method: string }[] = [];
  let language = "en";
  const recommendation = {
    id: 17,
    recommendationCatalogId: "diet_007",
    title: en.recommendations.diet_007.title,
    description: en.recommendations.diet_007.description,
    category: "Diet",
    safetyStatus: "safe",
    score: 80,
    reasonCodes: ["LOW_SUGAR_PRIORITY"],
    explanation: "Synthetic SDK rendering fixture",
    feedback: null as string | null,
    isCompleted: false,
    completedAt: null as string | null,
    generatedAt: new Date().toISOString(),
    recurrence: "daily",
    generationId: "00000000-0000-4000-8000-000000000058",
  };
  await page.addInitScript(() => {
    localStorage.setItem("velora.language.v1", "en");
    localStorage.setItem("velora_session", JSON.stringify({ token: "synthetic-rendering-fixture", user: { userId: "sdk-rendering-fixture", fullName: "SDK Rendering Fixture", email: "sdk@example.invalid" } }));
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({ path, method: request.method() });
    let body: unknown;
    if (path.endsWith("/Onboarding/status")) body = { requiresProfileCompletion: false, nextStep: null };
    else if (path.endsWith("/User/preferences")) {
      if (request.method() === "PATCH") language = request.postDataJSON().preferredLanguage;
      body = { preferredLanguage: language };
    } else if (path.endsWith("/recommendations/today")) body = {planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",isStale:false,isProfileComplete:true,status:"Generated",generatedAt:new Date().toISOString(),nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,recommendations:[recommendation],completedToday:recommendation.isCompleted?[recommendation]:[]};
    else if (path.endsWith("/recommendations/my")) body = [recommendation];
    else if (path.endsWith("/recommendations/latest")) body = [recommendation];
    else if (path.endsWith("/recommendations/context")) body = {weatherConsent:false};
    else if (path.endsWith("/recommendations/ensure")) body = {status:"Generated"};
    else if (path.endsWith("/recommendations/impressions")) body = {};
    else if (path.endsWith("/recommendations/status")) body = { status: "Generated", message: "Synthetic fixture" };
    else if (path.endsWith("/17/feedback")) {
      Object.assign(recommendation, request.postDataJSON()); body = recommendation;
      recommendation.completedAt = recommendation.isCompleted ? new Date().toISOString() : null;
    } else if (path.endsWith("/UserHealthProfile")) body = [{ id: 1, heightCm: 170, weightKg: 75, bmi: 25.95, waistCircumferenceCm: 85, activityLevel: "LightlyActive", sleepHours: 8, stressLevel: "Low", isSmoker: false, waterIntakeLitersPerDay: 2 }];
    else if (path.endsWith("/UserDisease")) body = [];
    else if (["/Reminder","/LabResult","/BloodPressureReading","/Medication"].some(suffix=>path.endsWith(suffix))) body=[];
    else if (path.endsWith("/Admin/Disease")) body = ["type_2_diabetes","hypertension","hypercholesterolemia","insulin_resistance"].map((code,index)=>({id:index+11,code,name:code}));
    else if ((body = newerRoute(path, request.method())) === null) throw new Error(`Unexpected SDK smoke API route: ${request.method()} ${path}`);
    await route.fulfill({ status: 200, headers: fixtureHeaders, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("/");
  await expect(page.locator("video")).toHaveCount(0, { timeout: 30000 });
  await expect(page.getByText(en.recommendations.diet_007.title, { exact: true })).toBeVisible();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await page.getByText(en.feedback.like, { exact: true }).click();
  await expect.poll(() => recommendation.feedback).toBe("liked");
  await page.getByText(en.feedback.complete, { exact: true }).click();
  await expect.poll(() => recommendation.isCompleted).toBe(true);
  await expect(page.getByTestId("recommendation-17")).toHaveCount(0);
  await page.getByRole("tab",{name:"Completed today (1)",exact:true}).click();
  await expect(page.getByTestId("recommendation-17")).toContainText(en.feedback.completed);
  await page.getByTestId("daily-recommendations").screenshot({path:"test-results/daily-completed-en.png"});
  await page.getByText(en.recommendationUi.undo,{exact:true}).click();
  await expect.poll(() => recommendation.isCompleted).toBe(false);
  await page.getByRole("tab",{name:"Remaining today (1)",exact:true}).click();
  await page.getByText(en.feedback.dislike, { exact: true }).click();
  await expect.poll(() => recommendation.feedback).toBe("disliked");
  await expect(page.getByTestId("recommendation-17")).toHaveCount(0);
  await page.getByRole("tab",{name:en.recommendationUi.tab_history,exact:true}).click();
  await page.getByText(en.recommendationUi.undoDislike,{exact:true}).click();
  await expect.poll(() => recommendation.feedback).toBeNull();
  await page.getByRole("tab",{name:"Remaining today (1)",exact:true}).click();
  await page.getByText(en.feedback.complete,{exact:true}).click();
  await expect.poll(() => recommendation.isCompleted).toBe(true);
  await page.getByText(en.screens.BottomNav.profile, { exact: true }).click();
  await page.getByRole("button", { name: "Change language", exact: true }).click();
  await page.getByRole("radio", { name: "العربية", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect.poll(() => language).toBe("ar");
  await page.getByText(ar.screens.BottomNav.home, { exact: true }).click();
  await page.getByRole("tab",{name:`${ar.recommendationUi.tab_completed} (1)`,exact:true}).click();
  await expect(page.getByText(ar.recommendations.diet_007.title, { exact: true })).toBeVisible();
  await expect(page.getByTestId("recommendation-17")).toContainText(ar.feedback.completed);
  await page.waitForTimeout(1400);
  await page.getByTestId("daily-recommendations").screenshot({path:"test-results/daily-completed-ar.png"});
  expect(recommendation.feedback).toBeNull();
  expect(recommendation.recommendationCatalogId).toBe("diet_007");
  expect(calls.some(call => call.path.endsWith("/recommendations/generate"))).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("intro, language switching, registration navigation and forgot-password feedback remain usable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/Identity/Auth/forgot-password", route => route.fulfill({ status: 200, headers: fixtureHeaders, contentType: "application/json", body: JSON.stringify({ message: "If an account with that email exists, a password reset link has been sent." }) }));
  await page.goto("/");
  await expect(page.locator("video")).toHaveCount(0, { timeout: 30000 });
  await page.getByText(en.screens.Onboarding.getStarted, { exact: true }).click();
  await page.getByRole("button", { name: "Change language", exact: true }).click();
  await page.getByRole("radio", { name: "العربية", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByText(ar.screens.Welcome.forgotPassword, { exact: true }).click();
  await expect(page.getByText(ar.screens.Welcome.enterYourEmailAboveThenTapForgotPasswordAgain, { exact: true })).toBeVisible();
  await page.getByPlaceholder(ar.screens.Welcome.enterEmailOrPhoneNumber).fill("sdk@example.invalid");
  await page.getByText(ar.screens.Welcome.forgotPassword, { exact: true }).click();
  await expect(page.getByText(ar.screens.Welcome.ifAnAccountExistsForThatEmailWeVeSentPasswordResetInstructions, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تغيير اللغة", exact: true }).click();
  await page.getByRole("radio", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByText(en.screens.Welcome.signUp, { exact: true }).click();
  await expect(page.getByPlaceholder(en.screens.SignUp.enterYourFullName)).toBeVisible();
  await page.getByPlaceholder(en.screens.SignUp.enterYourFullName).fill("Synthetic SDK User");
  await page.getByPlaceholder(en.screens.SignUp.enterYourEmail).fill("sdk@example.invalid");
  await page.getByPlaceholder(en.screens.SignUp.createAPassword).fill("SyntheticSDK58");
  await page.getByPlaceholder(en.screens.SignUp.reEnterYourPassword).fill("SyntheticSDK58");
  await page.getByText(en.screens.SignUp.next, { exact: true }).click();
  await expect(page.getByText(en.screens.SignUp.female, { exact: true })).toBeVisible();
  await expect(page.getByRole("button",{name:en.dateUi.open.replace("{{field}}",en.screens.SignUp.dateOfBirth),exact:true})).toBeVisible();
  await pickDate(page,"date-input","1990-01-15","en");
  await expect(page.getByRole("button",{name:`${en.dateUi.open.replace("{{field}}",en.screens.SignUp.dateOfBirth)}. Jan 15, 1990`,exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

async function accountFixture(page: Page, restore: boolean, language: "en" | "ar" = "en", incomplete = false, firstLaunch = false) {
  const catalog=[
    {id:11,code:"type_2_diabetes",name:"Type 2 Diabetes"},
    {id:28,code:"hypertension",name:"Hypertension"},
    {id:99,code:"hypercholesterolemia",name:"Hypercholesterolemia"},
    {id:42,code:"insulin_resistance",name:"Insulin Resistance"},
  ];
  let records=[
    {id:701,diseaseId:28,conditionCode:"hypertension",diseaseName:"Hypertension",diagnosisDate:null as string|null,isDiagnosed:true,notes:null},
    {id:702,diseaseId:1,conditionCode:"legacy_diabetes",diseaseName:"Diabetes",diagnosisDate:null as string|null,isDiagnosed:true,notes:null},
  ];
  const mutations:{method:string;path:string;body:any}[]=[];
  if(!firstLaunch)await page.addInitScript(({restore,language})=>{
    localStorage.setItem("velora.language.v1",language);
    if(restore)localStorage.setItem("velora_session",JSON.stringify({token:"synthetic-account-fixture",rememberMe:true,user:{userId:"synthetic",fullName:"Synthetic UI User",email:"ui@example.invalid",gender:"male",dateOfBirth:"1990-01-01"}}));
  },{restore,language});
  await page.route("**/api/**",async route=>{
    const request=route.request(),path=new URL(request.url()).pathname,method=request.method();
    if(method==="OPTIONS"){await route.fulfill({status:204,headers:fixtureHeaders});return;}
    if(method!=="GET")mutations.push({method,path,body:request.postData()?request.postDataJSON():null});
    let body:unknown={},status=200;
    if(path.endsWith("/Auth/login"))body={token:"synthetic-account-fixture",userId:"synthetic",fullName:"Synthetic UI User",email:"ui@example.invalid",requiresProfileCompletion:false};
    else if(path.endsWith("/Onboarding/status"))body={requiresProfileCompletion:incomplete,nextStep:incomplete?"BodyInformation":null};
    else if(path.endsWith("/Onboarding/body")||path.endsWith("/Onboarding/lifestyle"))body={};
    else if(path.endsWith("/User/preferences"))body={preferredLanguage:language};
    else if(path.endsWith("/recommendations/latest"))body=[];
    else if(path.endsWith("/recommendations/context"))body={weatherConsent:false};
    else if(path.endsWith("/recommendations/ensure"))body={status:"Generated"};
    else if(path.endsWith("/recommendations/impressions"))status=204;
    else if(path.endsWith("/recommendations/today"))body={planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",isStale:false,isProfileComplete:true,status:"Generated",generatedAt:new Date().toISOString(),nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,recommendations:[],completedToday:[]};
    else if(path.endsWith("/recommendations/status")){status=404;body={message:"No attempt"};}
    else if(path.endsWith("/UserHealthProfile"))body=[{id:1,heightCm:170,weightKg:75,bmi:25.95,waistCircumferenceCm:85,activityLevel:"LightlyActive",sleepHours:8,stressLevel:"Low",isSmoker:false,waterIntakeLitersPerDay:2}];
    else if(path.endsWith("/Admin/Disease"))body=catalog;
    else if(["/Reminder","/LabResult","/BloodPressureReading","/Medication"].some(suffix=>path.endsWith(suffix))&&method==="GET")body=[];
    else if(path.endsWith("/UserDisease")){
      if(method==="GET")body=records;
      else if(method==="POST"){
        const payload=request.postDataJSON(),condition=catalog.find(item=>item.id===payload.diseaseId)!;
        const saved={id:800+records.length,diseaseId:condition.id,conditionCode:condition.code,diseaseName:condition.name,diagnosisDate:payload.diagnosisDate,isDiagnosed:payload.isDiagnosed,notes:null};
        records.push(saved);body=saved;status=201;
      }else throw Error("Unexpected condition request");
    } else if(/\/UserDisease\/\d+$/.test(path)){
      const id=Number(path.split("/").pop());
      if(method==="DELETE"){records=records.filter(record=>record.id!==id);status=204;}
      else if(method==="PUT"){const record=records.find(item=>item.id===id)!;Object.assign(record,request.postDataJSON());body=record;}
      else throw Error("Unexpected condition method");
    } else if((body=newerRoute(path,method))===null)throw Error(`Unexpected isolated API fixture route: ${method} ${path}`);
    await route.fulfill({status,headers:fixtureHeaders,contentType:"application/json",body:status===204?undefined:JSON.stringify(body)});
  });
  return {mutations,records:()=>records};
}

test("profile separates saved conditions, adds another condition, edits its date and confirms removal",async({page})=>{
  const fixture=await accountFixture(page,true);
  const pageErrors:string[]=[];page.on("pageerror",error=>pageErrors.push(error.message));
  await page.goto("/");await expect(page.locator("video")).toHaveCount(0,{timeout:30000});
  await homeReady(page);
  await page.getByText(en.screens.BottomNav.profile,{exact:true}).click();
  await page.getByTestId("profile-open-health").click();
  await page.getByTestId("profile-section-conditions").click();
  await expect(page.getByText(en.conditionsUi.recorded,{exact:true})).toHaveCount(1);
  await expect(page.getByText(en.conditionsUi.notRecorded,{exact:true})).toHaveCount(3);
  await expect(page.getByText(en.conditionsUi.legacyTitle,{exact:true})).toBeVisible();
  await page.waitForTimeout(1400); // Finish the existing screen-transition animation before visual QA.
  await page.getByTestId("user-conditions").screenshot({path:"test-results/profile-conditions-en.png"});
  expect(fixture.mutations.filter(call=>call.path.includes("/UserDisease"))).toEqual([]);
  await page.getByRole("button",{name:"Add Type 2 Diabetes",exact:true}).click();
  await page.getByRole("button",{name:en.conditionsUi.save,exact:true}).click();
  await expect(page.getByText(en.conditionsUi.recorded,{exact:true})).toHaveCount(2);
  expect(fixture.mutations.at(-1)?.body).toEqual({diseaseId:11,isDiagnosed:true,diagnosisDate:null});
  expect(fixture.records().some(record=>record.conditionCode==="legacy_diabetes")).toBe(true);
  await page.getByRole("button",{name:"Edit Type 2 Diabetes",exact:true}).click();
  await pickDate(page,"diagnosis-date","2024-03-05","en");
  await page.getByRole("button",{name:en.conditionsUi.save,exact:true}).click();
  await expect(page.getByText("Mar 5, 2024",{exact:true})).toBeVisible();
  expect(fixture.mutations.at(-1)?.body).toEqual({diagnosisDate:"2024-03-05",isDiagnosed:true,notes:null});
  await page.getByRole("button",{name:"Remove Type 2 Diabetes",exact:true}).click();
  await page.getByRole("button",{name:en.common.cancel,exact:true}).click();
  expect(fixture.mutations.filter(call=>call.method==="DELETE")).toHaveLength(0);
  await page.getByRole("button",{name:"Remove Type 2 Diabetes",exact:true}).click();
  await page.getByRole("button",{name:en.conditionsUi.confirmRemove,exact:true}).click();
  await expect(page.getByText(en.conditionsUi.recorded,{exact:true})).toHaveCount(1);
  expect(fixture.records().some(record=>record.conditionCode==="hypertension")).toBe(true);
  expect(pageErrors).toEqual([]);
});

async function expectArabicAlignment(page: Page) {
  const textStyles = await page.locator("[dir]").evaluateAll(elements => elements
    .filter(element => element.getClientRects().length && Array.from(element.childNodes)
      .some(node => node.nodeType === Node.TEXT_NODE && /[\u0621-\u064a]/.test(node.textContent ?? "")))
    .map(element => ({ text: element.textContent, align: getComputedStyle(element).textAlign, direction: getComputedStyle(element).direction })));
  expect(textStyles.length).toBeGreaterThan(3);
  // REC-12B: labels centred by design (tiles, tabs, buttons) stay centred; running text and every direction stay strict.
  expect(textStyles.filter(style=>!["right","center"].includes(style.align)||style.direction!=="rtl")).toEqual([]);
  expect(textStyles.filter(style=>style.align==="right").length).toBeGreaterThan(0);
}

test.describe("on a phone set to Arabic",()=>{
test.use({locale:"ar"});
test("Arabic intro and registration align labels, validation and editable text at the right",async({page})=>{
  await accountFixture(page,false,"ar",false,true); // nothing stored: the first launch of this installation
  await page.goto("/");
  await expect(page.getByText(ar.screens.Onboarding.getStarted,{exact:true})).toBeVisible();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect(page.getByTestId("app-layout")).toHaveAttribute("dir","rtl");
  await expectArabicAlignment(page);
  await page.getByText(ar.screens.Onboarding.getStarted,{exact:true}).click();
  const email=page.getByPlaceholder(ar.screens.Welcome.enterEmailOrPhoneNumber);
  await expect(email).toHaveCSS("text-align","right");
  await expect(email).toHaveAttribute("dir","rtl");
  await email.fill("ui@example.invalid");
  await expect(email).toHaveAttribute("dir","ltr");
  await expect(email).toHaveCSS("text-align","right");
  await page.getByText(ar.screens.Welcome.signUp,{exact:true}).click();
  const name=page.getByPlaceholder(ar.screens.SignUp.enterYourFullName);
  await name.fill("أ");
  await expect(page.getByText(ar.screens.SignUp["3150CharactersLettersSpacesHyphensOrApostrophesOnly"],{exact:true})).toBeVisible();
  await expectArabicAlignment(page);
  await expect(name).toHaveCSS("text-align","right");
  await expect(name).toHaveAttribute("dir","rtl");
  const labelBox=await page.getByText(ar.screens.SignUp.fullName,{exact:true}).boundingBox();
  const inputRowBox=await name.locator("..").boundingBox();
  expect(Math.abs(labelBox!.x+labelBox!.width-inputRowBox!.x-inputRowBox!.width)).toBeLessThan(2);
  await name.fill("مستخدم تجريبي");
  await page.getByPlaceholder(ar.screens.SignUp.enterYourEmail).fill("ui@example.invalid");
  await page.getByPlaceholder(ar.screens.SignUp.createAPassword).fill("SyntheticUi1");
  await page.getByPlaceholder(ar.screens.SignUp.reEnterYourPassword).fill("SyntheticUi1");
  await page.waitForTimeout(1500); // Finish the existing transition before visual QA.
  await page.getByTestId("app-layout").screenshot({path:"test-results/rtl-registration-ar.png"});
  await page.getByText(ar.screens.SignUp.next,{exact:true}).click();
  await expect(page.getByText(ar.screens.SignUp.gender,{exact:true})).toBeVisible();
  await expectArabicAlignment(page);
  await expect(page.getByText(ar18.picker.chooseDate,{exact:true})).toHaveCSS("text-align","right");
  await expect(page.getByTestId("date-input")).toHaveAttribute("aria-label",ar.dateUi.open.replace("{{field}}",ar.screens.SignUp.dateOfBirth));
});
});

test("Arabic home, profile, record forms and modal roots use one RTL layout",async({page})=>{
  const fixture=await accountFixture(page,true,"ar");
  await page.goto("/");
  await homeReady(page);
  await expectArabicAlignment(page);
  const home=await page.getByText(ar.screens.BottomNav.home,{exact:true}).boundingBox();
  const profile=await page.getByText(ar.screens.BottomNav.profile,{exact:true}).boundingBox();
  expect(home!.x).toBeGreaterThan(profile!.x);
  await page.getByText(ar.screens.BottomNav.profile,{exact:true}).click();
  await expect(page.getByTestId("profile-screen")).toBeVisible();
  await expectArabicAlignment(page);
  await page.getByTestId("profile-open-health").click();
  await expect(page.getByTestId("health-profile-screen")).toBeVisible();
  await expectArabicAlignment(page);
  await page.getByTestId("profile-section-personal").click();
  const height=page.getByTestId("profile-height");
  await expect(height).toHaveValue("170");
  await expect(height).toHaveCSS("text-align","right");
  await expect(height).toHaveAttribute("dir","ltr");
  await expectArabicAlignment(page);
  await page.getByTestId("profile-section-conditions").click();
  await page.getByRole("button",{name:ar.conditionsUi.removeLabel.replace("{{condition}}",ar.screens.HealthInfo.hypertension),exact:true}).click();
  await expect(page.getByTestId("condition-dialog-layout")).toHaveAttribute("dir","rtl");
  await expectArabicAlignment(page);
  await page.getByTestId("condition-dialog-layout").getByRole("button",{name:ar.common.cancel,exact:true}).click();
  await page.getByTestId("screen-back").click();
  await homeReady(page);
  await page.getByText(ar.screens.BottomNav.profile,{exact:true}).click();
  await page.getByRole("button",{name:"تغيير اللغة",exact:true}).click();
  await expect(page.getByTestId("language-dialog-layout")).toHaveAttribute("dir","rtl");
  await expectArabicAlignment(page);
  await page.getByRole("radio",{name:"العربية",exact:true}).click();
  await expect(page.getByTestId("language-dialog-layout")).toHaveCount(0);
  const forms=[
    {row:"profile-labs",add:ar.screens.LabResults.addLabResult,input:"lab-fastingGlucose"},
    {row:"profile-bp",add:ar.screens.BloodPressure.addReading,input:"bp-systolic"},
    {row:"profile-medication",add:ar.screens.Medication.addMedication,input:"med-name"},
  ];
  for(const form of forms){
    await settled(page);
    await page.getByTestId(form.row).click();
    await page.getByRole("button",{name:form.add,exact:true}).first().click();
    await expectArabicAlignment(page);
    const input=page.getByTestId(form.input);
    await expect(input).toHaveCSS("text-align","right");
    await expect(input).toHaveAttribute("dir","rtl");
    if(form.input==="med-name"){
      await input.fill("دواء تجريبي");await expect(input).toHaveAttribute("dir","rtl");
      await settled(page);
      await page.getByTestId("app-layout").screenshot({path:"test-results/rtl-medication-ar.png"});
    }else{
      await input.fill("١٢٠");await expect(input).toHaveValue("120");
      await expect(input).toHaveAttribute("dir","ltr");
    }
    // leaving a changed form asks first, in the same layout
    await page.getByTestId("screen-back").click();
    await expect(page.getByTestId("unsaved-dialog")).toBeVisible();
    await expectArabicAlignment(page);
    await page.getByTestId("unsaved-dialog-confirm").click();
    await expect(page.getByTestId("profile-screen")).toBeVisible();
  }
  expect(fixture.mutations.filter(call=>!call.path.endsWith("/User/preferences"))).toEqual([]);
});

test("Arabic health onboarding keeps body, lifestyle and family-history text aligned right",async({page})=>{
  const fixture=await accountFixture(page,true,"ar",true);
  await page.goto("/");
  await expect(page.getByText(ar.screens.HealthInfo.tellUsAboutYourHealth,{exact:true})).toBeVisible();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expectArabicAlignment(page);
  for(const [placeholder,value] of [[ar.screens.HealthInfo.eG170,"١٧٠"],[ar.screens.HealthInfo.eG68,"٧٥"],[ar.screens.HealthInfo.eG80,"٨٥"]]){
    const input=page.getByPlaceholder(placeholder,{exact:true});await input.fill(value);
    await expect(input).toHaveCSS("text-align","right");await expect(input).toHaveAttribute("dir","ltr");
  }
  await page.getByText(ar.screens.HealthInfo.light,{exact:true}).click();
  // REC13C: the activity category of the energy estimate is asked explicitly; the form does not continue without it
  await page.getByText(ar.screens.HealthInfo.next,{exact:true}).click();
  await expect(page.getByText(ar.screens.HealthInfo.sleepHoursPerNight,{exact:true})).toHaveCount(0);
  await page.getByTestId("onboarding-nasem-activity").getByTestId("nasem-activity-lowActive").click();
  await page.getByText(ar.screens.HealthInfo.next,{exact:true}).click();
  await expect(page.getByText(ar.screens.HealthInfo.sleepHoursPerNight,{exact:true})).toBeVisible();
  await expectArabicAlignment(page);
  await page.getByPlaceholder(ar.screens.HealthInfo.eG75,{exact:true}).fill("٨");
  await page.getByText(ar.screens.HealthInfo.low,{exact:true}).click();
  await page.getByText(ar.screens.HealthInfo.no,{exact:true}).click();
  await page.getByPlaceholder(ar.screens.HealthInfo.eG25,{exact:true}).fill("٢٫٥");
  await page.getByText(ar.screens.HealthInfo.next,{exact:true}).click();
  await expect(page.getByText(ar.screens.HealthInfo.selectAConditionAboveToAddFamilyHistoryForIt,{exact:true})).toBeVisible();
  await expectArabicAlignment(page);
  await page.waitForTimeout(1500);
  await page.getByTestId("app-layout").screenshot({path:"test-results/rtl-health-conditions-ar.png"});
  expect(fixture.mutations.filter(call=>!call.path.endsWith("/User/preferences")).map(call=>call.path)).toEqual(["/api/User/Onboarding/body","/api/User/Onboarding/lifestyle"]);
});

test("Arabic conditions and calendar keep RTL layout with explicit year and month browsing",async({page})=>{
  const fixture=await accountFixture(page,true,"ar");
  await page.goto("/");await homeReady(page);
  await page.getByText(ar.screens.BottomNav.profile,{exact:true}).click();
  await page.getByTestId("profile-open-health").click();
  await page.getByTestId("profile-section-conditions").click();
  await expect(page.locator("html")).toHaveAttribute("dir","rtl");
  await expect(page.getByText(ar.conditionsUi.recorded,{exact:true})).toHaveCount(1);
  await page.waitForTimeout(1400);
  await page.getByRole("button",{name:ar.conditionsUi.addLabel.replace("{{condition}}",ar.screens.HealthInfo.insulinResistance),exact:true}).click();
  await page.getByRole("button",{name:ar.dateUi.open.replace("{{field}}",ar.conditionsUi.diagnosisDate),exact:true}).click();
  await page.getByRole("button",{name:ar.dateUi.chooseYear,exact:true}).click();
  await page.getByRole("button",{name:"2024",exact:true}).click();
  await page.getByRole("button",{name:new Intl.DateTimeFormat("ar",{month:"short"}).format(new Date(2024,2,1)),exact:true}).click();
  await page.waitForTimeout(350); // Wait for the Modal's existing fade before capturing its contents.
  await page.getByTestId("date-calendar").screenshot({path:"test-results/calendar-ar.png"});
  await page.getByRole("button",{name:`${ar.dateUi.chooseDay} 2024-03-05`,exact:true}).click();
  await page.getByRole("button",{name:ar.conditionsUi.save,exact:true}).click();
  await expect(page.getByText(ar.conditionsUi.recorded,{exact:true})).toHaveCount(2);
  expect(fixture.mutations.at(-1)?.body).toEqual({diseaseId:42,isDiagnosed:true,diagnosisDate:"2024-03-05"});
});

for(const remember of [false,true])test(`Remember me ${remember?"keeps":"does not keep"} the login across a reload`,async({page})=>{
  const fixture=await accountFixture(page,false);
  // REC18: this installation has a saved language, so it is not a first launch and opens on the sign-in screen.
  await page.goto("/");
  await page.getByPlaceholder(en.screens.Welcome.enterEmailOrPhoneNumber).fill("ui@example.invalid");
  await page.getByPlaceholder(en.screens.Welcome.enterYourPassword).fill("SyntheticUi1");
  const checkbox=page.getByRole("checkbox",{name:en.accountUi.rememberMe,exact:true});
  await expect(checkbox).not.toBeChecked();if(remember)await checkbox.click();
  await page.getByText(en.screens.Welcome.continue,{exact:true}).click();
  await homeReady(page);
  const saved=await page.evaluate(()=>localStorage.getItem("velora_session"));
  if(remember){expect(saved).toContain("synthetic-account-fixture");expect(saved).not.toContain("SyntheticUi1");}
  else expect(saved).toBeNull();
  expect(fixture.mutations.find(call=>call.path.endsWith("/Auth/login"))?.body).toEqual({email:"ui@example.invalid",password:"SyntheticUi1"});
  // Reload without reseeding storage: addInitScript only sets language for this fixture.
  await page.reload();
  if(remember)await homeReady(page);
  else{
    await expect(page.getByPlaceholder(en.screens.Welcome.enterEmailOrPhoneNumber)).toBeVisible();
    await expect(page.getByTestId("home-category-grid")).toHaveCount(0);
  }
});

test("Arabic Remember me aligns text and checkbox right, reverses for English and explains a gateway login failure",async({page})=>{
  await page.addInitScript(()=>localStorage.setItem("velora.language.v1","ar"));
  await page.route("**/api/**",async route=>{
    if(route.request().method()==="OPTIONS"){await route.fulfill({status:204,headers:fixtureHeaders});return;}
    if(new URL(route.request().url()).pathname.endsWith("/Auth/login")){
      await route.fulfill({status:530,headers:fixtureHeaders,contentType:"text/plain",body:"error code: 1033\n"});return;
    }
    throw Error("Unexpected request in the isolated gateway/RTL fixture");
  });
  await page.goto("/");
  // REC18: an installation with a saved language is not a first launch, so it opens on the sign-in screen.
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  const checkbox=page.getByRole("checkbox",{name:ar.accountUi.rememberMe,exact:true});
  await expect(checkbox).toBeVisible();
  await expect(page.getByText(ar.accountUi.rememberMe,{exact:true})).toHaveCSS("text-align","right");
  await expect(page.getByText(ar.accountUi.rememberHint,{exact:true})).toHaveCSS("text-align","right");
  const mark=await page.getByTestId("remember-mark").boundingBox(),copy=await page.getByTestId("remember-copy").boundingBox();
  expect(mark!.x).toBeGreaterThan(copy!.x+copy!.width);
  await checkbox.click();await expect(checkbox).toBeChecked();
  await page.waitForTimeout(1400);
  await checkbox.screenshot({path:"test-results/remember-me-ar.png"});
  await page.getByPlaceholder(ar.screens.Welcome.enterEmailOrPhoneNumber).fill("synthetic@example.invalid");
  await page.getByPlaceholder(ar.screens.Welcome.enterYourPassword).fill("SyntheticOnly1");
  await page.getByText(ar.screens.Welcome.continue,{exact:true}).click();
  await expect(page.getByText(ar.errors.gateway,{exact:true})).toBeVisible();
  await expect(page.getByText(ar.auth.invalidLogin,{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"تغيير اللغة",exact:true}).click();
  await page.getByRole("radio",{name:"English",exact:true}).click();
  await expect(page.getByText(en.accountUi.rememberMe,{exact:true})).toHaveCSS("text-align","left");
  await expect(page.getByText(en.accountUi.rememberHint,{exact:true})).toHaveCSS("text-align","left");
  await expect(page.getByTestId("app-layout")).toHaveAttribute("dir","ltr");
  await expect(page.getByPlaceholder(en.screens.Welcome.enterEmailOrPhoneNumber)).toHaveCSS("text-align","left");
  await expect(page.getByPlaceholder(en.screens.Welcome.enterYourPassword)).toHaveCSS("text-align","left");
  const englishMark=await page.getByTestId("remember-mark").boundingBox(),englishCopy=await page.getByTestId("remember-copy").boundingBox();
  expect(englishMark!.x+englishMark!.width).toBeLessThan(englishCopy!.x);
});


test("stale daily plan queues and Refresh rechecks context while history is paged",LEGACY,async({page})=>{
  await accountFixture(page,true);
  const calls:{path:string;method:string}[]=[];
  const item={id:818,recommendationCatalogId:"diet_007",title:en.recommendations.diet_007.title,description:en.recommendations.diet_007.description,category:"Diet",safetyStatus:"safe",score:80,reasonCodes:["LOW_SUGAR_PRIORITY"],explanation:"Synthetic plan fixture",feedback:null,isCompleted:false,generationId:"daily-fixture",generatedAt:new Date().toISOString(),completedAt:null,recurrence:"daily"};
  let plan={planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",isStale:true,isProfileComplete:true,status:null as string|null,generatedAt:null as string|null,nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,recommendations:[item],completedToday:[]};
  await page.route("**/api/AI/recommendations/**",async route=>{
    const url=new URL(route.request().url()),method=route.request().method();calls.push({path:url.pathname,method});
    if(method==="OPTIONS"){await route.fulfill({status:204,headers:fixtureHeaders});return;}
    let body:unknown;
    if(url.pathname.endsWith("/context"))body={weatherConsent:false};
    else if(url.pathname.endsWith("/today"))body=plan;
    else if(url.pathname.endsWith("/ensure")){plan.status="Pending";body={status:"Pending",message:"Queued"};}
    else if(url.pathname.endsWith("/my")){
      const skip=Number(url.searchParams.get("skip"));expect(url.searchParams.get("take")).toBe("50");
      body=Array.from({length:skip===0?50:1},(_,index)=>({...item,id:1000+skip+index}));
    }else throw Error(`Unexpected lifecycle route ${url.pathname}`);
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(body)});
  });
  await page.goto("/");await expect(page.getByText(en.home.todayRecommendations,{exact:true})).toBeVisible();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect.poll(()=>calls.filter(call=>call.path.endsWith("/ensure")).length).toBe(1);
  await expect(page.getByText(en.recommendationUi.pending,{exact:true})).toBeVisible();
  await expect(page.getByTestId("recommendation-818")).toHaveCount(0); // stale data must not leak into remaining tasks.
  plan={...plan,status:"Generated",isStale:false,generatedAt:new Date().toISOString()};
  await page.getByRole("button",{name:en.common.refresh,exact:true}).click();
  await expect(page.getByTestId("recommendation-818")).toBeVisible();
  await page.getByTestId("daily-recommendations").screenshot({path:"test-results/daily-remaining-en.png"});
  await page.getByRole("button",{name:en.recommendationUi.planDetails,exact:true}).click();
  await expect(page.getByText(en.recommendationUi.refreshHint,{exact:true})).toBeVisible();
  expect(calls.filter(call=>call.path.endsWith("/ensure"))).toHaveLength(2);
  expect(calls.filter(call=>call.path.endsWith("/generate"))).toHaveLength(0);
  await page.getByRole("tab",{name:en.recommendationUi.tab_history,exact:true}).click();
  await expect(page.locator('[data-testid^="recommendation-"]')).toHaveCount(50);
  await page.getByRole("button",{name:en.recommendationUi.more,exact:true}).click();
  await expect(page.locator('[data-testid^="recommendation-"]')).toHaveCount(51);
  await expect(page.getByRole("button",{name:en.recommendationUi.more,exact:true})).toHaveCount(0);
});

test("Arabic failed plan hides old content, controls retry and explains incomplete profiles",LEGACY,async({page})=>{
  await accountFixture(page,true,"ar");let retries=0,ensures=0;
  let plan={planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",isStale:true,isProfileComplete:true,status:"Failed" as string|null,generatedAt:null,nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:2,recommendations:[],completedToday:[]};
  await page.route("**/api/AI/recommendations/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==="OPTIONS"){await route.fulfill({status:204,headers:fixtureHeaders});return;}
    let body:unknown=plan;
    if(path.endsWith("/generate")){retries++;plan={...plan,status:"Pending",retryAfterSeconds:0};body={status:"Pending",message:"Queued"};}
    else if(path.endsWith("/ensure")){ensures++;throw Error("Failed/incomplete plans must not automatically retry from the UI");}
    else if(path.endsWith("/context"))body={weatherConsent:false};
    else if(!path.endsWith("/today"))throw Error(`Unexpected retry route ${path}`);
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(body)});
  });
  await page.goto("/");await expect(page.getByText(ar.home.todayRecommendations,{exact:true})).toBeVisible();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  const retry=page.getByRole("button",{name:ar.common.retry,exact:true});
  await expect(retry).toBeEnabled({timeout:5000});await retry.click();
  await expect.poll(()=>retries).toBe(1);
  await expect(page.getByText(ar.recommendationUi.pending,{exact:true})).toBeVisible();
  await expect(page.getByText(ar.recommendationUi.pendingBody,{exact:true})).toHaveCSS("text-align","right");
  await expect(page.getByText(ar.recommendationUi.stale,{exact:true})).toHaveCount(0);
  await page.getByTestId("daily-recommendations").screenshot({path:"test-results/daily-pending-ar.png"});
  plan={...plan,status:null,isProfileComplete:false};
  await page.getByRole("button",{name:ar.common.refresh,exact:true}).click();
  await expect(page.getByText(ar.recommendationUi.incomplete,{exact:true})).toBeVisible();
  expect(ensures).toBe(0);expect(retries).toBe(1);
});

test("Arabic failure uses one concise state, left icon, right-aligned wrapped text and preserves retry errors",LEGACY,async({page})=>{
  await page.setViewportSize({width:360,height:850});
  await accountFixture(page,true,"ar");
  let reads=0,retries=0,failed=true;
  const plan=()=>({planDate:"2026-11-03",timeZoneId:"UTC",isStale:true,isProfileComplete:true,status:failed?"Failed":"Pending",failureCode:"ai_unreachable",generationId:"synthetic-attempt",generatedAt:null,nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,recommendations:[],completedToday:[]});
  await page.route("**/api/AI/recommendations/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==="OPTIONS"){await route.fulfill({status:204,headers:fixtureHeaders});return;}
    if(path.endsWith("/today"))reads++;
    else if(path.endsWith("/context")){
      await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({weatherConsent:false})});return;
    }
    else if(path.endsWith("/generate")){
      retries++;failed=false;
      await route.fulfill({status:504,headers:fixtureHeaders,contentType:"application/json",body:'{}'});return;
    }else throw Error(`Unexpected automatic generation ${path}`);
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(plan())});
  });
  await page.goto("/");await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  const state=page.getByTestId("plan-state");
  await expect(state).toContainText(ar.recommendationUi.failures.ai_unreachable);
  // Wait after the app is mounted; an early count=0 can precede the splash's first render.
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect(page.getByText(ar.recommendationUi.stale,{exact:true})).toHaveCount(0);
  await expect(page.getByText(ar.recommendationUi.unavailable,{exact:true})).toHaveCount(0);
  const copy=page.getByText(ar.recommendationUi.failures.ai_unreachable,{exact:true});
  await expect(copy).toHaveCSS("text-align","right");await expect(copy).toHaveCSS("direction","rtl");
  const iconBox=await page.getByTestId("plan-state-icon").boundingBox(),copyBox=await copy.boundingBox();
  expect(iconBox!.x+iconBox!.width).toBeLessThan(copyBox!.x);
  expect(copyBox!.height).toBeGreaterThan(30); // actual wrapped paragraph, not a one-line alignment probe
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByTestId("daily-recommendations").screenshot({path:"test-results/recommendations-failed-ar.png"});
  await page.getByRole("button",{name:ar.common.refresh,exact:true}).click();
  expect(retries).toBe(0);expect(reads).toBeGreaterThan(1);
  await page.getByRole("button",{name:ar.common.retry,exact:true}).click();
  await expect(page.getByRole("alert")).toContainText(ar.errors.timeout);
  expect(retries).toBe(1);
});

test("Arabic cold-start details explain the model and allow weather consent revocation",LEGACY,async({page})=>{
  await page.clock.install();
  await accountFixture(page,true,"ar");
  let consent=true;
  let contextChecks=0;
  await page.route("**/api/AI/recommendations/ensure**", async route=>{
    contextChecks++;
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({status:"Generated"})});
  });
  const posts:unknown[]=[];
  const item={id:2199,recommendationCatalogId:"diet_007",title:"Stored English",description:"Stored snapshot",category:"Diet",
    safetyStatus:"safe",score:78,reasonCodes:["LOW_SUGAR_PRIORITY","COLD_START_MODEL_RANKING"],explanation:"Synthetic cold-start fixture",
    feedback:null,isCompleted:false,generationId:"synthetic-cold-start",generatedAt:new Date().toISOString(),
    rankingStrategy:"cold_start_weak_v1",rankingModelVersion:"cs_0123456789ab",isExperimentalRanking:true};
  await page.route("**/api/AI/recommendations/today",route=>route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",
    body:JSON.stringify({planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",isStale:false,isProfileComplete:true,status:"Generated",
      generatedAt:new Date().toISOString(),nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,recommendations:[item],completedToday:[]})}));
  await page.route("**/api/AI/recommendations/context",async route=>{
    if(route.request().method()==="POST"){const body=route.request().postDataJSON();posts.push(body);consent=body.useWeather;}
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({weatherConsent:consent})});
  });
  await page.goto("/");
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect(page.getByTestId("recommendation-2199")).toBeVisible();
  // Location consent is visible immediately, without expanding technical plan details.
  await expect(page.getByRole("button",{name:ar.recommendationUi.disableWeather,exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:ar.recommendationUi.manageWeather,exact:true}).click();
  await page.getByRole("button",{name:ar.recommendationUi.planDetails,exact:true}).click();
  await expect(page.getByText(ar.recommendationUi.experimentalModel,{exact:true})).toBeVisible();
  await expect(page.getByText(ar.recommendationUi.weatherPrivacy,{exact:true})).toHaveCSS("text-align","right");
  await expect.poll(()=>contextChecks).toBe(1);
  await expect(page.getByRole("button",{name:ar.recommendationUi.disableWeather,exact:true})).toBeEnabled();
  await page.clock.fastForward(15*60*1000 + 1000);
  await expect.poll(()=>contextChecks).toBeGreaterThan(1);
  await page.getByRole("button",{name:ar.recommendationUi.disableWeather,exact:true}).click();
  await expect(page.getByRole("button",{name:ar.recommendationUi.enableWeather,exact:true})).toBeVisible();
  expect(posts).toEqual([{useWeather:false}]);
});

test("saving a lab shows the server reference notice with the actual recorded date",async({page})=>{
  await accountFixture(page,true,"ar");
  let posted:any=null;
  await page.route("**/api/User/LabResult",async route=>{
    const request=route.request();
    if(request.method()==="POST")posted=request.postDataJSON();
    const body=request.method()==="POST" ? {id:910,...request.postDataJSON(),alerts:[{
      code:"GLUCOSE_ABOVE_REFERENCE",measurement:"fastingGlucose",value:180,secondValue:null,unit:"mg/dL",
      measuredAt:"2026-01-15T00:00:00",sourceUrl:"https://www.niddk.nih.gov/health-information/diabetes/overview/tests-diagnosis"
    }]} : [];
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(body)});
  });
  await page.goto("/");
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await homeReady(page);
  await page.getByTestId("quick-labs").click();
  await page.getByRole("button",{name:ar.screens.LabResults.addLabResult,exact:true}).first().click();
  await page.getByTestId("lab-fastingGlucose").fill("180");
  await pickDate(page,"when-date","2026-01-15","ar");
  await page.getByTestId("lab-save").click();
  await expect.poll(()=>posted?.fastingGlucose).toBe(180);
  expect(posted.testDate).toMatch(/^2026-01-15/);
  const notice=page.getByRole("alert").filter({hasText:"180 mg/dL"});
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("15");
  await expect(notice).toContainText("2026");
  await expect(notice).toContainText("لا تثبت تشخيصًا");
});

for(const language of ["ar","en"] as const) test(`local exercise check collects current answers and returns to eligible activities (${language})`,async({page})=>{
  await accountFixture(page,true,language);
  await page.route("**/api/User/UserDisease",route=>route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",
    body:JSON.stringify([{id:811,conditionCode:"type_2_diabetes",isDiagnosed:true}])}));
  let saved:any=null;
  await page.route("**/api/User/ExerciseSafetyScreening**",async route=>{
    const path=new URL(route.request().url()).pathname;
    let status=200,body:any={hasScreening:false,completeness:"not_collected",rescreenRequired:false};
    if(path.endsWith("/current")){status=404;body={code:"SCREENING_NOT_FOUND"};}
    if(route.request().method()==="POST"){
      saved=route.request().postDataJSON();
      body={...saved,screeningId:"11111111-1111-4111-8111-111111111111",
        answeredAtUtc:new Date().toISOString(),submittedAtUtc:new Date().toISOString()};
    }
    await route.fulfill({status,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(body)});
  });
  // the server offers activities only after the answers are saved
  await page.route("**/api/v3/recommendations?**",async route=>{
    const body:any=newerRoute("/api/v3/recommendations","GET");
    body.categories.exercise=saved ? {status:"recommendations_available",returned:1,eligible_total:1,items:[{id:"synthetic-991",candidate_id:"EX-1",category:"exercise",name_en:"Gentle stretching",
      name_ar:"تمدد خفيف",eligibility_status:"eligible",rank:1,ranking_score:1,ranking_score_meaning:"",review_status:"approved",test_only:false}]}
      : {status:"information_required",items:[],data_requests:[{item:"exercise_screening"}]};
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(body)});
  });
  await page.goto("/");
  await homeReady(page);
  const copy=(language==="ar" ? ar : en).screens.ExerciseSafety;
  await expect(page.getByText(language==="ar" ? "تمدد خفيف":"Gentle stretching",{exact:true})).toHaveCount(0);
  await page.getByTestId("quick-exerciseSafety").click();
  const header=page.getByTestId("exercise-header");
  await expect(header.getByRole("heading")).toHaveCSS("text-align",language==="ar" ? "right" : "left");
  const iconBox=await header.getByRole("button").boundingBox(),textBox=await header.getByRole("heading").boundingBox();
  expect(iconBox!.x).toBeLessThan(textBox!.x);
  await page.getByRole("button",{name:copy.continue,exact:true}).click();
  await expect(page.getByTestId("navigation-transition")).toHaveCount(0);
  await page.screenshot({path:`test-results/exercise-${language}.png`,fullPage:true});
  for(let section=0;section<4;section++){
    if(section===1){
      await expect(page.getByTestId("recorded-diabetes")).toContainText(copy.recordedDiabetes);
      await expect(page.getByRole("radiogroup",{name:copy.history.knownMetabolicDisease,exact:true})).toHaveCount(0);
      await expect(page.getByRole("radiogroup",{name:copy.insulinQuestion,exact:true})).toBeVisible();
    }
    const groups=await page.getByRole("radiogroup").all();
    expect(groups.length).toBeGreaterThan(0);
    for(const group of groups){
      await expect(group.locator('[role="radio"][aria-selected="true"]')).toHaveCount(0);
      await group.getByRole("radio",{name:new RegExp(" "+copy.answers.no+"$")}).click();
    }
    await page.getByRole("button",{name:copy.next,exact:true}).click();
  }
  await page.getByRole("radio",{name:new RegExp(" "+copy.clearance.options.unknown+"$")}).click();
  await page.getByRole("button",{name:copy.next,exact:true}).click();
  await page.getByRole("button",{name:copy.submit,exact:true}).click();
  await expect(page.getByText(copy.confirmTitle,{exact:true})).toBeVisible();
  expect(saved.symptoms.unusualFatigueWithUsualActivities).toBe("no");
  expect(saved.currentlyExercising).toBe("no");
  expect(saved.knownMetabolicDisease).toBe("yes");
  expect(saved.insulinOrInsulinSecretagogue).toBe("no");
  expect(saved.exerciseDaysPerWeek).toBeNull();
  await page.getByRole("button",{name:copy.done,exact:true}).click();
  await homeReady(page);
  await expect(page.getByTestId("home-category-exercise")).toContainText("1");
  await expect(page.getByText(language==="ar" ? "تمدد خفيف":"Gentle stretching",{exact:true})).toBeVisible();
});

for(const language of ["ar","en"] as const) test(`weather permission, retry and bilingual layout (${language})`,LEGACY,async({page})=>{
  await accountFixture(page,true,language);
  const copy=(language==="ar" ? ar : en).recommendationUi;
  await page.addInitScript(()=>{
    (window as any).__allowLocation=false;
    Object.defineProperty(navigator,"geolocation",{configurable:true,value:{
      getCurrentPosition:(success:any,failure:any)=>{
        if((window as any).__allowLocation) success({coords:{latitude:31.5326,longitude:35.0998}});
        else failure({code:1});
      }
    }});
    // The explicit action must work without relying on permissions.query.
    Object.defineProperty(navigator,"permissions",{configurable:true,value:undefined});
  });
  const posts:any[]=[];let consent=false,daytime=true;
  await page.route("**/api/AI/recommendations/context",async route=>{
    if(route.request().method()==="POST") {const body=route.request().postDataJSON();posts.push(body);consent=body.useWeather;}
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({weatherConsent:consent,weatherAvailable:consent,weatherCondition:"sunny",temperatureC:22,isDaytime:daytime,timeOfDay:daytime?"afternoon":"evening",localTime:daytime?"15:45":"21:45"})});
  });
  await page.goto("/");
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  const card=page.getByTestId("weather-card"),button=card.getByRole("button");
  await expect(button).toBeEnabled();
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect(card.getByText(copy.weatherPrivacy,{exact:true})).toHaveCSS("text-align",language==="ar" ? "right" : "left");
  await button.click();
  const warning=page.getByRole("alert").filter({hasText:copy.weatherErrors.permission});
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCSS("background-color","rgb(255, 247, 229)");
  expect(posts).toHaveLength(0);
  await page.evaluate(()=>{(window as any).__allowLocation=true;});
  await button.click();
  await expect(page.getByText(copy.weatherOn,{exact:true})).toBeVisible();
  expect(posts).toEqual([{useWeather:true,latitude:31.5,longitude:35.1}]);
  await expect(card.getByText(`${copy.weatherConditions.sunny} · 22 °C`,{exact:true})).toBeVisible();
  await expect(card.getByText(`${copy.daylight.day} · 15:45`,{exact:true})).toBeVisible();
  await expect(card.getByRole("button",{name:copy.disableWeather,exact:true})).toHaveCount(0);
  daytime=false;
  await page.getByRole("button",{name:(language==="ar" ? ar : en).common.refresh,exact:true}).click();
  await expect(card.getByText(`${copy.weatherConditions.clear} · 22 °C`,{exact:true})).toBeVisible();
  await expect(card.getByText(`${copy.daylight.night} · 21:45`,{exact:true})).toBeVisible();
  await page.screenshot({path:`test-results/weather-${language}.png`,fullPage:true});
});

for(const language of ["ar","en"] as const) test(`measurement reminders save a user schedule and disappear after today's reading (${language})`,async({page})=>{
  await accountFixture(page,true,language);const copy=(language==="ar" ? ar : en),text=copy.reminders;
  let rows:any[]=[],labs:any[]=[];let saved:any=null;
  await page.route("**/api/User/UserDisease",route=>route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify([
    {id:2,conditionCode:"type_2_diabetes",isDiagnosed:true},{id:3,conditionCode:"hypertension",isDiagnosed:true}])}));
  await page.route("**/api/User/Reminder",async route=>{
    if(route.request().method()==="POST"){saved=route.request().postDataJSON();rows=[{...saved,id:1701}];}
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(route.request().method()==="POST" ? rows[0] : rows)});
  });
  await page.route("**/api/User/LabResult",async route=>{
    const post=route.request().method()==="POST";
    if(post)labs=[{...route.request().postDataJSON(),id:987,createdAt:new Date().toISOString(),updatedAt:null,homair:null}];
    await route.fulfill({status:post?201:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(post?labs[0]:labs)});
  });
  await page.goto("/");await homeReady(page);
  await page.getByTestId("home-avatar").locator("..").getByRole("button",{name:text.title,exact:true}).click();
  await expect(page.getByText(text.questions.glucose,{exact:true})).toBeVisible();
  await expect(page.getByText(text.questions.blood_pressure,{exact:true})).toBeVisible();
  await page.getByTestId("reminder-kind-glucose").getByRole("button").filter({hasText:text.configure}).click();
  const editor=page.getByTestId("reminder-editor");
  await expect(editor.getByText(text.chooseSchedule,{exact:true})).toHaveCSS("text-align",language==="ar" ? "right":"left");
  await editor.getByRole("radio",{name:text.every2,exact:true}).click();
  await pickTime(page,"reminder-time",9,15);
  await expect(page.getByTestId("navigation-transition")).toHaveCount(0);
  await page.screenshot({path:`test-results/reminders-${language}.png`,fullPage:true});
  await editor.getByTestId("reminder-save").click();
  await expect(page.getByText(text.saved,{exact:true})).toBeVisible();
  expect(saved).toMatchObject({kind:"glucose",intervalDays:2,localTime:"09:15",enabled:true,timeZoneId:"UTC",medicationId:null});
  expect(saved).not.toHaveProperty("userId");
  await page.getByRole("button",{name:copy.common.back,exact:true}).click();
  await homeReady(page);
  const due=page.getByTestId("home-upcoming").getByRole("button").filter({hasText:text.kinds.glucose}).filter({hasText:copy.experience.home.dueToday});
  await expect(due).toBeVisible();await due.click();
  await page.getByRole("button",{name:copy.screens.LabResults.addLabResult,exact:true}).first().click();
  await page.getByTestId("lab-fastingGlucose").fill("110");
  await page.getByTestId("lab-save").click(); // the date and time start at now and are not chosen by hand
  await expect.poll(()=>labs.length).toBe(1);
  expect(Math.abs(Date.now()-new Date(/Z$/.test(labs[0].testDate) ? labs[0].testDate : labs[0].testDate+"Z").getTime())).toBeLessThan(5*60*1000);
  await page.getByRole("button",{name:copy.common.back,exact:true}).click();
  await homeReady(page);
  await expect(page.getByTestId("home-upcoming")).not.toContainText(copy.experience.home.loading);
  await expect(due).toHaveCount(0);
  await page.getByText(copy.screens.BottomNav.profile,{exact:true}).click();
  await page.getByText(copy.screens.Profile.notifications,{exact:true}).click();
  await expect(page.getByTestId("reminders-screen")).toBeVisible();
});

for(const language of ["ar","en"] as const) test(`saving medication offers a weekly reminder without changing its dose (${language})`,async({page})=>{
  await accountFixture(page,true,language);const copy=(language==="ar" ? ar : en),text=copy.reminders;
  let medication:any=null,reminder:any=null;
  await page.route("**/api/User/Medication",async route=>{
    const post=route.request().method()==="POST";
    if(post)medication={id:1710,...route.request().postDataJSON(),createdAt:new Date().toISOString(),updatedAt:null};
    await route.fulfill({status:post?201:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(post?medication:medication?[medication]:[])});
  });
  await page.route("**/api/User/Reminder",async route=>{
    const post=route.request().method()==="POST";if(post)reminder={id:1711,...route.request().postDataJSON()};
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify(post?reminder:reminder?[reminder]:[])});
  });
  await page.goto("/");await homeReady(page);
  await page.getByTestId("quick-medication").click();
  await page.getByRole("button",{name:copy.screens.Medication.addMedication,exact:true}).first().click();
  await page.getByTestId("med-name").fill("Synthetic medicine");
  await page.getByTestId("med-form-tablet").click();
  await page.getByTestId("med-dose").fill(language==="ar" ? "٥٠٠":"500");
  await expect(page.getByTestId("med-save")).toBeDisabled(); // an amount needs its unit
  await page.getByTestId("med-unit-mg").click();
  await pickDate(page,"med-start","2026-11-22",language);
  await page.getByTestId("med-save").click();
  const editor=page.getByTestId("reminder-editor");await expect(editor).toBeVisible();
  await editor.getByRole("radio",{name:text.every7,exact:true}).click();
  await pickTime(page,"reminder-time",21,0);
  await editor.getByTestId("reminder-save").click();
  await expect(page.getByText(text.saved,{exact:true})).toBeVisible();
  expect(medication).toMatchObject({name:"Synthetic medicine",doseAmount:500,doseUnit:"mg",formulation:"tablet",startDate:"2026-11-22"});expect(reminder).toMatchObject({kind:"medication",medicationId:1710,intervalDays:7,localTime:"21:00"});
});

for(const language of ["ar","en"] as const) test(`Home greeting and direct reminders without medication (${language})`,async({page})=>{
  await accountFixture(page,true,language);const copy=language==="ar" ? ar : en;
  await page.goto("/");await homeReady(page);
  const avatar=await page.getByTestId("home-avatar").boundingBox(),greeting=await page.getByTestId("home-greeting").boundingBox();
  expect(avatar).not.toBeNull();expect(greeting).not.toBeNull();
  if(language==="ar")expect(avatar!.x).toBeGreaterThanOrEqual(greeting!.x+greeting!.width);
  else expect(avatar!.x+avatar!.width).toBeLessThanOrEqual(greeting!.x);
  // every record is one tap away, and each action has a name and a touch target of at least 44 points
  for(const key of ["medication","labs","bloodPressure","healthProfile","exerciseSafety","reminders"]){
    const action=page.getByTestId(`quick-${key}`);
    await expect(action).toHaveAttribute("aria-label",(copy.experience.quick as Record<string,string>)[key]);
    const box=await action.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  const reminder=page.getByTestId("quick-reminders");
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:`test-results/home-reminder-access-${language}.png`,fullPage:true});
  await reminder.click();
  for(const kind of ["glucose","blood_pressure","lab"])await expect(page.getByTestId(`reminder-kind-${kind}`)).toBeVisible();
  await page.getByRole("button",{name:copy.common.back,exact:true}).click();
  await homeReady(page);
  await page.getByTestId("quick-medication").click();
  await page.getByTestId("medication-all-reminders").click();
  await expect(page.getByTestId("reminder-kind-blood_pressure")).toBeVisible();
  await page.getByTestId("reminder-kind-blood_pressure").getByRole("button").filter({hasText:copy.reminders.configure}).click();
  await expect(page.getByTestId("reminder-editor")).toBeVisible();
  await settled(page);
  await page.getByRole("button",{name:copy.common.back,exact:true}).click();
  await expect(page.getByTestId("medication-screen")).toBeVisible();await settled(page);
  await page.getByRole("button",{name:copy.common.back,exact:true}).click();
  await homeReady(page);
  await page.getByText(copy.screens.BottomNav.profile,{exact:true}).click();
  await page.getByTestId("profile-reminders").click();
  await expect(page.getByTestId("reminder-kind-glucose")).toBeVisible();
});

for(const language of ["ar","en"] as const) test(`light activity scope is visible with exercise recommendations (${language})`,LEGACY,async({page})=>{
  await accountFixture(page,true,language);const copy=language==="ar" ? ar : en;
  await page.route("**/api/AI/recommendations/today",route=>route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({
    planDate:new Date().toISOString().slice(0,10),timeZoneId:"UTC",status:"Generated",isStale:false,isProfileComplete:true,
    generatedAt:new Date().toISOString(),nextRefreshAt:new Date(Date.now()+86400000).toISOString(),retryAfterSeconds:0,completedToday:[],
    exerciseDecision:{policy:"screened_local_v1",screeningId:"synthetic",eligible:true,holdCodes:[],activityScope:"light_daily_activity"},
    recommendations:[{id:1991,category:"Exercise",recommendationCatalogId:"exercise_003",title:"Stretch",description:"Gentle movement",
      safetyStatus:"caution",score:60,reasonCodes:["LIGHT_DAILY_ACTIVITY_ONLY"],explanation:"Synthetic test",isCompleted:false,feedback:null,
      modelVersion:"hybrid_v1+cs_5caa366442be+ex1"}]
  })}));
  await page.goto("/");const notice=page.getByTestId("light-activity-notice");
  await expect(notice).toContainText(copy.recommendationUi.lightActivityTitle);
  await expect(notice.getByText(copy.recommendationUi.lightActivityBody,{exact:true})).toHaveCSS("text-align",language==="ar" ? "right":"left");
  await expect(page.getByTestId("recommendation-1991")).toContainText(copy.categories.Exercise);
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await page.screenshot({path:`test-results/light-activity-${language}.png`,fullPage:true});
});

test("saved weather consent refreshes silently after server context loss and respects revocation",LEGACY,async({page})=>{
  await accountFixture(page,true);
  await page.addInitScript(()=>{
    const key="velora.weather-consent.v1:synthetic";
    if(localStorage.getItem(key)===null)localStorage.setItem(key,"true");
    Object.defineProperty(navigator,"permissions",{configurable:true,value:{query:async()=>({state:"granted"})}});
    Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:(success:any)=>success({coords:{latitude:31.5326,longitude:35.0998}})}});
  });
  const posts:any[]=[];let consent=false;
  await page.route("**/api/AI/recommendations/context",async route=>{
    if(route.request().method()==="POST"){const body=route.request().postDataJSON();posts.push(body);consent=body.useWeather;}
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({weatherConsent:consent,weatherAvailable:consent,weatherCondition:"sunny",temperatureC:22,isDaytime:true,timeOfDay:"afternoon",localTime:"15:45"})});
  });
  await page.goto("/");await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  await expect.poll(()=>posts.filter(p=>p.useWeather).length).toBe(1);
  await expect(page.getByTestId("weather-card").getByRole("button",{name:en.recommendationUi.enableWeather,exact:true})).toHaveCount(0);
  consent=false;await page.reload();
  await expect.poll(()=>posts.filter(p=>p.useWeather).length).toBe(2);
  await expect(page.getByTestId("launch-splash")).toHaveCount(0,{timeout:30000});
  const card=page.getByTestId("weather-card");
  await card.getByRole("button",{name:en.recommendationUi.manageWeather,exact:true}).click();
  await card.getByRole("button",{name:en.recommendationUi.disableWeather,exact:true}).click();
  await expect.poll(()=>posts.at(-1)?.useWeather).toBe(false);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("velora.weather-consent.v1:synthetic"))).toBe("false");
  await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/recommendations/ensure")),page.reload()]);
  await expect(page.getByTestId("weather-card").getByRole("button",{name:en.recommendationUi.enableWeather,exact:true})).toBeVisible();
  expect(posts.filter(p=>p.useWeather)).toHaveLength(2);
});

for(const language of ["ar","en"] as const) test(`Home weather card asks first, explains a refusal and can be turned off (${language})`,async({page})=>{
  await accountFixture(page,true,language);
  const copy=language==="ar" ? ar : en,text=copy.experience.weatherCard;
  await page.addInitScript(()=>{
    (window as any).__allowLocation=false;
    Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:(success:any,failure:any)=>
      (window as any).__allowLocation ? success({coords:{latitude:31.5326,longitude:35.0998}}) : failure({code:1})}});
    Object.defineProperty(navigator,"permissions",{configurable:true,value:undefined});
  });
  const posts:any[]=[];let consent=false;
  await page.route("**/api/AI/recommendations/context",async route=>{
    if(route.request().method()==="POST"){const body=route.request().postDataJSON();posts.push(body);consent=body.useWeather;}
    await route.fulfill({status:200,headers:fixtureHeaders,contentType:"application/json",body:JSON.stringify({weatherConsent:consent,weatherAvailable:consent,weatherCondition:"sunny",temperatureC:22.4,isDaytime:true,timeOfDay:"afternoon",localTime:"15:45",timeZoneId:"Asia/Hebron"})});
  });
  await page.goto("/");await homeReady(page);
  await expect(page.getByText(text.offTitle,{exact:true})).toHaveCSS("text-align",language==="ar" ? "right":"left");
  expect(posts).toHaveLength(0);
  await page.getByRole("button",{name:text.enable,exact:true}).click();
  await expect(page.getByText(copy.recommendationUi.weatherErrors.permission,{exact:true})).toBeVisible();
  expect(posts).toHaveLength(0);
  await page.evaluate(()=>{(window as any).__allowLocation=true;});
  await page.getByRole("button",{name:text.enable,exact:true}).click();
  await expect(page.getByTestId("weather-card")).toContainText("22°C");
  expect(posts).toEqual([{useWeather:true,latitude:31.5,longitude:35.1}]); // the approximate position only
  await page.getByRole("button",{name:text.disable,exact:true}).click();
  await expect(page.getByText(text.offTitle,{exact:true})).toBeVisible();
  expect(posts.at(-1)).toMatchObject({useWeather:false});
});
