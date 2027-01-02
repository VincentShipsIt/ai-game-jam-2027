import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LatheGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { random } from "../sim/boxes";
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

/** An outline drawn through the whole depth, with its middle at 0. */
const through = (points: readonly (readonly [number, number])[]) =>
  new ExtrudeGeometry(new Shape(points.map(([x, y]) => new Vector2(x, y))), {
    depth: 1,
    bevelEnabled: false,
  }).translate(0, 0, -0.5);

type Bone = readonly [x: number, top: number, z: number, half: number];
/**
 * A finger, thumb or arm lying down, along points of [x, height of its back, z, half its width].
 * Its underside is under water. Each point is a ring of flat faces, like broken rock. `arc` takes
 * only a part of the way around, and `lift` lays it over the rest, for a nail.
 */
function limb(path: readonly Bone[], seed: number, rough = 0.1, arc = [0, 1], lift = 0) {
  const s = new Sculpt();
  const rand = random(seed);
  const sides = arc[0] > 0 ? 3 : 9;
  const broken = Array.from({ length: path.length * (sides + 1) }, () => rand() - 0.5);
  s.grid(path.length - 1, sides, (_u, _v, i, j) => {
    const [x, top, z, half] = path[i];
    const [ax, , az] = path[Math.max(0, i - 1)];
    const [bx, , bz] = path[Math.min(path.length - 1, i + 1)];
    const long = Math.hypot(bx - ax, bz - az);
    // From one side under water, over the back, to the other side.
    const a = (arc[0] + (j / sides) * (arc[1] - arc[0])) * Math.PI;
    const chip = rough * broken[i * (sides + 1) + j];
    const wide = -Math.cos(a) * half * (1 + chip);
    const high = lift - 7 + (top + 7) * Math.sin(a) ** 0.62 * (1 + 0.6 * chip);
    return [[x + (wide * (bz - az)) / long, high, z - (wide * (bx - ax)) / long], "#fff"];
  });
  return s.geometry();
}
/** The joints are folds: a ring draws in, and a dark fold of skin lies over it. */
const FINGER: readonly Bone[] = [
  [0, 15, 16, 11],
  [0, 17.4, 5, 13],
  [0, 17.8, -1, 13.4],
  [0, 14.6, -3, 11.8],
  [0, 16.4, -4.4, 13.2],
  [0, 15, -14, 12.6],
  [0, 13.4, -20, 11.6],
  [0, 10.9, -22, 10.6],
  [0, 12.6, -23.4, 12],
  [0, 9.6, -33, 11.2],
  [0, 6, -42, 9.8],
  [0, 2, -47.5, 7.4],
  [0, -5, -50, 4],
];
const THUMB: readonly Bone[] = [
  [-84, 20, 56, 26],
  [-106, 26, 42, 25],
  [-118, 27, 30, 24],
  [-128, 25.5, 16, 21.5],
  [-130.5, 21, 13, 19],
  [-132, 24.6, 10.5, 21.4],
  [-140, 22.4, -2, 19.6],
  [-143.5, 19.8, -11, 17.6],
  [-144, 16, -14, 15.8],
  [-144.4, 18.6, -16, 18],
  [-142, 14.6, -30, 17],
  [-137, 8.6, -42, 14],
  [-132, 2, -49, 9],
  [-130, -5, -52, 5],
];

/** A fold of skin over the joint between two rings. */
const fold = (path: readonly Bone[], from: number, seed: number): Piece => ({
  shape: limb(
    [0, 1, 2, 3].map((i): Bone => {
      const a = path[from];
      const b = path[from + 2];
      const [x, top, z, half] = a.map((n, k) => n + ((b[k] - n) * (i - 0.4)) / 2.2);
      const out = i % 3 ? 1.1 : -0.8;
      return [x, top + out, z, half + out];
    }),
    seed,
    0.05,
  ),
  tint: "#434c56",
});

/** From one foot of a gateway over its round top to the other. */
const bow = (half: number, top: number) => [
  [-half, 0] as const,
  ...Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * (1 - i / 8);
    return [Math.cos(a) * half, top * (0.5 + 0.5 * Math.sin(a))] as const;
  }),
  [half, 0] as const,
];

/** Three rows of blocks with joints between them. Each block is one flat face, in one of two greys. */
const BLOCKS: readonly Piece[] = ["#5a646d", "#4e5861"].map((tint, grey) => {
  const s = new Sculpt();
  const rows = [
    [0, 0.34, 0.7, 1],
    [0, 0.18, 0.5, 0.84, 1],
    [0, 0.4, 0.68, 1],
  ];
  rows.forEach((edges, y) => {
    edges.slice(1).forEach((to, i) => {
      if ((i + y) % 2 !== grey) return;
      const from = edges[i];
      s.grid(1, 1, (u, v) => [
        [0.5 - (from + 0.012 + u * (to - from - 0.024)), (y + 0.05 + v * 0.9) / 3, 0],
        "#fff",
      ]);
    });
  });
  return { shape: s.geometry(), tint };
});

