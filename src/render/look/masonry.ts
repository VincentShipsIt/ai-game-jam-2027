import { DoubleSide, Group, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { glow } from "../shapes";
import { halo } from "./coast";
import { type Point, paint, Sculpt } from "./sculpt";

const ash = "#b3b8c2",
  marble = "#ece6d8",
  shade = "#616979",
  wet = "#47575e";
type Cut = (x: number, y: number, z: number) => Point;

// Six separate faces keep the edges of dressed stone crisp even on the sloping cornices.
export function block(
  s: Sculpt,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  cut: Cut = (x, y, z) => [x, y, z],
  light = 1,
) {
  for (const sign of [-0.5, 0.5]) {
    s.grid(1, 1, (u, v) => [cut(x + w * sign, y + h * (v - 0.5), z + d * (u - 0.5)), color, light]);
    s.grid(1, 1, (u, v) => [cut(x + w * (u - 0.5), y + h * sign, z + d * (v - 0.5)), color, light]);
    s.grid(1, 1, (u, v) => [cut(x + w * (u - 0.5), y + h * (v - 0.5), z + d * sign), color, light]);
  }
}

function grass(s: Sculpt, rand: () => number, x: number, y: number, z: number, cut: Cut) {
  for (let i = 0; i < 32; i++) {
    const a = x + (rand() - 0.5) * 3,
      b = z + rand() - 0.5,
      h = 0.23 + rand() * 0.65,
      lean = rand() - 0.5;
    s.grid(1, 1, (u, v) => [
      cut(a + v * lean + u * (1 - v) * 0.22, y + v * h, b + v * 0.28),
      v ? "#c5b866" : "#465327",
    ]);
  }
}

/** Lay courses across the joint, with recessed mortar and a salt-stained foot. */
export function span(r: number, length: number, neck: boolean, underHead = false) {
  const s = new Sculpt(),
    rand = random(233 + r * 10);
  // Tuck the upper courses under the sloping roof of the prow.
  const cut: Cut = (x, y, z) => {
    const taper = underHead ? 1 - 0.56 * Math.max(0, (z - length / 2 + 11) / 11) : 1;
    return [x * taper, z, y * taper];
  };
  const rows = Math.max(2, Math.round(r * 0.66)),
    step = (2 * r - 0.95) / rows;
  for (let i = 0; i < 4; i++)
    block(s, shade, 0, -0.45, ((i - 1.5) * length) / 4, 2 * r - 0.48, 2 * r - 1.1, length / 4, cut);
  for (let j = 0; j < rows; j++) {
    const y = -r + step * (j + 0.5);
    const n = Math.round(length / 4.5) + (j % 2);
    for (let i = 0; i < n; i++) {
      const z = length * ((i + 0.5) / n - 0.5);
      const color = neck
        ? ash
        : j === 0
          ? wet
          : j === 1
            ? "#707e80"
            : j === 2 && rand() < 0.32
              ? "#89958a"
              : ash;
      block(
        s,
        color,
        0,
        y,
        z,
        2 * r - 0.14 - rand() * 0.18,
        step - 0.094,
        length / n - 0.073,
        cut,
        0.7 + rand() * 0.66,
      );
    }
  }
  for (let i = 0; i < 4; i++)
    block(s, shade, 0, r - 1.06, ((i - 1.5) * length) / 4, 2 * r - 0.04, 0.48, length / 4, cut);
  const courses = Math.round(length / 4);
  const slabs = Math.max(1, Math.round(r / 2.5));
  for (let i = 0; i < courses; i++)
    for (let j = 0; j < slabs; j++) {
      const x = 2 * r * ((j + 0.5) / slabs - 0.5);
      const z = length * ((i + 0.5) / courses - 0.5);
      block(
        s,
        neck ? ash : marble,
        x,
        r - 0.45,
        z,
        (2 * r) / slabs - 0.054,
        0.9,
        length / courses - 0.058,
        cut,
        0.83 + rand() * 0.24,
      );
      if (neck)
        block(
          s,
          ash,
          x,
          -r + 0.1,
          z,
          (2 * r) / slabs - 0.07,
          0.24,
          length / courses - 0.085,
          cut,
          0.78 + rand() * 0.39,
        );
    }
  if (!neck && r > 8) {
    // Radial joints fan out from the soffit, all within the climbable section.
    for (const side of [-1, 1]) {
      const arch: Cut = (x, y, z) => [
        x,
        z * (1 + 0.024 * (y + r)),
        y + 1.55 * (1 - (z / 12) ** 2) * ((y + r) / 5),
      ];
      for (let j = 0; j < 7; j++) {
        const z = (j - 3) * 3;
        block(
          s,
          j % 3 === 0 ? "#859398" : "#929da3",
          side * (r - 0.16),
          -r + 2.55,
          z,
          0.66,
          5.08,
          2.88,
          arch,
          0.76 + rand() * 0.36,
        );
        block(s, shade, side * (r - 0.18), -r + 5.25, z, 0.58, 0.35, 3, arch);
      }
      for (let i = 0; i < 3; i++) {
        const x = side * (r - 1.6),
          z = i * 5 - 5;
        s.oval("#72804c", [x, z, r], 1.27, 1.98, 0.16);
        grass(s, rand, x, r, z, cut);
      }
    }
  }
  return s.geometry();
}

// A recessed triangular tympanum framed by two raking cornices.
function pediment(s: Sculpt, w: number, y: number, h: number, z: number, cut: Cut) {
  block(s, shade, 0, y - 0.42, z, 2 * w, 0.85, 0.85, cut);
  block(s, marble, 0, y, z, 2 * w + 0.2, 0.44, 1.22, cut);
  for (let i = -Math.floor(w); i <= w; i++)
    block(s, ash, i, y - 0.58, z + 0.42, 0.48, 0.56, 0.52, cut);
  for (const side of [-1, 1]) {
    const slope: Cut = (x, b, d) => cut(x, b + h * (1 - (side * x) / w), d);
    s.grid(1, 1, (u, v) => [cut(side * w * u, y + v * h * (1 - u), z + 0.23), "#9399a1"]);
    block(s, shade, (side * w) / 2, y - 0.21, z + 0.26, w, 0.42, 0.55, slope);
    block(s, marble, (side * w) / 2, y + 0.14, z + 0.26, w, 0.48, 0.92, slope);
    for (let i = 0; i < 7; i++) {
      const t = i * 0.26;
      const first = s.vertexCount;
      const [x, b, d] = cut(
        side * Math.sin(t) * h * 0.31,
        y + h * (0.25 + 0.29 * (1 - Math.cos(t))),
        z + 0.39,
      );
      s.oval("#dbc38b", [x, b, d], 0.17, 0.29, 0.17, 5);
      s.tilt(first, x, b, -side * 0.6);
    }
  }
}

export function temple() {
  const s = new Sculpt(),
    rand = random(92);
  block(s, shade, 0, 0, 0, 25.4, 23.8, 31.4);
  for (const side of [-1, 1])
    for (const flank of [false, true]) {
      const w = flank ? 17 : 14,
        z = flank ? 13 : 16;
      const cut: Cut = (x, y, d) => (flank ? [side * d, y, x] : [x, y, side * d]);
      for (let j = 0; j < 8; j++) {
        const n = 6 + (j % 2);
        for (let i = 0; i < n; i++)
          block(
            s,
            j < 2 ? wet : j === 2 ? "#788684" : ash,
            2 * w * ((i + 0.5) / n - 0.5),
            -10.5 + 3 * j,
            z - 0.54,
            (2 * w) / n - 0.066,
            2.93,
            1.18,
            cut,
            0.73 + rand() * 0.49,
          );
      }
      for (let i = 0; i < 5; i++) {
        const x = (w - 1.2) * (i / 2 - 1);
        const [a, , b] = cut(x, 0, z + 0.04);
        s.loft(
          ash,
          [
            [-6, 1, 1, a, b],
            [-5, 0.95, 0.95, a, b],
            [4.4, 0.74, 0.74, a, b],
            [4.95, 1, 1, a, b],
          ],
          12,
        );
        for (const y of [-6, 4.9]) {
          block(s, marble, x, y, z + 0.08, 2.2, 0.72, 1.86, cut);
          block(s, ash, x, y - 0.54, z, 1.89, 0.38, 1.75, cut);
        }
      }
      block(s, wet, 0, -8.92, z, 2 * w, 4.7, 1.45, cut);
      block(s, ash, 0, -6.61, z, 2 * w, 0.65, 1.66, cut);
      block(s, shade, 0, 5.92, z, 2 * w, 1.36, 1.58, cut);
      block(s, marble, 0, 11.44, z - 0.1, 2 * w, 1.12, 1.96, cut);
      pediment(s, w - 0.45, 6.98, 4.7, z + 0.47, cut);
      for (let i = 0; i < 6; i++) grass(s, rand, (rand() - 0.5) * (2 * w - 4), 12, z - 0.28, cut);
    }
  block(s, ash, 0, 11.72, 0, 26, 0.55, 32);
  return s.mesh(paint());
}

export function prow() {
  const s = new Sculpt(),
    fire = new Sculpt(),
    group = new Group();
  const lamps = [];
  const cut: Cut = (x, y, z) => [
    x * (0.91 + 0.016 * y),
    y,
    z - Math.abs(x * (0.91 + 0.016 * y)) * 0.39,
  ];
  // Split at the keel so the eyes sit on two sloping planes.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = -4.5 + 3 * i;
      block(s, ash, side * 4, y, 10.1, 8, 2.994, 5.8, cut, 0.87 + 0.08 * i);
      for (let j = 0; j < 4; j++)
        block(
          s,
          ash,
          side * 4,
          y,
          3.65 - j * 5.32,
          8,
          2.96,
          5.29,
          (x, y, z) => [x * (0.91 + 0.016 * y), y, z + 1.6],
          0.79 + 0.2 * Math.sin(i + 3 * j),
        );
    }
    block(s, shade, side * 4, 1.26, 12.85, 8, 0.73, 0.68, cut);
    block(s, marble, side * 4, 1.72, 12.94, 8, 0.48, 1, cut);
    const roof: Cut = (x, y, z) => [x, y - Math.abs(x) * 0.32, z - Math.abs(x) * 0.39];
    block(s, ash, side * 4, 4.3, 1.55, 8, 3.25, 22.9, roof);
    block(s, marble, side * 4, 5.75, 1.55, 8, 0.48, 22.9, roof);
    block(s, ash, side * 4, 2.4, -1.7, 8, 1.94, 22.4);
  }
  pediment(s, 8, 2.89, 2.84, 13, cut);
  for (const side of [-1, 1]) {
    s.grid(1, 1, (u, v) => [
      [side * u * (0.63 + v * 0.94), -6 + v * 8.46, 13.03 + (1 - u) * (1 + v * 0.82) - u * 0.57],
      u ? shade : marble,
    ]);
    s.grid(1, 1, (u, v) => [[side * u * 1.57, 2.46, 12.46 + v * (1 - u) * 2.39], marble]);
    const eye: Cut = (x, y, z) => cut(x + side * y * 0.47, y, z);
    block(s, "#231f25", side * 5.7, -1.69, 13.04, 1.52, 4.24, 0.39, eye);
    block(fire, "#ff9b21", side * 5.7, -1.69, 13.26, 0.93, 3.54, 0.18, eye);
    block(fire, "#fffbd1", side * 5.7, -1.69, 13.38, 0.54, 3.09, 0.1, eye);
    const lamp = halo(glow(), 9, "#ff9c24");
    lamp.position.set(...eye(side * 5.7, -1.69, 13.93));
    lamps.push(lamp);
  }
  const flame = fire.mesh(
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }),
  );
  flame.castShadow = false;
  flame.add(...lamps);
  group.add(s.mesh(paint()), flame);
  return { group, flame, lamps };
}
