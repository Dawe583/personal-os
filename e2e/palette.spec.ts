import { expect, test } from "@playwright/test";

test("Ctrl+K finds records in every module, jumps to them and copies snippets, also offline", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();

  const palette = page.getByRole("dialog", { name: "Search" });
  const input = palette.getByRole("combobox");
  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("dvorak");
  await expect(palette.getByRole("group", { name: "People" })).toContainText("Eva Dvorak");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/people\?id=/);
  await expect(page.getByTestId("people-detail").getByRole("heading", { name: "Eva Dvorak" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("docker");
  await expect(palette.getByRole("group", { name: "Snippets" })).toContainText("Clean up Docker");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Copied to clipboard")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("docker system prune -af --volumes");

  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  await context.setOffline(true);
  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("passport");
  await expect(palette.getByRole("group", { name: "Documents" })).toContainText("Passport");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/documents\?id=doc-4/);
  await expect(page.getByTestId("docs-detail").getByRole("heading", { name: "Passport" })).toBeVisible();
});
