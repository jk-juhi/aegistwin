// Takes the documentation screenshots of every route with ONE guest session (the demo endpoint is rate limited).
//   node scripts/screenshots.mjs <outDir> [--base=http://localhost:3000] [--wait=3500]
// Run it against a stack where a scenario has been launched, so the incident/intelligence pages are populated.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";

const libs = `${os.homedir()}/.local/opt/chromelibs/root/usr/lib/x86_64-linux-gnu`;
const args = process.argv.slice(2);
const outDir = args.find((a) => !a.startsWith("--"));
const opt = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => { const [k, v] = a.slice(2).split("="); return [k, v ?? true]; }));
if (!outDir) { console.error("usage: node scripts/screenshots.mjs <outDir>"); process.exit(1); }
const base = opt.base || "http://localhost:3000";
const wait = +(opt.wait || 3500);
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ env: { ...process.env, LD_LIBRARY_PATH: `${libs}:${process.env.LD_LIBRARY_PATH ?? ""}` }, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const r = await ctx.request.post(`${base}/api/auth/demo`, { headers: { "X-Requested-With": "aegistwin" } });
if (!r.ok()) { console.error("demo login failed", r.status()); process.exit(1); }
const jar = await ctx.storageState();

// pick a live incident id and machine for the detail pages
const inc = await (await ctx.request.get(`${base}/api/incidents`)).json();
const best = (inc.incidents ?? []).sort((a, b) => b.risk_score - a.risk_score)[0];

const pub = [["landing", "/", true], ["product", "/product", true], ["solutions", "/solutions", true], ["industries", "/industries", true], ["technology", "/technology", true],
  ["demo", "/demo", true], ["documentation", "/documentation", true], ["about", "/about", true], ["contact", "/contact", false], ["login", "/login", false], ["register", "/register", false]];
const app = [["dashboard", "/app/dashboard"], ["digital-twin", "/app/digital-twin"], ["machines", "/app/machines"], ["machine-detail", "/app/machines/CNC-01"],
  ["predictive-maintenance", "/app/predictive-maintenance"], ["cybersecurity", "/app/cybersecurity"], ["intelligence", "/app/intelligence"], ["incidents", "/app/incidents"],
  ...(best ? [["incident-detail", `/app/incidents/${best.id}`]] : []), ["simulation-lab", "/app/simulation-lab"], ["ai-analyst", "/app/ai-analyst"], ["cloud", "/app/cloud"],
  ["analytics", "/app/analytics"], ["notifications", "/app/notifications"], ["settings", "/app/settings"]];

async function shoot(contextOpts, name, path, full) {
  const c = await browser.newContext({ ...contextOpts, storageState: jar });
  const page = await c.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e).slice(0, 200)));
  await page.goto(base + path, { waitUntil: "load" });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: full });
  await c.close();
  console.log(`${problems.length ? "!" : " "} ${name}${problems.length ? "  " + problems.join("; ") : ""}`);
}

for (const [n, p, full] of pub) { await shoot({ viewport: { width: 1440, height: 900 } }, `public-${n}`, p, full); }
for (const [n, p] of app) { await shoot({ viewport: { width: 1440, height: 900 } }, `app-${n}`, p, false); }
// mobile samples
for (const [n, p] of [["landing", "/"], ["login", "/login"]]) await shoot({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true }, `mobile-public-${n}`, p, false);
for (const [n, p] of [["dashboard", "/app/dashboard"], ["machine-detail", "/app/machines/CNC-01"], ["incident-detail", best ? `/app/incidents/${best.id}` : "/app/incidents"]])
  await shoot({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true }, `mobile-app-${n}`, p, false);
await browser.close();
