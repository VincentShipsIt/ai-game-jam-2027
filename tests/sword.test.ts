import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { fightGuide } from "../src/guide";
import { type Axis, type Box, type Face, faceNormal } from "../src/sim/boxes";
import { type Input, idle } from "../src/sim/fighter";
import { isGear, newGear } from "../src/sim/gear";
import type { Giant, Plate } from "../src/sim/giant";
import { FALL, SWORD, Sword } from "../src/sim/sword";
import { T } from "../src/sim/tuning";
import { CUTTERS } from "../src/sim/weapons";
import { eye, World, type WorldEvent } from "../src/sim/world";
import { alone, good, hunt, oneButton } from "./players";

const [CRACKS, LOOSENS] = T.stages;

/** One hunter with the sword and a Breakpalm that never strikes back. */
function fight() {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  world.arm(me, "sword");
  const sword = me.wield!;
  const g = world.giant as Giant;
  const own = world as unknown as { attach(f: unknown, b: Box, l: Vector3, face: Face): void };
  Object.assign(world, { decide: () => {} });
  const events: WorldEvent[] = [];
  const look = new Vector3(0, 0, -1);
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      world.send(me.id, { ...idle(), look: look.clone(), ...input });
      world.step();
      events.push(...world.events);
    }
  };
  const until = (done: () => boolean, input: Partial<Input> = {}, most = 8) => {
    for (let i = 0; i < most * 60 && !done(); i++) play(T.step, input);
    expect(done()).toBe(true);
  };
  const face = (p: Vector3) => look.copy(p).sub(eye(me, new Vector3())).normalize();
  const cling = (box: Box, local: Vector3, on: Face) => {
    own.attach(me, box, local, on);
    play(0.1);
  };
  const on = (i: number, y = -3) => {
    const plate = g.plates[i];
    const side = plate.side ? 1 : -1;
    if (plate.kind === "shoulder")
      cling(plate.part, new Vector3(0, 9 + y, 0), { axis: 0, sign: side });
    else cling(plate.part, new Vector3(side * 3, y, 0), { axis: 2, sign: 1 });
    face(plate.box.pos);
    return plate;
  };
  /** On top of a part of the body. */
  const atop = (box: Box) => {
    let best: Face = { axis: 1, sign: 1 };
    let most = -2;
    for (const axis of [0, 1, 2] as Axis[])
      for (const sign of [1, -1] as const) {
        const y = faceNormal({ axis, sign }, box, new Vector3()).y;
        if (y > most) [best, most] = [{ axis, sign }, y];
      }
    cling(box, new Vector3(), best);
  };
  const tap = () => {
    play(0.05, { strike: true });
    play(T.step);
  };
  const blows = () => events.flatMap((e) => (e.type === "blow" ? [e] : []));
  const forms = () => blows().map((e) => e.form);
  return {
    world,
    me,
    sword,
    g,
    events,
    look,
    play,
    until,
    face,
    cling,
    on,
    atop,
    tap,
    blows,
    forms,
  };
}
const wear = (p: Plate, share: number) => {
  p.tear = p.toughness * share;
};

test("without asking for it a hunter has the knives, and no save can hold the sword yet", () => {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  expect(me.wield).toBeNull();
  expect(me.cutter).toBe(CUTTERS.knives);
  world.arm(me, "sword");
  expect(me.wield).toBeInstanceOf(Sword);
  expect(me.cutter).toBe(SWORD);
  world.leave(me.id);
  expect(me.wield).toBeNull();
  expect(me.cutter).toBe(CUTTERS.knives);
  expect(isGear({ ...newGear(), weapons: [{ id: "sword" }, null] })).toBe(false);
});

test("two blows on the beat fill the swing and drag the body along the leg", () => {
  const f = fight();
  const plate = f.on(0);
  const was = f.me.on!.local.clone();
  f.tap();
  f.play(0.3);
  expect(plate.tear).toBe(0);
  f.until(() => f.sword.isOnBeat);
  f.tap();
  f.play(1.2);
  expect(f.forms().filter((x, i, all) => x !== all[i - 1])).toEqual(["sweep", "hew"]);
  expect(f.blows().at(-1)!.isTrue).toBe(true);
  expect(f.sword.swing).toBeCloseTo(1);
  expect(f.me.on!.local.distanceTo(was)).toBeGreaterThan(1);
  expect(f.me.cut!.plate).toBe(plate);
});

