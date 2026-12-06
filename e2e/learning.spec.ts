import { expect, test } from "@playwright/test";

test("keeps learning goal controls grouped on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/learning");
  const stepper = page.getByTestId("learning-goal-stepper");
  await expect(stepper).toBeVisible();
  const less = stepper.getByRole("button", { name: "Lower the goal" });
  const more = stepper.getByRole("button", { name: "Raise the goal" });
  await expect(less).toBeVisible();
  await expect(more).toBeVisible();
  const [lessBox, moreBox] = await Promise.all([less.boundingBox(), more.boundingBox()]);
  if (!lessBox || !moreBox) throw new Error("Learning goal controls have no visible bounds");
  expect(Math.abs(lessBox.y - moreBox.y)).toBeLessThanOrEqual(2);
  expect(moreBox.x).toBeGreaterThan(lessBox.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
