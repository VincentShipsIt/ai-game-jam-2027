// Runs inside the measured page, before the game. It holds the clocks still and times each frame.
import type { WebGLRenderer } from "three";
import type { View } from "../../src/render/scene";
import type { Fighter } from "../../src/sim/fighter";
import type { Inside } from "../../src/sim/inside";
import type { World } from "../../src/sim/world";

export interface Hunt {
  world: World;
  view: View;
  me: Fighter;
  hall: Inside | null;
  skip(seconds: number): void;
  draw(ms: number): void;
}

export type Moment = "start" | "company" | "rip" | "fall" | "guards" | "loose";
export interface Found {
  step: number;
  what: string;
}
export type Search = Record<string, Found | { failed: string }>;

export interface Plan {
  /** Rule steps skipped before the first drawn frame. */
  skip: number;
  warm: number;
  warmMs: number;
  frames: number;
  ms: number;
  /** Count draw calls without handing them to the graphics card. */
  countOnly?: boolean;
}
export interface Frames {
  rules: number[];
  render: number[];
  cpu: number[];
  /** Clock time per frame of each block of frames drawn back to back. */
  blocks: number[];
  short: number[];
  /** The clock time per frame of the block each frame was in. */
  pace: number[];
  steps: number[];
  calls: number[];
  triangles: number[];
  programs: NewPrograms[];
}
export interface NewPrograms {
  frame: number;
  added: number;
}
export interface Counts {
  programs: number;
  geometries: number;
  textures: number;
  width: number;
  height: number;
}
export interface Played extends Counts {
  frames: Frames;
}
export interface Probe {
  ready(): boolean;
  find(moments: Moment[], limit: number): Search;
  prepare(plan: Plan): void;
  play(plan: Plan, pattern: number[]): Played;
  company(): number;
}
export type Probed = typeof globalThis & { probe: Probe; hunt?: Hunt };

const page = globalThis as Probed;
const DAY = Date.UTC(2027, 0, 2);

// Everything that would differ between two replays is fixed here.
let state = 0x2f6e2b1;
Math.random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
Date.now = () => DAY;
// The game adds frame times to the clock it read at the start. A fixed start keeps the rounding,
// and with it the frame that carries each rule step, the same in every repeat.
const now = performance.now.bind(performance);
performance.now = () => 1000;
// The game draws one frame by itself even with `?manual`, and the town page draws on its own.
let waiting: FrameRequestCallback[] = [];
window.requestAnimationFrame = (f) => waiting.push(f);
window.cancelAnimationFrame = () => {};
// Timers follow the wall clock, so they would land on a different frame each time.
Object.assign(window, { setTimeout: () => 0, setInterval: () => 0 });

let seen: WebGLRenderer | null = null;
const devtools = new EventTarget();
devtools.addEventListener("observe", (e) => {
  const thing = (e as CustomEvent<WebGLRenderer & { isWebGLRenderer?: boolean }>).detail;
  if (thing.isWebGLRenderer) seen = thing;
});
Object.assign(window, { __THREE_DEVTOOLS__: devtools });

let clock = 1000;
let rules = 0;
let render = 0;
let steps = 0;
let depth = 0;
let timed = false;
const wrapped = new WeakSet<object>();

function watchRules(place: { step(): void } | null) {
  if (!place || wrapped.has(place)) return;
  wrapped.add(place);
  const step = place.step.bind(place);
  place.step = () => {
    steps++;
    if (!timed) return step();
    const from = now();
    step();
    rules += now() - from;
  };
}

function watchRender(renderer: WebGLRenderer) {
  renderer.info.autoReset = false;
  if (wrapped.has(renderer)) return;
  wrapped.add(renderer);
  const draw = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    // The reflection draws from inside the outer call.
    if (!timed || depth > 0) return draw(scene, camera);
    depth++;
    const from = now();
    draw(scene, camera);
    render += now() - from;
    depth--;
  };
}

function rendererOf() {
  const r = page.hunt?.view.renderer ?? seen;
  if (!r) throw new Error("this page draws nothing in 3D");
  return r;
}

function drawFrame(ms: number) {
  if (page.hunt) return page.hunt.draw(ms);
  clock += ms;
  const now = waiting;
  waiting = [];
  for (const f of now) f(clock);
}

function skip(count: number) {
  for (let i = 0; i < count; i++) page.hunt?.skip(1 / 60);
}

