import { expect, test } from "@playwright/test";

test("lists earnings for the watched tickers and the week's economic releases", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-11-24T08:00:00Z") });
  await context.route("**/api/market/quotes?*", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  let asked = "";
  await context.route("**/api/market/calendar?*", (route) => {
    asked = new URL(route.request().url()).searchParams.get("symbols") ?? "";
    return route.fulfill({ json: { asOf: "2026-11-24T08:00:00Z", errors: [{ id: "economic:2026-11-27", code: "timeout", message: "" }], events: [
      { id: "economic:2026-11-24:0", kind: "economic", date: "2026-11-24", at: "2026-11-24T13:30:00Z", title: "Initial Jobless Claims", country: "United States", consensus: "220K", previous: "215K" },
      { id: "earnings:NVDA:2026-11-25", kind: "earnings", date: "2026-11-25", symbol: "NVDA", timing: "afterClose", amount: "$1.02" },
      { id: "dividendPayment:MSFT:2026-12-10", kind: "dividendPayment", date: "2026-12-10", symbol: "MSFT", amount: "$0.98" },
    ] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/market-calendar");

  const companies = page.getByTestId("mcal-companies");
  await expect(companies).toContainText("NVDA");
  await expect(companies).toContainText("after the close");
  await expect(companies).toContainText("EPS forecast $1.02");
  await expect(companies).toContainText("Dividend paid");
  await expect(page.getByTestId("mcal-economy")).toContainText("Initial Jobless Claims");
  await expect(page.getByTestId("mcal-economy")).toContainText("Forecast 220K · Previous 215K");
  await expect(page.getByText("No answer yet for: 2026-11-27")).toBeVisible();
  expect(asked.split(",")).toEqual(expect.arrayContaining(["AAPL", "NVDA", "MSFT"]));
  expect(asked).not.toContain("SPX");
});
