import {
  BufferGeometry,
  Group,
  Mesh,
  type PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  Vector3,
} from "three";
import { BUILDING_IDS, type BuildingId, type Town, villageSize, villageStage } from "../sim/town";
import { T } from "../sim/tuning";
import { reflect } from "./look/tide";
import {
  glowMaterial,
  glows,
  isBright,
  join,
  makeMaterials,
  type Placed,
  type Shaped,
  shape,
} from "./parts";
import {
  BUILDINGS,
  COMMON,
  EMPTY,
  GROUND,
  HAND,
  type Material,
  type Move,
  PIVOTS,
  PLOT,
  PLOT_SCALE,
  PLOTS,
  SCAFFOLD,
  type Stage,
  standing,
} from "./village";

/** How each moving piece turns about its pivot. */
const MOVES: Record<Move, (piece: Group, time: number) => void> = {
  saw: (piece, t) => {
    piece.rotation.z = t * 4;
  },
  crane: (piece, t) => {
    piece.rotation.y = Math.sin(t * 0.35) * 0.5;
  },
  bell: (piece, t) => {
    piece.rotation.x = Math.sin(t * 1.7) * 0.16;
  },
};
const MOVE_IDS = Object.keys(MOVES) as Move[];

/** `?stage=0` to `?stage=3` shows that stage for tests and pictures. The saved town stays as it is. */
function askedStage(): Stage | undefined {
  const asked = new URLSearchParams(globalThis.location?.search).get("stage");
  return asked && /^[0-3]$/.test(asked) ? (Number(asked) as Stage) : undefined;
}

const eye = new Vector3();
/** How high over the water you look from, in metres. */
const EYE = 36;
/** The box around the biggest village and its hand, from the middle of the village and the water. */
const OUTLINE = { middle: 2, half: 166, foot: -4, top: 100, front: 40 };
/** The parts of a picture that lie under text, from 0 to 1 of its width or height. */
export interface Covered {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The village of one town. It stands in the hunt and in the town page alike. */
export class TownLook {
  static readonly centre = new Vector3(0, 0, T.field.town + 70);
  /** What is drawn now: the level, and whether builders are at work. */
  readonly shown = new Map<BuildingId, string>();
  stage: Stage = 0;
  private look = "";
  private readonly pieces = new Map<
    BuildingId | "common",
    { key: string; placed: Placed; shaped: Shaped }
  >();
  private readonly asked = askedStage();
  private readonly materials = makeMaterials();
  private readonly still: Map<Material, Mesh>;
  private readonly moving = new Map<Move, { piece: Group; meshes: Map<Material, Mesh> }>();
  private readonly lights: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(scene: Scene) {
    const village = new Group();
    village.position.copy(TownLook.centre).setY(HAND);
    this.still = this.meshes(village, Object.keys(this.materials) as Material[]);
    for (const move of MOVE_IDS) {
      const piece = new Group();
      piece.scale.setScalar(PLOT_SCALE);
      const rows = BUILDINGS[PIVOTS[move].of].filter((row) => row.moves === move);
      const used = new Set(rows.flatMap(({ of }) => of as Material | readonly Material[]));
      this.moving.set(move, { piece, meshes: this.meshes(piece, [...used]) });
      village.add(piece);
    }
    this.lights = new Mesh(new BufferGeometry(), glowMaterial());
    this.lights.frustumCulled = false;
    this.lights.visible = false;
    // The water shows what shines.
    for (const id of ["light", "ember"] as const) reflect(this.still.get(id)!);
    reflect(this.lights);
    scene.add(village, this.lights);
  }

  private meshes(parent: Group, used: Material[]) {
    return new Map(
      used.map((id) => {
        const mesh = new Mesh(new BufferGeometry(), this.materials[id]);
        mesh.castShadow = mesh.receiveShadow = !isBright(id);
        mesh.visible = false;
        parent.add(mesh);
        return [id, mesh] as const;
      }),
    );
  }