function find(moments: Moment[], limit: number): Search {
  const hunt = page.hunt;
  if (!hunt) throw new Error("the page has no `window.hunt`");
  const found: Search = {};
  const open = new Set(moments);
  const hit = (m: Moment, step: number, what: string) => {
    if (open.delete(m)) found[m] = { step, what };
  };
  hit("start", 0, "the first step");
  const { world } = hunt;
  const place = hunt.hall ?? world;
  const inside = !!hunt.hall;
  // A fixed number, because the plates hold only so many hooks however large the company is.
  const crew = Math.min(10, world.fighters.length);
  let most = 0;
  let best = 0;
  let step = 0;
  while (open.size > 0 && step < limit && place.outcome === "fighting") {
    hunt.skip(1 / 60);
    step++;
    if (!!hunt.hall !== inside) break;
    if (hunt.hall) {
      const { hall } = hunt;
      if (hall.events.some((e) => e.type === "loose"))
        hit("loose", step, "first goods pulled loose");
      if (open.has("guards")) {
        let awake = 0;
        for (const s of hall.spirits)
          if (s.area === hall.area && s.alive && s.mood !== "wait" && s.mood !== "rise") awake++;
        if (awake > most) {
          most = awake;
          best = step;
        }
      }
      continue;
    }
    if (world.outcome === "won") hit("fall", step, "the hunt is won");
    if (world.events.some((e) => e.type === "rip")) hit("rip", step, "first plate torn off");
    if (open.has("company")) {
      let hanging = 0;
      for (const f of world.fighters) if (f.state === "tether" && f.hook?.plate) hanging++;
      if (hanging >= crew) hit("company", step, `${crew} of the company hang from the giant`);
    }
  }
  // Guards come in waves, so all of them are never awake together.
  if (most > 0) hit("guards", best, `the most guards awake at once (${most})`);
  const why =
    place.outcome !== "fighting"
      ? `the run ended "${place.outcome}" after ${Math.round(step / 60)} s`
      : !!hunt.hall !== inside
        ? "the hunter left this place"
        : `nothing happened in ${Math.round(limit / 60)} s of play`;
  for (const m of open) found[m] = { failed: `moment "${m}" not reached: ${why}` };
  return found;
}

/** Three.js counts a draw before it makes it, so the counts stay the same without the pixels. */
function skipPixels(gl: WebGL2RenderingContext) {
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
}

function prepare(plan: Plan) {
  const renderer = rendererOf();
  watchRender(renderer);
  if (plan.countOnly) skipPixels(renderer.getContext() as WebGL2RenderingContext);
  skip(plan.skip);
  watchRules(page.hunt?.world ?? null);
  watchRules(page.hunt?.hall ?? null);
  for (let i = 0; i < plan.warm; i++) drawFrame(plan.warmMs);
  if (!plan.countOnly) settle(renderer);
}

const pixel = new Uint8Array(4);
/** Waits until the graphics card has finished everything it was given. */
function settle(renderer: WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  renderer.state.reset();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}

function perfDraw(ms: number) {
  drawFrame(ms);
}

/**
 * Draws the window in blocks of frames back to back, their lengths taken in turn from `pattern`.
 * The first length is the long one. Without a pattern nothing is timed.
 */
function play(plan: Plan, pattern: number[]): Played {
  const renderer = rendererOf();
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const frames: Frames = {
    rules: [],
    render: [],
    cpu: [],
    blocks: [],
    short: [],
    pace: [],
    steps: [],
    calls: [],
    triangles: [],
    programs: [],
  };
  timed = pattern.length > 0;
  if (timed) settle(renderer);
  // Blocks follow each other at once, so each one keeps the card awake for the next.
  for (let start = 0, k = 0; start < plan.frames; k++) {
    const size = timed ? pattern[k % pattern.length] : plan.frames;
    const end = Math.min(plan.frames, start + size);
    const began = now();
    for (let i = start; i < end; i++) {
      rules = render = steps = 0;
      renderer.info.reset();
      const before = renderer.info.programs?.length ?? 0;
      const from = now();
      perfDraw(plan.ms);
      const cpu = now() - from;
      if (page.hunt?.hall) watchRules(page.hunt.hall);
      const added = (renderer.info.programs?.length ?? 0) - before;
      if (added > 0) frames.programs.push({ frame: i, added });
      frames.rules.push(rules);
      frames.render.push(render);
      frames.cpu.push(cpu);
      frames.steps.push(steps);
      frames.calls.push(renderer.info.render.calls);
      frames.triangles.push(renderer.info.render.triangles);
    }
    if (timed) {
      settle(renderer);
      const each = (now() - began) / (end - start);
      (size === pattern[0] ? frames.blocks : frames.short).push(each);
      for (let i = start; i < end; i++) frames.pace.push(each);
    }
    start = end;
  }
  timed = false;
  if (gl.isContextLost()) throw new Error("the browser lost the 3D context");
  const { info, domElement } = renderer;
  return {
    frames,
    programs: info.programs?.length ?? 0,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    width: domElement.width,
    height: domElement.height,
  };
}

page.probe = {
  ready: () => {
    const ready = !!page.hunt || (!!seen && waiting.length > 0);
    if (ready) performance.now = now;
    return ready;
  },
  find,
  prepare,
  play,
  company: () => page.hunt?.world.fighters.length ?? 0,
};
