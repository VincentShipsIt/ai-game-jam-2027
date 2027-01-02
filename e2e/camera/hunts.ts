/**
 * Hunts to look at through a camera. `record` plays one and keeps every input in the format of a
 * saved hunt, and beside it what the hand on the mouse did and what the person looked for.
 * `watch` plays the same hunt again and shows it through the camera of this checkout.
 */
import { Vector3 } from "three";
import { Bare, Player, Recorder, readReplay } from "../../src/replay";
import { createBot } from "../../src/sim/bot";
import { random } from "../../src/sim/boxes";
import type { Fighter, Input } from "../../src/sim/fighter";
import type { Inside } from "../../src/sim/inside";
import { createInsideBot } from "../../src/sim/inside-bot";
import { createKeelpickerBot } from "../../src/sim/keelpicker-bot";
import { T } from "../../src/sim/tuning";
import { eye, type World } from "../../src/sim/world";
import { DT, Page } from "./page";
import { type Gaze, Hand, Mind } from "./person";

export type Place = "outside" | "inside";
export type Who = "person" | "computer";
export interface Setup {
  place: Place;
  who: Who;
  seed: number;
  /** Which giant. Inside it decides the second stretch: salt, street or lung. */
  map: number;
  /** Seconds of the rules at most. */
  most: number;
}
/** One picture of a hunt. */
interface Frame {
  /** False while a hard blow holds the picture. */
  steps: boolean;
  /** What the mouse turned, right and down positive. */
  x: number;
  y: number;
  gaze: Gaze;
}
export interface Track extends Setup {
  saved: string;
  frames: Frame[];
  /** Where the hunter was every half second, to prove that the hunt is the same again. */
  trace: number[][];
}

const clone = (g: Gaze): Gaze => ({ ...g, at: g.at.clone() });
const place = (me: Fighter, world: World) => [
  ...me.pos.toArray(),
  ...world.giant.torso.pos.toArray(),
];

/** The place a look is meant for. */
function meant(rules: World | Inside, me: Fighter, look: Vector3, out: Vector3) {
  const from = eye(me, new Vector3());
  const hit = rules.aimAt(from, look, 120, 0);
  return out.copy(from).addScaledVector(look, hit ? Math.max(4, hit.distance) : 60);
}

export function record(setup: Setup): Track {
  const { place: where, who, seed, map, most } = setup;
  const start = { commit: "dev", map, seed, size: T.company.size, friends: [] };
  const bare = new Bare(start);
  const { world } = bare;
  const recorder = new Recorder(world, seed, "dev");
  if (where === "inside") {
    bare.enter();
    recorder.into(bare.hall!);
  }
  const { me, hall } = bare;
  const page = new Page(world, me, hall, who === "computer");
  recorder.turn = page.controls;
  recorder.frame = { width: 1280, height: 720 };
  const insideBot = createInsideBot();
  const bot = map === 1 ? createKeelpickerBot() : createBot(false);
  const own = (): Input => (hall ? insideBot(hall, me) : bot(world, me));
  const hand = new Hand(seed);
  const mind = new Mind(seed);
  const cross = new Vector3(),
    at = new Vector3();
  const frames: Frame[] = [];
  const trace: number[][] = [];
  let over = 0;
  for (let steps = 0; steps < most / DT; ) {
    let x = 0,
      y = 0;
    if (who === "person") {
      page.cross(cross);
      hand.step(mind.gaze, Math.atan2(cross.x, cross.z), Math.asin(cross.y), page.lens);
      ({ x, y } = hand);
      page.turn(x, y);
    }
    // The hand saw this; the mind goes on below.
    const gaze = clone(mind.gaze);
    const isStill = page.freeze > 0;
    if (isStill) page.freeze -= DT;
    else {
      const isOver = hall ? hall.outcome !== "fighting" : world.outcome !== "fighting";
      if (isOver) page.step(null);
      else {
        let input = own();
        if (who === "person") {
          meant(hall ?? world, me, input.look, at);
          page.cross(cross);
          input = page.aimed(
            mind.step(me, eye(me, new Vector3()), input, at, page.lens.position, cross),
          );
        }
        page.step(input);
      }
      if (steps % 30 === 0) trace.push(place(me, world));
      steps++;
      if (isOver && ++over > 30) break;
    }
    page.draw();
    frames.push({ steps: !isStill, x, y, gaze });
  }
  return { ...setup, saved: recorder.save(), frames, trace };
}

/**
 * Plays a track again and calls `each` after every picture. With `eyes` "same" the mouse moves as
 * it did. With "live" the same person looks for the same things, but at what this camera shows, so
 * that another camera is not judged by corrections that were meant for the old one.
 */
export function watch(
  track: Track,
  eyes: "same" | "live",
  each: (
    page: Page,
    hand: { x: number; y: number },
    steps: number,
    shaken: Page | null,
    gaze: Gaze,
  ) => void,
  /** Draws every picture a second time, with the shaking that the first one leaves out. */
  shakes = false,
  aspect = 16 / 9,
) {
  const replay = readReplay(track.saved);
  const bare = new Bare(replay);
  const player = new Player(replay, bare);
  const { world, me, hall } = bare;
  const page = new Page(world, me, hall, track.who === "computer", aspect);
  bare.advance = () => page.step(null);
  const twin = shakes ? new Page(world, me, hall, track.who === "computer", aspect) : null;
  const rand = random(track.seed);
  const still = Math.random;
  const hand = new Hand(track.seed);
  const cross = new Vector3();
  const turned = { x: 0, y: 0 };
  let steps = 0,
    drift = 0;
  for (const f of track.frames) {
    turned.x = f.x;
    turned.y = f.y;
    if (track.who === "person") {
      if (eyes === "live") {
        page.cross(cross);
        hand.step(f.gaze, Math.atan2(cross.x, cross.z), Math.asin(cross.y), page.lens);
        turned.x = hand.x;
        turned.y = hand.y;
      }
      twin?.turn(turned.x, turned.y);
      // At the steepest look the mouse turns nothing more.
      const { pitch } = page.controls;
      page.turn(turned.x, turned.y);
      turned.y = pitch - page.controls.pitch;
    }
    if (f.steps) {
      page.freeze = 0;
      player.step();
      if (twin) {
        twin.controls.still += DT;
        twin.notice();
      }
      if (steps % 30 === 0) {
        const was = track.trace[steps / 30];
        place(me, world).forEach((v, i) => {
          drift = Math.max(drift, Math.abs(v - was[i]));
        });
      }
      steps++;
    }
    page.draw();
    if (twin) {
      Math.random = rand;
      twin.draw();
      Math.random = still;
    }
    each(page, turned, steps, twin, f.gaze);
    page.wasHit = false;
  }
  return { steps, drift, page };
}
