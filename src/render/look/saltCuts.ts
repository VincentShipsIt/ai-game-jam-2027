import { type BufferGeometry, Float32BufferAttribute } from "three";
import { random } from "../../sim/boxes";
import { Sculpt } from "./sculpt";

type Point = [number, number];

/** Intersect the square with the nearer half-plane of every pair of seeds. */
function cell(seed: Point, sites: Point[]) {
  let ring: Point[] = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ];
  for (const other of sites) {
    if (seed === other) continue;
    const dx = other[0] - seed[0],
      dz = other[1] - seed[1];
    const mid = ((other[0] + seed[0]) * dx + (other[1] + seed[1]) * dz) * 0.5;
    const out: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const da = a[0] * dx + a[1] * dz - mid,
        db = b[0] * dx + b[1] * dz - mid;
      const inside = da <= 0;
      if (inside) out.push(a);
      if (inside !== db <= 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    ring = out;
  }
  return ring;
}

/** One mesh per fracture pattern. Each vertex knows which fragment it rides on. */
export function fracture(pattern: number, detail: boolean) {
  const rand = random(651 + pattern * 101);
  const sites: Point[] = [];
  while (sites.length < 8 + pattern) {
    const x = rand() * 1.88 - 0.94,
      z = rand() * 1.88 - 0.94;
    if (sites.every(([a, b]) => Math.hypot(a - x, b - z) > 0.36)) sites.push([x, z]);
  }
  const shape = new Sculpt();
  const pivots: number[] = [],
    phasing: number[] = [];
  for (const site of sites) {
    const ring = cell(site, sites);
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    const phase = rand();
    phasing.push(phase);
    const steps = detail ? 4 : 2;
    shape.grid(ring.length * steps, 5, (_u, _v, i, j) => {
      const k = Math.floor(i / steps);
      const a = ring[k % ring.length],
        b = ring[(k + 1) % ring.length];
      const t = (i % steps) / steps;
      const inset = [0, 0.92, 1, 1, 0.91, 0][j];
      const height = [-1.1, -1.1, -0.95, -0.088, 0, 0][j];
      pivots.push(x, z, phase);
      return [
        [
          x + (a[0] + t * (b[0] - a[0]) - x) * inset,
          height,
          z + (a[1] + t * (b[1] - a[1]) - z) * inset,
        ],
        "#fff",
        1,
        [j === 3 ? 1 : j === 4 ? 0.42 : 0, j >= 4 ? 1 : 0],
      ];
    });
  }
  const geometry = shape.geometry();
  geometry.setAttribute("pivot", new Float32BufferAttribute(pivots, 3));
  return { geometry, phasing };
}

/** Intact salt has no interior cuts. Adjacent tiles share the same displaced boundary samples. */
export function pan(detail: boolean) {
  const n = detail ? 18 : 7;
  const shape = new Sculpt();
  shape.grid(n, n, (u, v) => [[u * 2 - 1, 0, 1 - v * 2], "#fff", 1, [0, 1]]);
  for (let i = 0; i < 4; i++) {
    shape.grid(n, 1, (u, v) => {
      const t = u * 2 - 1;
      return [[[t, 1, -t, -1][i], -1.1 * (1 - v), [1, -t, -1, t][i]], "#fff", 1, [0, 0]];
    });
  }
  const geometry: BufferGeometry = shape.geometry();
  geometry.setAttribute(
    "pivot",
    new Float32BufferAttribute(new Float32Array(shape.vertexCount * 3), 3),
  );
  return geometry;
}
