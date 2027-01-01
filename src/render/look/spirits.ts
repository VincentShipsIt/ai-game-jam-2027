import { Group, type Mesh, Vector3 } from "three";
import { joint } from "../../sim/boxes";
import type { Spirit } from "../../sim/inside";
import { T } from "../../sim/tuning";
import { UP } from "../shapes";
import { paint, Sculpt, tau } from "./sculpt";
import { reflect } from "./tide";

const bark = "#49393b",
  grain = "#987660",
  pearl = "#fff0d6",
  gold = "#ffce80";
const a = new Vector3(),
  b = new Vector3(),
  mid = new Vector3(),
  pole = new Vector3(),
  axis = new Vector3();

function body() {
  const s = new Sculpt();
  s.sweep(
    bark,
    [
      [0, -0.08, 0, 0.19],
      [0, 0.12, -0.06, 0.15],
      [0, 0.31, -0.13, 0.124],
      [0, 0.59, -0.094, 0.18],
      [0, 0.79, 0, 0.25],
      [0, 0.92, 0.035, 0.15],
      [0, 1.12, 0.15, 0.096],
      [0, 1.27, 0.23, 0.09],
    ],
    10,
  );
  for (let i = 0; i < 7; i++) {
    const t = (i * tau) / 7;
    s.sweep(
      i % 2 ? "#72534b" : "#564342",
      [
        [0.18 * Math.sin(t), 0, 0.15 * Math.cos(t), 0.047],
        [0.12 * Math.sin(t + 1), 0.31, -0.11 + 0.12 * Math.cos(t + 1), 0.064],
        [0.21 * Math.sin(t + 2), 0.73, 0.19 * Math.cos(t + 2), 0.074],
        [0.14 * Math.sin(t + 2.6), 0.98, 0.08 + 0.12 * Math.cos(t + 2.6), 0.013],
      ],
      5,
    );
  }
  for (const side of [-1, 1]) {
    s.sweep(bark, [
      [0, 0.71, 0, 0.17],
      [side * 0.31, 0.81, -0.02, 0.134],
      [side * 0.47, 0.88, -0.14, 0.083],
      [side * 0.6, 1, -0.37, 0],
    ]);
    s.sweep(
      grain,
      [
        [0, 0.44, 0.037, 0.026],
        [side * 0.19, 0.68, 0.132, 0.029],
        [side * 0.38, 0.86, 0.036, 0.014],
        [side * 0.53, 0.96, -0.24, 0],
      ],
      4,
    );
  }
  return s;
}

function head(singer: boolean) {
  const s = new Sculpt();
  s.oval(bark, [0, 0, 0], 0.17, 0.205, 0.165);
  for (let i = -2; i <= 2; i++) {
    const k = Math.abs(i);
    s.sweep(
      i % 2 ? "#775646" : bark,
      [
        [i * 0.041, 0.016, 0, 0.074],
        [i * 0.075, 0.21, -0.19, 0.078],
        [i * 0.122, 0.37 - 0.061 * k, -0.33, 0.055],
        [i * 0.147, 0.43 - 0.12 * k, -0.59, 0.036],
        [i * 0.16, 0.58 - 0.15 * k, -0.81 + 0.1 * k, 0],
      ],
      5,
    );
  }
  // A fluted, beak-like valve with a thin gilt lip.
  s.grid(12, 9, (u, v) => {
    const w = u * 2 - 1;
    const r = (0.015 + 0.197 * Math.sin(Math.PI * v) ** 0.66) * (0.76 + 0.41 * v);
    return [
      [
        w * r,
        0.294 - 0.66 * (1 - v),
        0.32 - 0.23 * v * v - 0.109 * w * w + 0.012 * Math.cos(w * 14),
      ],
      Math.abs(w) > 0.92 || v > 0.98 ? gold : pearl,
      1 - 0.36 * w * w,
    ];
  });
  if (singer)
    for (const d of [-1, 1])
      s.sweep(gold, [
        [0.13 * d, 0.04, 0.06, 0.044],
        [0.21 * d, 0.37, 0.14, 0.037],
        [0.19 * d, 0.65, 0.023, 0],
      ]);
  return s;
}

