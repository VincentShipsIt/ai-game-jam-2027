import { expect, test } from "@playwright/test";
import type { Controls } from "../src/input";
import type { Fighter } from "../src/sim/fighter";
import type { World } from "../src/sim/world";

interface Page {
  hunt: { world: World; me: Fighter; controls: Controls; draw(ms: number): void };
}

test("small monsters felled in a lost hunt bring timber home", async ({ page }) => {
  await page.goto("/?seed=2&manual&company=2");
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await page.evaluate(() => {
    const { hunt } = window as unknown as Page;
    hunt.controls.active = true;
    hunt.draw(100);
  });
  // Stand beside one, look at it and strike until it falls.
  let felled = 0;
  for (let i = 0; i < 12 && !felled; i++) {
    await page.evaluate(() => {
      const { world, me, controls } = (window as unknown as Page).hunt;
      const m = world.pack.members[0];
      me.state = "ground";
      me.pos.set(m.pos.x, 0, m.pos.z + 2.5);
      me.vel.set(0, 0, 0);
      me.sinceHurt = 99;
      controls.yaw = Math.PI;
      controls.pitch = -0.1;
    });
    await page.mouse.click(640, 360);
    felled = await page.evaluate(() => {
      const { hunt } = window as unknown as Page;
      for (let k = 0; k < 8; k++) hunt.draw(50);
      return hunt.world.pack.felled["small-timber"] ?? 0;
    });
  }
  expect(felled).toBeGreaterThan(0);
  await page.evaluate(() => {
    const { hunt } = window as unknown as Page;
    hunt.world.giant.setMood("arrived");
    hunt.draw(50);
  });
  await expect(page.locator("#spoils")).toContainText(`${felled * 5} timber`, { timeout: 30_000 });
});