const block: Piece[] = [{ shape: box() }];
export const SHAPES: Record<Exclude<Part, "glow">, readonly Piece[]> = {
  beam: block,
  wall: block,
  course: block,
  plinth: block,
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
  pitch: [
    {
      shape: through([
        [-0.5, 0],
        [-0.5, -0.12],
        [0, 0.88],
        [0.5, -0.12],
        [0.5, 0],
        [0, 1],
      ]),
    },
  ],
  gable: [
    {
      shape: through([
        [-0.5, 0],
        [0.5, 0],
        [0, 1],
      ]),
    },
  ],
  cap: [
    {
      shape: new LatheGeometry(
        [
          [0, 0],
          [0.5, 0],
          [0.3, 0.24],
          [0.17, 0.5],
          [0.07, 0.8],
          [0, 1],
        ].map(([r, y]) => new Vector2(r * Math.SQRT2, y)),
        4,
        Math.PI / 4,
      ),
    },
  ],
  blocks: BLOCKS,
  arch: [{ shape: through([...bow(0.5, 1), ...bow(0.37, 0.82).reverse()]) }],
  mouth: [{ shape: through(bow(0.5, 1)) }],
  stairs: [0, 1, 2, 3, 4].map((i) => ({ shape: box(1, 1 - i / 5, 0.2, 0, 0, 0.4 - i * 0.2) })),
  boat: [
    {
      shape: through([
        [-0.5, 1],
        [-0.4, 0.2],
        [-0.3, 0],
        [0.3, 0],
        [0.4, 0.2],
        [0.5, 1],
        [0.3, 0.74],
        [-0.3, 0.74],
      ]),
      tint: "#94693f",
    },
    { shape: box(0.62, 0.1, 1.08, 0, 0.68), tint: "#b98548" },
    { shape: box(0.3, 0.42, 0.8, -0.1, 0.74), tint: "#7a5638" },
  ],
  lamp: [
    { shape: post(0.45, 8) },
    { shape: box(1.7, 2, 1.7, 0, 8), of: "light" },
    { shape: new ConeGeometry(1.7, 1.3, 4).rotateY(Math.PI / 4).translate(0, 10.6, 0) },
  ],
  flue: [
    {
      shape: new CylinderGeometry(0.3, Math.SQRT1_2, 1, 4)
        .rotateY(Math.PI / 4)
        .translate(0, 0.5, 0),
    },
    { shape: box(0.56, 0.06, 0.56, 0, 0.94) },
  ],
  flame: [
    { shape: new ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0) },
    { shape: new ConeGeometry(0.28, 0.66, 4).translate(0.3, 0.33, 0.1) },
  ],
  pier: [
    { shape: box(10.4, 0.04, 31, 0, 0.96) },
    ...[-14, 0, 13].map((z): Piece => ({ shape: post(0.75, 0.97).translate(4, 0, z) })),
    { shape: box(10.4, 0.03, 0.9, 0, 0.72, -14), tint: "#7a5638" },
    { shape: box(10.6, 0.05, 0.6, 0, 0.94, -15.4), tint: "#7a5638" },
  ],
  palm: [
    {
      shape: boulder(
        [
          [0, 1],
          [0.5, 0.99],
          [0.8, 0.965],
          [1, 0.93],
          [1, 0],
        ],
        44,
        6,
      ),
    },
  ],
  finger: [{ shape: limb(FINGER, 41) }, fold(FINGER, 2, 5), fold(FINGER, 6, 6)],
  nail: [{ shape: limb(FINGER.slice(9, 12), 1, 0, [0.27, 0.73], 0.9) }],
  thumb: [
    { shape: limb(THUMB, 57) },
    fold(THUMB, 3, 7),
    fold(THUMB, 7, 8),
    { shape: limb(THUMB.slice(10, 13), 1, 0, [0.3, 0.75], 0.9), tint: "#7c858e" },
  ],
  arm: [
    {
      shape: limb(
        [
          [-10, 8, 60, 36],
          [-40, 20, 66, 38],
          [-62, 30, 72, 40],
          [-84, 33, 80, 40],
          [-104, 42, 88, 43],
          [-126, 44, 97, 44],
          [-146, 53, 106, 47],
          [-176, 55, 120, 50],
          [-206, 64, 136, 54],
          [-246, 67, 160, 58],
          [-300, 78, 190, 66],
        ],
        73,
        0.34,
      ),
    },
  ],
};

const COLORS: Record<Material, string> = {
  wood: "#6e5039",
  slate: "#3a4753",
  stone: "#59636c",
  bronze: "#b0752f",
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
    bronze: solid(0.5, 0.15),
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

const cornersOf = (g: BufferGeometry) => (g.index ?? g.attributes.position).count;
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
    const length = list.reduce((sum, { piece }) => sum + cornersOf(piece.shape) * 3, 0);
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
      const { index, attributes } = piece.shape;
      for (let i = 0; i < cornersOf(piece.shape); i++, next += 3) {
        v.fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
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
