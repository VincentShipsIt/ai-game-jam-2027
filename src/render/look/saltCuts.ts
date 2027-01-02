import { random } from "../../sim/boxes";

export type Spot = [number, number];

/** Intersect the square with the nearer half-plane of every pair of seeds. */
function cell(seed: Spot, sites: Spot[]) {
  let ring: Spot[] = [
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
    const out: Spot[] = [];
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

/** The fragments one tile of salt breaks into, each with its middle. */
export function fragments(pattern: number, count = 7) {
  const rand = random(651 + pattern * 101);
  const sites: Spot[] = [];
  while (sites.length < count) {
    const x = rand() * 1.8 - 0.9,
      z = rand() * 1.8 - 0.9;
    if (sites.every(([a, b]) => Math.hypot(a - x, b - z) > 0.5)) sites.push([x, z]);
  }
  return sites.map((site) => {
    const ring = cell(site, sites);
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    return { ring, x, z, phase: rand() };
  });
}
