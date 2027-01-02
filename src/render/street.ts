import { Color, Group, type MeshBasicMaterial, type Scene, type Vector3 } from "three";
import { type Street, TUBE } from "../sim/street";
import { T } from "../sim/tuning";
import { lanternShapes, lanterns } from "./look/axle";
import { harbour, harbourShapes } from "./look/fronts";
import { type Cast, paint, Sculpt, solid, tau } from "./look/sculpt";
import type { Made, Steps } from "./steps";

const evening = new Color("#435c70");
const gold = new Color("#ffb856");

/** The great wheel stands at the open end of the street. It is why the street turns. */
const RIM = 13.4;
const END = TUBE.back - 1.6;

function wheel() {
  const s = new Sculpt();
  const ring = (r: number, thick: number, color: string) =>
    s.sweep(
      color,
      Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * tau;
        return [r * Math.cos(a), r * Math.sin(a), END, thick];
      }),
      7,
    );
  ring(RIM, 0.6, "#548179");
  ring(RIM - 0.9, 0.2, "#dba75e");
  ring(3, 0.5, "#dba75e");
  const ray = (a: number, from: number, to: number, a0: number, a1: number, color: string) =>
    s.sweep(
      color,
      [
        [Math.cos(a) * from, Math.sin(a) * from, END, a0],
        [Math.cos(a) * to, Math.sin(a) * to, END, a1],
      ],
      6,
    );
  for (let i = 0; i < 24; i++) ray((i / 24) * tau, RIM, RIM + 1.7, 0.62, 0.34, "#dba75e");
  // Every second spoke goes on to a corner of the street and carries the houses.
  for (let i = 0; i < 8; i++)
    ray((i / 8) * tau, 3, i % 2 ? TUBE.half * Math.SQRT2 : RIM, 0.5, 0.36, "#548179");
  return s.cast();
}

/** Falls between two teeth and holds the wheel. Lifts when the wheel is about to slip. */
function latchShape() {
  const s = new Sculpt();
  s.sweep(
    "#ffc46b",
    [
      [0, 0, 0, 0.9],
      [3.4, 1.3, 0, 0.75],
      [6.6, -1.5, 0, 0.4],
    ],
    6,
  );
  return s.cast();
}

function latch(shape: Cast) {
  const mesh = solid(shape, paint());
  mesh.position.set(-6.6, TUBE.y + RIM + 2.6, END + 0.9);
  return mesh;
}

export function* streetShapes(street: Street) {
  const walls = yield* harbourShapes(street.walls.length);
  yield;
  return {
    walls,
    wheel: wheel(),
    latch: latchShape(),
    lanterns: lanternShapes(street),
  };
}

export class StreetLook {
  private readonly latch;
  private lifted = 0;
  private readonly still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  private readonly houses = new Group();
  private readonly windows: MeshBasicMaterial[] = [];
  private readonly lit = [0, 0, 0, 0];
  private readonly fixtures;

  static *build(
    scene: Scene,
    street: Street,
    shapes: Made<typeof streetShapes>,
  ): Steps<StreetLook> {
    return new StreetLook(scene, street, shapes, yield* harbour());
  }

  private constructor(
    scene: Scene,
    private readonly street: Street,
    shapes: Made<typeof streetShapes>,
    build: Made<typeof harbour>,
  ) {
    this.latch = latch(shapes.latch);
    for (let i = 0; i < street.walls.length; i++) {
      const { homes, trim, glass } = build(shapes.walls[i]);
      const wall = new Group();
      wall.rotation.z = (-i * Math.PI) / 2;
      wall.add(homes, trim, glass);
      this.windows.push(glass.material);
      this.houses.add(wall);
    }
    this.houses.position.y = TUBE.y;
    this.houses.add(solid(shapes.wheel, paint()));
    scene.add(this.houses, this.latch);
    this.fixtures = lanterns(scene, street, shapes.lanterns);
  }

  draw(time: number, dt: number, me: Vector3, detail: boolean) {
    const { street } = this;
    // It trembles more and more until the latch lets go.
    const ready = street.isWarning ? 1 - street.turnIn / T.inside.street.warn : 0;
    const shiver = this.still?.matches ? 0 : Math.sin(time * 41) * 0.006 * ready;
    this.houses.rotation.z = street.angle + shiver;
    const up = street.isWarning || street.isTurning ? 1 : 0;
    this.lifted += (up - this.lifted) * (1 - Math.exp(-(up ? 5 : 14) * dt));
    this.latch.rotation.z = this.lifted * 0.55;
    const { hunter, haloes } = this.fixtures;
    hunter.set(me.x, me.y + 1.4, me.z);
    for (let i = 0; i < haloes.length; i++) haloes[i].visible = detail;
    const warning = street.isWarning || street.isTurning;
    for (let i = 0; i < this.windows.length; i++) {
      const goal = warning && i === street.coming ? 1 : 0;
      this.lit[i] += (goal - this.lit[i]) * (1 - Math.exp(-9 * dt));
      this.windows[i].color
        .copy(evening)
        .lerp(gold, this.lit[i])
        .multiplyScalar(1 + this.lit[i] * (2.2 + 0.34 * Math.sin(time * 5)));
    }
  }
}
