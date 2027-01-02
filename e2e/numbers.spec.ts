import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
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
import { isHunting, openHunt } from "./hunt";

interface Hunt {
  world: { outcome: string; time: number; giant: { plates: { broken: boolean }[] } };
  hall: { time: number } | null;
  skip(seconds: number): void;
  draw(ms: number): void;
}
const online = `http://localhost:${TOWNS}`;
const slow = { timeout: 60_000 };
const ABOUT =
  "We count how you play, how well it runs, your kind of device and the site you came from. It stays on our own server without your name or address, only with a code made from your town. After 90 days only daily totals stay.";

const stepsOf = (r: Report) => STEPS.filter((_, i) => r.steps & (1 << i));
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const fought = (r: Report) => sum(r.hunts.map((h) => h.outside + h.within));
const LEEWAY_OF_THE_SERVER = 60;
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

/** The switch stands behind one small word. */
const open = (page: Page) => page.locator("#numbers summary").click(slow);
/** After a click or a redirect. A slow computer starts the new page's program late. */
async function arrive(page: Page, at: RegExp) {
  await expect(page).toHaveURL(at, slow);
  await page.waitForLoadState();
}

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
  await openHunt(
    page,
    `${online}/?bot&manual&seed=1&picture=light&from=check&utm_medium=x&fbclid=y`,
    { referer: "https://www.example.org/some/page" },
  );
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
  const skippedSecondsInTheFirstReport = fought(report);
  expect(skippedSecondsInTheFirstReport).toBe(played.outside + played.within);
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
  // What has arrived is not sent again, so a later report with this step may hold no places.
  const outside = () => got.map((g) => g.report).filter((r) => stepsOf(r).includes("out"));
  await expect
    .poll(async () => {
      await leave(page);
      return [...new Set(outside().flatMap((r) => r.places.map((p) => p.place)))];
    }, slow)
    .toEqual(["calm"]);
  expect(outside().flatMap((r) => r.hunts)).toHaveLength(0);

  await openHunt(page, `${online}/?bot&manual&inside&seed=2&picture=light`);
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
  const growthAfterTheFirstReport = Math.max(...got.slice(1).map((g) => fought(g.report)));
  expect(growthAfterTheFirstReport).toBeLessThan(LEEWAY_OF_THE_SERVER);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(errors).toEqual([]);
});

test("the switch stops and starts the counting at once, and is remembered", async ({ page }) => {
  const got = await listen(page);
  await openHunt(page, `${online}/?manual&seed=1&picture=light`);
  await ready(page);
  await expect(page.getByText("Privacy", { exact: true })).toBeVisible();
  await expect(page.getByText(ABOUT, { exact: true })).not.toBeVisible();
  await open(page);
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
  await isHunting(page);
  await open(page);
  await expect(control).not.toBeChecked();
  await page.getByRole("button", { name: "Start the hunt" }).click();
  await skip(page, 900);
  await page.waitForTimeout(2500);
  await leave(page);
  expect(got).toHaveLength(sent);
  expect(await kept(page)).toBe("");

  await openHunt(page, `${online}/?manual&seed=1&picture=light`);
  await page.locator("#numbers summary").focus();
  await page.keyboard.press("Enter");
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
  await openHunt(page, `${online}/?manual&seed=1&picture=light`);
  expect((await reportWith(page, got, "opened")).device).toBe("touch");
  await page.getByText("Privacy", { exact: true }).tap();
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
    await openHunt(page, `${online}/?manual&seed=1&picture=light&inside`);
    await ready(page);
    await open(page);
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
  await openHunt(page, "/?manual&seed=1&picture=light&inside");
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

/** Only where the pages lead and what they hold matters in these, so little is drawn. */
const drawSeldom = (page: Page) =>
  page.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => window.setTimeout(() => next(draw), 200);
  });

/** A town on the server, with a hunter if a name is given. */
async function makeTown(request: APIRequestContext, name?: string) {
  const { key, town } = await (await request.post(`${online}/api/new`)).json();
  if (!name) return { key, town };
  const joined = await request.post(`${online}/api/hunter`, {
    headers: { authorization: `Bearer ${key}` },
    data: { name, dye: "moss" },
  });
  expect(joined.ok()).toBe(true);
  return { key, town: (await joined.json()).town };
}
/** How often the page asks the server for a new town. */
function countNewTowns(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => r.url().endsWith("/api/new") && asked.push(r.url()));
  return asked;
}

