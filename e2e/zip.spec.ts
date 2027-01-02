import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";

interface Hunt {
  world: { time: number; map: number; outcome: string };
  hall: { time: number; area: number; outcome: string } | null;
  me: { state: string; pos: { x: number; y: number; z: number } };
  controls: { active: boolean };
  hold(still: boolean): void;
  skip(seconds: number): void;
  draw(ms: number): void;
}

/** Set by `bun run zip:play`. The other checks run without a ZIP. */
const ZIP = process.env.GAME_ZIP;
let folder = "";
// Each browser has its own rules for pages opened from a folder.
if (process.env.GAME_BROWSER === "firefox")
  test.use({
    browserName: "firefox",
    launchOptions: {
      args: [],
      // The check machines have no graphics card. Firefox then draws with the software of Windows.
      firefoxUserPrefs: process.env.CI
        ? { "webgl.force-enabled": true, "webgl.angle.force-warp": true }
        : {},
    },
  });
test.skip(!ZIP, "Needs the ZIP: bun run zip:play");
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "goliath-falls-"));
  // The tar of Windows and macOS reads ZIP files. The one of Linux does not.
  if (process.platform === "linux") execFileSync("unzip", ["-q", ZIP!, "-d", folder]);
  else execFileSync("tar", ["-xf", ZIP!, "-C", folder]);
});
test.afterAll(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
});

test("the unpacked ZIP plays from the first page to the end, without internet", async ({
  page,
  context,
}, info) => {
  test.setTimeout(900_000);
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("request", (r) => {
    if (!/^(file|data|blob):/.test(r.url())) wrong.push(r.url());
  });
  await context.setOffline(true);
  // Which pages made 3D. The console still tells it after the page is gone.
  const made: string[] = [];
  page.on("console", (m) => m.text().startsWith("3D on ") && made.push(m.text()));
  await page.addInitScript(() => {
    const make = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      console.debug(`3D on ${location.pathname.split("/").at(-1)}`);
      return Reflect.apply(make, this, args);
    } as typeof make;
  });

  await page.goto(pathToFileURL(join(folder, "index.html")).href);
  await expect(page).toHaveURL(/hunter\.html$/);
  await expect.poll(() => made, { timeout: 60_000 }).toContain("3D on hunter.html");
  // All of a page is one script here. The hunt in it must still wait until the page wants it.
  expect(made).not.toContain("3D on index.html");
  await page.getByLabel("Name").fill("Ren");
  await page.getByRole("button", { name: "Join the company" }).click();
  await expect(page).toHaveURL(/index\.html$/);
  await expect.poll(() => made, { timeout: 60_000 }).toContain("3D on index.html");
  // Without 3D the page says so. That is the computer, not the ZIP.
  await expect(page.locator("#title"), "this browser has 3D").not.toHaveText("No 3D here");
  await page.getByRole("link", { name: "Your town" }).click();
  await expect(page.locator("#title")).toHaveText("Ren's town");
  await page.getByRole("link", { name: "Go to the hunt" }).click();

  // The computer plays what a person plays: same menus, same rewards, same way to the next land.
  const told: string[] = [];
  let seconds = 0;
  const title = page.locator("#title");
  /** Where the game stands. Without it a check that gets stuck on another computer says nothing. */
  const stand = () =>
    page.evaluate(() => {
      const { hunt } = window as unknown as { hunt: Hunt };
      const { world, hall, me } = hunt;
      return JSON.stringify({
        map: world.map,
        outcome: world.outcome,
        time: Math.round(world.time),
        hall: hall && { area: hall.area, outcome: hall.outcome, time: Math.round(hall.time) },
        me: [me.state, ...[me.pos.x, me.pos.y, me.pos.z].map(Math.round)],
      });
    });
  for (let part = 0; part < 40; part++) {
    await expect(page.locator("#menu"))
      .toBeVisible({ timeout: 60_000 })
      .catch(async (error) => {
        process.stdout.write(
          `${told.join("\n")}\nStuck at ${await stand()}\n${wrong.join("\n")}\n`,
        );
        throw error;
      });
    // The menu stands in the page before its program has run.
    await page.waitForFunction(() => "hunt" in window, undefined, { timeout: 60_000 });
    const now = (await title.textContent())!;
    told.push(`${Math.floor(seconds / 60)} min ${Math.floor(seconds % 60)} s: ${now}`);
    if (now === "Every land is free") break;
    const isNewPage = /^(Hunt again|Step out)$/.test((await page.locator("#play").textContent())!);
    await page.locator("#play").click();
    if (isNewPage) {
      await page.waitForFunction(
        () => document.querySelector("#title")?.textContent === "Goliath Falls",
      );
      continue;
    }
    const began = Date.now();
    const run = await page.evaluate(async () => {
      const { hunt } = window as unknown as { hunt: Hunt };
      const clock = () => hunt.world.time + (hunt.hall?.time ?? 0);
      hunt.hold(true);
      let played = 0;
      let rounds = 0;
      for (let i = 0; i < 400; i++) {
        const before = clock();
        rounds++;
        const { hall } = hunt;
        // The mouse is nobody's, so the picture must not play a step by itself.
        hunt.controls.active = false;
        hunt.skip(5);
        if (hunt.hall === hall) played += clock() - before;
        if (i && clock() === before) break;
        // The town is looked at once a second.
        hunt.draw(1001);
        await new Promise((go) => setTimeout(go));
      }
      hunt.hold(false);
      return { played, rounds };
    });
    seconds += run.played;
    told.push(
      `  played ${Math.round(run.played)} s in ${run.rounds} rounds, ${Math.round((Date.now() - began) / 1000)} s here`,
    );
  }
  await info.attach("the way through", { body: told.join("\n"), contentType: "text/plain" });
  process.stdout.write(`${told.join("\n")}\n`);
  await expect(title).toHaveText("Every land is free");
  expect(wrong).toEqual([]);
});
