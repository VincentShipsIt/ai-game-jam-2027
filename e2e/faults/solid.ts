/**
 * Whether a point lies inside a sculpted mesh, and how far it is from its surface. Sculpted meshes
 * are heaps of overlapping shells, some open and some wound the other way round, so each connected
 * shell is judged alone by its generalized winding number, and the solid is their union.
 */

const TAU2 = 4 * Math.PI;
/** Beyond this many radii of a cluster its triangles are summed as one dipole. */
const BETA = 2.6;
const LEAF = 6;
/** Shells without an inside and smaller than this, in square metres, are grass and weed. */
export const LEAST_SHEET = 4;
/** Metres between two points of the prepared distance grid, at least. */
const CELL = 1.5;
const MOST_CELLS = 400_000;

export interface Near {
  /** Signed distance in metres: negative inside. */
  d: number;
  /** The nearest point of the surface. */
  x: number;
  y: number;
  z: number;
  /** Which shell, or -1. */
  shell: number;
}
export const near = (): Near => ({ d: 0, x: 0, y: 0, z: 0, shell: -1 });

/** Closest point on triangle `t` to p, written to `out`. Returns the squared distance. */
function closest(T: Float64Array, t: number, px: number, py: number, pz: number, out: Near) {
  const o = t * 9;
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2];
  const bx = T[o + 3],
    by = T[o + 4],
    bz = T[o + 5];
  const cx = T[o + 6],
    cy = T[o + 7],
    cz = T[o + 8];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az;
  const acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let u = 0,
    v = 0;
  if (d1 <= 0 && d2 <= 0) {
    // at a
  } else {
    const bpx = px - bx,
      bpy = py - by,
      bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) u = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3);
    else {
      const cpx = px - cx,
        cpy = py - cy,
        cpz = pz - cz;
      const d5 = abx * cpx + aby * cpy + abz * cpz;
      const d6 = acx * cpx + acy * cpy + acz * cpz;
      const vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) v = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) v = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          v = (d4 - d3) / (d4 - d3 + (d5 - d6));
          u = 1 - v;
        } else {
          const den = 1 / (va + vb + vc);
          u = vb * den;
          v = vc * den;
        }
      }
    }
  }
  out.x = ax + abx * u + acx * v;
  out.y = ay + aby * u + acy * v;
  out.z = az + abz * u + acz * v;
  const dx = out.x - px,
    dy = out.y - py,
    dz = out.z - pz;
  return dx * dx + dy * dy + dz * dz;
}

function solidAngle(T: Float64Array, t: number, px: number, py: number, pz: number) {
  const o = t * 9;
  const ax = T[o] - px,
    ay = T[o + 1] - py,
    az = T[o + 2] - pz;
  const bx = T[o + 3] - px,
    by = T[o + 4] - py,
    bz = T[o + 5] - pz;
  const cx = T[o + 6] - px,
    cy = T[o + 7] - py,
    cz = T[o + 8] - pz;
  const la = Math.sqrt(ax * ax + ay * ay + az * az);
  const lb = Math.sqrt(bx * bx + by * by + bz * bz);
  const lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
  const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  const den =
    la * lb * lc +
    (ax * bx + ay * by + az * bz) * lc +
    (bx * cx + by * cy + bz * cz) * la +
    (cx * ax + cy * ay + cz * az) * lb;
  return 2 * Math.atan2(det, den);
}

