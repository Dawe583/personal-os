import { expect, test } from "@playwright/test";

test("turns a repeated Expert service pattern into an editable package playbook", async ({ page }) => {
  const createOffer = async (index: number, client: string) => {
    await page.goto("/offers");
    if (index === 0) await page.getByRole("button", { name: "Start empty" }).click();
    await page.getByRole("button", { name: "New inquiry", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New inquiry" });
    await dialog.getByLabel("What the client wants", { exact: true }).fill("Synthetic storefront setup");
    await dialog.getByRole("combobox", { name: "Client", exact: true }).fill(client);
    await dialog.getByLabel("Source", { exact: true }).fill("Synthetic test");
    await dialog.getByLabel("Inquiry", { exact: true }).fill("Synthetic request");
    await dialog.getByRole("button", { name: "Save inquiry", exact: true }).click();

    await page.getByRole("radiogroup").getByText("Calculation", { exact: true }).click();
    const work = page.getByTestId("offer-work-form");
    await work.getByLabel("Item", { exact: true }).fill("Synthetic storefront setup");
    await work.getByLabel("Hours", { exact: true }).fill("3");
    await work.getByLabel("Hourly price (CZK)", { exact: true }).fill("1200");
    await work.getByRole("button", { name: "Add work" }).click();
    const terms = page.getByTestId("offer-terms");
    await terms.getByLabel("Included scope and revisions", { exact: true }).fill("Synthetic storefront delivery");
    await terms.getByLabel("Internal hourly cost (CZK)", { exact: true }).fill("400");
    await terms.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("radiogroup").getByText("Quote", { exact: true }).click();
    await page.getByRole("button", { name: "Mark as sent" }).click();
    await page.getByLabel("What the client said").fill("Synthetic approval");
    await page.getByRole("button", { name: "Approved", exact: true }).click();
    await page.getByRole("button", { name: "Create job" }).click();
  };

  await createOffer(0, "Synthetic Client One");
  await createOffer(1, "Synthetic Client Two");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/expert");
  const pattern = page.getByText("Synthetic storefront setup", { exact: true }).locator("xpath=ancestor::li");
  await expect(pattern).toContainText("2 offers · 2 clients");
  await pattern.getByRole("button", { name: "Create package", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "In catalog", exact: true })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/packages");
  const packageCard = page.getByTestId("pkg-list").locator("li").filter({ hasText: "Synthetic storefront setup" });
  await expect(packageCard).toContainText("CZK");
  await expect(packageCard).toContainText("- synthetic storefront setup");
  await packageCard.getByRole("button", { name: "Edit package", exact: true }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("textbox", { name: "Delivery checklist" }).fill("Confirm requirements\nDeliver the storefront");
  await editor.getByRole("textbox", { name: "Evidence to keep" }).fill("Save the approved delivery record");
  await editor.getByRole("button", { name: "Save package", exact: true }).click();

  const playbook = packageCard.getByTestId("pkg-playbook");
  await expect(playbook).toBeVisible();
  await playbook.locator("summary").click();
  await expect(playbook).toContainText("Confirm requirements");
  await expect(playbook).toContainText("Deliver the storefront");
  await expect(playbook).toContainText("Save the approved delivery record");
});
