import { Vector3 } from "three";
import { createBot } from "../../src/sim/bot";
import { type Box, random } from "../../src/sim/boxes";
import { type Fighter, type Input, idle } from "../../src/sim/fighter";
import { createHushbillBot } from "../../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../../src/sim/keelpicker-bot";
import { createSwingBot } from "../../src/sim/swing-bot";
import { trialOf } from "../../src/sim/trials";
import { eye, type World } from "../../src/sim/world";

export type Player = (world: World, me: Fighter) => Input;

/** Who plays against each giant. */
export function playersFor(map: number, giant?: string): string[] {
  return map === 2 && !giant ? ["bot", "swing", "wild"] : ["bot", "bot2", "swing", "wild"];
}

export function player(name: string, map: number, seed: number, giant?: string): Player {
  if (name === "wild") return wild(seed * 7919 + map);
  if (name === "swing") return createSwingBot(seed % 2 ? 1 : -1);
  if (name !== "bot" && name !== "bot2") throw new Error(`Unknown player ${name}`);
  const other = name === "bot2";
  const trial = trialOf(giant);
  if (trial) return trial.bot(other);
  if (map === 2) return createHushbillBot();
  if (map === 1) return createKeelpickerBot(other);
  return createBot(other);
}

type Plan = "hook" | "charge" | "circle" | "dive" | "wander";
const PLANS: Plan[] = ["hook", "hook", "charge", "charge", "circle", "circle", "dive", "wander"];

