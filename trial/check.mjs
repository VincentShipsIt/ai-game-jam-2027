import { deepEqual, ok } from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox } from "@playwright/test";

const url = pathToFileURL(resolve(process.argv[2] ?? "trial/dist", "hunter.html"));
url.search = "?capture";
for (const engine of [chromium, firefox]) {
  // Firefox on macOS requires a profile registry even for an ephemeral profile.
  const profile =
    engine === firefox && process.platform === "darwin"
      ? mkdtempSync(resolve(tmpdir(), "hunter-"))
      : null;
  if (profile) {
    mkdirSync(resolve(profile, "Downloads"));
    for (const dir of ["Application Support", "Caches"])
      mkdirSync(resolve(profile, "Library", dir, "Firefox", "Profiles"), { recursive: true });
  }
  let browser;
  try {
    browser = await engine.launch(
      engine === chromium
        ? { args: ["--use-angle=default"] }
        : {
            env: profile
              ? { ...process.env, HOME: profile, CFFIXED_USER_HOME: profile }
              : process.env,
            firefoxUserPrefs: { "webgl.force-enabled": true },
          },
    );
    const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on("console", (m) => {
      if (m.type() === "error") {
        errors.push(m.text());
        console.error(m.text());
      }
    });
    page.on("request", (r) => requests.push(new URL(r.url()).pathname.split("/").at(-1)));
    await page.addInitScript(() => {
      window.attempts = [];
      const deny = (url) => {
        window.attempts.push(String(url));
        throw Error("Unexpected request");
      };
      window.fetch = deny;
      XMLHttpRequest.prototype.open = (_method, url) => deny(url);
    });
    await page.goto(url.href);
    const files = await page.evaluate(() => [
      location.href,
      ...Array.from(document.scripts, (s) => s.src),
    ]);
    deepEqual(files, [url.href, new URL("./hunter.js", url).href]);
    await page.waitForFunction(() => window.draw);
    const result = await page.evaluate(async () => {
      const { draw, asset, renderer, right, view, shots, motion, measure, startup } = window;
      const j = right.joints,
        g = right.gear;
      const pos = (node) => node.getWorldPosition(node.position.clone());
      let gripError = 0,
        limit = 0,
        ringError = 0,
        views = 0,
        when = "";
      for (const shot of shots) {
        for (const far of [false, true])
          for (const dark of [false, true]) {
            draw(shot.start + shot.length * 0.47, far, dark);
            if (renderer.domElement.toDataURL("image/jpeg").length < 12000)
              throw Error("Empty stage");
            const sample = motion(shot.start + shot.length * 0.47);
            if (sample.anchor && sample.name !== "Wrench") {
              const endpoint = sample.anchor.project(view);
              if (Math.max(Math.abs(endpoint.x), Math.abs(endpoint.y)) <= 1)
                throw Error("Free cable end inside camera");
            }
            views++;
          }
        for (let i = 0; i < 32; i++) {
          const t = shot.start + (shot.length * i) / 32;
          draw(t);
          for (const weapon of [g.sword, g.lance, g.pair.right, g.pair.left]) {
            if (!weapon.root.visible) continue;
            const tip = pos(weapon.tip).project(view);
            const extent = Math.max(Math.abs(tip.x), Math.abs(tip.y));
            if (extent > limit) {
              limit = extent;
              when = shot.name;
            }
            if (weapon.grip2)
              gripError = Math.max(gripError, pos(weapon.grip2).distanceTo(pos(j["grip-left"])));
          }
          if (g.rope.visible)
            ringError = Math.max(ringError, pos(g.rope).distanceTo(pos(g.reel.ring)));
        }
      }
      const mark = motion(shots.find((s) => s.name === "Heavy").start + 0.8);
      right.draw(mark);
      const held = pos(g.pair.right.tip);
      for (const s of shots) right.draw({ ...mark, name: s.name, progress: 0.63 });
      right.draw(mark);
      return {
        views,
        limit,
        when,
        gripError,
        ringError,
        seekError: held.distanceTo(pos(g.pair.right.tip)),
        startup,
        clips: asset.animations.map((a) => a.name),
        ...(await measure(renderer, asset)),
      };
    });
    console.log(
      JSON.stringify({ engine: engine.name(), version: browser.version(), requests, ...result }),
    );
    // Firefox does not emit Playwright request events for file URLs.
    deepEqual(await page.evaluate(() => window.attempts), []);
    if (engine === chromium || requests.length) deepEqual(requests, ["hunter.html", "hunter.js"]);
    ok(!errors.length, errors.join("\n"));
    ok(result.clips.length === 27);
    ok(result.limit < 1, "Weapon tip left camera");
    ok(
      result.gripError < 0.001 && result.ringError < 0.001 && result.seekError < 0.001,
      "Socket drift on sample or seek",
    );
  } finally {
    await browser?.close();
    if (profile) rmSync(profile, { recursive: true, force: true });
  }
}
