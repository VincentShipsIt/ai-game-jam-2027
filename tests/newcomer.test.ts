import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { guardLesson, openingGuide } from "../src/guide";
import { Bare } from "../src/replay";
import { type Input, idle } from "../src/sim/fighter";
import { newTown, refusal } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { eye } from "../src/sim/world";
import { nextStep } from "../src/town/goods";

/** When the lens has come down behind the hunter, for whoever waits for it. */
const CONTROL = 5.7;

/** How somebody who has never seen the game goes about it. They only know what the hint says. */
interface Newcomer {
  name: string;
  /** Seconds between a hint and doing it. */
  late: number;
  /** Seconds the hook button stays down. */
  press: number;
  /** Runs on without a look at the small ones, until a hint sends them elsewhere. */
  runs?: boolean;
  /** Radians away from the giant when they take over. */
  away?: number;
}
const NEWCOMERS: Newcomer[] = [
  { name: "reads and taps", late: 0.5, press: 0.12 },
  { name: "is slow", late: 1.2, press: 0.25 },
  { name: "holds the hook", late: 0.5, press: 4 },
  { name: "runs past the small ones", late: 0.5, press: 0.12, runs: true },
  { name: "runs past and holds", late: 0.7, press: 4, runs: true },
  { name: "looks back first", late: 0.6, press: 0.15, away: Math.PI },
  { name: "looks to the side and holds", late: 0.8, press: 3, away: 1.7 },
];
/** Nobody knows more than these words say. Another line on the screen is a mistake in the test or the game. */
const KNOWN = [
  "",
  "W to move",
  "Left mouse to hit",
  "Hold left mouse",
  "Let go!",
  "Move the mouse to look around",
  "Run to the light",
  "Aim at the light",
  "Tap right mouse to fly in",
  "Left mouse to fly in",
  "Left mouse to cut",
  "Look at a plate",
  "Let go to fly",
  "Space to get off",
];

function play(seed: number, who: Newcomer) {
  const hunt = new Bare({ commit: "dev", map: 0, seed, size: T.company.size, friends: [] });
  const { world, me } = hunt;
  world.playOpening();
  const look = new Vector3(0, 0, -1).applyAxisAngle(UP, who.away ?? 0);
  const seen: { time: number; hint: string }[] = [];
  const at = { hook: -1, fly: -1, cut: -1 };
  const to = new Vector3();
  let pressed = -9;
  let hint = "";
  let since = 0;
  while (world.time < CONTROL + 60 && at.cut < 0 && !world.opening!.isOver) {
    const opening = world.opening!;
    const input: Input = idle();
    const from = eye(me, new Vector3());
    if (world.time > CONTROL) {
      const { light } = opening;
      const aimed = world.aimAt(from, look, me.rig.range)?.plate;
      const near = world.plateNear(me, look);
      const isLost = !!light && look.angleTo(to.copy(light).sub(from)) > 0.6;
      seen.push({
        time: world.time,
        hint: openingGuide(opening, me, near, aimed, isLost),
      });
      let now = hint;
      while (seen.length && seen[0].time <= world.time - who.late) now = seen.shift()!.hint;
      expect(KNOWN).toContain(now);
      if (now !== hint) since = world.time;
      hint = now;
      /** Hands turn the view this far in one step. */
      const turn = (p: Vector3) => {
        to.copy(p).sub(from).normalize();
        const angle = look.angleTo(to);
        if (angle < 1e-4) return;
        const k = Math.min(1, (1.6 * T.step) / angle);
        if (angle > 3) look.applyAxisAngle(UP, 1.6 * T.step);
        else look.lerp(to, k).normalize();
      };
      const isOn = (every: number) => (world.time - since) % every < 0.1;
      const runt = opening.runts.standing.sort(
        (p, q) => p.pos.distanceTo(me.pos) - q.pos.distanceTo(me.pos),
      )[0];
      if (hint === "W to move") input.y = 1;
      if (/to hit|^Hold left/.test(hint)) {
        if (who.runs) input.y = 1;
        else {
          if (runt) turn(to.copy(runt.pos).setY(1).clone());
          input.strike = hint.startsWith("Hold") || isOn(0.4);
        }
      }
      if (hint === "" && me.state === "ground") input.y = 1;
      if (/the light$|look around/.test(hint) && light) turn(light);
      if (hint === "Run to the light") input.y = 1;
      if (hint === "Look at a plate") {
        const [p] = world.giant.plates
          .filter((q) => !q.broken)
          .sort((p, q) => p.box.pos.distanceTo(from) - q.box.pos.distanceTo(from));
        turn(p.box.pos);
      }
      if (hint.startsWith("Tap right") && world.time > pressed + who.press + 0.8)
        pressed = world.time;
      input.hook = world.time < pressed + who.press && hint !== "Let go to fly";
      if (/to fly in$|to cut$/.test(hint) && hint.startsWith("Left")) input.strike = isOn(0.35);
      if (hint === "Space to get off") input.dodge = isOn(0.6);
    }
    input.look.copy(look);
    world.send(me.id, input);
    hunt.advance();
    if (at.hook < 0 && me.hook?.plate) at.hook = world.time - CONTROL;
    if (at.fly < 0 && me.state === "zip") at.fly = world.time - CONTROL;
    for (const e of world.events)
      if (at.cut < 0 && e.type === "blow" && e.who === me.id && e.on === "armour")
        at.cut = world.time - CONTROL;
  }
  return at;
}
const UP = new Vector3(0, 1, 0);

