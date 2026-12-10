import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { fillDate } from "./date";

const xml = `<HealthData locale="en_US">
<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" value="80" sourceName="Watch" startDate="2026-11-22 08:00:00 +0000" endDate="2026-11-22 08:00:00 +0000"/>
<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" value="79" sourceName="Watch" startDate="2026-11-21 08:00:00 +0000" endDate="2026-11-21 08:00:00 +0000"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" sourceName="Watch" startDate="2026-11-21 23:00:00 +0000" endDate="2026-11-22 07:00:00 +0000"/>
<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Watch" startDate="2026-11-22 09:00:00 +0000" endDate="2026-11-22 09:30:00 +0000"/>
</HealthData>`;
const exported = { name: "export.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync({ "apple_health_export/export.xml": strToU8(xml) })) };

test("previews a ZIP, protects manual data, filters dates, persists and prevents duplicates", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-22T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health");
  await page.getByLabel("Weight in kilograms").fill("75");
  await page.getByLabel("Weight in kilograms").press("Enter");
  await page.getByRole("link", { name: "Import health data" }).click();
  await expect(page.getByRole("button", { name: "Choose health export", exact: true })).toHaveCount(1);
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles(exported);
  const preview = page.getByTestId("health-import-preview");
  await expect(preview).toBeVisible();
  // HeroUI component styles are imported individually. Missing checkbox CSS
  // leaves its SVGs unbounded even though semantic interaction still works.
  const control = preview.locator('[data-slot="checkbox-control"]');
  await expect(control).toBeVisible();
  const controlSize = await control.boundingBox();
  expect(controlSize?.width).toBeLessThanOrEqual(28);
  expect(controlSize?.height).toBeLessThanOrEqual(28);
  await fillDate(page.getByLabel("From", { exact: true }), "2026-11-22");
  await expect(preview).toContainText("Days to save: 1");
  await expect(preview).toContainText("Unchanged or skipped: 1");
  await page.getByRole("button", { name: "Import selected data" }).click();
  await expect(page.getByTestId("health-import-result")).toContainText("Days saved: 1");
  await page.getByRole("link", { name: "View health overview" }).click();
  await expect(page.getByLabel("Weight in kilograms")).toHaveValue("75");
  await expect(page.getByLabel("Hours slept")).toHaveValue("8");
  await expect(page.getByTestId("health-workouts")).toContainText("30 min");
  await page.reload();
  await expect(page.getByTestId("health-workouts")).toContainText("30 min");
  await page.getByRole("link", { name: "Import health data" }).click();
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles(exported);
  await expect(preview).toBeVisible();
  await fillDate(page.getByLabel("From", { exact: true }), "2026-11-22");
  await expect(page.getByRole("button", { name: "Import selected data" })).toBeDisabled();
  await page.getByText("Replace existing sleep and weight", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Replace existing sleep and weight" })).toBeChecked();
  await page.getByRole("button", { name: "Import selected data" }).click();
  await expect(page.getByTestId("health-import-result")).toContainText("Workouts: 0");
  await page.getByRole("link", { name: "View health overview" }).click();
  await expect(page.getByLabel("Weight in kilograms")).toHaveValue("80");
  await expect(page.getByTestId("health-workouts").getByRole("listitem")).toHaveCount(1);
});

test("rejects broken XML without a preview or an import action", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health/import");
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles({ name: "broken.xml", mimeType: "application/xml", buffer: Buffer.from(xml.slice(0, -14)) });
  await expect(page.getByRole("alert").filter({ hasText: "Nothing was imported" })).toBeVisible();
  await expect(page.getByTestId("health-import-preview")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Import selected data" })).not.toBeVisible();
});

test("follows the Health link to a never-visited import page and parses a ZIP offline", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-11-22T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto("/health");
  const navigation = page.waitForResponse((response) => response.request().isNavigationRequest() && new URL(response.url()).pathname === "/health/import");
  await page.getByRole("link", { name: "Import health data", exact: true }).click();
  expect((await navigation).fromServiceWorker()).toBe(true);
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles(exported);
  await expect(page.getByTestId("health-import-preview")).toContainText("Days to save: 2");
  await page.getByRole("button", { name: "Import selected data" }).click();
  await expect(page.getByTestId("health-import-result")).toContainText("Days saved: 2");
});

