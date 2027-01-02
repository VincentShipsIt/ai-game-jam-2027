import { type PerspectiveCamera, type Scene, Vector3, type WebGLRenderer } from "three";
import type { Ahead } from "./render/ahead";
import type { InsideView } from "./render/inside";
import { picture } from "./render/picture";
import { type Opened, planFor, type Tally } from "./render/prepare";
import type { View } from "./render/scene";
import { askShadows, send } from "./render/send";
import type { Fighter } from "./sim/fighter";
import type { Inside } from "./sim/inside";
import type { World } from "./sim/world";

/** Milliseconds of work before the page may draw and answer. */
const SLICE = 8;
/** Milliseconds the driver or the worker gets before it is asked again. */
const PATIENCE = 10;

/**
 * "work": a piece is done. "wait": nothing can be done until the driver or the worker answers.
 * "rest": a piece is done that was heavy by itself, so the page comes first now.
 */
export type Turn = "work" | "wait" | "rest";
type Work = Generator<Turn, void>;

/**
 * What each kind of work costs, in milliseconds on a first visit with a graphics card. On such a
 * visit the first picture of the shore took 3.7 s, 3.1 s of them for shaders, and the inside of a
 * giant about 0.4 s without its shaders. The page keeps the real times as `performance` measures
 * named "loading: ...".
 */
export const COST = {
  town: 10,
  askShore: 150,
  forge: 150,
  build: 200,
  askHall: 100,
  sendShore: 100,
  sendHall: 80,
  shaders: 3000,
  drawShore: 250,
  drawHall: 150,
  pictures: 150,
};
export type Kind = keyof typeof COST;

/** How far the whole is, from the finished pieces of each kind of work. */
export class Progress {
  private readonly shares = new Map<Kind, number>();
  private shown = 0;

  constructor(kinds: Kind[]) {
    for (const kind of kinds) this.shares.set(kind, 0);
  }
  tell(kind: Kind, { done, all }: Tally) {
    const was = this.shares.get(kind);
    if (was === undefined || all <= 0) return;
    this.shares.set(kind, Math.max(was, Math.min(1, done / all)));
  }
  end(kind: Kind) {
    if (this.shares.has(kind)) this.shares.set(kind, 1);
  }
  /** 0 to 99 while anything is left. It never goes back. */
  get percent() {
    let done = 0;
    let all = 0;
    for (const [kind, share] of this.shares) {
      done += COST[kind] * share;
      all += COST[kind];
    }
    this.shown = Math.max(this.shown, Math.min(99, Math.floor((100 * done) / (all || 1))));
    return this.shown;
  }
}

export interface Clock {
  now(): number;
  /** Lets the page draw and answer, then goes on. */
  pause(): Promise<void>;
  /** Gives others time. */
  wait(): Promise<void>;
}

/** Runs work in slices, with a pause after each. `between` may throw to stop it all. */
export async function run(work: Work, clock: Clock, between: () => void) {
  try {
    let end = clock.now() + SLICE;
    for (;;) {
      const { done, value } = work.next();
      if (done) return;
      if (value === "work" && clock.now() < end) continue;
      between();
      await (value === "wait" ? clock.wait() : clock.pause());
      between();
      end = clock.now() + SLICE;
    }
  } finally {
    work.return();
  }
}

/** The types of Three.js leave `isReady` out. */
interface Program {
  isReady(): boolean;
  getUniforms(): unknown;
  program: unknown;
}

/** Follows the shaders that the driver builds. */
export class Shaders {
  private readonly open = new Set<Program>();
  private readonly known = new Set<Program>();
  private readonly ready: Program[] = [];
  private used = 0;
  private built = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    /** The driver builds side by side and says when one is done. */
    readonly isParallel: boolean,
  ) {}

  /** Looks which ones are built by now. Asking does not wait for the driver. */
  look() {
    for (const p of (this.renderer.info.programs ?? []) as unknown as Program[]) {
      if (this.known.has(p)) continue;
      this.known.add(p);
      this.open.add(p);
    }
    for (const p of this.open) {
      // One that was thrown away meanwhile never gets ready.
      const isGone = p.program === undefined;
      if (!isGone && !p.isReady()) continue;
      this.open.delete(p);
      this.built++;
      if (!isGone) this.ready.push(p);
    }
  }
  get tally(): Tally {
    // Without an answer from the driver, only the first use shows that one is built.
    return { done: this.isParallel ? this.built : this.used, all: this.known.size };
  }

  /** Takes each shader into use once it is built. Before that, using it stops the page. */
  *use(): Work {
    for (;;) {
      this.look();
      const p = this.ready.shift();
      if (p) {
        if (p.program !== undefined) {
          const { debug } = this.renderer;
          const checks = debug.checkShaderErrors;
          // Reading the error log of each shader takes 2 to 3 ms, as in `drawInPieces`.
          debug.checkShaderErrors = false;
          try {
            p.getUniforms();
          } finally {
            debug.checkShaderErrors = checks;
          }
        }
        this.used++;
        yield this.isParallel ? "work" : "rest";
      } else if (this.open.size > 0) yield "wait";
      else return;
    }
  }
}