function skirt() {
  const s = new Sculpt();
  for (let row = 0; row < 3; row++) {
    const n = 10 - row;
    for (let i = 0; i < n; i++) {
      const angle = ((i + 0.45 * row) * tau) / n;
      const length = (1 - 0.225 * row) * (0.85 - 0.19 * Math.cos(angle));
      s.grid(5, 5, (u, v) => {
        const w = u * 2 - 1;
        const t = angle + w * 0.46 * Math.sin(Math.PI * v) ** 0.63 + 0.29 * v;
        const r =
          0.172 + length * (0.58 * v + 0.17 * Math.sin(v * Math.PI)) + 0.063 * row - 0.065 * w * w;
        const bronze = row === 2 && i % 2 === 0;
        return [
          [
            Math.sin(t) * r,
            0.16 + 0.034 * row - length * (0.79 * v + 0.055 * w * w) + 0.035 * Math.sin(t * 5),
            Math.cos(t) * r - v * 0.14,
          ],
          bronze
            ? u === 0 || u === 1 || v === 1
              ? gold
              : "#41877d"
            : u === 0 || u === 1
              ? "#c4a684"
              : pearl,
          0.53 + 0.22 * row + 0.24 * v - 0.13 * w * w,
        ];
      });
    }
  }
  return s;
}
function shoulder() {
  const s = new Sculpt();
  for (let i = 0; i < 2; i++)
    s.grid(14, 7, (u, v) => {
      const a = (u - 0.5) * 4.3,
        r = 0.49 * Math.sin(0.07 + v * 1.55) * (1 - 0.14 * i);
      return [
        [
          r * Math.cos(a) - 0.24,
          0.38 * Math.cos(v * 1.85) - 0.17 * i - 0.105 * Math.cos(4 * a) * v ** 4,
          r * Math.sin(a),
        ],
        v > 0.84 || u === 0 || u === 1 ? gold : "#479c91",
        0.84 + 0.24 * Math.cos(a * 4),
      ];
    });
  return s;
}
function blade() {
  const s = new Sculpt();
  s.sweep(bark, [
    [-0.27, 0, 0, 0.036],
    [0.21, 0, 0, 0.04],
  ]);
  s.oval(gold, [0.12, 0, 0], 0.063, 0.166, 0.094);
  for (const side of [-1, 1])
    s.grid(5, 18, (u, v) => {
      const width = 0.24 * Math.sin(Math.PI * v) ** 0.71 + 0.1 * (1 - v);
      return [
        [
          0.14 + v * 1.74,
          0.31 * Math.sin(Math.PI * v) - 0.19 * v * v + (u - 0.5) * width,
          side * 0.19 * width * Math.sin(u * Math.PI),
        ],
        u === 0 || v === 0 ? gold : u < 0.5 ? "#cfbebe" : pearl,
        1.12,
      ];
    });
  return s;
}

function segment(leg: boolean, lower: boolean) {
  const s = new Sculpt();
  const w = leg ? 0.105 : 0.073;
  s.loft(
    bark,
    [
      [0, w, w],
      [0.31, w * 1.18, w * 1.13, 0.021],
      [0.63, w * 0.92, w * 0.93, 0.031],
      [1, w * 0.52, w * 0.52],
    ],
    6,
  );
  s.sweep(
    grain,
    [
      [-w, 0, 0, 0.021],
      [0.018, 0.26, w, 0.023],
      [w, 0.71, 0.012, 0.014],
      [w * 0.48, 1, 0, 0],
    ],
    4,
  );
  if (lower) {
    if (leg)
      s.sweep(bark, [
        [0, 0.95, 0, 0.061],
        [0, 1.07, -0.064, 0.052],
        [0, 1.08, -0.24, 0],
      ]);
    else
      for (let j = -1; j < 2; j++)
        s.sweep(
          j ? "#886858" : "#5e4542",
          [
            [0, 0.91, 0, 0.038],
            [0.051 * j, 1.23, 0.03, 0.021],
            [0.081 * j, 1.47, -0.07, 0],
          ],
          4,
        );
  }
  return s;
}

