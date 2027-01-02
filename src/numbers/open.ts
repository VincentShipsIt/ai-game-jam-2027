import { make } from "../town/dom";
import { load, save } from "../town/save";
import { type Around, Counter, type Field, type Game, type Hall, type Home } from "./counter";
import { errorOf } from "./errors";
import { VERSION } from "./format";
import type { Hunter } from "./hunt";
import { hasTools, playerOf, refuses, type Signals, siteOf, tagOf, withoutMarks } from "./origin";
import { cardOf, pixelsOf } from "./pictures";

type Held = Parameters<Counter["hold"]>[0];
type Rules = Field | Hall;
interface Drawing {
  readonly renderer: {
    getContext(): WebGLRenderingContext | WebGL2RenderingContext;
    readonly domElement: { width: number; height: number };
  };
  readonly quality: { readonly lowered: number };
}

/** What the pages tell about a visit. */
export interface Numbers {
  /** Follows the hunt on this page. `weapon` names what is in hand. */
  watch(
    world: Field,
    drawing: Drawing,
    view: Game["view"],
    hall: () => Hall | null,
    weapon?: string,
  ): void;
  /** This page stays open and does not lead on to another one at once. */
  stay(): void;
  /** Takes note of what the player asks for, and hands it on. */
  hold<I extends Held>(input: I): I;
  /** After each step of the rules, before the page acts on its events. */
  step(rules: Rules, me: Hunter): void;
  /** The first and the last thing done for each picture. */
  begin(at: number): void;
  end(isLive: boolean): void;
}

const NOTHING: Numbers = {
  watch() {},
  stay() {},
  hold: (input) => input,
  step() {},
  begin() {},
  end() {},
};

const CHOICE = "numbers";
const KEPT = "numbers-visit";
const ABOUT =
  "We count how this game is played: how far you get, the moves you use, how well it runs, your kind of device and the site that led you here. This stays on our own server without your name or address, tied only to a code made from your town, and after 90 days only daily totals remain.";
const REFUSED = "Your browser asks not to be counted, so you are not.";

const built: unknown = import.meta.env.VITE_GAME_VERSION;
const version = typeof built === "string" && VERSION.test(built) ? built : "unknown";

/**
 * Counts how the game is played, but only in the online version, whose pages name their server.
 * Everywhere else this does nothing at all. Call it before the address is read.
 */
export function openNumbers(home: Home, isTown = false): Numbers {
  const server = document.querySelector<HTMLMetaElement>('meta[name="town-server"]')?.content;
  // A saved hunt that plays again is nobody's visit.
  if (!server || new URLSearchParams(location.search).has("replay")) return NOTHING;
  try {
    return count(server, home, isTown);
  } catch {
    return NOTHING;
  }
}

