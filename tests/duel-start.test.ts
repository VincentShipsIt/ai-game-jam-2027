import "../e2e/faults/canvas";
import { expect, test } from "bun:test";
import { type Material, type Mesh, Scene, Vector3 } from "three";
import { BeastLook } from "../src/render/beast";
import { drawPair, hearPair, pairOf } from "../src/render/duel-pair";
import { Debris } from "../src/render/effects";
import { HunterLook } from "../src/render/hunter";
import { clash } from "../src/render/look/clash";
import { Duel } from "../src/sim/duel";
import { createDuelBot } from "../src/sim/duel-bot";
import { T } from "../src/sim/tuning";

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

test("nothing new has to be built after the first picture", async () => {
  const scene = new Scene();
  const first = new Duel(1);
  const pair = pairOf(first);
  const hunters = new HunterLook(scene, pair);
  hunters.calm();
  const beast = new BeastLook();
  scene.add(beast.root, new Debris(10, "#a98a63", 20, 1, true).mesh);
  clash(scene);
  const eye = new Vector3(0, 3, 8);
  await hunters.ready;
  drawPair(hunters, beast, pair, first, eye, T.step, 0);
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
  // The hunter's model is there before the first picture.
  expect(later).toMatch(/^ {2}async prepare\(duel: Duel\) \{\s*await this\.hunters\.ready;/);
  expect(later).not.toMatch(
    /new (Mesh|\w*Material|\w*Light|Sprite|Points|Debris)\b|\.add\(|clash\(/,
  );
});