test("a new visitor is sent on before the hunt is loaded", { tag: "@quick" }, async ({ page }) => {
  await drawSeldom(page);
  // The console still tells what a page did after that page is gone.
  const notes: string[] = [];
  page.on("console", (m) => m.text().startsWith("noted ") && notes.push(m.text().slice(6)));
  await page.addInitScript(() => {
    const note = (what: string) => console.debug(`noted ${what} on ${location.pathname}`);
    const make = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      if (String(args[0]).startsWith("webgl")) note("3D");
      return Reflect.apply(make, this, args);
    } as typeof make;
    let hunt: unknown;
    Object.defineProperty(window, "hunt", {
      get: () => hunt,
      set(made) {
        note("the hunt");
        hunt = made;
      },
    });
  });
  const asked = countNewTowns(page);
  await page.goto(`${online}/`);
  await arrive(page, /hunter\.html/);
  await ready(page);
  await expect.poll(() => notes, slow).toContain("3D on /hunter.html");
  expect(notes.filter((note) => !note.endsWith("/hunter.html"))).toEqual([]);
  expect(asked).toHaveLength(1);
});

test("the site and the mark that led a new visitor here are in the first report", async ({
  page,
}) => {
  await drawSeldom(page);
  const got = await listen(page);
  await page.goto(`${online}/?from=trailer&something=else`, {
    referer: "https://www.example.org/some/page",
  });
  await arrive(page, /hunter\.html$/);
  await reportWith(page, got, "opened");
  expect(got[0].report).toMatchObject({ site: "example.org", tag: "trailer" });
  // The address of the first page, as it was when it led on.
  expect(await page.evaluate(() => document.referrer)).toBe(`${online}/?something=else`);
});

test("a new visitor who switched the counting off before stays uncounted", async ({ page }) => {
  await drawSeldom(page);
  const got = await listen(page);
  await page.addInitScript(() => localStorage.setItem("numbers", "off"));
  await page.goto(`${online}/?from=trailer`);
  await arrive(page, /hunter\.html$/);
  await ready(page);
  await page.waitForTimeout(1500);
  await leave(page);
  expect(got).toHaveLength(0);
  expect(await kept(page)).toBe("");
});

test("a known hunter starts the hunt without waiting for the server", async ({ page, request }) => {
  const { key, town } = await makeTown(request, "Ren");
  await page.addInitScript(
    ([key, town]) => {
      localStorage.setItem("town-key", key);
      localStorage.setItem("town", town);
    },
    [key, JSON.stringify(town)],
  );
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/town", async (route) => {
    await held;
    await route.continue();
  });
  const scripts: string[] = [];
  page.on("request", (r) => r.url().endsWith(".js") && scripts.push(r.url().split("/").at(-1)!));
  await openHunt(page, `${online}/`);
  // The page names each script of the hunt, so none waits until another one has arrived.
  const html = await (await request.get(`${online}/`)).text();
  expect(scripts.length).toBeGreaterThan(1);
  expect(scripts.filter((name) => !html.includes(name))).toEqual([]);

  await page.getByRole("button", { name: "Start the hunt" }).click();
  await skip(page, 1);
  const time = () => page.evaluate(() => (window as unknown as { hunt: Hunt }).hunt.world.time);
  expect(await time()).toBeGreaterThan(0);
  expect(page.url()).toBe(`${online}/`);
  release();
});

test("a link to a town opens it on the first page, with and without a hunter", async ({
  page,
  request,
}) => {
  const ren = await makeTown(request, "Ren");
  const empty = await makeTown(request);
  const asked = countNewTowns(page);
  const key = () => page.evaluate(() => localStorage.getItem("town-key"));
  await openHunt(page, `${online}/#town=${ren.key}`);
  expect(page.url()).toBe(`${online}/`);
  expect(await key()).toBe(ren.key);

  // The browser knows a hunter now, but not one of the town in this link.
  page.once("dialog", (d) => d.accept());
  await page.goto(`${online}/index.html#town=${empty.key}`);
  await arrive(page, /hunter\.html$/);
  expect(await key()).toBe(empty.key);
  expect(asked).toHaveLength(0);
});

