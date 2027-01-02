import {
  CanvasTexture,
  DoubleSide,
  Group,
  type Material,
  MeshBasicMaterial,
  RepeatWrapping,
} from "three";
import { random } from "../../sim/boxes";
import { smooth } from "../../sim/giant";
import type { Keelpicker } from "../../sim/keelpicker";
import { T } from "../../sim/tuning";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const hide = "#91a3a4",
  black = "#17141a",
  worn = "#ffe3b4",
  plum = "#59656b";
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
  skin.bumpScale = 0.46;
  skin.color.setScalar(2.6);
  skin.roughness = 0.39;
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
      let tint = c < -0.25 ? plum : hide;
      if (j > lip) tint = black;
      else if (j === lip) tint = cut > 0.57 ? "#ffe9c3" : "#ddbe98";
      else if (cut > 0.52 && j === lip - 1) tint = "#866450";
      return [bone ? [px, -pz, py] : [px, py, pz], tint, light];
    },
    Math.max(1, sections[1][1] / 3),
  );
}

export function shoulders(material: Material) {
  const s = new Sculpt();
  // The scapulae sit either side of the wheel. The high ridges are outside
  // the strip of back that carries hunters after the fall.
  for (const side of [-1, 1]) {
    const x = side * 21;
    s.oval(plum, [x, 2, 6], 11, 12, 15, 16);
    // The rear edge cups the wheel, leaving a channel for its tread.
    s.sweep(
      plum,
      [
        [side * 14, -6, -19, 3],
        [side * 17, 4, -12, 6],
        [x, 9, 0, 9],
        [x, 4, 12, 8],
        [side * 15, -2, 18, 3],
      ],
      14,
    );
    for (let i = 0; i < 3; i++) {
      const z = 5 + i * 6,
        top = 23 - i * 4;
      const rows = [
        [-4, 0, 0, x, z],
        [0, 10, 8, x, z],
        [7, 12, 8, x, z - 1],
        [top - 5, 10, 7, x + side * 2, z - 3],
        [top, 6, 4, x + side * 2, z - 8],
        [top + 1, 0, 0, x + side * 2, z - 13],
      ];
      // Each plate catches the light along its worn leading edge.
      s.sweep(
        worn,
        [
          [x - side * 9, 8, z + 1, 0],
          [x - side * 6, 10, z + 5.25, 0.5],
          [x, 11, z + 5.62, 0.7],
          [x + side * 7.5, 9, z + 5, 0.53],
          [x + side * 11, 5, z + 2, 0],
        ],
        7,
      );
      s.grid(24, rows.length - 1, (u, _v, k, j) => {
        const [y, w, h, cx, cz] = rows[j],
          a = u * tau;
        const flute = 1 + 0.065 * Math.cos(a * 6 + i);
        const height = y + (w > 0 ? 0.72 * Math.sin(a * 4 + i) : 0);
        return [
          [
            side * Math.max(height > 13 ? 17.7 : 0, side * (cx + w * Math.sin(a) * flute)),
            height,
            cz + h * Math.cos(a) * flute,
          ],
          [black, plum, hide, "#bbbeae", worn, plum][j],
          k % 3 === 0 ? 0.73 : 1,
        ];
      });
    }
  }
  return shellMesh(s, material);
}

export function mantle(material: Material) {
  const s = new Sculpt();
  for (let n = 0; n < 4; n++) {
    const z = -20 + n * 9.8,
      w = [15, 17, 17, 15][n];
    scute(
      s,
      [
        [z - 3, 0, 0, 0],
        [z, w * 0.86, 10, 0],
        [z + 4, w, 11.4, 0],
        [z + 9, w, 12, 0],
        [z + 11, w, 12, 0],
        [z + 11.4, w, 11.7, 0],
        [z + 10, w * 0.84, 9, 0],
        [z + 10, 0, 0, 0],
      ],
      90 + n,
      1.35,
    );
  }
  // The end bands slide under their neighbours as the belly curls
  // inward. Keep the standing surface flat until the roll starts.
  const back = shellMesh(s, material);
  const folded = back.geometry.attributes.position.clone();
  for (let i = 0; i < folded.count; i++) {
    const z = folded.getZ(i);
    const section = Math.sqrt(Math.max(0, 1 - (z / 23) ** 2));
    folded.setXYZ(i, folded.getX(i) * 0.67 * section, folded.getY(i) * 1.24 * section, z * 0.72);
  }
  back.geometry.morphAttributes.position = [folded];
  back.updateMorphTargets();
  return back;
}

