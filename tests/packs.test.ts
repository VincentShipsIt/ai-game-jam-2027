import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Sound } from "../src/render/audio";
import { PageSound } from "../src/render/ears";
import { PACKS } from "../src/render/packs";
import { Recorded } from "../src/render/recorded";
import { World } from "../src/sim/world";

const NAMES = ["core", "breakpalm", "town", "music"];
/** A pack without a sound in it. */
const empty = new Uint8Array([2, 0, 0, 0, 123, 125]);
/** The packs that do not come. */
let lost: string[] = [];
Object.assign(globalThis, {
  AudioContext: class {},
  OfflineAudioContext: class {},
  fetch: async (name: string) =>
    lost.includes(name) ? new Response("", { status: 404 }) : new Response(empty),
});
const fill = () => Object.assign(PACKS, Object.fromEntries(NAMES.map((n) => [n, n])));

test("a pack that does not come, or is broken, is no error", async () => {
  fill();
  for (const name of ["core", "breakpalm", "town"]) {
    lost = [name];
    // A page asks only once, so each of these is a page of its own.
    const page: typeof import("../src/render/recordings") = await import(
      `../src/render/recordings?without=${name}`
    );
    expect(await page.loadSounds(0)).toBe(false);
  }
});

test("without the music the sounds made in code come back, also inside a giant", async () => {
  fill();
  lost = ["music"];
  const calls: string[] = [];
  const old = {
    start: Sound.prototype.start,
    stop: Sound.prototype.stop,
    inside: Sound.prototype.inside,
  };
  const { start, stop } = Recorded.prototype;
  Sound.prototype.start = () => void calls.push("start");
  Sound.prototype.stop = () => void calls.push("stop");
  Sound.prototype.inside = () => void calls.push("inside");
  Recorded.prototype.start = () => void calls.push("recordings start");
  Recorded.prototype.stop = () => void calls.push("recordings stop");
  try {
    const sound = new PageSound(0);
    const world = new World(1, 0);
    const me = world.join()!;
    sound.start();
    sound.inside();
    sound.picture(world, null, me, new Vector3(), 0, 0);
    await Bun.sleep(50);
    expect(calls).toEqual([
      ...["recordings start", "start", "inside"],
      ...["stop", "recordings stop", "start", "inside"],
    ]);
    // From now on as in a build without recordings.
    calls.length = 0;
    sound.start();
    sound.step(world, null, me, new Vector3());
    expect(calls).toEqual(["start"]);
  } finally {
    Object.assign(Sound.prototype, old);
    Object.assign(Recorded.prototype, { start, stop });
  }
});
