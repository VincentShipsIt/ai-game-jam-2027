/**
 * The grown stone, bone and roots of the salt shaft. Whatever is solid in the rules is drawn
 * inside its box, and everything else keeps behind the walls, so that no drawn shape stands
 * where a hunter or the lens can be.
 */
import { Vector3 } from "three";
import { random } from "../../sim/boxes";
import { BUD, MOUTH, OUTLET, type Place, ROOM, type Shaft } from "../../sim/shaft";
import { type Point, Sculpt, tau } from "./sculpt";

const { half: W, front: F, back: B, floor: G, roof: R } = ROOM;
const MID = (F + B) / 2;
const DEEP = (F - B) / 2;
/** How far the skin lies outside the walls of the rules. */
export const SKIN = 5;
export const GATE = (OUTLET.low + OUTLET.high) / 2;
/** Where the gold light comes from. */
export const GOLD_AT = new Vector3(BUD.x, BUD.y + 8, BUD.z - 2);
/** How far drawn stone may reach out of its box. */
export const SLACK = 0.6;

/** A point on the rounded wall around the room. `a` goes around, `out` pushes outward. */
export function around(a: number, y: number, out: number): Point {
  const s = Math.sin(a);
  const c = Math.cos(a);
  const k = 1 / (Math.abs(s) ** 16 + Math.abs(c) ** 16) ** (1 / 16);
  const dome = Math.min(1, Math.max(0, (y - (R + 2)) / 20));
  const shrink = Math.sqrt(Math.max(0, 1 - dome * dome));
  return [s * k * (W + out) * shrink, y, MID + c * k * (DEEP + out) * shrink];
}

const BONE = "#a8988a";
const BARK = "#4a3434";
type Limb = [number, number, number, number];
export const wave = (x: number, y: number) =>
  Math.sin(x * 1.7 + y * 0.9) * 0.5 +
  Math.sin(x * 0.63 - y * 1.31 + 1) * 0.35 +
  Math.sin(x * 3.1 + y * 2.3) * 0.15;

/** Whether a point near the front or back wall lies in an opening. */
const inDoor = (x: number, y: number, z: number, pad: number) =>
  (z > F - 3 && Math.abs(x) < MOUTH.half + pad && y < MOUTH.top + pad) ||
  (z < B + 3 && Math.hypot(x, y - GATE) < 12 + pad);

