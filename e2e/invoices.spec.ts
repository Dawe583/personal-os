import { expect, test, type Page } from "@playwright/test";
import { dateValue, fillDate } from "./date";

async function expectVisibleTotals(page: Page) {
  const amounts = page.getByTestId("inv-overview").locator(".overview-amount");
  await expect(amounts).toHaveCount(3);
  for (const amount of await amounts.all()) await expect(amount).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const amount of await amounts.all()) {
    // Document overflow alone misses totals clipped inside overflow-hidden cards.
    expect(await amount.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
    }), (await amount.textContent()) ?? "Invoice total").toBe(true);
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
});

test("keeps invoice totals readable through tablet and sidebar breakpoints", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/invoices");
  for (const width of [640, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(async () => expectVisibleTotals(page)).toPass();
  }
});

test("refreshes cached invoice totals when language changes without reloading", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/invoices");
  const amounts = page.getByTestId("inv-overview").locator(".overview-amount");
  await expect(amounts.first()).toContainText("CZK");
  const document = await page.evaluateHandle(() => window.document);
  const visit = async (href: string) => {
    await page.locator('nav button[aria-haspopup="dialog"]').click();
    await page.getByRole("dialog").locator(`a[href="${href}"]`).click();
  };
  for (const [language, currency] of [["Čeština", "Kč"], ["English", "CZK"]]) {
    await visit("/settings");
    await page.getByRole("radio", { name: language, exact: true }).click();
    await visit("/invoices");
    expect(await page.evaluate((original) => window.document === original, document)).toBe(true);
    await expect(amounts).toHaveCount(3);
    for (const amount of await amounts.all()) await expect(amount).toContainText(currency);
    await expectVisibleTotals(page);
  }
});

test("issues an invoice, flags it overdue, marks it paid and counts it as income", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/invoices");

  const list = page.getByTestId("inv-list");
  await expect(list).toContainText("No invoices yet");
  await list.getByRole("button", { name: "New invoice" }).click();
  const dialog = page.getByRole("dialog", { name: "New invoice" });
  await expect(dialog).toContainText("2026001");
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Studio Nova");
  await dialog.getByLabel("Amount").fill("25000");
  await fillDate(dialog.getByLabel("Issued"), "2026-11-01");
  await dialog.getByLabel("What for").fill("Website redesign");
  await dialog.getByRole("button", { name: "Create invoice" }).click();
  await expect(dialog).not.toBeVisible();

  await expect(list).toContainText("Studio Nova");
  await expect(list).toContainText("Overdue");
  await expect(page.getByTestId("inv-overview")).toContainText("1 overdue");

  await list.getByRole("button", { name: "Mark paid 2026001" }).click();
  await expect(list).toContainText("Paid");
  const overview = page.getByTestId("inv-overview");
  await expect(overview).toContainText("25,000");
  await expect(overview).toContainText("Nothing outstanding");
  await overview.getByText("40 %", { exact: true }).click();
  await expect(overview.getByRole("radio", { name: "40 %" })).toBeChecked();
  await expect(overview).toContainText("15,000");
  await page.keyboard.press("ArrowRight");
  await expect(overview.getByRole("radio", { name: "60 %" })).toBeChecked();
  await expect(overview).toContainText("10,000");
  await expect(page.getByTestId("inv-clients")).toContainText("Studio Nova");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("invoices-2026.csv");

  await page.reload();
  await expect(page.getByTestId("inv-detail")).toContainText("Studio Nova");
  await expect(dateValue(page.getByTestId("inv-detail").getByLabel("Paid on"))).toContainText("24/11/2026");
});

