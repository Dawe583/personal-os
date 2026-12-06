import { expect, test } from "@playwright/test";

test("keeps the first-run welcome contained on phones and staged on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome to Personal OS", exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Studio", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator(".onboarding-preview")).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".onboarding-preview")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps appearance style previews usable on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");
  const picker = page.getByRole("radiogroup", { name: "Style", exact: true });
  await expect(picker.getByRole("radio", { name: "Ink & Paper", exact: true })).toBeVisible();
  await expect(picker.getByRole("radio", { name: "Glass", exact: true })).toBeVisible();
  await expect(picker.getByRole("radio", { name: "Skeuo", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await picker.getByRole("radio", { name: "Skeuo", exact: true }).click();
  await expect(picker.getByRole("radio", { name: "Skeuo", exact: true })).toBeChecked();
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps daily progress visible and accessible on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const progress = page.locator(".daily-mobile-progress");
  await expect(progress).toHaveAttribute("role", "progressbar");
  await expect(progress).toHaveAttribute("aria-label", "Progress today");
  await expect(progress).toBeVisible();
  const metrics = await progress.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const fill = element.firstElementChild!.getBoundingClientRect();
    return { height: box.height, fillWidth: fill.width, value: element.getAttribute("aria-valuenow") };
  });
  expect(metrics.height).toBeGreaterThanOrEqual(4);
  expect(metrics.fillWidth).toBeGreaterThan(0);
  expect(Number(metrics.value)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(progress).toBeHidden();
});

test("keeps the task composer focused and usable on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.goto("/tasks");
  const composer = page.locator(".task-composer");
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await expect(input).toBeVisible();
  await input.focus();
  const focusShell = await composer.evaluate((element) => {
    const style = getComputedStyle(element);
    return { radius: parseFloat(style.borderTopLeftRadius), shadow: style.boxShadow };
  });
  expect(focusShell.radius).toBeGreaterThanOrEqual(14);
  expect(focusShell.shadow).not.toBe("none");
  await input.fill("Call the accountant");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: /Call the accountant/ })).toBeVisible();
  await expect(input).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps the notes library cohesive and searchable on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/notes");
  const library = page.locator(".notes-library");
  const search = page.getByRole("searchbox", { name: "Search notes" });
  await expect(search).toBeVisible();
  const [libraryBox, searchBox] = await Promise.all([library.boundingBox(), search.boundingBox()]);
  if (!libraryBox || !searchBox) throw new Error("Notes library controls have no visible bounds");
  expect(searchBox.x).toBeGreaterThanOrEqual(libraryBox.x);
  expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(libraryBox.x + libraryBox.width);
  const secondRowBorder = await page.locator(".note-list-item").nth(1).evaluate((element) => parseFloat(getComputedStyle(element).borderTopWidth));
  expect(secondRowBorder).toBeGreaterThanOrEqual(1);
  await search.fill("OpenTerminal");
  await expect(page.getByRole("button", { name: /OpenTerminal/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Weekly review/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps health log controls refined and usable on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/health");
  const slider = page.getByRole("slider", { name: "Hours slept" });
  await expect(slider).toBeVisible();
  const sliderStyle = await slider.evaluate((element) => ({ height: parseFloat(getComputedStyle(element).height), background: getComputedStyle(element).backgroundImage, size: getComputedStyle(element).backgroundSize }));
  expect(sliderStyle.height).toBeGreaterThanOrEqual(32);
  expect(sliderStyle.background).toContain("linear-gradient");
  expect(sliderStyle.size).toContain("8px");
  const stepper = page.locator(".health-weight-stepper");
  const weight = page.getByRole("textbox", { name: "Weight in kilograms" });
  const [stepperBox, weightBox] = await Promise.all([stepper.boundingBox(), weight.boundingBox()]);
  if (!stepperBox || !weightBox) throw new Error("Health weight controls have no visible bounds");
  expect(weightBox.x).toBeGreaterThanOrEqual(stepperBox.x);
  expect(weightBox.x + weightBox.width).toBeLessThanOrEqual(stepperBox.x + stepperBox.width);
  await page.getByRole("button", { name: "8 h", exact: true }).click();
  await expect(slider).toHaveValue("8");
  await page.emulateMedia({ forcedColors: "active" });
  await slider.focus();
  const focusOutline = await slider.evaluate((element) => parseFloat(getComputedStyle(element).outlineWidth));
  expect(focusOutline).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps journal writing and entry actions refined on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/journal");
  const writing = page.getByRole("textbox", { name: "How was today?" });
  await expect(writing).toBeVisible();
  const radius = await writing.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
  expect(radius).toBeGreaterThanOrEqual(18);
  const firstRow = page.getByTestId("journal-pages").locator("li").first();
  await expect(firstRow.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps the market overview carousel inset on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/finance");
  const overview = page.getByRole("region", { name: "Market overview", exact: true });
  await expect(overview).toBeVisible();
  const firstCard = overview.getByRole("button").first();
  await expect(firstCard).toBeVisible();
  const cardBox = await firstCard.boundingBox();
  if (!cardBox) throw new Error("Market overview card has no visible bounds");
  expect(cardBox.x).toBeGreaterThanOrEqual(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("keeps mobile daily progress visible in forced colors", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const progress = page.locator(".daily-mobile-progress");
  await expect(progress).toBeVisible();
  const metrics = await progress.evaluate((element) => {
    const style = getComputedStyle(element);
    const fill = getComputedStyle(element.firstElementChild!);
    return { border: parseFloat(style.borderTopWidth), fill: fill.backgroundColor };
  });
  expect(metrics.border).toBeGreaterThanOrEqual(1);
  expect(metrics.fill).not.toBe("rgba(0, 0, 0, 0)");
});

test("keeps the selected workspace look visible in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");
  const selected = page.locator(".look-option:has(input:checked)").first();
  await expect(selected).toBeVisible();
  const outline = await selected.evaluate((element) => parseFloat(getComputedStyle(element).outlineWidth));
  expect(outline).toBeGreaterThanOrEqual(2);
  await selected.locator("input").focus();
  const focusOutline = await selected.evaluate((element) => parseFloat(getComputedStyle(element).outlineWidth));
  expect(focusOutline).toBeGreaterThan(outline);
});

test("keeps Quick capture select values readable on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("button", { name: "Quick capture", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Quick capture", exact: true });
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["Project", "Repeat"]) {
      const metrics = await dialog.getByRole("combobox", { name, exact: true }).evaluate(async (element) => {
        await document.fonts.ready;
        const select = element as HTMLSelectElement;
        const style = getComputedStyle(select);
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        context.font = style.font;
        return {
          available: select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          text: context.measureText(select.selectedOptions[0].text).width,
        };
      });
      expect(metrics.available, `${name} at ${width}px`).toBeGreaterThanOrEqual(metrics.text);
    }
  }
});