test("near the knee one cleave goes through both plates of the leg", () => {
  const f = fight();
  const thigh = f.on(0, -13);
  const shin = f.g.plates[1];
  f.play(SWORD.heavy.full + 0.1, { strike: true });
  f.play(0.5);
  expect(thigh.tear).toBeGreaterThan(0);
  expect(shin.tear).toBeGreaterThan(0);
  expect(f.blows()).toHaveLength(2);
});

test("a swing at nothing takes longer to recover from", () => {
  const f = fight();
  f.me.pos.set(150, 0, -300);
  f.tap();
  f.play(SWORD.chain[0].lands + 0.05);
  expect(f.events.some((e) => e.type === "whiff")).toBe(true);
  expect(f.me.moves.busy).toBeGreaterThan(SWORD.chain[0].time - SWORD.chain[0].lands + 0.3);
});

test("being hurt takes the swing away", () => {
  const f = fight();
  f.on(0);
  f.sword.swing = 1;
  (f.world as unknown as { hurt(...a: unknown[]): void }).hurt(f.me, 5, f.g.body, 10, "slam");
  expect(f.sword.swing).toBe(0);
});

test("a loose plate is levered off, also after being drawn in from afar", () => {
  const f = fight();
  const plate = f.on(0);
  wear(plate, LOOSENS + 0.05);
  f.play(T.step, { hook: true });
  f.play(0.1);
  f.play(T.step, { dodge: true });
  f.play(0.6);
  expect(plate.broken).toBe(true);
  expect(f.forms()).toEqual(["lever"]);

  const h = fight();
  const other = h.g.plates[1];
  wear(other, LOOSENS + 0.05);
  h.me.pos.set(other.box.pos.x, 0, other.box.pos.z + 36);
  h.face(other.box.pos);
  h.until(() => h.me.state === "tether", { hook: true });
  h.play(T.step, { hook: true, dodge: true });
  h.until(() => other.broken);
  expect(h.sword.form).toBe("lever");
});

test("flying in on the cable with the sword out crashes into the plate", () => {
  const f = fight();
  const plate = f.g.plates[1];
  f.me.pos.set(plate.box.pos.x, 0, plate.box.pos.z + 36);
  f.face(plate.box.pos);
  f.play(T.step, { hook: true });
  f.until(() => f.me.state === "zip");
  f.tap();
  f.until(() => f.me.state === "climb");
  expect(f.forms()).toEqual(["crash"]);
  expect(f.sword.swing).toBeGreaterThan(0);
});

test("from the back and the shoulders a held strike falls far onto the plate looked at", () => {
  for (const [part, i] of [
    ["ridge", 0],
    ["ridge", 3],
    ["shoulder", 1],
    ["shoulder", 4],
    ["back", 0],
  ] as const) {
    const f = fight();
    const box = part === "shoulder" ? f.g.shoulders[0] : f.g[part];
    f.atop(box);
    const plate = f.g.plates[i];
    f.me.cut = { plate, time: 0 };
    f.face(plate.box.pos);
    const high = f.me.pos.y;
    f.play(0.2);
    expect(fightGuide(f.g, f.me, null, {})).toContain("Hold left mouse");
    f.until(() => f.me.moves.act?.move === "dive", { strike: true }, 1);
    f.until(() => f.me.state !== "air");
    expect(f.me.cut!.plate).toBe(plate);
    expect(f.sword.dropped).toBeGreaterThan(FALL.great);
    expect(f.sword.dropped).toBeLessThanOrEqual(high);
    expect(f.blows().at(-1)).toMatchObject({ form: "fall", isTrue: true });
    expect(plate.tear).toBeGreaterThan(35);
  }
});

test("the plate of a fall is shown before the fall begins, and that is where it goes", () => {
  const f = fight();
  f.on(0);
  expect(f.sword.foreseen).toBeNull();
  f.atop(f.g.ridge);
  const plate = f.g.plates[1];
  f.me.cut = { plate, time: 0 };
  f.face(plate.box.pos);
  f.play(0.3);
  expect(f.sword.foreseen?.plate).toBe(plate);
  expect(f.sword.foreseen?.isGreat).toBe(true);
  f.play(0.05, { strike: true });
  // Looking elsewhere once the button is down changes nothing.
  f.face(f.g.plates[3].box.pos);
  f.until(() => f.me.moves.act?.move === "dive", { strike: true }, 1);
  expect(f.me.course?.plate).toBe(plate);
  expect(f.sword.foreseen).toBeNull();
});

