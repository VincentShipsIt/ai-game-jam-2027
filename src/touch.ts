import type { Button } from "./keys";
import type { Input } from "./sim/fighter";

type Held = Button;
const BUTTONS: readonly (readonly [Held, string])[] = [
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
  private readonly buttons = new Map<Held, HTMLButtonElement>();
  /** The finger on Hook slides onto Up or Down without letting go of the cable. */
  private readonly slid = new Map<number, Held>();
  private isCabled = false;
  /** Pressed since the last read. */
  readonly tapped = new Set<Held>();

  constructor(
    target: HTMLElement,
    private readonly turn: (x: number, y: number) => void,
    buttons = BUTTONS,
  ) {
    const pad = document.createElement("div");
    pad.id = "touch";
    for (const [name, text] of buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.className = name;
      button.addEventListener("pointerdown", (e) => this.down(e, name));
      pad.append(button);
      this.buttons.set(name, button);
    }
    document.getElementById("hud")?.append(pad);
    if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touched");
    target.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
  }
  /** On the cable, the leap and the hold become Up and Down, above and below the Hook. */
  cable(isOn: boolean) {
    if (isOn === this.isCabled) return;
    this.isCabled = isOn;
    document.body.classList.toggle("cabled", isOn);
    this.buttons.get("dodge")!.textContent = isOn ? "Up" : "Leap";
    this.buttons.get("brace")!.textContent = isOn ? "Down" : "Hold on";
    this.slid.clear();
  }
  private under(e: PointerEvent) {
    for (const name of ["dodge", "brace"] as const) {
      const r = this.buttons.get(name)!.getBoundingClientRect();
      if (e.clientY > r.top && e.clientY < r.bottom && Math.abs(e.clientX - r.x - r.width / 2) < 70)
        return name;
    }
  }
  private down(e: PointerEvent, button?: Held) {
    if (e.pointerType !== "touch") return;
    // No mouse events after it, and the finger may leave the button without letting go.
    e.preventDefault();
    document.body.classList.add("touched");
    if (button) {
      this.held.set(e.pointerId, button);
      this.tapped.add(button);
    } else if (e.clientX < innerWidth * 0.45 && this.stick.id < 0) {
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
    const isSliding = this.isCabled && this.held.get(e.pointerId) === "hook";
    const over = isSliding && this.under(e);
    if (over) this.slid.set(e.pointerId, over);
    else this.slid.delete(e.pointerId);
    // Up and down with that finger is for the cable, so it only turns the view sideways.
    if (!over) this.turn((e.clientX - was.x) * 0.006, isSliding ? 0 : (e.clientY - was.y) * 0.006);
    was.x = e.clientX;
    was.y = e.clientY;
  }
  private up(e: PointerEvent) {
    if (e.pointerId === this.stick.id) this.stick.id = -1;
    this.held.delete(e.pointerId);
    this.slid.delete(e.pointerId);
    this.last.delete(e.pointerId);
  }
  clear() {
    this.stick.id = -1;
    this.held.clear();
    this.tapped.clear();
    this.slid.clear();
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
    for (const name of this.slid.values()) input[name] = true;
  }
}
