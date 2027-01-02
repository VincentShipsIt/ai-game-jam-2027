import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, Vector3 } from "three";

export const tau = Math.PI * 2;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));
/** A signed power, for sections between round and square. */
export const sq = (x: number, p: number) => Math.sign(x) * Math.abs(x) ** p;

/** What a piece of the animal is made of. The skin shader reads it. */
export const Kind = {
  hide: 0,
  scale: 1,
  horn: 2,
  shell: 3,
  flesh: 4,
  eye: 5,
  kelp: 6,
  crack: 7,
  slate: 8,
  tooth: 9,
  /** The wet inside of the mouth, lit from deep in the throat. */
  maw: 10,
  /** Where hide hardens into horn. `more` says how far. */
  cere: 11,
  /** A hold of grown horn and shell, dull and ringed. */
  hold: 12,
};

/** Smooth values through a table of rows, looked up by the first column. */
export function table(rows: number[][]) {
  const n = rows.length,
    width = rows[0].length;
  const slope = rows.map((r, i) =>
    r.map((_, k) => {
      const a = rows[Math.max(0, i - 1)],
        b = rows[Math.min(n - 1, i + 1)];
      return (b[k] - a[k]) / (b[0] - a[0]);
    }),
  );
  return (x: number, out: number[] = new Array(width)) => {
    let i = 0;
    while (i < n - 2 && x > rows[i + 1][0]) i++;
    const a = rows[i],
      b = rows[i + 1],
      d = b[0] - a[0],
      t = clamp((x - a[0]) / d),
      t2 = t * t,
      t3 = t2 * t;
    out[0] = x;
    for (let k = 1; k < width; k++)
      out[k] =
        (2 * t3 - 3 * t2 + 1) * a[k] +
        (t3 - 2 * t2 + t) * d * slope[i][k] +
        (3 * t2 - 2 * t3) * b[k] +
        (t3 - t2) * d * slope[i + 1][k];
    return out;
  };
}

/** One corner of the skin while it is being shaped. */
export class Corner {
  readonly p = new Vector3();
  readonly c = new Color();
  /** Where this corner goes with a full breath. */
  readonly swell = new Vector3();
  u = 0;
  v = 0;
  kind = 0;
  /** Worn edges on shell and horn, pale scars on hide. */
  wear = 0;
  /** How much gold light comes through. */
  glow = 0;
  /** Shade baked into folds. */
  shade = 1;
  /** Which breath moves it, or how late a crack reaches it. */
  more = 0;
  a = 0;
  b = 0;
  w = 0;
  slot = 0;
  /** For what hangs: the point it hangs from, and the way out from the body there. */
  readonly anchor = new Vector3();
  readonly away = new Vector3();
  /** How much of it hangs free. 0 keeps it where it was shaped. */
  free = 0;
  /** Four more measures for the skin shader, read differently by each kind. */
  readonly extra = [0, 0, 0, 0];
}

export interface Patch {
  /** The last column meets the first. */
  wrap?: boolean;
  /** Turn the faces over. */
  flip?: boolean;
  /** A point inside the shape, to find which way the faces look. */
  inside?: Vector3 | ((p: Vector3, out: Vector3) => Vector3);
  /** A direction the faces should look. */
  facing?: Vector3;
  /** Work out the texture place from the size of the patch, in metres. */
  metres?: boolean;
}

const A = new Vector3(),
  B = new Vector3(),
  C = new Vector3(),
  D = new Vector3(),
  E = new Vector3();

/**
 * The whole animal in one skin. Every corner hangs on one or two bones, and every bone follows
 * a box of the rules. Shapes are given in the frame of the bone they hang on.
 */
