import { CanvasTexture, DoubleSide, MeshBasicMaterial, SRGBColorSpace } from "three";
import { random } from "../../sim/boxes";
import { TUBE } from "../../sim/street";
import type { Made } from "../steps";
import { block } from "./masonry";
import { type Point, paint, Sculpt, solid, tau } from "./sculpt";

const width = (TUBE.front - TUBE.back) / 5;
const height = TUBE.half - 0.6;
const plaster = [
  "#918281",
  "#657b86",
  "#bb9076",
  "#527878",
  "#987168",
  "#b6a48b",
  "#776577",
  "#839690",
  "#926556",
  "#6a7c92",
];
const shutters = ["#30565a", "#643b38", "#334656", "#834734", "#424754"];
const brass = "#d49b5c";
type Brush = Pick<
  CanvasRenderingContext2D,
  | "arc"
  | "beginPath"
  | "clip"
  | "closePath"
  | "createLinearGradient"
  | "ellipse"
  | "fill"
  | "fillRect"
  | "fillStyle"
  | "lineTo"
  | "moveTo"
  | "rect"
  | "restore"
  | "save"
  | "scale"
  | "translate"
>;
type Opening = { x: number; y: number; w: number; h: number; arch: number };

// Paint in metres from the threshold up. A single sheet holds ten different fronts.
function shop(c: Brush, index: number, rand: () => number) {
  function rect(color: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  const wood = shutters[(index * 3) % shutters.length];
  const eaves = 12.1 + rand() * 1.65;
  const peak = eaves + 2.45;
  rect("#283746", 0, 0, width, height);
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 14; i++)
      rect(
        rand() < 0.5 ? "#6b898c62" : "#10182940",
        i * 0.56 - 0.28 * (j % 2),
        height - j * 0.33,
        0.53,
        0.29,
      );
  c.save();
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(width, 0);
  c.lineTo(width, eaves);
  c.lineTo(width / 2, peak);
  c.lineTo(0, eaves);
  c.closePath();
  c.clip();
  rect(plaster[index], 0, 0, width, height);
  // Worn corners show the darker brick below the limewash.
  for (let j = 0; j < 58; j++) {
    const edge = rand() ** 3 * 1.6;
    for (let i = 0; i < 12; i++) {
      const x = i * 0.68 - 0.34 * (j % 2);
      if (index % 3 && Math.min(x, width - x) > edge && rand() > 0.037) continue;
      rect("#44323950", x, j * 0.29, 0.68, 0.29);
      rect(rand() < 0.5 ? "#e8c29155" : "#9d573c80", x + 0.025, j * 0.29 + 0.03, 0.63, 0.24);
    }
  }
  for (let i = 0; i < 420; i++) {
    const x = rand() * width,
      y = rand() * height;
    rect(i % 3 ? "#ede2c51a" : "#26223922", x, y, 0.03 + rand() * 0.16, 0.07 + rand() ** 3 * 1.2);
  }
  const wash = c.createLinearGradient(0, 0, width, 0);
  wash.addColorStop(0, "#171525bb");
  wash.addColorStop(0.21, "#34233018");
  wash.addColorStop(0.75, "#271c2a00");
  wash.addColorStop(1, "#21172299");
  c.fillStyle = wash;
  c.fillRect(0, 0, width, height);
  const windows: Opening[] = [];
  function windowAt(x: number, y: number, w: number, h: number, shutters: boolean) {
    const arch = index % 3 === 0 ? 0 : 0.36;
    windows.push({ x, y, w, h, arch });
    c.save();
    c.translate(x, y);
    rect("#211b27aa", -w / 2 - 0.19, -0.22, w + 0.38, h + 0.42);
    rect("#c9aa87", -w / 2 - 0.13, -0.09, w + 0.26, h + 0.25);
    rect("#191b25", -w / 2 - 0.065, -0.03, w + 0.13, h + 0.11);
    if (shutters)
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.translate(w / 2 + 0.16, 0);
        rect("#14182988", 0, -0.08, 0.61, h);
        rect(wood, 0, 0, 0.54, h);
        for (let j = 0.1; j < h - 0.12; j += 0.18) {
          rect("#18162388", 0.055, j, 0.43, 0.09);
          rect("#e7bd9155", 0.055, j + 0.09, 0.43, 0.028);
        }
        for (const k of [0.18, h - 0.23]) rect("#1d1b27", 0, k, 0.34, 0.08);
        c.restore();
      }
    const shade = c.createLinearGradient(0, 0, 0, -0.73);
    shade.addColorStop(0, "#15101da0");
    shade.addColorStop(1, "#18132500");
    c.fillStyle = shade;
    c.fillRect(-w / 2 - 0.2, -0.73, w + 0.4, 0.73);
    c.restore();
  }
  const bays = index % 3 === 1 ? 3 : 2;
  for (let row = 0; row < 3; row++) {
    const y = 4.5 + (row * (eaves - 4)) / 3;
    for (let i = 0; i < bays; i++)
      windowAt(
        ((i + 0.5) * width) / bays,
        y,
        bays === 3 ? 1.18 : 1.55,
        1.84 + rand() * 0.37,
        bays === 2 && rand() > 0.24,
      );
  }
  windowAt(width / 2, eaves + 0.33, 1.05, 1.13, false);
  // Painted shopfront, panelled door, brass knob and a trade mark above the counter.
  rect(wood, 0, 0, width, 4);
  for (let i = 0; i < 32; i++) rect("#17162366", i * 0.23, 0, 0.025, 4);
  const door = index % 2 ? 1.46 : width - 1.46;
  rect("#211e2c", door - 1, 0, 2, 3.55);
  rect("#805949", door - 0.84, 0, 1.68, 3.36);
  for (const x of [door - 0.71, door + 0.06])
    for (const y of [0.23, 1.45]) {
      rect("#342634", x, y, 0.64, 1.06);
      rect(wood, x + 0.06, y + 0.06, 0.54, 0.91);
      rect("#cca26d", x, y, 0.64, 0.04);
    }
  rect("#201e2a", door - 0.71, 2.7, 1.42, 0.51);
  c.beginPath();
  c.arc(door + 0.61, 1.25, 0.092, 0, tau);
  c.fillStyle = brass;
  c.fill();
  const sign = width / 2 + (index % 2 ? 1.05 : -1.05);
  windowAt(sign, 0.61, 3.27, 2, false);
  rect("#291f29", sign - 1.91, 2.91, 3.82, 0.94);
  for (const y of [2.98, 3.73]) rect(brass, sign - 1.8, y, 3.6, 0.04);
  c.save();
  c.translate(sign, 3.37);
  c.fillStyle = "#efd099";
  if (index % 2) {
    c.beginPath();
    c.ellipse(0, 0, 0.59, 0.22, 0, 0, tau);
    c.fill();
    c.beginPath();
    c.moveTo(0.4, 0);
    c.lineTo(0.9, 0.27);
    c.lineTo(0.9, -0.27);
    c.fill();
    rect("#312d35", -0.39, 0.02, 0.08, 0.08);
  } else {
    c.beginPath();
    c.moveTo(-0.7, -0.08);
    c.lineTo(0.7, -0.08);
    c.lineTo(0.44, -0.26);
    c.lineTo(-0.4, -0.26);
    c.fill();
    c.beginPath();
    c.moveTo(-0.42, 0);
    c.lineTo(0.27, 0);
    c.lineTo(-0.12, 0.33);
    c.fill();
  }
  c.restore();
  c.restore();
  return { windows, eaves, peak };
}