function ledge(s: Sculpt, p: Place, rand: () => number) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  const hx = (p.x1 - p.x0) / 2;
  const hz = (p.z1 - p.z0) / 2;
  const wx = p.x0 <= -W ? -1 : p.x1 >= W ? 1 : 0;
  const n = 64;
  const seed = cx * 0.37 + cz * 0.11;
  // The outline keeps close to the box of the rules, with worn corners and a wavy lip.
  const edge = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * tau;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    const k = 1 / (Math.abs(sx) ** 8 + Math.abs(sz) ** 8) ** (1 / 8);
    const wob = wave(a * 3 + seed, seed) * 0.3;
    return { x: sx * k * (hx + wob), z: sz * k * (hz + wob), a };
  });
  // Into the wall it grows from.
  const reach = (x: number) =>
    wx && (x - cx) * wx > 0 ? x + wx * (((x - cx) * wx) / hx) ** 4 * (SKIN + 3) : x;

  if (p.stuff === "root") {
    for (let i = 0; i < 7; i++) {
      const path: Limb[] = [];
      const lane = (i / 6) * 2 - 1;
      for (let j = 0; j <= 18; j++) {
        const t = j / 18;
        const x = p.x0 - 0.4 + (p.x1 - p.x0 + 0.8) * t;
        const tw = Math.sin(t * 7 + i * 1.9);
        const r = 0.7 + 0.08 * tw;
        path.push([x, p.top - r - 0.05, cz + lane * (hz - 0.8) + tw * 0.3, r]);
      }
      s.sweep(["#6a5046", "#54403c", "#7a5e50"][i % 3], path, 7);
    }
    return;
  }
  if (p.stuff === "rib") {
    // A knuckle of fused bone.
    const rows = 12;
    s.grid(n, rows + 2, (_u, _v, i, j) => {
      const e = edge[i % n];
      const t = Math.min(1, j / rows);
      const y = G - 1 + t * (p.thick + 1);
      const flute = 0.96 + 0.04 * Math.sin(e.a * 9 + t * 3) - 0.04 * Math.sin(t * Math.PI);
      const k = j <= rows ? (j === rows ? 0.97 : flute) : j === rows + 1 ? 0.6 : 0;
      return [
        [reach(cx + e.x * k), y, cz + e.z * k],
        j >= rows ? "#8f8a92" : t < 0.3 ? "#5d5866" : "#9c918c",
        0.75 + 0.3 * Math.sin(e.a * 9 + t * 3),
      ];
    });
    return;
  }
  // A shelf like a bracket fungus: flat on top, swelling under the lip, gilled underneath.
  const T = p.thick;
  const rings: [number, number, number, string][] = [
    [T + 0.4, 0, 0.5, "#2a2a38"],
    [T + 0.3, 0.45, 0.4, "#33333f"],
    [T, 0.75, 0.2, "#3e3d4c"],
    [T * 0.8, 0.92, 0.05, "#4c4a5a"],
    [T * 0.55, 1, 0, "#6a6778"],
    [0.45, 1.01, 0, "#a9a8b4"],
    [0, 0.985, 0, "#9c9caa"],
    [0, 0.7, 0, "#84849a"],
    [0, 0.35, 0, "#7c7c90"],
    [0, 0, 0, "#7c7c90"],
  ];
  s.grid(n, rings.length - 1, (_u, _v, i, j) => {
    const e = edge[i % n];
    const [drop, k, pull, tone] = rings[j];
    const gill = Math.sin(e.a * 16 + seed);
    let x = cx + e.x * k;
    if (wx) x += (wx * W - x) * pull;
    const y = p.top - drop + (j < 4 ? Math.abs(gill) * 0.35 : 0);
    return [[reach(x), y, cz + e.z * k], tone, 0.8 + 0.2 * gill];
  });
  // Short teeth of salt under the lip.
  for (let i = 0; i < n; i += 2) {
    const e = edge[i];
    if (rand() < 0.55 || (wx && e.x * wx > hx * 0.5)) continue;
    const x = cx + e.x * 0.93;
    const z = cz + e.z * 0.93;
    const r = 0.2 + rand() * 0.2;
    s.sweep(
      "#c8cede",
      [
        [x, p.top - 0.9, z, r],
        [x, p.top - 1.6, z, r * 0.7],
        [x, p.top - T - rand() * 0.5, z, 0],
      ],
      5,
    );
  }
  if (wx)
    // Behind the wall the shelf is rooted deep.
    for (let i = -1; i <= 1; i++)
      bone(
        s,
        [wx * (W + 1.2), p.top - 1, cz + i * hz * 0.6],
        [wx * (W + 2), p.top - 6, cz + i * hz * 0.5],
        [wx * (W + SKIN + 1), p.top - 12, cz + i * hz * 0.3],
        1.1,
        1.6,
        "#4c4a5a",
      );
}

/** A curved bone from `a` through `b` to `c`. */
function bone(
  s: Sculpt,
  a: Point,
  b: Point,
  c: Point,
  r0: number,
  r1: number,
  tone = BONE,
  flat = 1,
) {
  const N = 16;
  const pts: Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = 1 - t;
    pts.push(
      new Vector3(
        ...([0, 1, 2].map((k) => u * u * a[k] + 2 * u * t * b[k] + t * t * c[k]) as Point),
      ),
    );
  }
  const side = new Vector3();
  const up = new Vector3();
  const dir = new Vector3();
  const ref = new Vector3(0.3, 0.1, 1).normalize();
  s.grid(8, N, (u, v, _i, j) => {
    dir.subVectors(pts[Math.min(N, j + 1)], pts[Math.max(0, j - 1)]).normalize();
    side.crossVectors(dir, ref).normalize();
    up.crossVectors(side, dir);
    const r = (r0 + (r1 - r0) * v) * (1 + 0.1 * Math.sin(v * 23 + a[2]));
    const ang = u * tau;
    const q = pts[j]
      .clone()
      .addScaledVector(side, Math.cos(ang) * r)
      .addScaledVector(up, Math.sin(ang) * r * flat);
    return [q.toArray() as Point, tone, 0.7 + 0.35 * Math.sin(ang) + 0.1 * Math.sin(v * 40)];
  });
}

