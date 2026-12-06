import { expect, test } from "@playwright/test";

test("keeps the new habit action explicit and aligned on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/habits");
  const action = page.getByRole("button", { name: "New habit", exact: true });
  await expect(action).toBeVisible();
  expect((await action.innerText()).trim().length).toBeGreaterThan(0);
  const box = await action.boundingBox();
  if (!box) throw new Error("New habit action has no visible bounds");
  expect(box.x + box.width).toBeLessThanOrEqual(378);
  expect(box.x).toBeGreaterThan(220);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
