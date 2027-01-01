import {
  CanvasTexture,
  DoubleSide,
  Group,
  type Material,
  MeshStandardMaterial,
  RepeatWrapping,
} from "three";
import { random } from "../../sim/boxes";
import { smooth } from "../../sim/giant";
import type { Keelpicker } from "../../sim/keelpicker";
import { hullWood } from "./salt";
import { paint, Sculpt, tau } from "./sculpt";

const violet = "#58485a",
  black = "#17141a",
  worn = "#c29873",
  plum = "#42343e";
type Section = [z: number, width: number, height: number, y: number];

/** Fine, flaking scales under the much larger overlapping plates. Project in local
 * metres so the chips keep their size across the bill, its teeth and the knuckles. */
export function chitin() {
  const skin = paint().clone(),
    rand = random(259);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 512;
  const c = tile.getContext("2d")!;
  c.drawImage(skin.map!.image as HTMLCanvasElement, 0, 0);
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 512,
      y = rand() * 512,
      r = 3 + rand() ** 3 * 25;
    const shade = ["#6f596c", "#544158", "#faf4ff", "#ffcb92"][i % 4];
    const edge = rand() > 0.88;
    for (const dx of [0, x < 256 ? 512 : -512])
      for (const dy of [0, y < 256 ? 512 : -512]) {
        c.setTransform(r, 0.22 * r, -0.32 * r, r, x + dx, y + dy);
        c.beginPath();
        c.moveTo(-0.8, -0.81);
        c.lineTo(0.11, -1);
        c.lineTo(1, -0.38);
        c.lineTo(0.78, 0.28);
        c.lineTo(0.26, 0.64);
        c.lineTo(0.14, 0.46);
        c.lineTo(0.11, 0.78);
        c.lineTo(-0.44, 1);
        c.lineTo(-0.98, 0.27);
        c.fillStyle = shade;
        c.globalAlpha = 0.39;
        c.fill();
        if (edge) {
          c.lineWidth = 0.14;
          c.strokeStyle = "#ffe5c0";
          c.globalAlpha = 0.89;
          c.stroke();
        }
      }
  }
  // Salt pits have a polished lower lip. Run old fractures through several scales
  // at once, with a second, paler edge where the shell has worn away.
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 0.89;
  for (let i = 0; i < 38; i++) {
    const x = rand() * 512,
      y = rand() * 512;
    for (let k = 0; k < 12; k++) {
      const tx = (x + rand() * 39) % 512,
        ty = (y + rand() * 22) % 512,
        r = rand() ** 3 * 5 + 0.7;
      c.beginPath();
      c.ellipse(tx, ty + r * 0.44, r * 1.25, r, 0.4, 0, tau);
      c.fillStyle = "#f1c79a";
      c.fill();
      c.beginPath();
      c.ellipse(tx, ty, r * 1.3, r, 0.4, 0, tau);
      c.fillStyle = "#291c1f";
      c.fill();
    }
  }
  for (let i = 0; i < 11; i++) {
    const x = 70 + rand() * 372,
      y = 65 + rand() * 365;
    c.beginPath();
    c.moveTo(x, y);
    let dx = 0,
      dy = 0;
    for (let k = 0; k < 13; k++) {
      dx += rand() * 7 - 1;
      dy += rand() * 9 - 2;
      c.lineTo(x + dx, y + dy);
      if (k === 6) {
        c.lineTo(x + dx - 12, y + dy + 19);
        c.moveTo(x + dx, y + dy);
      }
    }
    c.strokeStyle = "#f7ce96";
    c.lineWidth = 6.1;
    c.stroke();
    c.strokeStyle = "#1a1517";
    c.lineWidth = 3.4;
    c.stroke();
  }
  // Overlapping growth lines pick up salt on one edge and shade the other.
  // Leave quieter patches between clusters so the large shell plates still read.
  const relief = document.createElement("canvas");
  relief.width = relief.height = 1024;
  const g = relief.getContext("2d")!;
  g.drawImage(tile, 0, 0, 1024, 1024);
  g.globalCompositeOperation = "multiply";
  g.globalAlpha = 0.68;
  g.drawImage(tile, 0, 0, 1024, 1024);
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 175; i++) {
    const x = 75 + rand() * 874,
      y = 75 + rand() * 874;
    const r = 10 + rand() ** 2 * 53;
    g.save();
    g.translate(x, y);
    g.rotate(rand() * 0.7 - 0.83);
    for (let n = 0; n < 6; n++) {
      const d = (n - 3) * r * 0.23;
      g.beginPath();
      g.moveTo(-r * 0.76, d);
      g.lineTo(-r * 0.29, d + r * 0.16);
      g.lineTo(-r * 0.26, d + r * 0.23);
      g.lineTo(r * 0.21, d + r * 0.28);
      g.lineTo(r * 0.8, d - r * 0.11);
      g.strokeStyle = "#20141a";
      g.lineWidth = 2 + rand() * 4;
      g.globalAlpha = 0.14 + rand() * 0.36;
      g.stroke();
      g.translate(0, 2);
      g.strokeStyle = "#fdb971";
      g.lineWidth = 1 + rand() * 1.7;
      g.stroke();
    }
    g.restore();
  }
  g.globalAlpha = 0.45;
  for (let i = 0; i < 32000; i++) {
    const w = rand() ** 3 * 3 + 0.4;
    g.fillStyle = i % 3 ? "#130e19" : "#ffdcac";
    g.fillRect(rand() * 1024, rand() * 1024, w, w * (0.5 + rand()));
  }
  const map = new CanvasTexture(relief);
  map.anisotropy = 4;

  map.wrapS = map.wrapT = RepeatWrapping;
  skin.map = skin.bumpMap = map;
  skin.bumpScale = 1.12;
  skin.roughness = 0.66;
  return skin;
}

