import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const composer = (page: Page) => page.getByRole("textbox", { name: /^Ask/ });
async function ask(page: Page, text: string) {
  await composer(page).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("answers across allowed modules offline and logs an expense only after approval", async ({ page, context }) => {
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByText("Reads 9 of 9 modules on this device")).toBeVisible();
  await context.setOffline(true);

  await ask(page, "add task Send invoice to Acme tomorrow");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await ask(page, "When are my invoices due?");
  const answer = page.locator("section").filter({ hasText: "Here is what I found in the modules you allow" });
  await expect(answer.getByText("Tasks", { exact: true })).toBeVisible();
  await expect(answer.getByText(/Send invoice to Acme · due/).first()).toBeVisible();

  await ask(page, "expense 12.50 EUR taxi to airport");
  const card = page.locator("div").filter({ hasText: /^€12\.50 · taxi to airportNew expense/ }).last();
  await expect(card.getByText("Travel")).toBeVisible();
  await context.setOffline(false);
  const expenses = await context.newPage();
  await expenses.goto("/expenses");
  await expect(expenses.getByText("taxi to airport")).toHaveCount(0);
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await expect(card.getByText("Added")).toBeVisible();
  await expenses.reload();
  await expect(expenses.getByText("taxi to airport")).toBeVisible();
  await expenses.close();

  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  await expect(page.getByText("Reads 8 of 9 modules on this device")).toBeVisible();
  await ask(page, "Send invoice to Acme");
  await expect(page.locator("section").last().getByText("Tasks", { exact: true })).toHaveCount(0);
});

test("sends only the modules shared online to the cloud model", async ({ page }) => {
  const submitted: Record<string, unknown>[] = [];
  await page.route("**/api/assistant", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    submitted.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: "Your calendar is clear.", actions: [{ type: "add_expense", title: "Lunch", amountMinor: 25000, currency: "CZK", category: "other" }] } });
  });
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Start empty" }).click();
  await ask(page, "add task Plan offsite");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await page.getByRole("button", { name: "Cloud chat" }).click();
  await expect(page.getByText("0 shared online")).toBeVisible();
  await page.getByLabel("Cloud access token").fill("test-cloud-token");
  await ask(page, "What is planned?");
  await expect(page.getByText("Your calendar is clear.")).toBeVisible();
  expect(submitted[0]).not.toHaveProperty("context");

  await page.getByRole("button", { name: "Send Tasks to the online model" }).click();
  await expect(page.getByText("1 shared online")).toBeVisible();
  await ask(page, "And now?");
  await expect.poll(() => submitted.length).toBe(2);
  expect(submitted[1].context).toEqual([{ module: "tasks", items: ["Plan offsite"] }]);
  expect(JSON.stringify(submitted)).not.toMatch(/finance|webcal|test-cloud-token/);
  await expect(page.getByText("New expense").first()).toBeVisible();
});