/** The browser lost its 3D, or a tool took over. */
class Stop extends Error {}

/** Other faults reach the page the same way: as an error nobody caught. */
function report(error: unknown) {
  if (isLost()) return;
  setTimeout(() => {
    throw error;
  });
}
/** With the 3D gone, whatever fails after that is no fault of its own. */
let isLost = () => false;

const tally = (): Tally => ({ done: 0, all: 0 });

function* guarded(progress: Progress, kind: Kind, work: Work, isLast = true): Work {
  const began = performance.now();
  try {
    yield* work;
  } catch (error) {
    report(error);
  } finally {
    performance.measure(`loading: ${kind}`, { start: began });
  }
  if (isLast) progress.end(kind);
}

/** One scene on its way to the graphics card. A fault in it leaves the rest to its first draw. */
class Place {
  hasFailed = false;
  private work: Generator<"work" | "wait", void> | null = null;
  private opened: Opened | null = null;
  private scene: Scene | null = null;
  private readonly asked = tally();
  private readonly sent = tally();
  private readonly drawn = tally();

  constructor(
    private readonly progress: Progress,
    private readonly kinds: { ask: Kind; send: Kind; draw: Kind; more?: Kind[] },
    private readonly giveUp = () => {},
  ) {}

  get isOpen() {
    return !!this.work;
  }

  *guard(kind: Kind, work: () => Work, count?: () => Tally): Work {
    if (this.hasFailed) return;
    const began = performance.now();
    try {
      for (const turn of work()) {
        if (count) this.progress.tell(kind, count());
        yield turn;
      }
    } catch (error) {
      this.hasFailed = true;
      this.close();
      const { ask, send, draw, more = [] } = this.kinds;
      for (const k of [ask, send, draw, ...more]) this.progress.end(k);
      try {
        this.giveUp();
      } catch (other) {
        report(other);
      }
      report(error);
    } finally {
      performance.measure(`loading: ${kind}`, { start: began });
    }
    this.progress.end(kind);
  }

  /** Asks for every shader of the scene and stops before anything is drawn. */
  ask(of: { scene: Scene; camera: PerspectiveCamera }, ahead: Prepares) {
    const place = this;
    return this.guard(
      this.kinds.ask,
      function* () {
        place.scene = of.scene;
        planFor(of.scene, {
          asked: place.asked,
          drawn: place.drawn,
          *between(opened) {
            place.opened = opened;
            yield "wait";
          },
        });
        place.work = ahead(of.scene, of.camera);
        while (!place.opened) {
          const { done, value } = place.work.next();
          if (done) {
            place.work = null;
            return;
          }
          if (!place.opened) yield value;
        }
        yield* askShadows(place.opened);
      },
      () => this.asked,
    );
  }
  send(follow: (work: Work) => Work) {
    return this.guard(
      this.kinds.send,
      () => follow(send(this.opened!, this.sent)),
      () => this.sent,
    );
  }
  draw() {
    const place = this;
    return this.guard(
      this.kinds.draw,
      function* () {
        yield* place.work!;
        place.work = null;
        place.close();
      },
      () => this.drawn,
    );
  }
  close() {
    const work = this.work;
    this.work = this.opened = null;
    if (this.scene) planFor(this.scene, null);
    work?.return();
  }
}
type Prepares = (scene: Scene, camera: PerspectiveCamera) => Generator<"work" | "wait", void>;

