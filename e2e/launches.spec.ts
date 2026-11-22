import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}px launch handover`, () => {
    test.use({ viewport });
    test("records independent evidence, turns an exception into a task and locks a client-safe handover", async ({ page, context }) => {
      await page.goto("/launches");
      await page.getByRole("button", { name: "Start empty", exact: true }).click();
      await page.getByRole("button", { name: "New launch", exact: true }).click();
      const create = page.getByRole("dialog", { name: "New launch" });
      await expect(create.getByRole("button", { name: "Start checks" })).toBeInViewport();
      await create.getByLabel("Launch name", { exact: true }).fill("Bakery release");
      await create.getByRole("combobox", { name: "Client", exact: true }).fill("Bakery");
      await create.getByRole("button", { name: "Start checks" }).click();
      await expect(page.getByRole("heading", { name: "Bakery release", exact: true })).toBeVisible();
      const runUrl = page.url();
      const handover = page.getByTestId("launch-handover");
      await expect(handover).toContainText("4 checks block handover");
      await expect(handover.getByRole("button", { name: "Mark as handed over" })).toBeDisabled();
      const form = page.getByTestId("launch-check-form");
      await form.getByRole("button", { name: "Record result" }).click();
      let dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("button", { name: "Save result" })).toBeDisabled();
      await dialog.getByRole("radiogroup").getByText("Failed", { exact: true }).click();
      await dialog.getByLabel("Internal evidence note", { exact: true }).fill("PRIVATE no email arrived");
      await dialog.getByRole("button", { name: "Save result" }).click();
      await form.getByRole("button", { name: "Create follow-up task" }).click();
      await expect(form.getByRole("button", { name: "Open follow-up task" })).toBeVisible();
      await expect(form.getByRole("button", { name: "Create follow-up task" })).toHaveCount(0);
      await form.getByRole("button", { name: "Edit result" }).click();
      dialog = page.getByRole("dialog");
      await dialog.getByRole("radiogroup").getByText("Accepted exception", { exact: true }).click();
      await expect(dialog.getByRole("button", { name: "Save result" })).toBeDisabled();
      await dialog.getByLabel("Exception reason and agreement", { exact: true }).fill("PRIVATE agreed by email, fix tomorrow");
      await dialog.getByRole("button", { name: "Save result" }).click();
      for (const id of ["analytics", "content", "links"]) {
        await page.getByTestId(`launch-check-${id}`).getByRole("button", { name: "Record result" }).click();
        dialog = page.getByRole("dialog");
        await dialog.getByLabel("Internal evidence note", { exact: true }).fill(`PRIVATE verified ${id}`);
        await dialog.getByLabel("Internal evidence link (optional)", { exact: true }).fill("https://internal.example/proof?token=PRIVATE");
        await expect(dialog.getByRole("button", { name: "Save result" })).toBeInViewport();
        await dialog.getByRole("button", { name: "Save result" }).click();
      }
      const output = page.getByTestId("launch-client-text");
      await expect(output).toContainText("Accepted exception: Contact form");
      await expect(output).toContainText("Website launch · v1");
      await expect(output).not.toContainText("PRIVATE");
      await expect(output).not.toContainText("internal.example");
      const downloaded = page.waitForEvent("download");
      await handover.getByRole("button", { name: "Download summary" }).click();
      const download = await downloaded;
      const summary = await readFile((await download.path())!, "utf8");
      expect(summary).toContain("Bakery release");
      expect(summary).not.toMatch(/PRIVATE|internal\.example/);
      await handover.getByRole("button", { name: "Mark as handed over" }).click();
      await expect(handover).toContainText("This handover is locked");
      await expect(page.getByRole("button", { name: "Edit result", exact: true })).toHaveCount(0);
      await page.reload();
      await expect(handover).toContainText("This handover is locked");
      const other = await context.newPage();
      await other.goto(runUrl);
      await expect(other.getByTestId("launch-handover")).toContainText("This handover is locked");
      await other.close();
      await page.getByRole("button", { name: "Delete launch", exact: true }).click();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(handover).toContainText("This handover is locked");
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

test("starts a launch from an existing job without copying its private costs", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.getByRole("button", { name: "New job", exact: true }).click();
  const job = page.getByRole("dialog", { name: "New job" });
  await job.getByLabel("Job name", { exact: true }).fill("Linked release");
  await job.getByRole("combobox", { name: "Client", exact: true }).fill("Studio Nova");
  await job.getByLabel("Price excluding VAT", { exact: true }).fill("60000");
  await job.getByLabel("Planned hours", { exact: true }).fill("50");
  await job.getByLabel("Included scope and revisions", { exact: true }).fill("PRIVATE scope");
  await job.getByRole("button", { name: "Create job", exact: true }).click();
  await page.getByRole("link", { name: "New launch", exact: true }).click();
  const launch = page.getByRole("dialog", { name: "New launch" });
  await expect(launch.getByLabel("Launch name", { exact: true })).toHaveValue("Linked release");
  await expect(launch.getByRole("combobox", { name: "Client", exact: true })).toHaveValue("Studio Nova");
  await launch.getByRole("button", { name: "Start checks" }).click();
  await expect(page.getByRole("link", { name: "Open job", exact: true })).toBeVisible();
  await expect(page.getByTestId("launch-check-content")).not.toContainText("PRIVATE");
});