test("saves a named habit icon and retains it through reload and daily completion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.goto("/habits");
  await page.getByRole("button", { name: "New habit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New habit" });
  await dialog.getByLabel("Name", { exact: true }).fill("Daily water");
  await dialog.getByRole("radio", { name: "Water", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "Water", exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Daily water", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit habit", exact: true });
  await expect(editor.getByRole("radio", { name: "Water", exact: true })).toBeChecked();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await page.goto("/");
  const habit = page.getByRole("checkbox", { name: "Daily water", exact: true });
  await expect(habit).not.toBeChecked();
  await habit.click();
  await expect(habit).toBeChecked();
  await page.reload();
  await expect(habit).toBeChecked();
});

test("keeps the full compact timer ring separate from all timer actions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const focus = page.locator("#focus-timer");
  const ring = focus.getByRole("progressbar");
  const reset = focus.getByRole("button", { name: "Reset timer", exact: true });
  for (const [width, collapsed] of [[1024, false], [1100, false], [1280, false], [1440, false], [1440, true]] as const) {
    await page.setViewportSize({ width, height: 1000 });
    if (collapsed) await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
    for (const name of ["Start", "Pause", "Resume"]) {
      const primary = focus.getByRole("button", { name, exact: true });
      await expect(primary).toBeVisible();
      await expect(async () => {
        const dialBox = await ring.boundingBox();
        if (!dialBox) throw new Error("Focus ring has no visible bounds");
        for (const action of [primary, reset]) {
          const actionBox = await action.boundingBox();
          if (!actionBox) throw new Error("Focus action has no visible bounds");
          const overlaps = dialBox.x < actionBox.x + actionBox.width && actionBox.x < dialBox.x + dialBox.width
            && dialBox.y < actionBox.y + actionBox.height && actionBox.y < dialBox.y + dialBox.height;
          expect(overlaps, `Focus ring and ${await action.textContent() || "Reset"} at ${width}px (${name}, collapsed=${collapsed})`).toBe(false);
        }
      }).toPass();
      if (name !== "Resume") await primary.click();
    }
    await reset.click();
    await expect(focus.getByRole("timer")).toHaveText("25:00");
  }
});

