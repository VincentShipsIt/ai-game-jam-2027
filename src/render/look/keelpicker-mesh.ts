import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Matrix4,
  type Mesh,
  MeshDepthMaterial,
  Uint16BufferAttribute,
  Vector3,
} from "three";

export const tau = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A soft bump, 1 at the centre and nothing far away. */
export const bump = (d: number, r: number) => Math.exp(-(d * d) / (r * r));
export const sq = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e;

function hash(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise between -1 and 1. */
export function noise(x: number, y: number, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - i),
    v = f(y - j),
    w = f(z - k);
  const at = (c: number) =>
    mix(
      mix(hash(i, j, c), hash(i + 1, j, c), u),
      mix(hash(i, j + 1, c), hash(i + 1, j + 1, c), u),
      v,
    );
  return 2 * (w ? mix(at(k), at(k + 1), w) : at(k)) - 1;
}

/** A smooth curve through rows of numbers. The first number of each row rises. */
export function curve(rows: number[][]) {
  const n = rows.length,
    width = rows[0].length;
  const slope = rows.map((r, i) =>
    r.map((_, c) => {
      const a = rows[Math.max(0, i - 1)],
        b = rows[Math.min(n - 1, i + 1)];
      return (b[c] - a[c]) / (b[0] - a[0]);
    }),
  );
  return (t: number, out: number[] = new Array(width)) => {
    let i = 0;
    while (i < n - 2 && t > rows[i + 1][0]) i++;
    const a = rows[i],
      b = rows[i + 1],
      span = b[0] - a[0];
    const s = clamp((t - a[0]) / span),
      s2 = s * s,
      s3 = s2 * s;
    out[0] = t;
    for (let c = 1; c < width; c++)
      out[c] =
        (2 * s3 - 3 * s2 + 1) * a[c] +
        (s3 - 2 * s2 + s) * span * slope[i][c] +
        (3 * s2 - 2 * s3) * b[c] +
        (s3 - s2) * span * slope[i + 1][c];
    return out;
  };
}

/** A smooth path through points, each with any number of extra values. `t` runs from 0 to 1. */
export function path(points: number[][]) {
  const n = points.length - 1;
  return (t: number, out: number[] = new Array(points[0].length)) => {
    const f = clamp(t) * n,
      i = Math.min(n - 1, Math.floor(f)),
      s = f - i;
    const a = points[Math.max(0, i - 1)],
      b = points[i],
      c = points[i + 1],
      d = points[Math.min(n, i + 2)];
    for (let k = 0; k < b.length; k++)
      out[k] =
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * s +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s * s +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s * s * s);
    return out;
  };
}

/** What a surface is made of. Hide turns into horn by degrees; the others stay apart. */
export const HIDE = 0,
  HORN = 1,
  SHELL = 2,
  WOOD = 3,
  EYE = 4,
  GLOW = 5,
  WEED = 6,
  SLATE = 7,
  WET = 8;

export class Dot {
  readonly p = new Vector3();
  readonly c = new Color();
  u = 0;
  v = 0;
  kind = HIDE;
  /** How worn and bright this spot is. */
  wear = 0;
  /** 1 in the open, 0 deep in a crease. */
  open = 1;
  glow = 0;
  set(x: number, y: number, z: number) {
    this.p.set(x, y, z);
    return this;
  }
  tint(color: Color | string, light = 1) {
    this.c.set(color).multiplyScalar(light);
    return this;
  }
  uv(u: number, v: number) {
    this.u = u;
    this.v = v;
    return this;
  }
}

export type Bind = (p: Vector3, out: number[]) => void;

const A = new Vector3(),
  B = new Vector3(),
  C = new Vector3(),
  N = new Vector3();

/** Collects one surface for a whole moving piece. */
export class Hide {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uvs: number[] = [];
  surf: number[] = [];
  idx: number[] = [];
  bone: number[] = [];
  weight: number[] = [];
  bind: Bind | null = null;
  constructor(public detail = 1) {}
  private readonly dot = new Dot();
  private readonly w = [0, 0, 0, 0];

  get count() {
    return this.pos.length / 3;
  }

  /** Hold everything that follows to one bone. */
  on(bone: number) {
    this.bind = (_p, out) => {
      out[0] = bone;
      out[1] = bone;
      out[2] = 1;
    };
    return this;
  }

  private push(d: Dot) {
    this.pos.push(d.p.x, d.p.y, d.p.z);
    this.nor.push(0, 0, 0);
    this.col.push(d.c.r, d.c.g, d.c.b);
    this.uvs.push(d.u, d.v);
    this.surf.push(d.kind, d.wear, d.open, d.glow);
    if (this.bind) {
      this.bind(d.p, this.w);
      this.bone.push(this.w[0], this.w[1], 0, 0);
      this.weight.push(this.w[2], 1 - this.w[2], 0, 0);
    }
  }

  private at(i: number, out: Vector3) {
    return out.fromArray(this.pos, i * 3);
  }