/** Splits a mesh into its connected shells. Returns the shell of each triangle. */
export function shellsOf(pos: ArrayLike<number>, index: ArrayLike<number> | null): Int32Array {
  const verts = pos.length / 3;
  if (index) {
    const up = new Int32Array(verts).map((_, i) => i);
    const find = (i: number) => {
      while (up[i] !== i) {
        up[i] = up[up[i]];
        i = up[i];
      }
      return i;
    };
    for (let i = 0; i < index.length; i += 3) {
      const a = find(index[i]);
      up[find(index[i + 1])] = a;
      up[find(index[i + 2])] = a;
    }
    const ids = new Map<number, number>();
    const out = new Int32Array(index.length / 3);
    for (let t = 0; t < out.length; t++) {
      const r = find(index[t * 3]);
      let id = ids.get(r);
      if (id === undefined) {
        id = ids.size;
        ids.set(r, id);
      }
      out[t] = id;
    }
    return out;
  }
  // Loose triangles: corners at the same place are one corner.
  const seen = new Map<string, number>();
  const weld = new Int32Array(verts);
  for (let i = 0; i < verts; i++) {
    const key = `${Math.round(pos[i * 3] * 2000)},${Math.round(pos[i * 3 + 1] * 2000)},${Math.round(pos[i * 3 + 2] * 2000)}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = seen.size;
      seen.set(key, id);
    }
    weld[i] = id;
  }
  const tris = verts / 3;
  const same = (i: number, j: number) => weld[i] === weld[j];
  // Sculpted grids that lost their index still come quad by quad, one grid after another. Two
  // grids that touch along an edge stay two shells that way.
  let quads = tris % 2 === 0;
  for (let t = 0; quads && t < tris; t += 2)
    quads = same(t * 3 + 2, t * 3 + 3) && same(t * 3 + 1, t * 3 + 4);
  if (quads) {
    const out = new Int32Array(tris);
    let id = 0;
    let row = 0;
    let width = 0;
    for (let t = 2; t < tris; t += 2) {
      const a = t * 3;
      const along = same(a, (t - 2) * 3 + 1) && same(a + 2, (t - 1) * 3 + 2);
      const next = same(a, row * 3 + 2) && same(a + 1, (row + 1) * 3 + 2);
      const count = (t - row) / 2;
      if (along && (!width || count < width)) {
        // same row
      } else if (next && (!width || count === width)) {
        width = count;
        row = t;
      } else {
        id++;
        row = t;
        width = 0;
      }
      out[t] = out[t + 1] = id;
    }
    return out;
  }
  return shellsOf(new Float32Array(seen.size * 3), weld);
}

interface Shell {
  root: number;
  first: number;
  end: number;
  /** False for a sheet without an inside. */
  solid: boolean;
  /** Too small a sheet to matter. */
  isWeed: boolean;
  area: number;
}

const scratch = near();

/**
 * The triangles of one mesh in its own space. `prepare` fills a distance grid once, for meshes
 * that only move rigidly. `bend` takes new corners for meshes that change shape.
 */
export class Solid {
  readonly tri: Float64Array;
  readonly shells: Shell[] = [];
  private readonly order: Int32Array;
  private readonly owner: Int32Array;
  private box: Float64Array;
  /** Per node: centre x y z, dipole x y z, squared reach. */
  private dip: Float64Array;
  /** Per node: left child or -1, right child, first, end. */
  private node: Int32Array;
  private nodes = 0;
  private top = -1;
  private readonly stack = new Int32Array(256);
  readonly min = [0, 0, 0];
  readonly max = [0, 0, 0];
  private grid: Float32Array | null = null;
  private g0 = [0, 0, 0];
  private gn = [0, 0, 0];
  private cell = CELL;
  weed = 0;

  constructor(
    pos: ArrayLike<number>,
    private readonly index: ArrayLike<number> | null,
  ) {
    const count = (index ? index.length : pos.length / 3) / 3;
    const of = shellsOf(pos, index);
    let n = 0;
    for (let t = 0; t < count; t++) n = Math.max(n, of[t] + 1);
    const sizes = new Int32Array(n + 1);
    for (let t = 0; t < count; t++) sizes[of[t] + 1]++;
    for (let i = 0; i < n; i++) sizes[i + 1] += sizes[i];
    const fill = sizes.slice();
    this.order = new Int32Array(count);
    for (let t = 0; t < count; t++) this.order[fill[of[t]]++] = t;
    this.owner = new Int32Array(count);
    this.tri = new Float64Array(count * 9);
    this.load(pos);
    const room = Math.max(4, count * 2 + n * 4);
    this.box = new Float64Array(room * 6);
    this.dip = new Float64Array(room * 7);
    this.node = new Int32Array(room * 4);
    for (let i = 0; i < n; i++) {
      this.owner.fill(i, sizes[i], sizes[i + 1]);
      const root = this.build(sizes[i], sizes[i + 1]);
      this.shells.push({
        root,
        first: sizes[i],
        end: sizes[i + 1],
        solid: true,
        isWeed: false,
        area: 0,
      });
    }
    if (n) this.top = this.group(this.shells.map((s) => s.root));
    this.refit();
    for (const s of this.shells) this.judge(s);
  }

  private load(pos: ArrayLike<number>) {
    const { index, order, tri } = this;
    for (let i = 0; i < order.length; i++)
      for (let k = 0; k < 3; k++) {
        const v = (index ? index[order[i] * 3 + k] : order[i] * 3 + k) * 3;
        const o = i * 9 + k * 3;
        tri[o] = pos[v];
        tri[o + 1] = pos[v + 1];
        tri[o + 2] = pos[v + 2];
      }
  }

  private add(left: number, right: number, first: number, end: number) {
    const i = this.nodes++;
    this.node[i * 4] = left;
    this.node[i * 4 + 1] = right;
    this.node[i * 4 + 2] = first;
    this.node[i * 4 + 3] = end;
    return i;
  }

  private build(first: number, end: number): number {
    if (end - first <= LEAF) return this.add(-1, -1, first, end);
    const T = this.tri;
    const mid = (t: number, a: number) => T[t * 9 + a] + T[t * 9 + 3 + a] + T[t * 9 + 6 + a];
    let axis = 0,
      widest = -1;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let t = first; t < end; t++) {
        const m = mid(t, a);
        if (m < lo) lo = m;
        if (m > hi) hi = m;
      }
      if (hi - lo > widest) {
        widest = hi - lo;
        axis = a;
      }
    }
    const list = Array.from({ length: end - first }, (_, i) => first + i);
    list.sort((p, q) => mid(p, axis) - mid(q, axis));
    const old = T.slice(first * 9, end * 9);
    const was = this.order.slice(first, end);
    list.forEach((t, i) => {
      T.set(old.subarray((t - first) * 9, (t - first) * 9 + 9), (first + i) * 9);
      this.order[first + i] = was[t - first];
    });
    const half = (first + end) >> 1;
    const self = this.add(0, 0, first, end);
    this.node[self * 4] = this.build(first, half);
    this.node[self * 4 + 1] = this.build(half, end);
    return self;
  }

  /** A tree over the shells. Its nodes carry -2 as their first triangle. */
  private group(roots: number[]): number {
    if (roots.length === 1) return roots[0];
    const T = this.tri;
    const at = (r: number, a: number) => T[this.node[r * 4 + 2] * 9 + a];
    let axis = 0,
      widest = -1;
    for (let a = 0; a < 3; a++) {
      const all = roots.map((r) => at(r, a));
      const w = Math.max(...all) - Math.min(...all);
      if (w > widest) {
        widest = w;
        axis = a;
      }
    }
    roots.sort((p, q) => at(p, axis) - at(q, axis));
    const half = roots.length >> 1;
    const self = this.add(0, 0, -2, -2);
    this.node[self * 4] = this.group(roots.slice(0, half));
    this.node[self * 4 + 1] = this.group(roots.slice(half));
    return self;
  }

  private fit(i: number) {
    const B = this.box,
      D = this.dip,
      N = this.node,
      T = this.tri;
    const o = i * 6,
      d = i * 7;
    const left = N[i * 4],
      right = N[i * 4 + 1];
    if (left < 0) {
      B.fill(Infinity, o, o + 3);
      B.fill(-Infinity, o + 3, o + 6);
      let cx = 0,
        cy = 0,
        cz = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        area = 0;
      for (let t = N[i * 4 + 2]; t < N[i * 4 + 3]; t++) {
        const p = t * 9;
        for (let k = 0; k < 9; k++) {
          const a = k % 3,
            v = T[p + k];
          if (v < B[o + a]) B[o + a] = v;
          if (v > B[o + 3 + a]) B[o + 3 + a] = v;
        }
        const ux = T[p + 3] - T[p],
          uy = T[p + 4] - T[p + 1],
          uz = T[p + 5] - T[p + 2];
        const vx = T[p + 6] - T[p],
          vy = T[p + 7] - T[p + 1],
          vz = T[p + 8] - T[p + 2];
        const x = (uy * vz - uz * vy) / 2,
          y = (uz * vx - ux * vz) / 2,
          z = (ux * vy - uy * vx) / 2;
        const w = Math.sqrt(x * x + y * y + z * z);
        nx += x;
        ny += y;
        nz += z;
        area += w;
        cx += (w * (T[p] + T[p + 3] + T[p + 6])) / 3;
        cy += (w * (T[p + 1] + T[p + 4] + T[p + 7])) / 3;
        cz += (w * (T[p + 2] + T[p + 5] + T[p + 8])) / 3;
      }
      const k = area > 0 ? 1 / area : 0;
      D[d] = cx * k;
      D[d + 1] = cy * k;
      D[d + 2] = cz * k;
      D[d + 3] = nx;
      D[d + 4] = ny;
      D[d + 5] = nz;
      this.areas[i] = area;
    } else {
      this.fit(left);
      this.fit(right);
      for (let a = 0; a < 3; a++) {
        B[o + a] = Math.min(B[left * 6 + a], B[right * 6 + a]);
        B[o + 3 + a] = Math.max(B[left * 6 + 3 + a], B[right * 6 + 3 + a]);
      }
      const wa = this.areas[left],
        wb = this.areas[right];
      const w = wa + wb;
      this.areas[i] = w;
      for (let a = 0; a < 3; a++) {
        D[d + a] = w > 0 ? (D[left * 7 + a] * wa + D[right * 7 + a] * wb) / w : 0;
        D[d + 3 + a] = D[left * 7 + 3 + a] + D[right * 7 + 3 + a];
      }
    }
    let r = 0;
    for (let a = 0; a < 3; a++) {
      const m = Math.max(Math.abs(B[o + a] - D[d + a]), Math.abs(B[o + 3 + a] - D[d + a]));
      r += m * m;
    }
    D[d + 6] = r * BETA * BETA;
  }
  private areas = new Float64Array(0);

  private refit() {
    if (this.areas.length < this.nodes) this.areas = new Float64Array(this.nodes);
    if (this.top < 0) return;
    this.fit(this.top);
    for (let a = 0; a < 3; a++) {
      this.min[a] = this.box[this.top * 6 + a];
      this.max[a] = this.box[this.top * 6 + 3 + a];
    }
  }

  /** Does this shell enclose anything? Tried at its middle and just behind some of its faces. */
  private judge(s: Shell) {
    s.area = this.areas[s.root];
    const T = this.tri,
      B = this.box,
      o = s.root * 6;
    const size = Math.hypot(B[o + 3] - B[o], B[o + 4] - B[o + 1], B[o + 5] - B[o + 2]);
    let solid =
      s.end - s.first >= 4 &&
      Math.abs(
        this.wind(
          s.root,
          (B[o] + B[o + 3]) / 2,
          (B[o + 1] + B[o + 4]) / 2,
          (B[o + 2] + B[o + 5]) / 2,
        ),
      ) > 0.5;
    const tries = 24;
    for (let i = 0; i < tries && !solid && s.end - s.first >= 4; i++) {
      const p = (s.first + Math.floor(((i + 0.5) / tries) * (s.end - s.first))) * 9;
      const ux = T[p + 3] - T[p],
        uy = T[p + 4] - T[p + 1],
        uz = T[p + 5] - T[p + 2];
      const vx = T[p + 6] - T[p],
        vy = T[p + 7] - T[p + 1],
        vz = T[p + 8] - T[p + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z);
      if (l < 1e-9) continue;
      for (const off of [0.01, -0.01, 0.05, -0.05]) {
        const k = (off * size) / l;
        const w = this.wind(
          s.root,
          (T[p] + T[p + 3] + T[p + 6]) / 3 + x * k,
          (T[p + 1] + T[p + 4] + T[p + 7]) / 3 + y * k,
          (T[p + 2] + T[p + 5] + T[p + 8]) / 3 + z * k,
        );
        if (Math.abs(w) > 0.55) {
          solid = true;
          break;
        }
      }
    }
    s.solid = solid;
    s.isWeed = !solid && s.area < LEAST_SHEET;
    if (s.isWeed) this.weed++;
  }

  private wind(i: number, x: number, y: number, z: number, exact = false) {
    const D = this.dip,
      N = this.node,
      S = this.stack;
    let sum = 0,
      sp = 0;
    S[sp++] = i;
    while (sp > 0) {
      const n = S[--sp];
      const d = n * 7;
      const rx = D[d] - x,
        ry = D[d + 1] - y,
        rz = D[d + 2] - z;
      const r2 = rx * rx + ry * ry + rz * rz;
      if (!exact && r2 > D[d + 6]) {
        sum += (D[d + 3] * rx + D[d + 4] * ry + D[d + 5] * rz) / (r2 * Math.sqrt(r2));
        continue;
      }
      const left = N[n * 4];
      if (left < 0)
        for (let t = N[n * 4 + 2]; t < N[n * 4 + 3]; t++) sum += solidAngle(this.tri, t, x, y, z);
      else {
        S[sp++] = left;
        S[sp++] = N[n * 4 + 1];
      }
    }
    return sum / TAU2;
  }

  /** The winding number of one shell, summed over every triangle. */
  winding(shell: number, x: number, y: number, z: number, exact = true) {
    return this.wind(this.shells[shell].root, x, y, z, exact);
  }

  /** New corners for a mesh that bends. Its shells stay the same. */
  bend(pos: ArrayLike<number>) {
    this.load(pos);
    this.refit();
    this.grid = null;
  }

  /** The shell around this point, or -1. */
  holder(x: number, y: number, z: number): number {
    if (this.top < 0) return -1;
    const B = this.box,
      N = this.node;
    const S = this.walk;
    let sp = 0;
    S[sp++] = this.top;
    while (sp > 0) {
      const n = S[--sp];
      const o = n * 6;
      if (x < B[o] || y < B[o + 1] || z < B[o + 2] || x > B[o + 3] || y > B[o + 4] || z > B[o + 5])
        continue;
      if (N[n * 4 + 2] === -2) {
        S[sp++] = N[n * 4];
        S[sp++] = N[n * 4 + 1];
        continue;
      }
      const id = this.owner[N[n * 4 + 2]];
      if (this.shells[id].solid && Math.abs(this.wind(n, x, y, z)) > 0.5) return id;
    }
    return -1;
  }
  private readonly walk = new Int32Array(256);

  private gap2(n: number, x: number, y: number, z: number) {
    const B = this.box,
      o = n * 6;
    const dx = x < B[o] ? B[o] - x : x > B[o + 3] ? x - B[o + 3] : 0;
    const dy = y < B[o + 1] ? B[o + 1] - y : y > B[o + 4] ? y - B[o + 4] : 0;
    const dz = z < B[o + 2] ? B[o + 2] - z : z > B[o + 5] ? z - B[o + 5] : 0;
    return dx * dx + dy * dy + dz * dz;
  }

  /** Nearest surface point within `far`. `out.d` is Infinity when there is none. */
  surface(x: number, y: number, z: number, far: number, out: Near, shell = -1): Near {
    out.d = Infinity;
    out.shell = -1;
    if (this.top < 0) return out;
    let best = far * far;
    const N = this.node,
      S = this.walk;
    let sp = 0;
    S[sp++] = shell >= 0 ? this.shells[shell].root : this.top;
    while (sp > 0) {
      const n = S[--sp];
      if (this.gap2(n, x, y, z) >= best) continue;
      const left = N[n * 4];
      if (left >= 0) {
        const first = N[n * 4 + 2];
        if (first >= 0 && this.shells[this.owner[first]].isWeed) continue;
        const right = N[n * 4 + 1];
        if (this.gap2(left, x, y, z) < this.gap2(right, x, y, z)) {
          S[sp++] = right;
          S[sp++] = left;
        } else {
          S[sp++] = left;
          S[sp++] = right;
        }
        continue;
      }
      const id = this.owner[N[n * 4 + 2]];
      if (this.shells[id].isWeed) continue;
      for (let t = N[n * 4 + 2]; t < N[n * 4 + 3]; t++) {
        const d = closest(this.tri, t, x, y, z, scratch);
        if (d < best) {
          best = d;
          out.x = scratch.x;
          out.y = scratch.y;
          out.z = scratch.z;
          out.shell = id;
        }
      }
    }
    if (out.shell >= 0) out.d = Math.sqrt(best);
    return out;
  }

  /** Lays out the distance grid. Its points are worked out the first time one is asked for. */
  prepare() {
    if (this.top < 0) return;
    const ext = [0, 1, 2].map((a) => this.max[a] - this.min[a] + 8);
    const volume = ext[0] * ext[1] * ext[2];
    this.cell = Math.max(CELL, Math.cbrt(volume / MOST_CELLS));
    this.g0 = this.min.map((m) => m - 4);
    this.gn = ext.map((e) => Math.ceil(e / this.cell) + 1);
    this.grid = new Float32Array(this.gn[0] * this.gn[1] * this.gn[2]).fill(Number.NaN);
  }
  get isPrepared() {
    return this.grid !== null;
  }

  /**
   * Signed distance, exact within `reach` of the surface. Further away the answer may come from
   * the grid: its sign is right and its size is at least `reach`.
   */
  distance(x: number, y: number, z: number, reach: number, out: Near): Near {
    const grid = this.grid;
    if (grid) {
      const c = this.cell;
      const i = Math.round((x - this.g0[0]) / c),
        j = Math.round((y - this.g0[1]) / c),
        k = Math.round((z - this.g0[2]) / c);
      const [nx, ny, nz] = this.gn;
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
        const at = (k * ny + j) * nx + i;
        let g = grid[at];
        const gx = this.g0[0] + i * c,
          gy = this.g0[1] + j * c,
          gz = this.g0[2] + k * c;
        if (Number.isNaN(g)) {
          const far = c + 6;
          g = this.surface(gx, gy, gz, far, out).d;
          if (g === Infinity) g = far;
          if (this.holder(gx, gy, gz) >= 0) g = -g;
          grid[at] = g;
        }
        const off = Math.sqrt((x - gx) ** 2 + (y - gy) ** 2 + (z - gz) ** 2);
        const sure = Math.abs(g) - off;
        // An open end of a shell is no triangle, so inside the grid is trusted only well within.
        if (sure > reach && (g > 0 || sure > reach + c)) {
          out.d = g > 0 ? sure : -sure;
          out.shell = -1;
          out.x = x;
          out.y = y;
          out.z = z;
          return out;
        }
      }
    }
    return this.exact(x, y, z, reach, out);
  }

  exact(x: number, y: number, z: number, reach: number, out: Near): Near {
    const id = this.holder(x, y, z);
    if (id < 0) {
      this.surface(x, y, z, reach, out);
      if (out.d === Infinity) out.d = reach;
      return out;
    }
    this.surface(x, y, z, Infinity, out, id);
    out.d = -out.d;
    return out;
  }

  /** Distance along a ray to the first triangle, or Infinity. */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
    if (this.top < 0) return Infinity;
    const B = this.box,
      N = this.node,
      T = this.tri,
      S = this.walk;
    const ix = 1 / (dx || 1e-12),
      iy = 1 / (dy || 1e-12),
      iz = 1 / (dz || 1e-12);
    let best = far;
    let hit = false;
    let sp = 0;
    S[sp++] = this.top;
    while (sp > 0) {
      const n = S[--sp];
      const o = n * 6;
      let t1 = (B[o] - x) * ix,
        t2 = (B[o + 3] - x) * ix;
      let lo = Math.min(t1, t2),
        hi = Math.max(t1, t2);
      t1 = (B[o + 1] - y) * iy;
      t2 = (B[o + 4] - y) * iy;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
      t1 = (B[o + 2] - z) * iz;
      t2 = (B[o + 5] - z) * iz;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
      if (hi < 0 || lo > hi || lo > best) continue;
      if (N[n * 4] >= 0) {
        S[sp++] = N[n * 4];
        S[sp++] = N[n * 4 + 1];
        continue;
      }
      if (this.shells[this.owner[N[n * 4 + 2]]].isWeed) continue;
      for (let t = N[n * 4 + 2]; t < N[n * 4 + 3]; t++) {
        const p = t * 9;
        const ux = T[p + 3] - T[p],
          uy = T[p + 4] - T[p + 1],
          uz = T[p + 5] - T[p + 2];
        const vx = T[p + 6] - T[p],
          vy = T[p + 7] - T[p + 1],
          vz = T[p + 8] - T[p + 2];
        const hx = dy * vz - dz * vy,
          hy = dz * vx - dx * vz,
          hz = dx * vy - dy * vx;
        const det = ux * hx + uy * hy + uz * hz;
        if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det;
        const sx = x - T[p],
          sy = y - T[p + 1],
          sz = z - T[p + 2];
        const u = f * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy,
          qy = sz * ux - sx * uz,
          qz = sx * uy - sy * ux;
        const v = f * (dx * qx + dy * qy + dz * qz);
        if (v < 0 || u + v > 1) continue;
        const d = f * (vx * qx + vy * qy + vz * qz);
        if (d > 1e-6 && d < best) {
          best = d;
          hit = true;
        }
      }
    }
    return hit ? best : Infinity;
  }

  /** The middle of a shell's bounds. */
  middle(shell: number) {
    const o = this.shells[shell].root * 6,
      B = this.box;
    return [(B[o] + B[o + 3]) / 2, (B[o + 1] + B[o + 4]) / 2, (B[o + 2] + B[o + 5]) / 2];
  }
}
