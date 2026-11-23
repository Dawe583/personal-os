import { expect, test } from "@playwright/test";

test("sets up a voice profile and drafts an inquiry reply from a template", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Set up my style", exact: true }).click();
  await expect(page.getByTestId("voice-card")).toBeVisible();
  await page.getByLabel("Greeting", { exact: true }).fill("Hi Tom,");
  await page.getByLabel("Sign-off", { exact: true }).fill("Cheers, David");
  await page.getByLabel("Banned phrases", { exact: true }).fill("Best regards");
  await page.getByLabel("Banned phrases", { exact: true }).blur();

  await page.goto("/offers");
  await page.getByRole("link", { name: /Pekárna U Mostu online shop/ }).click();
  await page.getByRole("radiogroup").getByText("Inquiry", { exact: true }).click();
  await page.getByRole("button", { name: "Draft a reply", exact: true }).click();
  const draft = page.getByTestId("draft-text");
  await expect(draft).toBeVisible();
  await expect(draft).toHaveValue(/Hi Tom,/);
  await expect(draft).toHaveValue(/Cheers, David/);
  await expect(draft).toHaveValue(/Pekárna U Mostu online shop/);

  await draft.fill("Dear Tom, thanks for reaching out. Best regards, David");
  await expect(page.getByTestId("draft-warnings")).toContainText("banned phrase");
  await page.getByRole("button", { name: "Save my edits as an example", exact: true }).click();

  await page.goto("/settings");
  await expect(page.getByTestId("voice-sample-list")).toContainText("saved correction");
});
