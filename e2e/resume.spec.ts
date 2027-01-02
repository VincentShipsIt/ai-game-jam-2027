import { expect, test } from "@playwright/test";

interface Hunt {
  world: { time: number };
  hall: { area: number; company: number; time: number } | null;
  skip(seconds: number): void;
}
const slow = { timeout: 60_000 };

test("a reload inside the giant goes on with the same hunt, and it is paid once", {
  tag: "@quick",
}, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const see = () =>
    page.evaluate(() => {
      const { hunt } = window as unknown as { hunt: Hunt };
      const { hall, world } = hunt;
      return {
        area: hall?.area ?? -1,
        company: hall?.company ?? 0,
        time: world.time + (hall?.time ?? 0),
      };
    });
  const town = () => page.evaluate(() => JSON.parse(localStorage.getItem("town")!));
  await page.goto("/");
  await page.waitForFunction(() => "hunt" in window, undefined, slow);
  await page.evaluate(() => {
    const { hunt } = window as unknown as { hunt: Hunt };
    for (let i = 0; i < 1500 && !hunt.hall; i++) hunt.skip(1);
    hunt.skip(3);
  });
  const was = await see();
  expect(was.area).toBe(0);
  await page.reload();
  // It waits for a click, also in a first hunt, and does not play the opening again.
  const back = page.getByRole("button", { name: "Click to go back in" });
  await expect(back).toBeVisible(slow);
  await back.click();
  const now = await see();
  expect(now.area).toBe(0);
  expect(now.company).toBeLessThanOrEqual(was.company);
  expect(now.time).toBeGreaterThanOrEqual(was.time);
  await page.evaluate(() => (window as unknown as { hunt: Hunt }).hunt.skip(1500));
  await expect(page.locator("#spoils")).toContainText("bronze", slow);
  const paid = await town();
  expect(paid.hunts).toBe(1);
  await page.reload();
  await page.waitForFunction(() => "hunt" in window, undefined, slow);
  await expect(back).toBeHidden();
  expect((await town()).hunts).toBe(1);
  expect(errors).toEqual([]);
});
