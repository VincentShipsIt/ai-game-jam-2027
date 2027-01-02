import { type BufferGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three";
import { joint } from "../../sim/boxes";
import { CHAMBER, type Spirit } from "../../sim/inside";
import { T } from "../../sim/tuning";
import { UP } from "../shapes";
import type { Made } from "../steps";
import { type Cast, geometryOf, paint, Sculpt, solid, tau } from "./sculpt";
import { reflect } from "./tide";

const bark = "#342c32",
  grain = "#826655",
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
      i % 2 ? "#614842" : "#473639",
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
  return s.cast();
}

function head(singer: boolean, big: boolean) {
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
        [i * 0.16, 0.49 - 0.13 * k, -0.73 + 0.06 * k, 0.018],
        [i * 0.19, 0.61 - 0.16 * k, -(big ? 1.12 : 0.9) + 0.13 * k, 0],
      ],
      5,
    );
  }
  for (const d of [-1, 1]) {
    s.sweep(
      "#332a2f",
      [
        [0.11 * d, 0, -0.04, 0.069],
        [0.23 * d, 0.12, -0.18, 0.042],
        [0.31 * d, 0.2, -0.44, 0.032],
        [0.32 * d, 0.37, -0.58, 0],
      ],
      5,
    );
    s.sweep(
      grain,
      [
        [0, 0.079, -0.18, 0.034],
        [0.13 * d, 0.32, -0.35, 0.024],
        [0.15 * d, 0.31, -0.54, 0.014],
        [0.18 * d, 0.4, -0.78, 0],
      ],
      4,
    );
    s.sweep(
      "#996439",
      [
        [0.14 * d, 0.04, 0.03, 0.044],
        [0.21 * d, 0.05, 0.08, 0.029],
        [0.22 * d, 0.17, 0.12, 0],
      ],
      5,
    );
  }
  // A fluted, beak-like valve with a thin gilt lip.
  s.grid(12, 9, (u, v) => {
    const w = u * 2 - 1;
    const r = (0.015 + 0.225 * Math.sin(Math.PI * v) ** 0.66) * (0.76 + 0.41 * v);
    return [
      [
        w * r,
        0.324 - 0.732 * (1 - v) + 0.062 * w * w,
        0.374 - 0.24 * v * v - 0.177 * w * w + 0.018 * Math.cos(w * 14),
      ],
      Math.abs(w) > 0.92 || v > 0.98 ? gold : pearl,
      1.24 - 0.57 * w * w,
    ];
  });
  // Recesses in the bone, with only a sliver of reflected light.
  for (const side of [-1, 1]) {
    s.sweep(
      "#463835",
      [
        [side * 0.042, -0.067, 0.335, 0],
        [side * 0.096, 0.017, 0.308, 0.022],
        [side * 0.145, 0.085, 0.234, 0],
      ],
      5,
    );
  }
  s.sweep(
    gold,
    [
      [0, -0.39, 0.395, 0],
      [0, -0.09, 0.361, 0.011],
      [0, 0.16, 0.265, 0.008],
      [0, 0.31, 0.16, 0],
    ],
    4,
  );
  if (singer)
    for (const d of [-1, 1])
      s.sweep(gold, [
        [0.13 * d, 0.04, 0.06, 0.044],
        [0.21 * d, 0.37, 0.14, 0.037],
        [0.19 * d, 0.65, 0.023, 0],
      ]);
  return s.cast();
}

