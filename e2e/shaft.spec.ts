import { expect, test } from "@playwright/test";

interface Hunt {
  hall: {
    area: number;
    salt: {
      guards: {
        breed: string;
        tear: number;
        rest: number;
        box: { pos: { x: number; y: number; z: number } };
      }[];
    };
  };
  me: { pos: { x: number; y: number; z: number }; state: string };
  controls: { yaw: number; pitch: number; active: boolean };
  skip(seconds: number): void;
  draw(ms: number): void;
}

test("in the salt shaft the hook carries you up and the moves cut", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?inside&seed=1&manual");
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await page.evaluate(() => {
    const { hunt } = window as unknown as { hunt: Hunt };
    while (hunt.hall.area < 1) hunt.skip(0.5);
    // The guards hold still for this.
    for (const g of hunt.hall.salt.guards) g.rest = 99;
  });
  const draw = (frames: number) =>
    page.evaluate((frames) => {
      const { hunt } = window as unknown as { hunt: Hunt };
      for (let i = 0; i < frames; i++) {
        hunt.controls.active = true;
        hunt.draw(1000 / 60);
      }
      return hunt.me.pos.y;
    }, frames);
  const aim = () =>
    page.evaluate(() => {
      const { hunt } = window as unknown as { hunt: Hunt };
      const t = hunt.hall.salt.guards[0].box.pos;
      const p = hunt.me.pos;
      hunt.controls.yaw = Math.atan2(t.x - p.x, t.z - p.z);
      hunt.controls.pitch = Math.atan2(t.y - p.y - 1.7, Math.hypot(t.x - p.x, t.z - p.z));
    });
  const low = await draw(20);
  await expect(page.locator("#goal")).toHaveText(
    "Beat the guards to open the way at the top: 5 left",
  );
  await aim();
  await draw(30);
  await aim();
  await page.keyboard.press("KeyE");
  expect(await draw(90)).toBeGreaterThan(low + 8);
  await expect(page.locator("#cable-text")).toContainText("Shell guard");
  await aim();
  await page.keyboard.press("Space");
  await draw(6);
  await page.mouse.click(640, 360);
  await draw(20);
  const tear = await page.evaluate(
    () => (window as unknown as { hunt: Hunt }).hunt.hall.salt.guards[0].tear,
  );
  expect(tear).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
