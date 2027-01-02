import { Vector3 } from "three";
import type { Box } from "../../src/sim/boxes";
import type { Plate } from "../../src/sim/giant";
import { type Drawn, nearestBox, type Piece, toBox } from "./drawn";

export interface Spread {
  /** Share of the samples on this side. */
  share: number;
  median: number;
  p90: number;
  most: number;
  /** Where the largest lies, in the box's own space, and on which face. */
  at: number[];
  face: string;
}
export interface Fit {
  part: string;
  isPlate: boolean;
  half: number[];
  samples: number;
  /** Share of samples where nothing is drawn behind the face. */
  empty: number;
  /** Share of samples hidden inside another box, left out. */
  covered: number;
  /** Median over all samples, positive outside the box. */
  median: number;
  outside: Spread;
  inside: Spread;
  /** The drawn corner furthest outside the box. */
  corner: { most: number; at: number[] };
  faces: Record<string, { median: number; out: number; in: number }>;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const list = (v: Vector3) => v.toArray().map(r2);
const AXES = ["x", "y", "z"];
/** How far outside a face the drawn surface is looked for. */
const OUT = 24;
const GRID = 14;

const quantile = (sorted: number[], q: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;

interface Sample {
  d: number;
  at: Vector3;
  face: string;
}

function spread(all: Sample[], total: number): Spread {
  const sorted = [...all].sort((a, b) => a.d - b.d);
  const ds = sorted.map((s) => s.d);
  const top = sorted[sorted.length - 1];
  return {
    share: r2(all.length / (total || 1)),
    median: r2(quantile(ds, 0.5)),
    p90: r2(quantile(ds, 0.9)),
    most: r2(top?.d ?? 0),
    at: top ? list(top.at) : [],
    face: top?.face ?? "",
  };
}

/** The box whose bounds in the piece's space match a shell's bounds best. */
function ownerOf(parts: readonly Box[], piece: Piece, min: number[], max: number[]) {
  const mid = new Vector3(
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ).applyMatrix4(piece.world);
  const size = new Vector3(max[0] - min[0], max[1] - min[1], max[2] - min[2]).multiplyScalar(
    piece.scale,
  );
  let best: Box | null = null,
    least = Infinity;
  for (const b of parts) {
    // Bounds of the box in the piece's space.
    const lo = new Vector3(Infinity, Infinity, Infinity),
      hi = lo.clone().negate();
    for (let i = 0; i < 8; i++) {
      const c = new Vector3(
        (i & 1 ? 1 : -1) * b.half.x,
        (i & 2 ? 1 : -1) * b.half.y,
        (i & 4 ? 1 : -1) * b.half.z,
      );
      b.toWorld(c, c).applyMatrix4(piece.back);
      lo.min(c);
      hi.max(c);
    }
    const other = hi.sub(lo).multiplyScalar(piece.scale);
    const score = mid.distanceTo(b.pos) + 0.5 * size.distanceTo(other);
    if (score < least) {
      least = score;
      best = b;
    }
  }
  return { box: best, isWhole: least < (best?.half.length() ?? 0) * 0.8 };
}

/**
 * For each box, how far the drawn surface lies outside or inside its faces, measured straight
 * through points spread over every face.
 */
export function fit(drawn: Drawn, parts: readonly Box[], plates: readonly Plate[] = []): Fit[] {
  const shown = drawn.pieces.filter((p) => p.isShown);
  const stone = shown.filter((p) => !p.source.plate);
  const shared = stone.filter((p) => !p.source.box);
  const ownOf = (box: Box) => stone.filter((p) => p.source.box === box);
  const bare = parts.filter((b) => {
    const own = ownOf(b);
    return !own.length || isTrim(drawn, own, b);
  });
  // Shells of shared meshes: a whole body for one box, or trim that belongs where it lies.
  const extra = new Map<Box, Piece[]>();
  const loose: Piece[] = [];
  let hasWhole = false;
  const maybes: [Piece, number][] = [];
  for (const piece of shared) {
    const solid = drawn.solidOf(piece);
    const of = solid.shells.map((s, i) => {
      if (s.isWeed) return null;
      const { min, max } = solid.bounds(i);
      const o = ownerOf(bare, piece, min, max);
      const mid = new Vector3().fromArray(solid.middle(i)).applyMatrix4(piece.world);
      const size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * piece.scale;
      const filled = bare.filter((b) => {
        const l = b.pos.clone().applyMatrix4(piece.back);
        return solid.holder(l.x, l.y, l.z) === i;
      });
      if (filled.length > 1) return "loose";
      if (o.isWhole) {
        hasWhole = true;
        return o.box;
      }
      if (size > 60 && bare.filter((b) => toBox(b, mid) < size / 2).length > 1) {
        maybes.push([piece, i]);
        return null;
      }
      const b = nearestBox(bare, mid);
      return b && toBox(b, mid) < 6 ? b : null;
    });
    for (const b of new Set(of)) {
      if (!b) continue;
      const sub = drawn.part(piece, (i) => of[i] === b);
      if (!sub) continue;
      if (b === "loose") loose.push(sub);
      else extra.set(b, [...(extra.get(b) ?? []), sub]);
    }
  }

  // Long shells are trim where every box has a body of its own, else they are the body.
  if (!hasWhole || loose.length)
    for (const piece of shared) {
      const ids = new Set(maybes.filter(([p]) => p === piece).map(([, i]) => i));
      const sub = ids.size ? drawn.part(piece, (i) => ids.has(i)) : null;
      if (sub) loose.push(sub);
    }

  const one = (box: Box, plate: Plate | null): Fit => {
    const isBare = !plate && bare.includes(box);
    const pool = plate
      ? shown.filter((p) => p.source.box === box)
      : [...ownOf(box), ...(extra.get(box) ?? [])];
    const isShared = isBare && loose.length > 0;
    if (isShared) pool.push(...loose);
    const mine = new Set(pool);
    const uses = (p: Piece) => mine.has(p);
    const holds = (at: Vector3) => pool.some((p) => drawn.holds(p, at));
    const others = (plate ? [plate.part] : parts).filter((b) => b !== box);
    const hidden = (at: Vector3) => others.some((b) => toBox(b, at) < 0);
    const all: Sample[] = [];
    let empty = 0,
      covered = 0,
      total = 0;
    const faces: Fit["faces"] = {};
    const thin = [0, 1, 2].sort((p, q) => box.half.getComponent(p) - box.half.getComponent(q));
    const isFlat = !!plate && box.half.getComponent(thin[0]) < box.half.getComponent(thin[2]) / 3;
    for (const axis of [0, 1, 2] as const)
      for (const sign of [1, -1]) {
        // A flat plate is met on its broad outer side.
        if (isFlat && (axis !== thin[0] || sign !== (plate!.local.getComponent(axis) < 0 ? -1 : 1)))
          continue;
        const face = `${sign > 0 ? "+" : "-"}${AXES[axis]}`;
        const [u, v] = ([0, 1, 2] as const).filter((a) => a !== axis);
        const h = box.half.getComponent(axis);
        const normal = new Vector3().setComponent(axis, sign).applyQuaternion(box.quat);
        const inward = normal.clone().negate();
        const here: number[] = [];
        const deep = plate ? 2 * h : h;
        for (let i = 0; i < GRID; i++)
          for (let j = 0; j < GRID; j++) {
            const local = new Vector3()
              .setComponent(axis, sign * h)
              .setComponent(u, (((i + 0.5) / GRID) * 2 - 1) * box.half.getComponent(u))
              .setComponent(v, (((j + 0.5) / GRID) * 2 - 1) * box.half.getComponent(v));
            const at = box.toWorld(local, new Vector3());
            total++;
            if (!isFlat && hidden(at.clone().addScaledVector(normal, 0.3))) {
              covered++;
              continue;
            }
            let reach = OUT;
            if (isShared) {
              reach = 0;
              while (reach < OUT && !hidden(at.clone().addScaledVector(normal, reach + 0.5)))
                reach += 0.5;
            }
            if (!isShared) {
              // Look outward only as far as the next box.
              reach = 0;
              while (reach < OUT && !hidden(at.clone().addScaledVector(normal, reach + 1)))
                reach += 1;
              reach = Math.max(reach, 1);
            }
            const d = through(drawn, uses, holds, pool, at, normal, inward, reach, deep, isShared);
            if (d === null) {
              empty++;
              continue;
            }
            here.push(d);
            all.push({ d, face, at: local.clone().setComponent(axis, sign * (h + d)) });
          }
        here.sort((a, b) => a - b);
        if (here.length)
          faces[face] = {
            median: r2(quantile(here, 0.5)),
            out: r2(Math.max(0, here[here.length - 1])),
            in: r2(Math.max(0, -here[0])),
          };
      }
    let most = 0;
    const corner = new Vector3();
    const w = new Vector3();
    for (const p of pool) {
      if (loose.includes(p)) continue;
      const solid = drawn.solidOf(p);
      const T = solid.tri;
      for (const s of solid.shells) {
        if (s.isWeed) continue;
        for (let k = s.first * 9; k < s.end * 9; k += 3) {
          w.set(T[k], T[k + 1], T[k + 2]).applyMatrix4(p.world);
          const d = toBox(box, w);
          if (d <= most || hidden(w)) continue;
          most = d;
          box.toLocal(w, corner);
        }
      }
    }
    const ds = all.map((s) => s.d).sort((a, b) => a - b);
    return {
      part: box.name,
      isPlate: !!plate,
      half: list(box.half),
      samples: all.length,
      empty: r2(empty / total),
      covered: r2(covered / total),
      median: r2(quantile(ds, 0.5)),
      outside: spread(
        all.filter((s) => s.d > 0.01),
        all.length,
      ),
      inside: spread(
        all.filter((s) => s.d < -0.01).map((s) => ({ ...s, d: -s.d })),
        all.length,
      ),
      corner: { most: r2(most), at: list(corner) },
      faces,
    };
  };
  return [...parts.map((b) => one(b, null)), ...plates.map((p) => one(p.box, p))];
}

/** Meshes tied to a box that fill little of it. */
function isTrim(drawn: Drawn, own: Piece[], box: Box) {
  const volume = own.reduce((sum, p) => {
    const { min, max } = drawn.solidOf(p);
    return sum + (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]) * p.scale ** 3;
  }, 0);
  return volume < 0.25 * 8 * box.half.x * box.half.y * box.half.z;
}

function through(
  drawn: Drawn,
  uses: (p: Piece) => boolean,
  holds: (at: Vector3) => boolean,
  pool: Piece[],
  at: Vector3,
  normal: Vector3,
  inward: Vector3,
  reach: number,
  deep: number,
  isShared: boolean,
): number | null {
  if (isShared) {
    if (holds(at)) {
      // Walk out of the solid, so that a separate thing further out is not taken for this one.
      const q = new Vector3();
      let t = 0;
      while (t < reach && holds(q.copy(at).addScaledVector(normal, t + 0.5))) t += 0.5;
      if (t >= reach) return reach;
      q.copy(at).addScaledVector(normal, t + 0.5);
      const back = drawn.ray(q, inward, 0.6, uses, pool);
      return back < Infinity ? Math.max(0, t + 0.5 - back) : t + 0.25;
    }
    const a = drawn.ray(at, normal, Math.min(reach, 4), uses, pool);
    const b = drawn.ray(at, inward, deep, uses, pool);
    if (a === Infinity && b === Infinity) return null;
    return a < b ? a : -b;
  }
  const from = at.clone().addScaledVector(normal, reach);
  if (reach < OUT && holds(from)) return reach;
  const t = drawn.ray(from, inward, reach + deep, uses, pool);
  return t < Infinity ? reach - t : null;
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
const where = (s: Spread) =>
  s.at.length ? `${s.face} (${s.at.map((v) => v.toFixed(1)).join(", ")})` : "-";

export const FIT_HEAD = [
  "part",
  "median",
  "out share",
  "out median",
  "out p90",
  "out most",
  "where out",
  "in share",
  "in median",
  "in p90",
  "in most",
  "where in",
  "empty",
  "corner most",
];
export const fitRows = (fits: Fit[]) =>
  fits.map((f) => [
    f.part,
    f.median.toFixed(2),
    pc(f.outside.share),
    f.outside.median.toFixed(2),
    f.outside.p90.toFixed(2),
    f.outside.most.toFixed(2),
    where(f.outside),
    pc(f.inside.share),
    f.inside.median.toFixed(2),
    f.inside.p90.toFixed(2),
    f.inside.most.toFixed(2),
    where(f.inside),
    pc(f.empty),
    f.corner.most.toFixed(2),
  ]);