export class Rig {
  readonly bones: Matrix4[] = [];
  private readonly bind: Matrix4[] = [];
  private readonly unbind: Matrix4[] = [];
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private tex: number[] = [];
  private hang: number[] = [];
  private look: number[] = [];
  private grow: number[] = [];
  private drape: number[] = [];
  private idx: number[] = [];
  private loose: number[] = [];
  private readonly o = new Corner();
  bone0 = 0;
  slot = 0;
  kind = 0;
  readonly tint = new Color(1, 1, 1);
  /** Moves every new corner, for mirrored and turned parts. */
  place: Matrix4 | null = null;
  /** Corners are given in the shared frame of all bones, as for the neck. */
  shared = false;
  /** The bone in use will be mirrored, which turns its faces over. */
  mirrored = false;
  /** Bends every new corner before it is placed. */
  warp: ((p: Vector3) => void) | null = null;
  /** Every new corner is soft, like kelp, and goes into a mesh of its own. */
  soft = false;
  /** Shares every new corner between two bones. */
  share: ((o: Corner) => void) | null = null;

  /** A new bone. `bind` is where its frame lies while the skin is shaped. */
  bone(bind = new Matrix4()) {
    this.bind.push(bind.clone());
    this.unbind.push(bind.clone().invert());
    this.bones.push(new Matrix4());
    return this.bones.length - 1;
  }
  /** Put a bone where it is now. */
  pose(i: number, now: Matrix4) {
    this.bones[i].multiplyMatrices(now, this.unbind[i]);
  }
  on(bone: number, kind = Kind.hide, slot = 0) {
    this.bone0 = bone;
    this.kind = kind;
    this.slot = slot;
    return this;
  }
  get count() {
    return this.pos.length / 3;
  }
  get triangles() {
    return (this.idx.length + this.loose.length) / 3;
  }

