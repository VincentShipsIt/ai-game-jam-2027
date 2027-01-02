import { type BufferGeometry, Group, type Material, Mesh, Object3D, Vector3 } from "three";
import { paint, Sculpt, tau } from "../sculpt";

export const brass = "#dfac5e",
  glint = "#ffe3a2",
  bronze = "#88643d",
  patina = "#548179",
  sea = "#41746b",
  iron = "#252327",
  leather = "#352d2b",
  steel = "#c9d4df",
  silver = "#f4f8ff",
  bevel = "#798ba4";

// Closed rings meet at a point and colour seams repeat a row. Drop the collapsed
// triangles once, keeping the separate vertices for the colours and normals.
function trimSeams(shape: BufferGeometry) {
  const index = shape.getIndex();
  if (!index) return;
  const position = shape.getAttribute("position");
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const x = index.getX(i),
      y = index.getX(i + 1),
      z = index.getX(i + 2);
    a.fromBufferAttribute(position, x);
    b.fromBufferAttribute(position, y);
    c.fromBufferAttribute(position, z);
    if (!a.equals(b) && !b.equals(c) && !c.equals(a)) faces.push(x, y, z);
  }
  shape.setIndex(faces);
}

/** A shape belongs to the workshop. Its transform and sockets belong to each wielder. */
export function part(sculpt: (s: Sculpt, level: number) => void) {
  const shapes = new Map<number, BufferGeometry>();
  return (level: number, material: Material = paint()) => {
    let shape = shapes.get(level);
    if (!shape) {
      const s = new Sculpt();
      sculpt(s, level);
      shape = s.geometry();
      trimSeams(shape);
      shapes.set(level, shape);
    }
    const mesh = new Mesh(shape, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
}

export function socket(parent: Object3D, name: string, y = 0, z = 0) {
  const point = new Object3D();
  point.name = name;
  point.position.set(0, y, z);
  parent.add(point);
  return point;
}

export type Mark = [y: number, z: number];

export function weapon(mesh: Mesh, start: Mark, finish: Mark, tip: Mark = finish) {
  const root = new Group();
  root.add(mesh);
  return {
    root,
    mesh,
    grip: socket(root, "grip"),
    tip: socket(root, "tip", ...tip),
    edgeFrom: socket(root, "edge-from", ...start),
    edgeTo: socket(root, "edge-to", ...finish),
  };
}

// Cross sections run from the spine to the edge, with the same relief on both cheeks.
// Repeated offsets make a sharp material boundary without another mesh.
type Profile = [z: number, height: number, tint: string, light?: number][];
export function faces(s: Sculpt, sections: [number, Profile][]) {
  const [base, heel] = sections[0];
  s.grid(1, heel.length - 1, (u, _v, _i, j) => {
    const [z, x, color] = heel[j];
    return [[(2 * u - 1) * x, base, z], color, 0.64];
  });
  for (const side of [-1, 1]) {
    s.grid(sections.length - 1, sections[0][1].length - 1, (u, v, i, j) => {
      const [y, profile] = sections[i];
      const [z, x, color, light = 1] = profile[j];
      return [[side * x, y, z], color, light, [u * 0.64 - v * 0.21, v * 0.39 + u * 0.44]];
    });
  }
}

export function collar(s: Sculpt, y: number, r: number, h: number, color = brass, z = 0) {
  s.loft(
    color,
    [
      [y - h, 0, 0, 0, z],
      [y - h, r * 0.84, r * 0.84, 0, z],
      [y - h * 0.66, r, r, 0, z],
      [y + h * 0.66, r, r, 0, z],
      [y + h, r * 0.84, r * 0.84, 0, z],
      [y + h, 0, 0, 0, z],
    ],
    10,
  );
}

/** Wraps with a raised leading edge and a shadow under the next turn. */
export function binding(
  s: Sculpt,
  from: number,
  to: number,
  r: number,
  turns: number,
  color: string,
  bend: (y: number) => number = () => 0,
) {
  const pitch = (to - from) / turns;
  s.grid(6, turns * 3, (u, _v, _i, j) => {
    const y = from + pitch * (Math.floor(j / 3) + [0, 0.13, 0.86][j % 3] + u - 0.5);
    const radius = r * [0.9, 1, 1.025][j % 3];
    return [
      [radius * Math.sin(u * tau), y, bend(y) + radius * Math.cos(u * tau)],
      color,
      [0.38, 1.38, 0.83][j % 3],
    ];
  });
}

/** A hammered boss with a dark seat. */
export function rivet(s: Sculpt, y: number, z: number, x: number, r: number) {
  for (const side of [-1, 1]) {
    s.grid(8, 3, (u, _v, _i, j) => {
      const radius = r * [1.22, 1, 0.76, 0][j];
      return [
        [
          side * (x + r * [-0.25, 0.04, 0.5, 0.75][j]),
          y + radius * Math.cos(u * tau),
          z + radius * Math.sin(u * tau),
        ],
        [iron, bronze, brass, glint][j],
      ];
    });
  }
}