function shellMesh(s: Sculpt, material: Material) {
  const mesh = s.mesh(material);
  const flat = mesh.geometry.toNonIndexed();
  mesh.geometry.dispose();
  mesh.geometry = flat;
  flat.computeVertexNormals();
  const { position: p, normal: n, uv } = flat.attributes;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i));
    uv.setXY(
      i,
      (x > y && x > z ? p.getZ(i) : p.getX(i)) / 14,
      (y >= x && y > z ? p.getZ(i) : p.getY(i)) / 14,
    );
  }
  return mesh;
}

// The plates telescope toward the bill. A dark return under each chipped, sun-bleached edge
// keeps the overlaps legible even on the side in shadow.
function scute(
  s: Sculpt,
  sections: Section[],
  seed: number,
  sweep = 0,
  sides = 28,
  x = 0,
  bone = false,
) {
  const rand = random(seed);
  const lip = sections.length - 3;
  const chips = Array.from({ length: sides }, () => rand() ** 4);
  s.grid(
    sides,
    sections.length - 1,
    (u, v, i, j) => {
      const a = tau * u,
        c = Math.cos(a),
        b = Math.sin(a);
      const [z, w, h, y] = sections[j];
      const cut = chips[i % sides];
      // The lapped rim is raised between splits and cut back at chips. Offset
      // adjacent courses so the breaks do not form straight lines along the leg.
      const lobe = 3 * a + seed * 2.39;
      const wave = Math.cos(lobe) + 0.39 * Math.sin(5 * a + seed);
      const ridge = 1 + 0.028 * wave + 0.024 * Math.cos(9 * a + v) - 0.038 * cut;
      const edge = Math.max(0, 1 - Math.abs(j - lip) * 0.42);
      const light = (0.62 + rand() * 0.62) * (0.9 + 0.21 * c) * (j <= 1 ? 0.54 : 1);
      const flare = 1 + edge * (0.037 * wave - 0.095 * cut);
      const px = x + b * w * ridge * flare,
        py = y + c * h * ridge * flare;
      const offset = bone ? wave * 0.91 + c * 0.58 : c - 0.58 * Math.cos(3 * a) + wave * 0.28;
      const pz = z + edge * (sweep * offset - cut * 1.22);
      let tint = c < -0.25 ? plum : violet;
      if (j > lip) tint = black;
      else if (j === lip) tint = cut > 0.57 ? "#e4bd8b" : "#b18765";
      else if (cut > 0.52 && j === lip - 1) tint = "#866450";
      return [bone ? [px, -pz, py] : [px, py, pz], tint, light];
    },
    Math.max(1, sections[1][1] / 3),
  );
}

