import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

interface Spot {
  x: number;
  y: number;
  z: number;
}
interface Hunt {
  world: {
    time: number;
    map: number;
    outcome: string;
    reserves: number;
    giant: { mood: string; body: Spot };
    fighters: { pos: Spot; state: string; health: number }[];
  };
  hall: { time: number; outcome: string; carried?: object } | null;
  me: { pos: Spot; state: string; health: number; rig: object };
  controls: { active: boolean; yaw: number; pitch: number };
  view: { camera: { position: Spot } };
  skip(seconds: number): void;
  draw(ms: number): void;
  hold(still: boolean): void;
}

const stand = (page: Page) =>
  page.evaluate(() => {
    const { world, hall, me } = (window as unknown as { hunt: Hunt }).hunt;
    const at = (p: Spot) => [p.x, p.y, p.z];
    return JSON.stringify({
      map: world.map,
      time: world.time,
      outcome: world.outcome,
      reserves: world.reserves,
      giant: [world.giant.mood, at(world.giant.body)],
      fighters: world.fighters.map((f) => [at(f.pos), f.state, f.health]),
      hall: hall && [hall.time, hall.outcome, !!hall.carried],
      me: [at(me.pos), me.state, me.health, me.rig],
    });
  });
const hold = (page: Page, still: boolean) =>
  page.evaluate((s) => (window as unknown as { hunt: Hunt }).hunt.hold(s), still);
const skip = (page: Page, seconds: number) =>
  page.evaluate((s) => (window as unknown as { hunt: Hunt }).hunt.skip(s), seconds);

async function save(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("KeyK"),
  ]);
  await expect(page.getByText("Saved. Send us this file.")).toBeVisible();
  return readFileSync(await download.path(), "utf8");
}

/** A new page shows its text before its program has run. Only after that is there a hunt. */
const ready = (page: Page) =>
  page.waitForFunction(() => "hunt" in window, undefined, { timeout: 40_000 });

async function open(page: Page, text: string) {
  await page.goto("/?replay");
  await expect(page.locator("#title")).toHaveText("Watch a saved hunt");
  await page
    .getByLabel("Saved hunt")
    .setInputFiles({ name: "hunt.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(page.locator("#title")).not.toHaveText("Watch a saved hunt", { timeout: 40_000 });
  await ready(page);
}

/** Plays what is left without waiting for the clock. */
const finish = (page: Page) =>
  page.evaluate(() => {
    const { hunt } = window as unknown as { hunt: Hunt };
    hunt.hold(true);
    hunt.skip(25);
    hunt.draw(100);
  });

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test("K saves the hunt, and ?replay plays its last 20 seconds again", async ({ page }) => {
  await page.goto("/?seed=4&map=2&friends=0,1");
  await page.keyboard.press("KeyK");
  await expect(page.locator("#saved")).toContainText("Nothing to save yet");
  await page.locator("#play").click();
  await page.keyboard.down("KeyW");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { hunt: Hunt }).hunt.world.time), {
      timeout: 40_000,
    })
    .toBeGreaterThan(0.5);
  await page.keyboard.up("KeyW");
  await hold(page, true);
  await skip(page, 30);
  const was = await stand(page);
  const text = await save(page);
  const file = JSON.parse(text);
  expect(file).toMatchObject({
    format: 3,
    width: 1280,
    height: 720,
    map: 2,
    seed: 4,
    friends: [0, 1],
  });
  expect(file.commit).toMatch(/^[0-9a-f]{7,}$|^dev$/);
  const steps = atob(file.inputs).length / 20;
  expect(steps).toBeGreaterThan(1800);
  expect(file.notes.map((n: { kind: string }) => n.kind)).toEqual(["perks", "gear", "fault"]);
  expect(file.notes[2].step).toBe(steps - 1200);

  const sent: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && sent.push(r.url()));
  await page.goto("/?replay");
  await page.getByLabel("Saved hunt").setInputFiles({
    name: "other.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.locator("#lead")).toHaveText("This is not a saved hunt.");

  await open(page, text);
  const time = () => page.evaluate(() => (window as unknown as { hunt: Hunt }).hunt.world.time);
  const end = (JSON.parse(was) as { time: number }).time;
  const begun = await time();
  expect(begun).toBeGreaterThanOrEqual(end - 20.01);
  await expect.poll(time, { timeout: 40_000 }).toBeGreaterThan(begun);
  await finish(page);
  await expect(page.locator("#saved")).toContainText("The replay ends here");
  expect(await stand(page)).toBe(was);
  expect(sent).toEqual([]);
  await page.getByRole("button", { name: "Watch again" }).click();
  await expect(page.locator("#saved")).toHaveCount(0, { timeout: 40_000 });
  await ready(page);
  await expect.poll(time, { timeout: 40_000 }).toBeLessThan(end);
});

