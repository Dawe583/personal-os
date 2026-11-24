import { expect, test, type Page } from "@playwright/test";

const today = new Date();
const key = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => key(new Date(today.getTime() - n * 86_400_000));

async function mockGithub(page: Page) {
  const days = Array.from({ length: 120 }, (_, i) => { const count = i < 3 ? 0 : (i * 7) % 5; return { date: daysAgo(119 - i), count, level: Math.min(4, count) }; });
  days[119] = { date: daysAgo(0), count: 4, level: 3 };
  days[118] = { date: daysAgo(1), count: 2, level: 2 };
  await page.route("**/api/github/contributions?**", (route) => route.fulfill({ json: { days } }));
  await page.route("https://api.github.com/**", (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get("q") ?? "";
    const item = (title: string, n: number, extra = {}) => ({ title, number: n, html_url: `https://github.com/octo/site/pull/${n}`, repository_url: "https://api.github.com/repos/octo/site", created_at: `${daysAgo(9)}T10:00:00Z`, updated_at: `${daysAgo(1)}T10:00:00Z`, comments: 2, ...extra });
    if (url.pathname === "/users/octo") return route.fulfill({ json: { login: "octo", name: "Octo Cat", avatar_url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", html_url: "https://github.com/octo", bio: "Builds things", public_repos: 2, followers: 42, following: 1 } });
    if (url.pathname === "/users/octo/repos") return route.fulfill({ json: [
      { full_name: "octo/site", html_url: "https://github.com/octo/site", description: "Personal site", language: "TypeScript", stargazers_count: 12, forks_count: 3, open_issues_count: 1, pushed_at: `${daysAgo(1)}T10:00:00Z` },
      { full_name: "octo/tool", html_url: "https://github.com/octo/tool", description: "CLI helper", language: "Go", stargazers_count: 0, forks_count: 0, open_issues_count: 0, pushed_at: `${daysAgo(30)}T10:00:00Z` },
    ] });
    if (q.includes("is:merged")) return route.fulfill({ json: { items: [item("Ship dark mode", 7, { pull_request: { merged_at: `${daysAgo(2)}T10:00:00Z` } })] } });
    if (q.includes("is:pr")) return route.fulfill({ json: { items: [item("Add contact form", 9), item("Try new layout", 10, { draft: true })] } });
    if (q.includes("is:issue")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
}

test("connects a GitHub account and shows PRs, contributions and repositories", async ({ page, context }) => {
  await mockGithub(page);
  await page.goto("/github");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/github");

  const connect = page.getByTestId("gh-connect");
  await connect.getByRole("textbox", { name: "GitHub username" }).fill("octo");
  await connect.getByRole("button", { name: "Connect" }).click();

  await expect(page.getByTestId("gh-profile")).toContainText("Octo Cat");
  const metrics = page.getByTestId("gh-metrics");
  await expect(metrics).toContainText("Open pull requests");
  await expect(metrics).toContainText("2");
  await expect(metrics.getByText("Longest", { exact: false })).toBeVisible();

  const items = page.getByTestId("gh-items");
  await expect(items).toContainText("Add contact form");
  await expect(items).toContainText("Draft");
  await items.getByRole("radio", { name: /Merged/ }).click();
  await expect(items).toContainText("Ship dark mode");

  const calendar = page.getByTestId("gh-calendar");
  await calendar.getByRole("button", { name: /^4 contributions on/ }).first().hover();
  await expect(page.getByTestId("gh-day")).toContainText("4 contributions on");

  const repos = page.getByTestId("gh-repos");
  await expect(repos).toContainText("site");
  await repos.getByRole("button", { name: /^Go/ }).click();
  await expect(repos).not.toContainText("Personal site");
  await expect(repos).toContainText("CLI helper");

  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  // Re-visit under the active service worker so the route is cached for offline.
  await page.goto("/github");
  await expect(page.getByTestId("gh-profile")).toContainText("Octo Cat");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("gh-profile")).toContainText("Octo Cat");
  await expect(page.getByTestId("gh-profile")).toContainText("Offline");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Change account" }).click();
  await expect(page.getByTestId("gh-connect")).toBeVisible();
});
