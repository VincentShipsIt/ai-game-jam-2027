import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import { type Object3D, Quaternion, Scene, Vector3 } from "three";
import { GiantLook } from "../src/render/giant";
import { HunterLook } from "../src/render/hunter";
import { HEAVY, held, kickback, LIGHT, rocking, weightOf } from "../src/render/look/weight";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { World } from "../src/sim/world";

const DT = 1 / 60;
const turned = (o: Object3D) => o.rotation.y;

/** A hunter who clings to a leg, drawn after every rule step as the page does it. */
function fight() {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const g = world.giant as Giant;
  Object.assign(world, { decide: () => {} });
  const look = new Vector3(0, 0, -1);
  const drawn = new HunterLook(new Scene(), world);
  const plate = g.plateAt("thigh");
  me.on = {
    box: plate.part,
    face: { axis: 2, sign: 1 },
    local: new Vector3(3, -5, plate.part.half.z),
  };
  me.state = "climb";
  plate.part.toWorld(me.on.local, me.pos);
  look.copy(plate.box.pos).sub(me.pos).normalize();
  /** One step and one picture. True when a blow landed in it. */
  const step = (input: Partial<Input> = {}) => {
    world.send(me.id, { ...idle(), look, ...input });
    world.step();
    let landed = false;
    for (const e of world.events)
      if (e.type === "blow") {
        drawn.hit(e.move, e.feel === "dull");
        landed = true;
      }
    drawn.draw(world, me, look, me.pos.clone().setZ(me.pos.z + 9), DT, world.time);
    return landed;
  };
  for (let i = 0; i < 20; i++) step();
  const until = (input: Partial<Input> = {}) => {
    for (let i = 0; i < 60; i++) if (step(input)) return;
    throw new Error("No blow landed");
  };
  const tools = Reflect.get(drawn, "tools") as { at: Vector3 }[];
  const torso = Reflect.get(drawn, "torso") as Object3D;
  return { world, step, until, hand: tools[0].at, torso, plate, drawn, me, look };
}

test("in a light blow only the arm stays in the cut, and the shoulders go on", () => {
  const { world, step, until, hand, torso } = fight();
  step({ strike: true });
  until();
  const shoulders = turned(torso);
  const time = world.time;
  step();
  const at = hand.clone();
  step();
  expect(hand.distanceTo(at)).toBeLessThan(0.03);
  expect(Math.abs(turned(torso) - shoulders)).toBeGreaterThan(0.08);
  expect(world.time - time).toBeCloseTo(2 * DT, 6);
  for (let i = 0; i < 3; i++) step();
  expect(hand.distanceTo(at)).toBeGreaterThan(0.1);
});

test("a heavy blow winds shoulders and hips back, stops with the arm, and recoils", () => {
  const { step, until, torso, plate } = fight();
  // Whole armour turns a heavy blow away.
  plate.tear = plate.toughness * 0.5;
  for (let i = 0; i < 12; i++) step({ strike: true });
  const before = torso.rotation.clone();
  for (let i = 0; i < 20; i++) step({ strike: true });
  expect(Math.abs(torso.rotation.y - before.y)).toBeGreaterThan(0.3);
  expect(torso.rotation.x).toBeLessThan(before.x - 0.3);
  until();
  // The body swings into the cut in a picture or two, and then stands.
  for (let i = 0; i < 3; i++) step();
  const stopped = torso.rotation.x;
  step();
  expect(Math.abs(torso.rotation.x - stopped)).toBeLessThan(0.04);
  let least = stopped;
  for (let i = 0; i < 12; i++) {
    step();
    least = Math.min(least, torso.rotation.x);
  }
  expect(least).toBeLessThan(stopped - 0.1);
});

