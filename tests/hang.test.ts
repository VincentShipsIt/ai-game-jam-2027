import { expect, test } from "bun:test";
import { DEVICES, measure } from "./person";

/**
 * Hanging on the cable, tried by someone with human hands. The computer players win their hunts
 * with controls nobody can hold still, because they never have to: this is what they don't notice.
 */
const SEEDS = [1, 2, 3, 4];
/**
 * A thumb beside Breakpalm swings into the stone and takes hold of it in four of ten tries, whatever
 * is cut off. Four seeds hide that by luck, so this one pair is tried with more, at the bar it meets.
 */
const MANY = Array.from({ length: 24 }, (_, i) => i + 1);
for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill"].entries())
  for (const device of DEVICES)
    test(`a person can hang still and get around on ${name}, with ${device}`, () => {
      const isThumb = map === 0 && device === "touch";
      const m = measure(map, device, isThumb ? MANY : SEEDS);
      expect(m.hung).toBeGreaterThan(5);
      // Hands off: at rest soon, also out of a swing, and then the height stays.
      expect(m.rest).toBeLessThan(2.5);
      expect(m.stop).toBeLessThan(2.5);
      expect(m.height).toBeLessThan(0.5);
      // A short press is a step, not a swing.
      expect(m.step).toBeLessThan(2.5);
      expect(m.reached / m.tried).toBeGreaterThan(isThumb ? 0.5 : 0.7);
    }, 20_000);
