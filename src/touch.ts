import type { Input } from "./sim/fighter";

type Held = "hook" | "strike" | "dodge" | "brace" | "call";
const BUTTONS: [Held, string][] = [
  ["hook", "Hook"],
  ["dodge", "Leap"],
  ["strike", "Strike"],
  ["brace", "Hold on"],
  ["call", "Call"],
];
/** How far the thumb goes for a full run, in pixels. */
const REACH = 56;

/** Thumbs: the left half of the screen walks, the right half looks. Buttons look too while held. */
export class Touch {
  private readonly stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private readonly held = new Map<number, Held>();
  private readonly last = new Map<number, { x: number; y: number }>();

  constructor(
    target: HTMLElement,
    private readonly turn: (x: number, y: number) => void,
  ) {
    const pad = document.createElement("div");
    pad.id = "touch";
    for (const [name, text] of BUTTONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.className = name;
      button.addEventListener("pointerdown", (e) => this.down(e, name));
      pad.append(button);
    }
    document.getElementById("hud")?.append(pad);
    if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touched");
    target.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
  }
  private down(e: PointerEvent, button?: Held) {
    if (e.pointerType !== "touch") return;
    // No mouse events after it, and the finger may leave the button without letting go.
    e.preventDefault();
    document.body.classList.add("touched");
    if (button) this.held.set(e.pointerId, button);
    else if (e.clientX < innerWidth * 0.45 && this.stick.id < 0) {
      Object.assign(this.stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
      return;
    }
    this.last.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  private move(e: PointerEvent) {
    const { stick } = this;
    if (e.pointerId === stick.id) {
      stick.dx = (e.clientX - stick.x) / REACH;
      stick.dy = (e.clientY - stick.y) / REACH;
      return;
    }
    const was = this.last.get(e.pointerId);
    if (!was) return;
    this.turn((e.clientX - was.x) * 0.006, (e.clientY - was.y) * 0.006);
    was.x = e.clientX;
    was.y = e.clientY;
  }
  private up(e: PointerEvent) {
    if (e.pointerId === this.stick.id) this.stick.id = -1;
    this.held.delete(e.pointerId);
    this.last.delete(e.pointerId);
  }
  clear() {
    this.stick.id = -1;
    this.held.clear();
    this.last.clear();
  }
  read(input: Input) {
    if (this.stick.id >= 0) {
      const { dx, dy } = this.stick;
      const long = Math.max(1, Math.hypot(dx, dy));
      input.x = Math.max(-1, Math.min(1, input.x + dx / long));
      input.y = Math.max(-1, Math.min(1, input.y - dy / long));
    }
    for (const name of this.held.values()) input[name] = true;
  }
}
