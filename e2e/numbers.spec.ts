import { expect, type Page, test } from "@playwright/test";
import { TOWNS } from "../playwright.config";
import {
  CARDS,
  EDGES,
  KILLERS,
  MOVES,
  type Report,
  STEPS,
  type StepName,
  VERSION,
  WEAPONS,
} from "../src/numbers/format";

interface Hunt {
  world: { outcome: string; time: number; giant: { plates: { broken: boolean }[] } };
  hall: { time: number } | null;
  skip(seconds: number): void;
  draw(ms: number): void;
}
const online = `http://localhost:${TOWNS}`;
const slow = { timeout: 60_000 };
const ABOUT =
  "We count how this game is played: how far you get, the moves you use, how well it runs, your kind of device and the site that led you here. This stays on our own server without your name or address, tied only to a code made from your town, and after 90 days only daily totals remain.";

const stepsOf = (r: Report) => STEPS.filter((_, i) => r.steps & (1 << i));
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const toggle = (page: Page) => page.getByRole("switch", { name: "Count my visits" });
const skip = (page: Page, seconds: number) =>
  page.evaluate((s) => (window as unknown as { hunt: Hunt }).hunt.skip(s), seconds);
const draw = (page: Page, count: number, ms: number) =>
  page.evaluate(
    ([count, ms]) => {
      for (let i = 0; i < count; i++) (window as unknown as { hunt: Hunt }).hunt.draw(ms);
    },
    [count, ms],
  );
/** What the browser does when the page goes away. */
const leave = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
const kept = (page: Page) => page.evaluate(() => Object.values({ ...sessionStorage }).join(""));
const ready = (page: Page) =>
  expect.poll(() => page.evaluate(() => localStorage.getItem("town")), slow).toBeTruthy();

/** Stands in for the part of the server that takes reports. */
async function listen(page: Page) {
  const got: { report: Report; key: string | undefined }[] = [];
  await page.route("**/api/numbers", (route) => {
    const request = route.request();
    got.push({ report: request.postDataJSON(), key: request.headers().authorization });
    return route.fulfill({ status: 204 });
  });
  return got;
}
/** Leaves until a report with this step has come. The first may be tried before the town is there. */
async function reportWith(page: Page, got: { report: Report }[], step: StepName) {
  await expect
    .poll(async () => {
      await leave(page);
      return got.some(({ report }) => stepsOf(report).includes(step));
    }, slow)
    .toBe(true);
  return got.findLast(({ report }) => stepsOf(report).includes(step))!.report;
}

test("a hunt played by the computer is reported, and the visit goes on over pages", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const got = await listen(page);
  await page.goto(`${online}/?bot&manual&seed=1&picture=light&from=check&utm_medium=x&fbclid=y`, {
    referer: "https://www.example.org/some/page",
  });
  expect(new URL(page.url()).search).toBe("?bot&manual&seed=1&picture=light");
  await ready(page);
  await draw(page, 3, 1000);
  await draw(page, 20, 16);
  await skip(page, 900);
  const played = await page.evaluate(() => {
    const { world, hall } = (window as unknown as { hunt: Hunt }).hunt;
    return {
      outcome: world.outcome,
      outside: Math.round(world.time),
      within: Math.round(hall!.time),
      plates: world.giant.plates.filter((p) => p.broken).length,
    };
  });
  expect(played.outcome).toBe("won");

  // The end of a hunt is sent without being asked for.
  await expect.poll(() => got.length, slow).toBeGreaterThan(0);
  const { report, key } = got[0];
  expect(key).toBe(`Bearer ${await page.evaluate(() => localStorage.getItem("town-key"))}`);
  expect(report).toMatchObject({
    format: 1,
    player: "computer",
    device: "desktop",
    site: "example.org",
    tag: "check",
    screen: 0,
    errors: [],
  });
  expect(report.version).toMatch(VERSION);
  expect(CARDS).toContain(report.card);
  expect(Number.isInteger(report.pixels)).toBe(true);
  expect(stepsOf(report)).toEqual(
    expect.arrayContaining(["opened", "hunt", "cut", "plate", "open", "inside", "heart", "fell"]),
  );
  expect(stepsOf(report)).not.toContain("out");
  expect(report.hunts).toHaveLength(1);
  const [hunt] = report.hunts;
  expect(hunt).toMatchObject({
    n: 0,
    map: 0,
    ending: "take",
    outside: played.outside,
    within: played.within,
    plates: played.plates,
  });
  expect(WEAPONS as readonly string[]).toContain(hunt.weapon);
  expect(hunt.moves).toHaveLength(MOVES.length);
  expect(sum(hunt.moves)).toBeGreaterThan(0);
  expect(hunt.deaths).toHaveLength(KILLERS.length);
  expect(report.places).toHaveLength(1);
  const [shore] = report.places;
  expect(shore).toMatchObject({ place: "shore", map: 0, longestGap: 1000 });
  expect(shore.gaps).toHaveLength(EDGES.length + 1);
  expect(shore.gaps[EDGES.indexOf(16.8)]).toBe(20);
  expect(sum(shore.gaps)).toBe(shore.pictures);
  expect(sum(shore.works)).toBe(shore.pictures);

  await page.getByRole("button", { name: "Walk out to the body" }).click(slow);
  await skip(page, 1);
  await draw(page, 5, 16);
  const out = await reportWith(page, got, "out");
  expect(out.hunts).toHaveLength(0);
  expect(out.places.map((p) => p.place)).toEqual(["calm"]);

  await page.goto(`${online}/?bot&manual&inside&seed=2&picture=light`);
  await skip(page, 2);
  await expect
    .poll(async () => {
      await leave(page);
      return got.some((g) => g.report.hunts.some((h) => h.n === 1));
    }, slow)
    .toBe(true);
  const again = got.at(-1)!.report;
  expect(again).toMatchObject({ visit: report.visit, site: "example.org", tag: "check" });
  expect(stepsOf(again)).toContain("again");

  await page.goto(`${online}/town.html`);
  const town = await reportWith(page, got, "town");
  expect(town.visit).toBe(report.visit);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(errors).toEqual([]);
});

