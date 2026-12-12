import { expect, test, type BrowserContext, type Page } from "@playwright/test";

type Probe = { ok: boolean; status: number; ms: number };

async function mock(context: BrowserContext, result: () => Probe) {
  await context.route("**/api/status/check?**", (route) => route.fulfill({ json: result() }));
  await context.route("https://api.github.com/**", (route) => {
    const url = route.request().url();
    if (/\/deployments\/\d+\/statuses/.test(url)) return route.fulfill({ json: [{ state: "success", environment_url: "https://acme.example.com" }] });
    if (url.includes("/deployments")) return route.fulfill({ json: [{ id: 7, environment: "Production", ref: "main", sha: "abc1234def", created_at: new Date().toISOString(), creator: { login: "Dawe583" } }] });
    return route.fulfill({ status: 404, json: {} });
  });
}

async function open(page: Page, start: "Start empty" | "Try sample data") {
  await page.goto("/status");
  await page.getByRole("button", { name: start, exact: true }).click();
}

test("watches a site, flags an outage and shows its deploys", async ({ page, context }) => {
  let result: Probe = { ok: true, status: 200, ms: 120 };
  await mock(context, () => result);
  await open(page, "Start empty");
  await expect(page.getByText("No sites yet")).toBeVisible();

  await page.getByRole("button", { name: "Add site" }).first().click();
  const editor = page.getByTestId("site-editor");
  await editor.getByRole("textbox", { name: "Address" }).fill("localhost:3000");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor.getByRole("alert")).toHaveText("Enter a public http(s) address");
  await editor.getByRole("textbox", { name: "Address" }).fill("acme.example.com");
  await editor.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("overall")).toHaveText("All systems operational");
  const list = page.getByTestId("site-list");
  await expect(list.getByText("acme.example.com").first()).toBeVisible();
  await expect(list.getByText("Up", { exact: true })).toBeVisible();
  const detail = page.getByTestId("site-detail");
  await expect(detail.getByText("120 ms", { exact: true })).toBeVisible();
  await expect(detail.getByText("No outages recorded")).toBeVisible();
  await expect(detail.getByText("Add a GitHub repository to see deploys")).toBeVisible();

  result = { ok: false, status: 503, ms: 80 };
  await page.getByRole("button", { name: "Check all" }).click();
  await expect(page.getByTestId("overall")).toHaveText("1 down");
  await expect(page.getByText("acme.example.com is down")).toBeVisible();
  await expect(detail.getByTestId("incidents")).toContainText("HTTP 503");
  await expect(detail.getByTestId("incidents")).toContainText("Ongoing");

  await detail.getByRole("button", { name: "Edit" }).click();
  await editor.getByRole("textbox", { name: "Name" }).fill("Acme");
  await editor.getByRole("textbox", { name: "GitHub repository (optional)" }).fill("https://github.com/acme/web");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(detail.getByRole("heading", { name: "Acme" })).toBeVisible();
  await expect(detail.getByTestId("deploys")).toContainText("Production");
  await expect(detail.getByTestId("deploys")).toContainText("Ready");
  await expect(detail.getByTestId("deploys")).toContainText("abc1234");

  await detail.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No sites yet")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(detail.getByRole("heading", { name: "Acme" })).toBeVisible();
});

test("switches ranges, survives a backup and works offline", async ({ page, context, browser }) => {
  await mock(context, () => ({ ok: true, status: 200, ms: 150 }));
  await open(page, "Try sample data");
  const list = page.getByTestId("site-list");
  await expect(list.getByText("Personal OS")).toBeVisible();
  await expect(list.getByText("Client website")).toBeVisible();
  await page.getByRole("radio", { name: "7 days" }).click();
  await expect(page.getByTestId("site-detail").getByText("Uptime 7 days")).toBeVisible();
  await expect(list.getByTestId("status-strip").first().locator("span")).toHaveCount(28);

  await page.goto("/settings");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const text = await (await (await pending).createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString());
  expect(JSON.parse(text).data.sites).toHaveLength(2);

  const freshContext = await browser.newContext();
  await mock(freshContext, () => ({ ok: true, status: 200, ms: 150 }));
  const fresh = await freshContext.newPage();
  await fresh.goto("/settings");
  await fresh.getByRole("button", { name: "Start empty" }).click();
  await fresh.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  const dialog = fresh.getByRole("dialog", { name: "Restore from backup?" });
  await expect(dialog.getByText("Watched sites")).toBeVisible();
  await dialog.getByRole("button", { name: "Replace data" }).click();
  await expect(fresh.locator("#workspace-data").getByRole("status").filter({ hasText: /^Workspace saved$/ })).toBeVisible();
  await fresh.getByRole("link", { name: "Project status" }).first().click();
  const restored = fresh.getByTestId("site-list");
  await expect(restored.getByText("Personal OS")).toBeVisible();
  await expect(restored.getByText("Client website")).toBeVisible();
  await expect(fresh.getByText("Not checked yet")).toHaveCount(0);
  await freshContext.close();

  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  await page.goto("/status");
  await expect(list.getByText("Personal OS")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(list.getByText("Personal OS")).toBeVisible();
  await expect(page.getByText("Offline: checks resume when you're back online")).toBeVisible();
});

test("fits a phone screen", async ({ page, context }) => {
  await mock(context, () => ({ ok: true, status: 200, ms: 90 }));
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "Try sample data");
  await expect(page.getByTestId("site-detail")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
