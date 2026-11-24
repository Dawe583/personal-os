import { expect, test, type Page } from "@playwright/test";
import { cs } from "../src/lib/locales/cs";

const czechOnly = cs["onboarding.description"];

function collectScripts(page: Page) {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith(".js")) bodies.push(response.text().catch(() => ""));
  });
  return async () => (await Promise.all(bodies)).join("\n");
}

test("an English session never downloads the Czech dictionary", async ({ page }) => {
  const scripts = collectScripts(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  expect(await scripts()).not.toContain(czechOnly);
});

test.describe("Czech", () => {
  test.use({ locale: "cs-CZ" });

  test("loads the Czech dictionary before the first screen and keeps it after a reload", async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.body?.innerText.includes("Try sample data")) (window as { sawEnglish?: boolean }).sawEnglish = true;
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto("/");
    await expect(page.getByText(czechOnly)).toBeVisible();
    expect(await page.evaluate(() => (window as { sawEnglish?: boolean }).sawEnglish)).toBeFalsy();
    await page.getByRole("button", { name: cs["onboarding.sample"], exact: true }).click();
    await page.reload();
    await expect(page.getByRole("link", { name: cs["nav.today"], exact: true }).first()).toBeVisible();
    await expect(page.getByText("Try sample data")).toHaveCount(0);
  });
});
