import { expect, test as base, type Page, type Route } from "@playwright/test";
import { createBackup } from "../src/lib/backup";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";
import { fillDate } from "./date";

const test = base.extend<{ newPortalPage: (handler: (route: Route) => Promise<void>) => Promise<Page> }>({
  newPortalPage: async ({ browser, baseURL }, runTest) => {
    const pages: Page[] = [];
    await runTest(async (handler) => {
      const page = await browser.newPage({ baseURL, serviceWorkers: "block" });
      pages.push(page);
      await page.context().route("https://agency-portal.example/**", handler);
      return page;
    });
    await Promise.all(pages.map((page) => page.close()));
  },
});
test.use({ serviceWorkers: "block" });

const week = "2026-11-16";
const now = "2026-11-18T12:00:00Z";
const studio = {
  id: "20000000-0000-4000-8000-000000000001", slug: "report-studio", name: "Test Studio", brand_color: "#536ecb",
  project_title: "Website relaunch", status: "on_track", summary: "", updated_at: now,
};
const publisher = { ...studio, id: "20000000-0000-4000-8000-000000000002", slug: "report-publisher", name: "Test Publisher", project_title: "Book launch" };
const accounts = {
  "operator@example.test": { id: "10000000-0000-4000-8000-000000000001", client: studio },
  "studio@example.test": { id: "10000000-0000-4000-8000-000000000002", client: studio },
  "publisher@example.test": { id: "10000000-0000-4000-8000-000000000003", client: publisher },
};
type Email = keyof typeof accounts;
const jwt = (email: Email, expiresAt: number) => [JSON.stringify({ alg: "HS256", typ: "JWT" }), JSON.stringify({
  sub: accounts[email].id, aud: "authenticated", exp: expiresAt,
}), "fixture"].map((value) => Buffer.from(value).toString("base64url")).join(".");

