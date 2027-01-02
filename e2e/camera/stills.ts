/**
 * Pictures of moments in recorded hunts, drawn by the real game: the moment and an instant before.
 *
 *   bun e2e/camera/stills.ts <folder> <list.json>
 *
 * The list holds { name, hunt, step, before, text } for each picture: `hunt` is a file in
 * <folder>/hunts, `step` counts the steps of the rules and `before` how many of them lie between
 * the two pictures. They go to <folder>/stills.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readReplay } from "../../src/replay";
import { withBrowser } from "../faults/browser";

interface Still {
  name: string;
  hunt: string;
  step: number;
  before: number;
  text: string;
}
interface Hunt {
  world: { time: number };
  hall: { time: number } | null;
  view: object;
  skip(s: number): void;
  draw(ms: number): void;
}
/** Steps drawn before the first picture, so that the camera has settled as in the hunt. */
const SETTLE = 240;

const folder = resolve(process.argv[2]);
const list: Still[] = JSON.parse(readFileSync(process.argv[3], "utf8"));
mkdirSync(join(folder, "stills"), { recursive: true });

await withBrowser(async (browser, url) => {
  const take = async (hunt: string) => {
    const track = JSON.parse(readFileSync(join(folder, "hunts", `${hunt}.json`), "utf8"));
    // A replay knows no hand. The camera waits for a still hand, so it is told.
    const idle: number[] = [];
    let still = 9;
    for (const f of track.frames) {
      if (f.x || f.y) still = 0;
      if (!f.steps) continue;
      still += 1 / 60;
      idle.push(track.who === "person" ? still : 1e9);
    }
    // The game starts a replay at its marked fault. Here it starts at the beginning.
    const saved = JSON.parse(track.saved);
    const { steps } = readReplay(track.saved);
    saved.notes = [
      { step: 0, kind: "fault", data: { until: steps, seconds: 1 } },
      ...saved.notes.filter((n: { kind: string }) => n.kind !== "fault"),
    ];
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    page.on("pageerror", (e) => process.stderr.write(`page error: ${e.message}\n`));
    await page.goto(`${url}?replay&manual&picture=full`);
    await page.getByLabel("Saved hunt").setInputFiles({
      name: "hunt.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(saved)),
    });
    await page.waitForFunction(
      () => "hunt" in window && !document.querySelector('input[type="file"]'),
    );
    await page.evaluate((all) => {
      const { hunt } = window as unknown as { hunt: Hunt };
      const chase = Reflect.get(hunt.view, "chase") as { idle: number };
      const at = () => Math.round((hunt.hall ?? hunt.world).time * 60);
      Object.defineProperty(hunt.view, "idle", {
        set() {
          chase.idle = all[Math.max(0, at() - 1)] ?? 9;
        },
      });
      Object.assign(window, {
        goTo(step: number, settle: number) {
          if (at() < step - settle) hunt.skip((step - settle - at() - 0.5) / 60);
          for (let i = 0; i < 9999 && at() < step; i++) hunt.draw(1000 / 60 + 1e-6);
          return at();
        },
      });
    }, idle);
    const go = (step: number) =>
      page.evaluate(
        ([s, n]) => (window as unknown as { goTo(a: number, b: number): number }).goTo(s, n),
        [step, SETTLE],
      );
    const shots = list.filter((s) => s.hunt === hunt).sort((p, q) => p.step - q.step);
    for (const s of shots) {
      const pair: string[] = [];
      for (const step of [s.step - s.before, s.step]) {
        const at = await go(step);
        if (Math.abs(at - step) > 1) process.stderr.write(`${s.name}: step ${at}, not ${step}\n`);
        pair.push((await page.screenshot({ type: "jpeg", quality: 90 })).toString("base64"));
      }
      const sheet = await browser.newPage({ viewport: { width: 1920, height: 620 } });
      const names = [`${(s.before / 60).toFixed(2)} s earlier`, "the moment"];
      const halves = pair.map(
        (p, i) =>
          `<div style="position:relative"><img src="data:image/jpeg;base64,${p}"><b style="position:absolute;left:10px;top:8px;background:#000a;padding:4px 10px">${names[i]}</b></div>`,
      );
      await sheet.setContent(
        `<body style="margin:0;background:#111;color:#eee;font:24px sans-serif"><div style="display:flex">${halves.join("")}</div><div style="padding:12px 16px" id="text"></div></body>`,
      );
      await sheet.evaluate((t) => {
        document.getElementById("text")!.textContent = t;
      }, s.text);
      writeFileSync(
        join(folder, "stills", `${s.name}.jpg`),
        await sheet.screenshot({ type: "jpeg", quality: 88 }),
      );
      await sheet.close();
    }
    await page.close();
  };
  const todo = [...new Set(list.map((s) => s.hunt))];
  await Promise.all(
    [0, 1].map(async () => {
      for (let hunt = todo.shift(); hunt; hunt = todo.shift()) await take(hunt);
    }),
  );
});
