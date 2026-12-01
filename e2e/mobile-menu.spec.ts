import { expect, test } from "@playwright/test";

test("reaches every priority menu option on a short landscape phone", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("button", { name: "Pick a priority", exact: true }).click();
  const menu = page.getByRole("menu");
  const options = menu.getByRole("menuitem");
  expect(await options.count()).toBeGreaterThan(5);
  expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const bounds = (await menu.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(9);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(311);
  await page.keyboard.press("End");
  await expect(options.last()).toBeFocused();
  const last = (await options.last().boundingBox())!;
  expect(last.y).toBeGreaterThanOrEqual(bounds.y);
  expect(last.y + last.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});
