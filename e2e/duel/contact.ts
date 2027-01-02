/**
 * Does the drawn blade touch where the rules say a blow lands? `bun e2e/duel/contact.ts`
 * Runs without a browser, with both hunters, one picture for every step of the rules.
 *
 * For each blow: how far the drawn edge is from the point of the hit in the picture of the event,
 * in metres and in pixels at 1920x1080, and in which picture the edge first touches the drawn
 * monster, counted from the event (below zero is early).
 */
import "../faults/canvas";
import { readFileSync } from "node:fs";
import { type Box3, Matrix4, Mesh, type Object3D, Ray, Scene, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Duel, type DuelEvent } from "../../src/sim/duel";
import { type Input, idle } from "../../src/sim/fighter";
import { T } from "../../src/sim/tuning";

// The new hunter is chosen by the address and loads its model from a file.
Object.assign(globalThis, { location: { search: "?hunter=new" } });
const model = readFileSync("assets/game/hunter.glb");
GLTFLoader.prototype.loadAsync = function () {
  return this.parseAsync(
    model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength),
    "",
  );
};
const { HunterLook } = await import("../../src/render/hunter");
const { BeastLook } = await import("../../src/render/beast");
const { DuelCamera } = await import("../../src/render/duel-camera");
const { drawPair, hearPair, pairOf } = await import("../../src/render/duel-pair");

// biome-ignore lint/suspicious/noExplicitAny: a measuring tool reads the drawn parts directly.
type Any = any;
const W = 1920;
const H = 1080;
/** Nearer than this counts as touching. */
const TOUCH = 0.03;

interface Solid {
  mesh: Mesh;
  tris: Triangle[];
  box: Box3;
  inv: Matrix4;
  scale: number;
}
function solids(root: Object3D): Solid[] {
  const all: Solid[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const at = g.getAttribute("position");
    const tris: Triangle[] = [];
    for (let i = 0; i < at.count; i += 3)
      tris.push(
        new Triangle(
          new Vector3().fromBufferAttribute(at, i),
          new Vector3().fromBufferAttribute(at, i + 1),
          new Vector3().fromBufferAttribute(at, i + 2),
        ),
      );
    g.computeBoundingBox();
    all.push({ mesh: o, tris, box: g.boundingBox!.clone(), inv: new Matrix4(), scale: 1 });
  });
  return all;
}
const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));
const q = new Vector3();
const c = new Vector3();
const ray = new Ray(new Vector3(), new Vector3(0.31, 0.93, 0.17).normalize());
const hit = new Vector3();
/** Metres from a point to the drawn surface, below zero inside. */
function gapTo(all: Solid[], at: Vector3) {
  let best = 9;
  for (const s of all) {
    if (!shown(s.mesh)) continue;
    q.copy(at).applyMatrix4(s.inv);
    if (s.box.distanceToPoint(q) * s.scale > Math.max(best, 0)) continue;
    let d = 9e9;
    for (const t of s.tris) d = Math.min(d, t.closestPointToPoint(q, c).distanceToSquared(q));
    d = Math.sqrt(d) * s.scale;
    if (s.box.containsPoint(q)) {
      ray.origin.copy(q);
      let n = 0;
      for (const t of s.tris) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) n++;
      if (n % 2) d = -d;
    }
    best = Math.min(best, d);
  }
  return best;
}

/** Points along the drawn blade, in its own measure. */
function edgeOf(root: Object3D) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const pts: Vector3[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const at = o.geometry.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const v = new Vector3()
        .fromBufferAttribute(at, i)
        .applyMatrix4(o.matrixWorld)
        .applyMatrix4(inv);
      if (v.y > 0.2) pts.push(v);
    }
  });
  // The outermost points of each slice along the blade.
  const out: Vector3[] = [];
  const top = Math.max(...pts.map((v) => v.y));
  for (let k = 0; k < 24; k++) {
    const y0 = 0.2 + ((top - 0.2) * k) / 24;
    const y1 = 0.2 + ((top - 0.2) * (k + 1)) / 24 + 1e-6;
    const slice = pts.filter((v) => v.y >= y0 && v.y < y1);
    if (!slice.length) continue;
    slice.sort((a, b) => a.z - b.z);
    out.push(slice[0], slice[slice.length >> 1], slice[slice.length - 1]);
  }
  return out;
}

type Step = [number, Partial<Input>] | ["provoke"] | ["until", number];
const tap = (after = 18): Step[] => [
  [3, { strike: true }],
  [after, {}],
];
const up: Step[] = [
  [1, { up: true }],
  [1, { strike: true }],
  [26, {}],
];
const CASES: { name: string; gap: number; script: Step[] }[] = [
  { name: "chain", gap: 3, script: [...tap(), ...tap(), ...tap(30)] },
  { name: "chain far", gap: 5, script: [...tap(), ...tap(), ...tap(30)] },
  {
    name: "heavy",
    gap: 3,
    script: [
      [30, { strike: true }],
      [30, {}],
    ],
  },
  { name: "finisher", gap: 3, script: [...tap(), ...tap(), [30, { strike: true }], [30, {}]] },
  {
    name: "counter",
    gap: 6,
    script: [
      ["provoke"],
      ["until", 0.1],
      [1, { brace: true }],
      [20, {}],
      [3, { strike: true }],
      [25, {}],
    ],
  },
  {
    name: "arrive",
    gap: 10,
    script: [
      [1, { hook: true }],
      [50, {}],
    ],
  },
  {
    name: "air",
    gap: 3,
    script: [
      ...tap(),
      ...tap(),
      ...up,
      ...tap(15),
      ...tap(15),
      ...tap(15),
      [20, { strike: true }],
      [20, {}],
    ],
  },
];

