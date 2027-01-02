import { Group } from "three";
import { random } from "../../sim/boxes";
import { T } from "../../sim/tuning";
import { type Point, paint, Sculpt, tau } from "./sculpt";

function polar(x: number, r: number, a: number): Point {
  return [x, r * Math.cos(a), r * Math.sin(a)];
}

const radius = T.keelpicker.radius;
const tar = "#423735",
  salt = "#ffe1ac";
const timbers = ["#a76d4b", "#bb895f", "#895334", "#daac79", "#825845"];

/** The shell grips a wheel of wreckage. All eight stretches of tread
 * turn with the rim, leaving the low, stationary wound in the eye. */
export function wreckage() {
  const group = new Group(),
    core = new Sculpt(),
    wood = new Sculpt(),
    ribs = new Sculpt();
  const rand = random(1534);
  core.grid(96, 16, (u, v) => {
    const a = v * tau;
    const square = (x: number) => Math.sign(x) * Math.abs(x) ** 0.42;
    return [
      polar(square(Math.sin(a)) * 11.9, radius - 8.5 + square(Math.cos(a)) * 7.5, u * tau),
      tar,
    ];
  });
  // A broken timber has a dark wet underside and a split at either
  // end. Stagger the joints, so no course runs around the whole rim.
  function beam(
    x: number,
    r: number,
    a: number,
    length: number,
    w: number,
    h: number,
    drift: number,
    lift: number,
  ) {
    const shade = timbers[Math.floor(rand() * timbers.length)];
    const cut = Array.from({ length: 8 }, () => rand() ** 2 * 0.085);
    const bevel = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ];
    wood.grid(8, 7, (u, v, i, j) => {
      const [across, up] = bevel[i],
        end = j === 0 || j === 7;
      const t = (j === 0 ? 0 : j === 7 ? 1 : (j - 1) / 5) - 0.5;
      const split = Math.abs(t) === 0.5 ? Math.sign(t) * cut[i % 8] : 0;
      const x1 = x + t * drift + (end ? 0 : w * across);
      const r1 = r + t * lift + (end ? 0 : h * up) + 0.24 * Math.sin(t * 7 + a * 13);
      return [
        polar(x1, r1, a + t * length + split),
        end ? salt : shade,
        0.83 + rand() * 0.32 + 0.19 * up,
        [u, v],
      ];
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    for (let j = 0; j < 8; j++) {
      const x = (j - 3.5) * 3.05;
      beam(
        x,
        radius - 1 + rand() * 0.78,
        a + rand() * 0.24,
        0.71 + rand() * 0.16,
        1.61,
        0.64,
        rand() * 3 - 1.5,
        rand() - 0.5,
      );
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const r = radius - 15 + j * 2.52;
        beam(
          side * (11.82 + rand() * 0.56),
          r,
          a + rand() * 0.45,
          0.67 + rand() * 0.26,
          0.91,
          1.36,
          rand() - 0.5,
          rand() * 3 - 1.5,
        );
      }
      // Splintered masts run diagonally across the planking.
      for (let j = 0; j < 3; j++) {
        const b = a + 0.24 * j + rand() * 0.17,
          r = radius - 12 + rand() * 5;
        wood.sweep(
          timbers[(i + j) % 5],
          [
            [...polar(side * 12, r - 2, b - 0.24), 1.1],
            [...polar(side * 12.53, r, b), 1.26],
            [...polar(side * 12.94, r + 4, b + 0.18), 0.86],
            [...polar(side * 13.1, r + 6, b + 0.21 + rand() * 0.08), 0],
          ],
          8,
        );
      }
      // Frayed, broken ends stand proud between the broad plates.
      if (i % 2) {
        for (let j = 0; j < 7; j++) {
          const b = a + rand() * 0.52 - 0.26;
          const x = side * (8 + rand() * 5);
          const end = radius + 0.5 + rand() * 1.34;
          wood.sweep(
            timbers[j % 5],
            [
              [...polar(x, radius - 3, b - 0.2), 1.1],
              [...polar(x, radius, b - 0.08), 1.04],
              [...polar(x + side, end, b), 0.76],
              [...polar(x + side, end + 0.27, b + rand() * 0.12), 0],
            ],
            5,
          );
        }
      }
      // A hull rib curves over the end grain and back under the tread.
      for (let j = 0; j < 2; j++) {
        const b = a + 0.365 + j * 0.16 + rand() * 0.05;
        ribs.sweep(
          j ? "#d8b484" : "#ae835f",
          [
            [...polar(side * 6, radius - 15, b - 0.05), 1.45],
            [...polar(side * 12, radius - 17, b), 1.38],
            [...polar(side * 13.54, radius - 12, b + 0.07), 1.44],
            [...polar(side * 13.4, radius - 4, b + 0.04), 1.22],
            [...polar(side * 11, radius + 0.4, b), 1.08],
            [...polar(side * 6, radius + 0.73, b - 0.05), 0.66],
            [...polar(side * 3, radius, b - 0.1), 0],
          ],
          7,
        );
      }
    }
  }
  // Salt-crusted colonies gather along the lee edges of exposed ribs.
  for (let i = 0; i < 16; i++) {
    const a = (tau * (i + 0.48)) / 16;
    for (const side of [-1, 1]) {
      const root = radius - 13 + rand() * 9;
      for (let j = 0; j < 15; j++) {
        const b = a + rand() * 0.16 - 0.08,
          r = root + rand() * 3.2;
        const scale = 0.17 + 0.54 * rand() ** 2;
        ribs.grid(6, 3, (u, _v, k, l) => {
          const size = scale * [1, 0.83, 0.44, 0.25][l];
          return [
            polar(
              side * (12.5 + [0, 1.3, 1.65, 1.3][l]),
              r + size * Math.sin(u * tau),
              b + (size * Math.cos(u * tau)) / r,
            ),
            l === 3 ? tar : k % 2 ? salt : "#a69474",
          ];
        });
      }
    }
  }
  const grain = paint().clone();
  grain.color.setScalar(2.64);
  grain.bumpMap = grain.map;
  grain.bumpScale = 0.27;
  const planks = wood.mesh(grain),
    frame = ribs.mesh(grain);
  planks.castShadow = frame.castShadow = false;
  group.add(core.mesh(paint()), planks, frame);
  return group;
}
