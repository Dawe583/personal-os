import { expect, test } from "@playwright/test";

test("closed-app reminder settings stay on the device and show setup status", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start empty" }).click();
  const card = page.locator("#reminders");
  await expect(card.getByRole("heading", { name: "Reminders when the app is closed" })).toBeVisible();
  await expect(card.getByTestId("push-badge")).toHaveText("Off");
  await expect(card.getByRole("switch", { name: "Push reminders when the app is closed" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Send test push" })).toBeDisabled();

  const status = card.getByRole("list", { name: "Setup status" });
  await expect(status.getByRole("listitem").filter({ hasText: "NEXT_PUBLIC_WEB_PUSH_VAPID_KEY" })).toContainText("Missing");
  await expect(status.getByRole("listitem").filter({ hasText: "Server VAPID key pair" })).toContainText("Missing");

  await expect(card.getByTestId("push-preview")).toHaveText("Open Personal OS to check today's plan.");
  await card.getByRole("radio", { name: "Counts" }).click();
  await expect(card.getByTestId("push-preview")).toHaveText("Today: 0 tasks, 0 habits, 0 meetings.");
  await expect(card.getByText("Never titles, amounts, health data or tokens.", { exact: false })).toBeVisible();

  await card.getByRole("switch", { name: "Quiet hours" }).click();
  await expect(card.getByLabel("Quiet from").first()).toBeVisible();
  await page.reload();
  await expect(card.getByRole("switch", { name: "Quiet hours" })).toHaveAttribute("aria-checked", "true");
  await expect(card.getByRole("radio", { name: "Counts" })).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("personal-os:web-push-prefs:v1")!)))
    .toEqual({ quietStart: "22:00", quietEnd: "07:00", privatePayload: false });
});

test("push status, test and dispatch endpoints expose no configuration and refuse strangers", async ({ request }) => {
  const status = await request.get("/api/web-push");
  expect(status.ok()).toBe(true);
  const body = await status.json();
  expect(Object.values(body).every((value) => typeof value === "boolean")).toBe(true);
  expect(body).toEqual({ publicKey: false, vapid: false, database: false, pilot: false, scheduler: false });
  expect((await request.post("/api/web-push/test", { data: { endpoint: "https://fcm.googleapis.com/x" } })).status()).toBe(404);
  expect((await request.patch("/api/web-push", { data: {} })).status()).toBe(404);
  expect((await request.post("/api/web-push/dispatch")).status()).toBe(403);
});
