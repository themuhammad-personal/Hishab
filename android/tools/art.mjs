// Captures art from the running web app (npx vite preview --port 4173) so the app shows the same drawings.
// Run from the repo root: node android/tools/art.mjs
import { chromium } from "playwright";
const out = process.env.OUT ?? "android/app/src/main/assets/art";
const b = await chromium.launch({ args: ["--single-process", "--no-zygote"] });
const p = await b.newPage({ viewport: { width: 411, height: 800 }, deviceScaleFactor: 2.625, reducedMotion: "reduce" });
await p.goto("http://localhost:4173/#/"); await p.waitForTimeout(2000);
for (const theme of ["light", "dark"]) {
  await p.evaluate((theme) => localStorage.setItem("hishab:settings", JSON.stringify({ theme, digits: "bn", lang: "bn" })), theme);
  for (const r of ["transactions", "dues", "wallets", "shopping", "budget", "reports", "categories", "settings"]) {
    await p.goto("http://localhost:4173/#/" + r); await p.reload(); await p.waitForTimeout(1500);
    await p.addStyleTag({ content: "html,body,#root,#root div:has(header.scene-page),main{background:transparent!important}body::before,body::after,.backdrop,.dock-fade{display:none!important}.scene-page .scene-words,.scene-page .rounded-full.border{visibility:hidden!important}" });
    await p.waitForTimeout(300);
    await p.locator("header.scene-page").screenshot({ path: `${out}/${r}-${theme}.png`, omitBackground: true });
  }
}
await p.goto("http://localhost:4173/#/"); await p.reload(); await p.waitForTimeout(1500);
await p.addStyleTag({ content: "html,body,#root,main,header,nav,div{background:transparent!important;box-shadow:none!important}body::before,.backdrop,.dock-fade{display:none!important}" });
await p.locator("header svg[viewBox='0 0 100 100']").first().screenshot({ path: `${out}/logo.png`, omitBackground: true });
await p.locator("button.coin").first().screenshot({ path: `${out}/coin.png`, omitBackground: true });
await p.locator('button[aria-label="মুনশিকে বলুন"]').first().screenshot({ path: `${out}/seal.png`, omitBackground: true });
await b.close();