async function signIn(page: Page, email: Email) {
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByRole("textbox", { name: "Sign-in code" }).fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("generates only from chosen sources, then publishes the edited report to one client", async ({ page, context, newPortalPage }) => {
  const uploads: { client_id: string; week_of: string; title: string; body: string }[] = [];
  const modelRequests: unknown[] = [];
  const clients = Object.keys(accounts) as Email[];
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const tokens = Object.fromEntries(clients.map((email) => [jwt(email, expiresAt), email]));
  async function portalFixture(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/otp") {
      expect(request.postDataJSON()).toMatchObject({ create_user: false });
      return route.fulfill({ headers, json: {} });
    }
    if (url.pathname === "/auth/v1/verify") {
      const { email, token } = request.postDataJSON() as { email: Email; token: string };
      expect(token).toBe("123456");
      return route.fulfill({ headers, json: {
        access_token: jwt(email, expiresAt), refresh_token: "report-fixture", expires_in: 3600, token_type: "bearer",
        user: { id: accounts[email].id, aud: "authenticated", email },
      } });
    }
    const email = tokens[request.headers().authorization?.replace(/^Bearer /, "")];
    expect(email).toBeDefined();
    const { client } = accounts[email];
    switch (url.pathname) {
      case "/rest/v1/portal_report_publishers":
        return route.fulfill({ headers, json: email === "operator@example.test" ? [{ client_id: studio.id }] : [] });
      case "/rest/v1/portal_clients": {
        const slug = url.searchParams.get("slug");
        const id = url.searchParams.get("id");
        if (id) expect(id).toBe(`in.(${studio.id})`);
        return route.fulfill({ headers, json: !slug || slug === `eq.${client.slug}` ? [client] : [] });
      }
      case "/rest/v1/portal_deliverables":
      case "/rest/v1/portal_files":
      case "/rest/v1/portal_approval_requests":
      case "/rest/v1/portal_approval_decisions":
      case "/rest/v1/portal_approval_reviewers":
        return route.fulfill({ headers, json: [] });
      case "/rest/v1/portal_weekly_reports":
        if (request.method() === "POST") {
          expect(email).toBe("operator@example.test");
          uploads.push(request.postDataJSON());
          return route.fulfill({ status: 201, headers });
        }
        expect(url.searchParams.get("client_id")).toBe(`eq.${client.id}`);
        return route.fulfill({ headers, json: uploads.filter((report) => report.client_id === client.id).map((report, index) => ({ ...report, id: String(index) })) });
      default:
        throw new Error(`Unexpected report fixture request: ${url.pathname}`);
    }
  }
  await context.route("https://agency-portal.example/**", portalFixture);
  await page.route("**/api/assistant", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    modelRequests.push(route.request().postDataJSON());
    return route.fulfill({ json: { report: { title: "AI draft", body: "The prototype is done." } } });
  });

  const note = (id: string, title: string, body: string) => ({ id, title, body, tags: [], createdAt: now, updatedAt: now });
  const backup = createBackup({
    ...emptyData({ ...DEFAULT_SETTINGS, locale: "en" }),
    projects: [{ id: "web", name: "Website relaunch", color: "#245cbf", createdAt: now }, { id: "book", name: "Book project", color: "#245cbf", createdAt: now }],
    tasks: [
      { id: "prototype", title: "Complete prototype", note: "Internal task note", status: "done", priority: 0, projectId: "web", createdAt: now, order: 0 },
      { id: "budget", title: "Internal budget", status: "todo", priority: 0, projectId: "web", createdAt: now, order: 1 },
      { id: "book-proof", title: "Book proofs", status: "todo", priority: 0, projectId: "book", createdAt: now, order: 0 },
    ],
    notes: [note("design", "Design feedback", "The client approved the layout."), note("internal", "Internal notes", "Confidential staffing plans.")],
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "reports-fixture.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole("dialog", { name: "Restore from backup?" }).getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  await page.goto("/assistant");
  await page.getByRole("link", { name: "Client reports" }).click();
  await signIn(page, "operator@example.test");

  await page.getByLabel("Workspace project").selectOption("web");
  await expect(page.getByRole("checkbox", { name: "Book proofs" })).toHaveCount(0);
  await expect(page.getByRole("option", { name: /Test Publisher/ })).toHaveCount(0);
  await page.getByLabel("Client portal").selectOption(studio.id);
  await fillDate(page.getByLabel("Week starting Monday"), week);
  await page.getByRole("checkbox", { name: "Complete prototype" }).check();
  await page.getByRole("checkbox", { name: "Design feedback" }).check();
  await page.getByLabel("Cloud access token").fill("report-fixture-token");
  await page.getByRole("button", { name: "Generate report draft" }).click();
  await expect(page.getByRole("textbox", { name: "Report title" })).toHaveValue("AI draft");
  expect(modelRequests).toEqual([{
    mode: "client_report", locale: "en", project: "Website relaunch", weekOf: week,
    tasks: [{ title: "Complete prototype", status: "done" }], notes: [{ title: "Design feedback", body: "The client approved the layout." }],
  }]);
  expect(uploads).toHaveLength(0);

  const reader = await newPortalPage(portalFixture);
  await reader.goto(`/portal/${studio.slug}`);
  await signIn(reader, "studio@example.test");
  await expect(reader.getByText("No weekly reports have been published yet.")).toBeVisible();
  await page.getByRole("textbox", { name: "Report title" }).fill("Homepage design approved");
  await page.getByRole("textbox", { name: "Report text" }).fill("The layout is approved. Next: responsive implementation.");
  await page.getByRole("button", { name: "Publish to Test Studio" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Report published to Test Studio." })).toBeVisible();
  expect(uploads).toEqual([{
    client_id: studio.id, week_of: week, title: "Homepage design approved", body: "The layout is approved. Next: responsive implementation.",
  }]);
  await reader.reload();
  await expect(reader.getByText("Homepage design approved")).toBeVisible();
  await expect(reader.getByText("The layout is approved. Next: responsive implementation.")).toBeVisible();

  const unrelated = await newPortalPage(portalFixture);
  await unrelated.goto(`/portal/${publisher.slug}`);
  await signIn(unrelated, "publisher@example.test");
  await expect(unrelated.getByText("No weekly reports have been published yet.")).toBeVisible();
  await unrelated.goto(`/portal/${studio.slug}`);
  await expect(unrelated.getByRole("heading", { name: "Portal unavailable" })).toBeVisible();
  await expect(unrelated.getByText("Homepage design approved")).toHaveCount(0);
});