/** What the loading needs of the game. */
export interface Game {
  query: URLSearchParams;
  view: View;
  ahead: Ahead;
  world: World;
  me: Fighter;
  controls: { look(out: Vector3): Vector3; readonly idle: number };
  /** The hall and its view, when a tool opened the game inside one. */
  hall: Inside | null;
  hallView: InsideView | null;
  /** Brings the town and its buildings. */
  visit(now: number): void;
}

function* once(work: () => void): Work {
  work();
  yield "rest";
}

/** Waits until the graphics card has done all it was given, without stopping the page. */
function* settled(gl: WebGL2RenderingContext): Work {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  try {
    while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) yield "wait";
  } finally {
    gl.deleteSync(fence);
  }
}

function* prepare(game: Game, progress: Progress, isWatched: boolean): Work {
  const { view, ahead, world, me, controls } = game;
  const { renderer } = view;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const frame = picture(renderer, view.quality);
  const prepares: Prepares = (scene, camera) => frame.ahead(scene, camera);
  const shore = new Place(progress, { ask: "askShore", send: "sendShore", draw: "drawShore" });
  const hall = new Place(
    progress,
    { ask: "askHall", send: "sendHall", draw: "drawHall", more: ["forge", "build"] },
    () => ahead.giveUp(),
  );
  const shaders = new Shaders(renderer, renderer.extensions.has("KHR_parallel_shader_compile"));
  const count = () => {
    shaders.look();
    progress.tell("shaders", shaders.tally);
  };
  let looked = 0;
  const follow = function* (work: Work): Work {
    for (const turn of work) {
      const now = performance.now();
      if (now - looked >= PATIENCE) {
        looked = now;
        count();
      }
      yield turn;
    }
  };

  try {
    yield* guarded(
      progress,
      "town",
      once(() => game.visit(performance.now())),
    );
    // First every shader is asked for. The driver builds them while the rest goes on here.
    yield* guarded(progress, "askShore", frame.passes(), false);
    yield* shore.ask(view, prepares);
    count();

    const sending = shore.isOpen ? shore.send(follow) : null;
    let isSent = !sending;
    let inside = game.hallView;
    if (!inside && ahead.isComing) {
      yield* hall.guard(
        "build",
        function* () {
          for (;;) {
            const now = ahead.raise(SLICE / 2);
            progress.tell("forge", ahead.tallies.forged);
            if (now === "work") yield "work";
            else if (now !== "wait") {
              inside = now;
              return;
            } else if (isSent || !sending) {
              count();
              yield "wait";
            } else {
              // Meanwhile the shapes of the shore go to the graphics card.
              const next = sending.next();
              if (next.done) isSent = true;
              else yield next.value;
            }
          }
        },
        () => ahead.tallies.built,
      );
      progress.end("forge");
    }
    if (inside) yield* hall.ask(inside, prepares);
    count();

    if (sending && !isSent) yield* sending;
    if (hall.isOpen) yield* hall.send(follow);

    yield* guarded(
      progress,
      "shaders",
      (function* () {
        for (const turn of shaders.use()) {
          progress.tell("shaders", shaders.tally);
          yield turn;
        }
      })(),
    );

    if (shore.isOpen) yield* shore.draw();
    if (hall.isOpen) {
      yield* hall.draw();
      if (!hall.hasFailed) ahead.settle();
    }
  } finally {
    shore.close();
    hall.close();
  }

  // One whole picture of each view. The one that shows first comes last.
  const look = controls.look(new Vector3());
  const pictures: (() => void)[] = [];
  const { hall: within, hallView } = game;
  if (within && hallView) {
    pictures.push(() => view.overview(0));
    pictures.push(() => hallView.draw(within, me, look, 0, 0));
  } else if (isWatched || world.outcome !== "fighting") {
    pictures.push(() => view.overview(0));
    pictures.push(() => {
      view.idle = isWatched ? Number.POSITIVE_INFINITY : controls.idle;
      view.draw(world, me, look, 0, 0);
    });
  } else {
    pictures.push(() => {
      view.idle = controls.idle;
      view.rehearse(world, me, look);
    });
    pictures.push(() => view.overview(0));
  }
  yield* guarded(
    progress,
    "pictures",
    (function* () {
      for (const [i, one] of pictures.entries()) {
        one();
        yield* settled(gl);
        progress.tell("pictures", { done: i + 1, all: pictures.length });
        yield "rest";
      }
    })(),
  );
}