export function mantle(material: Material) {
  const s = new Sculpt();
  for (let n = 0; n < 4; n++) {
    const z = -24 + n * 10,
      w = [14, 17, 17, 15][n],
      h = [10, 12, 12, 11][n];
    scute(
      s,
      [
        [z - 4, 0, 0, 0],
        [z, w * 0.86, h * 0.9, 0],
        [z + 5, w, h, 0],
        [z + 10, w, h, 0],
        [z + 12, w * 1.03, h * 1.02, 0],
        [z + 12.28, w, h, 0],
        [z + 11, w * 0.88, h * 0.87, 0],
        [z + 11, 0, 0, 0],
      ],
      90 + n,
      2.4,
    );
  }
  return shellMesh(s, material);
}

export function leg(material: Material, fore: boolean, side: number) {
  const s = new Sculpt(),
    w = fore ? 8.5 : 9.5;
  s.oval(black, [0, 0, 0], w * 0.83, 16, w * 0.83, 14);
  for (const sign of [-1, 1]) s.oval(plum, [0, sign * 10, 0], w * 0.82, 6, w * 0.82, 14);
  // Long shoulder lames give way to narrower, more mobile plates at the wrist.
  const stops = fore ? [-11, -5.7, -1.2, 2.1, 6.6, 10.7] : [-11, -3.8, 1.3, 7.6, 11];
  for (let i = 1; i < stops.length; i++) {
    const z = stops[i - 1],
      end = stops[i],
      f = i / stops.length;
    const r = w * (0.94 + 0.14 * Math.sin(4 * f) - (fore ? 0.12 : 0) * f);
    scute(
      s,
      [
        [z - 2, r * 0.76, r * 0.76, 0],
        [z - 0.5, r * 0.93, r * 0.93, 0],
        [end - 1.94, r, r, 0],
        [end - 0.26, r * 1.05, r * 1.05, 0],
        [end + 0.1, r * 1.04, r * 1.04, 0],
        [end - 0.08, r * 0.93, r * 0.93, 0],
        [end - 1.2, 0, 0, 0],
      ],
      167 + i + side * 13,
      1.05,
      20,
      0,
      true,
    );
  }
  return shellMesh(s, material);
}

// Clusters on the sides of the heel have fluted walls, a dark opening and streaming kelp.
function fouling(s: Sculpt, side: number, rand: () => number) {
  for (const z of [-8, -4, 0.2]) {
    for (let i = 0; i < 7; i++) {
      const y = rand() * 3.2 - 1.3,
        b = z + rand() * 2.9 - 1.45;
      const x = 11.49 - 0.24 * y * y - 0.43 * Math.max(0, -b - 8),
        size = 0.26 + rand() ** 2 * 0.63;
      s.grid(5, 3, (u, _v, k, j) => {
        const r = size * [1.2, 0.73, 0.47, 0.29][j];
        return [
          [
            side * (x + [-1.4, 0.86 * size, 0.96 * size, 0.56 * size][j]),
            y + r * Math.sin(tau * u),
            b + r * Math.cos(tau * u),
          ],
          j === 3 ? black : j === 0 ? "#57493b" : k % 2 ? "#bea482" : "#928573",
        ];
      });
      if (i % 2) continue;
      const length = 2.3 + rand() * 3.5;
      s.grid(1, 5, (u, v) => [
        [
          side * (x - 1.18 + Math.sin(v * Math.PI * 0.72) * 1.12 + 0.35 * Math.sin(v * 9)),
          y - v * length,
          b + v * 0.78 + 0.35 * Math.sin(v * 6) + u * 0.85 * (1 - v),
        ],
        v < 0.5 ? "#796537" : "#464626",
      ]);
    }
  }
}

