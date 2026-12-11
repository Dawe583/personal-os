import { expect, test, type Page } from "@playwright/test";
import { fillDate, fillTime } from "./date";

const scenarios = [
  {
    locale: "en-GB",
    viewport: { width: 1440, height: 900 },
    empty: "Start empty",
    add: "New meeting",
    edit: "Edit meeting",
    title: "Title",
    date: "Date",
    time: "Time",
    save: "Save meeting",
    saved: "Meeting saved",
    ambiguous: "This local time occurs twice because the clocks go back. Choose which occurrence.",
    first: "First occurrence · UTC+02:00",
    second: "Second occurrence · UTC+01:00",
    choice: 0,
    instant: "2027-10-31T00:30:00.000Z",
    keyboard: false,
  },
  {
    locale: "cs-CZ",
    viewport: { width: 390, height: 844 },
    empty: "Začít s prázdným prostorem",
    add: "Nová schůzka",
    edit: "Upravit schůzku",
    title: "Název",
    date: "Datum",
    time: "Čas",
    save: "Uložit schůzku",
    saved: "Schůzka uložena",
    ambiguous: "Tento místní čas při návratu hodin nastává dvakrát. Vyberte výskyt.",
    first: "První výskyt · UTC+02:00",
    second: "Druhý výskyt · UTC+01:00",
    choice: 1,
    instant: "2027-10-31T01:30:00.000Z",
    keyboard: true,
  },
] as const;

async function storedMeetings(page: Page) {
  return page.evaluate(() => new Promise<Array<{ title: string; startsAt: string }>>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const database = request.result;
      const get = database.transaction("keyval", "readonly").objectStore("keyval").get("personal-os:meetings:v1");
      get.onsuccess = () => { database.close(); resolve(get.result); };
      get.onerror = () => { database.close(); reject(get.error); };
    };
    request.onerror = () => reject(request.error);
  }));
}

for (const scenario of scenarios) {
  test(`chooses and preserves the ${scenario.choice === 0 ? "first" : "second"} Prague autumn occurrence (${scenario.locale}, ${scenario.viewport.width}px)`, async ({ browser }) => {
    const context = await browser.newContext({ locale: scenario.locale, timezoneId: "Europe/Prague", viewport: scenario.viewport });
    const page = await context.newPage();
    try {
      await page.goto("/meet");
      await page.getByRole("button", { name: scenario.empty, exact: true }).click();
      await page.getByRole("button", { name: scenario.add, exact: true }).first().click();
      const dialog = page.getByRole("dialog", { name: scenario.add, exact: true });
      await dialog.getByLabel(scenario.title).fill("Synthetic repeated-hour meeting");
      await fillDate(dialog.getByRole("group", { name: scenario.date }), "2027-10-31");
      await fillTime(dialog.getByRole("group", { name: scenario.time }), "02:30");

      const occurrences = dialog.getByRole("group", { name: scenario.ambiguous });
      const first = occurrences.getByRole("radio", { name: scenario.first });
      const second = occurrences.getByRole("radio", { name: scenario.second });
      await expect(first).toBeVisible();
      await expect(second).toBeVisible();
      await expect(dialog.getByRole("button", { name: scenario.save })).toBeDisabled();
      if (scenario.keyboard) {
        await first.focus();
        await page.keyboard.press("ArrowRight");
        await expect(second).toBeChecked();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      } else {
        await first.check();
      }
      await expect(dialog.getByRole("button", { name: scenario.save })).toBeEnabled();
      await dialog.getByRole("button", { name: scenario.save }).click();
      await expect(page.getByText(scenario.saved, { exact: true })).toBeVisible();
      await expect.poll(() => storedMeetings(page)).toHaveLength(1);
      expect((await storedMeetings(page))[0].startsAt).toBe(scenario.instant);

      await page.getByRole("button", { name: scenario.edit, exact: true }).click();
      const edit = page.getByRole("dialog", { name: scenario.edit, exact: true });
      await expect(edit.getByRole("radio", { name: scenario.choice === 0 ? scenario.first : scenario.second })).toBeChecked();
      await edit.getByRole("button", { name: scenario.save }).click();
      await expect.poll(() => storedMeetings(page)).toHaveLength(1);
      expect((await storedMeetings(page))[0].startsAt).toBe(scenario.instant);
    } finally {
      await context.close();
    }
  });
}

test("uses one instant without an occurrence choice for ordinary local time", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-GB", timezoneId: "Europe/Prague", viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.goto("/meet");
    await page.getByRole("button", { name: "Start empty", exact: true }).click();
    await page.getByRole("button", { name: "New meeting", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "New meeting", exact: true });
    await dialog.getByLabel("Title").fill("Synthetic ordinary meeting");
    await fillDate(dialog.getByRole("group", { name: "Date" }), "2027-11-01");
    await fillTime(dialog.getByRole("group", { name: "Time" }), "02:30");
    await expect(dialog.getByRole("group", { name: /occurs twice/ })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Save meeting" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Save meeting" }).click();
    await expect(page.getByText("Meeting saved", { exact: true })).toBeVisible();
    await expect.poll(() => storedMeetings(page)).toHaveLength(1);
    expect((await storedMeetings(page))[0].startsAt).toBe("2027-11-01T01:30:00.000Z");
  } finally {
    await context.close();
  }
});