/** Which kinds of work this start has. */
function kindsOf({ ahead, hallView }: Game): Kind[] {
  const kinds: Kind[] = ["town", "askShore", "sendShore", "shaders", "drawShore", "pictures"];
  if (ahead.isComing) kinds.push("forge", "build");
  if (ahead.isComing || hallView) kinds.push("askHall", "sendHall", "drawHall");
  return kinds;
}

/** The number in the place of the button. */
function gauge() {
  const box = document.getElementById("loading")!;
  let shown = -1;
  return {
    show(percent: number) {
      if (percent === shown) return;
      shown = percent;
      box.textContent = `${percent}% ready`;
      box.setAttribute("aria-valuenow", String(percent));
    },
  };
}
/** The button takes the place of the number. */
function reveal() {
  const holder = document.getElementById("start");
  const play = document.getElementById("play");
  if (holder && play) holder.replaceWith(play);
}

function browserClock() {
  // A message comes back at once, also in a hidden tab, and without the 4 ms of a timer.
  const { port1, port2 } = new MessageChannel();
  let go = () => {};
  port1.onmessage = () => go();
  const clock: Clock = {
    now: () => performance.now(),
    pause: () =>
      new Promise((done) => {
        go = done;
        port2.postMessage(0);
      }),
    wait: () => new Promise((done) => setTimeout(done, PATIENCE)),
  };
  return { clock, close: () => port1.close() };
}

type Tools = Record<string, unknown>;
const TOOLS = ["draw", "hold", "skip", "onward"];

/**
 * Makes everything ready that the hunt will draw, shows how far that is, and then calls `begin`.
 * Whoever draws by hand with `?manual` gets the game at once, and each thing is made when it is
 * first drawn.
 */
export function load(game: Game, begin: () => void) {
  const { query, view } = game;
  // Without a button there is only a file to choose.
  if (query.has("manual") || !document.getElementById("play")) {
    reveal();
    begin();
    return;
  }
  const menu = document.getElementById("menu")!;
  const hud = document.getElementById("hud")!;
  const canvas = view.renderer.domElement;
  const gl = view.renderer.getContext() as WebGL2RenderingContext;
  isLost = () => gl.isContextLost();
  const isWatched = query.has("bot") || query.has("replay");
  const hadMenu = !menu.hidden;
  const hadHud = !hud.hidden;
  menu.hidden = false;
  hud.hidden = true;
  // Half-made pictures stay out of sight.
  canvas.style.visibility = "hidden";

  const number = gauge();
  const { clock, close } = browserClock();
  const frame = picture(view.renderer, view.quality);
  let work: Work | null = null;
  let isOver = false;

  const tools = (window as unknown as { hunt?: Tools }).hunt ?? {};
  const own = new Map<string, unknown>();
  const finish = (goesOn: boolean) => {
    if (isOver) return;
    isOver = true;
    for (const [name, tool] of own) tools[name] = tool;
    canvas.removeEventListener("webglcontextlost", lost);
    close();
    try {
      work?.return();
    } catch (error) {
      report(error);
    }
    canvas.style.visibility = "";
    menu.hidden = !hadMenu;
    hud.hidden = !hadHud;
    reveal();
    if (goesOn) begin();
  };
  const lost = () => finish(true);
  canvas.addEventListener("webglcontextlost", lost);
  // A tool that steps in early takes the game as it is.
  for (const name of TOOLS) {
    const tool = tools[name];
    if (typeof tool !== "function") continue;
    own.set(name, tool);
    tools[name] = (...args: unknown[]) => {
      finish(name !== "hold");
      return tool(...args);
    };
  }

  const all = async () => {
    // The page shows its title before the work begins.
    await clock.pause();
    let shown = 0;
    for (;;) {
      if (isOver || gl.isContextLost()) return;
      const kind = frame.kind;
      const progress = new Progress(kindsOf(game));
      work = prepare(game, progress, isWatched);
      await run(work, clock, () => {
        if (isOver || gl.isContextLost()) throw new Stop();
        shown = Math.max(shown, progress.percent);
        number.show(shown);
      });
      work = null;
      // Only pictures make the quality drop, and none ran. Should it drop all the same, what was
      // made does not fit any more.
      if (frame.kind === kind) break;
    }
    number.show(100);
  };
  all()
    .catch((error) => {
      if (!(error instanceof Stop)) report(error);
    })
    .finally(() => finish(true));
}
