import { DoubleSide, Group, MeshBasicMaterial, MeshStandardMaterial } from "three";
import type { Plate } from "../../sim/giant";
import { coastRadius } from "./coast";
import { type Point, paint, Sculpt, tau } from "./sculpt";

export type ShellState = "whole" | "cracked" | "loose" | "gone" | "soft" | "hard";

const bed = new MeshBasicMaterial({ side: DoubleSide, vertexColors: true });

/** Two overlapping fans per plate. Split the fans on the same fault, all the way through the lip. */
// The hand uses the same local box contract, with its outward face on +Y.
export function shell(p: Pick<Plate, "box" | "side"> & { kind: Plate["kind"] | "hand" }) {
  const group = new Group(),
    h = p.box.half;
  const hand = p.kind === "hand",
    leg = p.kind === "leg",
    shoulder = p.kind === "shoulder",
    chest = p.kind === "chest";
  const height = hand ? h.z : h.y,
    width = shoulder ? h.z : h.x,
    depth = shoulder ? h.x : hand ? h.y : h.z;
  const sign = p.side ? 1 : -1;
  const metal = new MeshStandardMaterial({
    map: paint().map,
    vertexColors: true,
    side: DoubleSide,
    roughness: 0.43,
    metalness: 0.18,
  });
  metal.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
     outgoingLight+=diffuseColor.rgb*vec3(.31,.33,.32);
     #include <opaque_fragment>`,
    );
  };
  const scar = new Sculpt(),
    splits = new Sculpt();
  const mature = new Sculpt(),
    cut = new Sculpt(),
    soft = new Sculpt();
  for (let face = 0; face < (leg ? 4 : 1); face++) {
    function surface(x: number, y: number, d: number): Point {
      if (leg) {
        const a = Math.atan(x) + face * Math.PI * 0.5;
        const r = coastRadius(a, 4.2) * (width + d);
        return [r * Math.sin(a), y, r * Math.cos(a)];
      }
      if (hand) {
        const end = Math.min(1, Math.abs(y / height));
        return [
          width * x,
          depth + d - 0.38 * x * x - 1.24 * end ** 9,
          -height * Math.tanh((y / height) * 1.5),
        ];
      }
      if (shoulder) return [sign * (depth + d - 3.85 * x * x), y, width * x];
      return [x * width, y, depth + d - 1.6 * x * x - 0.48 * (y / height) ** 2];
    }
    function fan(k: number, x: number, t: number, d: number): Point {
      const a = face * Math.PI * 0.5 + Math.atan(x);
      const pleat =
        0.71 * Math.sin(7 * a + k) + 0.41 * Math.cos(12 * a - k) + 0.26 * Math.sin(23 * a + 1);
      const y =
        (k + t - 1) * height +
        (1 - t) * (-0.51 + pleat) +
        1.2 * Math.sin(3 * a + (k + t) * 0.92) +
        0.62 * Math.sin(5 * a) +
        Math.abs(x) ** 2 * (leg ? 1.13 : 2.24) * (1 - 0.38 * t) +
        (k === 0 ? 2.36 * t : 0);
      const taper = leg ? 1 : 1 - 0.19 * (y / height) ** 4 - 0.07 * Math.sin(Math.PI * t);
      return surface(x * taper, y, d);
    }
    const seam = (v: number) =>
      0.19 + 0.13 * Math.sin(6 * v + face) + 0.049 * Math.sin(17 * v) + 0.024 * Math.sin(38 * v);
    for (let k = 0; k < 2; k++) {
      const profile: [number, number, string][] = [
        [0, -1.7, "#513b32"],
        [0, 0.13, "#af723b"],
        [0.033, 0.32, "#fff0ab"],
        [0.091, 0.34, "#e7aa5d"],
        [0.117, 0.23, "#86623a"],
        [0.18, 0.24, "#6f9073"],
        [0.34, 0.38, "#819d87"],
        [0.39, 0.2, "#3e5e54"],
        [0.53, 0.32, "#589486"],
        [0.77, 0.15, "#456d5e"],
        [1, -0.38, "#1b3938"],
        [1, -1.72, "#412d26"],
      ];
      for (const side of [-1, 1]) {
        for (const form of [mature, cut, soft]) {
          form.grid(8, profile.length - 1, (u, _v, i, j) => {
            const [t, d, c] = profile[j];
            const fault = seam(k + t);
            const x = fault + (side - fault) * u;
            const a = face * Math.PI * 0.5 + Math.atan(x);
            const grit =
              0.14 * Math.sin(13 * a + k + t) +
              0.09 * Math.cos(21 * a - t * 3) +
              0.043 * Math.sin(43 * a + k);
            const vein = 0.5 + 0.5 * Math.cos(a * 18 + t * 1.76);
            const ridge = 0.76 * Math.exp(-24 * (x + 0.16) ** 2) + grit + vein ** 3 * 0.49;
            const raised = form === cut ? (1 - u) ** 2 : 0;
            const lip = i === 8 && !leg;
            const z =
              form === soft
                ? -0.37 + 0.09 * Math.sin(t * 3)
                : d + ridge * (1 - t) + raised * (side > 0 ? 4.7 : 0.6) * (1.2 - t);
            const offset = hand ? Math.min(0.11, z * 0.42) : z;
            let point: Point;
            if (form === soft) {
              const y =
                (k + t - 1) * height * (0.86 + 0.067 * Math.cos(a * 5) + 0.032 * Math.sin(a * 11));
              point = surface(
                x * (leg ? 1 : 0.92 - 0.14 * (y / height) ** 4),
                y,
                lip ? -1.35 : offset,
              );
            } else point = fan(k, x + side * raised * 0.17, t, lip ? -1.35 : offset);
            return [
              point,
              form === soft ? "#e1e6cd" : lip ? "#674731" : c,
              1.28 + grit * 2 + 0.21 * vein,
              [x * 0.86, t * 0.84 + 0.18 * Math.sin(a * 6)],
            ];
          });
        }
      }
      splits.grid(2, 22, (u, v) => [
        fan(k, seam(k + v) + 0.043 * (u - 0.5), v, -0.18),
        u === 0.5 ? "#ffae54" : "#622b22",
      ]);
    }
    if (!leg || face === 0 || face === (p.side ? 1 : 3)) {
      for (const hook of [mature, cut, soft]) {
        const lift = hook === soft ? 0 : 1;
        const barb = (x: number, y: number, d: number, r: number): [...Point, number] => [
          ...surface(x, y, hand ? 0.12 * d - 0.13 : -0.68 + lift * (d + 0.68)),
          r * lift * (hand ? 0.26 : 1),
        ];
        hook.sweep(
          "#69927e",
          [
            barb(-0.25, 7, -0.82, 0.48),
            barb(-0.21, 5, -0.34, 1.34),
            barb(-0.17, 3, 0.32, 1.61),
            barb(-0.13, 1.34, 0.98, 1.36),
            barb(-0.08, 0.1, 1.56, 1.04),
            barb(0.01, -0.74, 2.18, 0.6),
            barb(0.14, -1.7, 2.6, 0),
          ],
          9,
        );
        hook.sweep(
          "#edc47b",
          [
            barb(-0.19, 3.8, 1.5, 0),
            barb(-0.15, 1.74, 1.95, 0.36),
            barb(-0.1, 0.37, 2.43, 0.44),
            barb(0.01, -0.68, 2.77, 0.36),
            barb(0.13, -1.68, 2.73, 0.23),
            barb(0.245, -2.14, 2.24, 0),
          ],
          7,
        );
      }
    }
    if (chest) {
      scar.grid(48, 20, (u, v) => {
        const a = u * tau + 0.63 * v,
          r = (1 - v) * (0.96 + 0.036 * Math.cos(9 * a + v * 16));
        return [
          [
            Math.sin(a) * width * r,
            Math.cos(a) * height * r,
            0.55 - 8 * v + 0.32 * Math.sin(27 * v + 3 * a),
          ],
          v > 0.84 ? "#ffdb7c" : v > 0.63 ? "#ec813e" : "#763c39",
          0.78 + 0.22 * Math.cos(28 * v + 3 * a),
        ];
      });
    } else {
      scar.grid(24, 16, (u, v) => {
        const x = 2 * u - 1;
        const edge = Math.abs(2 * v - 1) ** 6;
        const ripple =
          Math.sin(v * 41 + 4 * x + face) +
          0.45 * Math.sin(v * 17 - x * 6) +
          0.24 * Math.sin(x * 34 + v * 12);
        return [
          surface(
            x * (leg ? 1 : 0.91 - 0.16 * edge),
            height * (2 * v - 1) * (0.93 + 0.05 * Math.sin(x * 8)),
            (leg ? -0.31 : hand ? -0.99 : -1.08) - 0.38 * edge + 0.065 * ripple,
          ),
          edge > 0.45 ? "#493c40" : "#9d675b",
          0.7 + 0.23 * ripple,
        ];
      });
    }
  }
  const mesh = mature.mesh(metal);
  const broken = cut.geometry(),
    newborn = soft.geometry();
  mesh.geometry.morphAttributes.position = [
    broken.attributes.position,
    newborn.attributes.position,
  ];
  mesh.geometry.morphAttributes.normal = [broken.attributes.normal, newborn.attributes.normal];
  mesh.geometry.morphAttributes.color = [mesh.geometry.attributes.color, newborn.attributes.color];
  mesh.updateMorphTargets();
  mesh.castShadow = false;
  group.add(mesh);
  const wound = scar.mesh(
      chest
        ? bed
        : new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, map: paint().map }),
    ),
    cracks = splits.mesh(bed);
  wound.castShadow = cracks.castShadow = false;
  group.add(cracks);
  /** Damage separates the two sides. Soft growth instead runs from wet skin (0) to full relief (1). */
  function show(state: ShellState, progress: number) {
    const t = Math.max(0, Math.min(1, progress));
    const damage = state === "loose" ? 0.84 + t * 0.16 : state === "cracked" ? t : 0;
    // Only the fight decides when growth starts. The chest stays open permanently.
    const regrowing = state === "soft" || state === "hard";
    const growth = state === "soft" && !chest ? 1 - t : 0;
    group.visible = state !== "gone" && !(chest && regrowing);
    wound.visible = !group.visible || damage > 0;
    cracks.visible = damage > 0;
    cracks.geometry.setDrawRange(0, 6 * Math.floor((cracks.geometry.index!.count * damage) / 6));
    metal.roughness = 0.43 - 0.29 * growth;
    mesh.morphTargetInfluences![0] = damage;
    mesh.morphTargetInfluences![1] = growth;
  }
  show("whole", 0);
  return { group, cracks, wound, show };
}
