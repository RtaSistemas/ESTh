// The page opened before the backend is ready.
import { expect, test } from "@playwright/test";

test("waits for the backend, tells it, and then opens the editor", async ({ page }) => {
  let isUp = false;
  await page.route(/\/schema$/, (route) => (isUp ? route.continue() : route.abort()));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("The backend does not respond");
  isUp = true;
  await expect(page.getByRole("button", { name: "Add element" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