test("does not reset an active focus session when Home keeps its selected preset", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const focus = page.locator("#focus-timer");
  await focus.getByRole("button", { name: "Start", exact: true }).click();
  const preset = focus.getByRole("radio", { name: "Focus 25", exact: true });
  await preset.focus();
  await preset.press("Home");
  await expect(focus.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("reveals a shared icon button hint on hover and keyboard focus", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const reset = page.locator("#focus-timer").getByRole("button", { name: "Reset timer", exact: true });
  await page.locator("#focus-timer").getByRole("button", { name: "Start", exact: true }).click();
  await reset.hover();
  await expect(page.getByRole("tooltip", { name: "Reset timer", exact: true })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip", { name: "Reset timer", exact: true })).toBeHidden();
  await reset.focus();
  await expect(page.getByRole("tooltip", { name: "Reset timer", exact: true })).toBeVisible();
  await reset.click();
  await expect(reset).toBeDisabled();
});

test("keeps collapsed navigation discoverable with keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" }).first();
  // Collapsing removes visible labels, not the links' accessible names.
  const notes = nav.getByRole("link", { name: "Notes", exact: true });
  await notes.focus();
  await notes.press("Enter");
  await expect(page.getByRole("heading", { name: "Notes", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Notes", exact: true })).toHaveAttribute("aria-current", "page");
});

test("scrolls keyboard-focused deck options completely into view on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/learning");
  const cards = page.getByTestId("learning-cards");
  await cards.getByLabel("Deck", { exact: true }).fill("Vocabulary");
  await cards.getByLabel("Front", { exact: true }).fill("bonjour");
  await cards.getByLabel("Back", { exact: true }).fill("hello");
  await cards.getByRole("button", { name: "Add card", exact: true }).click();
  const decks = page.getByTestId("learning-review").getByRole("radiogroup", { name: "Deck", exact: true });
  const options = decks.getByRole("radio");
  await options.first().focus();
  expect(await decks.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  // A radio group is one Tab stop; arrow keys move selection and reveal
  // off-screen choices instead of making every option a separate Tab stop.
  for (let index = 1; index < await options.count(); index++) {
    await page.keyboard.press("ArrowRight");
    await expect(options.nth(index)).toBeFocused();
    await expect(options.nth(index)).toBeChecked();
  }
  const last = options.last();
  await expect(last).toBeFocused();
  const bounds = await decks.boundingBox();
  const focused = await last.boundingBox();
  if (!bounds || !focused) throw new Error("Deck controls have no visible bounds");
  expect(focused.x).toBeGreaterThanOrEqual(bounds.x);
  expect(focused.x + focused.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  await page.keyboard.press("Home");
  await expect(options.first()).toBeFocused();
  await expect(options.first()).toBeChecked();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(last).not.toBeFocused();
});

for (const width of [320, 390]) {
  test(`keeps populated editors and financial rows inside a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    for (const route of ["/", "/people", "/documents", "/budget", "/health", "/learning", "/notes", "/tasks"]) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();
      const icon = page.locator(".page-icon svg");
      if (width < 380) await expect(icon).toBeHidden();
      else await expect(icon).toBeVisible();
      // Wait for card entrance and chart layout, then sample several frames:
      // a single passing frame during animation can hide a persistent overflow.
      await page.locator(".workspace-page").evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => setTimeout(resolve, 750));
      });
      for (let frame = 0; frame < 3; frame++) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${route} at ${width}px, frame ${frame}`).toBeLessThanOrEqual(1);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
    }
  });
}

test("Glass look turns the sidebar, panels, hero and neutral canvas into clear Liquid Glass", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const sidebar = page.locator(".workspace-sidebar");
  const surface = () => sidebar.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, blur: getComputedStyle(el).backdropFilter }));
  const ink = await surface();
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Glass", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "glass");
  await page.goto("/");
  const glass = await surface();
  const alphaOf = (color: string) => Number(color.match(/rgba\([^)]+, ([\d.]+)\)/)?.[1] ?? 1);
  const blurOf = (filter: string) => Number(filter.match(/blur\(([\d.]+)px\)/)?.[1] ?? 0);
  expect(glass.bg).not.toBe(ink.bg);
  expect(glass.blur).toContain("blur");
  expect(alphaOf(glass.bg)).toBeLessThanOrEqual(0.42);
  expect(blurOf(glass.blur)).toBeLessThanOrEqual(24);
  const body = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
  expect(body).toContain("url(");
  const tints = [...body.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)].map((m) => m.slice(1, 4).map(Number));
  expect(tints.length).toBeGreaterThan(0);
  for (const [r, g, b] of tints) expect(Math.max(r, g, b) - Math.min(r, g, b)).toBe(0);
  const hero = page.locator(".daily-overview");
  await expect(hero).toBeVisible();
  const heroStyle = await hero.evaluate((el) => ({ bg: getComputedStyle(el).backgroundImage, blur: getComputedStyle(el).backdropFilter, color: getComputedStyle(el).color, fill: getComputedStyle(el).backgroundColor }));
  expect(heroStyle.blur).toContain("blur");
  expect(blurOf(heroStyle.blur)).toBeLessThanOrEqual(24);
  expect(alphaOf(heroStyle.fill)).toBeLessThanOrEqual(0.24);
  expect(heroStyle.bg).not.toMatch(/oklch/);
  expect(heroStyle.color).not.toBe("rgb(247, 248, 252)");
  await page.locator(".attention-panel > summary").click();
  expect(await page.locator(".attention-panel").evaluate((el) => getComputedStyle(el).backdropFilter)).toContain("blur");
  const row = page.locator("main a.bg-bg-elevated").first();
  await expect(row).toBeVisible();
  // The disclosure is one pane; rows inside must not stack backdrop filters.
  expect(await row.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe("none");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-look", "glass");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  const solid = await hero.evaluate((el) => ({ bg: getComputedStyle(el).backgroundImage, blur: getComputedStyle(el).backdropFilter, fill: getComputedStyle(el).backgroundColor }));
  expect(solid).toEqual({ bg: "none", blur: "none", fill: "rgb(27, 29, 36)" });
});

