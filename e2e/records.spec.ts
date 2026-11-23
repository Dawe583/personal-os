import { expect, test, type Page } from "@playwright/test";

const readPaperwork = (page: Page) => page.evaluate(() => new Promise<unknown>((resolve) => {
  const request = indexedDB.open("keyval-store");
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction("keyval", "readonly");
    const read = tx.objectStore("keyval").get("personal-os:paperwork:v1");
    read.onsuccess = () => resolve(read.result);
    tx.oncomplete = () => db.close();
  };
}));

test("records module: profile, packet and submission persist and legacy writes cannot erase them", async ({ page }) => {
  await page.goto("/records");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("heading", { name: "Official records", exact: true })).toBeVisible();
  await expect(page.getByTestId("records-profile")).toBeVisible();

  // Profile: fill the business ID; it commits on blur.
  await page.getByLabel("Business ID (IČO)").fill("12345678");
  await page.getByLabel("Business ID (IČO)").blur();
  await expect.poll(async () => ((await readPaperwork(page)) as { businessId?: string }[])?.[0]?.businessId).toBe("12345678");

  // A first household row persists what is typed into it.
  await page.getByRole("button", { name: "Add member" }).click();
  await page.getByLabel("Name").fill("Elena");
  await page.getByLabel("Name").blur();
  await page.getByLabel("Relation").fill("Spouse");
  await page.getByLabel("Relation").blur();
  await expect.poll(async () => ((await readPaperwork(page)) as { household?: { name: string; relation: string }[] }[])?.[0]?.household?.[0]).toEqual({ name: "Elena", relation: "Spouse" });

  // At the 50-member limit a rejected addition writes nothing. The profile loads from the
  // workspace record, so the fixture is written there (side-domain keys only merge into a
  // workspace that lacks the field).
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result as { paperwork?: { kind: string; household?: unknown[] }[] };
        const profile = workspace.paperwork?.find((i) => i.kind === "profile");
        if (profile) profile.household = Array.from({ length: 50 }, (_, i) => ({ name: `M${i}`, relation: "x" }));
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  const readWorkspace = (page: Page) => page.evaluate(() => new Promise<{ stamp?: string; members?: number }>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result as { stamp?: string; paperwork?: { kind: string; household?: unknown[] }[] };
        resolve({ stamp: workspace?.stamp, members: workspace?.paperwork?.find((i) => i.kind === "profile")?.household?.length });
      };
      tx.oncomplete = () => db.close();
    };
  }));
  await page.reload();
  const before = await readWorkspace(page);
  expect(before.members).toBe(50);
  await page.getByRole("button", { name: "Add member" }).click();
  // The save debounce is 250ms — wait past it so a wrongly persisted 51st member could not hide.
  await page.waitForTimeout(1_500);
  expect(await readWorkspace(page)).toEqual(before);

  // Packet from a template.
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Packets", { exact: true }).click();
  await page.getByRole("button", { name: "New packet" }).click();
  await page.getByLabel("Packet name").fill("Mortgage — ČSOB");
  await page.getByRole("button", { name: "Create packet" }).click();
  await expect(page.getByText("Mortgage — ČSOB")).toBeVisible();
  await expect.poll(async () => ((await readPaperwork(page)) as { kind: string; items?: unknown[] }[])?.find((i) => i.kind === "packet")?.items?.length).toBeGreaterThan(0);

  // Submission.
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Submissions", { exact: true }).click();
  await page.getByRole("button", { name: "New submission" }).click();
  await page.getByLabel("What was filed").fill("Žádost o dotaci");
  await page.getByLabel("Authority or bank").fill("Finanční úřad");
  await page.getByRole("button", { name: "Log submission" }).click();
  await expect(page.getByText("Žádost o dotaci")).toBeVisible();
  await expect.poll(async () => ((await readPaperwork(page)) as { kind: string }[])?.filter((i) => i.kind === "submission").length).toBe(1);

  // A legacy client rewrites the workspace without `paperwork` — the side domain must survive.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.paperwork;
        workspace.stamp = "legacy-records-write";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Submissions", { exact: true }).click();
  await expect(page.getByText("Žádost o dotaci")).toBeVisible();
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Packets", { exact: true }).click();
  await expect(page.getByText("Mortgage — ČSOB")).toBeVisible();
});

test("records page reloads offline and fits a phone", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/records");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByTestId("records-profile")).toBeVisible();
  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Official records", exact: true })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Submissions", { exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // An expanded packet's proof actions must wrap, not overflow the phone.
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("Packets", { exact: true }).click();
  await page.getByRole("button", { name: "New packet" }).click();
  await page.getByLabel("Packet name").fill("Hypotéka");
  await page.getByRole("button", { name: "Create packet" }).click();
  await page.getByRole("button", { name: "Open packet" }).click();
  await expect(page.getByRole("button", { name: "Create in Documents" }).first()).toBeVisible();
  await page.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
