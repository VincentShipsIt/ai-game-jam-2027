import { ACTIONS, type Action, AGAIN, actionOfKey, actionOfMouse, KEYS, WALK } from "./keys";
import { type Input, idle } from "./sim/fighter";
import { Touch } from "./touch";

/** Reads keyboard, mouse, controller and thumbs through the one table in `keys.ts`. */
export class TableControls {
  /** Radians the view was turned since `turned` last asked. */
  private turnX = 0;
  private turnY = 0;
  private readonly keys = new Set<string>();
  private readonly mouse = new Set<number>();
  /** Pressed since the last read, so that no short press is lost. */
  private readonly tapped = new Set<Action>();
  private readonly touch: Touch;
  /** The browser refused to hold the mouse, so it turns the view freely. */
  private isLoose = false;
  /** True while a controller was the last thing used. */
  usesPad = false;
  private wasAgain = false;
  /** Called when the player asks to start again. */
  again = () => {};

  constructor(private readonly target: HTMLElement) {
    const thumbs = ACTIONS.flatMap((a) => {
      const { input, touch } = KEYS[a];
      return input && touch ? [[input, touch] as const] : [];
    });
    this.touch = new Touch(target, (x, y) => this.turn(x, y), thumbs);
    window.addEventListener("keydown", (e) => {
      // Shortcuts of the system stay with the system.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!isPlain(e.code)) return;
      // Tab would move the focus, Space and the arrows would scroll, a quote would search.
      e.preventDefault();
      this.usesPad = false;
      this.keys.add(e.code);
      if (e.repeat) return;
      const action = actionOfKey(e.code);
      if (action) this.tapped.add(action);
      if ((AGAIN.keys as readonly string[]).includes(e.code)) this.again();
    });
    window.addEventListener("keyup", (e) => {
      if (isPlain(e.code)) e.preventDefault();
      this.keys.delete(e.code);
    });
    window.addEventListener("mousedown", (e) => {
      // The side buttons would go back a page.
      e.preventDefault();
      this.usesPad = false;
      this.hold();
      const action = actionOfMouse(e.button);
      if (!action) return;
      e.preventDefault();
      this.mouse.add(e.button);
      this.tapped.add(action);
    });
    window.addEventListener("mouseup", (e) => {
      e.preventDefault();
      this.mouse.delete(e.button);
    });
    window.addEventListener("auxclick", (e) => e.preventDefault());
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("blur", () => this.clear());
    window.addEventListener("mousemove", (e) => {
      if (this.isLoose || document.pointerLockElement === target)
        this.turn(e.movementX * 0.0022, e.movementY * 0.0022);
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === target) this.isLoose = false;
      else this.clear();
    });
  }

  /** Holds the mouse, so that moving it turns the view. */
  private hold() {
    const { target } = this;
    if (document.pointerLockElement === target) return;
    if (!target.requestPointerLock) {
      this.isLoose = true;
      return;
    }
    try {
      Promise.resolve(target.requestPointerLock()).catch(() => {
        this.isLoose = true;
      });
    } catch {
      this.isLoose = true;
    }
  }
  private clear() {
    this.keys.clear();
    this.mouse.clear();
    this.tapped.clear();
    this.touch.clear();
  }
  private turn(x: number, y: number) {
    this.turnX += x;
    this.turnY += y;
  }
  /** How far the view was turned since the last call: right and down are positive. */
  turned(out: { x: number; y: number }) {
    out.x = this.turnX;
    out.y = this.turnY;
    this.turnX = this.turnY = 0;
    return out;
  }

  read(dt: number): Input {
    const input = idle();
    const key = (codes: readonly string[]) => codes.some((c) => this.keys.has(c));
    input.x = Number(key(WALK.right)) - Number(key(WALK.left));
    input.y = Number(key(WALK.ahead)) - Number(key(WALK.back));
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
    for (const a of ACTIONS) {
      const { input: field, keys, mouse, pad: button } = KEYS[a];
      if (!field) continue;
      input[field] =
        key(keys) ||
        (mouse !== undefined && this.mouse.has(mouse)) ||
        this.tapped.has(a) ||
        !!pad?.buttons[button]?.pressed;
    }
    if (pad) {
      const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
      input.x = Math.max(-1, Math.min(1, input.x + dead(pad.axes[0])));
      input.y = Math.max(-1, Math.min(1, input.y - dead(pad.axes[1])));
      this.turn(dead(pad.axes[2]) * 2.8 * dt, dead(pad.axes[3]) * 2.1 * dt);
      if (pad.buttons.some((b) => b.pressed) || dead(pad.axes[0]) || dead(pad.axes[1]))
        this.usesPad = true;
      const again = !!pad.buttons[AGAIN.pad]?.pressed;
      if (again && !this.wasAgain) this.again();
      this.wasAgain = again;
    }
    this.touch.read(input);
    for (const name of this.touch.tapped) input[name] = true;
    this.touch.tapped.clear();
    this.tapped.clear();
    return input;
  }
}

/** Keys a game may take. Escape and the function keys stay with the browser. */
const isPlain = (code: string) => /^(Key|Digit|Arrow|Shift|Numpad)/.test(code) || PLAIN.has(code);
const PLAIN = new Set([
  "Space",
  "Tab",
  "Enter",
  "Backspace",
  "Quote",
  "Slash",
  "Backslash",
  "Minus",
  "Equal",
  "Comma",
  "Period",
  "Semicolon",
  "BracketLeft",
  "BracketRight",
  "Backquote",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);
