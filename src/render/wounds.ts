/**
 * How a hit shows on the picture: a mark at the edge on the side it came from, lost health that
 * stays on the bar for a moment, and a darker edge when little is left. The middle stays clear.
 */
import { T } from "../sim/tuning";

const H = T.hurt;

/** Lost health stays for a moment and then runs off. Shares from 0 to 1. */
export class Lag {
  now = 1;
  shown = 1;
  private wait = 0;
  step(share: number, dt: number) {
    if (share < this.now) this.wait = H.wait;
    this.now = share;
    if (share >= this.shown) this.shown = share;
    else if (this.wait > 0) this.wait -= dt;
    else this.shown = Math.max(share, this.shown - H.drain * dt);
    return this.shown;
  }
}

/**
 * Where on the edge of the picture a blow from this side shows, from -1 to 1, right and up
 * positive. `right` and `ahead` say where it came from, seen from the camera.
 */
export function edgeOf(right: number, ahead: number, out: { x: number; y: number }) {
  const most = Math.max(Math.abs(right), Math.abs(ahead), 1e-6);
  out.x = right / most;
  out.y = ahead / most;
  return out;
}

export class WoundMarks {
  readonly lag = new Lag();
  private readonly mark = document.createElement("div");
  private readonly dark = document.createElement("div");
  private readonly lost = document.createElement("i");
  private readonly at = { x: 0, y: 0 };
  private age = 9;
  private gloom = 0;

  constructor(hud: HTMLElement, bar: HTMLElement) {
    this.mark.id = "wound";
    this.dark.id = "gloom";
    this.lost.id = "lost";
    hud.prepend(this.dark, this.mark);
    bar.prepend(this.lost);
  }
  hit(right: number, ahead: number) {
    edgeOf(right, ahead, this.at);
    this.age = 0;
    const { x, y } = this.at;
    this.mark.style.left = `${50 + 50 * x}%`;
    this.mark.style.top = `${50 - 50 * y}%`;
  }
  reset() {
    this.age = 9;
    this.gloom = 0;
    this.lag.now = this.lag.shown = 1;
  }
  draw(health: number, isLow: boolean, dt: number, time: number, reduced: boolean) {
    this.lost.style.transform = `scaleX(${this.lag.step(health / H.full, dt)})`;
    this.age += dt;
    this.mark.style.opacity = String(Math.max(0, 1 - (this.age / H.mark) ** 2));
    this.gloom += ((isLow ? 1 : 0) - this.gloom) * (1 - Math.exp(-4 * dt));
    const breath = reduced ? 1 : 0.9 + 0.1 * Math.sin(time * 2.2);
    this.dark.style.opacity = (this.gloom * breath).toFixed(3);
  }
}