// Poses use targets in the figure's own space. The feet stay planted as the torso coils.
function limb(root: Group, leg: boolean) {
  const upper = segment(leg, false).mesh(paint()),
    lower = segment(leg, true).mesh(paint());
  upper.castShadow = lower.castShadow = false;
  root.add(upper, lower);
  function place(m: Mesh, start: Vector3, end: Vector3) {
    m.position.copy(start);
    m.scale.y = axis.subVectors(end, start).length();
    m.quaternion.setFromUnitVectors(UP, axis.normalize());
  }
  const end = new Vector3(0, leg ? 0 : 1, 0);
  return (start: Vector3, target: Vector3, bend: Vector3, k: number) => {
    end.lerp(target, k);
    joint(start, end, leg ? 0.645 : 0.54, leg ? 0.62 : 0.5, bend, mid);
    place(upper, start, mid);
    place(lower, mid, end);
    return end;
  };
}

export class SpiritLook {
  readonly root = new Group();
  private readonly torso = body().mesh(paint());
  private readonly shells = skirt().mesh(paint());
  private readonly mask;
  private readonly sword;
  private readonly limbs = [-1, 1].map((side) => ({
    side,
    arm: limb(this.root, false),
    leg: limb(this.root, true),
  }));
  private readonly plates: Mesh[] = [];
  private gone = 0;
  private emerged = false;

  constructor(readonly spirit: Spirit) {
    const big = spirit.kind === "guardian";
    this.mask = head(spirit.kind === "singer").mesh(paint().clone());
    this.mask.material.emissive.set("#ff963e");
    this.mask.position.set(0, 1.24, 0.215);
    this.torso.add(this.mask);
    this.root.add(this.torso, this.shells);
    reflect(this.torso);
    reflect(this.shells);
    if (big) {
      this.root.scale.setScalar(2.15);
      this.sword = blade().mesh(paint());
      this.root.add(this.sword);
      for (const side of [-1, 1]) {
        const plate = shoulder().mesh(paint());
        plate.scale.x = side;
        this.plates.push(plate);
        this.root.add(plate);
      }
    }
  }

