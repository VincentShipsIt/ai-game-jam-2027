import { expect, test } from "bun:test";
import {
  Box3,
  Euler,
  Group,
  type Material,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
} from "three";
import { fightGuide, swordCue } from "../src/guide";
import { sword } from "../src/render/look/arms/sword";
import {
  addSwordKind,
  type Bearer,
  chestFor,
  GreatSword,
  Hold,
  holds,
  PLAIN,
  pathOf,
  strokeFor,
  swordModel,
  trailing,
} from "../src/render/look/great-sword";
import { HUNTER_HEIGHT, MEASURES, SWORD_LOOK } from "../src/render/look/handling";
import { createBot } from "../src/sim/bot";
import { faceNormal } from "../src/sim/boxes";
import type { Giant } from "../src/sim/giant";
import type { SwordForm } from "../src/sim/sword";
import { World } from "../src/sim/world";
import { forThumbs, LINES, lineFor, SWORD_KEYS } from "../src/words";

const plain = new MeshBasicMaterial();
const forms = Object.keys(SWORD_LOOK) as SwordForm[];

test("every level is 1.25 hunters long and shares one shape", () => {
  for (let level = 0; level < 6; level++) {
    const m = swordModel(PLAIN, level, plain);
    const box = new Box3().setFromObject(m.root);
    expect(box.max.y - box.min.y).toBeCloseTo(1.25 * HUNTER_HEIGHT, 3);
    expect(m.grip2.getWorldPosition(new Vector3()).y).toBeCloseTo(m.measures.grip2, 5);
    expect(swordModel(PLAIN, level, plain).mesh.geometry).toBe(m.mesh.geometry);
  }
  const first = swordModel(PLAIN, 0, plain).measures;
  for (const k of ["tip", "butt", "grip2", "width"] as const)
    expect(MEASURES.sword[k]).toBeCloseTo(first[k], 2);
});

test("models are looked up by kind and level, however many kinds there are", () => {
  for (let i = 0; i < 5; i++)
    addSwordKind(`kind${i}`, { levels: 2, make: (l: number, m: Material) => sword(l + 1, m) });
  const m = swordModel("kind4", 9, plain);
  expect([m.kind, m.level]).toEqual(["kind4", 1]);
  expect(m.mesh.geometry).toBe(sword(2, plain).mesh.geometry);
  expect(swordModel("unknown", -3, plain)).toMatchObject({ kind: PLAIN, level: 0 });
});

test("through every stroke both hands hold on and the blade stays out of head, body and wall", () => {
  const m = swordModel(PLAIN, 5, plain);
  const hold = new Hold(m.measures, m.guard);
  const [hand, to, was] = [new Vector3(), new Vector3(), new Vector3()];
  const chest = new Quaternion();
  const wall = { n: new Vector3(0, 0, -1), off: -0.8 };
  for (const form of forms)
    for (const onWall of [false, true]) {
      const h = strokeFor(SWORD_LOOK[form], onWall);
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pathOf(h, t, hand, to);
        chest.setFromEuler(chestFor(h, t, onWall, new Euler()));
        hold.fit(hand, to, chest, true, onWall ? wall : null);
        expect(hold.inside(chest)).toBeLessThan(0.02);
        expect(hold.hand.distanceTo(hold.lead)).toBeLessThan(0.64);
        expect(hold.other.distanceTo(hold.far)).toBeLessThan(0.66);
        if (onWall)
          expect(hand.copy(hold.hand).addScaledVector(hold.to, m.measures.tip).z).toBeLessThan(
            0.81,
          );
        // No jumps on the way.
        if (i > 0) expect(was.angleTo(hold.to)).toBeLessThan(0.35);
        was.copy(hold.to);
      }
    }
});

test("in flight the blade trails below the line of sight and away from the cable", () => {
  const out = new Vector3();
  const dirs = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) =>
    [-0.6, 0, 0.7].map((y) => new Vector3(Math.sin(i), y, Math.cos(i)).normalize()),
  );
  for (const sight of dirs)
    for (const rope of dirs) {
      const right = new Vector3().crossVectors(sight, new Vector3(0, 1, 0)).normalize();
      const up = new Vector3().crossVectors(right, sight);
      trailing(sight.clone().multiplyScalar(40), sight, right, rope, out);
      expect(out.dot(rope)).toBeLessThan(0.45);
      expect(out.dot(up)).toBeLessThan(0.1);
    }
});

