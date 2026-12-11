import { expect, test } from "@playwright/test";

test("saves a local service playbook and enforces its price floor", async ({ page }) => {
  await page.goto("/packages");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "New package" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Synthetic service");
  await dialog.getByRole("spinbutton", { name: "Price (CZK)", exact: true }).fill("1250");
  await dialog.getByRole("spinbutton", { name: "Minimum price (CZK)", exact: true }).fill("1300");
  await expect(dialog.getByRole("alert")).toHaveText("The package price must be at least the minimum price.");
  await expect(dialog.getByRole("button", { name: "Save package" })).toBeDisabled();

  await dialog.getByRole("spinbutton", { name: "Price (CZK)", exact: true }).fill("1400");
  await dialog.getByRole("textbox", { name: "Delivery checklist" }).fill("Confirm scope\nDeliver summary");
  await dialog.getByRole("textbox", { name: "Evidence to keep" }).fill("Save the approved summary");
  await dialog.getByRole("button", { name: "Save package" }).click();

  await expect(page.getByTestId("pkg-list").getByText("Synthetic service", { exact: true })).toBeVisible();
  const playbook = page.getByTestId("pkg-playbook");
  await playbook.locator("summary").click();
  await expect(playbook).toContainText("Minimum price");
  await expect(playbook).toContainText("Confirm scope");
  await expect(playbook).toContainText("Save the approved summary");

  await page.getByRole("button", { name: "Edit package" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Delivery checklist" })).toHaveValue("Confirm scope\nDeliver summary");
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Evidence to keep" })).toHaveValue("Save the approved summary");
});