const SHEET = 2048;
/** Paints all fronts and says where their windows are. */
function* paintFronts(c: Brush, rand: () => number) {
  const fronts = [];
  for (let i = 0; i < plaster.length; i++) {
    yield;
    c.save();
    c.translate(((i % 5) * SHEET) / 5, ((1 + Math.floor(i / 5)) * SHEET) / 2);
    c.scale(SHEET / (5 * width), -SHEET / (2 * height));
    c.beginPath();
    c.rect(0, 0, width, height);
    c.clip();
    fronts.push(shop(c, i, rand));
    c.restore();
  }
  return fronts;
}

/** A brush that leaves no paint, for when only the places of the windows count. */
function blankBrush(): Brush {
  const nothing = () => {};
  return {
    arc: nothing,
    beginPath: nothing,
    clip: nothing,
    closePath: nothing,
    createLinearGradient: () => ({ addColorStop: nothing }),
    ellipse: nothing,
    fill: nothing,
    fillRect: nothing,
    fillStyle: "",
    lineTo: nothing,
    moveTo: nothing,
    rect: nothing,
    restore: nothing,
    save: nothing,
    scale: nothing,
    translate: nothing,
  };
}

/** The four walls. The windows follow the same random numbers as the painted sheet. */
export function* harbourShapes(walls: number) {
  const rand = random(77);
  const fronts = yield* paintFronts(blankBrush(), rand);
  const made = [];
  for (let wall = 0; wall < walls; wall++) {
    yield;
    const surface = new Sculpt(),
      frame = new Sculpt(),
      panes = new Sculpt();
    // In the left wall's upright pose, up the house is across the old floor.
    const at = (x: number, y: number, d: number): Point => [
      TUBE.half - y,
      d - TUBE.half,
      TUBE.front - x,
    ];
    for (let row = 0; row < 2; row++) {
      yield;
      let start = 0;
      for (let i = 0; i < 5; i++) {
        const end = (i + 1) * width + (i === 4 ? 0 : rand() * 1.5 - 0.75);
        const index = (row * 5 + i + wall * 3) % fronts.length;
        const { windows, peak, eaves } = fronts[index];
        const locate = (x: number, y: number, d: number) =>
          at(start + (x * (end - start)) / width, 0.6 + row * height + y, d);
        surface.grid(1, 1, (u, v) => [
          locate(u * width, v * height, 0),
          "#c7deed",
          v ? 1 : 0.78,
          [((index % 5) + u) / 5, 1 - (Math.floor(index / 5) + 1 - v) / 2],
        ]);
        for (const { x, y, w, h, arch } of windows) {
          const power = 0.59 + 0.61 * rand();
          panes.grid(arch ? 6 : 1, 1, (u, v) => [
            locate(x + (u - 0.5) * w, y + v * (h - arch * (2 * u - 1) ** 2), 0.034),
            v ? "#a3b4c9" : "#ffffff",
            power,
          ]);
          frame.grid(1, 1, (u, v) => [locate(x + (u - 0.5) * 0.084, y + h * v, 0.052), "#302a36"]);
          frame.grid(1, 1, (u, v) => [
            locate(x + (u - 0.5) * w, y + h * 0.63 + (v - 0.5) * 0.09, 0.053),
            "#302a36",
          ]);
          block(frame, "#b5a28b", x, y - 0.06, 0.073, w + 0.38, 0.11, 0.15, locate);
          block(frame, "#897a71", x, y + h + 0.13, 0.048, w + 0.4, 0.1, 0.1, locate);
        }
        for (const side of [-1, 1]) {
          frame.grid(1, 1, (u, v) => [
            locate((width / 2) * (1 + u * side), peak + (eaves - peak) * u - 0.21 * v, 0.09),
            v ? "#253345" : "#b58a62",
          ]);
        }
        block(frame, "#344953", 0.12, eaves / 2, 0.085, 0.19, eaves, 0.18, locate);
        for (let j = 1; j < eaves; j += 2.9)
          block(frame, brass, 0.12, j, 0.11, 0.25, 0.12, 0.22, locate);
        block(frame, "#402d31", width / 2, 3.99, 0.1, width, 0.22, 0.21, locate);
        block(frame, brass, width / 2, 4.1, 0.12, width, 0.065, 0.23, locate);
        start = end;
      }
    }
    for (const y of [0.3, 2 * TUBE.half - 0.3]) {
      block(frame, "#1d2634", width * 2.5, y, 0, width * 5, 0.6, 0.07, at);
      for (let i = 0; i < 110; i++)
        frame.grid(1, 1, (u, v) => [
          at(((i + 0.5) * width) / 22 + (u - 0.5) * 0.12, y + (v - 0.5) * 0.53, 0.08),
          "#596569",
        ]);
      panes.grid(1, 1, (u, v) => [at(u * width * 5, y + (v - 0.5) * 0.11, 0.12), "#ffc874"]);
    }
    // A bronze shoe protects the open edge of each wall, including the underside seen on the zip.
    const length = TUBE.front - TUBE.back;
    block(frame, "#3d515a", length - 0.19, TUBE.half, -0.49, 0.38, TUBE.half * 2, 1.22, at);
    block(frame, brass, length - 0.37, TUBE.half, 0.08, 0.08, TUBE.half * 2, 0.16, at);
    for (let i = 0; i < 17; i++)
      block(frame, "#7da69c", length - 0.18, 1 + i * 2, -0.48, 0.41, 0.26, 1.33, at);
    yield;
    made.push({ homes: surface.cast(), trim: frame.cast(), glass: panes.cast() });
  }
  return made;
}

export function* harbour() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SHEET;
  const c = canvas.getContext("2d")!;
  yield* paintFronts(c, random(77));
  yield;
  // Scuff the painted panels with the same dry brush as the fittings.
  const finish = paint().clone();
  const strokes = finish.map!.image as HTMLCanvasElement;
  c.globalCompositeOperation = "multiply";
  c.globalAlpha = 0.68;
  for (let y = 0; y < canvas.height; y += 384)
    for (let x = 0; x < canvas.width; x += 384) c.drawImage(strokes, x, y, 384, 384);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  finish.map = finish.emissiveMap = map;
  // A cool wash keeps the shaded shops legible opposite the sun.
  finish.emissive.set("#7286a2");
  return (shapes: Made<typeof harbourShapes>[number]) => {
    const homes = solid(shapes.homes, finish),
      trim = solid(shapes.trim, paint());
    const glass = solid(
      shapes.glass,
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    );
    homes.castShadow = trim.castShadow = glass.castShadow = false;
    return { homes, trim, glass };
  };
}
