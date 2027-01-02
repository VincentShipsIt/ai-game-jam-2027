import { CanvasTexture, RepeatWrapping } from "three";
import { random } from "../../sim/boxes";
import { BED, FOLD, type Lung } from "../../sim/lung";
import type { Made } from "../steps";
import { paint, Sculpt, solid } from "./sculpt";

const brass = "#edb45f";
const ivory = "#ffebbd";
const ink = "#233947";
const sides = [-1, 1];
export const hem = 0.035;

/** The gores gather at each seam. Only their bellies inflate, so the join never slips. */
export function* membraneShapes(lung: Lung) {
  const rand = random(471);
  const quilt = new Sculpt();
  const reeds = new Sculpt();
  let near = BED.z + BED.hz;
  for (let k = 0; k <= lung.folds.length; k++) {
    yield;
    const far = k === lung.folds.length ? BED.z - BED.hz : lung.folds[k].z + FOLD;
    const ribs = 17;
    quilt.grid(ribs * 8, 10, (u, v, i) => {
      const t = (i % 8) / 8;
      const swell = Math.sin(Math.PI * v);
      const crest = Math.sin(Math.PI * t);
      const x = (2 * u - 1) * BED.hx;
      const z = near + (far - near) * v;
      const sweep = Math.sin(u * 13 + k * 1.7) * Math.sin(Math.PI * u);
      const height =
        swell *
        (0.119 * crest + 0.038 * Math.cos(x * 0.73 + z * 1.2) - 0.032) *
        Math.min(1, BED.hx - Math.abs(x));
      const hue = [
        "#808e88",
        "#c7b497",
        "#f4dda9",
        "#ffe6bd",
        "#f0dfc7",
        "#e1d4bc",
        "#bec6b6",
        "#aab4a8",
      ][i % 8];
      return [
        [x + sweep * swell * 0.78, height, z],
        v === 0 || v === 1 ? ink : hue,
        (0.56 + 0.39 * swell + 0.12 * rand()) * (0.88 + 0.12 * Math.sin(x + k)),
        [x / 4, z / 4],
      ];
    });
    yield;
    for (const side of sides) {
      // The wind has combed the seed heads down the length of the banks.
      for (let n = 0; n < 16; n++) {
        const x = side * (BED.hx - rand() ** 2 * 1.35);
        const z = far + 0.65 + rand() * (near - far - 1);
        const h = 0.45 + rand() ** 2 * 1.75;
        for (let blade = 0; blade < 5; blade++) {
          const spread = (rand() - 0.5) * 1.25;
          const lean = 0.16 + rand() * 0.64;
          const tip = h * (0.32 + rand() * 0.62);
          reeds.grid(2, 3, (u, v, i) => [
            [
              x + spread * v ** 2 + (u - 0.5) * 0.23 * (1 - v),
              tip * v - 0.09,
              z - lean * v ** 2 + (i === 1 ? 0.054 : 0),
            ],
            i === 0 ? "#496863" : "#a8b771",
            0.31 + v,
          ]);
        }
        if (h < 1.05) continue;
        reeds.sweep(
          "#a48044",
          [
            [x, 0, z, 0.038],
            [x, h * 0.68, z - 0.13, 0.024],
            [x, h, z - 0.34, 0.016],
          ],
          4,
        );
        reeds.sweep(
          n % 3 ? ivory : brass,
          [
            [x, h * 0.76, z - 0.18, 0.03],
            [x, h * 0.89, z - 0.26, 0.1],
            [x, h + 0.18, z - 0.51, 0],
          ],
          5,
        );
      }
    }
    near = far - FOLD * 2;
  }
  // Fold the cloth over the cliff lip so the fine rise never reveals daylight.
  for (const side of sides) {
    quilt.grid(36, 1, (u, v) => [
      [side * BED.hx, -v * 0.85 + 0.014, BED.z + (2 * u - 1) * BED.hz],
      v ? ink : brass,
    ]);
    quilt.grid(34, 1, (u, v) => [
      [(2 * u - 1) * BED.hx, -v * 0.85, BED.z + side * BED.hz],
      v ? ink : ivory,
    ]);
  }
  yield;
  return { quilt: quilt.cast(), reeds: reeds.cast() };
}

export function membrane(shapes: Made<typeof membraneShapes>) {
  const bank = solid(shapes.reeds, paint());
  const floor = solid(shapes.quilt, paint());
  floor.position.y = bank.position.y = BED.top;
  floor.castShadow = bank.castShadow = false;
  return { floor, bank };
}

