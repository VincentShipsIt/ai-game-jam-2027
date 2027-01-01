import { DoubleSide, Group, type Material, Mesh, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { type Point, Sculpt, tau } from "./sculpt";

const bone = "#efdbb2",
  horn = "#393337",
  gilt = "#d5a257",
  throat = "#21151b";
const sides = [-1, 1];

/** The black hood continues under a split, hooked mask. Its trailing points
 * overhang the sockets. Nothing bright survives on the eyes after death. */
export function mask(skin: Material) {
  const group = new Group(),
    s = new Sculpt(),
    eyes = new Sculpt(),
    rand = random(87);
  s.loft(
    "#332d32",
    [
      [-9, 0, 0],
      [-8, 6, 6],
      [-5, 8, 9],
      [-2, 9, 10],
      [2, 9.3, 10],
      [5, 8, 9],
      [8, 6, 7],
      [9, 4, 5],
      [9, 0, 0],
    ],
    26,
  );
  for (const side of sides) {
    // At each station the mask sweeps from the crown out to the cheek.
    const crown = [
      [-7, 3, 8, 8.3],
      [-4, 7, 8.8, 6],
      [-2, 8.8, 9, 5.3],
      [1, 9.9, 9, 4.2],
      [4, 9.8, 9, 2.1],
      [6.8, 9.2, 8.4, 0.2],
      [9, 8.1, 7, -0.6],
      [9.9, 5.5, 5, -1],
    ];
    s.grid(12, crown.length - 1, (u, _v, i, j) => {
      const [z, w, h, y] = crown[j],
        a = u * 1.35;
      return [
        [side * w * Math.sin(a), y + ((h - y) * (Math.cos(a) - 0.219)) / 0.781, z],
        i === 12 ? "#a4784b" : i < 3 && j < 5 ? "#4a3931" : j === 7 ? "#a37445" : bone,
        0.78 + rand() * 0.32,
      ];
    });
    s.sweep(
      bone,
      [
        [side * 8.4, 0.4, -5, 0.1],
        [side * 9.15, -1, -1, 0.74],
        [side * 8.8, -1.7, 4, 1.1],
        [side * 7.4, -1.1, 8.3, 1.4],
        [side * 5, 1, 10, 0.9],
      ],
      9,
    );
    s.oval("#180f12", [side * 8.98, 1.55, 2], 0.81, 2.23, 3.54, 16);
    eyes.oval("#d57919", [side * 9.55, 1.44, 2.65], 0.37, 1.13, 1.64, 10);
    eyes.oval("#ffcb53", [side * 9.78, 1.58, 2.91], 0.18, 0.81, 1.05, 10);
    eyes.oval("#2b1711", [side * 9.94, 1.58, 3.14], 0.055, 0.7, 0.19);
    s.sweep(
      "#6e4a32",
      [
        [side * 9, 2.6, -2, 0.1],
        [side * 9.51, 3.41, 0, 0.46],
        [side * 9.52, 2.71, 3.3, 0.47],
        [side * 8.5, 0.4, 6.6, 0.71],
      ],
      8,
    );
    // Intake bells have a deep, unlit bore, a rolled flange and a ring of studs.
    const pipe: [number, number, string][] = [
      [6, 3.7, horn],
      [9.6, 3.85, horn],
      [9.7, 4.05, gilt],
      [10.5, 4.05, "#795735"],
      [10.9, 3.84, gilt],
      [10.9, 3.26, horn],
      [10.62, 3.07, "#120e12"],
      [10.6, 0, "#09070b"],
    ];
    s.grid(20, pipe.length - 1, (u, _v, _i, j) => {
      const [z, r, c] = pipe[j];
      return [[side * 4.12 + r * Math.sin(tau * u), -0.8 + r * Math.cos(tau * u), z], c];
    });
    for (let i = 0; i < 10; i++)
      s.oval(
        gilt,
        [
          side * 4.12 + 3.57 * Math.cos((tau * i) / 10),
          -0.8 + 3.57 * Math.sin((tau * i) / 10),
          10.93,
        ],
        0.18,
        0.18,
        0.08,
        5,
      );
  }
  // The vault around the intakes catches only the reflected gold of the throat.
  s.grid(32, 8, (u, v) => {
    const a = (u - 0.5) * Math.PI;
    const r = 1 + 0.009 * Math.sin(a * 16) * v;
    return [
      [Math.sin(a) * (8.44 + v * 0.48), Math.cos(a) * (3.58 + 5.33 * v) * r, 10.48 + 0.48 * v],
      v < 0.25 ? throat : "#82512c",
      0.48 + 0.27 * Math.cos(16 * a),
    ];
  });
  const light = eyes.mesh(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  light.castShadow = false;
  group.add(s.mesh(skin), light);
  return { group, light };
}

// Both halves flare beyond the cheek before narrowing to a spear.
function width(v: number, upper: boolean) {
  return (upper ? 16 : 13) * (0.55 + 0.45 * Math.sin(Math.PI * v) ** 1.2) * (1 - 0.97 * v ** 9);
}

export function mandible(skin: Material, upper: boolean) {
  const s = new Sculpt(),
    sign = upper ? 1 : -1,
    half = upper ? 28 : 27;
  const rand = random(31);
  // Past the end of the fan only the underside rises into the stabbing edge.
  const height = (y: number, v: number) =>
    3 - (3 - sign * y) * (1 - 0.98 * Math.max(0, (v - 0.92) / 0.08) ** 1.5);
  for (const side of sides) {
    // Section through the walking surface, bevel, rolled lip and soft palate.
    const section: [number, number, string][] = [
      [0, 3, horn],
      [0.25, 3, horn],
      [0.55, 3, horn],
      [0.78, 3, horn],
      [0.9, 2.6, horn],
      [0.97, 1.6, "#63534b"],
      [1, 0, horn],
      [0.985, -1.8, "#624839"],
      [0.957, -2.61, gilt],
      [0.92, -2.85, "#ffcf77"],
      [0.89, -3, "#58331e"],
    ];
    // Both top faces are ramps. Keep the lower palate level and paint its flutes.
    for (let i = 15; i >= 0; i--) {
      const t = i / 16;
      section.push([
        0.89 * t,
        upper ? -1.52 - t + 0.22 * Math.cos(t * 7 * Math.PI) : -3,
        i % 4 === 1 ? "#985624" : i % 4 === 3 ? "#ebae5b" : "#d38b37",
      ]);
    }
    s.grid(
      section.length - 1,
      26,
      (_u, v, i) => {
        const [x, y, c] = section[i],
          w = width(v, upper),
          outer = i <= 6;
        const white = upper && outer && v < 0.56 * (1 - x ** 1.25) + 0.042;
        const shade = outer ? 1 : 0.12 + 0.79 * Math.min(1, 1.9 * v + x * 0.34);
        return [
          [side * x * w, height(y, v), half * (2 * v - 1)],
          white ? bone : c,
          shade * (0.78 + rand() * 0.4),
        ];
      },
      3,
    );
    for (const v of [0, 1])
      s.grid(1, section.length - 1, (u, _v, _i, j) => {
        const [x, y, c] = section[j];
        return [[side * x * width(v, upper) * u, height(y * u, v), half * (2 * v - 1)], c];
      });
    // The fluted seam in the ivory comes to a long, uneven point.
    if (upper)
      for (let i = 0; i < 5; i++) {
        const n = 0.11 * i;
        s.sweep(i % 2 ? "#bba47c" : bone, [
          [side * (2 + 10 * n), 2.62, -27, 0.34],
          [side * (2 + 11 * n), 2.63, -19, 0.37],
          [side * (0.3 + 6 * n), 2.98, -2 - 22 * n, 0.02],
        ]);
      }
  }
  if (!upper)
    for (let i = 0; i < 19; i++) {
      const a = (i % 2 ? 1 : -1) * (0.56 + rand() * 0.43),
        z = 27 - rand() * 5;
      s.sweep(
        i % 3 ? gilt : "#f4c160",
        [
          [a * 7.8, -1.7, 13, 0.48],
          [a * 10, -1.4, 18, 0.64],
          [a * 11.6, 0.32, 21, 0.38],
          [a * 11.9, 2.9, z, 0.02],
        ],
        5,
      );
    }
  return s.mesh(skin);
}

/** A thin fan folds between the two solid lips, drawn in head space.
 * Rotate the two seams through opposite angles and interpolate each pleat
 * between them. The sine and cosine terms are independent morph targets. */
export function sails(skin: Material) {
  function pleats(angle: number) {
    const s = new Sculpt(),
      c = Math.cos(angle),
      d = Math.sin(angle);
    for (const side of sides)
      s.grid(
        30,
        24,
        (u, v, i, j) => {
          const arch = Math.sin(Math.PI * v),
            t = u * (0.92 - 0.24 * arch);
          const z = 6 + t * (54 + 2 * v),
            y = 1.1;
          const flute =
            Math.sin(7 * tau * u + arch * 5 + Math.sin(17 * u + v * 5)) * 0.21 +
            Math.cos(5 * tau * v) * 0.18;
          const x = width(t, true) * v + width(t, false) * (1 - v);
          const edge = i > 27;
          const p: Point = [
            side * (x * (0.89 + 0.14 * arch) + arch * (flute + 0.95 * u)),
            (2 * v - 1) * (z * d + y * c),
            z * c - y * d,
          ];
          return [
            p,
            i === 28 ? gilt : edge ? horn : i < 6 ? throat : "#e2a04a",
            (0.14 + 1.04 * u) * (1 + flute * 0.49 + 0.07 * Math.sin(j)),
          ];
        },
        4,
      );
    return s.geometry();
  }
  const geo = pleats(0),
    target = pleats(Math.PI / 2);
  // Only y and z rotate. Keep the lateral flare in the base shape.
  const cos = geo.attributes.position.clone(),
    sin = target.attributes.position;
  for (let i = 0; i < cos.count; i++) {
    cos.setX(i, 0);
    sin.setX(i, 0);
  }
  geo.morphAttributes.position = [cos, sin];
  geo.morphTargetsRelative = true;
  const fan = new Mesh(geo, skin);
  fan.frustumCulled = false;
  return {
    fan,
    open(angle: number) {
      const weights = fan.morphTargetInfluences!;
      weights[0] = Math.cos(angle) - 1;
      weights[1] = Math.sin(angle);
    },
  };
}