test("a first visitor who comes by a marked link still makes a hunter", async ({ page }) => {
  await drawSeldom(page);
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

test("a first visitor sees the switch before anything is sent, and one choice holds everywhere", async ({
  page,
  request,
}) => {
  await drawSeldom(page);
  // Only whoever has a key waits on the first page for the town. Everyone else is sent on at once.
  const { key } = await makeTown(request);
  await page.addInitScript((key) => localStorage.setItem("town-key", key), key);
  const got = await listen(page);
  // Remembers from which page each report left, also while that page goes away, and whether the word
  // was there.
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    const noting = (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).endsWith("/api/numbers")) {
        const from = localStorage.getItem("sent-from") ?? "";
        const has = document.querySelector("#numbers summary")?.getClientRects().length;
        localStorage.setItem("sent-from", `${from} ${has ? "" : "unseen:"}${location.pathname}`);
      }
      return send(url, init);
    };
    Object.assign(window, { fetch: noting });
  });
  const sentFrom = () => page.evaluate(() => localStorage.getItem("sent-from") ?? "");
  // Holds the town back, so that the first page is on the screen for a while before it leads on.
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/town", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${online}/`);
  await page.waitForTimeout(1000);
  release();
  await arrive(page, /hunter\.html/);
  await expect(page.getByText("Privacy", { exact: true })).toBeInViewport();
  await reportWith(page, got, "opened");
  expect(await sentFrom()).toMatch(/^( \/hunter\.html)+$/);

  await open(page);
  await expect(page.getByText(ABOUT, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(toggle(page)).toBeChecked();
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  const sent = await sentFrom();
  await page.getByLabel("Name").fill("Ren");
  await page.getByRole("button", { name: "Join the company" }).click();
  await arrive(page, /index\.html/);
  await open(page);
  await expect(toggle(page)).not.toBeChecked();
  const seen = () => page.evaluate(() => localStorage.getItem("numbers-seen"));
  await expect.poll(seen, slow).toBe("yes");
  await leave(page);

  await page.getByRole("link", { name: "Your town" }).click();
  await arrive(page, /town\.html/);
  await expect(page.locator("#title")).toHaveText("Ren's town", slow);
  await expect(page.locator("#numbers")).toHaveCount(0);
  await leave(page);
  expect(await sentFrom()).toBe(sent);

  await page.getByRole("link", { name: "Go to the hunt" }).click();
  await arrive(page, /index\.html/);
  await open(page);
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).click();
  await expect(toggle(page)).toBeChecked();
  // A visitor who is known stays on the first page, and it reports.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await ready(page);
  await expect
    .poll(async () => {
      await leave(page);
      return sentFrom();
    }, slow)
    .toMatch(/index\.html$/);
});

for (const [width, height] of [
  [1280, 720],
  [844, 390],
  [390, 844],
])
  for (const path of ["hunter.html", "town.html"])
    test(`who begins on ${path} finds the word at ${width} by ${height}`, async ({ page }) => {
      await drawSeldom(page);
      await page.setViewportSize({ width, height });
      const got = await listen(page);
      await page.goto(`${online}/${path}`);
      await expect(page.getByText("Privacy", { exact: true })).toBeInViewport({ ratio: 1 });
      await open(page);
      await expect(page.getByText(ABOUT, { exact: true })).toBeInViewport({ ratio: 1 });
      await toggle(page).click();
      await expect(toggle(page)).not.toBeChecked();
      const sent = got.length;
      await ready(page);
      await page.waitForTimeout(1500);
      await leave(page);
      expect(got).toHaveLength(sent);
    });

test("when the server has closed a visit, a new one begins", async ({ page }) => {
  await drawSeldom(page);
  const visits: number[] = [];
  await page.route("**/api/numbers", (route) => {
    visits.push(route.request().postDataJSON().visit);
    return route.fulfill({ status: visits.length === 1 ? 410 : 204 });
  });
  await page.goto(`${online}/town.html`);
  await expect
    .poll(async () => {
      await leave(page);
      return visits.length;
    }, slow)
    .toBeGreaterThan(1);
  expect(visits[1]).not.toBe(visits[0]);
});

test("a saved hunt opens in a fresh browser, stays there and is not counted", async ({ page }) => {
  const got = await listen(page);
  await page.goto(`${online}/?replay`);
  await expect(page.locator("#title")).toHaveText("Watch a saved hunt", slow);
  // The town answers late. Nobody may be sent on to the hunter's page then.
  await ready(page);
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).search).toBe("?replay");
  await expect(page.locator("#title")).toHaveText("Watch a saved hunt");
  await expect(toggle(page)).toHaveCount(0);
  await leave(page);
  expect(got).toHaveLength(0);
});
