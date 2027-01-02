import type { Vector3 } from "three";
import { blend, clamp, Form, noise, ss } from "./breakpalm-form";
import { BACK, GAP, HIDE, SLATE, SLATE2 } from "./breakpalm-hide";

/** A thick outcrop with a continuous climbing surface. The two leaves
 * of slate meet at a slant, while the top follows the tread of the box. */
export function outcrop(h: Vector3, index: number) {
  const f = new Form();
  const seed = 41 + 17 * index;
  const nx = Math.max(4, Math.ceil(h.x * 0.65));
  const nz = Math.max(4, Math.ceil(h.z * 0.65));
  const strike = index < 3 || index === 6 ? -1 : 1;

  // A single outline shared by the cap and the side. Blunt the corners
  // and break up the lip, keeping the middle high enough to carry a foot.
  function cap(u: number, v: number) {
    const x = h.x * u,
      z = h.z * v;
    const edge = Math.max(Math.abs(u), Math.abs(v));
    const corner = (u * v) ** 4;
    const grain = noise(x * 0.29, z * 0.31, seed);
    const fault = noise((x + z * 0.45) * 0.17, z * 0.06, seed + 2);
    const chip = ss(-0.15, -0.62, grain);
    const inset = clamp(
      0.18 + 0.14 * corner + 0.38 * chip - 0.52 * fault,
      -0.23,
      0.78 - 0.33 * corner,
    );
    const height = clamp(
      0.25 + 0.29 * fault + 0.19 * grain - edge ** 4 * (0.19 + 0.49 * chip + 0.22 * corner),
      -0.64 + 0.25 * corner,
      0.41,
    );
    return { x, z, grain, fault, chip, inset, height };
  }
  for (const top of [true, false]) {
    f.grid(
      nx,
      nz,
      (s, t) => {
        const u = s * 2 - 1,
          v = t * 2 - 1;
        const { x, z, grain, fault, chip, inset, height } = cap(u, v);
        const salt = ss(0.22, 0.78, grain + fault * 0.42);
        // Strata cross the tread obliquely. Iron stains collect where
        // a fracture continues out of the side and crosses the lip.
        const stain =
          ss(0.32, 0.78, -fault + grain * 0.41) * ss(0.4, 1, Math.max(Math.abs(u), Math.abs(v)));
        const hue = blend(BACK, SLATE2, clamp(0.47 + fault + grain * 0.24));
        return [
          [x - u * inset, top ? h.y + height : -h.y + 0.12, z - v * inset],
          {
            c: top ? blend(hue, "#634730", stain) : BACK,
            shell: top ? -1 + 1.75 * stain : 0,
            wet: top ? 0.35 : 1,
            wear: top ? 0.045 + 0.49 * salt : 0,
            ring: (strike * x + z * 0.48) * 0.37 + grain * 0.6,
            ao: top ? 0.84 - 0.24 * chip : 0.31,
            uv: [x, z],
          },
        ];
      },
      { inside: [0, 0, 0] },
    );
  }
  // From the buried underside, over a roll of hide, into the fissure
  // and out again over the broken leading edge of the upper leaf.
  const path: [number, number][] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < nx; i++) path.push([side * (1 - (2 * i) / nx), side]);
    for (let i = 0; i < nz; i++) path.push([-side, side * (1 - (2 * i) / nz)]);
  }
  f.grid(
    path.length,
    8,
    (s, _t, i, j) => {
      const [u, v] = path[i % path.length];
      const { x, z, grain, fault, chip, inset, height } = cap(u, v);
      const line = clamp(0.6 * strike * u + 0.35 * v + 1.6 * fault, -1, 1);
      const seam = Math.min(h.y - 1.1, h.y * (0.31 + 0.4 * line));
      const split = ss(-0.49, 0.31, grain - 0.32 * fault);
      const root = Math.min(seam - 0.68, 2.45 - h.y + 0.74 * grain);
      const y = [
        -h.y + 0.12,
        root - 0.53,
        root,
        root + 0.29,
        seam - 0.22,
        seam,
        seam + 0.23,
        h.y - 0.66 - 0.19 * chip,
        h.y + height,
      ][j];
      const cut = [inset, -0.09, -0.31, 0.05, -0.21, 0.61 * split - 0.17, -0.14, 0.03, inset][j];
      const d =
        j === 0 || j === 8
          ? inset
          : clamp(
              cut + 0.31 * grain + 0.45 * chip - 0.36 * fault + 0.18 * (u * v) ** 4,
              -0.32,
              0.61,
            );
      const skin = j <= 3;
      const shade = [0.35, 0.49, 0.94, 0.43, 0.91, 0.88 - 0.68 * split, 0.75, 1, 1][j];
      const mineral = blend(SLATE, SLATE2, clamp(0.41 + 0.6 * fault + 0.17 * line));
      const c = skin
        ? blend(BACK, HIDE, j === 2 ? 0.92 : 0.46)
        : j === 5
          ? blend(mineral, GAP, split)
          : mineral;
      const shift = (1 - j / 8) * (j ? 1 : 0) * (1.45 * strike + 0.54 * grain);
      return [
        [x - u * d + shift * (1 - u ** 4), y, z - v * d + 0.35 * shift * (1 - v ** 4)],
        {
          c,
          shell: skin ? 0 : -1,
          wet: skin ? 0.77 : 0.53,
          ao: shade,
          ring: (y - seam) * 1.5 + grain * 0.3,
          wear: j >= 7 ? 0.16 + 0.42 * ss(0.2, 0.65, grain) : 0,
          uv: [s * 4 * (h.x + h.z), y],
        },
      ];
    },
    { inside: [0, 0, 0], wrap: true, hard: [3, 4, 5, 6, 7] },
  );
  return f;
}
