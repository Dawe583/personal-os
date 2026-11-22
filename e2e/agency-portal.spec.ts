import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("opens a branded demo and downloads its sample file without loading Personal OS", async ({ page }) => {
  await page.goto("/portal/demo");
  await expect(page.getByRole("link", { name: "Northstar Studio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Website relaunch" })).toBeVisible();
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  await expect(page.getByText("On track", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Homepage build" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Weekly reports" })).toBeVisible();
  await expect(page.getByText(/Approved the homepage layouts/)).toBeVisible();
  await page.getByText("Scope and launch goals agreed").click();
  await expect(page.getByText(/Finalized project scope/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start empty" })).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download Sample project brief.txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Sample project brief.txt");
  expect(await download.failure()).toBeNull();
});

const actor = "10000000-0000-4000-8000-000000000001";
const client = {
  id: "20000000-0000-4000-8000-000000000001", slug: "test-studio", name: "Test Studio", brand_color: "#536ecb",
  project_title: "Test Studio relaunch", status: "on_track", summary: "Building the approved design.", updated_at: "2026-11-18T12:00:00Z",
};
const file = { id: "30000000-0000-4000-8000-000000000001", filename: "Studio proof.txt", object_key: client.id + "/30000000-0000-4000-8000-000000000001" };

test("signs in with an email code, downloads an assigned file, and hides unavailable clients", async ({ page, context }) => {
  const jwt = [JSON.stringify({ alg: "HS256", typ: "JWT" }), JSON.stringify({ sub: actor, aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 }), "fixture"]
    .map((part) => Buffer.from(part).toString("base64url")).join(".");
  let fileRequests = 0;
  let listRequests = 0;
  await context.route("https://agency-portal.example/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/otp") {
      expect(req.postDataJSON()).toMatchObject({ email: "studio@example.test", create_user: false });
      return route.fulfill({ headers, json: {} });
    }
    if (url.pathname === "/auth/v1/verify") {
      expect(req.postDataJSON()).toMatchObject({ email: "studio@example.test", token: "123456", type: "email" });
      return route.fulfill({ headers, json: {
        access_token: jwt, refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer",
        user: { id: actor, aud: "authenticated", email: "studio@example.test" },
      } });
    }
    expect(req.headers().authorization).toBe(`Bearer ${jwt}`);
    switch (url.pathname) {
      case "/rest/v1/portal_clients": {
        const slug = url.searchParams.get("slug");
        listRequests++;
        return route.fulfill({ headers, json: !slug || slug === "eq.test-studio" ? [client] : [] });
      }
      case "/rest/v1/portal_deliverables":
        expect(url.searchParams.get("client_id")).toBe(`eq.${client.id}`);
        return route.fulfill({ headers, json: [{ id: "proof", title: "Homepage proof", description: "Desktop and mobile designs", status: "delivered", due_on: null }] });
      case "/rest/v1/portal_files":
        expect(url.searchParams.get("client_id")).toBe(`eq.${client.id}`);
        return route.fulfill({ headers, json: [file] });
      case "/rest/v1/portal_weekly_reports":
        expect(url.searchParams.get("client_id")).toBe(`eq.${client.id}`);
        return route.fulfill({ headers, json: [{ id: "report", week_of: "2026-11-16", title: "Studio update", body: "Homepage proof is ready." }] });
      case "/rest/v1/portal_approval_requests":
      case "/rest/v1/portal_approval_decisions":
      case "/rest/v1/portal_approval_reviewers":
        return route.fulfill({ headers, json: [] });
      case `/storage/v1/object/agency-portal/${file.object_key}`:
        fileRequests++;
        return route.fulfill({ headers, contentType: "text/plain", body: "Private fixture proof" });
      case "/auth/v1/logout":
        return route.fulfill({ status: 204, headers });
      default:
        throw new Error(`Unexpected portal fixture request: ${url.pathname}`);
    }
  });

  await page.goto("/portal");
  await expect(page.getByRole("heading", { name: "Sign in to your portal" })).toBeVisible();
  expect(listRequests).toBe(0);
  await page.getByRole("textbox", { name: "Email address" }).fill("studio@example.test");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByRole("textbox", { name: "Sign-in code" }).fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: /Test Studio relaunch/ }).click();
  await expect(page.getByRole("heading", { name: "Test Studio relaunch" })).toBeVisible();
  await expect(page.getByText("Building the approved design.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Homepage proof" })).toBeVisible();
  await expect(page.getByText("Homepage proof is ready.")).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download Studio proof.txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Studio proof.txt");
  expect(await download.failure()).toBeNull();
  expect(fileRequests).toBe(1);

  await page.goto("/portal/test-publisher");
  await expect(page.getByRole("heading", { name: "Portal unavailable" })).toBeVisible();
  await expect(page.getByText("Studio update")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download Studio proof.txt" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to your portal" })).toBeVisible();
  const queriesAtSignOut = listRequests;
  await page.goto("/portal/test-studio");
  await expect(page.getByRole("heading", { name: "Sign in to your portal" })).toBeVisible();
  expect(listRequests).toBe(queriesAtSignOut);
});