  grid(
    cols: number,
    rows: number,
    shape: (o: Corner, u: number, v: number, i: number, j: number) => void,
    how: Patch = {},
  ) {
    const first = this.count,
      stride = cols + 1,
      o = this.o;
    const local: number[] = [];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        o.p.set(0, 0, 0);
        o.swell.set(0, 0, 0);
        o.c.copy(this.tint);
        o.u = i / cols;
        o.v = j / rows;
        o.kind = this.kind;
        o.wear = o.glow = o.w = o.more = o.free = 0;
        o.extra.fill(0);
        o.shade = 1;
        o.a = o.b = this.bone0;
        o.slot = this.slot;
        shape(o, i / cols, j / rows, i, j);
        this.share?.(o);
        this.warp?.(o.p);
        if (this.place) {
          o.p.applyMatrix4(this.place);
          o.swell.applyMatrix3(turn3(this.place));
        }
        local.push(o.p.x, o.p.y, o.p.z);
        const m = this.shared ? same : this.bind[o.a];
        o.p.applyMatrix4(m);
        o.swell.applyMatrix3(turn3(m));
        this.pos.push(o.p.x, o.p.y, o.p.z);
        this.nor.push(0, 0, 0);
        this.col.push(o.c.r, o.c.g, o.c.b, o.shade);
        this.tex.push(o.u, o.v);
        this.hang.push(o.a, o.b, o.w, o.slot);
        this.look.push(o.kind, o.wear, o.glow, o.more);
        if (this.soft) {
          // Hanging things keep their anchor and the way out in place of a breath.
          o.anchor.applyMatrix4(m);
          o.away.applyMatrix3(turn3(m)).normalize();
          this.grow.push(o.anchor.x, o.anchor.y, o.anchor.z);
          this.drape.push(o.away.x, o.away.y, o.away.z, o.free);
        } else {
          this.grow.push(o.swell.x, o.swell.y, o.swell.z);
          this.drape.push(o.extra[0], o.extra[1], o.extra[2], o.extra[3]);
        }
      }
    const at = (i: number, j: number, out: Vector3) => out.fromArray(local, (j * stride + i) * 3);
    if (how.metres) {
      // Arc length along the middle row and the middle column.
      const mid = rows >> 1,
        half = cols >> 1,
        us = [0],
        vs = [0];
      for (let i = 1; i <= cols; i++)
        us.push(us[i - 1] + at(i, mid, A).distanceTo(at(i - 1, mid, B)));
      for (let j = 1; j <= rows; j++)
        vs.push(vs[j - 1] + at(half, j, A).distanceTo(at(half, j - 1, B)));
      const seed = (first * 0.618) % 7;
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          const n = (first + j * stride + i) * 2;
          this.tex[n] = us[i] + seed;
          this.tex[n + 1] = vs[j] + seed * 3;
        }
    }
    const faces: number[] = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const n = j * stride + i;
        faces.push(n, n + 1, n + stride, n + stride, n + 1, n + stride + 1);
      }
    const sum = new Float32Array(local.length);
    const centre = new Vector3();
    for (let k = 0; k < local.length; k += 3) centre.add(A.fromArray(local, k));
    centre.multiplyScalar(3 / local.length);
    let vote = 0;
    for (let k = 0; k < faces.length; k += 3) {
      A.fromArray(local, faces[k] * 3);
      B.fromArray(local, faces[k + 1] * 3);
      C.fromArray(local, faces[k + 2] * 3);
      D.subVectors(B, A);
      E.subVectors(C, A);
      D.cross(E);
      for (let q = 0; q < 3; q++) {
        sum[faces[k + q] * 3] += D.x;
        sum[faces[k + q] * 3 + 1] += D.y;
        sum[faces[k + q] * 3 + 2] += D.z;
      }
      if (how.facing)
        vote += D.dot(this.place ? E.copy(how.facing).applyMatrix3(turn3(this.place)) : how.facing);
      else {
        A.add(B)
          .add(C)
          .multiplyScalar(1 / 3);
        const inside =
          typeof how.inside === "function" ? how.inside(A, E) : E.copy(how.inside ?? centre);
        if (this.place && how.inside instanceof Vector3) inside.applyMatrix4(this.place);
        vote += D.dot(E.subVectors(A, inside));
      }
    }
    const flip = vote < 0 !== !!how.flip;
    const turn = flip !== this.mirrored;
    if (how.wrap)
      for (let j = 0; j <= rows; j++) {
        const a = j * stride * 3,
          b = a + cols * 3;
        for (let q = 0; q < 3; q++) sum[a + q] = sum[b + q] = sum[a + q] + sum[b + q];
      }
    // Corners that meet in one point, as at the tip of a claw, share their light.
    for (const j of [0, rows]) {
      if (at(0, j, A).distanceToSquared(at(cols >> 1, j, B)) > 1e-4) continue;
      C.set(0, 0, 0);
      for (let i = 0; i <= cols; i++) C.add(A.fromArray(sum, (j * stride + i) * 3));
      for (let i = 0; i <= cols; i++) C.toArray(sum, (j * stride + i) * 3);
    }
    for (let k = 0; k < local.length / 3; k++) {
      A.fromArray(sum, k * 3);
      if (A.lengthSq() < 1e-12) A.set(0, 1, 0);
      A.normalize();
      if (flip) A.negate();
      if (!this.shared) A.transformDirection(this.bind[this.hang[(first + k) * 4]]);
      A.toArray(this.nor, (first + k) * 3);
    }
    const into = this.soft ? this.loose : this.idx;
    for (let k = 0; k < faces.length; k += 3)
      into.push(
        first + faces[k],
        first + faces[k + (turn ? 2 : 1)],
        first + faces[k + (turn ? 1 : 2)],
      );
    return first;
  }

  /**
   * A limb, claw or tooth along a path. `girth` gives half width and half depth at t.
   * `up` says which way the depth points.
   */
  tube(
    path: (t: number, out: Vector3) => Vector3,
    girth: (t: number) => number | [number, number],
    rings: number,
    sides: number,
    dress?: (o: Corner, t: number, a: number) => void,
    up = new Vector3(0, 1, 0),
  ) {
    const mid: Vector3[] = [],
      side: Vector3[] = [],
      lift: Vector3[] = [];
    const s = new Vector3(),
      t3 = new Vector3(),
      l = new Vector3();
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      mid.push(path(t, new Vector3()));
      path(Math.min(1, t + 0.01), A);
      path(Math.max(0, t - 0.01), B);
      t3.subVectors(A, B).normalize();
      if (j === 0) {
        s.crossVectors(up, t3);
        if (s.lengthSq() < 1e-4) s.crossVectors(C.set(1, 0, 0), t3);
        if (s.lengthSq() < 1e-4) s.crossVectors(C.set(0, 0, 1), t3);
      } else s.addScaledVector(t3, -s.dot(t3));
      s.normalize();
      l.crossVectors(t3, s);
      side.push(s.clone());
      lift.push(l.clone());
    }
    let length = 0;
    const run = [0];
    for (let j = 1; j <= rings; j++) {
      length += mid[j].distanceTo(mid[j - 1]);
      run.push(length);
    }
    const g0 = girth(0.3),
      around = tau * (typeof g0 === "number" ? g0 : (g0[0] + g0[1]) / 2);
    return this.grid(
      sides,
      rings,
      (o, u, t, _i, j) => {
        const a = u * tau,
          g = girth(t),
          [w, d] = typeof g === "number" ? [g, g] : g;
        o.p
          .copy(mid[j])
          .addScaledVector(side[j], Math.sin(a) * w)
          .addScaledVector(lift[j], Math.cos(a) * d);
        o.u = u * around;
        o.v = run[j];
        dress?.(o, t, a);
      },
      {
        wrap: true,
        inside: (p, out) => {
          let best = mid[0],
            far = Infinity;
          for (const m of mid) {
            const d = m.distanceToSquared(p);
            if (d < far) {
              far = d;
              best = m;
            }
          }
          return out.copy(best);
        },
      },
    );
  }

  /** Leave out what was built since `from` when the water mirrors the animal. */
  readonly dry: [number, number][] = [];
  get mark() {
    return this.idx.length;
  }

  /**
   * The skin, a second skin over the same corners for what the water does not mirror, and a
   * third, wholly apart, for what hangs loose. Whoever measures the hard skin finds no kelp in it.
   */
  geometry() {
    const wet: number[] = [],
      dry: number[] = [];
    let at = 0;
    for (const [a, b] of this.dry) {
      for (; at < a; at++) wet.push(this.idx[at]);
      for (; at < b; at++) dry.push(this.idx[at]);
    }
    for (; at < this.idx.length; at++) wet.push(this.idx[at]);
    const parts: [string, number[], number][] = [
      ["position", this.pos, 3],
      ["normal", this.nor, 3],
      ["tint", this.col, 4],
      ["grain", this.tex, 2],
      ["hang", this.hang, 4],
      ["look", this.look, 4],
      ["grow", this.grow, 3],
      ["drape", this.drape, 4],
    ];
    const apart = (...lists: number[][]) => {
      const moved = new Int32Array(this.count).fill(-1);
      const kept: number[] = [];
      const indices = lists.map((list) =>
        list.map((i) => {
          if (moved[i] < 0) {
            moved[i] = kept.length;
            kept.push(i);
          }
          return moved[i];
        }),
      );
      const first = new BufferGeometry();
      for (const [name, data, size] of parts) {
        const out = new Float32Array(kept.length * size);
        kept.forEach((i, k) => {
          for (let q = 0; q < size; q++) out[k * size + q] = data[i * size + q];
        });
        first.setAttribute(name, new BufferAttribute(out, size));
      }
      return indices.map((index, n) => {
        const g = n ? new BufferGeometry() : first;
        if (n)
          for (const [name, data] of Object.entries(first.attributes)) g.setAttribute(name, data);
        g.setIndex(index);
        return g;
      });
    };
    const [g, other] = apart(wet, dry);
    const [loose] = apart(this.loose);
    this.pos = this.nor = this.col = this.tex = this.hang = this.look = this.grow = this.idx = [];
    this.drape = this.loose = [];
    return [g, other, loose];
  }
}

const m3 = new Matrix3();
const same = new Matrix4();
const turn3 = (m: Matrix4) => m3.setFromMatrix4(m);

/** A smooth path through points. */
export function through(points: [number, number, number][]) {
  const n = points.length - 1;
  const P = points.map((p) => new Vector3(...p));
  return (t: number, out: Vector3) => {
    const f = clamp(t) * n,
      i = Math.min(n - 1, Math.floor(f)),
      s = f - i;
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(n, i + 2)];
    const k = (a: number, b: number, c: number, d: number) =>
      0.5 *
      (2 * b +
        (c - a) * s +
        (2 * a - 5 * b + 4 * c - d) * s * s +
        (3 * b - a - 3 * c + d) * s * s * s);
    return out.set(k(a.x, b.x, c.x, d.x), k(a.y, b.y, c.y, d.y), k(a.z, b.z, c.z, d.z));
  };
}
