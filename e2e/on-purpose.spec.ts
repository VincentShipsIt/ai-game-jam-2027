import { test } from "@playwright/test";

// Fails on purpose, once, to see that the record of a failed test arrives. Taken out again.
test("fails on purpose", async ({ page }) => {
  test.setTimeout(40_000);
  await page.goto("/?seed=1");
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await page.getByRole("button", { name: "This button does not exist" }).click();
});
