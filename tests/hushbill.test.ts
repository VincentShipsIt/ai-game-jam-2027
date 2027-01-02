import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { type Input, idle } from "../src/sim/fighter";
import type { Hushbill } from "../src/sim/hushbill";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

function hunt(seed: number, size?: number) {
  const world = new World(seed, 2, size);
  const me = world.join()!;
  const giant = world.giant as Hushbill;
  let hurt = 0;
  /** Play while this holds. */
  const play = (going: () => boolean, input: () => Partial<Input> = () => ({})) => {
    while (going()) {
      world.send(me.id, { ...idle(), ...input() });
      world.step();
      for (const e of world.events) if (e.type === "hurt" && e.who === me.id) hurt += e.damage;
    }
  };
  return { world, me, giant, play, hurt: () => hurt };
}
/** One person, `x` beside and `z` in front of it, as it starts to breathe in. */
function inWind(x: number, z: number) {
  const h = hunt(1, 1);
  h.play(() => h.giant.breath !== "whistle");
  h.me.pos.set(h.giant.body.x + x, 0, h.giant.body.z + z);
  h.play(
    () => h.giant.breath === "whistle",
    () => ({ brace: true }),
  );
  return h;
}

test("an average player can win the third hunt", () => {
  const bot = (seed: number) => {
    const { world, me, play } = hunt(seed);
    const mind = createHushbillBot();
    play(
      () => world.outcome === "fighting" && world.time < 900,
      () => mind(world, me),
    );
    return world;
  };
  for (const seed of [1, 2, 3, 4]) {
    const world = bot(seed);
    expect(world.outcome).toBe("won");
    expect(world.time).toBeGreaterThan(100);
    expect(world.giant.progress).toBeLessThan(0.7);
    expect(bot(seed).time).toBe(world.time);
  }
});

test("the computer walks around the lying giant when it is in the way", () => {
  // In this hunt the giant comes down between the hunter and its open chest.
  const { world, me, play } = hunt(167948178);
  world.invite([0, 1]);
  const mind = createHushbillBot();
  play(
    () => world.outcome === "fighting" && world.time < 400,
    () => mind(world, me),
  );
  expect(world.outcome).toBe("won");
});

test("a player who does nothing loses the town to it", () => {
  const { world, play } = hunt(4);
  play(() => world.outcome === "fighting" && world.time < 900);
  expect(world.outcome).toBe("lost");
});

test("one breath is its clock: whistle, in, silence, stab, out, and again", () => {
  const { world, giant, play } = hunt(1, 1);
  const heard: string[] = [];
  play(
    () => world.time < 60,
    () => {
      if (heard.at(-1) !== giant.breath) heard.push(giant.breath);
      return {};
    },
  );
  const order = ["out", "whistle", "in", "hush", "stab"];
  expect(heard.length).toBeGreaterThan(15);
  for (const [i, part] of heard.entries()) expect(part).toBe(order[i % 5]);
});

test("its breath drags you along, unless you plant the lance or run off in time", () => {
  const moved = (input: (h: ReturnType<typeof inWind>) => Partial<Input>) => {
    const h = inWind(-45, 40);
    const was = h.me.pos.distanceTo(h.giant.gullet.at);
    h.play(
      () => h.giant.breath === "in",
      () => input(h),
    );
    return was - h.me.pos.distanceTo(h.giant.gullet.at);
  };
  expect(moved(() => ({}))).toBeGreaterThan(20);
  expect(Math.abs(moved(() => ({ brace: true })))).toBeLessThan(12);
  const away = (h: ReturnType<typeof inWind>) =>
    h.me.pos.clone().sub(h.giant.gullet.at).setY(0).normalize();
  expect(moved((h) => ({ look: away(h), y: 1 }))).toBeLessThan(0);
});

test("whoever is dragged into its bill is hurt, and whoever holds on is not", () => {
  const hurt = (brace: boolean) => {
    const h = inWind(0, 70);
    h.play(
      () => h.giant.breath === "in",
      () => ({ brace }),
    );
    return h.hurt();
  };
  expect(hurt(false)).toBeGreaterThanOrEqual(T.hushbill.gullet.damage);
  expect(hurt(true)).toBe(0);
});

test("a shutter tears while it breathes in, and hardly while it walks", () => {
  const torn = (part: "in" | "out") => {
    const { world, me, giant, play } = hunt(1, 1);
    play(() => world.time < 1);
    play(() => giant.breath !== (part === "in" ? "whistle" : "out"));
    const plate = giant.shutters[3];
    me.pos.set(giant.body.x + 46, 0, plate.box.pos.z);
    const look = () =>
      plate.box.pos
        .clone()
        .sub(me.pos)
        .sub(new Vector3(0, 1.7, 0))
        .normalize();
    const from = plate.tear;
    const until = world.time + (part === "in" ? 6.6 : 3.3);
    play(
      () => world.time < until,
      () => ({ look: look(), hook: true }),
    );
    return (plate.tear - from) / (part === "in" ? 6.6 : 3.3);
  };
  expect(torn("in")).toBeGreaterThan(torn("out") * 2);
  expect(torn("in") * 6.6).toBeGreaterThan(40);
});

test("it marks the spot in the silence, and a late reaction still gets you away", () => {
  const stand = (late: number) => {
    const h = inWind(40, 30);
    h.play(
      () => h.giant.breath === "in",
      () => ({ brace: true }),
    );
    expect(h.giant.mark?.at.distanceTo(h.me.pos)).toBeLessThan(2);
    const from = h.world.time;
    h.play(
      () => h.world.time < from + 3,
      () => {
        if (h.world.time < from + late) return {};
        const ring = h.world.rings.some((r) => {
          const gap = h.me.pos.distanceTo(r.at) - r.radius;
          return gap > 0 && gap < 4;
        });
        const look = new Vector3(1, 0, 0);
        return ring ? { look, y: -1, dodge: h.me.dodgeWait <= 0 } : { look, y: 1 };
      },
    );
    return h.hurt();
  };
  expect(stand(0.4)).toBe(0);
  expect(stand(9)).toBeGreaterThanOrEqual(T.hit.stab.damage);
});

test("two lost shutters take its breath away, and only then the reed gives", () => {
  const { world, giant, play } = hunt(1, 1);
  expect(giant.gives).toBe(false);
  for (const p of giant.shutters.slice(0, 2)) p.broken = true;
  play(() => giant.mood !== "kneel" && world.time < 40);
  expect(giant.mood).toBe("kneel");
  expect(giant.gives).toBe(true);
  const was = world.time;
  play(() => world.time < was + 3);
  expect(giant.reed.box.pos.y).toBeLessThan(30);
});