/** A rib that runs up a wall behind the open room and arches over above its roof. */
function rib(s: Sculpt, a0: number, bend: number, r: number, tone: string, top: number) {
  const N = 26;
  s.grid(8, N, (u, t) => {
    const thick = r * (1 - t * 0.7) * (1 + 0.15 * Math.sin(t * 17 + a0 * 9));
    const y = G - 3 + t * (top - G);
    const a = a0 + bend * (t * t * 1.5 - t * 0.5) + 0.04 * Math.sin(t * 6 + a0);
    const out = thick * 0.6 + 0.3 + 3 * Math.sin(t * Math.PI * 1.3) ** 2;
    const [x, , z] = around(a, y, out);
    const [x2, , z2] = around(a + 0.01, y, out);
    const l = Math.hypot(x2 - x, z2 - z) || 1;
    const tx = (x2 - x) / l;
    const tz = (z2 - z) / l;
    const ang = u * tau;
    const w = Math.cos(ang) * thick * 1.6;
    const d = Math.sin(ang) * thick * 0.55;
    return [
      [x + tx * w - tz * d, y, z + tz * w + tx * d],
      tone,
      0.65 + 0.4 * Math.abs(Math.sin(ang)) + 0.08 * Math.sin(t * 50),
    ];
  });
}

