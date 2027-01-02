import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { DuelTape, replayDuel } from "../src/duel-tape";
import { ACTIONS, actionOfKey, actionOfMouse, KEYS, nameOf } from "../src/keys";
import { edgeOf, Lag } from "../src/render/wounds";
import { readReplay } from "../src/replay";
import { bladeOf, bladesOf, contact, exact, SHOWN, shownOf } from "../src/sim/contact";
import { ATTACKS, type Attack, Duel, type DuelEvent } from "../src/sim/duel";
import { createDuelBot } from "../src/sim/duel-bot";
import { type Input, idle } from "../src/sim/fighter";
import { Lock } from "../src/sim/lock";
import { T } from "../src/sim/tuning";

const D = T.duel;
const steps = (s: number) => Math.round(s / T.step);

/** Face to face, `gap` metres apart, and it does nothing by itself. */
function duel(gap = 3) {
  const d = new Duel(1);
  const { me, beast } = d;
  me.pos.set(0, 0, 0);
  beast.pos.set(0, 0, -gap);
  beast.facing = 0;
  beast.set("drift");
  beast.patience = 1e9;
  const events: DuelEvent[] = [];
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, steps(seconds)); i++) {
      d.send(0, { ...idle(), ...input });
      d.step();
      events.push(...d.events);
    }
  };
  const count = (type: DuelEvent["type"]) => events.filter((e) => e.type === type).length;
  /** It attacks, and the hunter presses `input` this long before the blow lands. */
  const meet = (attack: Attack, before: number, input: Partial<Input>, hold = false) => {
    d.provoke(attack);
    while (beast.landsIn! > before + T.step + 1e-6) play(T.step);
    play(T.step, input);
    while (beast.landsIn !== null) play(T.step, hold ? input : {});
  };
  const tap = () => {
    play(0.05, { strike: true });
    play(0.5);
  };
  return { d, me, beast, events, play, count, meet, tap };
}

test("every warning lasts at least 0.45 s and has an event of its own", () => {
  for (const attack of ATTACKS) {
    expect(D.attacks[attack].warn).toBeGreaterThanOrEqual(0.45);
    const f = duel();
    f.d.provoke(attack);
    expect(f.d.events).toContainEqual(expect.objectContaining({ type: "warn", attack }));
  }
});

test("a parry counts in the last 0.2 s before the blow, not earlier and not later", () => {
  for (const attack of ["rush", "sweep"] as const) {
    const early = duel();
    early.meet(attack, 0.3, { brace: true });
    expect(early.count("parry")).toBe(0);
    expect(early.count("hurt")).toBe(1);

    for (const before of [0.18, 0.1, 0]) {
      const f = duel();
      f.meet(attack, before, { brace: true });
      expect(f.count("parry")).toBe(1);
      expect(f.me.health).toBe(100);
      expect(f.beast.isOpen).toBe(true);
      f.play(1.4);
      expect(f.beast.isOpen).toBe(true);
      f.play(0.2);
      expect(f.beast.isOpen).toBe(false);
    }

    const late = duel();
    late.d.provoke(attack);
    while (late.beast.landsIn !== null) late.play(T.step);
    late.play(T.step, { brace: true });
    expect(late.count("hurt")).toBe(1);
    expect(late.count("parry")).toBe(0);
  }
});

test("after a parry the next blow is an answer that cuts double", () => {
  const plain = duel();
  plain.play(T.step, { dodge: true, x: 1 });
  plain.play(0.45);
  plain.tap();
  const f = duel();
  f.meet("sweep", 0.1, { brace: true });
  f.tap();
  const cut = (x: typeof f) => x.events.flatMap((e) => (e.type === "blow" ? [e] : []))[0];
  expect(cut(f).move).toBe("counter");
  expect(cut(f).answer).toBe(true);
  expect(cut(f).cut / cut(plain).cut).toBeCloseTo(2);
});

test("hammering the parry key does not parry", () => {
  const f = duel();
  f.d.provoke("sweep");
  let i = 0;
  while (f.beast.landsIn !== null) f.play(T.step, { brace: i++ % 6 === 0 });
  expect(f.count("parry")).toBe(0);
  expect(f.count("hurt")).toBe(1);
  // After the wait it works again.
  const g = duel();
  g.play(T.step, { brace: true });
  g.play(D.parry.window + D.parry.lock + 0.05);
  g.meet("rush", 0.1, { brace: true });
  expect(g.count("parry")).toBe(1);
});

