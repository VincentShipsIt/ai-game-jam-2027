import { expect, type Page, test } from "@playwright/test";
import type { Material, Object3D, Scene, WebGLRenderer } from "three";
import type { View } from "../src/render/scene";
import type { Fighter } from "../src/sim/fighter";
import type { Inside } from "../src/sim/inside";
import type { World } from "../src/sim/world";

interface Hunt {
  world: World;
  view: View;
  me: Fighter;
  hall: Inside | null;
  skip(seconds: number): void;
  draw(ms: number): void;
  onward(): void;
}
interface Played {
  /** Each place that was drawn, with the way it ended. */
  places: string[];
  late: string[];
  programs: number;
  friends: number;
}
type Watched = typeof globalThis & {
  hunt: Hunt;
  shaders: {
    play(limit: number, blows?: number): Played;
    onward(): void;
    portal(): Played;
    lighten(level: number): void;
  };
};

/** Runs in the page before the game. It notes every shader program and what asked for it. */
function watch() {
  const page = globalThis as Watched;
  const late: string[] = [];
  const drawn = new Set<Scene>();
  let scene: Scene | null = null;
  let newest = -1;
  let step = 0;
  let moment = "the start";
  let depth = 0;
  let fresh: string[] = [];
  let isNew = false;
  /** Counts the programs built since the last look. Their numbers only grow, also after a disposal. */
  let added = () => 0;
  let names: Map<Object3D, string> | null = null;

  /** Names of the fields that hold an object, because few objects carry a name of their own. */
  function owners() {
    const names = new Map<Object3D, string>();
    const seen = new Set<object>([page.hunt.world, page.hunt.view.scene]);
    const look = (value: unknown, path: string, left: number) => {
      if (!value || typeof value !== "object" || seen.has(value) || left < 0) return;
      seen.add(value);
      if (ArrayBuffer.isView(value) || value instanceof Node) return;
      const thing = value as Object3D & { isWebGLRenderer?: boolean; isVector3?: boolean };
      if (thing.isObject3D) {
        if (path) names.set(thing, path);
        return;
      }
      if (thing.isWebGLRenderer || thing.isVector3) return;
      const entries =
        value instanceof Map || value instanceof Set
          ? [...value.values()].entries()
          : Object.entries(value);
      for (const [key, inner] of entries) {
        if (["renderer", "world", "g", "hall", "friend"].includes(String(key))) continue;
        look(inner, path ? `${path}.${key}` : String(key), left - 1);
      }
    };
    look(page.hunt.view, "", 7);
    return names;
  }
  function pathOf(object: Object3D) {
    names ??= owners();
    const parts: string[] = [];
    for (let o: Object3D | null = object; o; o = o.parent) {
      const own = o.name || names.get(o);
      if (own) {
        parts.unshift(own);
        if (names.has(o)) break;
      } else parts.unshift(o.parent ? `${o.type}[${o.parent.children.indexOf(o)}]` : o.type);
    }
    return parts.join("/");
  }
  function describe(material: Material, object: Object3D, isShadow: boolean) {
    const { geometry } = object as Object3D & {
      geometry?: { type: string; attributes: { position?: { count: number } } };
    };
    const shape = geometry
      ? `, ${geometry.type} with ${geometry.attributes.position?.count ?? 0} vertices`
      : "";
    const kind = material.type + (material.transparent ? " (transparent)" : "");
    const pass = isShadow ? " in the shadow map" : depth > 1 ? " in the reflection" : "";
    return `${kind}${pass} on ${pathOf(object)}${shape}`;
  }

  const devtools = new EventTarget();
  devtools.addEventListener("observe", (e) => {
    const renderer = (e as CustomEvent<WebGLRenderer & { isWebGLRenderer?: boolean }>).detail;
    if (!renderer.isWebGLRenderer) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    // Three.js builds and counts its programs whether or not pixels follow. Without a graphics
    // card, drawing even the first picture of each place would take too long.
    const nothing = () => {};
    Object.assign(gl, {
      drawArrays: nothing,
      drawElements: nothing,
      drawArraysInstanced: nothing,
      drawElementsInstanced: nothing,
      drawRangeElements: nothing,
      blitFramebuffer: nothing,
      clear: nothing,
    });
    const many = gl.getExtension("WEBGL_multi_draw");
    if (many)
      Object.assign(many, {
        multiDrawArraysWEBGL: nothing,
        multiDrawElementsWEBGL: nothing,
        multiDrawArraysInstancedWEBGL: nothing,
        multiDrawElementsInstancedWEBGL: nothing,
      });
    added = () => {
      let count = 0;
      for (const { id } of renderer.info.programs ?? [])
        if (id > newest) {
          newest = id;
          count++;
        }
      return count;
    };
    const render = renderer.render.bind(renderer);
    renderer.render = (root, camera) => {
      if (depth === 0 && (root as Scene).isScene) {
        scene = root as Scene;
        isNew = !drawn.has(scene);
      }
      depth++;
      render(root, camera);
      depth--;
    };
    const direct = renderer.renderBufferDirect.bind(renderer);
    renderer.renderBufferDirect = (camera, root, geometry, material, object, group) => {
      direct(camera, root, geometry, material, object, group);
      if (added() > 0 && !isNew) fresh.push(describe(material, object, !root));
    };
  });
  Object.assign(window, { __THREE_DEVTOOLS__: devtools });

  function place() {
    const { hall, world } = page.hunt;
    if (hall) return "carried" in hall ? "hollow" : "inside";
    return world.outcome === "calm" ? "body" : "hunt";
  }
  function draw(ms: number) {
    fresh = [];
    names = null;
    scene = null;
    page.hunt.draw(ms);
    const here = scene as Scene | null;
    if (!here) throw new Error("nothing was drawn");
    if (added() > 0) fresh.push("a program built outside of any draw");
    if (isNew) {
      drawn.add(here);
      // Look at everything, so that the check does not depend on where the camera points.
      here.traverse((o) => {
        o.frustumCulled = false;
      });
      return;
    }
    for (const what of fresh) late.push(`${what}, at step ${step} of the ${place()}: ${moment}`);
  }

  /** Plays until this place ends or the hunter leaves it, or for `blows` steps after the first blow. */
  function play(limit: number, blows = 0): Played {
    const { hunt } = page;
    const here = hunt.hall ?? hunt.world;
    const name = place();
    late.length = 0;
    step = 0;
    moment = "the first frame";
    draw(0);
    const known = new Set<string>();
    let since = 0;
    let after = 0;
    let last = "";
    let struck = false;
    while (step < limit && here.outcome !== "lost" && (hunt.hall ?? hunt.world) === here) {
      if (hunt.hall && here.outcome !== "fighting") break;
      hunt.skip(1 / 60);
      step++;
      since++;
      if ((hunt.hall ?? hunt.world) !== here) break;
      let due = false;
      for (const e of here.events as { type: string; who?: number }[]) {
        if (e.who !== undefined && e.who !== hunt.me.id) continue;
        const { move, to, part, feel } = e as Record<string, unknown>;
        const what = [e.type, move, to, part, feel].filter(Boolean).join(" ");
        last = `, after "${what}"`;
        if (blows && e.type === "blow") {
          limit = step + blows;
          blows = 0;
          struck = true;
        }
        // The first of each kind is drawn at once, and again a little later.
        if (known.has(what)) continue;
        known.add(what);
        after = step + 6;
        due = true;
      }
      const where = hunt.hall ? `area ${hunt.hall.area}` : `giant ${hunt.world.giant.mood}`;
      const now = `hunter ${hunt.me.state}, ${where}, ${here.outcome}`;
      if (!known.has(now)) {
        known.add(now);
        due = true;
      }
      if (!due && since < 20 && step !== after) continue;
      moment = now + last;
      draw(Math.min(100, (since * 1000) / 60));
      since = 0;
    }
    return result(`${name}: ${struck ? "first blows" : here.outcome}`);
  }
  function result(ended: string): Played {
    const { view, world } = page.hunt;
    return {
      places: [ended],
      late: [...late],
      programs: view.renderer.info.programs?.length ?? 0,
      friends: world.friends.filter((f) => f.state !== "away").length,
    };
  }
  /** What only a person sees: the portal waits, the company fills it and it opens. */
  function portal(): Played {
    const { hunt } = page;
    const { world, view } = hunt;
    late.length = 0;
    step = 0;
    moment = "the giant is calm";
    draw(0);
    const run = (steps: number, what: string) => {
      moment = what;
      for (let i = 0; i < steps; i += 10) {
        // Otherwise the computer climbs into the body meanwhile.
        world.stepOut(hunt.me);
        hunt.skip(10 / 60);
        step += 10;
        draw(100);
      }
    };
    run(20, "the giant is calm");
    view.isWaiting = true;
    world.fillPortal();
    run(120, "the company carries goods to the portal");
    view.isWaiting = false;
    world.portalOpen = true;
    run(40, "the portal is open");
    return result(hunt.hall ? "portal: missed" : "portal: open");
  }
  /** A slow computer gets a lighter picture. That one picture may build, the next ones may not. */
  function lighten(level: number) {
    Object.assign(page.hunt.view.quality, { level });
    draw(0);
    late.length = 0;
  }
  page.shaders = { play, portal, lighten, onward: () => page.hunt.onward() };
}

