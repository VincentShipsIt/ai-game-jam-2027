/**
 * The way a pull or a carried move takes to its goal. It is found before the flight begins: straight
 * when nothing is in between, else round the limb that blocks it. Every point of it is fixed to a
 * limb, so the way moves with the giant.
 */
import { Quaternion, Vector3 } from "three";
import type { Box, Face } from "./boxes";
import type { Solids } from "./collide";
import type { Plate } from "./giant";
import { HANG, leanOf, stageOf } from "./stages";

export interface Mark {
  box: Box;
  local: Vector3;
}
/** Where a flight ends: clinging to this side of this limb. */
export interface Hold extends Mark {
  face: Face;
}
export interface Route {
  /** Points to pass on the way, first one first. */
  via: Mark[];
  /** Where it ends. Null for a flight that only passes. */
  hold: Hold | null;
  /** The nearest the flight has come to its end, and the seconds since it last came nearer. */
  nearest: number;
  stalled: number;
  /** Seconds until another way may be looked for. */
  wait: number;
}

export const routeOf = (via: Mark[] = [], hold: Hold | null = null): Route => ({
  via,
  hold,
  nearest: Infinity,
  stalled: 0,
  wait: 0,
});

/** Room left between a way round and the limb it goes round. */
const WIDE = 2.5;

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const d = new Vector3();

const mark = (box: Box, p: Vector3): Mark => ({ box, local: box.toLocal(p, new Vector3()) });

/** Points beside the edges of a box, near the line from `from` to `to`. */
function beside(solids: Solids, box: Box, from: Vector3, to: Vector3, out: Vector3[]) {
  box.toLocal(from, a);
  box.toLocal(to, b);
  const h = [box.half.x, box.half.y, box.half.z];
  const grow = solids.radius + WIDE;
  for (let along = 0; along < 3; along++) {
    const u = (along + 1) % 3,
      v = (along + 2) % 3;
    const s0 = Math.max(-h[along], Math.min(h[along], a.getComponent(along)));
    const s1 = Math.max(-h[along], Math.min(h[along], b.getComponent(along)));
    for (const su of [-1, 1])
      for (const sv of [-1, 1]) {
        for (const s of Math.abs(s0 - s1) < 2 ? [s0] : [s0, (s0 + s1) / 2, s1]) {
          c.setComponent(along, s)
            .setComponent(u, su * (h[u] + grow))
            .setComponent(v, sv * (h[v] + grow));
          out.push(lift(solids, box, c));
        }
      }
    // Past the ends too.
    for (const su of [-1, 1])
      for (const sv of [-1, 1]) {
        c.setComponent(along, su * (h[along] + grow))
          .setComponent(u, sv * (h[u] + grow))
          .setComponent(
            v,
            Math.max(-h[v], Math.min(h[v], (a.getComponent(v) + b.getComponent(v)) / 2)),
          );
        out.push(lift(solids, box, c));
      }
  }
  return out;
}

function lift(solids: Solids, box: Box, local: Vector3) {
  const p = box.toWorld(local, new Vector3());
  // Under the box the head needs room.
  d.subVectors(p, box.pos).normalize();
  p.y -= solids.tall * Math.max(0, -d.y) * 1.5;
  return p;
}

interface Node {
  p: Vector3;
  /** Length so far, and with the straight rest. */
  gone: number;
  guess: number;
  legs: number;
  from: Node | null;
  /** The limb that blocks the straight rest. */
  wall: Box | null;
}

/**
 * The points to pass from `from` to `to`: none for a straight way, null when there is no way.
 * `out` is the way out from the surface at `to`, `off` the way out at `from` when known. The
 * points are kept in the space of `frame`. `effort` is how many bends are tried.
 */
export function findWay(
  solids: Solids,
  from: Vector3,
  to: Vector3,
  frame: Box,
  out?: Vector3,
  off?: Vector3,
  effort = 24,
): Mark[] | null {
  const wall = solids.blocks(from, to);
  if (!wall) return [];
  const limit = from.distanceTo(to) * 2.2 + 12;
  const isFree = (p: Vector3) => p.y > 0.5 && solids.space(p, 1) >= 0.3;
  // Straight out from either end first: that clears whatever is grazed.
  const lead = off ? [3, 7, 12].map((k) => from.clone().addScaledVector(off, k)) : [];
  const tail = out ? [3, 7, 12].map((k) => to.clone().addScaledVector(out, k)) : [];
  const back = solids.blocks(to, from) ?? wall;
  const around = new Map<Box, Vector3[]>();
  const points = (box: Box) => {
    let list = around.get(box);
    if (!list) {
      list = beside(solids, box, from, to, []).filter(isFree);
      around.set(box, list);
    }
    return list;
  };
  const ends = tail.filter((p) => isFree(p) && !solids.blocks(p, to));

  // The most promising way first, round at most three edges.
  const start: Node = { p: from, gone: 0, guess: 0, legs: 0, from: null, wall };
  const open: Node[] = [start];
  const known = new Map<Vector3, number>();
  let best: Node | null = null;
  let least = limit;
  let looked = 0;
  while (open.length && looked < effort) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i].guess < open[k].guess) k = i;
    const node = open[k];
    open[k] = open[open.length - 1];
    open.pop();
    if (node.guess >= least) break;
    looked++;
    const next = [...ends, ...points(node.wall!)];
    if (!node.legs) next.push(...lead.filter(isFree));
    if (back !== node.wall) next.push(...points(back));
    const near = next
      .map((p) => {
        const gone = node.gone + node.p.distanceTo(p);
        return { p, gone, guess: gone + p.distanceTo(to) };
      })
      .filter((o) => o.guess < least && o.p.distanceToSquared(node.p) > 1)
      .sort((x, y) => x.guess - y.guess);
    let taken = 0;
    for (const o of near) {
      if (taken >= 10) break;
      if ((known.get(o.p) ?? Infinity) <= o.gone) continue;
      if (solids.blocks(node.p, o.p)) continue;
      taken++;
      known.set(o.p, o.gone);
      const child: Node = { ...o, legs: node.legs + 1, from: node, wall: solids.blocks(o.p, to) };
      if (!child.wall && o.guess < least) {
        least = o.guess;
        best = child;
      } else if (child.wall && child.legs < 3) open.push(child);
    }
  }
  if (!best) return null;
  const way: Mark[] = [];
  for (let n: Node | null = best; n?.from; n = n.from) way.unshift(mark(frame, n.p));
  return way;
}

