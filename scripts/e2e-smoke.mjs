// Smoke test of the intake flow in a local Chrome. Usage: node scripts/e2e-smoke.mjs <fixturesDir> <screenshotDir>
// Needs "npm run build && npx vite preview --port 4173" running.
import { chromium } from "playwright-core";
import { join } from "node:path";
const FX = process.argv[2], OUT = process.argv[3];
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const requests = [];
page.on("request", (r) => requests.push(r.url()));
await page.goto("http://localhost:4173/");
await page.screenshot({ path: join(OUT, "e2e_landing.png") });
// Folder upload keeps relative paths (route_test/day1/...), like a real "Select folder".
await page.locator("input[webkitdirectory]").setInputFiles(FX);
await page.waitForURL("**/new/files");
await page.getByText("Efficiency-ready").waitFor({ timeout: 15000 });
await page.getByText(/ASC files ·/).waitFor({ timeout: 15000 });
await page.waitForTimeout(500);
await page.screenshot({ path: join(OUT, "e2e_files.png"), fullPage: true });
const cont = await page.getByRole("button", { name: /^Continue/ }).isEnabled();
console.log(JSON.stringify({ continueEnabled: cont, errors, otherOrigins: requests.filter((u) => !u.startsWith("http://localhost:4173")) }, null, 1));
await browser.close();