test("a slam cannot be parried or guarded, only left", () => {
  const f = duel();
  f.meet("slam", 0.1, { brace: true });
  expect(f.count("parry")).toBe(0);
  expect(f.me.health).toBe(100 - T.hurt.blows.slam.damage);
  const g = duel();
  g.meet("slam", 0.5, { brace: true }, true);
  expect(g.count("guard")).toBe(0);
  expect(g.me.health).toBe(100 - T.hurt.blows.slam.damage);
  const h = duel();
  h.meet("slam", 0.4, { dodge: true, x: 1 });
  expect(h.me.health).toBe(100);
});

test("a held guard takes most of the harm, pushes back and opens nothing", () => {
  const f = duel();
  f.meet("sweep", 0.5, { brace: true }, true);
  expect(f.count("guard")).toBe(1);
  const lost = 100 - f.me.health;
  expect(lost).toBeGreaterThan(0);
  expect(lost).toBeLessThan(T.hurt.blows.sweep.damage / 2);
  f.play(0.3, { brace: true });
  expect(f.me.pos.z).toBeGreaterThan(1);
  expect(f.beast.isOpen).toBe(false);
  expect(f.me.moves.isClose).toBe(false);
});

test("a dodge brings the hunter out of reach, also sideways around it", () => {
  for (const [attack, gap, x, y] of [
    ["rush", 8, 1, 0],
    ["rush", 8, -1, 0],
    ["sweep", 3, 0, -1],
    ["slam", 3, 1, 0],
  ] as const) {
    const f = duel(gap);
    f.d.provoke(attack);
    while (f.beast.landsIn! > 0.4) f.play(T.step);
    f.play(T.step, { dodge: true, x, y });
    while (f.beast.landsIn !== null) f.play(T.step);
    expect(f.me.health).toBe(100);
    if (attack === "rush") {
      // Out of its way, and no further from it than before.
      expect(Math.abs(f.me.pos.x)).toBeGreaterThan(3);
      expect(f.d.gap).toBeLessThan(gap + 0.5);
    }
  }
});

test("a jump goes over a sweep", () => {
  const f = duel();
  f.meet("sweep", 0.25, { up: true });
  expect(f.count("jump")).toBe(1);
  expect(f.count("dodge")).toBe(0);
  expect(f.me.health).toBe(100);
  expect(f.me.pos.y).toBeGreaterThan(0.9);
});

test("only a dodge in the last 0.15 s readies the strike back", () => {
  const late = duel(6);
  late.meet("rush", 0.1, { dodge: true, x: 1 });
  expect(late.count("evaded")).toBe(1);
  expect(late.me.moves.isClose).toBe(true);
  const early = duel(6);
  early.meet("rush", 0.3, { dodge: true, x: 1 });
  expect(early.me.health).toBe(100);
  expect(early.count("evaded")).toBe(0);
  expect(early.me.moves.isClose).toBe(false);
});

test("parry and dodge end a blow of your own until just before it lands", () => {
  for (const key of ["brace", "dodge"] as const) {
    const f = duel();
    f.play(0.05, { strike: true });
    f.play(T.step);
    expect(f.me.moves.act?.move).toBe("quick");
    f.play(T.step, { [key]: true });
    expect(f.me.moves.act).toBeNull();
    expect(f.count("left")).toBe(1);
    f.play(0.5);
    expect(f.count("blow")).toBe(0);

    // In its last moment the blow lands, and the press follows at once.
    const g = duel();
    g.play(0.05, { strike: true });
    g.play(T.step);
    while (g.me.moves.act!.lands - g.me.moves.act!.age > D.commit) g.play(T.step);
    g.play(T.step, { [key]: true });
    g.play(0.05);
    expect(g.count("left")).toBe(0);
    expect(g.count("blow")).toBe(1);
    expect(g.count(key === "brace" ? "raise" : "dodge")).toBe(1);
  }
});