export function claw(material: Material, side: number) {
  const s = new Sculpt(),
    tips = new Sculpt(),
    rand = random(515 + side);
  scute(
    s,
    [
      [-15, 0, 0, 0],
      [-13, 9, 4.12, -0.46],
      [-9, 11.8, 4.88, -0.34],
      [-2, 12, 4.86, -0.24],
      [2, 11.6, 4.5, 0],
      [3, 11.9, 4.5, 0],
      [3.22, 11.7, 4.4, 0],
      [2.8, 11, 3.7, 0],
      [2, 0, 0, 0],
    ],
    61,
    1.3,
  );
  fouling(s, side, rand);
  // Pivot the blades four metres ahead of the wrist. The roots stay inside
  // the knuckles even when the tips point down.
  const pivot = 4;
  for (let i = 0; i < 4; i++) {
    const x = side * [-8.23, -2.61, 3.12, 8.74][i],
      end = [11.31, 15.4, 13.64, 10.36][i];
    const radius = [3.03, 3.48, 3.16, 2.63][i],
      root = end * 0.47;
    scute(
      s,
      [
        [-4, 0, 0, 0],
        [-2, radius * 1.14, 4, 0],
        [root * 0.52, radius, 4.57, 0],
        [root - 0.42, radius, 4.3, 0],
        [root, radius * 0.98, 4.14, 0],
        [root - 0.2, radius * 0.86, 3.7, 0],
        [root - 1, 0, 0, 0],
      ],
      41 + i,
      0.79,
      14,
      x,
    );
    const crack = [1, 12, 2, 13][i];
    const sections: Section[] = [
      [root - 3, 0.9, 3.7, 0],
      [root, 0.92, 3.89, -0.15],
      [end * 0.7, 0.83, 3.7, -0.38],
      [end * 0.9, 0.74, 3.2, -1.01],
      [end, 0.66, 2.68, -1.93],
      [end + 0.09, 0.61, 1.63, -3.24],
      [end - 0.83, 0.54, 1.27, -3.96],
      [end - 1, 0, 0, -4.07],
    ];
    tips.grid(14, sections.length - 1, (u, v, k, j) => {
      const [z, w, h, y] = sections[j];
      const cut = k === crack && j >= 2 && j < 6;
      const a = tau * u,
        c = Math.cos(a),
        tip = v * v;
      const chip = cut ? 0.92 : k === 0 || k === 14 || w === 0 ? 0 : rand() * 0.28;
      return [
        [
          x + w * radius * Math.sin(a) - side * tip * (i === 0 ? 1.54 : 0.7),
          y + h * c - chip,
          z - pivot - chip * tip + side * Math.sin(a) * 0.56 * tip * w,
        ],
        cut ? black : j >= 5 ? "#bb9165" : j === 4 ? "#a07957" : j === 3 ? "#564039" : plum,
        0.68 + 0.23 * c + 0.29 * rand(),
      ];
    });
  }
  const heel = shellMesh(s, material),
    blades = shellMesh(tips, material);
  blades.position.z = pivot;
  heel.add(blades);
  return { heel, blades };
}

/** One continuous arched plate, folding back under itself along both saws. */
function bill(s: Sculpt, lower: boolean) {
  const rand = random(lower ? 414 : 513);
  const profile = [
    [0, 1],
    [0.25, 0.98],
    [0.48, 0.9],
    [0.7, 0.76],
    [0.85, 0.57],
    [0.96, 0.29],
    [1, 0.08],
    [0.99, 0],
    [0.94, -0.04],
    [0.87, 0.05],
    [0.79, 0.24],
    [0.6, 0.41],
    [0.36, 0.5],
    [0, 0.54],
  ];
  const rows = 42;
  for (const side of [-1, 1]) {
    const teeth = Array.from({ length: rows + 1 }, (_, j) =>
      j % 3 === 1 ? 1.16 + rand() * 1.6 : rand() * 0.43,
    );
    s.grid(
      profile.length - 1,
      rows,
      (_u, t, i, j) => {
        const [x, y] = profile[i],
          tip = t ** 5,
          root = (1 - t) ** 4;
        const w = (lower ? 11.8 : 12.75) * (1 - 0.18 * t - 0.82 * tip);
        const edge = lower ? -5.6 + 5 * root + 1.5 * tip : 2.48 - 3.85 * root - 5.8 * tip;
        const h = (lower ? -4.6 : 7.6) * (1 - tip);
        const tooth = teeth[j] * Math.max(0, 1 - Math.abs(i - 8) * 0.36) * (1 - root) * (1 - tip);
        const z = -10 + t * (lower ? 31 : 34) - x * x * (2 + tip * 2) * (1 - tip);
        const chip = x * (1 - tip) * (rand() - 0.5) * 0.32;
        return [
          [side * w * x, edge + h * y + (lower ? 1 : -1) * tooth + chip, z + chip],
          i >= 10 ? black : i === 8 || i === 7 ? worn : i === 6 ? "#74503d" : lower ? plum : violet,
          0.68 + rand() * 0.54,
        ];
      },
      2,
    );
  }
}

