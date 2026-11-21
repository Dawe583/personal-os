import { expect, test } from "@playwright/test";

test("writes today's page with a mood, finds it by search and undoes a delete", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/journal");

  const editor = page.getByTestId("journal-editor");
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await editor.getByRole("radio", { name: "Good" }).click();
  await editor.getByRole("textbox").fill("Ran 5 km before work");
  await editor.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("journal-stats")).toContainText("1 days");
  await expect(page.getByTestId("journal-stats")).toContainText("4");
  const pages = page.getByTestId("journal-pages");
  await expect(pages).toContainText("Ran 5 km before work");

  await page.getByLabel("Search pages").fill("swim");
  await expect(page.getByText("No page matches")).toBeVisible();
  await page.getByLabel("Search pages").fill("ran work");
  await expect(pages).toContainText("Good");

  await pages.getByRole("button", { name: "Delete" }).click({ force: true });
  await expect(page.getByText("No pages yet")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(pages).toContainText("Ran 5 km before work");

  await page.reload();
  await expect(page.getByTestId("journal-editor").getByRole("textbox")).toHaveValue("Ran 5 km before work");
  await expect(page.getByTestId("journal-editor").getByRole("radio", { name: "Good" })).toHaveAttribute("aria-checked", "true");
});
