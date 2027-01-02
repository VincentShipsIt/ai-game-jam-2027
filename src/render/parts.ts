import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from "three";
import { Sculpt, tau } from "./look/sculpt";
import { glow } from "./shapes";
import type { Material, Part, Standing, Vec } from "./village";

/** A part is one or more of these. Without a material of its own a piece takes that of its row. */
interface Piece {
  shape: BufferGeometry;
  of?: Material;
  tint?: string;
}

/** Every shape stands on the ground, 1 wide, 1 high and 1 deep, so that a row's size is its size. */
const box = (w = 1, h = 1, d = 1, x = 0, y = 0, z = 0) =>
  new BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const post = (r = 0.5, h = 1) => new CylinderGeometry(r * 0.85, r, h, 7).translate(0, h / 2, 0);

/** A boulder from rings of [height, width]. With more `corners` the outline is closer to a box. */
function boulder(rings: readonly (readonly [number, number])[], sides: number, corners: number) {
  const s = new Sculpt();
  s.grid(sides, rings.length - 1, (u, _v, i, j) => {
    const sin = Math.sin(u * tau);
    const cos = Math.cos(u * tau);
    const wide = (Math.abs(sin) ** corners + Math.abs(cos) ** corners) ** (-1 / corners);
    const broken = 1 + 0.018 * Math.sin((i % sides) * 2.4 + j) - 0.018;
    const r = 0.5 * rings[j][1] * wide * broken;
    return [[r * sin, rings[j][0], r * cos], "#fff"];
  });
  return s.geometry();
}

const block: Piece[] = [{ shape: box() }];
export const SHAPES: Record<Exclude<Part, "glow">, readonly Piece[]> = {
  beam: block,
  wall: block,
  course: block,
  plinth: block,
  edge: block,
  band: block,
  door: block,
  post: [{ shape: post() }],
  roof: [{ shape: new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0) }],
  window: [
    { shape: box() },
    { shape: box(1.46, 1.3, 0.8, 0, -0.15, 0.2), of: "wood", tint: "#3a2f29" },
  ],
  disc: [
    { shape: new CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2).translate(0, 0.5, 0) },
  ],
  bell: [
    { shape: new CylinderGeometry(0.24, 0.5, 0.76, 10).translate(0, 0.62, 0) },
    { shape: new SphereGeometry(0.14, 6, 5).translate(0, 0.14, 0) },
  ],
  lantern: [
    { shape: post(0.18, 6) },
    { shape: box(1.6, 0.2, 0.2, 0.7, 5.7) },
    { shape: box(0.6, 0.9, 0.6, 1.3, 4.5), of: "light" },
  ],
  palm: [
    {
      shape: boulder(
        [
          [0, 1],
          [0.6, 0.98],
          [0.88, 0.955],
          [1, 0.93],
          [1, 0],
        ],
        36,
        5,
      ),
    },
  ],
  knuckle: [
    {
      shape: boulder(
        [
          [0, 1],
          [0.6, 0.97],
          [0.86, 0.78],
          [1, 0.45],
          [1, 0],
        ],
        9,
        2.6,
      ),
    },
  ],
};

const COLORS: Record<Material, string> = {
  wood: "#5e4532",
  slate: "#3f4f5d",
  stone: "#737a7d",
  bronze: "#b06c2c",
  light: "#ffc861",
  ember: "#ff8a3c",
};
/** A glow is softer than the lamp it is around. */
const GLOWS: Record<Material | "smoke", string> = {
  ...COLORS,
  light: "#ffb54d",
  smoke: "#9fb0bd",
};
/** The one set of materials. The corners carry the colours, so a tint costs no further call. */
export const makeMaterials = () => {
  const solid = (roughness: number, metalness = 0) =>
    new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness, metalness });
  const bright = () => new MeshBasicMaterial({ vertexColors: true, fog: false });
  return {
    wood: solid(0.9),
    slate: solid(0.75),
    stone: solid(0.95),
    bronze: solid(0.45, 0.4),
    light: bright(),
    ember: bright(),
  } satisfies Record<Material, unknown>;
};
export const isBright = (m: Material) => m === "light" || m === "ember";

const colors = new Map<string, Color>();
function colorOf(text: string) {
  const c = colors.get(text) ?? new Color(text);
  colors.set(text, c);
  return c;
}

/** Rows and where the thing they belong to stands. */
export interface Placed {
  rows: readonly Standing[];
  at: Vec;
  scale: number;
}

const m = new Matrix4();
const local = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const v = new Vector3();
const s = new Vector3();

/** The corners of some rows, three for each triangle, apart by material. */
export type Shaped = ReadonlyMap<Material, { position: Float32Array; color: Float32Array }>;