function socket(face: Sculpt, eyes: Sculpt, side: number) {
  // The brow and cheek close over the margins of a cloudy, recessed cornea.
  face.oval(black, [side * 12.23, 2, -3.8], 0.78, 2.15, 3.2, 14);
  face.oval(plum, [side * 10.51, -0.22, -4.11], 2.65, 4.27, 5.64, 16);
  eyes.grid(22, 6, (u, v) => {
    const a = tau * u,
      r = Math.sin(v * 1.53),
      cloud = 0.18 * Math.sin(5 * a + 11 * v) * r;
    return [
      [
        side * (13.06 + 0.44 * Math.cos(v * 1.53)),
        2 + 0.89 * r * Math.sin(a) - 0.24 * r * Math.cos(a),
        -3.8 + 1.14 * r * Math.cos(a),
      ],
      v > 0.74 ? "#4a4346" : v > 0.46 ? "#948978" : "#c3c0ae",
      1.01 - 0.44 * v + cloud - 0.37 * r * Math.sin(a),
    ];
  });
  face.grid(24, 4, (u, _v, _i, j) => {
    const a = tau * u,
      r = [1, 1.14, 1.33, 1.56, 2.4][j];
    return [
      [
        side * [13.26, 13.54, 13.77, 13.68, 12.51][j],
        2 + r * 0.86 * Math.sin(a) - 0.24 * r * Math.cos(a),
        -3.8 + r * 1.15 * Math.cos(a),
      ],
      [black, "#614c49", plum, black, black][j],
    ];
  });
  // The hood extends down the bridge of the bill, casting a deep shadow.
  const brow = [
    [-14, 10.24, 4.6],
    [-10, 13.21, 3.48],
    [-7.4, 13.55, 2.77],
    [-5.7, 13.88, 2.94],
    [-4.7, 14, 2.98],
    [-3.6, 14.2, 2.82],
    [-2.24, 13.73, 2.22],
    [-1.31, 13.55, 1.56],
    [0.74, 12.44, 1.38],
    [3.1, 10.97, 1.67],
    [6.71, 9.21, 2.63],
  ];
  face.grid(brow.length - 1, 5, (_u, _v, i, j) => {
    const [z, w, h] = brow[i],
      swelling = Math.sin((i / (brow.length - 1)) * Math.PI);
    const [dx, dy] = [
      [-2.9, -0.34],
      [-0.41, -0.09],
      [0, 0.16],
      [-0.17, 0.73],
      [-1.32, 2.01],
      [-5.14, 4.62],
    ][j];
    return [
      [side * (w + dx), h + dy * (0.91 + 0.22 * swelling), z],
      j < 2 ? black : j === 2 ? "#9e7a65" : violet,
      0.68 + ((i * 3 + j) % 7) * 0.07,
    ];
  });
  // The lower eyelid sweeps forward into a split cheek plate. Roll the thin
  // exposed rim down around the jaw hinge and bury both ends in the shell.
  const cheek = [
    [-13, 10.4, 1.9],
    [-10, 13, 1.36],
    [-8, 13.2, 1.71],
    [-6, 13.8, 1.38],
    [-4.7, 13.93, 0.98],
    [-3.4, 13.94, 0.76],
    [-2.2, 13.81, 0.94],
    [-1, 13.46, 1.24],
    [0.54, 13.13, 1.32],
    [1.75, 12.42, 1.18],
    [3.32, 11.44, 1.37],
    [6, 9, 1.98],
  ];
  face.grid(cheek.length - 1, 5, (_u, _v, i, j) => {
    const [z, w, h] = cheek[i];
    const [dx, dy] = [
      [-2.1, 0.14],
      [-0.2, 0],
      [0.04, -0.23],
      [-0.27, -0.88],
      [-1.21, -1.7],
      [-4.7, -2.4],
    ][j];
    const fold = Math.sin((i / (cheek.length - 1)) * Math.PI);
    return [
      [side * (w + dx), h + dy * (1 + fold), z - 1.6 * fold * (j / 5)],
      j === 0 || j === 5 ? black : j === 1 ? "#956d56" : violet,
      0.7 + ((i * 3 + j) % 7) * 0.07,
    ];
  });
}

