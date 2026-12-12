import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("drafts a weekly review from approved inputs and saves only the edited, confirmed note", async ({ page, context }) => {
  const weeklyRequests: unknown[] = [];
  await page.route("**/api/assistant", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    const request = route.request().postDataJSON();
    if (request.mode !== "weekly_review") return route.fulfill({ json: { reply: "An unrelated cloud reply" } });
    weeklyRequests.push(request);
    return route.fulfill({ json: { review: { title: "AI weekly review", body: "## Wins\n- Shipped the workshop." } } });
  });

  await page.goto("/notes");
  await page.getByRole("button", { name: "Start empty" }).click();
  for (const [title, body] of [["Workshop notes", "Two people finished the workshop."], ["Private notes", "Do not share this."]]) {
    await page.getByLabel("New note", { exact: true }).click();
    await page.getByRole("textbox", { name: "Note title" }).fill(title);
    await page.getByRole("textbox", { name: "Note text" }).fill(body);
    await page.getByRole("textbox", { name: "Note title" }).focus();
  }

  await page.goto("/assistant");
  await page.getByRole("button", { name: "Cloud chat" }).click();
  await page.getByRole("button", { name: "Workshop notes" }).click();
  await page.getByLabel("Cloud access token").fill("test-cloud-token");
  await page.getByRole("textbox", { name: /^Ask/ }).fill("Unrelated cloud conversation");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("An unrelated cloud reply")).toBeVisible();

  await page.getByRole("button", { name: "Draft a weekly review" }).click();
  const generate = page.getByRole("button", { name: "Generate review draft" });
  const includeNotes = page.getByRole("checkbox", { name: "Include selected notes (1)" });
  const reflection = page.getByRole("textbox", { name: "What happened this week?" });
  await expect(includeNotes).not.toBeChecked();
  await expect(generate).toBeDisabled();
  await reflection.fill("Shipped a workshop this week.");
  expect(weeklyRequests).toHaveLength(0);
  await generate.click();

  const reviewTitle = page.getByRole("textbox", { name: "Review title" });
  const reviewBody = page.getByRole("textbox", { name: "Review body (Markdown)" });
  await expect(reviewTitle).toHaveValue("AI weekly review");
  await expect(reviewBody).toHaveValue("## Wins\n- Shipped the workshop.");
  const notes = await context.newPage();
  await notes.goto("/notes");
  await expect(notes.getByRole("heading", { name: "Notes", exact: true })).toBeVisible();
  await expect(notes.getByText("AI weekly review", { exact: true })).toHaveCount(0);
  await notes.close();

  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(reflection).toHaveValue("Shipped a workshop this week.");
  await includeNotes.check();
  await generate.click();
  await reviewTitle.fill("My edited weekly review");
  await reviewBody.fill("## Priorities\n- Follow up with workshop attendees.");
  await page.getByRole("button", { name: "Save review to Notes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Weekly review saved to Notes." })).toBeVisible();
  expect(weeklyRequests).toEqual([
    { mode: "weekly_review", locale: "en", messages: [{ role: "user", content: "Shipped a workshop this week." }] },
    { mode: "weekly_review", locale: "en", messages: [{ role: "user", content: "Shipped a workshop this week." }], notes: [{ title: "Workshop notes", body: "Two people finished the workshop." }] },
  ]);

  await page.goto("/notes");
  await page.getByRole("region", { name: "Note library", exact: true }).getByText("My edited weekly review", { exact: true }).click();
  await page.getByRole("radio", { name: "Edit" }).click();
  await expect(page.getByRole("textbox", { name: "Note text" })).toHaveValue("## Priorities\n- Follow up with workshop attendees.");
  await expect(page.getByText("AI weekly review", { exact: true })).toHaveCount(0);
});
