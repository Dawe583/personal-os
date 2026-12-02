import { expect, test, type Page } from "@playwright/test";

test("filters the monthly cash movements without changing the forecast", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.clock.setFixedTime(new Date(2026, 10, 20, 12));
  await page.goto("/cashflow?currency=EUR");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.getByRole("textbox", { name: "Available balance (EUR)" }).fill("900");
  await page.getByRole("textbox", { name: "Minimum reserve (EUR)" }).fill("60");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  const metrics = page.getByTestId("cashflow-metrics");
  await expect(metrics).not.toContainText("—");
  const before = await metrics.innerText();
  const breakdown = page.getByTestId("cashflow-sources");
  const filter = breakdown.getByRole("combobox", { name: "Cashflow source" });
  await filter.selectOption("subscription");
  const month = breakdown.getByRole("row").nth(1);
  await expect(month.getByRole("cell").nth(0)).toHaveText("€0");
  await expect(month.getByRole("cell").nth(1)).not.toHaveText("€0");
  await filter.selectOption("tax");
  await expect(breakdown.getByRole("status")).toHaveText("No matching movements in this period.");
  await filter.selectOption("");
  await expect(breakdown.getByRole("table")).toBeVisible();
  await expect.poll(() => metrics.innerText()).toBe(before);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function tab(page: Page, name: string) {
  await page.getByRole("radiogroup", { name: "Cashflow view" }).getByText(name, { exact: true }).click();
}

test("saves a currency plan, compares isolated scenarios, and survives legacy writes", async ({ page }) => {
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("heading", { name: "Cashflow & forecast", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Available balance (CZK)" }).fill("120000.5");
  await page.getByRole("textbox", { name: "Minimum reserve (CZK)" }).fill("30000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByTestId("cashflow-metrics")).toContainText("120,001");
  await page.getByRole("radiogroup", { name: "Horizon" }).getByText("12 mo", { exact: true }).click();
  await expect(page.getByRole("table", { name: "Monthly outlook" }).locator("tbody tr")).toHaveCount(12);
  await tab(page, "Runway");
  await expect(page.getByText("How long will your reserve last?", { exact: true })).toBeVisible();
  await tab(page, "Scenarios");
  await expect(page.getByText("Add a job or inquiry to compare scenarios.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:cashflow:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.months === 12);
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.cashflow;
        workspace.stamp = "legacy-cashflow-write";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Available balance (CZK)" })).toHaveValue("120,000.50");
  await expect(page.getByTestId("cashflow-metrics")).toContainText("No complete expense month or subscriptions in CZK");
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(12);
});

test("supports a phone viewport and daily reserve warning", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("textbox", { name: "Available balance (CZK)" }).fill("500");
  await page.getByRole("textbox", { name: "Minimum reserve (CZK)" }).fill("1000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByTestId("cashflow-metrics")).toContainText("500");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await tab(page, "Scenarios");
  await expect(page.getByRole("button", { name: "Reset scenario" })).toBeVisible();
  await page.goto("/");
  const radar = page.getByTestId("smart-radar");
  await expect(radar.getByTestId("radar-item").first()).toBeVisible();
  const more = radar.getByRole("button", { name: /^Show \d+ more$/ });
  if (await more.count()) await more.click();
  await expect(radar.getByTestId("radar-item").filter({ hasText: "Cashflow · CZK" })).toBeVisible();
});

test("uses app-locale amounts and dates, and reads active costs in the selected currency", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-20T12:00:00") });
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Try sample data" }).click();
  // English sample data has EUR subscriptions; CZK invoices must not hide them.
  await expect(page.getByTestId("cashflow-metrics")).toContainText("0 budget months · 2 subscriptions");
  await page.getByRole("textbox", { name: "Available balance (EUR)" }).fill("100");
  await page.getByRole("textbox", { name: "Minimum reserve (EUR)" }).fill("95");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await tab(page, "Runway");
  await expect(page.getByText("2 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Until reserve without any new income:", { exact: false })).toContainText("0.4 months");
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Čeština", exact: true }).click();
  await page.goto("/cashflow");
  const balance = page.getByRole("textbox", { name: "Dostupný zůstatek (EUR)" });
  await balance.fill("120 000,50");
  await page.getByRole("textbox", { name: "Minimální rezerva (EUR)" }).fill("30 000,00");
  await page.getByRole("button", { name: "Uložit plán", exact: true }).click();
  await expect(balance).toHaveValue("120\u00a0000,50");
  await expect(page.getByRole("spinbutton").nth(0)).toHaveText("20");
  await expect(page.getByRole("spinbutton").nth(1)).toHaveText("11");
  await page.reload();
  await expect(balance).toHaveValue("120\u00a0000,50");
  await expect(page.getByTestId("cashflow-metrics")).toContainText("0 měs. rozpočtu · 2 předplatných");
});

test("keeps balance drafts through preference changes and persists non-mutating scenario choices", async ({ page }) => {
  await page.goto("/cashflow?currency=CZK");
  await page.getByRole("button", { name: "Try sample data" }).click();
  const balance = page.getByRole("textbox", { name: "Available balance (CZK)" });
  await balance.fill("120000.50");
  await page.getByRole("radiogroup", { name: "Horizon" }).getByText("12 mo", { exact: true }).click();
  await expect(balance).toHaveValue("120,000.50");
  // Preferences are not evidence that the user confirmed an opening balance.
  await expect(page.getByText("Start with your actual balance.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await balance.fill("125000.50");
  await page.getByRole("radiogroup", { name: "Horizon" }).getByText("6 mo", { exact: true }).click();
  await expect(balance).toHaveValue("125,000.50");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await tab(page, "Scenarios");
  const job = page.getByRole("button", { name: /Studio Nova website/ });
  const offer = page.getByRole("button", { name: /Pekárna U Mostu online shop/ });
  await job.click();
  await offer.click();
  await expect(job).toHaveAttribute("aria-pressed", "true");
  await expect(offer).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cashflow-scenario-delta")).not.toHaveText(/CZK\s*0$/);
  const delta = await page.getByTestId("cashflow-scenario-delta").textContent();
  await page.reload();
  await tab(page, "Scenarios");
  await expect(job).toHaveAttribute("aria-pressed", "true");
  await expect(offer).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cashflow-scenario-delta")).toHaveText(delta!);
  await page.getByRole("button", { name: "Reset scenario" }).click();
  await expect(job).toHaveAttribute("aria-pressed", "false");
  await expect(offer).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("cashflow-scenario-delta")).toHaveText(/CZK\s*0$/);
});

test("opens a reserve warning in its saved currency even without any source records", async ({ page }) => {
  await page.goto("/cashflow?currency=PLN");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("textbox", { name: "Available balance (PLN)" }).fill("500");
  await page.getByRole("textbox", { name: "Minimum reserve (PLN)" }).fill("1000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await page.goto("/");
  await page.getByTestId("smart-radar").getByTestId("radar-item").filter({ hasText: "Cashflow · PLN" }).getByRole("link", { name: /^Open in / }).click();
  await expect(page.getByRole("textbox", { name: "Available balance (PLN)" })).toHaveValue("500.00");
  await expect(page).toHaveURL(/currency=PLN/);
});

test("shows the reserve warning as a radar card in the now lane", async ({ page }) => {
  await page.goto("/cashflow?currency=CZK");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("textbox", { name: "Available balance (CZK)" }).fill("500");
  await page.getByRole("textbox", { name: "Minimum reserve (CZK)" }).fill("1000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await page.goto("/");
  const item = page.getByTestId("smart-radar").getByTestId("radar-item").filter({ hasText: "Cashflow · CZK" });
  await expect(item).toHaveAttribute("data-urgency", "now");
  await expect(item).toContainText("Balance below reserve");
  // The banner is gone: the radar is the only place Today shows it.
  await expect(page.getByRole("link", { name: /below reserve today/ })).toHaveCount(0);
});

test("rejects ambiguous pasted amounts and incomplete dates without replacing a saved balance", async ({ page }) => {
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Start empty" }).click();
  const balance = page.getByRole("textbox", { name: "Available balance (CZK)" });
  await balance.fill("1200.50");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  const blocked = await balance.evaluate((input) => {
    (input as HTMLInputElement).select();
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "1200,50");
    return !input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  expect(blocked).toBe(true);
  await expect(balance).toHaveValue("1,200.50");
  await expect(page.getByRole("alert").filter({ hasText: "Use the format 120,000.50." })).toBeVisible();
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await page.reload();
  await expect(balance).toHaveValue("1,200.50");
  await balance.fill("2222.50");
  await page.getByRole("spinbutton", { name: "month, Balance as of*", exact: true }).press("Backspace");
  await page.getByRole("spinbutton", { name: "month, Balance as of*", exact: true }).press("Backspace");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await page.reload();
  await expect(balance).toHaveValue("1,200.50");
});
