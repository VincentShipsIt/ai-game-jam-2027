import { expect, test } from "bun:test";
import { Box3, BufferGeometry, Vector3 } from "three";
import { join, type Placed, SHAPES, shape } from "../src/render/parts";
import {
  BUILDINGS,
  COMMON,
  EMPTY,
  GROUND,
  LAST_STAGE,
  MOST_LEVEL,
  MOST_SIZE,
  PIVOTS,
  PLOT,
  PLOT_SCALE,
  PLOTS,
  type Row,
  SCAFFOLD,
  type Stage,
  standing,
} from "../src/render/village";
import { GOODS } from "../src/sim/goods";
import { BUILDING_IDS, MAX_LEVEL, newTown, villageSize } from "../src/sim/town";
import { T } from "../src/sim/tuning";

const STAGES: Stage[] = [0, 1, 2, 3];
const MATERIALS = ["wood", "slate", "stone", "bronze", "light", "ember"] as const;
const LISTS: Record<string, readonly Row[]> = {
  ...BUILDINGS,
  COMMON,
  EMPTY,
  GROUND,
  PLOT,
  SCAFFOLD,
};

/** Everything that stands still or moves, without the ground. */
function village(stage: Stage, level: number, size: number) {
  const all: Placed[] = [{ rows: standing(COMMON, { stage, size }), at: [0, 0, 0], scale: 1 }];
  for (const id of BUILDING_IDS) {
    const rows = [...PLOT, ...(level ? BUILDINGS[id] : EMPTY)];
    const [x, z] = PLOTS[id];
    all.push({
      rows: standing(rows, { stage, level, size }).filter((r) => !r.moves),
      at: [x, 0, z],
      scale: PLOT_SCALE,
    });
  }
  const parts = all.reduce((sum, { rows }) => sum + rows.length, 0);
  const shaped = all.map(shape);
  const box = new Box3();
  let triangles = 0;
  for (const material of MATERIALS) {
    const g = new BufferGeometry();
    if (!join(shaped, material, g)) continue;
    triangles += g.attributes.position.count / 3;
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  const extent = box.getSize(new Vector3());
  return { parts, triangles, wide: extent.x, high: extent.y };
}

test("the plan knows the highest level and the biggest village", () => {
  expect(MOST_LEVEL).toBe(MAX_LEVEL);
  const t = newTown(0);
  expect(villageSize(t)).toBe(0);
  for (const g of GOODS) t.ever[g] = 1e9;
  expect(villageSize(t)).toBe(MOST_SIZE);
});

test("every row has a place, a size and a time at which it stands", () => {
  const used = new Set<string>();
  for (const [name, rows] of Object.entries(LISTS))
    for (const row of rows) {
      used.add(row.part);
      const where = `${name}: ${JSON.stringify(row)}`;
      const numbers = [...row.at, ...row.size, ...(row.turn ?? []), ...(row.grow?.at ?? [])];
      expect(numbers.every(Number.isFinite), where).toBe(true);
      const levels = name in BUILDINGS ? [1, 2, 3, 4, 5] : [0];
      const shown = STAGES.flatMap((stage) =>
        levels.flatMap((level) => standing([row], { stage, level, size: MOST_SIZE })),
      );
      expect(shown.length, where).toBeGreaterThan(0);
      for (const { size } of shown) expect(Math.min(...size), where).toBeGreaterThan(0);
      if (row.moves) expect(PIVOTS[row.moves].of as string, where).toBe(name);
      expect(row.of === "smoke" ? row.part : "glow", where).toBe("glow");
    }
  // And no shape is drawn for nothing.
  for (const part of Object.keys(SHAPES)) expect(used).toContain(part);
});

test("the whole village stands on the hand, and the hand stays behind the line", () => {
  const ground: Placed = { rows: standing(GROUND, { stage: 0 }), at: [0, 0, 0], scale: 1 };
  const g = new BufferGeometry();
  join([shape(ground)], "stone", g);
  g.computeBoundingBox();
  const hand = g.boundingBox!;
  // The company stops ten metres before the line, and nobody gets further than this to either side.
  expect(T.field.town + 24 + hand.min.z).toBeGreaterThan(T.field.town - 12);
  expect(Math.max(-hand.min.x, hand.max.x)).toBeLessThan(T.field.halfWidth);
  // Its flat back, seen from above, is a box with round corners.
  const [, top] = standing(GROUND, { stage: 0 });
  const isOnTop = (x: number, z: number) =>
    Math.abs((x - top.at[0]) / (top.size[0] / 2)) ** 5 +
      Math.abs((z - top.at[2]) / (top.size[2] / 2)) ** 5 <
    0.83;
  const check = (rows: readonly Row[], stage: Stage, level: number, [x, z] = [0, 0], scale = 1) => {
    for (const r of standing(rows, { stage, level, size: MOST_SIZE })) {
      if (r.part === "glow" || r.moves) continue;
      for (const side of [-0.5, 0.5]) {
        const at = [x + (r.at[0] + side * r.size[0]) * scale, z + r.at[2] * scale] as const;
        expect(isOnTop(...at), `stage ${stage}, ${at}: ${JSON.stringify(r)}`).toBe(true);
      }
    }
  };
  for (const stage of STAGES) {
    check(COMMON, stage, 0);
    for (const id of BUILDING_IDS)
      check([...PLOT, ...BUILDINGS[id]], stage, MOST_LEVEL, [...PLOTS[id]], PLOT_SCALE);
  }
});

test("no stage looks like the one before: more parts, and a bigger outline", () => {
  for (const [level, size] of [
    [0, 0],
    [1, 2],
    [MOST_LEVEL, MOST_SIZE],
  ])
    for (let stage = 1; stage <= LAST_STAGE; stage++) {
      const before = village((stage - 1) as Stage, level, size);
      const now = village(stage as Stage, level, size);
      const where = `stage ${stage}, level ${level}: ${JSON.stringify([before, now])}`;
      expect(now.parts, where).toBeGreaterThan(before.parts);
      expect(now.high, where).toBeGreaterThanOrEqual(before.high);
      expect(now.wide, where).toBeGreaterThanOrEqual(before.wide);
      // A few centimetres are no new outline.
      expect(Math.max(now.high - before.high, now.wide - before.wide), where).toBeGreaterThan(3);
    }
});

test("every level adds parts to its building, at every stage", () => {
  for (const id of BUILDING_IDS)
    for (const stage of STAGES)
      for (let level = 2; level <= MOST_LEVEL; level++) {
        const count = (l: number) => standing(BUILDINGS[id], { stage, level: l }).length;
        expect(count(level), `${id}, stage ${stage}, level ${level}`).toBeGreaterThan(
          count(level - 1),
        );
      }
});

test("a bigger village has more houses, up to the end", () => {
  for (const stage of [1, 2, 3] as const)
    for (let size = 1; size <= MOST_SIZE; size++)
      expect(standing(COMMON, { stage, size }).length).toBeGreaterThan(
        standing(COMMON, { stage, size: size - 1 }).length,
      );
});

test("a part is where its row says", () => {
  const g = new BufferGeometry();
  const row: Row = { part: "wall", of: "wood", at: [1, 2, 3], size: [4, 6, 8] };
  join([shape({ rows: standing([row], { stage: 0 }), at: [10, 0, 20], scale: 2 })], "wood", g);
  g.computeBoundingBox();
  expect(g.boundingBox).toEqual(new Box3(new Vector3(8, 4, 18), new Vector3(16, 16, 34)));
  expect(join([], "wood", g)).toBe(false);
});

test("a row stands from its first stage until the end of its last one", () => {
  const row: Row = { part: "wall", of: "wood", at: [0, 0, 0], size: [1, 1, 1], from: 1, until: 2 };
  expect(STAGES.map((stage) => standing([row], { stage }).length)).toEqual([0, 1, 1, 0]);
  const { from: _, until: __, ...always } = row;
  expect(STAGES.map((stage) => standing([always], { stage }).length)).toEqual([1, 1, 1, 1]);
});