  draw(dt: number, time: number, eye: Vector3, hunter: Vector3) {
    const s = this.spirit,
      big = !!this.sword;
    this.root.visible = false;
    if (s.mood === "gone") {
      if (this.gone >= 1 || !this.emerged) return;
      this.gone += dt * 1.3;
      // The strands spring apart and sink, the shell mask falling last.
      this.root.visible = this.gone < 1 && this.root.position.distanceToSquared(eye) > 16;
      for (const [i, p] of this.root.children.entries()) {
        p.position.x += Math.sin(i * 4) * dt * 2;
        p.position.y += dt * (2 - 10 * this.gone);
        p.rotation.z += dt * Math.cos(i) * 4;
        p.scale.multiplyScalar(Math.exp(-dt * (2 + 3 * this.gone)));
      }
      return;
    }
    if (s.mood === "asleep" || s.pos.distanceToSquared(eye) > 85 ** 2) return;
    axis.subVectors(eye, hunter);
    axis.y = 0;
    a.subVectors(s.pos, hunter);
    a.y = 0;
    const along = a.dot(axis) / Math.max(0.001, axis.lengthSq());
    if (along > 0.04 && along < 1.2 && a.addScaledVector(axis, -along).lengthSq() < (big ? 3.5 : 1))
      return;
    this.emerged = true;
    this.root.visible = true;
    this.root.position.copy(s.pos);
    this.root.rotation.y = s.facing;
    const t = time * (big ? 1.7 : 2.4) + s.id * 1.7;
    const speed = Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 6);
    const k = 1 - Math.exp(-(s.mood === "attack" ? 28 : 12) * dt);
    const wind = s.mood === "windup" ? Math.min(1, s.clock / (T.inside[s.kind].windup * 0.66)) : 0;
    const strike = s.mood === "attack";
    const rise = s.mood === "rise" ? 1 - Math.min(1, s.clock / 1.1) : 0;
    const kneel = s.mood === "kneel",
      stagger = s.mood === "stagger";
    const recover = s.mood === "recover" ? 1 - Math.min(1, s.clock / T.inside[s.kind].recover) : 0;
    const leap = s.move === "leap",
      sweep = s.move === "sweep",
      shot = s.move === "shot";
    const sink = kneel
      ? 0.78
      : stagger
        ? 0.39
        : rise * 0.64 + wind * (leap ? 0.59 : 0.31) + recover * 0.38 + (strike ? 0.21 : 0);
    const lean = kneel
      ? 0.83
      : stagger
        ? -0.72
        : rise * 0.78 + recover * 0.66 + (strike ? (sweep ? 0.16 : 0.53) : -wind * 0.36) + 0.11;
    const twist = stagger
      ? -0.52
      : wind * (sweep ? 1.3 : 0.66) + (strike ? -0.59 : 0.14 * Math.sin(t));
    const bdy = this.torso;
    bdy.position.y += (1.2 + 0.034 * Math.sin(t * 2) - sink - bdy.position.y) * k;
    bdy.rotation.x += (lean - bdy.rotation.x) * k;
    bdy.rotation.y += (twist - bdy.rotation.y) * k;
    bdy.rotation.z += ((stagger ? 0.46 : 0.1 * Math.sin(t)) - bdy.rotation.z) * k;
    this.root.position.y -= 2 * rise ** 2;
    this.mask.rotation.x = 0.22 + 0.13 * Math.cos(t) + wind * 0.48 + (kneel ? 0.52 : 0);
    this.mask.material.emissiveIntensity = wind * 0.29 + (strike ? 0.16 : 0);
    this.shells.position.copy(bdy.position);
    this.shells.rotation.y = 0.35 * Math.cos(t) + 0.53 * twist;
    this.shells.rotation.x = 0.17 * speed - 0.36 * sink;
    for (const { side, arm, leg } of this.limbs) {
      const step = Math.sin(t * 3.1) * side * speed;
      a.set(side * 0.13, 0, 0).add(bdy.position);
      b.set(
        side * (0.24 + 0.32 * sink),
        0.069 + Math.max(0, step) * 0.22,
        kneel ? -0.65 : step * 0.42 + side * (wind * 0.51 + 0.1),
      );
      leg(a, b, pole.set(side * 0.45, 0, 1), k);
      a.set(side * 0.32, 0.8, 0)
        .applyQuaternion(bdy.quaternion)
        .add(bdy.position);
      b.set(side * (0.89 + 0.14 * Math.sin(t)), 1.44 + side * 0.24 * Math.sin(t), 0.26);
      if (wind) {
        if (shot) b.set(side * 0.22, 2.4, 0.74);
        else if (sweep) b.set(side * 1.09, 1.76, -0.38 * side);
        else if (leap) b.set(side * 0.64, 0.61, -0.77);
        else if (side > 0) b.set(0.73, 2.68, -0.26);
        else b.set(-0.74, 1.35, 0.96);
      } else if (strike) {
        if (sweep) b.set(side * 1.3, 1.72, 0.05);
        else if (leap && s.clock < 0.75) b.set(side * 0.46, 2.85, 0.13);
        else if (side > 0 || shot) b.set(side * 0.28, 1.37, 1.46);
        else b.set(-1.07, 1.65, -0.45);
      } else if (stagger) b.set(side * 1.19, 1.04, -0.77);
      else if (kneel || recover || rise) b.set(side * 0.47, kneel ? 0.09 : 0.52, 0.78);
      const hand = arm(a, b, pole.set(side, 0.57, -0.82), k);
      if (this.sword && side > 0) {
        this.sword.position.copy(hand);
        const yaw = wind && !leap && !sweep ? -Math.PI : strike && !sweep ? -1.57 : -0.34;
        const tilt = kneel
          ? 0.16
          : sweep && (strike || wind)
            ? 0.02
            : wind
              ? 0.14
              : strike
                ? 0.01
                : recover
                  ? -0.18
                  : -0.45;
        const r = this.sword.rotation;
        r.set(0, r.y + (yaw - r.y) * k, r.z + (tilt - r.z) * k, "YXZ");
      }
    }
    for (const [i, m] of this.plates.entries()) {
      const p = s.plates[i],
        loose = p.tear / p.toughness,
        side = i ? 1 : -1;
      m.visible = !p.broken;
      m.position.copy(p.local).addScaledVector(UP, s.box.half.y).divideScalar(this.root.scale.x);
      m.position.x += side * (0.12 * loose + 0.024 * Math.sin(t * 8) * loose);
      m.position.y -= sink * 0.8 + 0.06;
      m.position.z = 0.55 * Math.sin(bdy.rotation.x) - side * 0.27 * Math.sin(bdy.rotation.y);
      m.rotation.z = -side * (0.15 + 0.93 * loose);
    }
  }
}
