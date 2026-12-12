import { expect, test } from "@playwright/test";

test("taxes module: compare regimes, obligations persist and legacy writes cannot erase them", async ({ page }) => {
  await page.goto("/taxes");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("heading", { name: "Taxes and contributions", exact: true })).toBeVisible();
  await expect(page.getByTestId("tax-metrics")).toBeVisible();
  await expect(page.getByTestId("tax-regime-flat_expenses")).toBeVisible();

  await page.getByRole("radiogroup", { name: "Regime" }).getByText("Flat-rate tax", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:taxYears:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.regime === "flat_tax");
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);

  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Obligations", { exact: true }).click();
  await expect(page.getByTestId("tax-obligations").locator("li").first()).toBeVisible();
  await page.getByRole("button", { name: "Mark as filed" }).first().click();
  await expect(page.getByRole("button", { name: "Unmark" }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:taxYears:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.filedOn?.length > 0);
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);

  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Filing guide", { exact: true }).click();
  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Tax reserve", { exact: true }).click();
  await expect(page.getByText("Add paid invoices to estimate the reserve.")).toBeVisible();

  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.taxYears;
        workspace.stamp = "legacy-tax-write";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Obligations", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Unmark" }).first()).toBeVisible();
});

test("taxes module: 2027 rules appear in the year selector at the new amounts", async ({ page }) => {
  await page.goto("/taxes");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "Tax year" }).click();
  await page.getByRole("option", { name: "2027" }).click();
  const flatTax = page.getByTestId("tax-regime-flat_tax");
  await expect(flatTax).toBeVisible();
  // Band 1 at the 2027 amount: 9 661 Kč × 12 months.
  await expect(flatTax).toContainText(/9.?661/);
});

test.describe("tax explanation draft", () => {
  test.use({ serviceWorkers: "block" });

  test("keeps the AI explanation an editable draft until the user saves it, sending figures only", async ({ page, context }) => {
    const requests: Record<string, unknown>[] = [];
    await page.route("**/api/assistant", (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { explanation: "Flat-rate expenses keep the base lower. Check it with your tax adviser." } });
    });

    await page.goto("/taxes");
    await page.getByRole("button", { name: "Start empty" }).click();
    await expect(page.getByTestId("tax-regime-flat_expenses")).toBeVisible();

    await page.getByRole("button", { name: "Explain this result with AI" }).click();
    await page.getByLabel("Cloud access token").fill("tax-explain-token");
    await page.getByRole("button", { name: "Generate explanation" }).click();

    const draft = page.getByRole("textbox", { name: "Explanation text" });
    await expect(draft).toHaveValue("Flat-rate expenses keep the base lower. Check it with your tax adviser.");
    const notes = await context.newPage();
    await notes.goto("/notes");
    await expect(notes.getByRole("heading", { name: "Notes", exact: true })).toBeVisible();
    await expect(notes.getByText(`Tax explanation ${new Date().getFullYear()}`, { exact: true })).toHaveCount(0);
    await notes.close();

    await draft.fill("My own wording of the explanation.");
    await page.getByRole("button", { name: "Save to Notes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Explanation saved to Notes." })).toBeVisible();

    await page.goto("/notes");
    await page.getByRole("region", { name: "Note library", exact: true }).getByText(`Tax explanation ${new Date().getFullYear()}`, { exact: true }).click();
    await page.getByRole("radio", { name: "Edit" }).click();
    await expect(page.getByRole("textbox", { name: "Note text" })).toHaveValue("My own wording of the explanation.");

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ mode: "tax_explain", locale: "en", regime: "flat_expenses" });
    expect(Object.keys(requests[0]).sort()).toEqual(["expensesMinor", "incomeMinor", "lines", "locale", "mode", "obligations", "regime", "totals", "year"]);
    expect((requests[0].obligations as unknown[]).length).toBeGreaterThan(0);
  });

  test("says plainly when cloud AI is not configured and leaves the local numbers alone", async ({ page }) => {
    await page.route("**/api/assistant", (route) => route.request().method() === "GET"
      ? route.fulfill({ json: { configured: false } })
      : route.fulfill({ status: 503, json: { configured: false } }));

    await page.goto("/taxes");
    await page.getByRole("button", { name: "Start empty" }).click();
    await expect(page.getByTestId("tax-regime-flat_expenses")).toBeVisible();
    await page.getByRole("button", { name: "Explain this result with AI" }).click();
    await expect(page.getByText("Cloud AI is not set up here, so no explanation can be generated. The numbers above are computed on this device and stay as they are.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate explanation" })).toHaveCount(0);
    await expect(page.getByTestId("tax-regime-flat_expenses")).toBeVisible();
  });
});
