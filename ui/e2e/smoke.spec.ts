import { test, expect } from "@playwright/test";

test("NCSound UI boots in standalone mode", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await page.goto("/");

  await expect(page).toHaveTitle(/NCSound/i);

  const root = page.locator("#root");
  await expect(root).toBeVisible();
  // App should render meaningful content (not an empty shell)
  await expect(root).not.toBeEmpty();

  // Basic shell smoke: body has rendered text content
  const text = await page.locator("body").innerText();
  expect(text.length).toBeGreaterThan(20);

  // No uncaught page errors during boot
  expect(pageErrors, "page errors: " + pageErrors.join("\n")).toEqual([]);
});

test("NCSound UI renders interactive workspace controls", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();

  // There should be clickable controls/buttons rendered by the workspace shell.
  const buttons = page.getByRole("button");
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);

  // Click the first visible enabled button as a smoke interaction.
  for (let i = 0; i < Math.min(count, 20); i++) {
    const btn = buttons.nth(i);
    if (await btn.isVisible().catch(() => false)) {
      const enabled = await btn.isEnabled().catch(() => false);
      if (enabled) {
        await btn.click({ timeout: 2000 }).catch(() => {});
        break;
      }
    }
  }

  // App remains mounted after interaction
  await expect(page.locator("#root")).toBeVisible();
});
