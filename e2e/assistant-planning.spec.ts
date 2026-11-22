import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("drafts a cloud plan without sending and saves only approved tasks with their notes", async ({ page, context }) => {
  const submitted: unknown[] = [];
  const nextStep = "List the three questions the guide should answer.";
  await page.route("**/api/assistant", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { configured: true } });
      return;
    }
    submitted.push(route.request().postDataJSON());
    await route.fulfill({ json: {
      reply: "Here is a plan.",
      actions: [
        { type: "add_task", title: "Outline the guide", body: nextStep },
        { type: "add_task", title: "Print the guide" },
      ],
    } });
  });
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "Cloud chat" }).click();
  const plan = page.getByRole("button", { name: "Plan a project" });
  const composer = page.getByRole("textbox", { name: /^Ask/ });
  await composer.fill("An unsent draft");
  await expect(plan).toBeDisabled();
  await composer.clear();
  await plan.click();
  await expect(composer).toHaveValue(/Goal:.*\nDeadline or constraints/);
  expect(submitted).toHaveLength(0);

  await page.getByLabel("Cloud access token").fill("test-cloud-token");
  const brief = "Break this project into tasks I can review before adding.\nGoal: Publish a guide.";
  await composer.fill(brief);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(nextStep, { exact: true })).toBeVisible();
  expect(submitted).toEqual([{ locale: "en", messages: [{ role: "user", content: brief }] }]);

  const tasks = await context.newPage();
  await tasks.goto("/tasks");
  await expect(tasks.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await expect(tasks.getByRole("button", { name: /Outline the guide|Print the guide/ })).toHaveCount(0);
  await tasks.close();

  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.goto("/tasks");
  await expect(page.getByRole("button", { name: /Print the guide/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Outline the guide/ }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Note", exact: true })).toHaveValue(nextStep);
});
