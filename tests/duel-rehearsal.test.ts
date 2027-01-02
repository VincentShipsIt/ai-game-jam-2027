import "../e2e/faults/canvas";
import { expect, test } from "bun:test";
import { type Material, type Mesh, Scene, Vector3 } from "three";
import { BeastLook } from "../src/render/beast";
import { drawPair, hearPair, pairOf } from "../src/render/duel-pair";
import { everyEvent, rehearse } from "../src/render/duel-rehearsal";
import { Debris } from "../src/render/effects";
import { HunterLook } from "../src/render/hunter";
import { clash } from "../src/render/look/clash";
import { Duel } from "../src/sim/duel";
import { createDuelBot } from "../src/sim/duel-bot";
import { T } from "../src/sim/tuning";

test("every kind of event in the duel is rehearsed", async () => {
  const text = await Bun.file("src/sim/duel.ts").text();
  const list = text.slice(
    text.indexOf("export type DuelEvent"),
    text.indexOf("export class Beast"),
  );
  const kinds = [...list.matchAll(/type: "(\w+)"/g)].map((m) => m[1]).sort();
  expect(kinds.length).toBeGreaterThan(20);
  const rehearsed = [...new Set<string>(everyEvent(new Vector3()).map((e) => e.type))].sort();
  expect(rehearsed).toEqual(kinds);
});

test("the rehearsal shows the cable, the air, every attack and a fall", () => {
  const seen = new Set<string>();
  const d = rehearse(
    (d) => {
      if (d.me.hook) seen.add("cable");
      if (d.aloft >= 0) seen.add("air");
      if (d.isGuarding) seen.add("guard");
      if (d.wounds.isLow) seen.add("low");
      if (d.beast.landsIn !== null) seen.add(d.beast.attack);
      if (d.beast.isBroken) seen.add("broken");
    },
    (e) => seen.add(e.type),
  );
  for (const k of ["cable", "air", "guard", "low", "rush", "sweep", "slam", "broken"])
    expect([k, seen.has(k)]).toEqual([k, true]);
  expect(d.outcome).toBe("won");
});

/** What the graphics card has to build for a scene. */
function built(scene: Scene) {
  const all = new Set<string>();
  scene.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    if (m) for (const one of [m].flat()) all.add(one.uuid);
    if ("isLight" in o) all.add(o.uuid);
  });
  return all;
}

test("nothing new has to be built once the duel runs", () => {
  const scene = new Scene();
  const first = new Duel(1);
  const pair = pairOf(first);
  const hunters = new HunterLook(scene, pair);
  hunters.calm();
  const beast = new BeastLook();
  scene.add(beast.root, new Debris(10, "#a98a63", 20, 1, true).mesh);
  clash(scene);
  const eye = new Vector3(0, 3, 8);
  rehearse(
    (d, dt) => {
      pair.fighters = d.fighters;
      drawPair(hunters, beast, pair, d, eye, dt, d.time);
    },
    (e) => hearPair(hunters, e),
  );
  const before = built(scene);
  const d = new Duel(7);
  const bot = createDuelBot("parries", 7);
  pair.fighters = d.fighters;
  for (let i = 0; i < 60 * 15; i++) {
    d.send(0, bot(d));
    d.step();
    for (const e of d.events) hearPair(hunters, e);
    if (i % 3 === 0) drawPair(hunters, beast, pair, d, eye, T.step * 3, d.time);
  }
  expect([...built(scene)].filter((id) => !before.has(id))).toEqual([]);
});

test("the duel's view makes its effects only when it is built", async () => {
  // Anything made later would miss the preparation before the first picture.
  const text = await Bun.file("src/render/duel.ts").text();
  const later = text.slice(text.indexOf("  async prepare("));
  expect(later.length).toBeGreaterThan(1000);
  expect(later).not.toMatch(
    /new (Mesh|\w*Material|\w*Light|Sprite|Points|Debris)\b|\.add\(|clash\(/,
  );
});
