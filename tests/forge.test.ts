import { afterAll, beforeAll, expect, test } from "bun:test";
import "../e2e/faults/canvas";
import { createHash, type Hash } from "node:crypto";
import { type InstancedMesh, type Mesh, Vector3, type WebGLRenderer } from "three";
import {
  type Forged,
  forge,
  type Name,
  namesFor,
  type Place,
  placeOf,
  type Result,
  Shapes,
} from "../src/render/forge";
import { InsideView } from "../src/render/inside";
import type { Quality } from "../src/render/quality";
import { finish } from "../src/render/steps";
import { Hollow } from "../src/sim/hollow";
import { Inside, WAYS } from "../src/sim/inside";

const halls: [string, () => Inside][] = [
  ...[null, ...WAYS].map((way): [string, () => Inside] => [
    way ?? "plain",
    () => new Inside(7, 1, 5, way),
  ]),
  ["hollow", () => new Hollow(7, 1, 1)],
  ["hollow on the other side", () => new Hollow(8, 1, 1)],
];

/** Everything in a result: names, kinds and numbers, in order. */
function read(value: unknown, into: Hash) {
  if (ArrayBuffer.isView(value)) {
    into.update(`${value.constructor.name} ${value.byteLength} `);
    into.update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  } else if (value && typeof value === "object") {
    into.update(`${value.constructor.name} {`);
    for (const [key, part] of Object.entries(value)) {
      into.update(`${key}: `);
      read(part, into);
    }
    into.update("} ");
  } else into.update(`${typeof value} ${value} `);
  return into;
}
const print = (value: unknown) => read(value, createHash("sha1")).digest("hex");

const renderer = new Proxy({}, { get: () => () => null }) as WebGLRenderer;
/** Each thing in the hall with its place and its shape. */
function look(hall: Inside, shapes?: Shapes, shadows = true) {
  const quality = { shadows, hdr: true, smooth: true } as Quality;
  const view = finish(InsideView.build(renderer, quality, hall, shapes));
  // The plants only get their places in the first picture.
  (view as unknown as { breathe(detail: boolean, eye: Vector3): void }).breathe(
    shadows,
    new Vector3(2, 8, -40),
  );
  view.scene.updateMatrixWorld(true);
  const seen: string[] = [];
  view.scene.traverse((o) => {
    const { geometry } = o as Mesh;
    const many = o as InstancedMesh;
    seen.push(
      print([
        o.type,
        o.visible,
        o.matrixWorld.elements,
        many.isInstancedMesh ? [many.count, many.instanceMatrix.array] : null,
        geometry ? Object.entries(geometry.attributes).map(([k, a]) => [k, a.array]) : null,
        geometry?.index?.array,
      ]),
    );
  });
  view.leave();
  return seen;
}

/** As in the game: made by the worker, which has no page at all. */
function fromWorker(place: Place) {
  const worker = new Worker(new URL("../src/render/forge.worker.ts", import.meta.url).href);
  const ready = new Map<Name, Result>();
  return new Promise<Map<Name, Result>>((resolve, reject) => {
    worker.onerror = (e) => reject(new Error(e.message));
    worker.onmessage = ({ data }: MessageEvent<Forged>) => {
      if ("done" in data) resolve(ready);
      else ready.set(data.name, data.result);
    };
    worker.postMessage(place);
  }).finally(() => worker.terminate());
}

const page = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
  removeEventListener() {},
};
const before = new Map<string, PropertyDescriptor | undefined>();
beforeAll(() => {
  for (const [key, value] of Object.entries({ ...page, window: page })) {
    before.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
});
afterAll(() => {
  for (const [key, was] of before)
    if (was) Object.defineProperty(globalThis, key, was);
    else Reflect.deleteProperty(globalThis, key);
});

for (const [title, make] of halls) {
  test(`${title}: every shape survives the way out of the worker`, () => {
    const place = placeOf(make());
    for (const name of namesFor(place)) {
      const made = finish(forge(name, place));
      expect([name, print(structuredClone(made))]).toEqual([name, print(made)]);
    }
  });

  test(`${title}: a hall from ready shapes is the same as one made on the spot`, async () => {
    const place = placeOf(make());
    const ready = await fromWorker(place);
    const asked = new Set<Name>();
    const get = ready.get.bind(ready);
    ready.get = (name) => {
      asked.add(name);
      return get(name);
    };
    for (const shadows of [true, false])
      expect(look(make(), new Shapes(place, ready), shadows)).toEqual(
        look(make(), undefined, shadows),
      );
    // The worker makes what the hall asks for, no more and no less.
    expect([...asked].sort()).toEqual(namesFor(place).sort());
  });
}

test("a hunt changes nothing in a small dungeon but the side of its steps", () => {
  const floors = (seed: number) => new Hollow(seed, 1, 1).floors;
  const sides = (seed: number) =>
    floors(seed)
      .map((f) => Math.sign(f.x))
      .join();
  const same = (seed: number) => floors(seed).map((f) => ({ ...f, x: Math.abs(f.x) }));
  for (let seed = 2; seed < 40; seed++) expect(same(seed)).toEqual(same(1));
  expect(new Set(Array.from({ length: 40 }, (_, seed) => sides(seed))).size).toBeGreaterThan(8);
});