test("the third quick blow staggers it", () => {
  const f = duel();
  for (let i = 0; i < 2; i++) {
    f.play(0.05, { strike: true });
    f.play(0.3);
  }
  expect(f.beast.mood).toBe("drift");
  f.play(0.05, { strike: true });
  f.play(0.3);
  expect(f.beast.mood).toBe("stagger");
});

test("two seconds after a win the next one comes", () => {
  const f = duel();
  f.beast.health = 1;
  f.tap();
  expect(f.d.outcome).toBe("won");
  f.play(1.5);
  expect(f.d.outcome).toBe("won");
  f.play(0.6);
  expect(f.d.outcome).toBe("fighting");
  expect(f.d.beast.health).toBe(f.d.beast.full);
});

test("a saved duel with parries plays back the same", () => {
  const tape = new DuelTape(5);
  const bot = createDuelBot("parries", 5);
  const seen = (d: Duel) => [
    d.me.pos.x,
    d.me.pos.z,
    d.me.health,
    d.beast.pos.x,
    d.beast.health,
    d.beast.mood,
  ];
  const log: ReturnType<typeof seen>[] = [];
  let parries = 0;
  for (let i = 0; i < 60 * 30; i++) {
    tape.step(bot(tape.duel));
    parries += tape.duel.events.filter((e) => e.type === "parry").length;
    log.push(seen(tape.duel));
  }
  expect(parries).toBeGreaterThan(2);
  const back = replayDuel(tape.save());
  for (const was of log) {
    back.step();
    expect(seen(back.duel)).toEqual(was);
  }
  expect(back.isOver).toBe(true);
});

test("each action has keys of its own, and no key means two things", () => {
  expect(actionOfKey("KeyE")).toBe("parry");
  expect(actionOfKey("ShiftLeft")).toBe("dodge");
  expect(actionOfKey("KeyC")).toBe("dodge");
  expect(nameOf(KEYS.dodge)).toBe("Shift or C");
  expect(nameOf({ keys: ["KeyC", "ShiftLeft", "ShiftRight"] })).toBe("C or Shift");
  expect(nameOf(KEYS.attack)).toBe("Left mouse");
  expect(actionOfKey("Space")).toBe("up");
  expect(actionOfKey("Tab")).toBe("target");
  expect(actionOfMouse(0)).toBe("attack");
  expect(actionOfMouse(2)).toBe("cable");
  const keys = ACTIONS.flatMap((a) => KEYS[a].keys);
  expect(new Set(keys).size).toBe(keys.length);
  expect(new Set(ACTIONS.map((a) => KEYS[a].pad)).size).toBe(ACTIONS.length);
  expect(ACTIONS.filter((a) => KEYS[a].touch)).toEqual(["attack", "cable", "up", "dodge", "parry"]);
});

test("a hunt saved with the old keys is refused", () => {
  expect(() => readReplay(JSON.stringify({ format: 2 }))).toThrow(
    "This hunt was saved in another format.",
  );
});

test("the nearest one in view is held, the key lets go and takes it again", () => {
  const f = duel(10);
  f.play(T.step);
  expect(f.d.lock.on).toBe(f.beast);
  f.play(0.1, { target: true });
  expect(f.d.lock.on).toBeNull();
  f.play(1);
  expect(f.d.lock.on).toBeNull();
  f.play(T.step, { target: true });
  expect(f.d.lock.on).toBe(f.beast);
});

test("the key goes round several targets, and none behind the view is taken", () => {
  const at = (x: number, z: number) => ({ pos: new Vector3(x, 0, z), alive: true });
  const [near, far, behind] = [at(0, -10), at(3, -14), at(0, 9)];
  const lock = new Lock<typeof near>();
  const o = new Vector3();
  const look = new Vector3(0, 0, -1);
  const step = (pressed: boolean, all = [far, near, behind]) =>
    lock.step(o, look, o, pressed, all, T.step);
  step(false, [behind]);
  expect(lock.on).toBeNull();
  step(false);
  expect(lock.on).toBe(near);
  step(true);
  expect(lock.on).toBe(far);
  step(true);
  expect(lock.on).toBeNull();
});