test("keeps reporting currencies separate and does not call open invoices paid", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/invoices");
  const list = page.getByTestId("inv-list");
  const overview = page.getByTestId("inv-overview");
  const clients = page.getByTestId("inv-clients");

  await list.getByRole("button", { name: "New invoice" }).click();
  const dialog = page.getByRole("dialog", { name: "New invoice" });
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Prague Studio");
  await dialog.getByRole("button", { name: /Currency$/ }).click();
  await page.getByRole("option", { name: "CZK", exact: true }).click();
  await dialog.getByLabel("Amount").fill("3500");
  await dialog.getByRole("button", { name: "Create invoice" }).click();
  await expect(overview).toContainText("3,500");
  await expect(overview).not.toContainText("Nothing outstanding");
  await list.getByRole("button", { name: "Mark paid 2026001" }).click();
  await expect(overview).toContainText("Nothing outstanding");

  await list.getByRole("button", { name: "New invoice" }).click();
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Vienna Studio");
  await dialog.getByRole("button", { name: /Currency$/ }).click();
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await dialog.getByLabel("Amount").fill("1700");
  await fillDate(dialog.getByLabel("Issued"), "2026-11-01");
  await dialog.getByRole("button", { name: "Create invoice" }).click();

  const currency = page.getByRole("button", { name: /Reporting currency$/ });
  await expect(currency).toContainText("CZK");
  await expect(clients).toContainText("Prague Studio");
  await currency.click();
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await expect(overview).toContainText("€1,700");
  await expect(overview).toContainText("1 overdue");
  await expect(clients).not.toContainText("Prague Studio");
  await expect(list).toContainText("Prague Studio");
  await expect(list).toContainText("Vienna Studio");
});

