import { expect, test } from "@playwright/test";

test.use({ locale: "cs-CZ", timezoneId: "Europe/Prague", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("keeps a task-linked Focus session through offline reload and uses it to suggest an estimate", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-12-11T12:00:00Z") });
  await context.route("**/api/market/**", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Začít s prázdným prostorem" }).click();

  const priorities = page.getByTestId("today-priorities");
  const title = "Synthetic offline focus task";
  await priorities.getByRole("button", { name: "Nový úkol", exact: true }).click();
  const capture = page.getByRole("dialog", { name: "Rychlý zápis" });
  await capture.getByRole("textbox", { name: "Co je potřeba udělat?" }).fill(title);
  await capture.getByRole("textbox", { name: "Co je potřeba udělat?" }).press("Enter");
  const priorityPicker = priorities.getByRole("button", { name: "Vybrat prioritu", exact: true });
  await priorityPicker.first().click();
  await page.getByRole("menuitem", { name: title, exact: true }).click();
  const start = priorities.getByRole("button", { name: `Spustit Focus: ${title}`, exact: true });
  await start.click();

  const timer = page.locator("#focus-timer");
  await expect(timer.getByRole("status")).toHaveText("Hluboká práce běží");
  await expect(timer.getByText(title, { exact: true })).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();

  const restoredTimer = page.locator("#focus-timer");
  await expect(restoredTimer.getByRole("status")).toHaveText("Hluboká práce běží");
  await expect(restoredTimer.getByText(title, { exact: true })).toBeVisible();
  await expect(restoredTimer.getByRole("button", { name: "Pozastavit", exact: true })).toBeVisible();

  await page.clock.fastForward("25:01");
  await expect(page.getByText("Blok soustředění dokončen", { exact: true })).toBeVisible();
  await expect(restoredTimer.getByRole("status")).toHaveText("Připraveno, až budeš ty");
  await expect(restoredTimer).toContainText("Pauza");
  await expect(restoredTimer).toContainText("5 min");
  await expect(restoredTimer).toContainText("1 blok dnes");
  await expect(restoredTimer.getByText(title, { exact: true })).toBeVisible();

  await priorities.locator(".priority-row").filter({ hasText: title }).getByRole("checkbox", { name: "Označit jako hotové", exact: true }).click();
  await page.goto("/tasks");
  const addTask = page.getByRole("textbox", { name: "Přidat úkol…" });
  await addTask.fill("Synthetic follow-up task");
  await addTask.press("Enter");
  await page.getByRole("button", { name: /Synthetic follow-up task/ }).click();
  const taskEditor = page.getByRole("dialog");
  const suggestion = taskEditor.getByTestId("task-estimate-suggest");
  await expect(suggestion).toContainText("25 min");
  await suggestion.click();
  await expect(taskEditor.getByTestId("task-estimate")).toHaveValue("25");
});
