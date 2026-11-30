import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("exports a privacy-filtered MCP snapshot for the allowed modules", async ({ page }) => {
  await openEmpty(page, "/settings");
  const card = page.locator("#mcp");
  await expect(card).toBeVisible();
  await expect(card.getByText("Read-only", { exact: true })).toBeVisible();
  await expect(card.getByTestId("mcp-config")).toContainText("personal-os-mcp.mjs");

  // Turning Notes off takes it out of the snapshot.
  await card.getByRole("button", { name: "Notes" }).click();
  const downloadPromise = page.waitForEvent("download");
  await card.getByRole("button", { name: "Download snapshot" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("personal-os-mcp-snapshot.json");
  const snap = JSON.parse(readFileSync(await download.path()!, "utf8"));
  expect(snap.format).toBe("personal-os-mcp-snapshot");
  expect(snap.modules).not.toContain("notes");
  expect(snap.data.notes).toBeUndefined();
  expect(snap.modules).toContain("tasks");
  expect(JSON.stringify(snap)).not.toContain("githubToken");
});