interface Row {
  name: string;
  metres: number;
  pixels: number;
  first: number | null;
  gap: number;
  tips: number[][];
}

async function measure(rigged: boolean) {
  const rows: Row[] = [];
  for (const k of CASES) {
    const d = new Duel(1);
    const scene = new Scene();
    const pair = pairOf(d);
    const hunters = new HunterLook(scene, pair);
    hunters.calm();
    for (let i = 0; i < 200 && !hunters.rigged; i++) await Bun.sleep(5);
    const look = hunters as Any;
    if (!rigged) {
      look.rig?.body.removeFromParent();
      look.rig = undefined;
      look.hero.visible = look.arcs.visible = true;
    }
    const beast = new BeastLook();
    const cam = new DuelCamera();
    cam.size(W / H);
    const body = solids(beast.root);
    const blades: Object3D[] = rigged
      ? look.rig.gear.blades.map((b: Any) => b.blade.root)
      : look.tools.map((t: Any) => t.group);
    const edges = blades.map(edgeOf);
    d.me.pos.set(0, 0, 0);
    d.beast.pos.set(0, 0, -k.gap);
    d.beast.facing = 0;
    d.beast.set("drift");
    d.beast.patience = 1e9;
    d.beast.health = 1000;
    const s = new Vector3();
    const draw = (input: Partial<Input>) => {
      d.send(0, { ...idle(), look: cam.look.clone(), ...input });
      d.step();
      for (const e of d.events) hearPair(hunters, e);
      cam.follow(d, T.step);
      drawPair(hunters, beast, pair, d, cam.lens.position, T.step, d.time);
      scene.updateMatrixWorld(true);
      beast.root.updateMatrixWorld(true);
      for (const b of body) {
        b.inv.copy(b.mesh.matrixWorld).invert();
        b.mesh.getWorldScale(s);
        b.scale = (s.x + s.y + s.z) / 3;
      }
    };
    for (let i = 0; i < 60; i++) {
      d.beast.pos.set(0, 0, -k.gap);
      d.beast.vel.set(0, 0, 0);
      draw({});
    }
    const world = () =>
      edges.map((e, i) => e.map((v) => v.clone().applyMatrix4(blades[i].matrixWorld)));
    const local = (v: Vector3) => {
      const f = d.me.facing;
      const x = v.x - d.me.pos.x;
      const z = v.z - d.me.pos.z;
      return [
        x * Math.cos(f) - z * Math.sin(f),
        v.y - d.me.pos.y,
        x * Math.sin(f) + z * Math.cos(f),
      ];
    };
    // Per picture: which blow is under way and how near each edge is.
    const track: { id: number; near: number[] }[] = [];
    const events: {
      at: number;
      id: number;
      e: Extract<DuelEvent, { type: "blow" }>;
      row: Row;
      b: number;
    }[] = [];
    const frame = (input: Partial<Input>) => {
      draw(input);
      const act = d.me.moves.act;
      if (!act) {
        track.push({ id: -1, near: [9, 9] });
        return;
      }
      const pts = world();
      const near = pts.map((e) => Math.min(...e.map((v) => gapTo(body, v))));
      track.push({ id: act.id, near });
      for (const e of d.events) {
        if (e.type !== "blow") continue;
        let metres = 99;
        let b = 0;
        let from = e.at;
        pts.forEach((edge, i) => {
          for (const v of edge) {
            const m = v.distanceTo(e.at);
            if (m < metres) [metres, b, from] = [m, i, v];
          }
        });
        const A = from.clone().project(cam.lens);
        const B = e.at.clone().project(cam.lens);
        const name =
          e.move === "quick"
            ? `tap ${e.index + 1}`
            : e.move === "pass"
              ? `air cut ${e.index + 1}`
              : e.finish && e.move === "heavy"
                ? "finisher"
                : e.move;
        events.push({
          at: track.length - 1,
          id: act.id,
          e,
          b,
          row: {
            name: k.name === "chain far" ? `${name} (from 5 m)` : name,
            metres,
            pixels: Math.hypot(((A.x - B.x) * W) / 2, ((A.y - B.y) * H) / 2),
            first: null,
            gap: near[b],
            tips: pts.map((edge) => local(edge[edge.length - 1])),
          },
        });
      }
    };
    for (const st of k.script) {
      if (st[0] === "provoke") d.provoke("rush");
      else if (st[0] === "until") while (d.beast.landsIn! > st[1]) frame({});
      else for (let i = 0; i < st[0]; i++) frame(st[1]);
    }
    for (const ev of events) {
      if (k.name !== "chain" && k.name !== "chain far" && ev.e.move === "quick") continue;
      const i = track.findIndex((t) => t.id === ev.id && t.near[ev.b] <= TOUCH);
      ev.row.first = i < 0 ? null : i - ev.at;
      rows.push(ev.row);
    }
  }
  return rows;
}

const verbose = process.argv.includes("--tips");
for (const rigged of [true, false]) {
  if (process.argv.includes("--new") && !rigged) continue;
  console.log(`\n${rigged ? "New hunter" : "Old hunter"}`);
  console.log(
    "| Blow | Edge to hit point (m) | Pixels | First touch (pictures) | Edge to body at event (m) |",
  );
  console.log("|---|---|---|---|---|");
  for (const r of await measure(rigged))
    console.log(
      `| ${r.name} | ${r.metres.toFixed(2)} | ${r.pixels.toFixed(0)} | ${r.first ?? "never"} | ${r.gap.toFixed(2)} |${verbose ? ` ${JSON.stringify(r.tips.map((t) => t.map((x) => +x.toFixed(2))))}` : ""}`,
    );
}
