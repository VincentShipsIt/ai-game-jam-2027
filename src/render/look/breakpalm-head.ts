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
import { buildHead } from "./breakpalm-face";
import { layDepth, skin } from "./breakpalm-hide";
import type { Built } from "./breakpalm-maw";

interface Shape {
  geo: BufferGeometry;
  kelp: BufferGeometry;
  pivot: Vector3;
  axis: Vector3;
  gape: Built["gape"];
}
let made: Shape | undefined;
function shape(): Shape {
  if (made) return made;
  const open = buildHead({ shut: 0, slack: 0 });
  const rest = open.form.sift();
  const others = [
    buildHead({ shut: 1, slack: 0 }),
    buildHead({ shut: 0, slack: 1 }),
    buildHead({ shut: 1, slack: 0, guard: true }),
  ].map((b) => b.form.sift());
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
  made = s;
  return s;
}

/** shut, slack, light, gape (0 closed, 1 tense, 2 roaring). */
const MOODS: Record<string, [number, number, number, number]> = {
  listen: [0, 0, 0, 1],
  asleep: [0.55, 0.15, 0, 0.35],
  blind: [1, 0, 0, 0],
  dead: [0.15, 1, 0, 1.45],
  roar: [0, 0, 1.35, 2],
  strike: [0, 0, 1.3, 1.95],
  hurt: [0.2, 0.2, 0, 1.5],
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

/** How far the lower jaw and the upper head turn about the hinge, in radians. Positive is down. */
export interface Jaw {
  lower: number;
  upper: number;
}

/** The angles for a gape of 0 (closed), 1 (tense) to 2 (roaring), with the whole head sunk by `tilt`. */
export function jawAt(
  gape: number,
  tilt: number,
  name: string,
  time: number,
  reach: Built["gape"],
): Jaw {
  const wide = Math.max(0, gape - 1);
  let a = reach.tense * Math.min(1, gape) + (reach.roar - reach.tense) * wide;
  if (name === "listen") a *= 0.85 + 0.25 * Math.sin(time * 1.3) * Math.sin(time * 0.7 + 1);
  if (name === "roar" || name === "strike") a += 0.025 * Math.sin(time * 31) * wide;
  if (name === "asleep") a += 0.015 * Math.sin(time * 0.8);
  const lift = reach.lift * wide;
  return { lower: tilt + a * (1 - lift), upper: tilt - a * lift };
}

const q = new Quaternion();
const Z = new Vector3(0, 0, 1);

/** Breakpalm has no eyes. Its head is built around the ear it hunts with and the jaws it kills with. */
export function head(half: Vector3) {
  const group = new Group();
  const s = shape();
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
  kelp.customDepthMaterial = mesh.customDepthMaterial;
  kelp.userData.soft = true;
  kelp.castShadow = kelp.receiveShadow = true;
  kelp.frustumCulled = false;
  kelp.bind(mesh.skeleton, new Matrix4());
  group.add(kelp);
  group.scale.set(half.x / 10, half.y / 14, half.z / 10);
  const now = [...MOODS.listen];
  let fresh = true;
  let fury = 0;
  let tilt = 0;
  let deaf = 0;
  /** Something hurt it: it roars for a while. */
  const roar = (seconds = 1.8) => {
    fury = Math.max(fury, seconds);
  };
  /**
   * `angry` opens the jaws whatever the mood, for blows the fight deals without one. `jaw` holds
   * them at the angles the rules give; without it the mood decides.
   */
  function draw(mood: Mood, dt: number, time: number, angry = false, jaw?: Jaw, guard = 0) {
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
      // The ear folds against the cheek while the arm passes it.
      inf[0] = (1 - guard) * (now[0] + breath + doze);
      inf[1] = (1 - guard) * now[1];
      inf[2] = guard;
    }
    light.value.x =
      (name === "blind" ? 0 : 1 - guard) *
      now[2] *
      (awake ? 0.92 + 0.08 * Math.sin(time * 3) : 1 + doze * 3);

    // The body sways at 1.7 radians per second after a blow to the ears.
    // The muzzle trails it, with the loose jaw tipping further to one side.
    deaf += ((name === "blind" ? 1 : 0) - deaf) * k;
    const stunned = jaw ? 0 : deaf * (1 - guard);
    const sway = Math.sin(time * 1.7 - 0.6);
    const nod = now[1] * 0.22 + (name === "asleep" ? 0.1 : 0) * now[0] * 1.8;
    tilt += (nod - tilt) * k;
    const { lower, upper } = jaw ?? jawAt(now[3] * (1 - guard), tilt, name, time, s.gape);
    const sag = stunned * (0.305 + 0.024 * Math.sin(time * 2.2));
    // With no bite pressure the joint seats high in the socket as the
    // chin swings down. Preserve the attachment of the back of the head.
    bones[2].position.y = s.pivot.y + 0.68 * stunned;
    bones[1].quaternion.setFromAxisAngle(s.axis, upper + sag);
    bones[2].quaternion.setFromAxisAngle(s.axis, lower + sag + 0.31 * stunned);
    bones[1].quaternion.multiply(q.setFromAxisAngle(Z, stunned * 0.075 * sway));
    bones[2].quaternion.multiply(
      q.setFromAxisAngle(Z, now[1] * 0.12 + stunned * (0.09 + 0.017 * sway)),
    );
  }
  return { group, mesh, draw, roar };
}