function skirt(big: boolean) {
  const s = new Sculpt();
  for (let row = 0; row < 3; row++) {
    const n = (big ? 10 : 7) - row;
    for (let i = 0; i < n; i++) {
      const angle = ((i + 0.45 * row) * tau) / n;
      const length =
        (1 - 0.194 * row) * (0.93 - 0.19 * Math.cos(angle) + 0.091 * Math.sin(angle * 5));
      s.grid(big ? 8 : 5, big ? 8 : 5, (u, v) => {
        const w = u * 2 - 1;
        const t = angle + w * 0.46 * Math.sin(Math.PI * v) ** 0.63 + 0.43 * v;
        const r =
          0.172 +
          length * ((big ? 0.81 : 0.71) * v + 0.15 * Math.sin(v * Math.PI)) +
          0.063 * row -
          0.065 * w * w;
        const bronze = row === 2 && i % 2 === 0;
        return [
          [
            Math.sin(t) * r,
            0.16 +
              0.034 * row -
              length * (0.84 * v + 0.13 * w * w - 0.22 * v ** 4 + 0.04 * Math.sin(v * 6)) +
              0.035 * Math.sin(t * 5),
            Math.cos(t) * r - v * 0.23,
          ],
          bronze
            ? u === 0 || u === 1 || v === 1
              ? gold
              : "#41877d"
            : u === 0 || u === 1
              ? "#c4a684"
              : pearl,
          0.36 + 0.19 * row + 0.49 * v - 0.19 * w * w + 0.14 * Math.cos(w * 9 + v * 2),
        ];
      });
    }
  }
  return s.cast();
}
function shoulder() {
  const s = new Sculpt();
  for (let i = 0; i < 2; i++)
    s.grid(14, 7, (u, v) => {
      const a = (u - 0.5) * 4.3,
        r = 0.52 * Math.sin(0.07 + v * 1.55) * (1 - 0.14 * i);
      return [
        [
          r * Math.cos(a) - 0.24,
          0.31 * Math.cos(v * 1.72) - 0.126 * i - 0.067 * Math.cos(4 * a) * v ** 4,
          r * Math.sin(a),
        ],
        v === 1 || u === 0 || u === 1 ? gold : v > 0.84 ? "#664838" : i ? "#1d4b4c" : "#29685e",
        0.84 + 0.24 * Math.cos(a * 4),
      ];
    });
  return s.cast();
}
function blade() {
  const s = new Sculpt();
  s.sweep(bark, [
    [-0.27, 0, 0, 0.036],
    [0.21, 0, 0, 0.04],
  ]);
  for (const x of [-0.24, -0.16, 0.06, 0.17, 0.31])
    s.oval("#bc8956", [x, 0, 0], 0.021, 0.061, 0.061);
  s.oval(gold, [0.12, 0, 0], 0.063, 0.166, 0.094);
  for (const side of [-1, 1])
    s.grid(5, 18, (u, v) => {
      const width = 0.295 * Math.sin(Math.PI * v) ** 0.71 + 0.1 * (1 - v);
      return [
        [
          0.14 + v * 1.95,
          -0.21 * Math.sin(Math.PI * v) + 0.55 * v ** 4 + (u - 0.5) * width,
          side * 0.19 * width * Math.sin(u * Math.PI),
        ],
        u === 0 || v === 0 ? gold : u < 0.5 ? "#98817c" : pearl,
        1.12,
      ];
    });
  return s.cast();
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
  for (const d of [-1, 1])
    s.sweep(
      d === 1 ? "#483538" : "#302833",
      [
        [w * d, 0, 0, w * 0.32],
        [w * d * 0.79, 0.28, -d * w * 0.94, w * 0.42],
        [-w * d * 0.31, 0.58, -w * d * 0.82, w * 0.39],
        [-w * d * 0.75, 0.82, 0, w * 0.22],
        [-w * d * 0.39, 1, w * d * 0.53, 0],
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
  return s.cast();
}

/** Every piece a defender is made of. Only the big halls have a guardian. */
export function* spiritShapes(hollow: boolean) {
  const common = {
    body: body(),
    skirt: skirt(false),
    dancer: head(false, false),
    singer: head(true, false),
    upperArm: segment(false, false),
    lowerArm: segment(false, true),
    upperLeg: segment(true, false),
    lowerLeg: segment(true, true),
  };
  yield;
  if (hollow) return { common, guardian: null };
  const guardian = {
    skirt: skirt(true),
    head: head(false, true),
    blade: blade(),
    shoulder: shoulder(),
  };
  return { common, guardian };
}

/** All defenders of a hall share these. Nothing changes them later. */
export function spiritPieces({ common, guardian }: Made<typeof spiritShapes>) {
  const geometries = <N extends string>(casts: Record<N, Cast>) =>
    Object.fromEntries(
      Object.entries<Cast>(casts).map(([name, cast]) => [name, geometryOf(cast)]),
    ) as Record<N, BufferGeometry>;
  return { common: geometries(common), guardian: guardian && geometries(guardian) };
}
type Pieces = ReturnType<typeof spiritPieces>;

// Poses use targets in the figure's own space. The feet stay planted as the torso coils.
function limb(root: Group, leg: boolean, { common }: Pieces) {
  const upper = solid(leg ? common.upperLeg : common.upperArm, paint()),
    lower = solid(leg ? common.lowerLeg : common.lowerArm, paint());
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
  private readonly torso;
  private readonly shells;
  readonly warning;
  private readonly mask;
  private readonly sword;
  private readonly limbs;
  private readonly plates: Mesh[] = [];
  private gone = 0;
  private emerged = false;

  constructor(
    readonly spirit: Spirit,
    pieces: Pieces,
  ) {
    const { common } = pieces;
    const big = spirit.kind === "guardian" ? pieces.guardian : null;
    this.torso = solid(common.body, paint());
    this.limbs = [-1, 1].map((side) => ({
      side,
      arm: limb(this.root, false, pieces),
      leg: limb(this.root, true, pieces),
    }));
    this.shells = solid(big?.skirt ?? common.skirt, paint());
    const face = spirit.kind === "singer" ? common.singer : common.dancer;
    this.mask = solid(big?.head ?? face, paint().clone());
    this.mask.material.emissive.set("#ff963e");
    this.mask.position.set(0, 1.24, 0.215);
    this.torso.add(this.mask);
    this.root.add(this.torso, this.shells);
    reflect(this.torso);
    reflect(this.shells);
    if (big) {
      this.root.scale.setScalar(2.15);
      this.shells.scale.set(1.38, 1.07, 1.32);
      this.mask.scale.setScalar(1.21);
      this.torso.scale.x = 1.12;
      const bronze = paint().clone();
      bronze.metalness = 0.19;
      bronze.roughness = 0.38;
      this.sword = solid(big.blade, paint().clone());
      this.sword.material.emissive.set("#ffc478");
      this.sword.scale.y = 1.32;
      this.warning = new Mesh(
        new RingGeometry(0.973, 1, 80).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({ color: "#fff0c4", transparent: true, depthWrite: false }),
      );
      this.warning.visible = false;
      reflect(this.sword);
      this.root.add(this.sword);
      for (const side of [-1, 1]) {
        const plate = solid(big.shoulder, bronze);
        plate.scale.x = side;
        this.plates.push(plate);
        this.root.add(plate);
      }
    }
  }

  draw(dt: number, time: number, eye: Vector3, hunter: Vector3) {
    const s = this.spirit,
      big = !!this.sword;
    const wind = s.mood === "windup" ? Math.min(1, s.clock / (T.inside[s.kind].windup * 0.66)) : 0;
    // The warning stays on the pool even when the guardian passes behind the camera.
    if (this.warning) {
      const landing = s.move === "leap" && s.mood === "attack";
      const ring = this.warning;
      ring.visible = landing || (s.move === "sweep" && wind > 0);
      if (ring.visible) {
        ring.position.copy(landing ? s.aim : s.pos).setY(CHAMBER.top + 0.15);
        ring.scale.setScalar(landing ? 4 : T.inside.guardian.reach);
        ring.material.opacity = landing
          ? 0.28 + (0.67 * s.clock) / T.inside.guardian.leap
          : 0.2 + 0.66 * wind;
      }
    }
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
    const strike = s.mood === "attack";
    const rise = s.mood === "rise" ? 1 - Math.min(1, s.clock / 1.1) : 0;
    const kneel = s.mood === "kneel",
      stagger = s.mood === "stagger";
    const recover = s.mood === "recover" ? 1 - Math.min(1, s.clock / T.inside[s.kind].recover) : 0;
    const leap = s.move === "leap",
      sweep = s.move === "sweep",
      shot = s.move === "shot";
    if (this.sword)
      this.sword.material.emissiveIntensity = wind ** 2 * 1.65 + (strike ? 1.04 : 0.12);
    const sink = kneel
      ? 0.78
      : stagger
        ? 0.39
        : rise * 0.64 + wind * (leap ? 0.68 : 0.36) + recover * 0.38 + (strike ? 0.21 : 0);
    const lean = kneel
      ? 0.83
      : stagger
        ? -0.72
        : rise * 0.78 + recover * 0.66 + (strike ? (sweep ? 0.16 : 0.53) : -wind * 0.36) + 0.11;
    const twist = stagger
      ? -0.52
      : wind * (sweep ? 1.42 * s.turn : 0.66) + (strike ? -0.59 : 0.14 * Math.sin(t));
    const bdy = this.torso;
    bdy.position.y += (1.2 + 0.034 * Math.sin(t * 2) - sink - bdy.position.y) * k;
    bdy.rotation.x += (lean - bdy.rotation.x) * k;
    bdy.rotation.y += (twist - bdy.rotation.y) * k;
    bdy.rotation.z += ((stagger ? 0.46 : 0.1 * Math.sin(t)) - bdy.rotation.z) * k;
    this.root.position.y -= 2 * rise ** 2;
    this.mask.rotation.x = 0.22 + 0.13 * Math.cos(t) + wind * 0.48 + (kneel ? 0.52 : 0);
    this.mask.material.emissiveIntensity = wind ** 2 * 0.46 + (strike ? 0.26 : big ? 0.095 : 0);
    this.shells.position.copy(bdy.position);
    this.shells.rotation.y = 0.35 * Math.cos(t) + 0.53 * twist;
    this.shells.rotation.x = 0.26 * speed - 0.44 * sink + 0.044 * Math.cos(2 * t);
    for (const { side, arm, leg } of this.limbs) {
      const step = Math.sin(t * 3.1) * side * speed;
      a.set(side * 0.13, 0, 0).add(bdy.position);
      b.set(
        side * ((big ? (leap && strike ? 0.94 : 0.54) : 0.29) + 0.36 * sink),
        0.069 + Math.max(0, step) * 0.22,
        kneel ? -0.65 : step * 0.42 + side * (wind * 0.58 + 0.17),
      );
      leg(a, b, pole.set(side * 0.45, 0, 1), k);
      a.set(side * 0.32, 0.8, 0)
        .applyQuaternion(bdy.quaternion)
        .add(bdy.position);
      b.set(side * (0.89 + 0.14 * Math.sin(t)), 1.44 + side * 0.24 * Math.sin(t), 0.26);
      if (wind) {
        if (shot) b.set(side * 0.22, 2.4, 0.74);
        else if (sweep) b.set(side * 1.26, 1.54, -0.62 * side * s.turn);
        else if (leap) b.set(side * 0.64, 0.61, -0.77);
        else if (side > 0) b.set(0.82, 2.84, -0.43);
        else b.set(-0.74, 1.35, 0.96);
      } else if (strike) {
        if (sweep) b.set(side * 1.3, 1.72, 0.05);
        else if (leap && s.clock < T.inside.guardian.leap * 0.72)
          b.set(side * 1.18, 2.41 + side * 0.4, 0.13);
        else if (leap) b.set(side * 1.17, 1.65 - side * 0.59, 0.78);
        else if (side > 0 || shot) b.set(side * 0.28, 1.21, 1.52);
        else b.set(-1.07, 1.65, -0.45);
      } else if (stagger) b.set(side * 1.19, 1.04, -0.77);
      else if (kneel || recover || rise) b.set(side * 0.47, kneel ? 0.09 : 0.52, 0.78);
      const hand = arm(a, b, pole.set(side, 0.57, -0.82), k);
      if (this.sword && side > 0) {
        this.sword.position.copy(hand);
        const yaw = wind && !leap && !sweep ? -Math.PI : strike && !sweep && !leap ? -1.57 : -0.34;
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
