// Screenshot the built dashboard. Requires puppeteer-core (~/workspace/.tools/capture)
// + the cached chromium binary, same setup as the DD agent repo.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("/home/hatch/workspace/.tools/capture/package.json");
const puppeteer = require("puppeteer-core");
const EXEC = "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const browser = await puppeteer.launch({ executablePath: EXEC, headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1.5 });
await page.goto(`file://${join(ROOT, "docs/index.html")}`, { waitUntil: "networkidle0" });
await page.screenshot({ path: join(ROOT, "screenshots/dashboard-hero.png") });
await page.evaluate(() => window.scrollTo(0, 1400));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: join(ROOT, "screenshots/dashboard-charts.png") });
await browser.close();
console.log("screenshots written");
