const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage({
      locale: "en-US",
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:18941");
    await page
      .getByText("Health overview", { exact: true })
      .waitFor({ timeout: 120000 });
    await page.getByText("Connect health provider", { exact: true }).click();
    await page
      .getByText("Health provider unavailable on this device")
      .waitFor();
    await page.getByText("Preview development data").click();
    await page.getByText("Development data · Demo").waitFor();
    await page.getByText("1,234 count").waitFor();
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({
        path: require("node:path").join(
          process.env.SCREENSHOT_DIR,
          "rec09a-dashboard-en.png",
        ),
        fullPage: true,
      });
    await page.getByText("العربية", { exact: true }).click();
    const title = page.getByText("نظرة على صحتك");
    await title.waitFor();
    if (
      (await title.evaluate((el) => getComputedStyle(el).textAlign)) !== "right"
    )
      throw Error("RTL alignment");
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({
        path: require("node:path").join(
          process.env.SCREENSHOT_DIR,
          "rec09a-dashboard-ar.png",
        ),
        fullPage: true,
      });
    await page.getByText("قطع الاتصال ومسح البيانات").click();
    await page.getByText("غير متصل", { exact: true }).waitFor();
    if (errors.length) throw Error(errors.join("\n"));
    console.log(
      "PASS web dashboard: unavailable native provider, explicit demo sync, values, Arabic alignment, disconnect",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