export function beak(material: Material) {
  const group = new Group(),
    face = new Sculpt(),
    jaw = new Sculpt(),
    eyes = new Sculpt(),
    splinters = new Sculpt(),
    rand = random(813);
  face.oval(black, [0, -0.8, -13], 12.2, 9.3, 14, 24);
  bill(face, false);
  bill(jaw, true);
  // Stop short of both sockets even where the chipped lip flares out.
  for (let i = 0; i < 3; i++) {
    const z = -27 + i * 5.84,
      w = 13.7 - i * 0.35;
    scute(
      face,
      [
        [z - 2, 0, 0, 0],
        [z, w * 0.91, 9, 0],
        [z + 4, w, 10.4, 0],
        [z + 8, w, 10.25, 0.32],
        [z + 9, w * 1.02, 10, 0.23],
        [z + 9.3, w, 9.94, 0.22],
        [z + 8.8, w * 0.89, 9, 0],
        [z + 7, 0, 0, 0],
      ],
      180 + i,
      2.4,
    );
  }
  for (const side of [-1, 1]) {
    socket(face, eyes, side);
    jaw.sweep(
      plum,
      [
        [side * 9, 0, -14, 2.6],
        [side * 11, -1, -7, 2.4],
        [side * 11, -4.5, -1, 1.83],
        [side * 10, -6, 5, 0.82],
        [side * 8, -7, 11, 0.16],
      ],
      10,
    );
  }
  // A bite of shattered pier, with long fresh fibres left at the breaks.
  for (let i = 0; i < 24; i++) {
    const x = (rand() - 0.5) * 13,
      y = -3.9 + rand() * 3.9,
      z = 6 + rand() * 14;
    const dx = (rand() - 0.5) * 6,
      dy = rand() * 3.4 - 1.6;
    const r = 0.41 + rand() * 0.76;
    splinters.sweep(
      i % 3 ? "#e5d6c3" : "#fff3ca",
      [
        [x, y, -9, r],
        [x + dx, y + dy, z - 3, r],
        [x + dx + 0.45, y + dy, z, r * 0.72],
        [x + dx + 0.54, y + dy - 0.29, z + rand() * 4, 0],
      ],
      5,
    );
    for (let j = 0; j < 3; j++) {
      const a = x + dx + rand() - 0.5;
      splinters.sweep(
        "#ffebae",
        [
          [a, y + dy, z - 1, 0.24],
          [a + rand() - 0.5, y + dy + rand() - 0.5, z + rand() * 4, 0],
        ],
        4,
      );
    }
  }
  // Split keel beams sag under the weight of the bite, with the freshly exposed grain below.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (4 + i * 0.87),
        z = 18 + rand() * 5;
      splinters.sweep(
        i % 2 ? "#e4d3bc" : "#ffe1aa",
        [
          [x, 0.12, -7, 1.14],
          [x, -1.7, 6, 0.83],
          [x - side, -3.3, z - 3, 0.86],
          [x - side * 1.6, -4.26, z, 0.52],
          [x - side * 2.7, -5.64, z + 2, 0],
        ],
        5,
      );
    }
  }
  const lens = eyes.mesh(
    new MeshStandardMaterial({
      vertexColors: true,
      side: DoubleSide,
      roughness: 0.49,
    }),
  );
  lens.castShadow = false;
  const pivot = new Group(),
    lower = shellMesh(jaw, material),
    wood = hullWood(splinters, true);
  pivot.position.z = -9;
  lower.position.z = wood.position.z = 9;
  pivot.add(lower, wood);
  group.add(shellMesh(face, material), pivot, lens);
  return {
    group,
    draw(g: Keelpicker, time: number) {
      const t = g.clock,
        eating = g.mood === "eat";
      const bite = eating || g.mood === "bite",
        impact = eating ? 2 : 1.6;
      const snap = bite
        ? smooth(t / 0.9) -
          2.4 * smooth((t - impact + 0.28) / 0.28) +
          1.4 * smooth((t - impact - 0.3) / 0.95)
        : 0;
      lens.visible = g.mood !== "dead";
      pivot.rotation.x = g.lying ? -0.073 : 0.014 * Math.sin(time * 1.9) + snap * 0.117;
      wood.scale.z = eating
        ? 0.96 + 0.29 * smooth((t - 1.7) / 0.36) - 0.29 * smooth((t - 2.2) / 1.8)
        : 0.96;
    },
  };
}
