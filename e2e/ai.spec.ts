import { expect, test } from "@playwright/test";

test("shows the AI card, LAN config and per-area privacy in Settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");

  await expect(page.getByTestId("ai-card")).toBeVisible();
  await expect(page.getByTestId("ai-status-rules")).toContainText("Ready");
  await expect(page.getByTestId("ai-status-webgpu")).not.toBeEmpty();
  await expect(page.getByTestId("ai-status-lan")).toContainText("Not configured");

  await page.getByLabel("Server URL", { exact: true }).fill("http://localhost:11434/v1");
  await page.getByLabel("Model", { exact: true }).fill("llama3.1:8b");
  await expect(page.getByTestId("ai-status-lan")).toContainText("Unreachable");

  await expect(page.getByTestId("ai-privacy")).toBeVisible();
  const healthCloud = page.getByTestId("ai-area-health-cloud");
  await expect(healthCloud).toHaveAttribute("aria-checked", "false");
  await healthCloud.click();
  await expect(healthCloud).toHaveAttribute("aria-checked", "true");
  await healthCloud.click();
  await expect(healthCloud).toHaveAttribute("aria-checked", "false");

  await expect(page.getByTestId("ai-evals")).toBeVisible();
  await expect(page.getByTestId("ai-evals-empty")).toContainText("No examples yet");
});

test("restores privacy and LAN settings after reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");

  await page.getByLabel("Server URL", { exact: true }).fill("http://localhost:11434/v1");
  await page.getByLabel("Model", { exact: true }).fill("llama3.1:8b");
  await page.getByTestId("ai-area-health-lan").click();
  await page.getByTestId("ai-area-jobs-cloud").click();

  await page.reload();
  await expect(page.getByTestId("ai-area-health-lan")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("ai-area-jobs-cloud")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("ai-area-finance-cloud")).toHaveAttribute("aria-checked", "false");
});