test("a struck plate stands still, rocks about the spot that was struck, and comes home", () => {
  const world = new World(1, 0, 1);
  const g = world.giant as Giant;
  const scene = new Scene();
  const look = new GiantLook(scene, g, () => {}, true);
  const plate = g.plateAt("thigh");
  const armour = Reflect.get(look, "armour") as object;
  const pieces = Reflect.get(armour, "plates") as Map<unknown, { group: Object3D }>;
  const { group } = pieces.get(plate)!;
  const most = (from: Quaternion, seconds: number) => {
    let far = 0;
    for (let t = 0; t < seconds; t += DT) {
      look.draw(DT, 0);
      far = Math.max(far, group.quaternion.angleTo(from));
    }
    return far;
  };
  for (let i = 0; i < 90; i++) look.draw(DT, 0);
  const rest = group.quaternion.clone();
  const at = plate.box.toWorld(new Vector3(0, -4, plate.box.half.z), new Vector3());
  const spot = group.worldToLocal(at.clone());
  look.rock(plate, at, at.clone().setZ(at.z + 5), HEAVY);
  look.draw(DT, 0);
  const held = group.quaternion.clone();
  expect(held.angleTo(rest)).toBeGreaterThan(0.005);
  expect(most(held, 0.05)).toBeLessThan(1e-6);
  const far = most(rest, 0.15);
  expect(far).toBeGreaterThan(0.03);
  expect(far).toBeLessThan(HEAVY.rock + 0.001);
  group.updateMatrixWorld(true);
  expect(group.localToWorld(spot).distanceTo(at)).toBeLessThan(0.1);
  most(rest, 0.2);
  expect(group.quaternion.angleTo(rest)).toBeLessThan(0.001);
});

test("the arm stands for the hold and then goes on, and a glancing blow does not stick", () => {
  expect(held(0.05, 0.06, LIGHT.hold)).toBe(0.05);
  expect(held(0.1, 0.06, LIGHT.hold)).toBe(0.06);
  expect(held(0.16, 0.06, LIGHT.hold)).toBeCloseTo(0.11);
  expect(weightOf("quick", true).hold).toBe(0);
  expect(weightOf("dive", false)).toBe(HEAVY);
  expect(kickback(1 / 3)).toBeCloseTo(1);
  expect(rocking(HEAVY.hold + HEAVY.recoil, HEAVY)).toBeCloseTo(0);
});

test("the trail of a blow stays faint once something brighter shows, until the next blow", () => {
  const { step, until, drawn } = fight();
  const faint = () => Reflect.get(Reflect.get(drawn, "blow") as object, "isDim");
  step({ strike: true });
  until();
  drawn.dim();
  for (let i = 0; i < 5; i++) step();
  expect(faint()).toBe(true);
  step({ strike: true });
  until();
  expect(faint()).toBe(false);
});

test("a dive draws up the knees and takes 0.15 s to turn head first", () => {
  const { world, me, step, drawn, plate, look } = fight();
  me.on = null;
  me.state = "air";
  me.airTime = 1;
  me.pos.copy(plate.box.pos).add(new Vector3(-6, 30, 22));
  look.copy(plate.box.pos).sub(me.pos).normalize();
  me.vel.set(0, -2, 0);
  const hero = Reflect.get(drawn, "hero") as Object3D;
  const feet = Reflect.get(drawn, "sides") as { foot: Vector3 }[];
  for (let i = 0; i < 60 && me.moves.act?.move !== "dive"; i++) step({ strike: true });
  expect(me.moves.act?.isCarried).toBe(true);
  const from = world.time;
  const upright = hero.rotation.x;
  const before = new Quaternion();
  let knees = -9;
  let fastest = 0;
  const turns: number[] = [];
  while (me.moves.act?.isCarried && turns.length < 14) {
    before.copy(hero.quaternion);
    step({ strike: true });
    fastest = Math.max(fastest, before.angleTo(hero.quaternion));
    knees = Math.max(knees, (feet[0].foot.y + feet[1].foot.y) / 2);
    turns.push(hero.rotation.x - upright);
  }
  expect(world.time - from).toBeGreaterThan(0.15);
  expect(turns[1]).toBeLessThan(0.5);
  expect(turns[9]).toBeGreaterThan(1.8);
  expect(knees).toBeGreaterThan(-0.35);
  expect(fastest).toBeLessThan(0.5);
});