test("running away lets go, and held on, walking sideways circles", () => {
  const f = duel(5);
  f.beast.vel.set(0, 0, 0);
  for (let i = 0; i < 60; i++) {
    const look = f.beast.pos.clone().sub(f.me.pos).setY(0).normalize();
    f.beast.pos.set(0, 0, -5);
    f.play(T.step, { x: 1, look });
  }
  expect(Math.abs(f.me.pos.x)).toBeGreaterThan(3);
  expect(Math.abs(Math.hypot(f.me.pos.x, f.me.pos.z + 5) - 5)).toBeLessThan(1);
  const g = duel(8);
  for (let i = 0; i < 90 && (i === 0 || g.d.lock.on); i++) g.play(T.step, { y: -1 });
  expect(g.d.lock.on).toBeNull();
});

test("holding on is no autopilot: a blow out of reach misses", () => {
  const f = duel(12);
  f.tap();
  expect(f.d.lock.on).toBe(f.beast);
  expect(f.count("whiff")).toBe(1);
  expect(f.count("blow")).toBe(0);
});

test("four to six hits that are not guarded fell the hunter", () => {
  for (const attack of ATTACKS) {
    const f = duel();
    let hits = 0;
    while (f.d.outcome === "fighting" && hits < 10) {
      f.me.pos.set(0, 0, 0);
      f.beast.pos.set(0, 0, -3);
      f.d.provoke(attack);
      while (f.beast.landsIn !== null) f.play(T.step);
      hits++;
      f.play(1.2);
    }
    expect(f.d.outcome).toBe("lost");
    expect(hits).toBeGreaterThanOrEqual(4);
    expect(hits).toBeLessThanOrEqual(6);
    f.play(3);
    expect(f.d.outcome).toBe("lost");
  }
});

test("a hit throws or staggers, control is back within half a second, and no second hit lands", () => {
  for (const attack of ATTACKS) {
    const f = duel();
    f.meet(attack, 0, {});
    const hurt = f.events.flatMap((e) => (e.type === "hurt" ? [e] : []))[0];
    expect(hurt.kind).toBe(attack === "sweep" ? "stagger" : "thrown");
    expect(hurt.from.z).toBeLessThan(f.me.pos.z);
    expect(f.d.reels).toBeGreaterThan(0.2);
    expect(f.d.reels).toBeLessThanOrEqual(0.5);
    const health = f.me.health;
    expect(f.d.wounds.isSpared).toBe(true);
    f.play(0.5);
    expect(f.d.reels).toBe(0);
    f.play(T.step, { dodge: true });
    expect(f.count("dodge")).toBe(1);
    expect(f.me.health).toBe(health);
  }
  // A blow that lands while the hunter still lies there does nothing.
  const g = duel();
  g.meet("rush", 0, {});
  const health = g.me.health;
  g.d.provoke("sweep");
  g.beast.set("attack");
  g.beast.clock = D.attacks.sweep.lands;
  g.beast.pos.set(g.me.pos.x, 0, g.me.pos.z - 2);
  g.play(T.step);
  expect(g.me.health).toBe(health);
});

test("health does not come back by itself, only with the answer to a parry", () => {
  const f = duel();
  f.me.health = 30;
  f.play(8);
  expect(f.me.health).toBe(30);
  expect(f.d.wounds.isLow).toBe(true);
  f.me.pos.set(0, 0, 0);
  f.beast.pos.set(0, 0, -3);
  f.meet("sweep", 0.1, { brace: true });
  expect(f.me.health).toBe(30);
  f.tap();
  expect(f.me.health).toBe(30 + T.hurt.heal.answer);
  expect(f.d.wounds.isLow).toBe(false);
  expect(T.hurt.heal.finish).toBeGreaterThan(T.hurt.heal.answer);

  const g = duel(6);
  g.me.health = 50;
  g.meet("rush", 0.1, { dodge: true, x: 1 });
  g.tap();
  expect(g.count("blow")).toBe(1);
  expect(g.me.health).toBe(50);
});

test("lost health waits on the bar, and the mark sits on the side of the blow", () => {
  const lag = new Lag();
  expect(lag.step(0.6, T.step)).toBe(1);
  for (let i = 0; i < steps(T.hurt.wait * 0.8); i++) lag.step(0.6, T.step);
  expect(lag.shown).toBe(1);
  for (let i = 0; i < steps(2); i++) lag.step(0.6, T.step);
  expect(lag.shown).toBe(0.6);
  const at = { x: 0, y: 0 };
  expect(edgeOf(2, 0.5, at)).toEqual({ x: 1, y: 0.25 });
  expect(edgeOf(0, -3, at).y).toBe(-1);
});