/** Paint a fan of fine veins onto one panel. The UVs bend with the pleats. */
function silk() {
  const tile = document.createElement("canvas");
  tile.width = 512;
  tile.height = 768;
  const g = tile.getContext("2d")!;
  const skin = paint().clone();
  g.drawImage(skin.map!.image as HTMLCanvasElement, 0, 0, tile.width, tile.height);
  const shade = g.createLinearGradient(0, 0, 0, 768);
  shade.addColorStop(0, "#133847dd");
  shade.addColorStop(0.35, "#428b9355");
  shade.addColorStop(0.58, "#ffdf910f");
  shade.addColorStop(1, "#122e3bee");
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, 768);
  const rand = random(791);
  for (const side of sides) {
    g.save();
    if (side < 0) {
      g.translate(512, 0);
      g.scale(-1, 1);
    }
    for (let i = 0; i < 9; i++) {
      const y = 122 + i * 68;
      const tip = 245 - i * 19;
      g.beginPath();
      g.moveTo(12, 760);
      g.bezierCurveTo(37, y + 42, tip - 83, y + 75, tip, y - 25);
      g.quadraticCurveTo(tip - 11, y + 40, 64, y + 129);
      g.closePath();
      g.fillStyle = i % 2 ? "#12526488" : "#ffe6b098";
      g.fill();
      g.lineWidth = i === 0 ? 5 : 2;
      g.strokeStyle = i % 2 ? "#143f5059" : "#fff7ddae";
      g.stroke();
      for (let j = 0; j < 7; j++) {
        g.beginPath();
        g.arc(tip - j * 4, y - 42 + j * 5, 1 + rand() * 2.5, 0, Math.PI * 2);
        g.fillStyle = "#fff6d8";
        g.fill();
      }
    }
    g.fillStyle = "#523120";
    g.fillRect(0, 0, 14, 768);
    g.fillStyle = "#ffc06c";
    g.fillRect(2, 0, 8, 768);
    for (let i = 0; i < 32; i++) g.fillRect(17, i * 24, 4, 13);
    g.restore();
  }
  skin.map = new CanvasTexture(tile);
  skin.map.wrapS = RepeatWrapping;
  skin.emissive.set("#595043");
  skin.emissiveMap = skin.map;
  return skin;
}

/** A pleated sail. Keep both lips straight, bow the cloth between them by at most 15 cm. */
export function* sailShapes() {
  const cloth = new Sculpt();
  const seam = new Sculpt();
  const rand = random(617);
  const bays = 10;
  for (const side of sides) {
    cloth.grid(bays * 8, 12, (u, v, i, j) => {
      const t = (i % 8) / 8;
      const bow = Math.sin(Math.PI * v);
      const x = BED.hx * (2 * u - 1);
      const curve = 1.24 * Math.sin(u * Math.PI * 3) * bow;
      const pleat = Math.sin(Math.PI * t);
      const depth = FOLD + (u === 0 || u === 1 ? 0 : bow * (0.29 * pleat - 0.14));
      const color = [
        ink,
        "#31606a",
        "#548686",
        "#a6c0ab",
        "#efe0bb",
        "#ffebc1",
        "#e4dabe",
        "#d8d1b3",
        "#b2bfac",
        "#849e98",
        "#587d7d",
        "#365562",
        ink,
      ][j];
      const rib = i % 8 === 0 ? brass : i % 8 === 1 ? ivory : i % 8 === 7 ? ink : color;
      return [
        [x + curve, v, side * depth],
        rib,
        (0.73 + rand() * 0.26) * (0.65 + 0.4 * pleat),
        [u * bays, v],
      ];
    });
    // The ends close the entire short face, including when seen from a cable.
    cloth.grid(8, 6, (u, v, i) => [
      [side * BED.hx, v, (2 * u - 1) * FOLD],
      i % 4 === 0 ? brass : "#547676",
      0.43 + 0.65 * v,
    ]);
  }
  // A narrow return under the rim closes the join while the wall is folded flat.
  for (const side of sides) {
    seam.grid(1, 1, (u, v) => [[(2 * u - 1) * BED.hx, -hem * v, side * FOLD], ink]);
    seam.grid(1, 1, (u, v) => [[side * BED.hx, -hem * v, (2 * u - 1) * FOLD], ink]);
  }
  yield;
  const border = [FOLD, FOLD - 0.09, FOLD - 0.17, FOLD - 0.29, 0.93, 0.46, 0.15, 0];
  const colors = [ink, ivory, brass, "#689190", "#4f787c", "#41646b", ink, "#bc8f54"];
  seam.grid(34, 14, (u, v, i, j) => {
    const x = BED.hx * (u * 2 - 1);
    const edge = Math.min(j, 14 - j);
    const z = j < 7 ? border[edge] : -border[edge];
    const band = colors[edge];
    return [[x, 0, z], band, 0.76 + rand() * 0.21 + (i % 4 === 0 ? 0.17 : 0), [x / 3, v]];
  });
  // Paired feather barbs are sewn across the centre cord.
  for (let n = -16; n <= 16; n++) {
    for (const side of sides) {
      seam.grid(2, 4, (u, v, i) => [
        [
          n +
            (n % 2 ? 1 : -1) * (v * 0.37 + 0.13 * Math.sin(v * Math.PI)) +
            (u - 0.5) * 0.23 * Math.sin(Math.PI * v),
          0.009,
          side * (0.05 + v * 0.88),
        ],
        i === 1 ? ivory : brass,
      ]);
    }
  }
  yield;
  return { cloth: cloth.cast(), seam: seam.cast() };
}

export function sail(shapes: Made<typeof sailShapes>) {
  const skin = paint().clone();
  skin.emissive.set("#ffb64c");
  skin.emissiveIntensity = 0;
  const top = solid(shapes.seam, skin);
  top.castShadow = false;
  return { wall: solid(shapes.cloth, silk()), top };
}
