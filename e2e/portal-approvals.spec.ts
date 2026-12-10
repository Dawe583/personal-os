import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const row = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

test.describe("overdue in-app review reminders", () => {
  test.use({ timezoneId: "America/Los_Angeles", viewport: { width: 390, height: 844 } });

  test("rolls over at midnight UTC, links to a deliverable and clears resolved reminders", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-25T23:59:30Z") });
    const portalRequests: string[] = [];
    page.on("request", (event) => {
      if (event.url().startsWith("https://agency-portal.example/")) portalRequests.push(event.url());
    });
    await page.goto("/portal/demo");
    const overdue = page.getByRole("region", { name: /Overdue approvals/ });
    await expect(overdue.getByRole("link", { name: "Project brief" })).toHaveCount(1);
    await expect(overdue.getByRole("link", { name: "Launch artwork" })).toHaveCount(0);
    await page.clock.fastForward(60_000);
    await expect(overdue.getByRole("link", { name: "Launch artwork" })).toHaveCount(1);
    const link = overdue.getByRole("link", { name: "Project brief" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#portal-deliverable-brief$/);
    await expect(row(page, "Project brief")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    const brief = row(page, "Project brief");
    await brief.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(overdue.getByRole("link", { name: "Project brief" })).toHaveCount(1);
    await brief.getByRole("button", { name: "Confirm approval" }).click();
    await expect(overdue.getByRole("link", { name: "Project brief" })).toHaveCount(0);

    const artwork = row(page, "Launch artwork");
    await artwork.getByRole("button", { name: "Request changes" }).click();
    await artwork.getByRole("textbox", { name: "What should change?" }).fill("Clarify the label.");
    await artwork.getByRole("button", { name: "Send change request" }).click();
    await expect(overdue).toHaveCount(0);
    expect(portalRequests).toEqual([]);
  });
});

test("tries both decisions in the public demo without saving anything", async ({ page }) => {
  const portalRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("https://agency-portal.example/")) portalRequests.push(request.url());
  });
  await page.goto("/portal/demo");
  const brief = row(page, "Project brief");
  const artwork = row(page, "Launch artwork");
  await expect(brief.getByText("Awaiting approval")).toBeVisible();
  await expect(brief.getByText("Review by", { exact: false })).toBeVisible();
  await brief.getByRole("button", { name: "Approve", exact: true }).click();
  await brief.getByRole("button", { name: "Cancel" }).click();
  await expect(brief.getByText("Awaiting approval")).toBeVisible();
  await brief.getByRole("button", { name: "Approve", exact: true }).click();
  await brief.getByRole("button", { name: "Confirm approval" }).click();
  await expect(brief.getByText("Approved", { exact: true })).toBeVisible();

  await artwork.getByRole("button", { name: "Request changes" }).click();
  await expect(artwork.getByRole("button", { name: "Send change request" })).toBeDisabled();
  await artwork.getByRole("textbox", { name: "What should change?" }).fill("Use a lighter background.");
  await artwork.getByRole("button", { name: "Send change request" }).click();
  await expect(artwork.getByText("Changes requested")).toBeVisible();
  await expect(artwork.getByText("Use a lighter background.")).toBeVisible();
  await page.reload();
  await expect(brief.getByText("Awaiting approval")).toBeVisible();
  await expect(artwork.getByText("Awaiting approval")).toBeVisible();
  expect(portalRequests).toEqual([]);
});

const now = "2026-11-22T12:00:00Z";
const studio = {
  id: "studio", name: "Test Studio", slug: "approval-studio", brand_color: "#405bdc",
  project_title: "Website relaunch", status: "on_track", summary: "", updated_at: now,
};
const press = { ...studio, id: "press", name: "Test Press", slug: "approval-press", project_title: "Book launch" };
const deliverables = [
  { id: "proof", title: "Homepage proof" },
  { id: "mockups", title: "Mobile mockups" },
  { id: "copy", title: "Homepage copy" },
];

