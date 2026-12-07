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

test("clears a task link when its goal is unavailable", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await expect.poll(() => readTasks(page).then((tasks) => tasks.length)).toBeGreaterThan(0);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const tx = request.result.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:tasks:v1");
      read.onsuccess = () => {
        const tasks = (read.result as { id: string; goalId?: string }[]).map((task) => task.id === "t1" ? { ...task, goalId: "missing-goal" } : task);
        store.put(tasks, "personal-os:tasks:v1");
      };
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await page.goto("/tasks?task=t1");

  const goal = page.getByRole("dialog").getByLabel("Goal", { exact: true });
  await expect(goal.locator("option:checked")).toHaveText("Unavailable goal");
  await goal.selectOption({ label: "No goal" });
  await expect.poll(() => readTasks(page).then((tasks) => tasks.find((task) => task.id === "t1")?.goalId)).toBeUndefined();
});

function readTasks(page: import("@playwright/test").Page): Promise<{ id: string; goalId?: string }[]> {
  return page.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const tx = request.result.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:tasks:v1");
      read.onsuccess = () => resolve((read.result ?? []) as { id: string; goalId?: string }[]);
      tx.oncomplete = () => request.result.close();
    };
  }));
}
