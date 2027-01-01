import type { Floor, Inside } from "../../sim/inside";
import { paint, Sculpt, tau } from "./sculpt";
import { noise } from "./tide";
import type { Garden } from "./undergrowth";

/** Project the same broken brush strokes across the rock and down its flutes. */
export function rock(s: Sculpt) {
  const finish = paint().clone();
  // Broad wet stains cut across faces. The light pools on the upper edge of the moss.
  finish.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 stoneAt;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n stoneAt=position;",
      );
    shader.fragmentShader =
      "varying vec3 stoneAt;\n" +
      noise +
      "\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      vec2 grain=stoneAt.xz+stoneAt.y*vec2(.26,.41);
      float stain=n(grain*.48)+.62*n(grain*1.7)+.39*n(grain*5.);
      float canopy=n(grain*.14);
      diffuseColor.rgb*=.41+.38*stain+.46*canopy;
      float moss=smoothstep(.78,1.17,stain)*smoothstep(.0,.04,diffuseColor.g-diffuseColor.r*.9)*smoothstep(.0,.032,diffuseColor.g-diffuseColor.b);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.101,.143,.048)*stain,moss*.58);
      diffuseColor.rgb+=vec3(.17,.124,.038)*smoothstep(1.19,1.62,stain)*moss;
    `,
      );
  };
  const m = s.mesh(finish);
  const { position: p, uv } = m.geometry.attributes;
  for (let i = 0; i < p.count; i++)
    uv.setXY(i, (p.getX(i) + p.getY(i) * 0.45) / 6, (p.getZ(i) + p.getY(i) * 0.79) / 6);
  m.castShadow = false;
  return m;
}

function stone(
  s: Sculpt,
  rand: () => number,
  x: number,
  y: number,
  z: number,
  r: number,
  d: number,
  h: number,
  moss: boolean,
) {
  const cuts = Array.from({ length: 9 }, () => 0.73 + rand() * 0.36);
  const tilt = rand() - 0.5;
  s.grid(9, 4, (u, _v, i, j) => {
    const a = u * tau,
      scale = cuts[i % 9] * [0.78, 1, 0.92, 0.72, 0][j];
    const dx = Math.sin(a) * r * scale,
      dz = Math.cos(a) * d * scale;
    return [
      [
        x + dx + dz * tilt,
        y + h * [-1, -0.28, -0.057, 0, 0.048][j] + (j === 4 ? 0 : 0.016 * cuts[i % 9]),
        z + dz,
      ],
      (moss
        ? ["#253335", "#425035", "#657533", "#879344", "#344d31"]
        : ["#29313a", "#48434b", "#a29181", "#ceba9b", "#958375"])[j],
      0.66 + 0.48 * rand(),
    ];
  });
}

/** Erode the wall below the lip. The walkable top still goes all the way to each corner. */
export function island(f: Floor, rand: () => number, garden: Garden, hall: Inside) {
  const s = new Sculpt();
  const n = f.round ? 168 : 8 * Math.ceil((f.hx + f.hz) / 2.3);
  const edge = Array.from({ length: n }, (_, i) => {
    const a = (tau * i) / n,
      rx = Math.sin(a),
      rz = Math.cos(a);
    const k = f.round ? 1 : 1 / Math.max(Math.abs(rx), Math.abs(rz));
    const x = rx * f.hx * k,
      z = rz * f.hz * k;
    const bulge = 0.47 + 0.24 * Math.cos(i * 0.52) + rand() * 0.45;
    return { x, z, rx, rz, bulge, moss: Math.sin(i * 0.47) + 0.56 * Math.cos(i * 0.84) > -0.43 };
  });
  const step = f.hx < 12;
  const base = -14;
  s.grid(n, 7, (_u, _v, i, j) => {
    const { x, z, rx, rz, bulge: b, moss } = edge[i % n];
    const setback = [
      3.7 - b * 2.7,
      1.75 - b * 2.2,
      step ? -0.19 * b : b * 0.28,
      -0.21 * b,
      0,
      b * 0.43,
      b * 1.52,
      0,
    ][j];
    const y = [
      base,
      f.top + (base - f.top) * 0.55,
      f.top - 0.41 - b ** 2 * (step ? 0.47 : 1.75),
      f.top - 0.13,
      f.top + 0.02,
      f.top + 0.08 * b,
      f.top - (f.wet ? 0.28 : 0),
      f.top - (f.wet ? 0.28 : 0),
    ][j];
    return [
      [f.x + (j === 7 ? 0 : x - rx * setback), y, f.z + (j === 7 ? 0 : z - rz * setback)],
      [
        "#252836",
        "#343746",
        "#454149",
        moss ? "#445132" : "#665c57",
        moss ? "#93a344" : "#a69882",
        moss ? "#617336" : "#74665c",
        "#514d51",
        "#393842",
      ][j],
      0.49 + rand() * 0.61,
    ];
  });
  for (const [i, { x, z, rx, rz, bulge: b, moss }] of edge.entries()) {
    // At a low step the apron of scree rests on the lower playable floor.
    if (step) {
      const bx = f.x + x + rx * 0.45,
        bz = f.z + z + rz * 0.45;
      const floor = hall.floorAt(bx, bz, Infinity);
      if (Number.isFinite(floor) && floor < f.top) {
        stone(
          s,
          rand,
          bx,
          floor + (f.top - floor) * (0.06 + 0.18 * b),
          bz,
          0.69 + b * 0.55,
          0.71 + b * 0.53,
          1.62,
          moss,
        );
        if (moss && i % 2)
          garden.fern(bx + rx * 0.74, floor + 0.052, bz + rz * 0.74, 0.82, rand() * tau);
      }
    }
    if (!step && moss && i % 2) {
      const bx = f.x + x,
        bz = f.z + z;
      const drop = 1.7 + b * 4.3;
      s.sweep(
        "#354535",
        [
          [bx - rx * 0.32, f.top + 0.095, bz - rz * 0.32, 0.26],
          [bx + rx * 0.21, f.top - 0.42, bz + rz * 0.21, 0.48],
          [bx + rx * 0.19, f.top - 0.36 * drop, bz + rz * 0.19, 0.28],
          [bx + rx * 0.09, f.top - drop, bz + rz * 0.09, 0],
        ],
        4,
      );
    }
    if (!moss && i % 3) continue;
    const px = f.x + x - rx * 0.54,
      pz = f.z + z - rz * 0.54;
    stone(
      s,
      rand,
      px,
      f.top + 0.013 + b ** 2 * 0.19,
      pz,
      0.49 + b * 0.39,
      0.45 + b * 0.45,
      0.5 + b * 0.39,
      moss,
    );
    if (!moss) continue;
    if (i % 3 === 0) garden.fern(px, f.top + 0.14, pz, 0.4 + rand() * 0.59, tau * rand());
    for (let j = 0; j < 3; j++) {
      const ax = px + 0.53 * rx + 0.54 * (rand() - 0.5),
        az = pz + 0.53 * rz + 0.54 * (rand() - 0.5);
      s.sweep(
        j ? "#53612e" : "#493930",
        [
          [px, f.top + 0.16, pz, 0.103],
          [ax, f.top + 0.024, az, 0.11],
          [ax + rx * 0.21, f.top - 0.29, az + rz * 0.21, 0.074],
          [ax + rx * 0.18, f.top - 0.34 - rand() * 1.23, az + rz * 0.18, 0],
        ],
        3,
      );
    }
  }
  // An unbroken shallow pool between stones. No stones lead across a zip.
  if (f.hx >= 12) {
    for (let z = f.hz - 1.6; z > 1.3 - f.hz; z -= 1.46 + rand() * 0.49) {
      const x = Math.sin((z + f.z) * 0.185) * 3.35 + rand() * 0.49;
      if (f.round && z < 6) break;
      stone(s, rand, x, f.top + 0.093, z + f.z, 1.32 + rand() * 0.44, 1.03, 0.44, false);
      if (rand() < 0.68)
        stone(
          s,
          rand,
          x + (rand() < 0.5 ? -1 : 1) * 1.33,
          f.top + 0.082,
          z + f.z - 0.34,
          0.63,
          0.54,
          0.38,
          true,
        );
    }
  }
  const scatter = f.wet ? Math.floor(f.hx * 2) : Math.ceil(f.hx * f.hz * 0.29);
  for (let i = 0; i < scatter; i++) {
    const x = (rand() - 0.5) * 2 * (f.hx - 1.4),
      z = (rand() - 0.5) * 2 * (f.hz - 1.4);
    if (f.round && Math.hypot(x, z) > f.hx - 1.6) continue;
    if (f.wet && Math.abs(x) < 6) continue;
    const moss = rand() < 0.46;
    stone(
      s,
      rand,
      x + f.x,
      f.top + 0.025 + rand() * 0.068,
      z + f.z,
      0.38 + rand() * 1.35,
      0.47 + rand() * 1.03,
      0.38,
      moss,
    );
    if (moss && i % 4 === 0)
      garden.fern(x + f.x, f.top + 0.06, z + f.z, 0.36 + rand() * 0.4, rand() * tau);
  }
  if (f.wet && !f.round) {
    // A thick root anchors the pine behind the rim.
    s.sweep(
      "#382e2b",
      [
        [-10, -4, 5.4, 0.51],
        [-9.8, -1, 6.42, 1.13],
        [-9.1, 0.04, 5.27, 0.53],
        [-8, 0.19, 4.12, 0.28],
        [-6.3, 0.04, 4.64, 0],
      ],
      7,
    );
    for (const side of [-1, 1])
      for (let i = 0; i < 17; i++) {
        const x = side * ((side < 0 ? 2.45 : 4.7) + rand() * 5),
          z = 5.56 - rand() * 3;
        stone(s, rand, x, 0.095 + rand() * 0.22, z, 0.83, 0.68, 0.67, true);
        garden.fern(x, 0.2, z, 0.48 + rand() * 1.08, rand() * tau);
      }
  }
  return rock(s);
}

/** Vary the shelf profile continuously along the gorge. Plant trees and waterfalls at its crests. */
export function terraces(rand: () => number, garden: Garden, falls: Sculpt, hollow: boolean) {
  const s = new Sculpt(),
    detail = new Sculpt();
  for (const side of [-1, 1])
    for (let layer = 0; layer < 3; layer++) {
      const phase = layer * 8 + side * 2;
      const profile = (z: number) => {
        const reach = Math.min(1, Math.max(0, (-z - 132) / 32));
        const swell =
          Math.sin(z * 0.116 + phase) + 0.58 * Math.sin(z * 0.28 + side) + 0.3 * Math.sin(z * 0.76);
        const x = side * (27 + layer * 9 + (hollow ? 0 : reach * (14 - 4 * layer)) + 2.1 * swell);
        const y =
          2.2 +
          layer * 8 +
          2.25 * swell +
          Math.cos(z * 0.077 + phase) * 2.5 +
          (hollow ? reach * 9 : 0);
        return { x, y };
      };
      const wall = Array.from({ length: 241 }, (_, i) => {
        const z = 36 - i * 1.25;
        return { ...profile(z), z, cut: rand() };
      });
      s.grid(wall.length - 1, 8, (_u, _v, i, j) => {
        const { x, y, z, cut: c } = wall[i];
        return [
          [
            x + side * [2 * c, c * 2.7, c, 0, c - 0.8, c - 0.51, 1.2, 5, 17][j],
            [
              -16,
              y - 8 - c * 3,
              y - 3 - c * 2,
              y - 0.5 - c ** 2 * 3,
              y - 0.12,
              y + 0.4 * c,
              y + 0.67,
              y + 1.4,
              y + 2,
            ][j],
            z + 0.34 * c,
          ],
          [
            "#242935",
            "#2c303c",
            c < 0.42 ? "#43444b" : "#393942",
            "#354034",
            "#697838",
            "#899542",
            "#425a31",
            "#435434",
            "#263c32",
          ][j],
          0.59 + rand() * 0.64,
        ];
      });
      for (const { x, y, z, cut } of wall) {
        if (cut > 0.79) stone(detail, rand, x + side * 1.2, y + 0.46, z, 2.1, 2.3, 3.8, true);
        if (cut > 0.66) {
          for (let j = 0; j < 3; j++) {
            const dz = z + rand() - 0.5;
            detail.sweep(
              j ? "#55642f" : "#8c9138",
              [
                [x, y + 0.32, dz, 0.37],
                [x - side * 0.62, y - 0.24, dz, 0.31],
                [x - side * 0.6, y - rand() * 4 - 0.56, dz + 0.13, 0],
              ],
              3,
            );
          }
        }
        if (cut < 0.078) {
          const height = 3 + rand() * 4.6;
          const angle = (side === 1 ? Math.PI : 0) + rand() - 0.5;
          // Keep the taller crowns in the windows between ribs.
          if (layer > 0 && Math.abs(z - 27 - Math.round((z - 27) / 18) * 18) < 5.4) continue;
          garden.pine(x + side * 2, y + 0.12, z, height, angle);
        }
      }
      const cascades =
        side < 0
          ? [-8, -37, -41, -79, -123, -144, -178, -217, -250]
          : [-19, -54, -88, -101, -163, -190, -236];
      for (const at of cascades) {
        if (layer === 2 || (layer === 1 && rand() < 0.43)) continue;
        const z = at + layer * 5,
          { x, y } = profile(z),
          w = 1.6 + rand() * 4.3;
        falls.grid(9, 9, (u, v) => {
          const dz = z + (u - 0.5) * w;
          const lip = profile(dz);
          return [
            [
              lip.x * (1 - v) + v * x + side * (1.9 - 6.1 * Math.sqrt(v)),
              lip.y * (1 - v) + v * y + 0.85 - (layer ? 12 : y + 11) * v,
              dz + v * (u - 0.5),
            ],
            "#fff",
          ];
        });
      }
    }
  // Scalloped coves behind the last pool and behind the arrival shelf.
  for (const end of [-1, 1])
    for (let layer = 0; layer < 3; layer++) {
      const ridge = Array.from({ length: 94 }, (_, i) => {
        const x = i - 47,
          z =
            (end < 0 ? -250 : 24) +
            end * (layer * 8 - 0.007 * x * x + 2 * Math.cos(x * 0.25 + layer));
        const y =
          2 + layer * 7 + Math.sin(x * 0.29 + layer) * 1.6 + Math.abs(x) * 0.12 + rand() * 0.84;
        return { x, y, z };
      });
      s.grid(93, 6, (_u, _v, i, j) => {
        const { x, y, z } = ridge[i];
        return [
          [
            x,
            [-14, y - 7, y - 1 - rand() * 3, y - 0.29, y, y + 0.55, y + 0.89][j],
            z + end * [3, 1 + rand() * 1.7, rand() * 1.5, 0, 0, 1.3, 13][j],
          ],
          ["#242633", "#2f3440", "#424554", "#384536", "#859344", "#566a32", "#284335"][j],
          0.48 + rand() * 0.51,
        ];
      });
      for (const { x, y, z } of ridge) {
        if (rand() < 0.31) stone(detail, rand, x, y + 0.31, z + end * 1.8, 2.3, 2.43, 4.6, true);
        if (rand() < 0.062) garden.pine(x, y + 0.27, z + end * 2, 3 + rand() * 5, rand() * tau);
        if (rand() < 0.48)
          detail.sweep(
            "#455329",
            [
              [x, y + 0.16, z, 0.36],
              [x, y - 0.35, z - end * 0.32, 0.23],
              [x, y - 1 - rand() * 3, z - end * 0.43, 0],
            ],
            3,
          );
      }
    }
  return { banks: rock(s), fringe: rock(detail) };
}