export function grow(shaft: Shaft) {
  const s = new Sculpt();
  const rand = random(12);
  s.grid(24, 36, (u, v) => {
    const x = (u * 2 - 1) * (W + SKIN + 2);
    const z = F + SKIN + 2 - v * (DEEP * 2 + SKIN * 2 + 4);
    const edge = Math.max(Math.abs(x) - W - 1, Math.abs(z - MID) - DEEP - 1, 0);
    const open = z > F && Math.abs(x) < MOUTH.half + 2;
    return [
      [x, G + (open ? 0 : edge * 0.7), z],
      wave(x * 0.3, z * 0.3) > 0.1 ? "#8a8fa4" : "#6c7088",
      1,
    ];
  });
  for (const p of shaft.places) if (p.stuff !== "floor" && p.stuff !== "salt") ledge(s, p, rand);

  // Great ribs climb the walls and arch over the roof.
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * tau + (rand() - 0.5) * 0.08;
    const [x, , z] = around(a, G + 10, 2);
    const r = 2.2 + rand() * 1;
    const bend = (i % 2 ? 1 : -1) * (0.2 + rand() * 0.3);
    if (Math.abs(x) < 16 && Math.abs(z - MID) > DEEP - 4) continue;
    rib(s, a, bend, r, i % 2 ? BONE : "#978a84", R + 20);
  }
  // Roots wander over the walls.
  for (let i = 0; i < 22; i++) {
    const a0 = rand() * tau;
    const y0 = G + 30 + rand() * 60;
    const len = 18 + rand() * 30;
    const drift = (rand() - 0.5) * 0.5;
    const path: Limb[] = [];
    const thick = 0.6 + rand() * 0.8;
    for (let j = 0; j <= 14; j++) {
      const t = j / 14;
      const [x, y, z] = around(
        a0 + Math.sin(t * 6 + i) * 0.05 + t * drift,
        y0 - t * len,
        2.6 + Math.sin(t * 8 + i) * 0.8,
      );
      if (inDoor(x, y, z, 5)) break;
      path.push([x, y, z, thick * (1 - t * 0.95)]);
    }
    if (path.length > 4) s.sweep(i % 2 ? BARK : "#3c2c34", path, 6);
  }
  // Salt in clusters on the walls and under the roof.
  for (let i = 0; i < 30; i++) {
    const a = rand() * tau;
    const y = G + 8 + rand() * (R - G - 8);
    const [x, , z] = around(a, y, 3);
    if (inDoor(x, y, z, 6)) continue;
    for (let k = 0; k < 4; k++) {
      const l = 1.5 + rand() * 4;
      const r = 0.4 + rand() * 0.6;
      const [ox, , oz] = around(a + (rand() - 0.5) * 0.06, y, 2.4 + rand());
      s.sweep(
        k % 2 ? "#aeb6c6" : "#cdd3df",
        [
          [ox, y + 1.5, oz, r * 1.2],
          [ox, y - l * 0.3, oz, r * 0.8],
          [ox, y - l, oz, 0],
        ],
        5,
      );
    }
  }
  for (let i = 0; i < 30; i++) {
    const x = (rand() - 0.5) * W * 1.8;
    const z = MID + (rand() - 0.5) * DEEP * 1.8;
    const l = 3 + rand() * 7;
    const r = 1 + rand() * 1.5;
    s.sweep(
      "#b9c0cf",
      [
        [x, R + 22, z, r * 1.8],
        [x, R + 10, z, r],
        [x + 0.3, R + 10 - l, z, 0],
      ],
      6,
    );
  }
  // Knots to hook.
  for (const k of shaft.solids) {
    if (k.stuff !== "knot") continue;
    const { x, y, z } = k.box.pos;
    const ox = Math.abs(x) > W - 3 ? Math.sign(x) : 0;
    const oz = ox ? 0 : z > MID ? 1 : -1;
    s.oval("#6b4c40", [x, y, z], 1.7, 1.7, 1.7, 8);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7;
      const wallX = ox ? ox * (W + 1.5) : x;
      const wallZ = oz ? z + oz * 3 : z;
      bone(
        s,
        [
          wallX + ox * 4 + oz * Math.cos(a) * 7,
          y + Math.sin(a) * 8,
          wallZ + oz * 4 + ox * Math.cos(a) * 7,
        ],
        [wallX + ox * 0.5, y + Math.sin(a) * 2, wallZ + oz * 0.5],
        [x + ox * 1.2, y, z + oz * 1.2],
        0.9,
        0.6,
        BARK,
      );
    }
  }
  // Each hanging pillar grows from a thin root that comes straight down from the roof.
  for (const p of shaft.pillars) {
    const { x, y, z } = p.home;
    s.oval("#aab2c2", [x, y + 0.4, z], 1.3, 0.7, 1.3, 8);
    const over = shaft.under(x, z, R, 0);
    const top = over && over.top > y ? over.min.y + 0.5 : R + 14;
    s.sweep(
      BARK,
      [
        [x, y + 0.6, z, 0.35],
        [x + 0.3, (y + top) / 2, z, 0.3],
        [x, top, z, 0.5],
      ],
      5,
    );
  }
  // Thin roots hold the bud from above.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * tau;
    s.sweep(
      i % 2 ? "#6a4a40" : BARK,
      [
        [BUD.x, BUD.y + 2.4, BUD.z, 0.25],
        [BUD.x + Math.sin(a) * 0.8, BUD.y + 8, BUD.z + Math.cos(a) * 0.8, 0.25],
        [BUD.x + Math.sin(a) * 2, R, BUD.z + Math.cos(a) * 2, 0.35],
        [BUD.x + Math.sin(a) * 10, R + 16, BUD.z + Math.cos(a) * 10, 1.2],
      ],
      5,
    );
  }
  const lip = (z: number, cy: number, rx: number, ry: number, from: number, to: number) => {
    const path: Limb[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = from + ((to - from) * i) / 28;
      path.push([
        Math.sin(a) * rx,
        cy + Math.cos(a) * ry,
        z + Math.sin(i * 1.3) * 0.4,
        2 + Math.sin(i * 2.1) * 0.4,
      ]);
    }
    s.sweep("#6e4048", path, 8);
  };
  lip(F + 3, G + 6, MOUTH.half + 3, MOUTH.top - G - 3, -1.9, 1.9);
  lip(B - 3, GATE, OUTLET.half + 3.5, 11.5, 0, tau);
  return s;
}
