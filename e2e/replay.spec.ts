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
  controls: { active: boolean };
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
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("F8")]);
  await expect(page.getByText("Saved. Send us this file.")).toBeVisible();
  return readFileSync(await download.path(), "utf8");
}

async function open(page: Page, text: string) {
  await page.goto("/?replay");
  await expect(page.locator("#title")).toHaveText("Watch a saved hunt");
  await page
    .getByLabel("Saved hunt")
    .setInputFiles({ name: "hunt.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(page.locator("#title")).not.toHaveText("Watch a saved hunt", { timeout: 40_000 });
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

test("F8 saves the hunt, and ?replay plays its last 20 seconds again", async ({ page }) => {
  await page.goto("/?seed=4&map=2&friends=0,1");
  await page.keyboard.press("F8");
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
  expect(file).toMatchObject({ format: 1, map: 2, seed: 4, friends: [0, 1] });
  expect(file.commit).toMatch(/^[0-9a-f]{7,}$|^dev$/);
  const steps = atob(file.inputs).length / 16;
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