test("filters clients by keyboard, traps dialog focus, and restores its trigger", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/invoices");
  const list = page.getByTestId("inv-list");
  const trigger = list.getByRole("button", { name: "New invoice", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "New invoice" });
  const client = dialog.getByRole("combobox", { name: "Client", exact: true });
  await expect(client).toBeFocused();
  await client.fill("Kavár");
  await expect(page.getByRole("option", { name: "Kavárna Lípa", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Studio Nova s.r.o.", exact: true })).not.toBeVisible();
  await client.press("ArrowDown");
  await client.press("Enter");
  await expect(client).toHaveValue("Kavárna Lípa");
  await dialog.getByLabel("Amount").fill("900");
  await fillDate(dialog.getByLabel("Due", { exact: true }), "2000-01-01");
  await expect(dialog.getByRole("button", { name: "Create invoice" })).toBeDisabled();
  for (let index = 0; index < 14; index++) {
    await page.keyboard.press("Tab");
    await expect(dialog.locator(":focus")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(list.getByRole("row")).toHaveCount(8);
});

test("saves pending edits before changing rows and reopens the active invoice on a phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/invoices");
  const list = page.getByTestId("inv-list");
  const detail = page.getByTestId("inv-detail");
  const originalRow = list.getByRole("row").filter({ hasText: "2026006" });
  const otherRow = list.getByRole("row").filter({ hasText: "2026007" });
  await expect(list.locator('[aria-current="true"]')).toHaveText("Pekárna U Mostu");
  await expect(originalRow).toHaveAccessibleName(/Current invoice/);
  await expect(originalRow.getByRole("gridcell").first()).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await detail.getByLabel("Client", { exact: true }).fill("Saved on row change");
  await otherRow.click();
  await page.mouse.move(0, 0);
  await expect(list.locator('[aria-current="true"]')).toHaveText("Fitko Praha");
  await expect(otherRow).toHaveAccessibleName(/Current invoice/);
  await expect(originalRow).not.toHaveAccessibleName(/Current invoice/);
  await expect(otherRow.getByRole("gridcell").first()).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(originalRow.getByRole("gridcell").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Fitko Praha");
  await list.getByRole("row").filter({ hasText: "2026006" }).click();
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Saved on row change");
  await otherRow.press("Space");
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Fitko Praha");
  await originalRow.press("Enter");
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Saved on row change");
  await originalRow.getByRole("rowheader").focus();
  await page.keyboard.press("ArrowUp");
  await expect(otherRow.getByRole("rowheader")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Fitko Praha");
  await originalRow.getByRole("rowheader").press("Enter");
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Saved on row change");
  await page.setViewportSize({ width: 320, height: 568 });
  await list.getByRole("row").filter({ hasText: "2026006" }).scrollIntoViewIfNeeded();
  await expect(detail).not.toBeInViewport();
  await list.getByRole("row").filter({ hasText: "2026006" }).click();
  await expect.poll(async () => (await detail.boundingBox())?.y ?? Infinity).toBeLessThan(100);
  await page.reload();
  await expect(detail.getByLabel("Client", { exact: true })).toHaveValue("Saved on row change");
});

for (const width of [320, 390]) {
  test(`keeps invoice table and creation dialog within ${width}px`, async ({ page }) => {
    const height = width === 320 ? 568 : 844;
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    await page.goto("/invoices");
    await expectVisibleTotals(page);
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Čeština", exact: true }).click();
    await page.goto("/invoices");
    await expectVisibleTotals(page);
    const list = page.getByTestId("inv-list");
    await expect(list.getByRole("grid")).toBeVisible();
    const detail = page.getByTestId("inv-detail");
    const longNumber = `INV-${"9".repeat(46)}`;
    await detail.getByLabel("Číslo", { exact: true }).fill(longNumber);
    await detail.getByLabel("Za co").focus();
    const currentRow = list.getByRole("row").filter({ hasText: longNumber });
    const number = currentRow.getByText(longNumber, { exact: true });
    await expect(number).toHaveCSS("text-overflow", "ellipsis");
    await expect(number).toHaveCSS("overflow-x", "hidden");
    await expect(currentRow.getByText(/\d+ dní po splatnosti/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const filters = list.getByRole("radiogroup");
    const labels = filters.locator(".label");
    for (let index = 1; index < await labels.count(); index++) {
      const previous = await labels.nth(index - 1).boundingBox();
      const current = await labels.nth(index).boundingBox();
      if (!previous || !current) throw new Error("Filter labels are not visible");
      expect(previous.x + previous.width + 8).toBeLessThanOrEqual(current.x);
    }
    const lastFilter = filters.getByRole("radio", { name: "Zaplacené", exact: true });
    await lastFilter.focus();
    const filterBounds = await filters.boundingBox();
    const labelBounds = await labels.last().boundingBox();
    if (!filterBounds || !labelBounds) throw new Error("Filter label is not visible");
    expect(labelBounds.x).toBeGreaterThanOrEqual(filterBounds.x);
    expect(labelBounds.x + labelBounds.width).toBeLessThanOrEqual(filterBounds.x + filterBounds.width);
    for (const row of await list.getByRole("row").all()) {
      const cells = await row.locator("td").all();
      for (let index = 1; index < cells.length; index++) {
        const left = await cells[index - 1].boundingBox();
        const right = await cells[index].boundingBox();
        if (!left || !right) throw new Error("Invoice cells are not visible");
        expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
      }
    }
    await list.getByRole("button", { name: "Nová faktura", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Nová faktura" });
    await expect(dialog.getByLabel("Částka")).toBeVisible();
    const bounds = await dialog.boundingBox();
    if (!bounds) throw new Error("Invoice dialog is not visible");
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    const cancel = dialog.getByRole("button", { name: "Zrušit", exact: true });
    const cancelBounds = await cancel.boundingBox();
    if (!cancelBounds) throw new Error("Dialog footer is not visible");
    expect(cancelBounds.y + cancelBounds.height).toBeLessThanOrEqual(height);
    if (height === 568) {
      const body = dialog.locator('[data-slot="modal-body"]');
      await body.hover();
      await page.mouse.wheel(0, 800);
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await expect(dialog.getByLabel("Za co")).toBeInViewport();
    }
    await dialog.getByRole("button", { name: "Zrušit", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });
}