const blows = (f: ReturnType<typeof duel>) =>
  f.events.flatMap((e) => (e.type === "blow" ? [e] : []));
const chain = (f: ReturnType<typeof duel>, n: number) => {
  for (let i = 0; i < n; i++) {
    f.play(0.05, { strike: true });
    f.play(0.3);
  }
};
const heavy = (f: ReturnType<typeof duel>) => {
  f.play(0.5, { strike: true });
  f.play(0.4);
};

test("each blow of a chain moves the hunter its own way and meets its own place", () => {
  const f = duel();
  const xs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const x = f.me.pos.x;
    chain(f, 1);
    xs.push(f.me.pos.x - x);
  }
  expect(xs[0]).toBeGreaterThan(0.1);
  expect(xs[1]).toBeLessThan(-0.1);
  expect(blows(f).map((b) => b.part)).toEqual(["head", "leg", "body"]);
});

test("the hit is decided where the blade is", () => {
  const o = new Vector3();
  const ahead = new Vector3(0, 0, 1);
  const blade = bladeOf("quick", 0);
  // Facing the hunter the head is met, turned away the back.
  expect(contact(blade, o, ahead, new Vector3(0, 0, 2.6), Math.PI)?.part).toBe("head");
  expect(contact(blade, o, ahead, new Vector3(0, 0, 2.6), 0)?.part).not.toBe("head");
  // Beside the blade nothing is met, though it is just as near.
  expect(contact(blade, o, ahead, new Vector3(2.6, 0, 0), Math.PI / 2)).toBeNull();
  // From its left side the blow lands on its left.
  expect(contact(blade, o, ahead, new Vector3(0, 0, 2.2), -Math.PI / 2)?.side).toBe(1);
  expect(contact(blade, o, ahead, new Vector3(0, 0, 2.2), Math.PI / 2)?.side).toBe(-1);
  // Only the end of the log is in the way.
  expect(contact(blade, o, ahead, new Vector3(1.9, 0, 1.8), Math.PI)?.part).toBe("log");
});

/** One blow, a pause, and the same again: it guards. */
function warded() {
  const f = duel();
  f.tap();
  f.play(0.5);
  f.play(0.05, { strike: true });
  f.play(T.step);
  expect(f.count("ward")).toBe(1);
  return f;
}

test("it guards against the same blow twice, and a tap into the log gets a shove", () => {
  const f = warded();
  const health = f.beast.health;
  f.play(0.3);
  expect(f.count("blocked")).toBe(1);
  expect(health - f.beast.health).toBeLessThan(D.cut.quick[0] / 2);
  expect(f.events).toContainEqual(expect.objectContaining({ type: "warn", attack: "shove" }));
  expect(D.attacks.shove.warn).toBeGreaterThanOrEqual(0.45);
  f.play(0.6);
  expect(f.count("hurt")).toBe(1);
  // A different blow is not guarded.
  const g = duel();
  g.tap();
  g.play(0.5);
  heavy(g);
  expect(g.count("ward")).toBe(0);
  expect(blows(g)[1].move).toBe("heavy");
});

test("a heavy blow, the cable and its back open its guard", () => {
  const open = () => {
    const f = duel();
    f.beast.wards = 5;
    return f;
  };
  const a = open();
  heavy(a);
  expect(a.count("broken")).toBe(1);
  expect(a.beast.isOpen).toBe(true);
  const b = open();
  b.play(T.step, { hook: true });
  b.play(0.3);
  expect(b.count("broken")).toBe(1);
  expect(b.beast.isOpen).toBe(true);
  const c = open();
  c.beast.facing = Math.PI;
  c.tap();
  expect(c.count("blocked")).toBe(0);
  expect(c.count("broken")).toBe(1);
});

