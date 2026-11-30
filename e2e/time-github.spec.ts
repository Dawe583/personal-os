import { expect, test, type Page } from "@playwright/test";

const iso = (d: Date) => d.toISOString();

async function mockGithub(page: Page) {
  await page.route("**/api/github/contributions?**", (route) => route.fulfill({ json: { days: [] } }));
  await page.route("https://api.github.com/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/users/octo") return route.fulfill({ json: { login: "octo", name: "Octo Cat", avatar_url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", html_url: "https://github.com/octo", public_repos: 1, followers: 0, following: 0 } });
    if (url.pathname === "/users/octo/repos") return route.fulfill({ json: [{ full_name: "octo/site", html_url: "https://github.com/octo/site", pushed_at: iso(new Date()) }] });
    if (url.pathname === "/users/octo/events") return route.fulfill({ json: [
      { type: "PushEvent", created_at: iso(new Date()), repo: { name: "octo/site" }, payload: { size: 3, commits: [{}, {}, {}] } },
      { type: "PullRequestEvent", created_at: iso(new Date()), repo: { name: "octo/site" }, payload: { action: "closed", pull_request: { merged: true, title: "Ship dark mode", html_url: "https://github.com/octo/site/pull/7" } } },
    ] });
    if (url.pathname === "/search/issues") return route.fulfill({ json: { items: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
}

test("suggests time entries from GitHub activity and logs one", async ({ page }) => {
  await mockGithub(page);
  await page.goto("/github");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/github");

  const connect = page.getByTestId("gh-connect");
  await connect.getByRole("textbox", { name: "GitHub username" }).fill("octo");
  await connect.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("gh-profile")).toContainText("Octo Cat");

  await page.goto("/time");
  const card = page.getByTestId("time-github");
  await expect(card).toContainText("octo/site");
  await expect(card).toContainText("3 commits · 1 PR");
  await expect(card).toContainText("Ship dark mode");

  await card.getByRole("textbox", { name: "Minutes" }).fill("60");
  await card.getByRole("button", { name: "Log", exact: true }).click();
  await expect(card).toContainText("Nothing new to log from GitHub");
  await expect(page.getByTestId("time-view")).toContainText("GitHub: octo/site — Ship dark mode");
});

test("shows a helpful empty state when GitHub is not configured", async ({ page }) => {
  await page.goto("/time");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/time");
  const card = page.getByTestId("time-github");
  await expect(card).toContainText("Connect GitHub to get suggested entries");
  await expect(card.getByRole("button", { name: "Connect GitHub" })).toBeVisible();
});
