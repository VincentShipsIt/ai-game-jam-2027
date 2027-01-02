/**
 * How calmly the duel's camera turns: `bun e2e/duel/camera.ts [hurry in degrees a second ...]`.
 * Runs without a browser.
 */
import { Vector3 } from "three";
import { DuelCamera, FRAME } from "../../src/render/duel-camera";
import { Duel } from "../../src/sim/duel";
import { createDuelBot } from "../../src/sim/duel-bot";
import { idle } from "../../src/sim/fighter";
import { T } from "../../src/sim/tuning";

const dt = T.step;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const heading = (c: DuelCamera) => Math.atan2(c.look.x, c.look.z);
const p = new Vector3();
const seen = (c: DuelCamera, at: Vector3, h: number) => {
  p.set(at.x, at.y + h, at.z).applyMatrix4(c.lens.matrixWorldInverse);
  if (p.z > -c.lens.near) return false;
  p.applyMatrix4(c.lens.projectionMatrix);
  return Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
};

/** Whole fights without a hand on the view. */
export function fights(aspect = 16 / 9, seeds = 6) {
  let worst = 0;
  let both = 0;
  let hunter = 0;
  let n = 0;
  let lost = 0;
  let longest = 0;
  for (const style of ["dodges", "parries"] as const)
    for (let s = 1; s <= seeds; s++) {
      const d = new Duel(s);
      const bot = createDuelBot(style, s);
      const c = new DuelCamera();
      c.size(aspect);
      c.follow(d, dt);
      for (let i = 0; i < 60 * 20; i++) {
        d.send(0, bot(d));
        d.step();
        const fresh = d.events.some((e) => e.type === "next");
        if (fresh) c.reset();
        const was = heading(c);
        c.follow(d, dt);
        if (!fresh) worst = Math.max(worst, Math.abs(wrap(heading(c) - was)) / dt);
        if (!d.lock.on) continue;
        n++;
        const me = seen(c, d.me.pos, 0) && seen(c, d.me.pos, 1.8);
        const it = seen(c, d.beast.pos, 0.8);
        if (me) hunter++;
        if (me && it) both++;
        lost = it ? 0 : lost + dt;
        longest = Math.max(longest, lost);
      }
    }
  return { worst: (worst * 180) / Math.PI, both: both / n, hunter: hunter / n, longest };
}

export function staged(gap = 4) {
  const d = new Duel(1);
  d.me.pos.set(0, 0, 0);
  d.beast.pos.set(0, 0, -gap);
  d.beast.set("drift");
  d.beast.patience = 1e9;
  const c = new DuelCamera();
  c.size(16 / 9);
  const step = () => {
    const at = d.beast.pos.clone();
    d.send(0, { ...idle(), look: c.look.clone() });
    d.step();
    d.beast.pos.copy(at);
    d.me.pos.set(0, 0, 0);
    c.follow(d, dt);
  };
  for (let i = 0; i < 120; i++) step();
  return { d, c, step };
}

/** Seconds in which the view turned against the hand while the monster circled the other way. */
export function against(way: 1 | -1) {
  const { d, c, step } = staged();
  let bad = 0;
  let a = 0;
  for (let i = 0; i < 50; i++) {
    // The hand turns right (way 1), which lowers the heading. The monster goes left.
    a += way * 1.5 * dt;
    d.beast.pos.set(-Math.sin(a) * 4, 0, -Math.cos(a) * 4);
    const was = heading(c);
    c.turn(way * 0.8 * dt, 0, true);
    step();
    if (wrap(heading(c) - was) * way > 1e-6) bad += dt;
  }
  return bad;
}

/** The monster leaps past the hunter. Fastest turn, and seconds until it is seen again. */
export function leap() {
  const { d, c, step } = staged(5);
  let worst = 0;
  let out = 0;
  let kept = true;
  for (let i = 0; i < 60 * 6; i++) {
    // Straight over the hunter to the other side.
    if (i < 15) d.beast.pos.set(0.3, 0, -5 + (i / 14) * 10);
    const was = heading(c);
    step();
    worst = Math.max(worst, Math.abs(wrap(heading(c) - was)) / dt);
    if (!seen(c, d.beast.pos, 0.8)) out += dt;
    kept &&= seen(c, d.me.pos, 0) && seen(c, d.me.pos, 1.8);
  }
  return { worst: (worst * 180) / Math.PI, out, kept };
}

/** The target changes to one standing 100 degrees aside. */
export function change() {
  const { d, c } = staged(6);
  const other = Object.create(d.beast) as typeof d.beast;
  Object.defineProperty(other, "pos", { value: new Vector3(6, 0, 1) });
  d.lock.on = other;
  let worst = 0;
  let back = 0;
  for (let i = 0; i < 60 * 5; i++) {
    const was = heading(c);
    d.lock.on = other;
    c.follow(d, dt);
    worst = Math.max(worst, Math.abs(wrap(heading(c) - was)) / dt);
    if (!seen(c, other.pos, 0.8)) back = (i + 1) * dt;
  }
  return { worst: (worst * 180) / Math.PI, back };
}

/** A player who circles the monster at a run, 4 m off, for three seconds. */
export function circle() {
  const { d, c } = staged(4);
  let out = 0;
  for (let i = 0; i < 180; i++) {
    d.send(0, { ...idle(), x: 1, look: c.look.clone() });
    d.step();
    d.beast.pos.set(0, 0, -4);
    c.follow(d, dt);
    if (!seen(c, d.beast.pos, 0.8)) out += dt;
  }
  return out;
}

if (import.meta.main) {
  const f = (x: number) => x.toFixed(2);
  const speeds = process.argv.slice(2).map(Number);
  for (const s of speeds.length ? speeds : [0]) {
    if (s) Object.assign(FRAME, { hurry: (s * Math.PI) / 180 });
    const r = fights();
    const u = fights(390 / 844, 3);
    const l = leap();
    console.log(
      `limit ${s || "-"}: worst ${f(r.worst)} deg/s, both seen ${f(r.both * 100)}%, hunter ${f(r.hunter * 100)}%, longest lost ${f(r.longest)} s | upright both ${f(u.both * 100)}% | leap worst ${f(l.worst)} deg/s, out ${f(l.out)} s, hunter kept ${l.kept} | change worst ${f(change().worst)} deg/s, back after ${f(change().back)} s | circling out ${f(circle())} s | against hand ${f(against(1) + against(-1))} s`,
    );
  }
}