test("the cable draws the hunter in with a cut, or hauls a shaken monster over", () => {
  const f = duel(12);
  f.play(T.step, { hook: true });
  f.play(0.6);
  expect(f.count("draw")).toBe(1);
  expect(blows(f)[0].move).toBe("arrive");
  expect(f.me.pos.z).toBeLessThan(-6);
  expect(f.me.hook).toBeNull();

  const g = duel(8);
  g.beast.reel(1, false);
  g.play(T.step, { hook: true });
  g.play(0.6);
  expect(g.count("haul")).toBe(1);
  expect(g.me.pos.z).toBeCloseTo(0);
  expect(g.d.gap).toBeLessThan(3.5);

  const far = duel(D.cable.far + 4);
  far.play(T.step, { hook: true });
  expect(far.events).toContainEqual({ type: "throw", caught: false });
});

test("the cable keeps a chain alive", () => {
  const f = duel();
  chain(f, 2);
  f.beast.pos.z -= 8;
  f.play(T.step, { hook: true });
  f.play(0.9);
  expect(blows(f).at(-1)?.move).toBe("arrive");
  f.play(0.05, { strike: true });
  f.play(T.step);
  expect(f.me.moves.act?.index).toBe(2);
});

test("tap, tap, hold is the finisher: it cuts deeper, opens it and heals more", () => {
  const plain = duel();
  heavy(plain);
  expect(blows(plain)[0].finish).toBe(false);
  const f = duel();
  f.me.health = 50;
  chain(f, 2);
  heavy(f);
  const last = blows(f)[2];
  expect(last.finish).toBe(true);
  expect(last.cut).toBeGreaterThan(blows(plain)[0].cut * 1.5);
  expect(f.beast.isOpen).toBe(true);
  expect(f.me.health).toBe(50 + T.hurt.heal.finish);

  const g = duel();
  chain(g, 2);
  g.beast.wards = 5;
  heavy(g);
  expect(g.count("broken")).toBe(1);
});

test("a killing blow at the end of a chain breaks the log off", () => {
  const f = duel();
  chain(f, 2);
  f.beast.health = 1;
  heavy(f);
  expect(f.events).toContainEqual(expect.objectContaining({ type: "won", finish: true }));
  expect(f.beast.isBroken).toBe(true);
  const g = duel();
  g.beast.health = 1;
  g.tap();
  expect(g.events).toContainEqual(expect.objectContaining({ type: "won", finish: false }));
});

test("tap, tap, up and strike takes it up, and holding drives it into the ground", () => {
  const f = duel();
  f.me.health = 50;
  chain(f, 2);
  f.play(T.step, { up: true });
  f.play(T.step, { strike: true });
  f.play(0.4);
  expect(blows(f)[2].move).toBe("rise");
  expect(f.me.pos.y).toBeGreaterThan(2);
  expect(f.beast.pos.y).toBeGreaterThan(2);
  for (let i = 0; i < 2; i++) {
    f.play(0.05, { strike: true });
    f.play(0.25);
  }
  expect(blows(f).filter((b) => b.move === "pass")).toHaveLength(2);
  f.play(0.3, { strike: true });
  f.play(0.2);
  const last = blows(f).at(-1)!;
  expect(last.move).toBe("dive");
  expect(last.finish).toBe(true);
  expect(last.cut).toBeGreaterThan(D.cut.heavy * D.finish.more);
  expect(f.me.state).toBe("ground");
  expect(f.beast.pos.y).toBe(0);
  expect(f.beast.isOpen).toBe(true);
  expect(f.me.health).toBe(50 + T.hurt.heal.finish);

  // Without the two taps before, a jump stays a jump.
  const g = duel();
  g.play(T.step, { up: true });
  g.play(0.05, { strike: true });
  g.play(0.3);
  expect(g.count("begin")).toBe(0);
});

test("left up in the air, both come down again", () => {
  const f = duel();
  chain(f, 2);
  f.play(T.step, { up: true, strike: true });
  f.play(D.air.hangs + 1.5);
  expect(f.me.state).toBe("ground");
  expect(f.beast.pos.y).toBe(0);
  expect(f.beast.isLifted).toBe(false);
});

test("up and strike pressed before the second blow landed still lift it", () => {
  const f = duel();
  chain(f, 1);
  f.play(0.05, { strike: true });
  f.play(T.step);
  f.play(T.step, { up: true, strike: true });
  f.play(0.5);
  expect(blows(f).map((b) => b.move)).toEqual(["quick", "quick", "rise"]);
});

