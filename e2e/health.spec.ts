import { expect, test } from "@playwright/test";
import { dateValue, fillDate } from "./date";

test("logs a night's sleep, a weight and a workout, undoes a delete and keeps it after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health");

  const log = page.getByTestId("health-log");
  await log.getByRole("button", { name: "7 h", exact: true }).click();
  await log.getByLabel("Weight in kilograms").fill("78,4");
  await log.getByLabel("Weight in kilograms").press("Enter");
  await log.getByRole("button", { name: "0.1 kg less" }).click();
  await log.getByLabel("Weight in kilograms").fill("78.3");
  // Clicking a stepper right after typing commits the typed value and still applies the step.
  await log.getByRole("button", { name: "0.1 kg more" }).click();
  await expect(log.getByLabel("Weight in kilograms")).toHaveValue("78.4");
  await log.getByRole("button", { name: "0.1 kg less" }).click();
  await log.getByLabel("Hours slept").fill("13");
  await expect(log).toContainText("13 h");
  await log.getByRole("button", { name: "7 h", exact: true }).click();
  await log.getByRole("radio", { name: "Strength" }).click();
  await log.getByRole("button", { name: "45 min" }).click();
  await log.getByRole("button", { name: "Add workout" }).click();

  const overview = page.getByTestId("health-overview");
  await expect(overview).toContainText("7 h");
  await expect(overview).toContainText("45 min");
  await expect(overview).toContainText("78.3 kg");
  await expect(overview).toContainText("1-day streak");

  const workouts = page.getByTestId("health-workouts");
  await workouts.getByRole("button", { name: "Delete" }).click({ force: true });
  await expect(log.getByText("No workout logged for this day")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(workouts).toContainText("Strength");

  // Changing the day from the keyboard keeps focus in the date field so further keys keep editing it.
  const dateField = log.getByLabel("Day");
  const daySegment = dateField.getByRole("spinbutton").first();
  await daySegment.focus();
  await daySegment.press("ArrowDown");
  await expect(daySegment).toBeFocused();
  const first = await dateValue(dateField).textContent();
  expect(first).not.toContain("24/11/2026");
  await daySegment.press("ArrowDown");
  await expect(dateValue(dateField)).not.toHaveText(first ?? "");
  await fillDate(dateField, "2026-11-24");

  await page.reload();
  await expect(page.getByTestId("health-workouts")).toContainText("45 min");
  await expect(page.getByTestId("health-log").getByLabel("Weight in kilograms")).toHaveValue("78.3");
  await expect(page.getByTestId("health-log").getByLabel("Hours slept")).toHaveValue("7");
});
