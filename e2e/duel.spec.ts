import { expect, type Page, test } from "@playwright/test";
import type { DuelView } from "../src/render/duel";
import type { Duel } from "../src/sim/duel";

interface Duelled {
  duel: { view: DuelView; rules: Duel; draw(ms: number): void; skip(seconds: number): void };
}

async function open(page: Page) {
  await page.goto("/?duel&manual&seed=3&picture=light");
  await page.waitForFunction(() => "duel" in window);
  // Face to face, and it waits.
  await page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    const { me, beast } = duel.rules;
    me.pos.set(0, 0, 0);
    beast.pos.set(0, 0, -3);
    beast.set("drift");
    beast.patience = 1e9;
    duel.draw(100);
  });
}
const skip = (page: Page, seconds = 0.05) =>
  page.evaluate((s) => (window as unknown as Duelled).duel.skip(s), seconds);
const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Duelled).duel.rules;
    return {
      parrying: d.isParrying,
      guarding: d.isGuarding,
      dodging: d.me.dodge > 0,
      air: d.me.state === "air",
      locked: !!d.lock.on,
      blow: d.me.moves.act?.move ?? null,
      reply: d.reply,
      clock: d.clock,
    };
  });
/** It sweeps, and the fight waits until just before the blow lands. */
const sweep = (page: Page) =>
  page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    duel.rules.provoke("sweep");
    while (duel.rules.beast.landsIn! > 0.12) duel.skip(1 / 60);
  });

test("the duel begins at once and each key does one thing", async ({ page }) => {
  await open(page);
  await expect(page.locator("#menu")).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as Duelled).duel.view.rigged)).toBe(false);
  await expect(page.locator("#hint")).toContainText("E: parry");
  expect((await state(page)).locked).toBe(true);

  await sweep(page);
  await page.keyboard.press("KeyE");
  await skip(page, 0.2);
  expect((await state(page)).reply).toBe("parry");
  await page.mouse.click(640, 360);
  await skip(page, 0.06);
  expect((await state(page)).blow).toBe("counter");
  await skip(page, 1);

  await page.keyboard.down("KeyE");
  await skip(page, 0.4);
  expect(await state(page)).toMatchObject({ guarding: true, parrying: false, dodging: false });
  await page.keyboard.up("KeyE");
  await skip(page, 0.5);

  for (const key of ["ShiftLeft", "KeyC"]) {
    await page.keyboard.press(key);
    await skip(page);
    expect(await state(page)).toMatchObject({ dodging: true, air: false, parrying: false });
    await skip(page, 1);
  }

  await page.keyboard.press("Space");
  await skip(page);
  expect(await state(page)).toMatchObject({ air: true, dodging: false });
  await skip(page, 1.5);

  await page.keyboard.press("Tab");
  await skip(page);
  expect((await state(page)).locked).toBe(false);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("Tab");
  await skip(page);
  expect((await state(page)).locked).toBe(true);

  await page.keyboard.press("KeyR");
  expect((await state(page)).clock).toBe(0);
});

test("a fall ends the duel and R starts again", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    duel.rules.me.health = 1;
    duel.rules.provoke("slam");
    duel.skip(1.5);
    duel.draw(20);
  });
  await expect(page.locator("#goal")).toContainText("You fell");
  await page.keyboard.press("KeyR");
  await page.evaluate(() => (window as unknown as Duelled).duel.draw(20));
  await expect(page.locator("#goal")).toHaveText("");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("five thumb buttons, and no more", async ({ page }) => {
    await open(page);
    await expect(page.locator("#touch button")).toHaveText([
      "Attack",
      "Cable",
      "Up",
      "Dodge",
      "Parry",
    ]);
    await sweep(page);
    await page.getByRole("button", { name: "Parry" }).tap();
    await skip(page, 0.2);
    expect((await state(page)).reply).toBe("parry");
    await page.getByRole("button", { name: "Dodge" }).tap();
    await skip(page);
    expect((await state(page)).dodging).toBe(true);
    await skip(page, 1);
    await page.getByRole("button", { name: "Up" }).tap();
    await skip(page);
    expect((await state(page)).air).toBe(true);
    await skip(page, 1.5);
    await page.evaluate(() => {
      const { duel } = window as unknown as Duelled;
      const { me, beast } = duel.rules;
      me.health = 1;
      me.pos.set(beast.pos.x, 0, beast.pos.z + 3);
      duel.rules.provoke("slam");
      duel.skip(2.5);
      duel.draw(20);
    });
    await expect(page.locator("#goal")).toContainText("Attack to start over");
    await page.getByRole("button", { name: "Attack" }).tap();
    await skip(page);
    expect((await state(page)).clock).toBeLessThan(0.5);
  });
});

test("the duel plays with the hunter's new motion", async ({ page }) => {
  const faults: string[] = [];
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => {
    if (m.text().includes("Could not load hunter")) faults.push(m.text());
  });
  await page.goto("/?duel&hunter=new&manual&seed=3&picture=light");
  await page.waitForFunction(() => "duel" in window);
  await page.waitForFunction(() => (window as unknown as Duelled).duel.view.rigged);
  await page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    const { me, beast } = duel.rules;
    me.pos.set(0, 0, 0);
    beast.pos.set(0, 0, -3);
    beast.set("drift");
    beast.patience = 1e9;
    duel.draw(100);
  });
  await sweep(page);
  await page.keyboard.press("KeyE");
  await skip(page, 0.2);
  expect((await state(page)).reply).toBe("parry");
  await page.evaluate(() => (window as unknown as Duelled).duel.draw(50));
  await page.keyboard.press("ShiftLeft");
  await skip(page);
  expect((await state(page)).dodging).toBe(true);
  await page.evaluate(() => (window as unknown as Duelled).duel.draw(50));

  // A stretch of a whole fight, drawn.
  await page.goto("/?duel&hunter=new&manual&seed=7&bot&picture=light");
  await page.waitForFunction(() => "duel" in window);
  await page.waitForFunction(() => (window as unknown as Duelled).duel.view.rigged);
  await page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    for (let i = 0; i < 60; i++) {
      duel.skip(0.15);
      duel.draw(20);
    }
  });
  expect(faults).toEqual([]);
});

test("the time of a win goes when the next one comes, and effects can be left out", async ({
  page,
}) => {
  await page.goto("/?duel&manual&seed=3&picture=light&effects=off");
  await page.waitForFunction(() => "duel" in window);
  await page.evaluate(() => {
    const { duel } = window as unknown as Duelled;
    const { me, beast } = duel.rules;
    me.pos.set(0, 0, 0);
    beast.pos.set(0, 0, -3);
    beast.set("drift");
    beast.patience = 1e9;
    beast.health = 1;
    duel.draw(100);
  });
  expect(await page.evaluate(() => (window as unknown as Duelled).duel.view.effects)).toBe(false);
  await page.mouse.click(640, 360);
  await skip(page, 0.5);
  await page.evaluate(() => (window as unknown as Duelled).duel.draw(20));
  await expect(page.locator("#goal")).toContainText("Beaten in");
  await skip(page, 2.2);
  await page.evaluate(() => (window as unknown as Duelled).duel.draw(20));
  await expect(page.locator("#goal")).toHaveText("");
});
