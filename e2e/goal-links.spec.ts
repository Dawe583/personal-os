import { expect, test } from "@playwright/test";

test("keeps a task goal link editable and persistent", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/tasks?task=t1");

  const dialog = page.getByRole("dialog");
  const goal = dialog.getByLabel("Goal", { exact: true });
  await expect(goal).toBeVisible();
  expect(await goal.locator("option:checked").textContent()).toBe("Launch Personal OS");
  await goal.selectOption({ label: "Read 20 books" });
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("dialog").getByLabel("Goal", { exact: true }).locator("option:checked")).toHaveText("Read 20 books");
  await page.getByRole("dialog").getByLabel("Goal", { exact: true }).selectOption({ label: "No goal" });
  await page.reload();
  await expect(page.getByRole("dialog").getByLabel("Goal", { exact: true }).locator("option:checked")).toHaveText("No goal");
});

test("links a new habit to a goal and shows it in the editor", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/habits");

  await page.getByRole("button", { name: "New goal" }).click();
  const goalDialog = page.getByRole("dialog", { name: "New goal" });
  await goalDialog.getByLabel("Goal", { exact: true }).fill("Finish a book");
  await goalDialog.getByLabel("Target").fill("12");
  await goalDialog.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "New habit" }).first().click();
  const create = page.getByRole("dialog", { name: "New habit" });
  await create.getByLabel("Name", { exact: true }).fill("Write pages");
  await create.getByLabel("Goal", { exact: true }).selectOption({ label: "Finish a book" });
  await create.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit habit", exact: true });
  await expect(editor.getByLabel("Goal", { exact: true }).locator("option:checked")).toHaveText("Finish a book");
  await editor.getByLabel("Goal", { exact: true }).selectOption({ label: "No goal" });
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Edit habit", exact: true }).getByLabel("Goal", { exact: true }).locator("option:checked")).toHaveText("No goal");
});
