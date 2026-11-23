import { expect, test } from "@playwright/test";
import { fillDate } from "./date";

test("adds a contact, reminds when it's time to reach out, logs touches and keeps them after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/people");

  const contacts = page.getByTestId("people-contacts");
  await contacts.getByRole("button", { name: "Add contact" }).click();
  await contacts.getByLabel("Name").fill("Eva Dvorak");
  await contacts.getByRole("combobox", { name: "Reach out" }).selectOption({ label: "Every week" });
  await contacts.getByRole("button", { name: "Add", exact: true }).click();
  const reach = page.getByTestId("people-reach");
  await expect(reach).toContainText("You're in touch with everyone");

  const detail = page.getByTestId("people-detail");
  await expect(detail.getByRole("heading", { name: "Eva Dvorak" })).toBeVisible();
  await fillDate(detail.getByLabel("Birthday"), "1994-11-24");
  await expect(page.getByTestId("people-birthdays")).toContainText("turns 32");
  // A call ten days ago makes her three days overdue on a weekly cadence.
  await fillDate(detail.getByLabel("When"), "2026-11-14");
  await detail.getByLabel("Note (optional)").fill("Talked about the trip");
  await detail.getByRole("button", { name: "Log", exact: true }).click();
  await expect(reach).toContainText("3 days overdue");
  await expect(page.getByTestId("people-overview")).toContainText("Birthday today");

  await reach.getByRole("button", { name: "Log Message with Eva Dvorak" }).click();
  await expect(reach).toContainText("You're in touch with everyone");
  const timeline = detail.getByTestId("people-timeline");
  await expect(timeline.getByRole("listitem")).toHaveCount(2);
  await expect(timeline).toContainText("Talked about the trip");

  await contacts.getByLabel("Search people").fill("zzz");
  await expect(contacts).toContainText("Nobody matches");

  await page.reload();
  await expect(page.getByTestId("people-detail").getByTestId("people-timeline").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByTestId("people-reach")).toContainText("You're in touch with everyone");
});