test("a fall whose mark only just came into sight waits until it was seen", () => {
  const f = fight();
  const plate = f.g.plates[1];
  f.me.pos.set(plate.box.pos.x - 10, plate.box.pos.y + 50, plate.box.pos.z + 30);
  f.me.state = "air";
  f.me.airTime = 1;
  f.face(plate.box.pos);
  f.sword.foreseen = null;
  f.sword.sinceLook = 99;
  let shown = 0;
  f.until(
    () => {
      if (f.sword.foreseen) shown = f.sword.foreseen.shown;
      return f.me.moves.act?.move === "dive";
    },
    { strike: true },
    1,
  );
  expect(shown).toBeGreaterThan(FALL.shown - 0.05);
  expect(f.me.course?.plate).toBeTruthy();
});

test("there is something to attack beside a plate and high above one, and nothing far away", () => {
  const f = fight();
  f.me.pos.set(150, 0, -100);
  expect(f.world.canStrike(f.me)).toBe(false);
  f.on(0);
  expect(f.world.canStrike(f.me)).toBe(true);
  f.atop(f.g.ridge);
  expect(f.world.plateNear(f.me, f.look)).toBeNull();
  expect(f.world.canStrike(f.me)).toBe(true);
});

test("leaping off the top and holding strike is the same great fall", () => {
  const f = fight();
  f.atop(f.g.ridge);
  const plate = f.g.plates[2];
  f.me.cut = { plate, time: 0 };
  f.face(plate.box.pos);
  f.play(T.step, { dodge: true });
  f.play(0.1);
  f.until(() => !!f.me.moves.act, { strike: true }, 1);
  expect(f.me.moves.act!.move).toBe("dive");
  f.until(() => f.me.state !== "air");
  expect(plate.tear).toBeGreaterThan(60);
});

test("the sword fights on a shoulder plate as it does on a leg", () => {
  const f = fight();
  const plate = f.on(4, 0);
  wear(plate, CRACKS + 0.02);
  const was = plate.tear;
  f.tap();
  f.until(() => f.sword.isOnBeat);
  f.tap();
  f.play(1.1);
  f.play(f.me.moves.full + 0.1, { strike: true });
  f.play(0.4);
  expect(f.forms()).toContain("cleave");
  expect(plate.tear - was).toBeGreaterThan(50);
});

test("the hints name the beat, the top of the wind-up and the buttons", () => {
  const f = fight();
  const plate = f.on(0);
  const hint = () => fightGuide(f.g, f.me, plate, {});
  expect(hint()).toContain("Left mouse");
  f.tap();
  f.play(0.2);
  expect(hint()).toContain("Wait");
  f.until(() => f.sword.isOnBeat);
  expect(hint()).toContain("Now");
  f.sword.swing = 1;
  f.play(1);
  f.sword.swing = 1;
  expect(hint()).toContain("Hold left mouse");
  f.until(() => f.sword.isAtPeak, { strike: true });
  expect(hint()).toContain("Let go");
});

test("good hands win a hunt with the sword, in varied blows and with falls from high up", () => {
  const r = hunt(2, good(), 200, "sword", true);
  expect(r.more.idle).toBeLessThan(3);
  expect(r.row.won).toBe(1);
  expect(r.row.length).toBeLessThan(130);
  expect(r.row.moves).toBeGreaterThanOrEqual(5);
  expect(r.more.run).toBeLessThanOrEqual(6);
  expect(r.more.great).toBeGreaterThan(0);
  expect(r.more.timed).toBeGreaterThan(5);
}, 30000);

test("one button alone is far slower with the sword", () => {
  const best = alone(good(), 60, 1, "sword");
  for (const how of ["tap", "charge"] as const)
    expect(alone(oneButton(how, 0), best * 2.2, 1, "sword")).toBeGreaterThan(best * 2);
}, 30000);
