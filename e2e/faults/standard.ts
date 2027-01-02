import { BODY } from "./body";
import { LIMIT } from "./detect";

/**
 * Fixed settings for comparing before and after. Never edit one that was pushed: add another
 * number.
 */
export const STANDARDS: Record<
  number,
  {
    seeds: number;
    minutes: number;
    fps: number;
    players: Record<number, string[]>;
    limit: typeof LIMIT;
    body: typeof BODY;
  }
> = {
  // 1 and 2 came before the camera direction was rounded and the shake had dice of its own.
  3: {
    seeds: 3,
    minutes: 2,
    fps: 60,
    players: {
      0: ["bot", "bot2", "swing", "wild"],
      1: ["bot", "bot2", "swing", "wild"],
      2: ["bot", "swing", "wild"],
    },
    limit: { hunter: 0.15, camera: 0.05, rope: 0.1, hover: 1, hook: 1, gap: 6 },
    body: { height: 1.9, radius: 0.3 },
  },
};
export const LATEST = 3;

export function standard(n = LATEST) {
  const s = STANDARDS[n];
  if (!s) throw new Error(`No standard ${n}`);
  Object.assign(LIMIT, s.limit);
  Object.assign(BODY, s.body);
  return s;
}
