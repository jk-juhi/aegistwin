// Screenshot + console-error probe for the running dev/prod server.
//   node scripts/shot.mjs <path> <out.png> [--demo] [--wait=3000] [--width=1440] [--height=900] [--full] [--base=http://localhost:3000]
// --demo signs in as the guest demo user first (POST /api/auth/demo). Prints console errors, page errors and failed /api calls (exit 2 if any).
import { chromium } from "@playwright/test";
import os from "node:os";

// No root here: Chromium's missing system libs (nspr/nss/alsa) were unpacked with `dpkg -x` into ~/.local/opt/chromelibs/root (see docs/TESTING.md).
const libs = `${os.homedir()}/.local/opt/chromelibs/root/usr/lib/x86_64-linux-gnu`;

const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith("--"));
const opt = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => { const [k, v] = a.slice(2).split("="); return [k, v ?? true]; }));
const [path, out] = pos;
if (!path || !out) { console.error("usage: node scripts/shot.mjs <path> <out.png> [--demo] [--wait=ms] [--full]"); process.exit(1); }
const base = opt.base || process.env.BASE_URL || "http://localhost:3000";

const browser = await chromium.launch({ env: { ...process.env, LD_LIBRARY_PATH: `${libs}:${process.env.LD_LIBRARY_PATH ?? ""}` }, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: +(opt.width || 1440), height: +(opt.height || 900) } });
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => { if (m.type() === "error" && !/status of 401/.test(m.text())) problems.push(`console.error: ${m.text().slice(0, 300)}`); });
page.on("pageerror", (e) => problems.push(`pageerror: ${String(e).slice(0, 300)}`));
page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400 && r.status() !== 401) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace(base, "")}`); });
if (opt.demo) {
  const r = await ctx.request.post(`${base}/api/auth/demo`, { headers: { "X-Requested-With": "aegistwin" } });
  if (!r.ok()) { console.error("demo login failed", r.status()); process.exit(1); }
}
await page.goto(base + path, { waitUntil: "load" });
await page.waitForTimeout(+(opt.wait || 3000));
await page.screenshot({ path: out, fullPage: !!opt.full });
console.log(`saved ${out}  title="${await page.title()}"  url=${page.url().replace(base, "")}`);
await browser.close();
if (problems.length) { console.log("PROBLEMS:\n" + [...new Set(problems)].join("\n")); process.exit(2); }