function count(server: string, home: Home, isTown: boolean): Numbers {
  const query = new URLSearchParams(location.search);
  const clean = withoutMarks(location.search);
  if (clean !== location.search)
    history.replaceState(history.state, "", location.pathname + clean + location.hash);

  const isRefused = refuses(navigator as Navigator & Signals);
  const isChosen = () => !isRefused && load(CHOICE) !== "off";
  const counter = new Counter(
    around(server),
    {
      player: playerOf(navigator.webdriver === true, query),
      device: matchMedia("(pointer: coarse)").matches ? "touch" : "desktop",
      site: siteOf(document.referrer, location.hostname),
      tag: tagOf(query),
    },
    isChosen(),
  );
  counter.join(home, isTown);

  /** A fault in the counting ends the counting, never the game. */
  const safe =
    <A extends unknown[]>(run: (...args: A) => void) =>
    (...args: A) => {
      if (counter.isBroken) return;
      try {
        run(...args);
      } catch {
        counter.giveUp();
      }
    };

  // The end of what each page holds: the hunt, the hunter and the town.
  const last = document.querySelector("#menu .actions, form#menu > #go, main > #device");
  const show = last
    ? addSwitch(
        last,
        isRefused,
        safe((isOn: boolean) => {
          save(CHOICE, isOn ? "on" : "off");
          if (isOn) counter.start();
          else counter.stop();
        }),
      )
    : () => {};
  show(counter.isOn);
  if (isRefused) return NOTHING;

  const follow = () => {
    if (isChosen()) counter.start();
    else counter.stop();
    show(counter.isOn);
  };
  setInterval(
    safe(() => counter.tick()),
    1000,
  );
  const touch = safe(() => counter.touch());
  for (const type of ["keydown", "pointerdown", "pointermove", "wheel", "touchstart"])
    window.addEventListener(type, touch, { capture: true, passive: true });
  const isTool = hasTools(query);
  // Only the hunt may send a visitor on at once. It says itself when it stays.
  const isHunt = !isTool && !!last?.matches(".actions");
  let stays = !isHunt;
  let isShown = false;
  const reveal = safe(() => {
    if (!last || !stays || isShown || document.hidden) return;
    // A first visit plays before it meets the menu. Nothing is sent before the switch was in sight.
    if (isHunt && !last.getClientRects().length) return;
    // The second picture comes after the first one was on the screen.
    requestAnimationFrame(() =>
      requestAnimationFrame(
        safe(() => {
          if (isShown || document.hidden) return;
          isShown = true;
          counter.shown();
        }),
      ),
    );
  });
  const stay = () => {
    if (isShown) return;
    stays = true;
    reveal();
  };
  reveal();

  const leave = safe(() => counter.leave());
  document.addEventListener(
    "visibilitychange",
    safe(() => {
      if (document.hidden) return counter.leave();
      counter.rest();
      reveal();
    }),
  );
  window.addEventListener("pagehide", leave);
  window.addEventListener(
    "pageshow",
    safe((e: PageTransitionEvent) => {
      if (!e.persisted) return;
      counter.resume();
      follow();
    }),
  );
  // Another tab switched it.
  window.addEventListener(
    "storage",
    safe((e: StorageEvent) => e.key === CHOICE && follow()),
  );

  const here = new URL(import.meta.env.DEV ? "../" : "./", import.meta.url).href;
  window.addEventListener(
    "error",
    safe((e: ErrorEvent) => counter.fail(errorOf(e.error, here, e))),
  );
  window.addEventListener(
    "unhandledrejection",
    safe((e: PromiseRejectionEvent) => counter.fail(errorOf(e.reason, here))),
  );

  return {
    watch: safe((world, { renderer, quality }, view, hall, weapon) =>
      counter.watch({
        world,
        hall,
        view,
        quality,
        weapon,
        card: () => {
          const gl = renderer.getContext();
          const info = gl.getExtension("WEBGL_debug_renderer_info");
          const name: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
          return cardOf(typeof name === "string" ? name : "");
        },
        pixels: () => pixelsOf(renderer.domElement.width, renderer.domElement.height),
      }),
    ),
    stay,
    hold: (input) => counter.hold(input),
    // Written out, because these run for every step and every picture and must not make anything.
    step(rules, me) {
      try {
        // Whoever plays before the town answered stays on this page.
        if (!stays) stay();
        counter.step(rules, me);
      } catch {
        counter.giveUp();
      }
    },
    begin(at) {
      try {
        counter.begin(at);
      } catch {
        counter.giveUp();
      }
    },
    end(isLive) {
      try {
        counter.end(isLive);
      } catch {
        counter.giveUp();
      }
    },
  };
}

function around(server: string): Around {
  // Without storage for the tab, this page alone is the visit.
  let store: Storage | null = null;
  try {
    store = window.sessionStorage;
  } catch {
    store = null;
  }
  return {
    version,
    now: () => Date.now(),
    clock: () => performance.now(),
    isHidden: () => document.hidden,
    read: () => store?.getItem(KEPT) ?? null,
    keep(text) {
      if (!store) return;
      try {
        if (text === null) store.removeItem(KEPT);
        else store.setItem(KEPT, text);
      } catch {
        store = null;
      }
    },
    post: (text, stop) => {
      const key = load("town-key");
      return fetch(`${server}/api/numbers`, {
        method: "POST",
        headers: key ? { authorization: `Bearer ${key}` } : {},
        body: text,
        keepalive: true,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: stop,
      }).then((answer) => answer.status);
    },
    after: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
    soon: (run) => {
      if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 2000 });
      else setTimeout(run, 0);
    },
  };
}

/** The switch at the end of a page. Returns how to show its state. */
function addSwitch(after: Element, isRefused: boolean, choose: (isOn: boolean) => void) {
  const box = make("div");
  box.id = "numbers";
  const label = make("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.disabled = isRefused;
  input.setAttribute("aria-describedby", "numbers-about");
  const state = make("span");
  state.setAttribute("aria-hidden", "true");
  label.append(input, "Count my visits", state);
  const about = make("div");
  about.id = "numbers-about";
  if (isRefused) about.append(make("strong", "", REFUSED));
  about.append(make("p", "", ABOUT));
  box.append(label, about);
  after.after(box);
  const show = (isOn: boolean) => {
    input.checked = isOn;
    state.textContent = isOn ? "On" : "Off";
  };
  // The form around it takes every input for a change to the hunter.
  input.oninput = (e) => e.stopPropagation();
  input.onchange = () => {
    choose(input.checked);
    show(input.checked);
  };
  return show;
}