/** Plays like someone who tries everything: throws anywhere, lets go at odd moments, rams the giant. */
export function wild(seed: number): Player {
  const rand = random(seed);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const pick = <V>(all: readonly V[]) => all[Math.floor(rand() * all.length)];
  const from = new Vector3();
  const to = new Vector3();
  const way = new Vector3();
  const out = new Vector3();
  const spot = new Vector3();
  let plan: Plan = "hook";
  let left = 0;
  let target: Box | null = null;
  let hold = 0;
  let wait = 0;
  let x = 0,
    y = 0;
  let steer = 0;
  let reel = 0;
  let strike = 0;
  let turn = 1;
  let leapAt = -1;
  let after = -1;
  let was = "";
  let spent = 0;
  let wander = 0;
  let stuck = 0;

  return (world, me) => {
    const input = idle();
    const g = world.giant;
    const dt = 1 / 60;
    eye(me, from);
    left -= dt;
    wait -= dt;
    hold -= dt;
    steer -= dt;
    strike -= dt;
    spent = me.state === was ? spent + dt : 0;
    if (me.state !== was) {
      if (me.state === "climb") left = Math.min(left, between(0.3, 4));
      if (me.state === "zip") leapAt = rand() < 0.5 ? between(0.05, 1.2) : -1;
      if (me.state === "air") after = rand() < 0.5 ? between(0.05, 0.8) : -1;
      was = me.state;
    }
    const inReach = g.parts.filter((b) => b.pos.distanceTo(from) < me.rig.range + b.half.length());
    if (left <= 0 || !target) {
      plan = pick(PLANS);
      left = between(1.5, 5);
      turn = rand() < 0.5 ? 1 : -1;
      const pool = inReach.length ? inReach : g.parts;
      const legs = pool.filter((b) => b.half.y > b.half.x * 1.3);
      const plates = g.plates.filter((p) => !p.broken && p.box.pos.distanceTo(from) < 90);
      if (plan === "circle" && legs.length) target = pick(legs);
      else if (plan === "charge") {
        // The part that moves fastest of a few.
        const speed = (b: Box) => b.pos.distanceTo(b.prevPos);
        target = [pick(pool), pick(pool), pick(pool)].sort((a, b) => speed(b) - speed(a))[0];
      } else if (plates.length && rand() < 0.4) target = pick(plates).box;
      else target = pick(pool);
      spot.set(between(-1, 1), between(-1, 1), between(-1, 1)).multiply(target.half);
      if (plan === "dive") spot.y = target.half.y;
      wander = between(0, Math.PI * 2);
    }
    if (steer <= 0) {
      steer = between(0.3, 1.6);
      x = pick([-1, 0, 0, 1]);
      y = pick([-1, 0, 1, 1]);
      reel = pick([-1, 0, 0, 1, 1]);
    }
    target.toWorld(spot, to);
    input.look.subVectors(to, from).normalize();
    const go = (dir: Vector3) => {
      const flat = Math.hypot(input.look.x, input.look.z) || 1;
      const lx = input.look.x / flat,
        lz = input.look.z / flat;
      input.y = dir.x * lx + dir.z * lz;
      input.x = -dir.x * lz + dir.z * lx;
    };
    out.subVectors(me.pos, target.pos).setY(0);
    const far = out.length();
    out.divideScalar(far || 1);
    const around = way.set(out.z * turn, 0, -out.x * turn);
    const throwAt = (held: number) => {
      if (wait > 0 || me.held.hook) return;
      hold = held;
      wait = between(0.15, 0.6);
      input.hook = true;
    };
    const anyHold = () => (plan === "charge" || rand() < 0.3 ? 0 : between(0.25, 3));
    input.hook = hold > 0;

    switch (me.state) {
      case "ground": {
        const body = Math.hypot(me.pos.x - g.body.x, me.pos.z - g.body.z);
        if (plan === "wander" && body < 90) {
          input.look.set(Math.sin(wander), 0, Math.cos(wander));
          input.y = 1;
          if (rand() < 0.01) input.dodge = true;
          break;
        }
        if (!inReach.length) {
          input.look.subVectors(g.body, me.pos).setY(0).normalize();
          input.y = 1;
          break;
        }
        input.y = 1;
        if (world.aimAt(from, input.look, me.rig.range)) throwAt(anyHold());
        else if (spent > 1.5) left = 0;
        break;
      }
      case "zip":
        input.hook = false;
        if (leapAt > 0 && spent > leapAt) input.dodge = true;
        if (rand() < 0.01) input.strike = true;
        break;
      case "swing":
      case "tether":
        if (plan === "circle") go(around.addScaledVector(out, (16 - far) / 10).normalize());
        else if (plan === "charge") go(out.negate());
        else {
          input.x = x;
          input.y = y;
        }
        input.dodge = reel > 0 || plan === "charge" || plan === "dive" || me.pos.y < 4;
        input.brace = !input.dodge && reel < 0;
        if (plan === "charge" && me.vel.length() > 45 && me.vel.dot(input.look) > 0.6) hold = 0;
        if (me.state === "tether" && rand() < 0.02) strike = 0.05;
        if (spent > 6) hold = 0;
        input.hook = hold > 0;
        break;
      case "air":
        if (plan === "circle") go(around);
        else if (plan === "charge" || plan === "dive") go(out.negate());
        else {
          input.x = x;
          input.y = y;
        }
        if (after > 0 && spent > after) {
          after = -1;
          strike = plan === "dive" || rand() < 0.4 ? 0.6 : 0.05;
          if (plan === "dive") input.look.setY(-0.8).normalize();
        }
        if (strike > 0 && plan === "dive") input.look.setY(-0.8).normalize();
        if (!me.hook && strike <= 0 && spent > 0.3 && (me.vel.y < 0 || rand() < 0.03)) {
          if (!world.aimAt(from, input.look, me.rig.range) && inReach.length) {
            target = pick(inReach);
            spot.set(between(-1, 1), between(-0.5, 1), between(-1, 1)).multiply(target.half);
            input.look.subVectors(target.toWorld(spot, to), from).normalize();
          }
          throwAt(anyHold());
        }
        break;
      case "climb":
        input.x = x;
        input.y = plan === "dive" ? 1 : y;
        if (rand() < 0.03) strike = rand() < 0.3 ? 0.7 : 0.05;
        if (left < 0.5 && !me.held.dodge) {
          if (rand() < 0.6) {
            input.dodge = true;
            left = 0;
          } else {
            const others = inReach.filter((b) => b !== me.on?.box);
            if (others.length) {
              target = pick(others);
              spot.set(0, 0, 0);
              input.look.subVectors(target.pos, from).normalize();
              throwAt(anyHold());
            }
            if (spent > 6) input.dodge = true;
          }
        }
        stuck = me.vel.lengthSq() < 1 ? stuck + dt : 0;
        if (spent > 8 || stuck > 1.5) input.dodge = !me.held.dodge;
        break;
    }
    input.strike = strike > 0;
    if (rand() < 0.0005) input.call = true;
    return input;
  };
}