/** The side of a limb that a point outside it faces. */
export function sideOf(box: Box, local: Vector3): Face {
  let axis: 0 | 1 | 2 = 0,
    most = -Infinity;
  for (const k of [0, 1, 2] as const) {
    const over = Math.abs(local.getComponent(k)) - box.half.getComponent(k);
    if (over > most) {
      most = over;
      axis = k;
    }
  }
  return { axis, sign: local.getComponent(axis) < 0 ? -1 : 1 };
}

/** A flat plate is cut from its outer side. One that wraps a limb has no such side. */
export function faceOf({ box, local }: Plate): Face | null {
  const { x, y, z } = box.half;
  const axis = x < y && x < z ? 0 : y < z ? 1 : 2;
  if (box.half.getComponent(axis) > Math.max(x, y, z) / 3) return null;
  return { axis, sign: local.getComponent(axis) < 0 ? -1 : 1 };
}

/**
 * The side of the limb you cling to in order to cut a flat plate. It is the plate's own side, except
 * for one that stands up from the limb like a horn: you stand beside that one.
 */
export function seatOf(plate: Plate): Face | null {
  const face = faceOf(plate);
  if (!face) return null;
  const { part, local, box } = plate;
  const { axis, sign } = face;
  const out = sign * local.getComponent(axis) + box.half.getComponent(axis);
  return out >= part.half.getComponent(axis) ? face : sideOf(part, local);
}

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const turn = new Quaternion();
const more = new Float64Array(6);
const leaning = new WeakMap<
  Plate,
  { pos: Vector3; quat: Quaternion; prevPos: Vector3; prevQuat: Quaternion; half: Vector3 }
>();

/** Adds a plate as it really sits: loose armour stands off its seat. */
export function addArmour(solids: Solids, plate: Plate, wears: boolean) {
  const { box } = plate;
  if (!wears || stageOf(plate) !== "loose") {
    solids.add(box, plate);
    return;
  }
  const face = faceOf(plate);
  const h = box.half;
  if (!face) {
    const open = HANG.open * h.x;
    more.set([open, HANG.slip, open, open, 0, open]);
    solids.add(box, plate, more);
    return;
  }
  let pose = leaning.get(plate);
  if (!pose) {
    pose = {
      pos: new Vector3(),
      quat: new Quaternion(),
      prevPos: new Vector3(),
      prevQuat: new Quaternion(),
      half: new Vector3(),
    };
    leaning.set(plate, pose);
  }
  // Hinged at its lower edge, and filled in behind so that nobody slips under it.
  const long = face.axis === 1 ? h.z : h.y;
  const fill = Math.tan(leanOf(plate.pressed)) * long;
  pose.half.copy(h).setComponent(face.axis, h.getComponent(face.axis) + fill / 2);
  lean(box.pos, box.quat, h, face, fill / 2, leanOf(plate.pressed), pose.pos, pose.quat);
  const before = leanOf(plate.wasPressed);
  lean(box.prevPos, box.prevQuat, h, face, fill / 2, before, pose.prevPos, pose.prevQuat);
  solids.add(box, plate, undefined, pose);
}

function lean(
  pos: Vector3,
  quat: Quaternion,
  h: Vector3,
  face: Face,
  fill: number,
  angle: number,
  p: Vector3,
  q: Quaternion,
) {
  if (face.axis === 1) {
    a.set(0, 0, h.z);
    turn.setFromAxisAngle(X, angle);
  } else if (face.axis === 0) {
    a.set(0, -h.y, 0);
    turn.setFromAxisAngle(Z, -face.sign * angle);
  } else {
    a.set(0, -h.y, 0);
    turn.setFromAxisAngle(X, face.sign * angle);
  }
  q.copy(quat).multiply(turn);
  b.copy(a).applyQuaternion(quat).add(pos);
  if (face.axis === 1) b.add(c.set(0, 0.5, 0).applyQuaternion(quat));
  p.copy(a)
    .negate()
    .setComponent(face.axis, -a.getComponent(face.axis) - face.sign * fill);
  p.applyQuaternion(q).add(b);
}
