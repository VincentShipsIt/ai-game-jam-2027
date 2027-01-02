import { BufferAttribute, BufferGeometry, Color, type Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";

export type P = [number, number, number];
export const tau = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A soft bump around 0. */
export const bell = (x: number, w = 1) => Math.exp(-(x * x) / (w * w));
/** A sharp crease: 1 on the line, falling away fast. */
export const crease = (x: number, w = 1) => Math.max(0, 1 - Math.abs(x) / w) ** 2;

const lattice = (() => {
  const r = random(4242);
  return Float32Array.from({ length: 4096 }, () => r() * 2 - 1);
})();
const cell = (x: number, y: number, z: number) =>
  lattice[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 4095];

/** Smooth noise from -1 to 1. */
export function noise(x: number, y: number, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(cell(i, j, k), cell(i + 1, j, k), u),
    b = mix(cell(i, j + 1, k), cell(i + 1, j + 1, k), u),
    c = mix(cell(i, j, k + 1), cell(i + 1, j, k + 1), u),
    d = mix(cell(i, j + 1, k + 1), cell(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}
export const fbm = (x: number, y: number, z = 0) =>
  noise(x, y, z) * 0.62 + noise(x * 2.1 + 7.3, y * 2.1 + 1.7, z * 2.1 + 3.1) * 0.38;

/** A smooth curve through rows of numbers. The first number of each row is the key. */
export function curve(rows: number[][]) {
  const n = rows.length,
    m = rows[0].length;
  const slope = rows.map((r, i) =>
    r.map((_, c) => {
      const a = rows[Math.max(0, i - 1)],
        b = rows[Math.min(n - 1, i + 1)];
      return (b[c] - a[c]) / (b[0] - a[0]);
    }),
  );
  return (t: number, out: number[] = new Array(m)) => {
    let i = 0;
    while (i < n - 2 && t > rows[i + 1][0]) i++;
    const a = rows[i],
      b = rows[i + 1];
    const h = b[0] - a[0];
    const s = clamp((t - a[0]) / h),
      s2 = s * s,
      s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1,
      h10 = (s3 - 2 * s2 + s) * h,
      h01 = 3 * s2 - 2 * s3,
      h11 = (s3 - s2) * h;
    for (let c = 1; c < m; c++)
      out[c] = h00 * a[c] + h10 * slope[i][c] + h01 * b[c] + h11 * slope[i + 1][c];
    out[0] = t;
    return out;
  };
}

/** A path through points with any number of extra values, walked from 0 to 1. */
export function path(points: number[][]) {
  const keys = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    keys.push(keys[i - 1] + Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
  }
  const total = keys[keys.length - 1];
  const c = curve(points.map((p, i) => [keys[i] / total, ...p]));
  const row: number[] = [];
  return (t: number) => c(clamp(t), row).slice(1);
}

const tints = new Map<string, Color>();
export function tint(hex: string) {
  let c = tints.get(hex);
  if (!c) {
    c = new Color(hex);
    tints.set(hex, c);
  }
  return c;
}

/** What one corner of a surface is made of. */
export interface Stuff {
  c: string | Color;
  /** Brightness of the colour. */
  l?: number;
  /** 0 hide, 1 bare bone or horn. Below 0: kelp. */
  bone?: number;
  /** 0 hide, 1 bronze shell. Below 0: slate-hard hide. */
  shell?: number;
  /** Gold light from inside. */
  glow?: number;
  /** Salt crust on hide, worn bright metal on shell. Below 0: a trace of that metal on a cut edge. */
  wear?: number;
  /** Raw flesh. Below 0: smooth, taut skin. */
  raw?: number;
  /** Wetness. */
  wet?: number;
  /** Light that reaches this corner, 1 open. */
  ao?: number;
  /** Place in the texture, in metres. */
  uv?: [number, number];
  /** Growth rings on shell, or any fourth value. */
  ring?: number;
  /** Hangs loose and gives way, like kelp, weed and water. */
  soft?: boolean;
  /** Second bone and its share. */
  bind?: [number, number];
}

export interface GridOptions {
  /** The last column meets the first. */
  wrap?: boolean;
  /** A point inside the shape, to turn faces outward. */
  inside?: P | ((p: P) => P);
  flip?: boolean;
  /** Rows at which the surface has a hard edge. */
  hard?: number[];
  /** Metres per texture unit when no uv is given. */
  scale?: number;
}

/** One surface grown from many patches. Every patch shares the same channels. */
export class Form {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  a: number[] = [];
  b: number[] = [];
  idx: number[] = [];
  bones: number[] = [];
  /** 1 for every corner that belongs to something soft. */
  soft: number[] = [];
  /** Which box each stretch of corners was grown for. */
  parts: { name: string; from: number; to: number }[] = [];
  bone = 0;

  get count() {
    return this.pos.length / 3;
  }

  private push(p: P, s: Stuff, u: number, v: number) {
    this.pos.push(p[0], p[1], p[2]);
    const c = typeof s.c === "string" ? tint(s.c) : s.c;
    const l = s.l ?? 1;
    this.col.push(c.r * l, c.g * l, c.b * l);
    this.uv.push(s.uv ? s.uv[0] : u, s.uv ? s.uv[1] : v);
    this.a.push(s.bone ?? 0, s.shell ?? 0, s.glow ?? 0, s.wear ?? 0);
    this.b.push(s.raw ?? 0, s.wet ?? 0, s.ao ?? 1, s.ring ?? 0);
    this.bones.push(this.bone, s.bind ? s.bind[0] : this.bone, s.bind ? s.bind[1] : 0);
    this.soft.push(s.soft ? 1 : 0);
    this.nor.push(0, 0, 0);
  }

  grid(
    cols: number,
    rows: number,
    at: (u: number, v: number, i: number, j: number) => [P, Stuff],
    o: GridOptions = {},
  ) {
    const first = this.count;
    const W = cols + 1;
    const pts: P[] = [];
    const st: Stuff[] = [];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const [p, s] = at(i / cols, j / rows, i, j);
        pts.push(p);
        st.push(s);
      }
    // Texture distance along the middle row and column.
    const dist = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const us = [0],
      vs = [0];
    const mid = Math.floor(rows / 2) * W,
      midc = Math.floor(cols / 2);
    for (let i = 1; i <= cols; i++) us.push(us[i - 1] + dist(pts[mid + i - 1], pts[mid + i]));
    for (let j = 1; j <= rows; j++)
      vs.push(vs[j - 1] + dist(pts[(j - 1) * W + midc], pts[j * W + midc]));
    const k = o.scale ?? 1;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++)
        this.push(pts[j * W + i], st[j * W + i], us[i] * k, vs[j] * k);

    let flip = o.flip ?? false;
    if (o.inside) {
      let vote = 0;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const p = pts[j * W + i],
            q = pts[j * W + i + 1],
            r = pts[(j + 1) * W + i + 1],
            s = pts[(j + 1) * W + i];
          const e1 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]],
            e2 = [s[0] - q[0], s[1] - q[1], s[2] - q[2]];
          const n = [
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0],
          ];
          const c = typeof o.inside === "function" ? o.inside(p) : o.inside;
          vote += n[0] * (p[0] - c[0]) + n[1] * (p[1] - c[1]) + n[2] * (p[2] - c[2]);
        }
      flip = vote < 0 !== flip;
    }
    const hard = new Set(o.hard ?? []);
    // A hard row is doubled so that each side keeps its own normal.
    const below = new Map<number, number>();
    for (const j of hard) {
      if (j <= 0 || j >= rows) continue;
      below.set(j, this.count);
      for (let i = 0; i <= cols; i++) this.copy(first + j * W + i);
    }
    const id = (i: number, j: number, upper: boolean) =>
      upper && below.has(j) ? below.get(j)! + i : first + j * W + i;
    const start = this.idx.length;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = id(i, j, true),
          b = id(i + 1, j, true),
          c = id(i, j + 1, false),
          d = id(i + 1, j + 1, false);
        if (flip) this.idx.push(a, c, b, b, c, d);
        else this.idx.push(a, b, c, b, d, c);
      }
    this.normals(first, start);
    if (o.wrap) {
      const weld = (a: number, b: number) => {
        for (let c = 0; c < 3; c++) {
          const m = this.nor[a * 3 + c] + this.nor[b * 3 + c];
          this.nor[a * 3 + c] = this.nor[b * 3 + c] = m;
        }
        this.unit(a);
        this.unit(b);
      };
      for (let j = 0; j <= rows; j++) {
        weld(first + j * W, first + j * W + cols);
        const d = below.get(j);
        if (d !== undefined) weld(d, d + cols);
      }
    }
    return first;
  }

  private copy(i: number) {
    const take = (arr: number[], n: number) => {
      for (let c = 0; c < n; c++) arr.push(arr[i * n + c]);
    };
    take(this.pos, 3);
    take(this.col, 3);
    take(this.uv, 2);
    take(this.a, 4);
    take(this.b, 4);
    take(this.bones, 3);
    take(this.soft, 1);
    this.nor.push(0, 0, 0);
  }

  private unit(i: number) {
    const n = this.nor,
      k = i * 3;
    const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
    n[k] /= l;
    n[k + 1] /= l;
    n[k + 2] /= l;
  }

  private normals(first: number, start: number) {
    const p = this.pos,
      n = this.nor;
    for (let t = start; t < this.idx.length; t += 3) {
      const a = this.idx[t] * 3,
        b = this.idx[t + 1] * 3,
        c = this.idx[t + 2] * 3;
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const q of [a, b, c]) {
        n[q] += x;
        n[q + 1] += y;
        n[q + 2] += z;
      }
    }
    for (let i = first; i < this.count; i++) this.unit(i);
  }

  /**
   * A limb, horn or fold along a path. Each point is x, y, z, radius and optionally a second
   * radius. `up` says which way the second radius points.
   */
  tube(
    points: number[][],
    sides: number,
    steps: number,
    stuff: (t: number, a: number, p: P) => Stuff,
    o: {
      up?: P;
      shape?: (t: number, a: number) => number;
      flat?: number;
      /** Above 2 the section turns boxy. */
      box?: number;
    } = {},
  ) {
    const walk = path(points);
    const frames: { c: Vector3; s: Vector3; u: Vector3; r: number; r2: number }[] = [];
    let up = new Vector3(...(o.up ?? [0, 1, 0])).normalize();
    const tan = new Vector3();
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const q = walk(t);
      const a = walk(t - 0.01),
        b = walk(t + 0.01);
      tan.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (j === 0 && Math.abs(tan.dot(up)) > 0.95) up = new Vector3(0.3, 0.1, 1).normalize();
      const s = new Vector3().crossVectors(up, tan).normalize();
      up = new Vector3().crossVectors(tan, s).normalize();
      const r = Math.max(0, q[3]);
      frames.push({
        c: new Vector3(q[0], q[1], q[2]),
        s,
        u: up,
        r,
        r2: q.length > 4 ? Math.max(0, q[4]) : r * (o.flat ?? 1),
      });
    }
    const e = 2 / (o.box ?? 2);
    const sq = (x: number) => (e === 1 ? x : Math.sign(x) * Math.abs(x) ** e);
    const v = new Vector3();
    return this.grid(
      sides,
      steps,
      (u, t, _i, j) => {
        const f = frames[j];
        const a = u * tau;
        const k = o.shape ? o.shape(t, a) : 1;
        v.copy(f.c)
          .addScaledVector(f.s, sq(Math.sin(a)) * f.r * k)
          .addScaledVector(f.u, sq(Math.cos(a)) * f.r2 * k);
        const p: P = [v.x, v.y, v.z];
        return [p, stuff(t, a, p)];
      },
      { wrap: true, flip: true },
    );
  }

  /** A closed lump. */
  lump(
    c: P,
    r: P,
    sides: number,
    rows: number,
    stuff: (p: P, d: P) => Stuff,
    shape?: (d: P) => number,
  ) {
    return this.grid(
      sides,
      rows,
      (u, v) => {
        const a = u * tau,
          b = (v - 0.5) * Math.PI;
        const d: P = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
        const k = shape ? shape(d) : 1;
        const p: P = [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k];
        return [p, stuff(p, d)];
      },
      { wrap: true },
    );
  }

  /** One flat-cut face through three or four corners, turned away from `inside`. */
  facet(pts: P[], st: Stuff[], inside: P, uv?: [number, number][]) {
    const first = this.count;
    const [a, b, c] = pts;
    const d = pts[3] ?? c;
    // Normal from the diagonals, which holds for bent quads too.
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      e2 =
        pts.length > 3
          ? [d[0] - b[0], d[1] - b[1], d[2] - b[2]]
          : [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let n = [
      e1[1] * e2[2] - e1[2] * e2[1],
      e1[2] * e2[0] - e1[0] * e2[2],
      e1[0] * e2[1] - e1[1] * e2[0],
    ];
    if (pts.length === 3) n = [-n[0], -n[1], -n[2]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const flip =
      n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    for (let i = 0; i < pts.length; i++) {
      this.push(
        pts[i],
        st[i] ?? st[0],
        uv ? uv[i][0] : pts[i][0] + pts[i][2] * 0.7,
        uv ? uv[i][1] : pts[i][1] + pts[i][2] * 0.4,
      );
      this.nor[(first + i) * 3] = n[0];
      this.nor[(first + i) * 3 + 1] = n[1];
      this.nor[(first + i) * 3 + 2] = n[2];
    }
    const t = pts.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    if (flip) t.reverse();
    for (const i of t) this.idx.push(first + i);
  }

  /** Ease the last metre of relief into a climbable box, preserving the
   * direction of its surface normals. The deep underside of a slope hangs free. */
  fit(half: Vector3, openBelow = false) {
    for (let i = 0; i < this.count; i++) {
      if (this.soft[i]) continue;
      for (const axis of [0, 1, 2]) {
        const j = 3 * i + axis;
        const x = this.pos[j];
        if (openBelow && axis === 1 && x < 0) continue;
        const h = half.getComponent(axis);
        const over = Math.abs(x) - (h - 0.35);
        if (over <= 0) continue;
        const slope = 1 / (1 + over / 0.63);
        this.pos[j] = Math.sign(x) * (h - 0.35 + over * slope);
        this.nor[j] /= slope * slope;
      }
      this.unit(i);
    }
  }

  /** Adds another form, moved. */
  add(f: Form, m?: Matrix4) {
    const base = this.count;
    if (m) {
      const v = new Vector3();
      for (let i = 0; i < f.pos.length; i += 3) {
        v.fromArray(f.pos, i).applyMatrix4(m);
        this.pos.push(v.x, v.y, v.z);
        v.fromArray(f.nor, i).transformDirection(m);
        this.nor.push(v.x, v.y, v.z);
      }
    } else {
      for (const x of f.pos) this.pos.push(x);
      for (const x of f.nor) this.nor.push(x);
    }
    for (const key of ["col", "uv", "a", "b", "bones", "soft"] as const)
      for (const x of f[key]) this[key].push(x);
    for (const p of f.parts)
      this.parts.push({ name: p.name, from: p.from + base, to: p.to + base });
    for (const i of f.idx) this.idx.push(i + base);
  }

  /** Says that every corner since `from` was grown for the box of that name. */
  own(name: string, from: number) {
    if (this.count > from) this.parts.push({ name, from, to: this.count });
  }

  /** Takes everything soft out into a form of its own. */
  sift() {
    const out = [new Form(), new Form()];
    const to = new Int32Array(this.count);
    const keys = [
      ["pos", 3],
      ["nor", 3],
      ["col", 3],
      ["uv", 2],
      ["a", 4],
      ["b", 4],
      ["bones", 3],
      ["soft", 1],
    ] as const;
    const owner = new Int32Array(this.count).fill(-1);
    for (const [k, p] of this.parts.entries()) owner.fill(k, p.from, p.to);
    const start = [0, 0];
    const close = (k: number) => {
      if (k < 0) return;
      for (const s of [0, 1]) {
        out[s].own(this.parts[k].name, start[s]);
        start[s] = out[s].count;
      }
    };
    for (let i = 0; i < this.count; i++) {
      if (i > 0 && owner[i] !== owner[i - 1]) close(owner[i - 1]);
      if (owner[i] >= 0 && (i === 0 || owner[i] !== owner[i - 1]))
        for (const s of [0, 1]) start[s] = out[s].count;
      const f = out[this.soft[i]];
      to[i] = f.count;
      for (const [key, n] of keys) for (let c = 0; c < n; c++) f[key].push(this[key][i * n + c]);
    }
    if (this.count) close(owner[this.count - 1]);
    for (const i of this.idx) out[this.soft[i]].idx.push(to[i]);
    return { hard: out[0], soft: out[1] };
  }

  /** Darkens hollows and lifts ridges, read from how the surface bends around each corner. */
  cavity(strength = 1, first = 0, reach = 2) {
    const n = this.count - first;
    const sum = new Float32Array(n * 4);
    const { pos, nor, idx } = this;
    const link = (i: number, j: number) => {
      const k = (i - first) * 4;
      sum[k] += pos[j * 3];
      sum[k + 1] += pos[j * 3 + 1];
      sum[k + 2] += pos[j * 3 + 2];
      sum[k + 3]++;
    };
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t],
        b = idx[t + 1],
        c = idx[t + 2];
      if (a < first) continue;
      link(a, b);
      link(b, c);
      link(c, a);
      link(b, a);
      link(c, b);
      link(a, c);
    }
    let bend = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = i * 4,
        q = (i + first) * 3;
      if (!sum[k]) continue;
      const dx = sum[k] / sum[k + 3] - pos[q],
        dy = sum[k + 1] / sum[k + 3] - pos[q + 1],
        dz = sum[k + 2] / sum[k + 3] - pos[q + 2];
      bend[i] = (dx * nor[q] + dy * nor[q + 1] + dz * nor[q + 2]) / (Math.hypot(dx, dy, dz) + 0.15);
    }
    for (let r = 0; r < reach; r++) {
      const acc = new Float32Array(n * 2);
      for (let t = 0; t < idx.length; t += 3) {
        if (idx[t] < first) continue;
        const a = idx[t] - first,
          b = idx[t + 1] - first,
          c = idx[t + 2] - first;
        const m = (bend[a] + bend[b] + bend[c]) / 3;
        acc[a * 2] += m;
        acc[a * 2 + 1]++;
        acc[b * 2] += m;
        acc[b * 2 + 1]++;
        acc[c * 2] += m;
        acc[c * 2 + 1]++;
      }
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) next[i] = acc[i * 2 + 1] ? acc[i * 2] / acc[i * 2 + 1] : 0;
      bend = next;
    }
    for (let i = 0; i < n; i++) {
      const k = (i + first) * 4 + 2;
      this.b[k] = clamp(this.b[k] * (1 - bend[i] * 2.2 * strength), 0.12, 1.25);
    }
  }

  geometry(skinned = false) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute("stuff", new BufferAttribute(new Float32Array(this.a), 4));
    g.setAttribute("flesh", new BufferAttribute(new Float32Array(this.b), 4));
    if (skinned) {
      const n = this.count;
      const si = new Uint16Array(n * 4),
        sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const w = this.bones[i * 3 + 2];
        si[i * 4] = this.bones[i * 3];
        si[i * 4 + 1] = this.bones[i * 3 + 1];
        sw[i * 4] = 1 - w;
        sw[i * 4 + 1] = w;
      }
      g.setAttribute("skinIndex", new BufferAttribute(si, 4));
      g.setAttribute("skinWeight", new BufferAttribute(sw, 4));
    }
    g.setIndex(
      new BufferAttribute(
        this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
        1,
      ),
    );
    if (this.parts.length) g.userData.parts = this.parts;
    return g;
  }
}

/** Blends two colours. */
export function blend(a: string | Color, b: string | Color, t: number) {
  return (typeof a === "string" ? tint(a) : a)
    .clone()
    .lerp(typeof b === "string" ? tint(b) : b, clamp(t));
}