for (const who of NEWCOMERS)
  test(`a newcomer who ${who.name} hooks, flies and cuts a plate within a minute`, () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { hook, fly, cut } = play(seed, who);
      const told = `seed ${seed}: hook ${hook.toFixed(1)}, fly ${fly.toFixed(1)}, cut ${cut.toFixed(1)}`;
      if (process.env.TELL) console.info(who.name, told);
      for (const time of [hook, fly, cut]) expect(time, told).toBeGreaterThan(0);
      expect(cut, told).toBeLessThan(60);
    }
  });

test("inside, each thing about the guards stays until it was done, one at a time", () => {
  const none = { hits: 0, hurts: 0, dodges: 0, hooks: 0 };
  const first = guardLesson({ ...none, hits: 2 }, 0);
  const second = guardLesson({ ...none, hits: 3 }, 0);
  const third = guardLesson({ ...none, hits: 3, dodges: 1 }, 0);
  // Who is struck before they hit anything learns to dodge first.
  expect(guardLesson({ ...none, hurts: 1 }, 0)).toBe(second);
  expect(guardLesson({ ...none, hurts: 1, dodges: 1 }, 0)).toBe(first);
  expect(new Set([first, second, third, ""]).size).toBe(4);
  expect(guardLesson({ ...none, hits: 3, dodges: 1, hooks: 1 }, 0)).toBe("");
  expect(guardLesson(none, 1)).toBe("");
});

test("the village always names one next thing, and never one you cannot pay for", () => {
  const town = newTown(0);
  expect(nextStep(town).text).toContain("Breakpalm walks toward your town");
  town.hunts = 1;
  // A lost hunt with two plates.
  town.goods.bronze = 60;
  expect(nextStep(town).text).toStartWith("Build the longhouse first");
  expect(nextStep(town).build).toBe("longhouse");
  expect(refusal(town, "longhouse")).toBe("");
  town.goods = { ...town.goods, timber: 0, stone: 0, bronze: 0 };
  expect(nextStep(town).text).toContain("Bring it down");
  expect(nextStep(town).build).toBeUndefined();
  town.round.phase = "gather";
  expect(nextStep(town)).toMatchObject({ go: "Go to the shore" });
  expect(nextStep(town).text).toContain("portal to Keelpicker");
  town.round.phase = "portal";
  expect(nextStep(town).text).toContain("Keelpicker waits");
  town.round.map = 2;
  expect(nextStep(town).text).not.toContain("undefined");
});
