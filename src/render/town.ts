import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type PerspectiveCamera,
  type Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { BUILDING_IDS, type BuildingId, type Town } from "../sim/town";
import { T } from "../sim/tuning";
import { glow } from "./shapes";

const solid = (color: string) =>
  new MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });
const WOOD = solid("#5b4634");
const DARK = solid("#3a2f29");
const PLASTER = solid("#7d8280");
const SLATE = solid("#3b4a56");
const STONE = solid("#8b8d84");
const PALE = solid("#aaa898");
const BRONZE = solid("#3f7f72");
const BRASS = new MeshStandardMaterial({
  color: "#d9a441",
  flatShading: true,
  roughness: 0.45,
  metalness: 0.4,
});
const LIGHT = new MeshBasicMaterial({ color: "#ffc861", fog: false });
const EMBER = new MeshBasicMaterial({ color: "#ff8a3c", fog: false });

/** Adds simple pieces to one building. Origin on the ground, front toward the sea (-z). */
class Kit {
  readonly group = new Group();
  /** Pieces that move, with what moves them. */
  readonly moving: ((time: number) => void)[] = [];

  add(mesh: Mesh, x: number, y: number, z: number) {
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }
  box(m: Mesh["material"], w: number, h: number, d: number, x: number, y: number, z: number) {
    return this.add(new Mesh(new BoxGeometry(w, h, d), m), x, y + h / 2, z);
  }
  post(m: Mesh["material"], r: number, h: number, x: number, y: number, z: number, sides = 7) {
    return this.add(new Mesh(new CylinderGeometry(r * 0.85, r, h, sides), m), x, y + h / 2, z);
  }
  /** A pitched roof whose ridge runs along x. */
  roof(w: number, h: number, d: number, x: number, y: number, z: number) {
    const m = this.add(new Mesh(new CylinderGeometry(0.02, 1, 1, 4, 1), SLATE), x, y + h / 2, z);
    m.geometry.rotateY(Math.PI / 4);
    m.scale.set(w / Math.SQRT2, h, d / Math.SQRT2);
    return m;
  }
  window(x: number, y: number, z: number, w = 1.3, h = 2) {
    this.box(DARK, w + 0.6, h + 0.6, 0.3, x, y - 0.3, z);
    const m = this.box(LIGHT, w, h, 0.3, x, y, z - 0.15);
    m.castShadow = false;
  }
  lantern(x: number, z: number, high = 6) {
    this.post(DARK, 0.18, high, x, 0, z);
    this.box(DARK, 1.6, 0.2, 0.2, x + 0.7, high - 0.2, z);
    this.glow(x + 1.3, high - 1, z, 5);
    this.box(LIGHT, 0.6, 0.9, 0.6, x + 1.3, high - 1.5, z);
  }
  glow(x: number, y: number, z: number, size: number, color = "#ffb54d") {
    const s = new Sprite(
      new SpriteMaterial({ map: glow(), color, transparent: true, depthWrite: false, fog: false }),
    );
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    this.group.add(s);
    return s;
  }
}