  /**
   * A sheet of `cols` by `rows` cells. `closed` joins the first and last column.
   * `out` is a point inside the shape, or a function that says which way is out.
   */
  sheet(
    cols: number,
    rows: number,
    sample: (u: number, v: number, d: Dot, i: number, j: number) => void,
    out?: Vector3 | ((p: Vector3, o: Vector3) => Vector3),
    closed = false,
  ) {
    if (this.detail < 1) {
      // The coarse copy keeps only the large forms.
      if (cols * rows < 60) return this;
      cols = Math.max(4, Math.round(cols * this.detail));
      rows = Math.max(2, Math.round(rows * this.detail));
    }
    const first = this.count,
      start = this.idx.length,
      d = this.dot;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        d.kind = HIDE;
        d.wear = 0;
        d.open = 1;
        d.glow = 0;
        d.u = i / cols;
        d.v = j / rows;
        sample(i / cols, j / rows, d, i, j);
        this.push(d);
        if (i < cols && j < rows) {
          const n = this.count - 1,
            b = n + cols + 1;
          this.idx.push(n, n + 1, b, b, n + 1, b + 1);
        }
      }
    if (out) {
      let vote = 0;
      const o = new Vector3();
      for (let t = start; t < this.idx.length; t += 3) {
        this.at(this.idx[t], A);
        this.at(this.idx[t + 1], B);
        this.at(this.idx[t + 2], C);
        N.crossVectors(B.sub(A), C.sub(A));
        if (out instanceof Vector3) o.subVectors(A, out);
        else out(A, o);
        vote += N.dot(o);
      }
      if (vote < 0)
        for (let t = start; t < this.idx.length; t += 3)
          [this.idx[t + 1], this.idx[t + 2]] = [this.idx[t + 2], this.idx[t + 1]];
    }
    for (let t = start; t < this.idx.length; t += 3) {
      this.at(this.idx[t], A);
      this.at(this.idx[t + 1], B);
      this.at(this.idx[t + 2], C);
      N.crossVectors(B.sub(A), C.sub(A));
      for (let k = 0; k < 3; k++) {
        const n = this.idx[t + k] * 3;
        this.nor[n] += N.x;
        this.nor[n + 1] += N.y;
        this.nor[n + 2] += N.z;
      }
    }
    if (closed)
      for (let j = 0; j <= rows; j++) {
        const a = (first + j * (cols + 1)) * 3,
          b = a + cols * 3;
        for (let k = 0; k < 3; k++)
          this.nor[a + k] = this.nor[b + k] = this.nor[a + k] + this.nor[b + k];
      }
    // Rows squeezed to a point share one direction.
    for (const j of [0, rows]) {
      const a = first + j * (cols + 1);
      this.at(a, A);
      if (this.at(a + (cols >> 1), B).distanceToSquared(A) > 1e-4) continue;
      N.set(0, 0, 0);
      for (let i = 0; i <= cols; i++) N.add(C.fromArray(this.nor, (a + i) * 3));
      for (let i = 0; i <= cols; i++) N.toArray(this.nor, (a + i) * 3);
    }
    for (let i = first * 3; i < this.nor.length; i += 3) {
      const l = Math.hypot(this.nor[i], this.nor[i + 1], this.nor[i + 2]) || 1;
      this.nor[i] /= l;
      this.nor[i + 1] /= l;
      this.nor[i + 2] /= l;
    }
    return this;
  }

  /**
   * A tube along a path of [x, y, z, radius, ...]. `side` fixes which way angle 0 points.
   * `shape` may bend the cross section: it returns how far out the surface lies.
   */
  tube(
    points: number[][],
    sides: number,
    steps: number,
    paint: (d: Dot, t: number, a: number) => void,
    shape?: (t: number, a: number, row: number[]) => number,
    side = new Vector3(0, 1, 0),
  ) {
    const along = path(points);
    const frames: { c: Vector3; x: Vector3; y: Vector3; row: number[]; s: number }[] = [];
    const x = side.clone();
    let s = 0;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        row = along(t);
      const c = new Vector3(row[0], row[1], row[2]);
      const p = along(Math.max(0, t - 0.02)),
        q = along(Math.min(1, t + 0.02));
      const dir = new Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
      if (Math.abs(dir.dot(x)) > 0.97) x.set(dir.y, dir.z, dir.x).normalize();
      x.addScaledVector(dir, -x.dot(dir)).normalize();
      if (j) s += c.distanceTo(frames[j - 1].c);
      frames.push({ c, x: x.clone(), y: new Vector3().crossVectors(dir, x), row, s });
    }
    const r0 = Math.max(...points.map((p) => p[3]));
    return this.sheet(
      sides,
      steps,
      (u, v, d, _i, j) => {
        const f = frames[j],
          a = u * tau;
        const r = Math.max(0, f.row[3]) * (shape ? shape(v, a, f.row) : 1);
        d.p
          .copy(f.c)
          .addScaledVector(f.x, Math.cos(a) * r)
          .addScaledVector(f.y, Math.sin(a) * r);
        d.uv(u * tau * r0, f.s);
        paint(d, v, a);
      },
      undefined,
      true,
    );
  }

  /**
   * A sheet with hard creases along some of its columns. `cuts` are the values of `u`
   * where one strip ends and the next begins; `cols` is the number of cells in each strip.
   */
  strips(
    cuts: number[],
    cols: number[],
    rows: number,
    sample: (u: number, v: number, d: Dot) => void,
    out?: Vector3 | ((p: Vector3, o: Vector3) => Vector3),
  ) {
    for (let k = 0; k < cols.length; k++) {
      const a = cuts[k],
        b = cuts[k + 1];
      const n = this.detail < 1 ? Math.max(cols[k], Math.ceil(60 / rows)) : cols[k];
      this.sheet(n, rows, (u, v, d) => sample(mix(a, b, u), v, d), out);
    }
    return this;
  }

  /**
   * One flat or gently bent facet through a grid of points, shaded on its own so that its
   * borders with other facets stay hard. `rows[j][i]` is a point; `out` says which way it faces.
   */
  facet(rows: Vector3[][], out: Vector3, paint: (d: Dot, u: number, v: number) => void) {
    const nr = rows.length - 1,
      nc = rows[0].length - 1;
    const keep = this.detail;
    this.detail = 1;
    this.sheet(
      nc,
      nr,
      (u, v, d, i, j) => {
        d.p.copy(rows[j][i]);
        paint(d, u, v);
      },
      (_p, o) => o.copy(out),
    );
    this.detail = keep;
    return this;
  }

  /** Move everything made since `first`. */
  move(first: number, m: Matrix4) {
    for (let i = first * 3; i < this.pos.length; i += 3) {
      A.fromArray(this.pos, i).applyMatrix4(m).toArray(this.pos, i);
      A.fromArray(this.nor, i).transformDirection(m).toArray(this.nor, i);
    }
    if (m.determinant() < 0) this.turn(first);
  }

  turn(first: number) {
    for (let t = 0; t < this.idx.length; t += 3)
      if (this.idx[t] >= first)
        [this.idx[t + 1], this.idx[t + 2]] = [this.idx[t + 2], this.idx[t + 1]];
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("surf", new Float32BufferAttribute(this.surf, 4));
    if (this.bone.length) {
      g.setAttribute("skinIndex", new Uint16BufferAttribute(this.bone, 4));
      g.setAttribute("skinWeight", new Float32BufferAttribute(this.weight, 4));
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export const rgb = (hex: string) => new Color(hex);

/**
 * A cross section drawn through a few corners. `t` runs from 0 at the first to 1 at the last.
 * `sharp` near 0 keeps the corners crisp.
 */
export function outline(pts: number[], t: number, out: number[], sharp = 0.5) {
  const n = pts.length / 2 - 1;
  const f = clamp(t) * n,
    i = Math.min(n - 1, Math.floor(f)),
    s = f - i;
  for (let k = 0; k < 2; k++) {
    const b = pts[i * 2 + k],
      c = pts[i * 2 + 2 + k];
    const a = i > 0 ? pts[i * 2 - 2 + k] : 2 * b - c;
    const d = i < n - 1 ? pts[i * 2 + 4 + k] : 2 * c - b;
    const m0 = (c - a) * sharp,
      m1 = (d - b) * sharp;
    const s2 = s * s,
      s3 = s2 * s;
    out[k] =
      (2 * s3 - 3 * s2 + 1) * b + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * c + (s3 - s2) * m1;
  }
  return out;
}

/** Append another surface to this one. */
export function append(h: Hide, o: Hide) {
  const base = h.count;
  for (const k of ["pos", "nor", "col", "uvs", "surf", "bone", "weight"] as const)
    for (const v of o[k]) h[k].push(v);
  for (const i of o.idx) h.idx.push(i + base);
}

/** One geometry that holds a full surface and, after it, a coarse one for shadows. */
export function withShadow(fine: Hide, coarse: Hide) {
  const n = fine.idx.length;
  append(fine, coarse);
  const g = fine.geometry();
  g.userData.fine = n;
  g.setDrawRange(0, n);
  return g;
}

export function coarseShadow(mesh: Mesh) {
  const g = mesh.geometry,
    n = g.userData.fine as number,
    all = g.index!.count;
  mesh.castShadow = true;
  // Three.js shares one depth material among all casters. Going from a skinned to a plain one
  // makes it look up its shader again, under a key that counts the lights of the scene. A
  // material of its own keeps the shader built at the start, however many lights come on later.
  mesh.customDepthMaterial = new MeshDepthMaterial();
  mesh.onBeforeShadow = () => g.setDrawRange(n, all - n);
  mesh.onAfterShadow = () => g.setDrawRange(0, n);
}

/** Lets a value pass `lim` only softly, by at most `room`. */
export const softly = (v: number, lim: number, room = 1.5) =>
  v > lim ? lim + room * (1 - Math.exp((lim - v) / room)) : v;
