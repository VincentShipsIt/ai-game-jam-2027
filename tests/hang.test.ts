import { expect, test } from "bun:test";
import { DEVICES, measure } from "./person";

/**
 * Hanging on the cable, tried by someone with human hands. The computer players win their hunts
 * with controls nobody can hold still, because they never have to: this is what they don't notice.
 */
const SEEDS = [1, 2, 3, 4];
for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill"].entries())
  for (const device of DEVICES)
    test(`a person can hang still and get around on ${name}, with ${device}`, () => {
      const m = measure(map, device, SEEDS);
      expect(m.hung).toBeGreaterThan(5);
      // Hands off: at rest soon, also out of a swing, and then the height stays.
      expect(m.rest).toBeLessThan(2.5);
      expect(m.stop).toBeLessThan(2.5);
      expect(m.height).toBeLessThan(0.5);
      // A short press is a step, not a swing.
      expect(m.step).toBeLessThan(2.5);
      expect(m.reached / m.tried).toBeGreaterThan(0.7);
    }, 20_000);