test("the great fall holds the picture longest", () => {
  const great = holds("fall", "deep", true);
  for (const f of forms) if (f !== "fall") expect(holds(f, "deep", true)).toBeLessThan(great);
  expect(holds("hew", "deep", true)).toBeGreaterThan(holds("hew", "deep", false));
});

/** A stand-in for the drawn hunter. */
function bearer(): Bearer {
  const hero = new Group();
  const torso = new Group();
  const hair = new Group();
  torso.add(hair);
  hero.add(torso);
  const limb = () => {};
  return {
    hero,
    torso,
    hair,
    sides: [-1, 1].map((side) => ({
      side,
      arm: limb,
      leg: limb,
      foot: new Vector3(side * 0.15, -0.8, 0),
      hand: new Vector3(side * 0.35, 0.1, 0.2),
    })),
    tools: [],
    yaw: () => hero.rotation.y,
  };
}

test("through half a minute of a real hunt the blade keeps clear and every hint suits thumbs", () => {
  const world = new World(2);
  const me = world.join()!;
  world.arm(me, "sword");
  const g = world.giant as Giant;
  const bot = createBot();
  const body = bearer();
  const scene = new Scene();
  const great = new GreatSword(scene, body);
  const lens = new PerspectiveCamera(62, 1.6, 0.3, 2000);
  const out = new Vector3();
  const tip = new Vector3();
  const hints = new Set<string>();
  const seen = new Set<string>();
  let deep = 0,
    sunk = 0,
    frames = 0,
    cued = 0;
  while (world.time < 30) {
    const input = bot(world, me);
    world.send(me.id, input);
    world.step();
    for (const e of world.events)
      if (e.type === "blow" && e.who === me.id) {
        great.hit(e.at, e.move, e.form, !!e.isTrue, e.feel, me);
        if (e.form) seen.add(e.form);
      }
    const on = me.state === "climb" ? me.on : null;
    if (on) faceNormal(on.face, on.box, out);
    else out.set(0, 0, 1);
    const isWall = !!on && out.y <= 0.55;
    body.hero.position.copy(me.pos).setY(me.pos.y + (isWall ? 0.74 : 0.93));
    if (isWall) body.hero.position.addScaledVector(out, 0.15);
    body.hero.rotation.set(0, isWall ? Math.atan2(-out.x, -out.z) : me.facing, 0, "YZX");
    body.torso.rotation.set(0.2, 0, 0);
    lens.position.copy(me.pos).addScaledVector(out, 10);
    lens.position.y += 2;
    lens.lookAt(me.pos);
    lens.fov = 62;
    great.draw(me, g, lens.position, 1 / 60, world.time);
    great.sway(lens, world, me, 1 / 60, world.time);
    great.tip(tip);
    expect(Number.isFinite(tip.x + tip.y + tip.z + lens.position.x)).toBe(true);
    frames++;
    if (great.hold.inside(body.torso.quaternion) > 0.05) deep++;
    if (on && tip.clone().sub(me.pos).dot(out) < -0.6) sunk++;
    if (swordCue(me)) cued++;
    if (frames % 10 === 0) hints.add(fightGuide(g, me, world.plateNear(me, input.look), {}));
  }
  expect(seen.size).toBeGreaterThanOrEqual(4);
  expect(deep).toBe(0);
  expect(sunk / frames).toBeLessThan(0.01);
  expect(cued).toBeGreaterThan(0);
  expect(hints.size).toBeGreaterThan(4);
  for (const hint of hints) expect(forThumbs(hint)).not.toMatch(/mouse|Space|Shift/);
}, 30000);

test("the list of controls and the lines before a hunt speak of the sword", () => {
  expect(Object.keys(SWORD_KEYS)).toHaveLength(4);
  const all = (phone: boolean) =>
    LINES.map((_, i) => lineFor(0, phone, i / LINES.length, true)).join(" ");
  expect(all(false)).toContain("great sword");
  expect(all(false)).not.toContain("seam");
  expect(all(true)).toContain("Strike");
  expect(all(true)).not.toContain("mouse");
});
