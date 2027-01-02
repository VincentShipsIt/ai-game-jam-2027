import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { against, change, leap, staged } from "../e2e/duel/camera";
import { DuelCamera, FRAME } from "../src/render/duel-camera";
import { Duel } from "../src/sim/duel";
import { createDuelBot } from "../src/sim/duel-bot";
import { type Input, idle } from "../src/sim/fighter";
import { T } from "../src/sim/tuning";

function seen(aspect: number, gap: number) {
  const d = new Duel(1);
  d.me.pos.set(0, 0, 0);
  d.beast.pos.set(0, 0, -gap);
  d.beast.set("drift");
  d.beast.patience = 1e9;
  const cam = new DuelCamera();
  cam.size(aspect);
  let moved = false;
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds / T.step)); i++) {
      if (!moved) d.beast.pos.set(0, 0, -gap);
      d.send(0, { ...idle(), look: cam.look.clone(), ...input });
      d.step();
      cam.follow(d, T.step);
    }
  };
  play(1);
  return {
    d,
    cam,
    play,
    move: () => {
      moved = true;
    },
  };
}
const on = (cam: DuelCamera, x: number, y: number, z: number) =>
  new Vector3(x, y, z).project(cam.lens);
function points(cam: DuelCamera, d: Duel) {
  const m = d.me.pos;
  const b = d.beast.pos;
  const rx = -cam.look.z * 2.2;
  const rz = cam.look.x * 2.2;
  return [
    on(cam, m.x, m.y, m.z),
    on(cam, m.x, m.y + 1.8, m.z),
    on(cam, b.x + rx, 1, b.z + rz),
    on(cam, b.x - rx, 1, b.z - rz),
    on(cam, b.x, 0, b.z),
    on(cam, b.x, 2.6, b.z),
  ];
}
const inside = (p: Vector3) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
const heading = (cam: DuelCamera) => Math.atan2(cam.look.x, cam.look.z);

test("the camera stands close behind the shoulder and holds both whole", () => {
  for (const aspect of [1.6, 390 / 844])
    for (const gap of [2.2, 4, 11]) {
      const { d, cam } = seen(aspect, gap);
      const all = points(cam, d);
      for (const p of all) expect(inside(p)).toBe(true);
      if (aspect > 1) {
        // The hunter does not hide the middle of the monster.
        expect(all[4].x - all[0].x).toBeGreaterThan(0.25);
        const e = cam.lens.position;
        const far = Math.hypot(e.x - d.me.pos.x, e.z - d.me.pos.z);
        expect(far).toBeGreaterThan(4.4);
        expect(far).toBeLessThan(5.3);
        const share = (all[1].y - all[0].y) / 2;
        expect(share).toBeGreaterThan(0.28);
        expect(share).toBeLessThan(0.42);
      }
    }
});

test("through a whole fight both stay in the picture", () => {
  for (const [aspect, style, seed] of [
    [1.6, "dodges", 3],
    [390 / 844, "dodges", 3],
    [1.6, "parries", 7],
    [390 / 844, "parries", 4],
  ] as const) {
    const d = new Duel(seed);
    const bot = createDuelBot(style, seed);
    const cam = new DuelCamera();
    cam.size(aspect);
    let out = 0;
    let n = 0;
    for (let i = 0; i < 60 * 20; i++) {
      d.send(0, bot(d));
      d.step();
      if (d.events.some((e) => e.type === "next")) cam.reset();
      cam.follow(d, T.step);
      if (!d.lock.on) continue;
      n++;
      if (!points(cam, d).slice(0, 5).every(inside)) out++;
    }
    expect(out / n).toBeLessThan(0.05);
  }
});

test("during a blow the camera does not turn by itself", () => {
  const { d, cam, play, move } = seen(1.6, 3);
  move();
  play(0.05, { strike: true });
  play(T.step);
  expect(d.me.moves.act).not.toBeNull();
  const was = cam.lens.quaternion.clone();
  d.beast.pos.x += 2;
  play(0.1);
  expect(d.me.moves.act).not.toBeNull();
  expect(cam.lens.quaternion.angleTo(was)).toBeLessThan(1e-6);
  play(1);
  expect(cam.lens.quaternion.angleTo(was)).toBeGreaterThan(0.2);
});