test("Skeuo preserves circular gauges, checked switches and quiet rows in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Skeuo", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "skeuo");
  for (const theme of ["Light", "Dark"]) {
    await page.getByRole("radio", { name: theme, exact: true }).click();
    const track = page.getByRole("radiogroup", { name: "Theme", exact: true });
    const selected = track.locator(".glass-pill");
    expect(await selected.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(await track.evaluate((el) => getComputedStyle(el).backgroundColor));
    await page.goto("/snippets");
    await page.getByTestId("snippet-new").click();
    const editor = page.getByRole("dialog", { name: "New snippet", exact: true });
    const toggle = editor.getByRole("switch", { name: "Pin to top", exact: true });
    await expect(toggle).toBeVisible();
    const off = await toggle.evaluate((el) => getComputedStyle(el).backgroundColor);
    await toggle.click();
    await expect(toggle).toHaveAttribute("data-state", "checked");
    expect(await toggle.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(off);
    await toggle.click();
    await editor.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.goto("/");
    await expect(page.locator("h1").first()).toBeVisible();
    const card = page.locator("main .workspace-card:not(.daily-overview)").first();
    const panel = await card.evaluate((el) => ({
      shadow: getComputedStyle(el).boxShadow,
      blur: getComputedStyle(el).backdropFilter,
      fill: getComputedStyle(el).backgroundColor,
    }));
    expect(panel.shadow).toContain("inset");
    expect(panel.blur).toBe("none");
    expect(panel.fill).toBe(theme === "Light" ? "rgb(250, 249, 245)" : "rgb(41, 44, 46)");
    for (const ring of await page.locator(".progress-ring").all()) {
      const style = await ring.evaluate((el) => ({
        fill: getComputedStyle(el).backgroundColor,
        shadow: getComputedStyle(el).boxShadow,
      }));
      expect(style).toEqual({ fill: "rgba(0, 0, 0, 0)", shadow: "none" });
    }
    const notice = page.locator("main a.bg-bg-elevated").first();
    expect(await notice.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-look", "skeuo");
    await page.goto("/settings");
  }
});

test("exposes every appearance choice without horizontal scrolling on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");
  for (const theme of ["Light", "Dark"]) {
    await page.getByRole("radio", { name: theme, exact: true }).click();
    const styles = page.getByRole("radiogroup", { name: "Style", exact: true });
    for (const name of ["Ink & Paper", "Glass", "Skeuo"]) {
      const option = styles.getByRole("radio", { name, exact: true });
      await option.click();
      expect(await styles.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      const [group, button] = await Promise.all([styles.boundingBox(), option.boundingBox()]);
      if (!group || !button) throw new Error("Style choice has no bounds");
      expect(button.x).toBeGreaterThanOrEqual(group.x);
      expect(button.x + button.width).toBeLessThanOrEqual(group.x + group.width);
    }
  }
});

for (const { route, label, last } of [
  { route: "/health/import", label: "Source", last: "Watch or band (Huawei, Garmin, CSV)" },
  { route: "/time", label: "Time", last: "To invoice" },
]) {
  test(`exposes all ${label} choices on a narrow phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    await page.goto(route);
    const choices = page.getByRole("radiogroup", { name: label, exact: true });
    await expect(choices).toBeVisible();
    expect(await choices.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    for (const option of await choices.getByRole("radio").all()) {
      const box = await option.boundingBox();
      if (!box) throw new Error("Choice has no bounds");
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await choices.getByRole("radio").first().focus();
    await page.keyboard.press("End");
    await expect(choices.getByRole("radio", { name: last, exact: true })).toBeChecked();
    await expect(choices.getByRole("radio", { name: last, exact: true })).toBeFocused();
  });
}
