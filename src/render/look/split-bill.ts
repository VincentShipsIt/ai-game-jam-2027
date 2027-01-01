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
  // Angular hood and cheek planes meet in a swept ridge over the nostrils.
  const cuts = [
    [-11, 5.3, -4.1, 5.3],
    [-8, 7.3, -5.7, 7.1],
    [-4, 8.52, -7.7, 8.2],
    [0, 8.82, -8.8, 8.9],
    [5, 8.41, -6.8, 9],
    [8, 7.9, -4.5, 8],
    [10, 6.6, -3.3, 5.9],
  ];
  for (const side of sides) {
    const planes = [
      [0, 0],
      [0.65, 0.12],
      [0.94, 0.28],
      [1, 0.58],
      [0.79, 0.84],
      [0.48, 1],
      [0, 1],
    ];
    s.grid(planes.length - 1, cuts.length - 1, (_u, _v, i, j) => {
      const [z, w, bottom, top] = cuts[j],
        [x, y] = planes[i];
      return [
        [side * x * w, bottom + (top - bottom) * y, z],
        i === 0 ? "#19151c" : "#302932",
        0.76 + rand() * 0.32,
      ];
    });
    for (const j of [0, cuts.length - 1])
      s.grid(1, planes.length - 1, (u, _v, _i, i) => {
        const [z, w, bottom, top] = cuts[j],
          [x, y] = planes[i];
        return [[side * x * w * u, bottom + (top - bottom) * y, z], throat];
      });
    const plates = [
      [-7, 6.5, 7.1, 6.9],
      [-4, 8.47, 8.92, 5.5],
      [0, 9.78, 9, 3.54],
      [3, 9.94, 9, 1.52],
      [5.8, 9.7, 8.3, 0.44],
      [8, 9.12, 7.91, -0.87],
      [10.78, 7.48, 6.71, -1.6],
    ];
    s.grid(7, plates.length - 1, (u, _v, i, j) => {
      const [z, w, h, y] = plates[j];
      return [
        [side * w * u, h - (h - y) * u ** 2.5, z],
        i === 7 ? "#653c22" : i === 6 ? "#f1dfbf" : i < 3 && j < 5 ? "#292326" : bone,
        0.74 + rand() * 0.43,
      ];
    });
    s.sweep(
      bone,
      [
        [side * 7.7, 0.47, -6, 0.05],
        [side * 9.36, -1.11, -0.33, 0.73],
        [side * 9.1, -2.16, 4.2, 0.96],
        [side * 8.46, -1.78, 7.87, 1.28],
        [side * 6.37, 0.32, 10.22, 0.48],
      ],
      7,
    );
    s.oval("#130e11", [side * 8.94, 0.7, 2.52], 0.89, 1.85, 3.83, 10);
    // The amber slit disappears under the forward point of the visor.
    eyes.oval("#cb6817", [side * 9.58, 0.69, 2.54], 0.31, 0.66, 1.52, 8);
    eyes.oval("#ffbc35", [side * 9.8, 0.72, 2.95], 0.17, 0.36, 0.88, 8);
    eyes.oval("#25130f", [side * 9.95, 0.72, 3.11], 0.04, 0.46, 0.14);
    s.sweep(
      "#46342a",
      [
        [side * 7.91, 3.42, -3.7, 0.21],
        [side * 9.12, 2.91, -0.32, 0.72],
        [side * 9.52, 1.73, 3.31, 0.48],
        [side * 9.56, 0.22, 6.56, 0.37],
        [side * 8.42, -1.22, 8.72, 0.19],
      ],
      7,
    );
    for (let i = 0; i < 4; i++)
      s.sweep(
        i % 2 ? "#342a28" : "#ad835e",
        [
          [side * 8.81, 3.2 + i * 0.68, -1, 0.12],
          [side * 9.42, 2.23 + i * 0.5, 2.11, 0.14],
          [side * 9.41, 1.34 + i * 0.27, 4.03, 0.018],
        ],
        4,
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
    s.grid(16, pipe.length - 1, (u, _v, _i, j) => {
      const [z, r, c] = pipe[j];
      return [[side * 4.12 + r * Math.sin(tau * u), -0.8 + r * Math.cos(tau * u), z], c];
    });
    for (let i = 0; i < 10; i++) {
      const a = (tau * i) / 10;
      s.grid(5, 1, (u, v) => [
        [
          side * 4.12 + 3.57 * Math.cos(a) + 0.2 * v * Math.sin(tau * u),
          -0.8 + 3.57 * Math.sin(a) + 0.2 * v * Math.cos(tau * u),
          11 - 0.12 * v,
        ],
        gilt,
      ]);
    }
  }
  // The vault around the intakes catches only the reflected gold of the throat.
  s.grid(24, 5, (u, v) => {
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
  const w = upper ? 16 : 13;
  const cheek = 7.08 + (w - 7.08) * (1 - (1 - v) ** 6);
  return cheek * (1 - 0.21 * v ** 3 - 0.31 * v ** 10);
}

export function mandible(skin: Material, upper: boolean) {
  const s = new Sculpt(),
    sign = upper ? 1 : -1,
    half = upper ? 28 : 27;
  const rand = random(31);
  // Past the end of the fan only the underside rises into the stabbing edge.
  const height = (y: number, v: number) =>
    3 - (3 - sign * y) * (1 - 0.98 * Math.max(0, (v - 0.9) / 0.1) ** 1.5);
  for (const side of sides) {
    // Section through the walking surface, bevel, rolled lip and soft palate.
    const section: [number, number, string][] = [
      [0, 3, horn],
      [0.25, 3, horn],
      [0.55, 3, horn],
      [0.88, 3, "#50443c"],
      [0.94, 2.6, horn],
      [0.984, 1.6, "#63534b"],
      [1, 0, horn],
      [0.985, -1.8, "#624839"],
      [0.957, -2.61, gilt],
      [0.92, -2.85, "#ffcf77"],
      [0.88, -3, "#58331e"],
    ];
    // Both top faces are ramps. Keep the lower palate level and paint its flutes.
    for (let i = 15; i >= 0; i--) {
      const t = i / 16;
      section.push([
        0.88 * t,
        upper ? -1.52 - t + 0.22 * Math.cos(t * 7 * Math.PI) : -3,
        i % 4 === 1 ? "#985624" : i % 4 === 3 ? "#ebae5b" : "#d38b37",
      ]);
    }
    s.grid(
      section.length - 1,
      13,
      (_u, v, i) => {
        const [x, y, c] = section[i],
          w = width(v, upper),
          outer = i <= 6;
        const score = i === 2 || i === 5;
        const shade = outer ? 1 : 0.12 + 0.79 * Math.min(1, 1.9 * v + x * 0.34);
        return [
          [side * x * w, height(y, v) - (upper && i <= 2 ? 0.065 : 0), half * (2 * v - 1)],
          score ? "#281c19" : c,
          shade * (0.78 + rand() * 0.4),
        ];
      },
      3,
    );
    for (const v of [0, 1])
      s.grid(1, section.length - 1, (u, _v, _i, j) => {
        const [x, y, c] = section[j];
        const rise = upper && j <= 2 ? 0.065 * u : 0;
        return [[side * x * width(v, upper) * u, height(y * u, v) - rise, half * (2 * v - 1)], c];
      });
    if (upper) {
      // Hard boundaries here, instead of interpolating the mask across dark horn.
      for (let k = 0; k < 3; k++) {
        const end = [0.78, 0.53, 0.31][k];
        s.grid(3, 7, (u, v, i) => {
          const w = (k * 2.49 + u * 2.49) * (1 - v ** 1.14);
          return [
            [side * w, 3, -28 + 56 * end * v],
            i === 0 ? "#604538" : i === 3 ? "#956939" : bone,
            (1 - 0.31 * v) * (0.79 + rand() * 0.39),
          ];
        });
      }
      for (let j = 0; j < 13; j++) {
        const z = rand() * 37 - 22,
          x = rand() * 8.6;
        s.sweep(
          j % 3 ? "#47322a" : "#bd9368",
          [
            [side * x, 2.96, z, 0.018],
            [side * (x + 1.11), 2.93, z - 2.6, 0.093],
            [side * (x + 1.62), 2.96, z - 5.31, 0.017],
          ],
          3,
        );
      }
    }
    // A hollow, upswept cutting edge under a level, grooved landing ledge.
    // The swept root sits inside the cheek while the bill opens.
    function vane(v: number, t: number): Point {
      const w = upper ? 16 : 13;
      const root = width(v, upper) * 0.88;
      const reach = w - 0.045 - (w - 7.42) * Math.max(0, 1 - v * 2.85) ** 2;
      const lip = -0.11 + 2.34 * Math.sin(Math.PI * v) ** 1.4 + 1.92 * v ** 9;
      const d = [0, 0.28, 0.56, 0.79, 0.82, 0.89, 0.98, 1, 1, 0.97, 0.88, 0.55, 0][t];
      const y = [3, 3, 3, 3, 2.77, 3, 3, 2.82, lip + 0.36, lip + 0.09, lip, lip - 0.18, lip - 0.31][
        t
      ];
      return [side * (root + (reach - root) * d), y, half * (2 * v - 1)];
    }
    const edge = [
      horn,
      horn,
      "#433639",
      "#624532",
      "#201916",
      "#735236",
      "#a68665",
      horn,
      "#574437",
      "#bd905a",
      gilt,
      "#524039",
      horn,
    ];
    s.grid(edge.length - 1, 13, (_u, v, i) => [
      vane(v, i),
      i > 6 && i < 11 && v < (i === 8 ? 0.31 : i === 7 ? 0.12 : 0.21) ? "#c4ab80" : edge[i],
      0.65 + 0.45 * rand(),
    ]);
    for (const v of [0, 1])
      s.grid(edge.length - 1, 1, (u, _v, i) => {
        const [x, y, z] = vane(v, i);
        return [
          [x * (1 - u) + u * side * width(v, upper) * 0.89, y * (1 - u) + u * 2.39, z],
          edge[i],
        ];
      });
    // The outer wall is scored diagonally. Use the same section for the cut
    // and its worn rim to keep both of them on the blade as it bends.
    for (const start of [0.09, 0.26, 0.31, 0.63, 0.67, 0.71, 0.87]) {
      s.grid(3, 2, (u, v, i) => {
        const t = start + 0.047 * v + u * 0.012;
        const [x, y, z] = vane(t, 7);
        const low = vane(t, 9)[1];
        return [
          [x + side * 0.035, y + (low - y) * v, z],
          i === 0 ? "#ae8858" : i === 1 ? "#100a0c" : "#362a26",
        ];
      });
    }
  }
  if (!upper)
    for (let i = 0; i < 15; i++) {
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
  const mesh = s.mesh(skin);
  const { position, uv } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, (position.getX(i) + 0.56 * position.getY(i)) / 23, position.getZ(i) / 29);
  return mesh;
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
        26,
        16,
        (u, v, i, j) => {
          const arch = Math.sin(Math.PI * v),
            t = u * (0.92 - 0.24 * arch);
          const z = 6 + t * (54 + 2 * v),
            y = 1.1;
          const flute =
            Math.sin(7 * tau * u + arch * 5 + Math.sin(17 * u + v * 5)) * 0.21 +
            Math.cos(5 * tau * v) * 0.18;
          const x = width(t, true) * v + width(t, false) * (1 - v);
          const edge = i > 23;
          const p: Point = [
            side * (x * (0.89 + 0.14 * arch) + arch * (flute + 0.95 * u)),
            (2 * v - 1) * (z * d + y * c),
            z * c - y * d,
          ];
          return [
            p,
            i === 24 ? gilt : edge ? horn : i < 6 ? throat : "#e2a04a",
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