export function leg(material: Material, fore: boolean, side: number) {
  const s = new Sculpt(),
    w = fore ? 8.5 : 9.5;
  s.oval(black, [0, 0, 0], w * 0.83, 16, w * 0.83, 14);
  for (const sign of [-1, 1]) s.oval(plum, [0, sign * 10, 0], w * 0.82, 6, w * 0.82, 14);
  // Long shoulder lames give way to narrower, more mobile plates at the wrist.
  const stops = fore ? [-11, -3.2, 2.1, 6.6, 10.7] : [-11, -1.8, 5.2, 11];
  for (let i = 1; i < stops.length; i++) {
    const z = stops[i - 1],
      end = stops[i],
      f = i / stops.length;
    const r = w * (1.05 + 0.11 * Math.sin(5 * f) - (fore ? 0.29 : 0.16) * f);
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
      const length = 2.3 + rand() * 3;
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
      end = [13.5, 16.4, 15.8, 12.8][i];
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
      [end * 0.7, 0.77, 3.35, 0.44],
      [end * 0.9, 0.58, 2.58, -0.48],
      [end, 0.39, 1.75, -1.93],
      [end + 0.09, 0.26, 1.05, -3.24],
      [end - 0.83, 0.15, 0.52, -4.18],
      [end - 1, 0, 0, -4.95],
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
        cut ? black : j >= 4 ? worn : j === 3 ? "#eed1a5" : j === 2 ? "#c59b7b" : plum,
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

// Cross sections from the nape to the tip. A flat cutting edge on the upper
// jaw meets a deep, broad lower jaw, with clearance for the hooked tip.
function jawbone(s: Sculpt, rows: Section[], lower = false) {
  s.grid(32, rows.length - 1, (u, _v, _i, j) => {
    const [z, w, h, y] = rows[j],
      a = u * tau,
      c = Math.cos(a),
      b = Math.sin(a);
    const top = lower ? -c : c;
    const horn = z >= (lower ? 10 : 13);
    const edge = top >= -0.01 && top < 0.21;
    let color = lower ? "#b89c83" : hide;
    if (horn) color = "#bfad90";
    if (edge) color = worn;
    if (top < -0.01) color = "#59282d";
    if (z > 20) color = "#243f56";
    return [
      [
        w * Math.sign(b) * Math.abs(b) ** 0.78,
        y + h * (top > 0 ? top ** 0.76 : top * 0.08) * (lower ? -1 : 1),
        z,
      ],
      color,
      0.96 + 0.13 * Math.sin(13 * a + j * 0.36),
    ];
  });
}

// The eyelids and iris share an oblique plane so the eyes are visible
// looking into the beak as well as running alongside it.
function eye(face: Sculpt, eyes: Sculpt, side: number) {
  function socket(x: number, y: number, d: number): Point {
    return [
      side * (11.35 - 0.62 * x + 0.785 * d),
      4.25 + 0.79 * y - 0.27 * x,
      9 + 0.785 * x + 0.62 * d,
    ];
  }
  face.grid(24, 5, (u, _v, _i, j) => {
    const a = tau * u,
      r = [0, 1, 1.08, 1.29, 1.46, 2][j];
    return [
      socket(2.31 * r * Math.cos(a), 1.35 * r * Math.sin(a), [0, 0.21, 0.56, 0.58, 0.41, -1.7][j]),
      [black, black, black, worn, hide, plum][j],
    ];
  });
  eyes.grid(32, 7, (u, _v, _i, j) => {
    const a = tau * u,
      w = [0, 0.37, 0.48, 1, 1.34, 1.69, 1.79, 2.4][j],
      h = [0, 1, 1.1, 1.22, 1.3, 1.3, 1.28, 1.35][j];
    return [
      socket(w * Math.cos(a), h * Math.sin(a), 1.05 - 0.11 * j),
      [black, black, "#efffe6", "#a4e7d4", "#60bdb8", "#357877", "#152228", black][j],
      0.71 - 0.32 * Math.sin(a) + 0.11 * Math.cos(12 * a),
    ];
  });
  eyes.oval("#ffffff", socket(0.44, 0.67, 1), 0.23, 0.23, 0.23);
  // High breathing slits and worn ridges above the cutting edge.
  face.sweep(
    worn,
    [
      [side * 2.7, 6, 16, 0.5],
      [side * 4.2, 5.9, 18, 1.3],
      [side * 4.9, 4.7, 20.2, 1.24],
      [side * 5, 2.4, 22, 0],
    ],
    9,
  );
  face.oval(black, [side * 4.63, 5.75, 20.36], 0.92, 0.79, 1.4, 12);
  face.sweep(
    worn,
    [
      [side * 13, 8, -9, 0],
      [side * 14.15, 7.65, 1, 0.62],
      [side * 13.4, 6.6, 7.3, 0.57],
      [side * 11, 5.3, 12, 0.45],
      [side * 7.8, 4.8, 16, 0],
    ],
    8,
  );
}

export function beak(material: Material) {
  const group = new Group(),
    face = new Sculpt(),
    jaw = new Sculpt(),
    eyes = new Sculpt(),
    throat = new Sculpt();
  jawbone(face, [
    [-25, 0, 0, -1],
    [-21, 12, 10, -1],
    [-14, 13, 11, -1],
    [-6, 13, 11, -1],
    [1, 12, 11, -1],
    [7, 10.5, 10, -0.5],
    [13, 9, 8, 0.1],
    [18, 8, 7, 0.4],
    [21, 6.6, 6, 0.1],
    [23, 5.1, 5.8, -1],
    [24.6, 3.8, 5.4, -3.6],
    [25, 2, 3.4, -6],
    [23.6, 0, 0, -8.6],
  ]);
  jawbone(
    jaw,
    [
      [-23, 0, 0, -1],
      [-17, 11, 7, -1],
      [-9, 12.5, 9, -1],
      [1, 12, 8.8, -1.7],
      [10, 10, 7.6, -2],
      [17, 8, 5.85, -2],
      [20, 5, 4, -1],
      [21.5, 0, 0, -0.8],
    ],
    true,
  );
  for (const side of [-1, 1]) {
    face.oval(plum, [side * 9.5, 0, -6], 4.6, 7.8, 13, 16);
    face.sweep(
      hide,
      [
        [side * 9, 6, -17, 0],
        [side * 10, 7.9, -9, 3.85],
        [side * 10.4, 7.85, 1, 3.72],
        [side * 10.8, 8.12, 7, 3.08],
        [side * 9, 6.3, 13, 2.3],
        [side * 5, 5, 18, 0],
      ],
      12,
    );
    face.sweep(
      plum,
      [
        [side * 11, -2, -14, 2],
        [side * 12, 0, -4, 2.6],
        [side * 11, 1, 7, 1.8],
        [side * 8, 2, 14, 0],
      ],
      10,
    );
    eye(face, eyes, side);
    for (let i = 0; i < 4; i++) {
      const z = -17 + 4 * i;
      face.sweep(
        i % 2 ? hide : "#b2b6a4",
        [
          [side * 8, 6, z + 5, 3],
          [side * 12, 4, z + 3, 2.3],
          [side * 13.36, 1, z, 1.65],
          [side * 14, -2, z - 3, 0],
        ],
        9,
      );
    }
    // Opposed cutting ridges shred the softer wood behind the hook.
    for (let i = 0; i < 9; i++) {
      const z = 1 + 2 * i,
        x = side * (11.1 - 0.21 * z);
      face.sweep(
        worn,
        [
          [x, -0.55 + z * 0.066, z, 0.98],
          [x, -1.55 + z * 0.056 - (i % 3) * 0.35, z - 0.55, 0],
        ],
        6,
      );
    }
    // The folded corner of the mouth extends behind the tongue as the
    // lower jaw drops. Its top edge remains buried in the cheek.
    jaw.grid(8, 4, (u, v) => [
      [
        side * (9.4 - 3.1 * u + 0.58 * Math.sin(5 * Math.PI * u)),
        -3 + v * (4.4 + 3.45 * u),
        -3 + 16 * u,
      ],
      v === 0 || v === 1 ? "#48222c" : "#984238",
      0.76 + 0.22 * Math.cos(21 * u),
    ]);
    jaw.sweep(
      worn,
      [
        [side * 9, -3, -12, 0],
        [side * 12, -3, -5, 0.9],
        [side * 11.7, -3.12, 2, 0.81],
        [side * 9.5, -3.8, 11, 0.48],
        [side * 7, -3.1, 17, 0],
      ],
      8,
    );
  }
  jaw.oval("#9c4740", [0, -2.36, 5], 7, 1.3, 12, 16);
  for (let i = 0; i < 4; i++) {
    const z = -19 + i * 5.7;
    face.oval(i % 2 ? hide : "#bec4b5", [0, 9 - i * 0.21, z], 8 - i, 2.4, 6, 12);
  }
  throat.grid(28, 6, (u, v) => {
    const a = tau * u;
    return [
      [8.2 * v * Math.cos(a), -1 + 3.1 * v * Math.sin(a), 10 - 6 * v * v],
      v < 0.3 ? "#ffefd2" : v < 0.55 ? "#ffae43" : v < 0.8 ? "#be4213" : "#421918",
      1 + 0.18 * Math.cos(11 * a),
    ];
  });
  const lens = eyes.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
  const fire = throat.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
  lens.castShadow = fire.castShadow = false;
  const upper = new Group(),
    lower = new Group();
  upper.add(shellMesh(face, material), lens);
  lower.add(shellMesh(jaw, material));
  for (const hinge of [upper, lower]) {
    hinge.position.z = -3;
    for (const part of hinge.children) part.position.z = 3;
  }
  group.add(upper, lower, fire);
  return {
    group,
    draw(g: Keelpicker, time: number) {
      const t = g.clock,
        impact = g.mood === "eat" ? 2 : 1.6;
      const bite = g.mood === "bite" || g.mood === "eat";
      const k = T.keelpicker,
        release = k.warn + 2 * (k.pull + k.breath);
      const open = bite
        ? smooth(t / 0.9) * (1 - smooth((t - impact + 0.28) / 0.28))
        : g.mood === "brace"
          ? smooth(t / 0.7) * (1 - smooth((t - release + 1) / 1))
          : 0;
      lens.visible = !g.lying;
      upper.rotation.x = -0.084 * open;
      lower.rotation.x = g.lying ? 0 : 0.035 + 0.017 * Math.sin(time * 1.9) + open * 0.154;
      fire.visible = !g.lying;
      fire.scale.y = 0.5 + open * 0.92;
      fire.position.y = -0.81 + 0.36 * open;
      fire.material.color.setScalar(0.46 + open * 0.82);
    },
  };
}