test("only a designated client can decide and the agency sees both outcomes", async ({ browser, baseURL }) => {
  const accounts = {
    reviewer: { client: studio, canReview: true },
    agency: { client: studio, canReview: false },
    other: { client: press, canReview: true },
  };
  const writes: { client_id: string; deliverable_id: string; decision: string; feedback: string }[] = [];
  const contexts: Page[] = [];

  async function signIn(account: keyof typeof accounts) {
    const page = await browser.newPage({ baseURL, serviceWorkers: "block" });
    contexts.push(page);
    await page.clock.setFixedTime(new Date("2026-11-26T00:01:00Z"));
    const { client, canReview } = accounts[account];
    const email = `${account}@example.test`;
    const jwt = [JSON.stringify({ alg: "HS256", typ: "JWT" }), JSON.stringify({ sub: account, aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 }), "fixture"]
      .map((part) => Buffer.from(part).toString("base64url")).join(".");
    await page.context().route("https://agency-portal.example/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/auth/v1/otp") {
        expect(req.postDataJSON()).toMatchObject({ email, create_user: false });
        return route.fulfill({ headers, json: {} });
      }
      if (url.pathname === "/auth/v1/verify") {
        expect(req.postDataJSON()).toMatchObject({ email, token: "123456" });
        return route.fulfill({ headers, json: {
          access_token: jwt, refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer", user: { id: account, aud: "authenticated", email },
        } });
      }
      expect(req.headers().authorization).toBe(`Bearer ${jwt}`);
      const items = client.id === studio.id ? deliverables : [{ id: "book", title: "Book cover" }];
      if (url.pathname === "/rest/v1/portal_clients") {
        return route.fulfill({ headers, json: url.searchParams.get("slug") === `eq.${client.slug}` ? [client] : [] });
      }
      if (req.method() === "GET") expect(url.searchParams.get("client_id")).toBe(`eq.${client.id}`);
      switch (url.pathname) {
        case "/rest/v1/portal_deliverables":
          return route.fulfill({ headers, json: items.map((item) => ({ ...item, description: "", status: "delivered", due_on: null })) });
        case "/rest/v1/portal_files":
        case "/rest/v1/portal_weekly_reports":
          return route.fulfill({ headers, json: [] });
        case "/rest/v1/portal_approval_requests":
          return route.fulfill({ headers, json: items.filter((item) => item.id !== "copy").map((item) => ({ deliverable_id: item.id, review_by: "2026-11-25" })) });
        case "/rest/v1/portal_approval_reviewers":
          return route.fulfill({ headers, json: canReview ? [{ client_id: client.id }] : [] });
        case "/rest/v1/portal_approval_decisions":
          if (req.method() === "POST") {
            expect(account).toBe("reviewer");
            const write = req.postDataJSON();
            expect(write.client_id).toBe(client.id);
            writes.push(write);
            return route.fulfill({ status: 201, headers, json: { ...write, decided_at: now } });
          }
          return route.fulfill({ headers, json: writes.filter((write) => write.client_id === client.id).map((write) => ({ ...write, decided_at: now })) });
        default:
          throw new Error(`Unexpected approvals fixture request: ${url.pathname}`);
      }
    });
    await page.goto(`/portal/${client.slug}`);
    await expect(page.getByRole("heading", { name: "Sign in to your portal" })).toBeVisible();
    await page.getByRole("textbox", { name: "Email address" }).fill(email);
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByRole("textbox", { name: "Sign-in code" }).fill("123456");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    return page;
  }

  try {
    const reviewer = await signIn("reviewer");
    const agency = await signIn("agency");
    await expect(row(agency, "Homepage proof").getByText("Awaiting approval")).toBeVisible();
    await expect(agency.getByRole("region", { name: /Overdue approvals/ }).getByRole("link")).toHaveCount(2);
    await expect(agency.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
    await expect(agency.getByRole("button", { name: "Request changes" })).toHaveCount(0);
    await expect(row(reviewer, "Homepage copy").getByRole("button")).toHaveCount(0);
    const proof = row(reviewer, "Homepage proof");
    await proof.getByRole("button", { name: "Approve", exact: true }).click();
    expect(writes).toHaveLength(0);
    await proof.getByRole("button", { name: "Confirm approval" }).click();
    await expect(proof.getByText("Approved", { exact: true })).toBeVisible();
    const mockups = row(reviewer, "Mobile mockups");
    await mockups.getByRole("button", { name: "Request changes" }).click();
    await mockups.getByRole("textbox", { name: "What should change?" }).fill(" Increase the navigation contrast. ");
    await mockups.getByRole("button", { name: "Send change request" }).click();
    await expect(mockups.getByText("Changes requested")).toBeVisible();
    expect(writes).toEqual([
      { client_id: studio.id, deliverable_id: "proof", decision: "approved", feedback: "" },
      { client_id: studio.id, deliverable_id: "mockups", decision: "changes_requested", feedback: "Increase the navigation contrast." },
    ]);
    await agency.reload();
    await expect(row(agency, "Homepage proof").getByText("Approved", { exact: true })).toBeVisible();
    await expect(row(agency, "Mobile mockups").getByText("Increase the navigation contrast.")).toBeVisible();
    await expect(agency.getByRole("region", { name: /Overdue approvals/ })).toHaveCount(0);
    await expect(agency.getByRole("button", { name: "Request changes" })).toHaveCount(0);

    const other = await signIn("other");
    await expect(row(other, "Book cover").getByText("Awaiting approval")).toBeVisible();
    const otherOverdue = other.getByRole("region", { name: /Overdue approvals/ });
    await expect(otherOverdue.getByRole("link", { name: "Book cover" })).toBeVisible();
    await expect(otherOverdue.getByRole("link")).toHaveCount(1);
    await expect(other.getByText("Increase the navigation contrast.")).toHaveCount(0);
    await other.goto(`/portal/${studio.slug}`);
    await expect(other.getByRole("heading", { name: "Portal unavailable" })).toBeVisible();
    await expect(other.getByText("Increase the navigation contrast.")).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((page) => page.close()));
  }
});