test("a replay goes inside, comes out and enters the body as the hunt did", async ({ page }) => {
  await page.goto("/?bot=spare&inside&seed=2&manual");
  await skip(page, 900);
  await page.evaluate(() => document.getElementById("play")!.click());
  await skip(page, 200);
  await page.evaluate(() => document.getElementById("play")!.click());
  await skip(page, 5);
  const was = await stand(page);
  const text = await save(page);
  const kinds = JSON.parse(text)
    .notes.map((n: { kind: string }) => n.kind)
    .filter((k: string) => k !== "fault");
  expect(kinds.slice(0, 4)).toEqual(["inside", "out", "hollow", "out"]);
  await open(page, text);
  await finish(page);
  expect(await stand(page)).toBe(was);
  // The end of a part shows its menu after a while. A replay keeps its own.
  await page.waitForTimeout(3000);
  await expect(page.locator("#saved")).toContainText("The replay ends here");
  await expect(page.locator("#menu")).toBeHidden();
});

/** Pictures of `steps` steps each, turning the view a little before each one. */
const pictures = (page: Page, count: number, steps: number, turn = 0) =>
  page.evaluate(
    ([count, steps, turn]) => {
      const { controls, draw } = (window as unknown as { hunt: Hunt }).hunt;
      for (let i = 0; i < count; i++) {
        controls.active = true;
        controls.yaw += turn;
        draw((steps * 1000) / 60 + 0.001);
      }
    },
    [count, steps, turn],
  );
const camera = (page: Page) =>
  page.evaluate(() => {
    const { view, controls } = (window as unknown as { hunt: Hunt }).hunt;
    const { x, y, z } = view.camera.position;
    return { x, y, z, yaw: controls.yaw, pitch: controls.pitch };
  });

test("in a replay the camera stands where it stood in play", async ({ page }) => {
  await page.goto("/?seed=4&manual");
  await page.locator("#play").click();
  await page.evaluate(() => {
    const { controls } = (window as unknown as { hunt: Hunt }).hunt;
    // Away from the giant, where the camera of the computer player never looks.
    controls.yaw = 0.6;
    controls.pitch = -0.15;
  });
  await page.keyboard.down("KeyW");
  await pictures(page, 15, 5, 0.04);
  await page.keyboard.up("KeyW");
  await pictures(page, 6, 4);
  const was = await camera(page);
  const text = await save(page);

  await open(page, text);
  await hold(page, true);
  // Another pace of pictures than in play.
  await pictures(page, 40, 3);
  await expect(page.locator("#saved")).toContainText("The replay ends here");
  const now = await camera(page);
  expect(now.yaw).toBeCloseTo(was.yaw, 3);
  expect(now.pitch).toBeCloseTo(was.pitch, 3);
  // The camera hangs about 8 m behind the hunter. Rounding the turn moves it by under a millimetre,
  // and easing after the hunter at another pace of pictures adds a little. 10 cm leaves room for
  // that, while a view that is one degree off would already be 14 cm away.
  expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(0.1);
});
