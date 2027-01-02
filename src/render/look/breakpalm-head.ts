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
  const others = [buildHead({ shut: 1, slack: 0 }), buildHead({ shut: 0, slack: 1 })].map((b) =>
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
  // The rear of the crown sweeps farther back than the muzzle reaches
  // forward. Centre that whole arc in the head box, including the roar.
  group.scale.set((half.x / 10) * 0.815, (half.y / 14) * 0.765, (half.z / 10) * 0.61);
  group.position.z = half.z * 0.126;
  const now = [...MOODS.listen];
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
    // The small listening motion returns as the roar subsides. Applying
    // it at full gape throws the jaw past the bottom of its box.
    if (name === "listen") {
      const sway = 0.25 * Math.sin(time * 1.3) * Math.sin(time * 0.7 + 1);
      a *= 1 + (sway - 0.15) * (1 - wide);
    }
    if (name === "roar" || name === "strike") a += 0.025 * Math.sin(time * 31) * wide;
    a += doze * 0.3;
    bones[1].quaternion.setFromAxisAngle(s.axis, -a * s.gape.lift * wide);
    bones[2].quaternion.setFromAxisAngle(s.axis, a * (1 - s.gape.lift * wide));
    // The whole head sinks when asleep or dead and draws back when deaf.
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
  return { group, mesh, draw, roar };
}