/** One shape per building. Each level adds something you can count from the sea. */
const SHAPES: Record<BuildingId, (k: Kit, level: number) => void> = {
  sawmill(k, level) {
    k.box(WOOD, 15, 6, 10, 0, 0, 2);
    k.roof(18, 5, 13, 0, 6, 2);
    k.window(-4, 2.5, -3.2);
    const blade = k.add(new Mesh(new CylinderGeometry(2.6, 2.6, 0.25, 14), STONE), 9.5, 2.6, -2);
    blade.rotation.x = Math.PI / 2;
    k.moving.push((t) => {
      blade.rotation.y = t * 4;
    });
    for (let i = 0; i < level * 3; i++) {
      const log = k.add(
        new Mesh(new CylinderGeometry(0.75, 0.75, 9, 8), i % 2 ? WOOD : DARK),
        -6 + (i % 5) * 1.6 + Math.floor(i / 5) * 0.8,
        0.75 + Math.floor(i / 5) * 1.35,
        -7,
      );
      log.rotation.x = Math.PI / 2;
    }
  },
  quarry(k, level) {
    for (let i = 0; i < 3 + level * 2; i++) {
      const row = i % 5;
      k.box(
        i % 3 ? STONE : PALE,
        4,
        2.2,
        3.4,
        -8 + row * 4.3 + (i >= 5 ? 2 : 0),
        Math.floor(i / 5) * 2.2,
        -3 - (i % 2) * 0.5,
      );
    }
    k.post(WOOD, 0.5, 13 + level, 6, 0, 4);
    const arm = new Group();
    arm.position.set(6, 12 + level, 4);
    const beam = new Mesh(new BoxGeometry(14, 0.7, 0.7), WOOD);
    beam.position.x = -4;
    const rope = new Mesh(new CylinderGeometry(0.1, 0.1, 6), DARK);
    rope.position.set(-10, -3, 0);
    const load = new Mesh(new BoxGeometry(2.6, 1.8, 2.2), PALE);
    load.position.set(-10, -6.6, 0);
    beam.castShadow = load.castShadow = true;
    arm.add(beam, rope, load);
    k.group.add(arm);
    k.moving.push((t) => {
      arm.rotation.y = Math.sin(t * 0.35) * 0.5;
    });
    k.lantern(-10, 2);
  },
  store(k, level) {
    const wide = 11 + level * 2.5;
    k.box(STONE, wide, 3, 11, 0, 0, 2);
    k.box(PLASTER, wide - 1, 5, 10, 0, 3, 2);
    k.roof(wide + 3, 6, 14, 0, 8, 2);
    k.box(DARK, 4, 4.6, 0.5, 0, 0, -3.7);
    for (let i = 0; i < level; i++) {
      k.post(WOOD, 1, 2.3, -wide / 2 + 1 + i * 2.3, 0, -6.5, 9);
      k.window(-wide / 2 + 2 + i * ((wide - 4) / 4), 4.6, -3.2, 1, 1.5);
    }
  },
  longhouse(k, level) {
    const wide = 15 + level * 3;
    k.box(STONE, wide + 1, 1.2, 12, 0, 0, 2);
    k.box(WOOD, wide, 5, 10.5, 0, 1.2, 2);
    k.roof(wide + 4, 8, 15, 0, 6, 2);
    k.box(DARK, 3, 4.2, 0.5, 0, 1, -3.5);
    for (let i = 0; i < level; i++) {
      const x = (i % 2 ? 1 : -1) * (3.6 + Math.floor(i / 2) * 3.4);
      k.window(x, 3, -3.4);
      k.box(STONE, 1.6, 5, 1.6, x, 9.5, 3);
      k.glow(x, 15.5, 3, 4, "#9fb0bd").material.opacity = 0.35;
    }
  },
  forge(k, level) {
    k.box(STONE, 13, 6.5, 11, 0, 0, 2);
    k.roof(16, 4.5, 14, 0, 6.5, 2);
    k.box(DARK, 6.6, 5, 0.4, -1, 0, -3.5);
    k.box(EMBER, 5.4, 3.8, 0.4, -1, 0, -3.7);
    const fire = k.glow(-1, 2.6, -5, 15, "#ff8a3c");
    k.moving.push((t) => {
      fire.scale.setScalar(14 + Math.sin(t * 9) * 0.9 + Math.sin(t * 23) * 0.6);
    });
    k.post(STONE, 2, 15 + level * 1.6, 4.5, 0, 5, 8);
    k.glow(4.5, 16 + level * 1.6, 5, 5, "#ff8a3c");
    // Plates from the hunts hang on a rack beside the door.
    k.box(WOOD, 0.5, 5, 0.5, 7.6, 0, -6);
    k.box(WOOD, 0.5, 5, 0.5, 7.6 + level * 2.6, 0, -6);
    k.box(WOOD, level * 2.6 + 1, 0.4, 0.5, 7.6 + level * 1.3, 4.8, -6);
    for (let i = 0; i < level; i++) {
      k.box(BRASS, 2.2, 3.3, 0.3, 8.9 + i * 2.6, 1.2, -6.1);
      k.box(BRONZE, 1.8, 2.9, 0.4, 8.9 + i * 2.6, 1.4, -6.2);
    }
  },
  bell(k, level) {
    const high = 12 + level * 3.5;
    k.box(STONE, 8, 4, 8, 0, 0, 0);
    for (const x of [-2.8, 2.8]) for (const z of [-2.8, 2.8]) k.post(WOOD, 0.55, high, x, 4, z);
    for (let y = 7; y < high + 2; y += 3.5) k.box(DARK, 6.6, 0.45, 6.6, 0, y, 0);
    k.add(new Mesh(new ConeGeometry(6, 5.5, 4), SLATE), 0, high + 7, 0).rotation.y = Math.PI / 4;
    const bell = new Group();
    bell.position.set(0, high + 4, 0);
    const body = new Mesh(new CylinderGeometry(0.9, 1.9, 2.8, 10), BRASS);
    body.position.y = -1.7;
    const clapper = new Mesh(new SphereGeometry(0.5, 6, 5), DARK);
    clapper.position.y = -3.2;
    body.castShadow = true;
    bell.add(body, clapper);
    k.group.add(bell);
    k.glow(0, high + 2, 0, 9);
    k.moving.push((t) => {
      bell.rotation.x = Math.sin(t * 1.7) * 0.16;
    });
  },
};

