import { expect, test } from "@playwright/test";

for (const width of [320, 390]) {
  test(`phone menu searches Czech names, filters spaces and keeps actions reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Skeuo", exact: true }).click();
    await page.getByRole("radio", { name: width === 320 ? "Dark" : "Light", exact: true }).click();
    await page.getByRole("radio", { name: "Čeština", exact: true }).click();
    const trigger = page.locator(".workspace-dock").getByRole("button", { name: "Více", exact: true });
    await trigger.click();
    const menu = page.getByRole("dialog", { name: "Více", exact: true });
    const search = menu.getByRole("textbox", { name: "Najít modul…", exact: true });
    await expect(search).not.toBeFocused();
    await expect(menu.getByRole("group", { name: "Filtrovat navigaci podle prostoru" })).toHaveCSS("scrollbar-width", "none");
    // A software keyboard can resize/pan only the visual viewport, not dvh.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { configurable: true, value: 380 });
      Object.defineProperty(viewport, "offsetTop", { configurable: true, value: 80 });
      viewport.dispatchEvent(new Event("resize"));
    });
    await expect(menu).toHaveCSS("bottom", "384px");
    const keyboardFooter = (await menu.getByRole("button", { name: "Upravit navigaci", exact: true }).boundingBox())!;
    expect(keyboardFooter.y).toBeGreaterThanOrEqual(80);
    expect(keyboardFooter.y + keyboardFooter.height).toBeLessThanOrEqual(460);
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Reflect.deleteProperty(viewport, "height");
      Reflect.deleteProperty(viewport, "offsetTop");
      viewport.dispatchEvent(new Event("resize"));
    });
    await page.evaluate(() => document.fonts.ready);
    const notes = menu.getByText("Poznámky", { exact: true });
    expect(await notes.evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; })).toBe(1);
    await search.focus();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await search.fill("predplatne");
    await expect(menu.getByRole("link", { name: "Předplatné", exact: true })).toBeVisible();
    await menu.getByRole("link", { name: "Předplatné", exact: true }).click();
    await expect(page).toHaveURL(/\/subscriptions$/);
    await expect(menu).toBeHidden();
    await trigger.click();
    await expect(search).toHaveValue("");
    const spaces = menu.getByRole("group", { name: "Filtrovat navigaci podle prostoru" });
    await spaces.getByRole("button", { name: "Trhy", exact: true }).click();
    await expect(menu.getByRole("link", { name: "Tržní kalendář", exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Deník", exact: true })).toHaveCount(0);
    await search.fill("no-such-module");
    await expect(menu.getByText("Žádný modul neodpovídá.", { exact: false })).toBeVisible();
    await menu.getByRole("button", { name: "Vymazat hledání modulů" }).click();
    await spaces.getByRole("button", { name: "Vše", exact: true }).click();
    const results = menu.getByTestId("mobile-nav-results");
    expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const footer = menu.getByRole("button", { name: "Upravit navigaci", exact: true });
    const before = (await footer.boundingBox())!;
    await results.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect((await footer.boundingBox())!.y).toBe(before.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await footer.click();
    const editor = page.getByRole("dialog", { name: "Upravit navigaci", exact: true });
    await expect(menu).toBeHidden();
    await expect(editor).toBeVisible();
    const dockNotes = editor.getByTestId("dock-preview").getByText("Poznámky", { exact: true });
    expect(await dockNotes.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth;
    })).toBe(true);
    const row = editor.getByTestId("nav-row-/tasks").first();
    await row.scrollIntoViewIfNeeded();
    for (const control of await row.locator("button, select").all()) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.goto("/settings");
    const settingsEntry = page.getByRole("button", { name: "Upravit navigaci", exact: true });
    await settingsEntry.click();
    await expect(editor).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settingsEntry).toBeFocused();
  });
}

test("landscape customization keeps full-size dock actions", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 390 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Customize navigation", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Customize navigation", exact: true });
  const removals = editor.getByTestId("dock-preview").locator("li > button:last-child");
  await expect(removals).toHaveCount(4);
  for (const control of await removals.all()) {
    const box = (await control.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("hidden results follow their customized space and do not report an empty match", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const trigger = page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true });
  await trigger.click();
  await page.getByRole("button", { name: "Customize navigation", exact: true }).click();
  const row = page.getByTestId("nav-row-/health");
  await row.getByRole("combobox").selectOption("markets");
  await row.getByRole("button", { name: "Hide Health", exact: true }).click();
  await page.keyboard.press("Escape");
  await trigger.click();
  const menu = page.getByRole("dialog", { name: "More", exact: true });
  await menu.getByRole("textbox", { name: "Find a module…", exact: true }).fill("Health");
  await menu.getByRole("button", { name: /^Hidden/ }).click();
  await expect(menu.getByRole("status")).toHaveText("Results: 1");
  await expect(menu.getByText("No matching modules.", { exact: false })).toHaveCount(0);
  const spaces = menu.getByRole("group", { name: "Filter navigation by space" });
  await spaces.getByRole("button", { name: "Markets", exact: true }).click();
  await expect(menu.getByRole("link", { name: "Health", exact: true })).toBeVisible();
  await spaces.getByRole("button", { name: "Work", exact: true }).click();
  await expect(menu.getByRole("link", { name: "Health", exact: true })).toHaveCount(0);
  await expect(menu.getByRole("status")).toHaveText("Results: 0");
});

test("a tiny keyboard viewport still allows opening a module result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "More", exact: true });
  await menu.getByRole("textbox", { name: "Find a module…", exact: true }).fill("Subscriptions");
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, value: 180 });
    Object.defineProperty(viewport, "offsetTop", { configurable: true, value: 60 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(menu).toHaveCSS("bottom", "604px");
  const body = menu.getByTestId("mobile-nav-results").locator("..");
  await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await menu.getByRole("group", { name: "Filter navigation by space" }).getByRole("button", { name: "All", exact: true }).click();
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
  const result = menu.getByRole("link", { name: "Subscriptions", exact: true });
  await result.scrollIntoViewIfNeeded();
  await expect(result).toBeInViewport();
  await result.click();
  await expect(page).toHaveURL(/\/subscriptions$/);
});

test("Spotlight customization returns focus to the original phone control", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const trigger = page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true });
  await trigger.focus();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search", exact: true });
  await palette.getByRole("combobox").fill("Customize navigation");
  await expect(palette.getByText("Customize navigation", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("dialog", { name: "Customize navigation", exact: true });
  await expect(editor).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("Spotlight over an existing editor restores its field without replacing the original entry point", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const trigger = page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true });
  await trigger.click();
  await page.getByRole("button", { name: "Customize navigation", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Customize navigation", exact: true });
  const field = editor.getByTestId("nav-row-/tasks").first().getByRole("combobox");
  await field.focus();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search", exact: true });
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(field).toBeFocused();
  await page.keyboard.press("ControlOrMeta+k");
  await palette.getByRole("combobox").fill("Customize navigation");
  await expect(palette.getByText("Customize navigation", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("rapid Escape closes only Spotlight during its entrance animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const trigger = page.locator(".workspace-dock").getByRole("button", { name: "More", exact: true });
  await trigger.click();
  await page.getByRole("button", { name: "Customize navigation", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Customize navigation", exact: true });
  await editor.evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))); });
  const field = editor.getByTestId("nav-row-/tasks").first().getByRole("combobox");
  for (let i = 0; i < 3; i++) {
    await field.focus();
    await expect(field).toBeFocused();
    // Send Escape as soon as Spotlight owns focus. A locator action could wait
    // past its entrance animation and miss the double-dismiss race.
    await page.evaluate(() => {
      document.body.dataset.rapidSpotlightFocus = "pending";
      const onFocus = (event: FocusEvent) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || !input.closest(".spotlight-in")) return;
        document.removeEventListener("focusin", onFocus, true);
        document.body.dataset.rapidSpotlightFocus = document.activeElement === input ? "owned" : "missing";
        queueMicrotask(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
      };
      document.addEventListener("focusin", onFocus, true);
    });
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog", { name: "Search", exact: true });
    await expect(page.locator("body")).toHaveAttribute("data-rapid-spotlight-focus", "owned");
    await expect(palette).toBeHidden();
    await expect(editor).toBeVisible();
    await expect(field).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