/** Works out every corner of these rows. Slow next to `join`, so only for what has changed. */
export function shape({ rows, at, scale }: Placed): Shaped {
  const found = new Map<Material, { piece: Piece; row: Standing }[]>();
  for (const row of rows) {
    if (row.part === "glow") continue;
    for (const piece of SHAPES[row.part]) {
      const material = piece.of ?? (row.of as Material);
      const list = found.get(material);
      if (list) list.push({ piece, row });
      else found.set(material, [{ piece, row }]);
    }
  }
  const shaped = new Map<Material, { position: Float32Array; color: Float32Array }>();
  for (const [material, list] of found) {
    const length = list.reduce((sum, { piece }) => sum + piece.shape.index!.count * 3, 0);
    const position = new Float32Array(length);
    const color = new Float32Array(length);
    let next = 0;
    for (const { piece, row } of list) {
      local.compose(
        v.fromArray(row.at),
        q.setFromEuler(e.set(...(row.turn ?? ([0, 0, 0] as const)))),
        s.fromArray(row.size),
      );
      m.makeScale(scale, scale, scale)
        .setPosition(...at)
        .multiply(local);
      const c = colorOf(piece.tint ?? (piece.of ? undefined : row.tint) ?? COLORS[material]);
      const corners = piece.shape.index!;
      for (let i = 0; i < corners.count; i++, next += 3) {
        v.fromBufferAttribute(piece.shape.attributes.position, corners.getX(i))
          .applyMatrix4(m)
          .toArray(position, next);
        c.toArray(color, next);
      }
    }
    shaped.set(material, { position, color });
  }
  return shaped;
}

/** Puts all of one material into one shape, to be drawn in one call. False when there is none. */
export function join(all: readonly Shaped[], material: Material, into: BufferGeometry) {
  const found = all.flatMap((shaped) => shaped.get(material) ?? []);
  const length = found.reduce((sum, { position }) => sum + position.length, 0);
  const position = new Float32Array(length);
  const color = new Float32Array(length);
  let next = 0;
  for (const one of found) {
    position.set(one.position, next);
    color.set(one.color, next);
    next += one.position.length;
  }
  into.dispose();
  into.setAttribute("position", new BufferAttribute(position, 3));
  into.setAttribute("color", new BufferAttribute(color, 3));
  into.computeBoundingSphere();
  return length > 0;
}

/** Soft lights that face the camera, all in one call. */
export const glowMaterial = () =>
  new ShaderMaterial({
    uniforms: { map: { value: glow() }, time: { value: 0 } },
    vertexShader: `attribute vec4 place; attribute vec4 tint; attribute float flicker;
    uniform float time; varying vec2 st; varying vec4 shade;
    void main(){
      st=uv; shade=tint;
      float size=place.w*(1.+flicker*(.06*sin(time*9.)+.04*sin(time*23.)));
      vec4 at=viewMatrix*vec4(place.xyz,1.);
      at.xy+=position.xy*size;
      gl_Position=projectionMatrix*at;
    }`,
    fragmentShader: `uniform sampler2D map; varying vec2 st; varying vec4 shade;
    void main(){
      gl_FragColor=texture2D(map,st)*shade;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    transparent: true,
    depthWrite: false,
  });

const quad = new PlaneGeometry();
/** Where the glows are, in the world. `origin` is the middle of the village. */
export function glows(all: readonly Placed[], origin: Vector3) {
  const place: number[] = [];
  const tint: number[] = [];
  const flicker: number[] = [];
  const at = new Vector4();
  for (const { rows, at: on, scale } of all)
    for (const row of rows) {
      if (row.part !== "glow") continue;
      at.set(...row.at, row.size[0]).multiplyScalar(scale);
      place.push(at.x + on[0] + origin.x, at.y + on[1] + origin.y, at.z + on[2] + origin.z, at.w);
      tint.push(...colorOf(row.tint ?? GLOWS[row.of]).toArray(), row.of === "smoke" ? 0.35 : 1);
      flicker.push(row.flicker ?? 0);
    }
  const g = new InstancedBufferGeometry();
  g.index = quad.index;
  g.attributes.position = quad.attributes.position;
  g.attributes.uv = quad.attributes.uv;
  g.setAttribute("place", new InstancedBufferAttribute(new Float32Array(place), 4));
  g.setAttribute("tint", new InstancedBufferAttribute(new Float32Array(tint), 4));
  g.setAttribute("flicker", new InstancedBufferAttribute(new Float32Array(flicker), 1));
  g.instanceCount = flicker.length;
  return g;
}
