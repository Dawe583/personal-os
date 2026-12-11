import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Every static workspace route must be precached by the service worker, or
// cold-offline navigation to it answers with the 503 offline fallback.
// /portal/* is online-only by design and /meet/[slug] is a public page
// that fetches its host snapshot, so neither belongs in ROUTES.
const WORKSPACE_ROUTES = [
  "/",
  "/assets",
  "/assistant",
  "/assistant/client-reports",
  "/budget",
  "/calendar",
  "/capture",
  "/cashflow",
  "/clients",
  "/contracts",
  "/decision-lab",
  "/documents",
  "/expenses",
  "/expert",
  "/finance",
  "/github",
  "/goals",
  "/habits",
  "/health",
  "/health/correlations",
  "/health/import",
  "/inbox",
  "/invoices",
  "/jobs",
  "/journal",
  "/launches",
  "/learning",
  "/market-calendar",
  "/meet",
  "/money",
  "/monthly-close",
  "/notes",
  "/offers",
  "/omp",
  "/packages",
  "/people",
  "/pricing",
  "/projects",
  "/records",
  "/reviews",
  "/settings",
  "/snippets",
  "/status",
  "/subscriptions",
  "/tasks",
  "/taxes",
  "/time",
  "/trips",
];

function routes(): string[] {
  const source = readFileSync("public/sw.js", "utf8");
  const match = /const ROUTES = \[([\s\S]*?)\];/.exec(source);
  if (!match) throw new Error("public/sw.js has no ROUTES list");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
}

describe("service worker offline routes", () => {
  it("precaches every static workspace route, including Packages and client reports", () => {
    const cached = routes();
    expect(new Set(cached).size).toBe(cached.length);
    for (const route of WORKSPACE_ROUTES) expect(cached).toContain(route);
  });

  it("keeps online-only and dynamic pages out of the offline cache", () => {
    const cached = routes();
    for (const route of ["/portal", "/portal/demo", "/meet/[slug]"]) {
      expect(cached).not.toContain(route);
    }
  });

  it("lists only absolute paths", () => {
    for (const route of routes()) {
      expect(route.startsWith("/")).toBe(true);
      expect(route === "/" || !route.endsWith("/")).toBe(true);
    }
  });
});
