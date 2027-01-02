import type { Vector3 } from "three";
import { type Input, idle } from "./sim/fighter";
import { Touch } from "./touch";

/** Keyboard, mouse, controller and touch. Turns them into what the sim understands. */
export class Controls {
  yaw = Math.PI;
  pitch = -0.08;
  locked = false;
  /** False while the menu is open. Stays true when a browser refuses to capture the mouse. */
  active = false;
  /** Seconds since the player last turned the view. */
  private still = 9;
  private readonly keys = new Set<string>();
  private readonly buttons = new Set<number>();
  private readonly touch: Touch;
  /** When set, a press too short to be seen by the next step still counts once. */
  keepsTaps = false;
  private readonly tapped = new Set<"hook" | "strike" | "dodge">();

  constructor(private readonly target: HTMLElement) {
    this.touch = new Touch(target, (x, y) => this.active && this.turn(x, y));
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && this.active) e.preventDefault();
      this.keys.add(e.code);
      if (this.active && !e.repeat && e.code === "Space") this.tapped.add("dodge");
      if (this.active && !e.repeat && e.code === "KeyE") this.tapped.add("hook");
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("mousedown", (e) => {
      if (!this.active) return;
      this.buttons.add(e.button);
      if (e.button === 0) this.tapped.add("strike");
      if (e.button === 2) this.tapped.add("hook");
    });
    window.addEventListener("mouseup", (e) => this.buttons.delete(e.button));
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("blur", () => this.clear());
    window.addEventListener("mousemove", (e) => {
      if (this.active) this.turn(e.movementX * 0.0022, e.movementY * 0.0022);
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === target;
      if (!this.locked) {
        this.active = false;
        this.clear();
      }
    });
  }

  lock() {
    this.active = true;
    // When a browser refuses, the game still plays: the mouse then works until the window edge.
    // Phones have no mouse to capture at all.
    Promise.resolve(this.target.requestPointerLock?.()).catch(() => {});
  }
  /** Tells the buttons on a touch screen whether the hunter hangs on the cable. */
  cable(isOn: boolean) {
    this.touch.cable(isOn);
  }
  private clear() {
    this.keys.clear();
    this.buttons.clear();
    this.tapped.clear();
    this.touch.clear();
  }
  /** The view turns by so much, right and down positive. */
  turn(x: number, y: number) {
    if (x || y) this.still = 0;
    this.yaw -= x;
    this.pitch = Math.min(1.35, Math.max(-1.1, this.pitch - y));
  }
  /** Seconds since the player last turned the view. */
  get idle() {
    return this.still;
  }
  /** Ease the view toward a better one, unless the player is turning it. */
  guide(to: Vector3, dt: number) {
    if (this.still < 0.8) return;
    const k = 1 - Math.exp(-3.5 * dt);
    const yaw = Math.atan2(to.x, to.z) - this.yaw;
    this.yaw += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * k;
    this.pitch += (Math.asin(to.y) - this.pitch) * k;
  }
  look(out: Vector3) {
    const c = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c);
  }

  read(dt: number): Input {
    const input = idle();
    this.still += dt;
    const key = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    input.x = Number(key("KeyD", "ArrowRight")) - Number(key("KeyA", "ArrowLeft"));
    input.y = Number(key("KeyW", "ArrowUp")) - Number(key("KeyS", "ArrowDown"));
    input.hook = this.buttons.has(2) || key("KeyE");
    input.strike = this.buttons.has(0);
    input.dodge = key("Space");
    input.brace = key("ShiftLeft", "ShiftRight");
    input.call = key("KeyQ");
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
    if (pad) {
      const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
      input.x = Math.max(-1, Math.min(1, input.x + dead(pad.axes[0])));
      input.y = Math.max(-1, Math.min(1, input.y - dead(pad.axes[1])));
      this.turn(dead(pad.axes[2]) * 2.8 * dt, dead(pad.axes[3]) * 2.1 * dt);
      const on = (i: number) => pad.buttons[i]?.pressed ?? false;
      input.hook ||= on(7);
      input.strike ||= on(2);
      input.dodge ||= on(0);
      input.brace ||= on(6);
      input.call ||= on(3);
    }
    this.touch.read(input);
    if (this.keepsTaps) {
      for (const name of this.tapped) input[name] = true;
      for (const name of this.touch.tapped) input[name] = true;
    }
    this.tapped.clear();
    this.touch.tapped.clear();
    this.look(input.look);
    return input;
  }
}
