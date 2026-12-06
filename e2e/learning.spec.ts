import { expect, test } from "@playwright/test";

test("tracks a book to the finish, a read article and a flashcard review, and keeps them after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/learning");

  const books = page.getByTestId("learning-books");
  await books.getByRole("button", { name: "Add book" }).click();
  await books.getByLabel("Title").fill("Dune");
  await books.getByLabel("Author").fill("Frank Herbert");
  await books.getByLabel("Pages").fill("400");
  await books.getByRole("button", { name: "Add", exact: true }).click();
  const pageField = books.getByLabel("Current page of Dune");
  await pageField.fill("120");
  await pageField.press("Enter");
  await books.getByRole("button", { name: "+10" }).click();
  await expect(books).toContainText("p. 130 of 400");
  // Progress saved in another tab is what +10 builds on.
  const other = await page.context().newPage();
  await other.goto("/learning");
  const otherField = other.getByTestId("learning-books").getByLabel("Current page of Dune");
  await otherField.fill("200");
  await otherField.press("Enter");
  await expect(books).toContainText("p. 200 of 400");
  await expect(pageField).toHaveValue("200");
  await other.close();
  await books.getByRole("button", { name: "+10" }).click();
  await expect(books).toContainText("p. 210 of 400");
  await books.getByRole("button", { name: "Mark finished" }).click();
  await books.getByRole("radio", { name: /Finished/ }).click();
  await books.getByRole("button", { name: "Rate 4 of 5" }).click();
  await expect(books.getByRole("button", { name: "Rate 4 of 5" })).toHaveAttribute("aria-pressed", "true");
  const overview = page.getByTestId("learning-overview");
  await expect(overview).toContainText("1 of 12 books");

  const articles = page.getByTestId("learning-articles");
  await articles.getByLabel("Link").fill("example.com/essay");
  await articles.getByLabel("Title (optional)").fill("A good essay");
  await articles.getByRole("button", { name: "Save article" }).click();
  await expect(overview).toContainText("1 unread");
  await articles.getByRole("checkbox", { name: "Mark as read" }).click();
  await expect(overview).toContainText("0 unread");
  await expect(overview).toContainText("1 read this month");

  const cards = page.getByTestId("learning-cards");
  await cards.getByLabel("Deck").fill("Spanish");
  await cards.getByLabel("Front").fill("hola");
  await cards.getByLabel("Back").fill("hello");
  await cards.getByRole("button", { name: "Add card" }).click();
  const review = page.getByTestId("learning-review");
  await expect(review).toContainText("hola");
  await expect(review.getByRole("button", { name: "hola" })).toBeVisible();
  await review.getByRole("button", { name: "Show answer" }).last().click();
  await page.keyboard.press("1");
  // A card you forgot comes back in the same session.
  await expect(review).toContainText("1 left");
  await page.keyboard.press(" ");
  // Space on a focused grade button picks that grade instead of flipping the card back.
  await review.getByRole("button", { name: /Good/ }).focus();
  await page.keyboard.press(" ");
  await expect(review).toContainText("All caught up");
  await expect(overview).toContainText("2 reviewed today");

  await page.reload();
  await expect(page.getByTestId("learning-overview")).toContainText("1 of 12 books");
  await expect(page.getByTestId("learning-review")).toContainText("All caught up");
  await page.getByTestId("learning-books").getByRole("radio", { name: /Finished/ }).click();
  await expect(page.getByTestId("learning-books")).toContainText("Dune");
});

test("keeps learning goal controls grouped on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/learning");
  const stepper = page.getByTestId("learning-goal-stepper");
  await expect(stepper).toBeVisible();
  const less = stepper.getByRole("button", { name: "Lower the goal" });
  const more = stepper.getByRole("button", { name: "Raise the goal" });
  await expect(less).toBeVisible();
  await expect(more).toBeVisible();
  const [lessBox, moreBox] = await Promise.all([less.boundingBox(), more.boundingBox()]);
  if (!lessBox || !moreBox) throw new Error("Learning goal controls have no visible bounds");
  expect(Math.abs(lessBox.y - moreBox.y)).toBeLessThanOrEqual(2);
  expect(moreBox.x).toBeGreaterThan(lessBox.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
