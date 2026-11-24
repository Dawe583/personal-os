import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 760 } });

const dialogs = [
  { path: "/time", open: "Log time" },
  { path: "/expenses", open: "New expense" },
  { path: "/trips", open: "New trip" },
  { path: "/meet", open: "New meeting" },
];

test("the calendar button never covers the date at 320 px", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  for (const { path, open } of dialogs) {
    await page.goto(path);
    await page.getByRole("button", { name: open, exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    const year = await dialog.locator(".calendar-picker [data-type=year]").first().boundingBox();
    const trigger = await dialog.locator(".picker-trigger").first().boundingBox();
    expect(year && trigger, path).toBeTruthy();
    expect(year!.x + year!.width, path).toBeLessThanOrEqual(trigger!.x);
    await page.keyboard.press("Escape");
  }
});