test("the player turns the view, and held on it comes back", () => {
  const { cam, play } = seen(1.6, 4);
  const hold = () => play(T.step);
  for (let i = 0; i < 120; i++) hold();
  const was = heading(cam);
  cam.turn(0.5, 0, true);
  for (let i = 0; i < 20; i++) hold();
  expect(Math.abs(heading(cam) - was)).toBeGreaterThan(0.15);
  for (let i = 0; i < 60 * (FRAME.wait + 3); i++) hold();
  expect(Math.abs(heading(cam) - was)).toBeLessThan(0.05);
  // Let go, the view stays where the player put it.
  play(T.step, { target: true });
  play(2);
  const free = heading(cam);
  cam.turn(1, 0, false);
  play(2);
  const turned = free - heading(cam);
  expect(Math.atan2(Math.sin(turned), Math.cos(turned))).toBeCloseTo(1, 1);
});

test("head and feet stay in the picture from the rise through the dive to the landing", () => {
  for (const aspect of [16 / 9, 390 / 844])
    for (const every of [1, 2])
      for (const cuts of [0, 2]) {
        const { d, cam, play, move } = seen(aspect, 3);
        move();
        for (let i = 0; i < 2; i++) {
          play(0.05, { strike: true });
          play(0.3);
        }
        const script: [number, Partial<Input>][] = [
          [1, { up: true }],
          [1, { strike: true }],
          [24, {}],
        ];
        for (let i = 0; i < cuts; i++) script.push([3, { strike: true }], [15, {}]);
        script.push([20, { strike: true }], [50, {}]);
        let n = 0;
        let dived = false;
        for (const [steps, input] of script)
          for (let i = 0; i < steps; i++) {
            d.send(0, { ...idle(), look: cam.look.clone(), ...input });
            d.step();
            if (d.events.some((e) => e.type === "blow" && e.move === "dive")) dived = true;
            if (++n % every) continue;
            cam.follow(d, T.step * every);
            const m = d.me.pos;
            const b = d.beast.pos;
            const where = [aspect.toFixed(2), every, cuts, n].join(" ");
            for (const [x, y, z] of [
              [m.x, m.y, m.z],
              [m.x, m.y + 1.9, m.z],
              [b.x, b.y, b.z],
              [b.x, b.y + 1.5, b.z],
            ]) {
              const p = on(cam, x, y, z);
              expect([where, Math.abs(p.y) < 0.95 && Math.abs(p.x) < 1]).toEqual([where, true]);
            }
          }
        expect(dived).toBe(true);
        expect(d.me.state).toBe("ground");
      }
});

const limit = (FRAME.hurry * 180) / Math.PI + 0.5;

test("the view never turns against the hand, left or right", () => {
  expect(against(1)).toBe(0);
  expect(against(-1)).toBe(0);
  // And stays with the hand for a moment after.
  const { d, c, step } = staged();
  c.turn(0.3, 0.05, true);
  step();
  const was = c.lens.quaternion.clone();
  d.beast.pos.x += 2;
  for (let i = 0; i < (FRAME.wait - 0.1) * 60; i++) step();
  expect(c.lens.quaternion.angleTo(was)).toBeLessThan(1e-6);
});

test("after a leap past the hunter the view turns calmly and keeps the hunter", () => {
  const l = leap();
  expect(l.worst).toBeLessThan(limit);
  expect(l.kept).toBe(true);
  expect(l.out).toBeLessThan(3);
});

test("a change of target turns the view calmly", () => {
  const r = change();
  expect(r.worst).toBeLessThan(limit);
  expect(r.worst).toBeGreaterThan(30);
  expect(r.back).toBeLessThan(2.5);
});

test("turning far away lets go of the target, and the view never rolls", () => {
  const { c, step } = staged();
  c.turn(0.6, 0, true);
  step();
  expect(c.letsGo).toBe(false);
  const was = heading(c);
  c.turn(0.8, 0, true);
  step();
  expect(c.letsGo).toBe(true);
  const turned = was - heading(c);
  expect(Math.atan2(Math.sin(turned), Math.cos(turned))).toBeCloseTo(0.8, 3);
  const right = new Vector3(1, 0, 0).applyQuaternion(c.lens.quaternion);
  expect(Math.abs(right.y)).toBeLessThan(1e-6);
});

test("upright and close, the hunter stands clear of the monster", () => {
  const { d, cam } = seen(390 / 844, 2.5);
  const m = d.me.pos;
  const b = d.beast.pos;
  const head = on(cam, m.x, 1.7, m.z);
  const chest = on(cam, b.x, 0.6, b.z);
  // Either above the hunter's head or well beside it.
  expect(chest.y > head.y - 0.05 || Math.abs(chest.x - head.x) > 0.4).toBe(true);
});
