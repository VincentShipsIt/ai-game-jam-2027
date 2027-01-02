import { DoubleSide, InstancedMesh, MeshBasicMaterial, Object3D, type Scene } from "three";
import { random } from "../sim/boxes";
import { BED, type Lung } from "../sim/lung";
import { T } from "../sim/tuning";
import { fishShapes, flyingFish } from "./look/flying-fish";
import { hem, membrane, membraneShapes, sail, sailShapes } from "./look/membrane";
import { type Cast, geometryOf, Sculpt } from "./look/sculpt";
import type { Made } from "./steps";

const STREAKS = 84;
const o = new Object3D();

/** The bright end of each tuft leads, with two fine streamers trailing behind. */
function seedShape() {
  const seed = new Sculpt();
  seed.oval("#ffda78", [0, 0, 0], 0.057, 0.057, 0.15, 4);
  for (const side of [-1, 1]) {
    seed.grid(1, 4, (u, v) => [
      [(u - 0.5) * 0.046 * (1 - v), side * v * 0.14 + Math.sin(v * 5) * 0.05, 3.8 * v],
      "#fff5db",
      1.4 - v,
    ]);
  }
  return seed.cast();
}

function seeds(shape: Cast) {
  const mesh = new InstancedMesh(
    geometryOf(shape),
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      side: DoubleSide,
      forceSinglePass: true,
    }),
    STREAKS,
  );
  mesh.frustumCulled = false;
  return mesh;
}

export function* lungShapes(lung: Lung) {
  const quilt = yield* membraneShapes(lung);
  const cloth = yield* sailShapes();
  yield;
  return { seeds: seedShape(), membrane: quilt, sail: cloth, fish: fishShapes() };
}

export class LungLook {
  private readonly reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  private readonly folds;
  private readonly fish;
  private readonly floor;
  private readonly streaks;
  private readonly drift;
  private blown = 0;

  constructor(
    scene: Scene,
    private readonly lung: Lung,
    shapes: Made<typeof lungShapes>,
  ) {
    this.streaks = seeds(shapes.seeds);
    const { floor, bank } = membrane(shapes.membrane);
    this.floor = floor;
    scene.add(floor, bank, this.streaks);
    const cloth = sail(shapes.sail);
    this.folds = lung.folds.map((f) => {
      const wall = cloth.wall.clone(),
        top = cloth.top.clone();
      wall.position.set(f.x, BED.top - hem, f.z);
      top.position.set(f.x, f.top, f.z);
      scene.add(wall, top);
      return { wall, top };
    });
    const model = flyingFish(shapes.fish);
    this.fish = lung.fish.map(() => {
      const fish = model();
      scene.add(fish.body);
      return fish;
    });
    const rand = random(41);
    this.drift = Array.from({ length: STREAKS }, () => ({
      x: (rand() - 0.5) * BED.hx * 2.15,
      y: rand(),
      z: rand(),
    }));
  }

  draw(time: number, dt: number) {
    const { lung } = this;
    const still = this.reduced?.matches;
    const cycle = T.inside.lung.in + T.inside.lung.out;
    this.floor.scale.y = still ? 0.6 : 0.66 - 0.38 * Math.cos((lung.clock * Math.PI * 2) / cycle);
    const skin = this.folds[0].top.material;
    skin.emissiveIntensity = lung.isWarning ? 2.8 + (still ? 0 : Math.sin(time * 8) * 0.76) : 0;
    for (let i = 0; i < this.folds.length; i++) {
      const { wall, top } = this.folds[i];
      top.position.y = lung.folds[i].top;
      wall.visible = lung.fold > 0;
      wall.scale.y = top.position.y - BED.top;
    }
    for (let i = 0; i < this.fish.length; i++) {
      const { body, left, right, fork } = this.fish[i];
      const { box, flies } = lung.fish[i];
      body.visible = flies;
      if (!flies) continue;
      body.position.copy(box.pos);
      const stroke = still ? 0.18 : 0.1 + Math.sin(time * 5 + i) * 0.39;
      left.rotation.z = stroke;
      right.rotation.z = -stroke;
      fork.rotation.y = still ? 0 : Math.sin(time * 8 + i) * 0.51;
    }
    const wind = lung.wind;
    this.streaks.visible = wind > 0.02;
    if (!this.streaks.visible) return;
    if (!still) this.blown += wind * 21 * dt;
    this.streaks.material.opacity = wind * 0.77;
    this.streaks.count = still ? 24 : STREAKS;
    const long = BED.hz * 2 + 12;
    for (let i = 0; i < this.streaks.count; i++) {
      const { x, y, z } = this.drift[i];
      const at = (z * long + this.blown * (0.8 + y * 0.5)) % long;
      o.position.set(
        x,
        BED.top + 0.65 + y * 11 + 0.29 * Math.sin(at * 0.5 + x),
        BED.z + long / 2 - at,
      );
      o.rotation.z = x;
      o.scale.set(1, 1, (0.4 + z) * (still ? 1 : wind));
      o.updateMatrix();
      this.streaks.setMatrixAt(i, o.matrix);
    }
    this.streaks.instanceMatrix.needsUpdate = true;
  }
}
