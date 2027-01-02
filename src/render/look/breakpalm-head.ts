import {
  Bone,
  type BufferGeometry,
  Group,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import type { Mood } from "../../sim/giant";
import { dish } from "./breakpalm-dish";
import { layDepth, skin } from "./breakpalm-hide";
import type { Built, Hold } from "./breakpalm-maw";
import { skull } from "./breakpalm-skull";
import { split } from "./breakpalm-split";

export type HeadKind = "split" | "skull" | "dish";

const HEADS: Record<HeadKind, (h: Hold) => Built> = { split, skull, dish };
const ALIAS: Record<string, HeadKind> = { a: "split", b: "skull", c: "dish" };
/** The head the game shows unless `?head=a|b|c` (or split, skull, dish) asks for another. */
export const HEAD: HeadKind = "skull";

export function chosenHead(): HeadKind {
  const q =
    typeof location === "undefined" ? null : new URLSearchParams(location.search).get("head");
  const k = (q ?? "").toLowerCase();
  return Object.hasOwn(HEADS, k) ? (k as HeadKind) : Object.hasOwn(ALIAS, k) ? ALIAS[k] : HEAD;
}

interface Shape {
  geo: BufferGeometry;
  kelp: BufferGeometry;
  pivot: Vector3;
  axis: Vector3;
  gape: Built["gape"];
}
const made = new Map<HeadKind, Shape>();
function shape(kind: HeadKind): Shape {
  const had = made.get(kind);
  if (had) return had;
  const build = HEADS[kind];
  const open = build({ shut: 0, slack: 0 });
  const rest = open.form.sift();
  const others = [build({ shut: 1, slack: 0 }), build({ shut: 0, slack: 1 })].map((b) =>
    b.form.sift(),
  );
  const morphing = (k: "hard" | "soft") => {
    const geo = rest[k].geometry(true);
    const to = others.map((o) => o[k].geometry());
    geo.morphAttributes.position = to.map((o) => o.attributes.position);
    geo.morphAttributes.normal = to.map((o) => o.attributes.normal);
    return geo;
  };
  const s = {
    geo: morphing("hard"),
    kelp: morphing("soft"),
    pivot: new Vector3(...open.pivot),
    axis: new Vector3(1, 0, 0).transformDirection(open.frame),
    gape: open.gape,
  };
  made.set(kind, s);
  return s;
}

/** shut, slack, light, gape (0 closed, 1 tense, 2 roaring). */
const MOODS: Record<string, [number, number, number, number]> = {
  listen: [0, 0, 1, 1],
  asleep: [0.55, 0.15, 0.35, 0.35],
  blind: [1, 0, 0.05, 0],
  dead: [0.15, 1, 0, 1.45],
  roar: [0, 0, 1.35, 2],
  strike: [0, 0, 1.3, 1.95],
  hurt: [0.2, 0.2, 0.8, 1.5],
};
const OF: Partial<Record<Mood, string>> = {
  asleep: "asleep",
  blind: "blind",
  dead: "dead",
  shake: "roar",
  arrived: "roar",
  stomp: "strike",
  slam: "strike",
  sweep: "strike",
  bite: "roar",
  kneel: "hurt",
  rest: "hurt",
  open: "hurt",
};

const q = new Quaternion();
const Z = new Vector3(0, 0, 1);

/** Breakpalm has no eyes. Its head is built around the ear it hunts with and the jaws it kills with. */
export function head(half: Vector3, kind: HeadKind = chosenHead()) {
  const group = new Group();
  const s = shape(kind);
  const { material, light } = skin("", "", [s.geo, s.kelp]);
  light.value.z = 0.25;
  light.value.w = 1;
  const mesh = new SkinnedMesh(s.geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const bones = [0, 1, 2].map(() => new Bone());
  for (const b of bones) {
    b.position.copy(s.pivot);
    mesh.add(b);
  }
  const inv = new Matrix4().makeTranslation(-s.pivot.x, -s.pivot.y, -s.pivot.z);
  mesh.bind(
    new Skeleton(
      bones,
      bones.map(() => inv.clone()),
    ),
    new Matrix4(),
  );
  mesh.name = "head";
  layDepth(mesh);
  group.add(mesh);
  const kelp = new SkinnedMesh(s.kelp, material);
  kelp.name = "kelp";
  kelp.userData.soft = true;
  kelp.castShadow = kelp.receiveShadow = true;
  kelp.frustumCulled = false;
  kelp.bind(mesh.skeleton, new Matrix4());
  group.add(kelp);
  group.scale.set(half.x / 10, half.y / 14, half.z / 10);
  const now = [0, 0, 1, 1];
  let fresh = true;
  let fury = 0;
  let tilt = 0;
  /** Something hurt it: it roars for a while. */
  const roar = (seconds = 1.8) => {
    fury = Math.max(fury, seconds);
  };
  /** `angry` opens the jaws whatever the mood, for blows the fight deals without one. */
  function draw(mood: Mood, dt: number, time: number, angry = false) {
    fury = Math.max(0, fury - dt);
    let name = OF[mood] ?? "listen";
    if ((name === "listen" || name === "strike" || name === "hurt") && (fury > 0 || angry))
      name = "roar";
    const goal = MOODS[name];
    const k =
      fresh || dt <= 0 ? 1 : 1 - Math.exp(-dt * (mood === "blind" ? 14 : name === "roar" ? 7 : 4));
    fresh = false;
    for (let i = 0; i < 4; i++) now[i] += (goal[i] - now[i]) * k;
    const awake = name === "listen" || name === "roar" || name === "strike";
    const breath =
      name === "listen"
        ? 0.06 * (0.5 + 0.5 * Math.sin(time * 1.7)) + 0.03 * Math.sin(time * 5.3)
        : 0;
    const doze = mood === "asleep" ? 0.05 * Math.sin(time * 0.8) : 0;
    for (const m of [mesh, kelp]) {
      const inf = m.morphTargetInfluences!;
      inf[0] = Math.max(0, now[0] + breath + doze);
      inf[1] = now[1];
    }
    light.value.x = now[2] * (awake ? 0.92 + 0.08 * Math.sin(time * 3) : 1 + doze * 3);

    const g = now[3];
    const wide = Math.max(0, g - 1);
    let a = s.gape.tense * Math.min(1, g) + (s.gape.roar - s.gape.tense) * wide;
    if (name === "listen") a *= 0.85 + 0.25 * Math.sin(time * 1.3) * Math.sin(time * 0.7 + 1);
    if (name === "roar" || name === "strike") a += 0.025 * Math.sin(time * 31) * wide;
    a += doze * 0.3;
    bones[1].quaternion.setFromAxisAngle(s.axis, -a * s.gape.lift * wide);
    bones[2].quaternion.setFromAxisAngle(s.axis, a * (1 - s.gape.lift * wide));
    // The whole skull sinks when asleep or dead and draws back when deaf.
    const nod =
      now[1] * 0.22 +
      (name === "asleep" ? 0.1 : 0) * now[0] * 1.8 -
      (name === "blind" ? 0.08 : 0) * now[0];
    tilt += (nod - tilt) * k;
    bones[1].quaternion.premultiply(q.setFromAxisAngle(s.axis, tilt));
    bones[2].quaternion.premultiply(q);
    // Dead, the jaw hangs askew.
    bones[2].quaternion.multiply(q.setFromAxisAngle(Z, now[1] * 0.12));
  }
  return { group, mesh, kind, draw, roar };
}