const watchCsv = {
  name: "watch.csv",
  mimeType: "text/csv",
  buffer: Buffer.from([
    "Date,Sleep start,Sleep end,Activity,Minutes,Weight (kg)",
    "2026-11-21,2026-11-20 23:10,2026-11-21 07:05,walk,42,80.2",
    "2026-11-22,2026-11-21 23:30,2026-11-22 06:50,Run,30,79.5",
    "2026-11-22,,,Cycling,55,",
  ].join("\n")),
};

test("maps a watch CSV's columns once, previews, imports and remembers the mapping", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-22T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health/import");
  await page.getByRole("radio", { name: "Watch or band (Huawei, Garmin, CSV)" }).click();
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles(watchCsv);
  const mapping = page.getByTestId("health-import-mapping");
  await expect(mapping).toBeVisible();
  await expect(mapping).toContainText("Sleep start");
  await expect(page.getByRole("button", { name: "Read the file" })).toBeEnabled();
  await page.getByRole("button", { name: "Read the file" }).click();
  const preview = page.getByTestId("health-import-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Days to save: 2");
  await page.getByRole("button", { name: "Import selected data" }).click();
  await expect(page.getByTestId("health-import-result")).toContainText("Days saved: 2");
  await page.getByRole("link", { name: "View health overview" }).click();
  await expect(page.getByTestId("health-workouts").getByRole("listitem")).toHaveCount(2);
  // The remembered header signature skips the mapping card on the next import.
  await page.getByRole("link", { name: "Import health data" }).click();
  await page.getByRole("radio", { name: "Watch or band (Huawei, Garmin, CSV)" }).click();
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles(watchCsv);
  await expect(preview).toBeVisible();
  await expect(mapping).not.toBeVisible();
  await expect(preview).toContainText("Unchanged or skipped: 7");
  await expect(page.getByRole("button", { name: "Import selected data" })).toBeDisabled();
});

test("rejects a non-CSV file on the watch tab without a preview", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health/import");
  await page.getByRole("radio", { name: "Watch or band (Huawei, Garmin, CSV)" }).click();
  await page.getByLabel("Choose health export", { exact: true }).setInputFiles({ name: "watch.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByRole("alert").filter({ hasText: "Nothing was imported" })).toBeVisible();
  await expect(page.getByTestId("health-import-preview")).not.toBeVisible();
});

test("previews Huawei workouts in the worker and prevents a duplicate import", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-22T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/health/import");
  const input = page.getByLabel("Choose health export", { exact: true });
  const workout = {
    startTime: Date.parse("2026-11-21T23:10:00Z"),
    timeZone: "+0100",
    sportType: 4,
    totalTime: 30 * 60_000,
  };
  const upload = { name: "motion path detail data.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([workout, workout])) };
  await page.getByRole("radio", { name: "Huawei Health (workout JSON)" }).click();
  await input.setInputFiles(upload);
  const preview = page.getByTestId("health-import-preview");
  await expect(preview).toContainText("30 min");
  await expect(preview).toContainText("Days to save: 1");
  await expect(preview.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Import selected data" }).click();
  await expect(page.getByTestId("health-import-result")).toContainText("Workouts: 1");
  await page.getByRole("link", { name: "View health overview" }).click();
  await expect(page.getByTestId("health-workouts").getByRole("listitem")).toHaveCount(1);

  await page.getByRole("link", { name: "Import health data" }).click();
  await page.getByRole("radio", { name: "Huawei Health (workout JSON)" }).click();
  await input.setInputFiles(upload);
  await expect(preview).toBeVisible();
  await expect(page.getByRole("button", { name: "Import selected data" })).toBeDisabled();

  await input.setInputFiles({ ...upload, buffer: Buffer.from(JSON.stringify([{ samplePoints: [] }])) });
  await expect(page.getByRole("alert").filter({ hasText: "Nothing was imported" })).toContainText("Huawei Health");
  await expect(preview).not.toBeVisible();
});