/** Where each building stands, from the middle of the town, in metres. */
const PLOTS: Record<BuildingId, [x: number, z: number]> = {
  sawmill: [-88, 2],
  forge: [-46, -6],
  longhouse: [0, 4],
  bell: [37, -8],
  store: [74, 2],
  quarry: [116, -4],
};

const eye = new Vector3();

/** The buildings of one town. It stands in the hunt and in the town page alike. */
export class TownLook {
  static readonly centre = new Vector3(0, 0, T.field.town + 24);
  private readonly plots = new Map<BuildingId, Group>();
  /** What is drawn now: the level, and whether builders are at work. */
  readonly shown = new Map<BuildingId, string>();
  private moving = new Map<BuildingId, Kit["moving"]>();

  constructor(scene: Scene) {
    for (const id of BUILDING_IDS) {
      const plot = new Group();
      const [x, z] = PLOTS[id];
      plot.position.copy(TownLook.centre).add(eye.set(x, 0, z));
      plot.scale.setScalar(1.6);
      this.plots.set(id, plot);
      scene.add(plot);
    }
  }

  /** Call whenever the town may have changed. Only what is different gets built again. */
  sync(town: Town) {
    for (const id of BUILDING_IDS) {
      const level = town.levels[id];
      const working = town.queue[0]?.id === id;
      const key = `${level} ${working}`;
      if (this.shown.get(id) === key) continue;
      this.shown.set(id, key);
      const plot = this.plots.get(id)!;
      for (const old of plot.children)
        old.traverse((part) => part instanceof Mesh && part.geometry.dispose());
      plot.clear();
      const kit = new Kit();
      kit.box(STONE, 24, 0.7, 19, 0, -0.1, 0);
      if (level) SHAPES[id](kit, level);
      else {
        // An empty plot: four stakes and a light, so you can see that something may stand here.
        for (const x of [-9, 9]) for (const z of [-6, 6]) kit.post(WOOD, 0.3, 2.4, x, 0.5, z);
        kit.lantern(-9, -6, 4.5);
      }
      if (working) scaffold(kit);
      plot.add(kit.group);
      this.moving.set(id, kit.moving);
    }
  }

  draw(time: number) {
    for (const moves of this.moving.values()) for (const move of moves) move(time);
  }

  /** Looks at the town from the sea side. `shift` moves it right of the text beside it. */
  frame(lens: PerspectiveCamera, time: number, shift: number) {
    const narrow = Math.max(1, 1.5 / lens.aspect);
    const turn = Math.sin(time * 0.07) * 0.1 - 0.22;
    eye.set(Math.sin(turn) * 150 * narrow, 30 * narrow, -Math.cos(turn) * 150 * narrow);
    lens.position.copy(TownLook.centre).add(eye);
    lens.lookAt(eye.copy(TownLook.centre).setY(16));
    // Facing the land, screen left is +x.
    lens.translateX(-shift * 70);
  }
}

function scaffold(k: Kit) {
  for (const x of [-11, 0, 11]) for (const z of [-8, 8]) k.post(WOOD, 0.28, 14, x, 0, z, 5);
  for (const y of [4.5, 9, 13.2]) for (const z of [-8, 8]) k.box(WOOD, 23, 0.3, 1.6, 0, y, z);
  for (const x of [-11, 11]) k.box(WOOD, 0.3, 0.3, 16, x, 9, 0);
  k.glow(0, 11, -9, 10);
}
