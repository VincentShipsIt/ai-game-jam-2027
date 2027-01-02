import { expect, type Page, test } from "@playwright/test";

interface Hunt {
  world: { time: number; opening: { phase: string; isSteered: boolean } | null };
  view: { isAway: boolean };
}
const hunt = (page: Page) =>
  page.evaluate(() => {
    const { world, view } = (window as unknown as { hunt: Hunt }).hunt;
    const { opening } = world;
    return { time: world.time, phase: opening?.phase, mine: opening?.isSteered, away: view.isAway };
  });
const ready = (page: Page) => page.waitForFunction(() => "hunt" in window);

test("a first visit opens with the view from the quay, and one key ends it", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await expect(page.locator("#menu")).toBeHidden();
  await expect(page.locator("body")).toHaveClass(/opening/);
  await expect(page.locator("#hint")).toBeHidden();
  expect(await hunt(page)).toMatchObject({ phase: "run", away: true });
  await page.keyboard.down("KeyD");
  await expect.poll(async () => (await hunt(page)).mine).toBe(true);
  await expect.poll(async () => (await hunt(page)).away).toBe(false);
  await page.keyboard.up("KeyD");
  // Earlier than the lens comes down by itself.
  expect((await hunt(page)).time).toBeLessThan(5);
  await expect(page.locator("body")).not.toHaveClass(/opening/);
});

test("who has hunted before begins with the menu and can play the opening again", async ({
  page,
}) => {
  await page.goto("/hunter.html");
  await page.getByLabel("Name").fill("Rowan");
  await page.getByRole("button", { name: "Join the company" }).click();
  await expect(page).toHaveURL(/index\.html/);
  await ready(page);
  await expect(page.locator("#play")).toBeVisible();
  expect((await hunt(page)).phase).toBeUndefined();
  await page.getByRole("button", { name: "Play the opening" }).click();
  await expect(page.locator("#menu")).toBeHidden();
  await expect.poll(async () => (await hunt(page)).phase).toBe("run");
});

test("links with a tool leave the opening out", async ({ page }) => {
  await page.goto("/?seed=3");
  await ready(page);
  expect((await hunt(page)).phase).toBeUndefined();
});