  /** Call whenever the town may have changed. Only then the village is put together again. */
  sync(town: Town) {
    const stage = this.asked ?? (villageStage(town) as Stage);
    this.stage = stage;
    const size = villageSize(town);
    for (const id of BUILDING_IDS)
      this.shown.set(id, `${town.levels[id]} ${town.queue[0]?.id === id}`);
    const look = [stage, size, ...this.shown.values()].join();
    if (look === this.look) return;
    this.look = look;

    // Only what has changed is worked out again. A building may be finished in the middle of a hunt.
    this.refresh("common", `${stage} ${size}`, () => ({
      rows: standing([...GROUND, ...COMMON], { stage, size }),
      at: [0, 0, 0],
      scale: 1,
    }));
    for (const id of BUILDING_IDS) {
      const level = town.levels[id];
      const isWorking = town.queue[0]?.id === id;
      const isNew = this.refresh(id, `${stage} ${this.shown.get(id)}`, () => {
        const rows = [
          ...PLOT,
          ...(level ? BUILDINGS[id] : EMPTY),
          ...(isWorking ? SCAFFOLD : []),
        ].filter((row) => !row.moves);
        const [x, z] = PLOTS[id];
        return { rows: standing(rows, { stage, level }), at: [x, 0, z], scale: PLOT_SCALE };
      });
      if (isNew) this.move(id, stage, level);
    }
    const all = [...this.pieces.values()];
    for (const [id, mesh] of this.still)
      mesh.visible = join(
        all.map((p) => p.shaped),
        id,
        mesh.geometry,
      );
    this.lights.geometry.dispose();
    this.lights.geometry = glows(
      all.map((p) => p.placed),
      eye.copy(TownLook.centre).setY(HAND),
    );
    this.lights.visible = true;
  }

  /** True when this piece of the village had to be worked out again. */
  private refresh(id: BuildingId | "common", key: string, place: () => Placed) {
    if (this.pieces.get(id)?.key === key) return false;
    const placed = place();
    this.pieces.set(id, { key, placed, shaped: shape(placed) });
    return true;
  }

  /** The moving pieces of one building. */
  private move(id: BuildingId, stage: Stage, level: number) {
    for (const [move, { piece, meshes }] of this.moving) {
      const { of, at, grow } = PIVOTS[move];
      if (of !== id) continue;
      const [x, z] = PLOTS[id];
      const pivot = (i: number) => (at[i] + grow[i] * level) * PLOT_SCALE;
      piece.visible = level > 0;
      piece.position.set(x + pivot(0), pivot(1), z + pivot(2));
      const rows = BUILDINGS[id].filter((row) => row.moves === move);
      const shaped = shape({ rows: standing(rows, { stage, level }), at: [0, 0, 0], scale: 1 });
      for (const [material, mesh] of meshes) mesh.visible = join([shaped], material, mesh.geometry);
    }
  }

  draw(time: number) {
    for (const [move, { piece }] of this.moving) MOVES[move](piece, time);
    this.lights.material.uniforms.time.value = time;
  }

  /**
   * Looks at the town from the sea, so that the whole of it lies in the part of the picture that
   * nothing covers. The camera stays level: towers stay upright and the sea a straight line.
   */
  static frame(lens: PerspectiveCamera, time: number, covered: Partial<Covered> = {}) {
    const { left = 0, right = 0, top = 0, bottom = 0 } = covered;
    const tall = Math.tan((lens.fov * Math.PI) / 360);
    const wide = tall * lens.aspect;
    const away =
      OUTLINE.front +
      Math.max(
        OUTLINE.half / (wide * (1 - left - right)),
        (OUTLINE.top - OUTLINE.foot) / 2 / (tall * (1 - top - bottom)),
      );
    const turn = Math.sin(time * 0.07) * 0.05 - 0.04;
    eye.set(OUTLINE.middle - Math.sin(turn) * away, EYE, -Math.cos(turn) * away);
    lens.position.copy(TownLook.centre).add(eye);
    lens.lookAt(eye.set(OUTLINE.middle, EYE, 0).add(TownLook.centre));
    // Where the middle of the outline is, and where it should be. Half the picture is 1.
    const middle = ((OUTLINE.top + OUTLINE.foot) / 2 - EYE) / (away * tall);
    const { aspect } = lens;
    lens.setViewOffset(
      aspect,
      1,
      ((right - left) * aspect) / 2,
      (bottom - top - middle) / 2,
      aspect,
      1,
    );
    return away;
  }
}
