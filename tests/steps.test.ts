import { expect, test } from "bun:test";
import { Vector3 } from "three";
import type { Box } from "../src/sim/boxes";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { World } from "../src/sim/world";

const l = new Vector3();
const giantOf = (world: World) => world.giant as Giant;

/** How deep the hunter is inside any stone of the giant. */
function sunk(world: World, me: Fighter) {
  let most = 0;
  for (const box of giantOf(world).parts) {
    if (world.giant.strikes(box)) continue;
    box.toLocal(me.pos, l);
    const { x, y, z } = box.half;
    most = Math.max(most, Math.min(x - Math.abs(l.x), y - Math.abs(l.y), z - Math.abs(l.z)));
  }
  return most;
}

/** The four sides of a step and its top, each with a start 9 m away in the step's own space. */
const starts = ({ half: { x, y, z } }: Box) =>
  (
    [
      ["+x", x + 9, y, 0],
      ["-x", -x - 9, y, 0],
      ["+z", 0, y, z + 9],
      ["-z", 0, y, -z - 9],
      ["top", x * 0.5, y + 9, 0],
    ] as const
  ).map(([side, ...at]) => ({ side, at: new Vector3(...at) }));

/** Flies a hunter into a step while the giant walks on. */
function meet(k: number, start: Vector3, speed: number) {
  const world = new World(1, 0);
  const me = world.join()!;
  for (let i = 0; i < 120; i++) world.step();
  const { box } = giantOf(world).steps[k];
  box.toWorld(start, me.pos);
  me.state = "air";
  const to = box.toWorld(new Vector3(), new Vector3());
  me.vel.copy(to).sub(me.pos).normalize().multiplyScalar(speed);
  let most = 0;
  const play = (seconds: number, input: () => Partial<Input>, until = () => false) => {
    for (let i = 0; i < seconds * 60 && !until(); i++) {
      world.send(me.id, { ...idle(), ...input() });
      world.step();
      if (me.state !== "ground") most = Math.max(most, sunk(world, me));
    }
  };
  const toward = () => box.toWorld(new Vector3(), new Vector3()).sub(me.pos).normalize();
  return { world, me, box, play, toward, deepest: () => most };
}

for (const speed of [12, 45])
  test(`no step lets a hunter in who flies at it with ${speed} m a second`, () => {
    const bad: string[] = [];
    for (let k = 0; k < 8; k++)
      for (const { side, at } of starts(giantOf(new World(1, 0)).steps[k].box)) {
        const m = meet(k, at, speed);
        m.play(5, () => ({ look: m.toward(), y: 1 }));
        if (m.deepest() > 0.05) bad.push(`step${k} ${side} ${m.deepest().toFixed(2)} m`);
      }
    expect(bad).toEqual([]);
  });

test("whoever hooks a step can leave it again", () => {
  const stuck: string[] = [];
  for (let k = 0; k < 8; k++)
    for (const { side, at } of starts(giantOf(new World(1, 0)).steps[k].box)) {
      const m = meet(k, at, 0);
      const from = m.me.pos.clone();
      let i = 0;
      let bit = false;
      m.play(6, () => {
        bit ||= !!m.me.hook;
        return { look: m.toward(), hook: i++ > 5 };
      });
      const isGone = () =>
        m.box.toLocal(m.me.pos, l).length() > m.box.half.length() + 15 || m.me.pos.y < 1;
      const away = from.sub(m.box.pos).setY(0).normalize();
      m.play(12, () => ({ look: away, y: 1, dodge: i++ % 30 < 3 }), isGone);
      if (!bit || !isGone()) stuck.push(`step${k} ${side}`);
    }
  expect(stuck).toEqual([]);
});