const LIMIT = 60 * 600;

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(watch);
  await page.goto(`/?manual&picture=full&${query}`);
  await page.waitForFunction(() => "hunt" in window);
  return errors;
}
const play = (page: Page, limit = LIMIT, blows = 0) =>
  page.evaluate(([l, b]) => (globalThis as Watched).shaders.play(l, b), [limit, blows]);
const onward = (page: Page) => page.evaluate(() => (globalThis as Watched).shaders.onward());
const portal = (page: Page) => page.evaluate(() => (globalThis as Watched).shaders.portal());

function check(all: Played[], places: string[], errors: string[]) {
  expect(errors).toEqual([]);
  expect(all.flatMap((p) => p.places)).toEqual(places);
  for (const p of all) expect(p.programs).toBeGreaterThan(0);
  const late = all.flatMap((p) => p.late);
  expect(late, `shaders built while playing:\n${late.join("\n")}`).toEqual([]);
}

test("no shader is built on the way to the first blows at Breakpalm", { tag: "@quick" }, async ({
  page,
}) => {
  const errors = await open(page, "bot&seed=1&map=0");
  check([await play(page, 60 * 60, 60 * 3)], ["hunt: first blows"], errors);
});

for (const [map, name, choice] of [
  [0, "Breakpalm", "take"],
  [1, "Keelpicker", "spare"],
  [2, "Hushbill", "take"],
] as const)
  test(`no shader is built while playing ${name}, from the hunt to the portal`, async ({
    page,
  }) => {
    const errors = await open(
      page,
      `bot=${choice}&seed=1&map=${map}${map === 2 ? "&friends=0,1" : ""}`,
    );
    const all = [await play(page), await play(page)];
    await onward(page);
    all.push(await play(page), await play(page));
    await onward(page);
    all.push(await portal(page));
    if (map === 2) expect(all[0].friends).toBeGreaterThan(0);
    check(
      all,
      ["hunt: won", `inside: ${choice}`, "body: calm", "hollow: out", "portal: open"],
      errors,
    );
  });

test("no shader is built after a hunt that starts from the menu", async ({ page }) => {
  const errors = await open(page, "seed=1&map=0");
  // The menu draws first, with one light fewer than the hunt.
  const first = await play(page, 0);
  await onward(page);
  const all = [first, await play(page, 60 * 60, 60 * 3)];
  check(all, ["hunt: fighting", "hunt: first blows"], errors);
});

test("no shader is built after the picture became lighter", async ({ page }) => {
  const errors = await open(page, "bot&seed=1&map=0");
  const all = [await play(page, 0)];
  for (const level of [2, 3]) {
    await page.evaluate((l) => (globalThis as Watched).shaders.lighten(l), level);
    all.push(await play(page, level === 2 ? 60 * 5 : 60 * 60, level === 2 ? 0 : 60 * 3));
  }
  check(all, ["hunt: fighting", "hunt: fighting", "hunt: first blows"], errors);
});
