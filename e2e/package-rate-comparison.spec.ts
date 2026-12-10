import { expect, test } from "@playwright/test";
import { fillDate } from "./date";

test("compares package pricing with linked job evidence in English and Czech", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  const createApprovedJob = async (index: number, client: string, minutes: string) => {
    await page.goto("/offers");
    if (index === 0) await page.getByRole("button", { name: "Start empty" }).click();
    await page.getByRole("button", { name: "New inquiry", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New inquiry" });
    await dialog.getByLabel("What the client wants", { exact: true }).fill("Synthetic recurring service");
    await dialog.getByRole("combobox", { name: "Client", exact: true }).fill(client);
    await dialog.getByLabel("Source", { exact: true }).fill("Synthetic test");
    await dialog.getByLabel("Inquiry", { exact: true }).fill("Synthetic test request");
    await dialog.getByRole("button", { name: "Save inquiry", exact: true }).click();

    await page.getByRole("radiogroup").getByText("Calculation", { exact: true }).click();
    const work = page.getByTestId("offer-work-form");
    await work.getByLabel("Item", { exact: true }).fill("Synthetic recurring service");
    await work.getByLabel("Hours", { exact: true }).fill("2");
    await work.getByLabel("Hourly price (CZK)", { exact: true }).fill("1000");
    await work.getByRole("button", { name: "Add work" }).click();
    const terms = page.getByTestId("offer-terms");
    await terms.getByLabel("Included scope and revisions", { exact: true }).fill("Synthetic scoped delivery");
    await terms.getByLabel("Internal hourly cost (CZK)", { exact: true }).fill("400");
    await terms.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("radiogroup").getByText("Quote", { exact: true }).click();
    await page.getByRole("button", { name: "Mark as sent" }).click();
    await page.getByLabel("What the client said").fill("Synthetic approval");
    await page.getByRole("button", { name: "Approved", exact: true }).click();
    await page.getByRole("button", { name: "Create job" }).click();
    await expect(page).toHaveURL(/\/jobs\?job=/);
    await page.getByRole("radiogroup").getByText("Work log", { exact: true }).click();
    await fillDate(page.getByLabel("Date", { exact: true }), "2026-12-10");
    await page.getByLabel("Minutes", { exact: true }).fill(minutes);
    await page.getByLabel("Work description (internal)", { exact: true }).fill(`Synthetic delivery ${index}`);
    await page.getByRole("button", { name: "Log work", exact: true }).click();
    await page.getByRole("button", { name: "Mark completed", exact: true }).click();
  };

  await createApprovedJob(0, "Synthetic Client A", "120");
  await createApprovedJob(1, "Synthetic Client B", "180");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/expert");
  const comparison = page.getByTestId("package-rate-comparison").first();
  await expect(comparison).toBeVisible();
  await expect(comparison).toContainText("Proposed price");
  await expect(comparison).toContainText("Realized net per hour");
  await expect(comparison).toContainText("Only 2 comparable jobs");
  await comparison.getByText(/Show evidence/).click();
  await expect(comparison.getByRole("link", { name: /Synthetic recurring service/ })).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("/packages");
  await page.getByRole("button", { name: "New package" }).click();
  const manualPackage = page.getByRole("dialog");
  await manualPackage.getByRole("textbox", { name: "Name" }).fill("Synthetic package without sources");
  await manualPackage.getByRole("spinbutton", { name: "Price (CZK)", exact: true }).fill("1000");
  await manualPackage.getByRole("button", { name: "Save package" }).click();
  const missingComparison = page.getByTestId("pkg-rate-comparisons").getByTestId("package-rate-comparison").first();
  await expect(missingComparison).toContainText("This package has no linked source quotes.");
  await expect(missingComparison).toContainText("No hourly estimate without logged hours");
  await page.getByTestId("pkg-suggestion").getByRole("button", { name: "Create package" }).click();
  await expect(page.getByTestId("pkg-rate-comparisons")).toBeVisible();
  const packageComparison = page.getByTestId("pkg-rate-comparisons").getByTestId("package-rate-comparison").nth(1);
  await expect(packageComparison).toContainText("Realized net per hour");
  await expect(packageComparison).toContainText("Only 2 comparable jobs");
  await page.getByRole("button", { name: "Edit package" }).nth(1).click();
  const edit = page.getByRole("dialog");
  const floorInput = edit.getByRole("spinbutton", { name: "Minimum price (CZK)", exact: true });
  const hasPackageFloor = await floorInput.count() > 0;
  if (hasPackageFloor) {
    await floorInput.fill("1500");
    await edit.getByRole("button", { name: "Save package" }).click();
    await expect(packageComparison).toContainText("CZK 1,500.00");
    await expect(packageComparison).toContainText("CZK 600.00 / h");
  } else {
    await edit.getByRole("button", { name: "Cancel" }).click();
    await expect(packageComparison).toContainText("Not set");
  }
  await expect(packageComparison).toContainText("Internal floor");

  await page.getByRole("button", { name: "Copy client text" }).nth(1).click();
  const clientText = await page.evaluate(() => navigator.clipboard.readText());
  expect(clientText).toContain("Synthetic recurring service");
  expect(clientText).not.toContain(hasPackageFloor ? "1500" : "5000");
  expect(clientText).not.toContain("Realized net per hour");
  expect(clientText).not.toContain("Synthetic Client");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("/settings");
  await page.getByRole("radio", { name: "Čeština" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/expert");
  const czechExpert = page.getByTestId("package-rate-comparison").first();
  await expect(czechExpert).toContainText("Navrhovaná cena");
  await expect(czechExpert).toContainText("Pouze 2 srovnatelné zakázky");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/packages");
  const czechPackage = page.getByTestId("pkg-rate-comparisons").getByTestId("package-rate-comparison").first();
  await expect(czechPackage).toContainText("Interní minimum");
  await expect(czechPackage).toContainText("Skutečný čistý výdělek za hodinu");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