test("measured blades only move where a blow shows", () => {
  // Facing +x, the hunter's left is -z.
  const o = new Vector3();
  const east = new Vector3(1, 0, 0);
  const left = { hand: [1, 0.6, 0.5], tip: [1, 0.6, 2], across: 0 } as const;
  const c = contact(left, o, east, new Vector3(2.5, 0, -1), -Math.PI / 2)!;
  expect(c.at.z).toBeCloseTo(-1, 1);
  // Tap 1 comes from the right hand and ends left of the middle.
  const [first] = shownOf("quick", 0)!;
  expect(first.hand[0]).toBeLessThan(0);
  expect(first.tip[0]).toBeGreaterThan(0);
  expect(shownOf("arrive", 0)).toBeNull();
  expect(shownOf("heavy", 0)).toHaveLength(2);

  const f = duel();
  f.tap();
  const was = blows(f)[0];
  const kept = SHOWN.quick[0];
  SHOWN.quick[0] = [{ hand: [0, 9, 0], tip: [0, 9, 1], across: 0 }];
  const g = duel();
  g.tap();
  SHOWN.quick[0] = kept;
  expect(blows(g)[0].cut).toBe(was.cut);
  expect(g.beast.pos.toArray()).toEqual(f.beast.pos.toArray());
});

/** How far a point in the world lies from the blades of this move. */
function offBlade(f: ReturnType<typeof duel>, at: Vector3) {
  const act = f.me.moves.act!;
  const a = f.me.facing;
  const x = at.x - f.me.pos.x;
  const z = at.z - f.me.pos.z;
  const p = new Vector3(
    x * Math.cos(a) - z * Math.sin(a),
    at.y - f.me.pos.y,
    x * Math.sin(a) + z * Math.cos(a),
  );
  let least = 99;
  for (const b of bladesOf(act.move, act.index)) {
    const h = new Vector3(...b.hand);
    const u = new Vector3(...b.tip).sub(h);
    const k = Math.min(1, Math.max(0, p.clone().sub(h).dot(u) / u.lengthSq()));
    least = Math.min(least, h.addScaledVector(u, k).distanceTo(p));
  }
  return { least };
}
function until(f: ReturnType<typeof duel>, move: string, input: Partial<Input> = {}) {
  for (let i = 0; i < 120; i++) {
    f.play(T.step, input);
    const e = f.d.events.find((e) => e.type === "blow" && e.move === move);
    if (e?.type === "blow") return e;
  }
  throw new Error(`no ${move}`);
}

test("the rising cut closes in until its blades reach, and reaches no further", () => {
  const o = new Vector3();
  const ahead = new Vector3(0, 0, 1);
  expect(exact(bladesOf("rise", 0), o, ahead, new Vector3(0, 0, 3.6), Math.PI)).toBeNull();
  for (const [far, turn] of [
    [0, 0],
    [2, 0],
    [1, 1.5],
    [1, 3],
  ]) {
    const f = duel();
    chain(f, 2);
    f.beast.pos.z -= far;
    f.beast.facing = turn;
    f.beast.reel(1, false);
    f.play(T.step, { up: true });
    f.play(T.step, { strike: true });
    const e = until(f, "rise");
    expect(offBlade(f, e.at).least).toBeLessThan(0.02);
    expect(f.beast.pos.y).toBeLessThan(0.6);
  }
});

test("cuts in the air change hands, and the dive lands on its blades", () => {
  const f = duel();
  chain(f, 2);
  f.play(T.step, { up: true });
  f.play(T.step, { strike: true });
  f.play(0.45);
  for (let i = 0; i < 3; i++) {
    f.play(0.05, { strike: true });
    const e = until(f, "pass");
    expect(e.index).toBe(i);
    expect(offBlade(f, e.at).least).toBeLessThan(0.02);
    // The left hand first, cutting across to the right, then mirrored.
    const [b] = bladesOf("pass", i);
    expect(Math.sign(b.hand[0])).toBe(i % 2 ? -1 : 1);
    expect(Math.sign(b.tip[0])).toBe(i % 2 ? 1 : -1);
    f.play(0.2);
  }
  const e = until(f, "dive", { strike: true });
  expect(offBlade(f, e.at).least).toBeLessThan(0.02);
});