test("the switch stops and starts the counting at once, and is remembered", async ({ page }) => {
  const got = await listen(page);
  await page.goto(`${online}/?manual&seed=1&picture=light`);
  await ready(page);
  await expect(page.getByText(ABOUT, { exact: true })).toBeVisible();
  const control = toggle(page);
  await expect(control).toBeChecked();
  await expect(page.locator("#numbers")).toContainText("On");
  const first = await reportWith(page, got, "opened");

  await control.click();
  await expect(control).not.toBeChecked();
  await expect(page.locator("#numbers")).toContainText("Off");
  expect(await kept(page)).toBe("");
  const sent = got.length;
  await leave(page);

  await page.reload();
  await expect(control).not.toBeChecked();
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await skip(page, 900);
  await page.waitForTimeout(2500);
  await leave(page);
  expect(got).toHaveLength(sent);
  expect(await kept(page)).toBe("");

  await page.goto(`${online}/?manual&seed=1&picture=light`);
  await control.focus();
  await page.keyboard.press("Space");
  await expect(control).toBeChecked();
  await expect
    .poll(async () => {
      await leave(page);
      return got.length;
    }, slow)
    .toBeGreaterThan(sent);
  const second = got.at(-1)!.report;
  expect(second.visit).not.toBe(first.visit);
  expect(second.hunts).toHaveLength(0);
});

test("a thumb works the switch too", async ({ browser }) => {
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await phone.newPage();
  const got = await listen(page);
  await page.goto(`${online}/?manual&seed=1&picture=light`);
  expect((await reportWith(page, got, "opened")).device).toBe("touch");
  const box = (await page.locator("#numbers label").boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(40);
  await page.getByText("Count my visits").tap();
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).tap();
  await expect(toggle(page)).toBeChecked();
  await phone.close();
});

for (const [name, value] of [
  ["doNotTrack", "1"],
  ["globalPrivacyControl", true],
] as const)
  test(`${name} stops all counting`, async ({ page }) => {
    const got = await listen(page);
    await page.addInitScript(
      ([name, value]) => Object.defineProperty(Navigator.prototype, name, { get: () => value }),
      [name, value] as const,
    );
    await page.goto(`${online}/?manual&seed=1&picture=light&inside`);
    await ready(page);
    await expect(toggle(page)).toBeDisabled();
    await expect(toggle(page)).not.toBeChecked();
    await expect(
      page.getByText("Your browser asks not to be counted, so you are not."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Start the hunt" }).click();
    await skip(page, 900);
    await page.waitForTimeout(2500);
    await leave(page);
    expect(got).toHaveLength(0);
    expect(await kept(page)).toBe("");
  });

test("without a server nothing is sent and there is no switch", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("/api/")) asked.push(r.url());
  });
  await page.goto("/?manual&seed=1&picture=light&inside");
  await expect(page.getByRole("button", { name: "Start the hunt" })).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  await expect(page.locator("#numbers")).toHaveCount(0);
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await skip(page, 900);
  await page.waitForTimeout(2500);
  await leave(page);
  expect(await kept(page)).toBe("");
  await page.goto("/town.html");
  await leave(page);
  expect(asked).toEqual([]);
});

test("a first visitor who comes by a marked link still makes a hunter", async ({ page }) => {
  // Only where the pages lead matters here, so nothing is drawn.
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  // One mark we know and one we do not, with and without a server.
  await page.goto("/?utm_source=news&fbclid=1");
  await expect(page).toHaveURL(/hunter\.html/, slow);
  await page.goto("/?something=else");
  await expect(page).toHaveURL(/hunter\.html/, slow);
  const got = await listen(page);
  await page.goto(`${online}/?from=trailer&something=else`);
  await expect(page).toHaveURL(/hunter\.html/, slow);
  expect((await reportWith(page, got, "opened")).tag).toBe("trailer");
});
