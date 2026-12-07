import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (err) => pageErrors.push(String(err)));

try {
  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle", timeout: 15000 });
  const title = await page.title();
  if (!/NCSound/i.test(title)) throw new Error("bad title: " + title);
  const rootText = await page.locator("#root").innerText();
  if (rootText.trim().length < 20) throw new Error("root too empty");
  const btnCount = await page.getByRole("button").count();
  if (btnCount < 1) throw new Error("no buttons");
  // interaction smoke
  for (let i = 0; i < Math.min(btnCount, 20); i++) {
    const btn = page.getByRole("button").nth(i);
    if ((await btn.isVisible().catch(() => false)) && (await btn.isEnabled().catch(() => false))) {
      await btn.click({ timeout: 2000 }).catch(() => {});
      break;
    }
  }
  const afterText = await page.locator("#root").innerText();
  if (afterText.trim().length < 20) throw new Error("root empty after click");
  if (pageErrors.length) throw new Error("page errors: " + pageErrors.join("\n"));
  console.log(JSON.stringify({ ok: true, title, btnCount, textLen: rootText.length }));
} finally {
  await browser.close();
}
