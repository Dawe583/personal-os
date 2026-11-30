import { expect, test, type Page } from "@playwright/test";

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

/** A real receipt image drawn in the page, returned as PNG bytes. */
async function drawReceipt(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 420;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000";
    ctx.textAlign = "center";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("ALBERT CESKA REPUBLIKA", 400, 70);
    ctx.font = "32px sans-serif";
    ctx.fillText("ICO: 25788001", 400, 130);
    ctx.fillText("12.11.2026", 400, 180);
    ctx.fillText("DPH 21%      210,00", 400, 250);
    ctx.font = "bold 44px sans-serif";
    ctx.fillText("CELKEM 1210,00 Kc", 400, 330);
    return canvas.toDataURL("image/png");
  });
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

test("capture offers a receipt drop zone", async ({ page }) => {
  await openEmpty(page, "/capture");
  const zone = page.getByTestId("receipt-zone");
  await expect(zone.getByRole("button", { name: /Receipt/ })).toBeVisible();
  await expect(zone.getByText("on your device")).toBeVisible();
});

test("scans a receipt photo on-device and prefills the expense dialog", async ({ page }) => {
  test.setTimeout(120_000);
  await openEmpty(page, "/capture");
  const png = await drawReceipt(page);
  await page.getByTestId("receipt-zone").locator("input[type=file]").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: png });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 90_000 });
  await expect(dialog.getByRole("textbox", { name: "IČO" })).toHaveValue("25788001");
  await expect(dialog.getByRole("textbox", { name: /Total/ })).toHaveValue(/1210/);
  await expect(dialog.getByRole("textbox", { name: /VAT/ })).toHaveValue(/210/);
  await expect(dialog.getByText("receipt.webp")).toBeVisible();
});

test("the share target accepts a receipt file and lands it in /capture", async ({ page }) => {
  await openEmpty(page, "/capture");
  await waitForServiceWorker(page);
  const result = await page.evaluate(async () => {
    const form = new FormData();
    form.set("files", new File([new Uint8Array([137, 80, 78, 71])], "shared.png", { type: "image/png" }));
    const res = await fetch("/share", { method: "POST", body: form, redirect: "manual" });
    const cached = await (await caches.open("pos-share")).match("/__shared-receipt");
    return { status: res.status, type: res.type, cached: !!cached, name: cached?.headers.get("x-receipt-name") };
  });
  expect(result.type).toBe("opaqueredirect");
  expect(result.cached).toBe(true);
  expect(decodeURIComponent(result.name ?? "")).toBe("shared.png");
});

test("a text share keeps the classic capture link behaviour", async ({ page }) => {
  await openEmpty(page, "/capture");
  await waitForServiceWorker(page);
  const result = await page.evaluate(async () => {
    const form = new FormData();
    form.set("text", "Call Anna tomorrow");
    const res = await fetch("/share", { method: "POST", body: form });
    return { status: res.status, url: res.url };
  });
  expect(result.status).toBe(200);
  expect(result.url).toContain("/capture");
  expect(result.url).toContain("Call+Anna");
});
