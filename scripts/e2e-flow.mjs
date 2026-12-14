// End-to-end check of the full flow in Chrome: files -> signals -> settings -> review -> run -> report -> export.
// Usage: node scripts/e2e-flow.mjs [fixturesDir] [outDir]
// Env: BASE_URL (default http://localhost:4173), CHROME_PATH (auto-detected if omitted)
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [FX = "fixtures", OUT = ".smoke"] = process.argv.slice(2);
const BASE = (process.env.BASE_URL || "http://localhost:4173").replace(/\/$/, "");
mkdirSync(OUT, { recursive: true });

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error("Chrome/Chromium executable not found. Set CHROME_PATH.");
  return hit;
}

const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: true,
  args: process.env.CI ? ["--no-sandbox", "--disable-dev-shm-usage"] : [],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
const foreign = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("request", (r) => !r.url().startsWith(BASE) && !r.url().startsWith("blob:") && !r.url().startsWith("data:") && foreign.push(r.url()));
const shot = (n) => page.screenshot({ path: join(OUT, `${n}.png`), fullPage: true });
const step = async (name, fn) => {
  const t = Date.now();
  await fn();
  console.log(`ok  ${name} (${Date.now() - t} ms)`);
};

await step("landing", async () => {
  await page.goto(`${BASE}/`);
  await page.locator("input[webkitdirectory]").setInputFiles(FX);
  await page.waitForURL("**/new/files");
  await page.getByText("Efficiency-ready").waitFor({ timeout: 20000 });
  await page.getByText(/ASC files ·/).waitFor();
  await shot("01_files");
});
await step("signals", async () => {
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.waitForURL("**/new/signals");
  await page.getByText(/signals · \d+ messages/).first().waitFor();
  await page.getByText("Efficiency: ready").waitFor({ timeout: 10000 });
  await shot("02_signals");
  await page.getByRole("button", { name: "Details" }).first().click({ force: true });
  await page.getByText("Definition").waitFor();
  await shot("03_drawer");
  await page.getByRole("button", { name: "Close" }).first().click();
});
await step("settings", async () => {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForURL("**/new/settings");
  await page.getByRole("heading", { name: "Detail level" }).waitFor();
  await page.getByRole("button", { name: /Advanced/ }).click();
  await page.getByLabel(/Keep raw frames/).check();
  await shot("04_settings");
});
await step("review", async () => {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForURL("**/new/review");
  await page.getByText("Ready to run on this device").waitFor({ timeout: 10000 });
  await shot("05_review");
});
await step("run", async () => {
  await page.getByRole("button", { name: "Run analysis" }).click();
  await page.waitForURL("**/analyses/**");
  await page.getByText("Efficiency per day").waitFor({ timeout: 120000 });
  await page.waitForTimeout(600);
  await shot("06_overview");
});
for (const tab of ["Efficiency", "Energy", "Signals", "Briefing", "Data quality"]) {
  await step(`tab ${tab}`, async () => {
    await page.getByRole("link", { name: tab, exact: true }).click();
    await page.waitForTimeout(1500);
    await shot(`07_${tab.replace(" ", "_").toLowerCase()}`);
  });
}
await step("export zip", async () => {
  await page.getByRole("button", { name: "Export" }).first().click();
  await page.getByText("What to export").waitFor();
  await page.getByLabel(/Time-series CSV/).check();
  await page.getByLabel(/Raw data CSV/).check();
  await page.getByLabel("Download as ZIP").check();
  await shot("08_export_dialog");
  const dl = page.waitForEvent("download", { timeout: 120000 });
  await page.getByRole("button", { name: "Export", exact: true }).last().click();
  const d = await dl;
  await d.saveAs(join(OUT, "export.zip"));
  await page.getByText(/Export saved/).waitFor({ timeout: 30000 });
  await page.getByRole("link", { name: "Exports", exact: true }).click();
  await page.waitForTimeout(800);
  await shot("09_exports");
});
await step("library", async () => {
  await page.goto(`${BASE}/analyses`);
  await page.getByRole("heading", { name: "Analyses" }).waitFor();
  await shot("10_analyses");
  await page.goto(`${BASE}/settings`);
  await page.getByText("Memory budget for processing").waitFor();
  await page.getByText("Version").waitFor();
  await shot("11_settings");
  await page.goto(`${BASE}/nope`);
  await page.getByText("Signal lost").waitFor();
});
await step("offline", async () => {
  await page.goto(`${BASE}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole("heading", { name: "Process CAN bus data" }).waitFor({ timeout: 10000 });
  await page.goto(`${BASE}/analyses`);
  await page.getByRole("heading", { name: "Analyses" }).waitFor({ timeout: 10000 });
  await ctx.setOffline(false);
});
writeFileSync(join(OUT, "result.json"), JSON.stringify({ errors, foreign }, null, 1));
console.log(JSON.stringify({ errors, foreign }, null, 1));
await browser.close();
if (errors.length || foreign.length) {
  console.error(`E2E failed: ${errors.length} console/page error(s), ${foreign.length} foreign request(s).`);
  process.exit(1);
}
