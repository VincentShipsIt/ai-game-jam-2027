import { createBot } from "../../src/sim/bot";
import { createHushbillBot } from "../../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../../src/sim/keelpicker-bot";
import { T } from "../../src/sim/tuning";
import { World } from "../../src/sim/world";
import { median } from "./stats";

const CHUNK = 60;
const CHUNKS = 30;
const ROUNDS = 9;

function hunt(map: number, size: number) {
  const world = new World(1, map, size);
  const me = world.join()!;
  const bot = map === 2 ? createHushbillBot() : map === 1 ? createKeelpickerBot() : createBot();
  return () => {
    const from = process.threadCpuUsage();
    for (let i = 0; i < CHUNK; i++) {
      world.send(me.id, bot(world, me));
      world.step();
    }
    const { user, system } = process.threadCpuUsage(from);
    return user + system;
  };
}

/**
 * How many times longer a rule step takes with four times the company. Both hunts advance in
 * turns, one second of play at a time, so they meet the same load. Only processor time of this
 * thread counts, so waiting for other programs does not.
 */
export function ruleGrowth(map: number) {
  const size = T.company.size;
  const warm = hunt(map, size);
  for (let i = 0; i < CHUNKS; i++) warm();
  const small = new Array<number>(CHUNKS).fill(Number.POSITIVE_INFINITY);
  const large = [...small];
  for (let r = 0; r < ROUNDS; r++) {
    const a = hunt(map, size);
    const b = hunt(map, size * 4);
    for (let c = 0; c < CHUNKS; c++) {
      let x: number;
      let y: number;
      if ((r + c) % 2) {
        y = b();
        x = a();
      } else {
        x = a();
        y = b();
      }
      small[c] = Math.min(small[c], x);
      large[c] = Math.min(large[c], y);
    }
  }
  return median(small.map((x, c) => large[c] / x));
}
