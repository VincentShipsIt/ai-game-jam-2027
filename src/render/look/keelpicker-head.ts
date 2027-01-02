import { Vector3 } from "three";
import { random } from "../../sim/boxes";
import {
  bump,
  clamp,
  curve,
  type Dot,
  EYE,
  ease,
  HIDE,
  type Hide,
  HORN,
  mix,
  noise,
  outline,
  path,
  rgb,
  SLATE,
  softly,
  tau,
  WEED,
  WET,
  WOOD,
} from "./keelpicker-mesh";
import { B, rest } from "./keelpicker-rig";
import { bedAt, bedOn, coat, outward, ridge, type Slab, slab, tones } from "./keelpicker-scute";
import { woods } from "./keelpicker-timber";

const mask = rgb("#171b24"),
  blaze = rgb("#8a93a0"),
  beak = rgb("#343b48"),
  beakTip = rgb("#b0925e"),
  maw = rgb("#3d1a1a"),
  throat = rgb("#0c0607");

// Along the skull: z, crown, lip, half width, overhang of the brow, depth of the socket, beak.
const skullRows = curve([
  [-16, 8, -3.5, 10.5, 0, 0, 0],
  [-9, 10.2, -3.6, 13.6, 0.2, 0, 0],
  [-3, 10.8, -3.2, 14.6, 0.5, 0.1, 0],
  [3, 10.8, -2.4, 14.6, 0.9, 0.5, 0],
  [8, 10.6, -1.6, 14, 1.1, 1, 0],
  [11.5, 10.2, -1, 12.4, 1, 0.9, 0.25],
  [14.5, 9.4, -0.6, 10.4, 0.4, 0.2, 0.7],
  [18, 8.8, -0.4, 8.8, 0, 0, 1],
  [21.5, 8.2, -0.4, 7.4, 0, 0, 1],
  [24.5, 7.2, -0.8, 6, 0, 0, 1],
  [27, 5.4, -2, 4.6, 0, 0, 1],
  [29, 2.6, -4, 3.3, 0, 0, 1],
  [30.5, -0.8, -6, 2, 0, 0, 1],
  [31.5, -6.8, -6.9, 0.05, 0, 0, 1],
]);
// Along the jaw: z, chin, lip, half width.
const jawRows = curve([
  [-14, -7, -3.4, 10],
  [-9, -10.4, -3.5, 13.4],
  [-5, -12, -3.1, 14.8],
  [3, -11.6, -2.3, 14.6],
  [9, -11, -1.4, 13.6],
  [14, -10.6, -0.6, 11.4],
  [18, -10.4, -0.3, 9.6],
  [21.5, -10.2, -0.3, 8],
  [24, -9.8, -0.2, 6.4],
  [26, -8.6, 0.4, 4.8],
  [27.5, -6.6, 1.6, 3.1],
  [28.5, -3.4, 2.8, 1.6],
  [29, 1.6, 3.2, 0.1],
]);
const r = new Array(8).fill(0),
  sec = new Array(16).fill(0),
  low = new Array(12).fill(0),
  xy = [0, 0];

/** Past the eyes the muzzle is drawn in, so that the hook of the beak curls back under. */
function reach(z: number, y: number, top: number) {
  if (z < 14) return z;
  const k = z - 14;
  return 14 + k * (1 - 0.012 * k) - ease(22, 31, z) * 0.45 * (top - y) - 1.4 * ease(27.5, 31.5, z);
}

const EYE_Z = 11.5,
  EYE_T = 4 / 7;

function skull(z: number, a: number, out: Vector3) {
  skullRows(z, r);
  const [, top, lip, w, brow, sock, hard] = r;
  const H = top - lip;
  const t = Math.abs(a);
  // The brow comes down toward the beak in a scowl.
  const by = top - H * mix(0.1, 0.3, ease(3, 13, z));
  const put = (i: number, x0: number, y0: number, x1: number, y1: number) => {
    sec[i * 2] = mix(x0, x1, hard) * w;
    sec[i * 2 + 1] = mix(y0, y1, hard);
  };
  put(0, 0, top, 0, top + 0.12 * H);
  put(1, 0.45, top - 0.05 * H - 0.6 * brow, 0.24, top - 0.1 * H);
  put(2, 0.82 + 0.05 * brow, by + 0.1 * H + 0.4 * brow, 0.55, top - 0.26 * H);
  put(3, 0.95 + 0.12 * brow, by - 0.08 * H, 0.86, top - 0.4 * H);
  put(4, 0.97 - 0.15 * sock, lip + 0.56 * H, 0.9, top - 0.58 * H);
  put(5, 1.03, lip + 0.34 * H, 0.96, top - 0.74 * H);
  put(6, 1.01, lip + 0.15 * H, 1.02, top - 0.89 * H);
  put(7, 0.96, lip, 1, lip);
  outline(sec, t, xy, mix(0.45, 0.15, hard));
  let [x, y] = xy;
  // The muscle of the jaw swells behind the eye.
  x += 0.9 * bump(z, 5) * bump(t - 0.7, 0.14);
  // The cutting edge of the beak dips in a cusp.
  y -= 1.4 * bump(z - 20, 2.6) * ease(0.7, 1, t);
  x -= 0.9 * bump(z - 21, 1.1) * bump(t - 0.36, 0.05);
  return out.set(Math.sign(a || 1) * Math.max(0, x), y, reach(z, y, top));
}
function jaw(z: number, a: number, out: Vector3) {
  jawRows(z, r);
  const [, bot, lip, w] = r;
  const H = lip - bot;
  const t = Math.abs(a);
  const hard = ease(6, 16, z);
  const put = (i: number, x: number, y: number) => {
    low[i * 2] = x * w;
    low[i * 2 + 1] = bot + y * H;
  };
  put(0, 0, -0.03);
  put(1, mix(0.5, 0.25, hard), 0);
  put(2, mix(0.96, 0.72, hard), mix(0.1, 0.2, hard));
  put(3, 1.04, 0.42);
  put(4, 0.96, 0.78);
  put(5, 0.95, 1);
  outline(low, t, xy, mix(0.4, 0.05, hard));
  let [x, y] = xy;
  x += 0.6 * bump(z - 16, 6) * bump(t - 0.5, 0.15);
  y -= 1.2 * bump(z - 20.5, 2.8) * ease(0.7, 1, t);
  return out.set(Math.sign(a || 1) * Math.max(0, x), y, z < 14 ? z : 14 + (z - 14) * 0.7);
}

const tmp = new Vector3();
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** One tooth, some whole and some snapped off. `dir` is where it points. */
function tooth(
  h: Hide,
  at: Vector3,
  dir: Vector3,
  back: Vector3,
  len: number,
  rad: number,
  broken: number,
  rand: () => number,
) {
  const L = len * (1 - broken * 0.55);
  const bend = 0.3 + rand() * 0.3;
  const p = (k: number, g: number) => {
    const q = at
      .clone()
      .addScaledVector(dir, L * k)
      .addScaledVector(back, L * bend * Math.max(0, k) ** 2);
    return [q.x, q.y, q.z, g * rad];
  };
  const pts = broken
    ? [p(-0.3, 1), p(0.3, 0.9), p(0.8, 0.68), p(1, 0.55), p(0.95, 0.05)]
    : [p(-0.3, 1.05), p(0.2, 0.9), p(0.55, 0.58), p(0.82, 0.28), p(1, 0.02)];
  const ph = rand() * 6;
  const shade = 0.8 + rand() * 0.3;
  h.tube(
    pts,
    6,
    5,
    (d, t) => {
      d.kind = HORN;
      d.c
        .copy(tones.gum)
        .lerp(tones.tooth, ease(0.25, 0.85, t))
        .multiplyScalar(shade);
      if (broken && t > 0.8) d.c.multiplyScalar(1.2);
      d.wear = 0.3 * t;
      d.open = mix(0.45, 1, ease(0.1, 0.5, t));
    },
    (t, a) =>
      (1 + 0.15 * Math.cos(2 * a + ph)) * (broken && t > 0.7 ? 1 + 0.3 * Math.sin(a * 3 + ph) : 1),
    back,
  );
}

/** A strand of kelp or torn rope that hangs and trails back. */
export function strand(h: Hide, pts: number[][], wide: number, rand: () => number, rope = false) {
  const along = path(pts);
  if (rope) {
    const col = rgb("#7d705c");
    h.tube(
      pts.map((p, i) => [...p, wide * (i === pts.length - 1 ? 0.7 : 1)]),
      6,
      pts.length * 4,
      (d, t, a) => {
        d.kind = WOOD;
        const tw = 0.5 + 0.5 * Math.sin(a * 3 + t * 40);
        d.c.copy(col).multiplyScalar(0.6 + 0.5 * tw);
        d.open = 0.6 + 0.4 * tw;
      },
      (t, a) => 1 + 0.15 * Math.sin(a * 3 + t * 40),
    );
    // Frayed end.
    const e = V(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[pts.length - 1][2]);
    const b = pts[pts.length - 2];
    const dir = e
      .clone()
      .sub(V(b[0], b[1], b[2]))
      .normalize();
    for (let i = 0; i < 4; i++) {
      const o = V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(wide * 3);
      const m = e.clone().addScaledVector(dir, 1.5).addScaledVector(o, 0.5);
      const f = e
        .clone()
        .addScaledVector(dir, 2.5 + rand() * 2)
        .add(o);
      h.tube(
        [
          [e.x, e.y, e.z, wide * 0.45],
          [m.x, m.y, m.z, wide * 0.35],
          [f.x, f.y, f.z, 0.03],
        ],
        4,
        3,
        (d) => {
          d.kind = WOOD;
          d.c.copy(col);
        },
      );
    }
    return;
  }
  const col = woods.weed[Math.floor(rand() * 4)];
  const ph = rand() * 6;
  const side = V(rand() - 0.5, 0.2, rand() - 0.5).normalize();
  h.sheet(2, 14, (u, v, d) => {
    const q = along(v),
      q2 = along(Math.min(1, v + 0.05)),
      q1 = along(Math.max(0, v - 0.05));
    const dir = V(q2[0] - q1[0], q2[1] - q1[1], q2[2] - q1[2]).normalize();
    const s = side.clone().applyAxisAngle(dir, Math.sin(v * 5 + ph) * 0.9);
    s.addScaledVector(dir, -s.dot(dir)).normalize();
    const c = u * 2 - 1;
    const w =
      wide *
      0.8 *
      (0.4 + 0.7 * Math.sin(Math.PI * Math.min(1, v * 0.95 + 0.05))) *
      (1 + 0.2 * Math.sin(v * 23 + ph + c));
    d.p.set(q[0], q[1], q[2]).addScaledVector(s, c * w);
    d.p.addScaledVector(
      new Vector3().crossVectors(dir, s),
      Math.abs(c) * w * 0.5 * Math.sin(v * 20 + ph + c * 2),
    );
    d.kind = WEED;
    d.c.copy(col).multiplyScalar((0.7 + 0.7 * v) * (c ? 1.15 : 0.8));
    d.uv(u * 2 + ph, v * 12);
  });
}

export function head(h: Hide) {
  const first = h.count;
  const rand = random(77);
  const skullCoat = coat(skull, 2, 0.4, V(0, 3, 2));
  const jawCoat = coat(jaw, 2, 0.5, V(0, -5, 2));
  h.on(B.head);
  const skullPaint = (a: number, v: number, d: Dot) => {
    const t = Math.abs(a),
      s = v < 0.6 ? mix(-16, 14, v / 0.6) : mix(14, 31.5, (v - 0.6) / 0.4);
    skull(s, a, d.p);
    const n = noise(Math.abs(d.p.x) * 0.25, d.p.y * 0.25, d.p.z * 0.2);
    const hard = ease(10.5, 16.5, s + 3 * n + (t - 0.5) * 5);
    d.kind = mix(HIDE, HORN, hard);
    d.c.copy(tones.hide);
    // A dark mask runs back from the eye above a paler cheek.
    const stripe = bump(t - 0.58 + (EYE_Z - s) * 0.006, 0.13) * (1 - ease(12, 16, s));
    d.c.lerp(blaze, 0.4 * bump(t - 0.82, 0.08) * (1 - ease(10, 15, s)));
    d.c.lerp(mask, 0.9 * stripe);
    d.c.lerp(beak, hard).multiplyScalar(1 + 0.1 * n);
    const worn = clamp(ease(28, 32, s) * 0.6 + ease(0.9, 1, t) * hard * 0.35);
    d.c.lerp(beakTip, worn * 0.55);
    d.wear = worn * 0.7;
    const sock = bump(s - EYE_Z, 3.6) * bump(t - EYE_T, 0.1);
    d.open = (1 - 0.65 * sock) * (1 - 0.85 * bump(s - 21, 1.1) * bump(t - 0.36, 0.05));
    d.open *= 1 - 0.5 * bump(t - 0.5, 0.06) * ease(-4, 4, s) * (1 - ease(13, 16, s));
    d.open *= 1 - 0.25 * bump(t - 0.6, 0.1) * hard;
    d.open *= mix(0.5, 1, ease(-16, -8, s));
    d.uv(t * 22 + (a < 0 ? 30 : 0), s);
  };
  const outS = (p: Vector3, o: Vector3) => o.set(p.x, p.y - 2, (p.z - 8) * 0.4);
  const e = 3 / 7;
  h.strips([-1, -e, 0, e, 1], [12, 9, 9, 12], 44, skullPaint, outS);

  // The sheath of the beak, cut into long planes that catch the light.
  if (h.detail === 1) {
    const zs = [14.5, 17, 19.5, 22, 24.5, 26.5, 28.3, 30, 31.3];
    const ts = [0, 0.24, 0.45, 0.72, 1];
    const n = new Vector3();
    for (const s of [-1, 1]) {
      const grid = zs.map((z, j) =>
        ts.map((t, i) => {
          const zz = z + (j === 0 ? [1, -1.5, 1.5, -1, 0][i] : 0);
          const p = skull(zz, s * t, new Vector3());
          outward(skullCoat, Math.min(zz, 30), s * clamp(t, 0.03, 0.97), n);
          const lift = j === 0 ? -0.4 : j === zs.length - 1 ? 0.05 : [0.7, 0.3, 0.8, 0.3, 0.3][i];
          return p.addScaledVector(n, lift);
        }),
      );
      for (let i = 0; i < ts.length - 1; i++) {
        outward(skullCoat, 21, s * (ts[i] + 0.1), n);
        const tone = [1.15, 1, 0.85, 1][i];
        h.facet([grid.map((g) => g[i]), grid.map((g) => g[i + 1])], n.clone(), (d, u, v) => {
          const z = zs[Math.round(u * (zs.length - 1))],
            t = mix(ts[i], ts[i + 1], v);
          d.kind = SLATE;
          const worn = clamp(
            ease(29.5, 31.5, z) * 0.6 + (i === 3 ? v * 0.3 : 0) + (i === 0 ? (1 - v) * 0.15 : 0),
          );
          d.c
            .copy(beak)
            .multiplyScalar(tone * 1.2)
            .lerp(beakTip, worn * 0.2);
          d.wear = worn;
          d.open = mix(0.7, 1, ease(15, 19, z));
          d.uv(t * 16 + s * 20, z);
        });
      }
    }
  }

  // Roof of the mouth.
  h.sheet(
    10,
    20,
    (u, v, d) => {
      const s = mix(-12, 30, v);
      skull(s, 1, tmp);
      const k = u * 2 - 1;
      const vault = (1 - k * k) * (1 - ease(22, 29, s));
      d.set(
        tmp.x * k * 0.98,
        tmp.y + 0.3 + 4.5 * vault * (0.6 + 0.4 * (1 - ease(10, 22, s))),
        tmp.z,
      );
      d.kind = WET;
      d.c.copy(maw).lerp(throat, ease(14, -6, s) * 0.8 + 0.2 * vault);
      d.open = mix(1, 0.4, ease(16, -6, s));
      d.uv(k * 10, s);
    },
    (_p, o) => o.set(0, -1, -0.3),
  );

  // Broken teeth behind the hook: z, length, girth, broken.
  const upperTeeth = [
    [7, 3, 1.1, 1],
    [10.5, 4, 1.3, 0],
    [14, 5, 1.5, 1],
    [17.5, 5.2, 1.5, 0],
    [21.5, 7.6, 1.9, 0],
    [25, 4.6, 1.4, 1],
  ];
  for (const s of [-1, 1])
    for (const [i, [z, len, g, br]] of upperTeeth.entries()) {
      skull(z + (rand() - 0.5) * 1.2, s, tmp);
      const at = V(tmp.x - s * Math.min(2.2, Math.abs(tmp.x) * 0.3), tmp.y + 1.2, tmp.z - 1);
      const b = s < 0 ? [0, 1, 0, 0, 1, 0][i] : br;
      tooth(
        h,
        at,
        V(s * 0.05, -1, 0.1).normalize(),
        V(0, 0, -1),
        len * (0.95 + rand() * 0.3),
        g * 0.82,
        b,
        rand,
      );
    }

  for (const s of [-1, 1]) {
    // The brow: one heavy ridge that scowls down toward the beak and juts out over the eye.
    const M = (x: number, y: number, z: number) => V(s * x, y, z);
    const P = (l: number[][]) => l.map(([x, ...q]) => [s * x, ...q]);
    ridge(
      h,
      P([
        [6, 7.4, 19, 1, 0.8],
        [9.2, 8.6, 15.5, 2.6, 2.2],
        [12, 10, 11.5, 3.3, 2.8],
        [13.4, 11, 7, 3.4, 2.8],
        [14.2, 11.8, 2, 2.4, 2],
        [15, 12.6, -3, 0.1, 0.1],
      ]),
      M(1, 0, 0.3),
      M(0.2, 1, 0),
      { seed: 3 + s, wear: 0.9 },
    );
    ridge(
      h,
      P([
        [12.6, 10.4, 6, 2.6, 2],
        [13.8, 10.8, 0, 3, 2.4],
        [14.4, 11.2, -6, 2, 1.8],
        [15.2, 12, -12, 0.1, 0.1],
      ]),
      M(1, 0, 0),
      M(0.3, 1, 0),
      { seed: 5 + s, wear: 0.9 },
    );
    const plate = (o: Vector3, dir: Vector3, up: Vector3, q: Slab) =>
      slab(h, bedAt(o, dir, up, 0.02), { skew: 0, ...q });
    plate(M(5, 10.8, 13), M(0.22, 0.1, -1), M(0.3, 1, 0), {
      len: 15,
      wide: 4.6,
      thick: 2.2,
      lift: 1.4,
      keel: 1.6,
      point: 0.9,
      seed: 17 + s,
      wear: 0.8,
      root: 0.4,
    });
    plate(M(8, 11.4, 4), M(0.25, 0.08, -1), M(0.4, 1, 0), {
      len: 15,
      wide: 5,
      thick: 2.2,
      lift: 1.8,
      keel: 1.6,
      point: 0.95,
      seed: 23 + s,
      wear: 0.8,
      root: 0.5,
    });
    // Cheek guard.
    ridge(
      h,
      P([
        [10.8, 2, 14.5, 0.8, 0.8],
        [13.4, 2.2, 10, 1.6, 1.8],
        [14.3, 2, 5, 1.6, 2.3],
        [15.2, 1.4, -1, 0.1, 0.1],
      ]),
      M(1, 0, 0),
      M(0, 1, 0),
      { seed: 7 + s, wear: 0.8 },
    );
    ridge(
      h,
      P([
        [14.4, 1.6, 4, 1.4, 1.8],
        [14.4, 1.4, -2, 1.6, 2.5],
        [15, 0.8, -8, 1.2, 1.6],
        [15.2, -0.4, -13, 0.1, 0.1],
      ]),
      M(1, 0, 0),
      M(0, 1, 0),
      { seed: 9 + s, wear: 0.8 },
    );
    plate(M(13.6, 6.4, 4), M(0.04, 0.05, -1), M(1, 0.3, 0), {
      len: 13,
      wide: 3.2,
      thick: 2,
      lift: 1.8,
      keel: 1.2,
      point: 0.95,
      seed: 27 + s,
      wear: 0.8,
    });

    // The eye, deep under the brow.
    skull(EYE_Z, s * EYE_T, tmp);
    const fwd = V(s * 0.6, -0.08, 0.8).normalize();
    const ctr = tmp.clone().addScaledVector(fwd, 0.8);
    const ax = new Vector3().crossVectors(V(0, 1, 0), fwd).normalize();
    const ay = new Vector3().crossVectors(fwd, ax);
    ax.applyAxisAngle(fwd, s * 0.38);
    ay.applyAxisAngle(fwd, s * 0.38);
    const at = (d: Dot, x: number, y: number, o: number) =>
      d.p.copy(ctr).addScaledVector(ax, x).addScaledVector(ay, y).addScaledVector(fwd, o);
    const lid = (a: number) => {
      const l = Math.sin(a);
      return l * (0.5 + 0.5 * Math.abs(l)) * (l > 0 ? 0.6 : 1);
    };
    h.sheet(
      16,
      5,
      (u, v, d) => {
        const a = u * tau;
        at(d, 1.6 * v * Math.cos(a), 0.75 * v * lid(a), 0.35 * (1 - v * v));
        d.kind = EYE;
        d.uv(1.6 * v * Math.cos(a) * 1.15, 0.75 * v * lid(a) * 1.15);
        d.tint("#a08a58");
      },
      (_p, o) => o.copy(fwd),
      true,
    );
    h.sheet(
      16,
      3,
      (u, v, d, _i, j) => {
        const a = u * tau;
        const k = [0.95, 1.15, 1.5, 1.9][j];
        at(
          d,
          1.6 * k * Math.cos(a),
          0.75 * (lid(a) * k + Math.sin(a) * v * 2.2),
          [0.2, 0.55, 0.3, -2.2][j],
        );
        d.tint(tones.dark, 1.6);
        d.open = 0.25 + v * 0.3;
        d.uv(u * 8, v * 2);
      },
      (_p, o) => o.copy(fwd),
      true,
    );
  }
  // Slabs down the middle of the crown.
  for (let i = 0; i < 3; i++)
    slab(h, bedOn(skullCoat, 20 - i * 10, 0, 10 - i * 10, 0, 20, 0.6), {
      len: 14,
      wide: 3 + i * 1.3,
      thick: 1.8 + i * 0.3,
      lift: 1 + i * 0.4,
      skew: 0,
      keel: 1.6,
      point: 0.8,
      seed: 31 + i,
      wear: 0.8,
      root: 0.4,
    });

  // The throat and the cheeks: wet flesh stretched between the jaws.
  h.bind = (p, o) => {
    o[0] = B.jaw;
    o[1] = B.head;
    o[2] = 1 - ease(-3.5, 0.5, p.y);
  };
  h.sheet(
    36,
    8,
    (u, v, d) => {
      // Around the back of the mouth from one corner to the other.
      const a = (u - 0.5) * Math.PI;
      const c = Math.cos(a),
        sn = Math.sin(a);
      const deep = Math.sin(Math.PI * v);
      const fold = 0.8 * Math.sin(u * 40);
      const z = 7 - 9 * c ** 0.8 - 3 * deep + fold * deep;
      const x = sn * (12 - 2 * deep - fold * 0.5);
      const y = mix(-4.5, 1.5, v) - 1.5 * (1 - c);
      d.set(x, y + (v - 0.5) * 3 * c, z);
      d.kind = WET;
      d.c.copy(maw).lerp(throat, ease(0.2, 0.9, c) * (0.5 + 0.5 * deep));
      d.open = mix(0.8, 0.3, c * deep) * (0.8 + 0.2 * fold);
      d.uv(u * 30, v * 10);
    },
    (p, o) => o.set(-p.x, 0, 10 - p.z),
  );

  h.on(B.jaw);
  const jawPaint = (a: number, v: number, d: Dot) => {
    const t = Math.abs(a),
      s = mix(-14, 29, v);
    jaw(s, a, d.p);
    const n = noise(Math.abs(d.p.x) * 0.25 + 4, d.p.y * 0.25, d.p.z * 0.2);
    const hard = ease(8, 16, s + 4 * n + (0.5 - t) * 7);
    d.kind = mix(HIDE, HORN, hard);
    d.c
      .copy(tones.hide)
      .lerp(tones.belly, 0.6 * (1 - ease(0.2, 0.7, t)))
      .lerp(beak, hard)
      .multiplyScalar(1 + 0.1 * n);
    const worn = clamp(
      ease(24, 29, s) * 0.6 + ease(0.9, 1, t) * hard * 0.4 + bump(t - 0.4, 0.05) * hard * 0.3,
    );
    d.c.lerp(beakTip, worn * 0.55);
    d.wear = worn * 0.7;
    d.open =
      mix(0.5, 1, ease(-14, -7, s)) *
      (1 - 0.45 * bump(t - 0.8, 0.07) * ease(-6, 4, s)) *
      (1 - 0.3 * ease(0.93, 1, t));
    d.uv(t * 20 + (a < 0 ? 30 : 0), s);
  };
  h.strips([-1, -0.6, -0.4, 0, 0.4, 0.6, 1], [6, 4, 6, 6, 4, 6], 32, jawPaint, (p, o) =>
    o.set(p.x, p.y + 3, (p.z - 8) * 0.4),
  );
  h.sheet(
    10,
    16,
    (u, v, d) => {
      const s = mix(-12, 28.5, v);
      jaw(s, 1, tmp);
      const k = u * 2 - 1;
      d.set(tmp.x * k * 0.98, tmp.y - 0.3 - 3.6 * (1 - k * k) * (1 - ease(20, 27, s)), tmp.z);
      d.kind = WET;
      d.c.copy(maw).lerp(throat, ease(12, -8, s) * 0.8);
      d.open = mix(1, 0.4, ease(14, -8, s));
      d.uv(k * 10, s);
    },
    (_p, o) => o.set(0, 1, 0.2),
  );
  // Tongue.
  h.tube(
    [
      [0, -6.5, -8, 5],
      [0, -5.6, 0, 5],
      [0, -4.6, 8, 4.2],
      [0, -4, 14, 3],
      [0, -3.8, 18, 0.6],
    ],
    12,
    10,
    (d, t) => {
      d.kind = WET;
      d.c.copy(throat).lerp(rgb("#32191b"), ease(0.1, 0.6, t));
      d.open = mix(0.4, 0.8, t);
    },
    (_t, a) => 0.35 + 0.8 * Math.abs(Math.sin(a)) - 0.1 * bump(a, 0.25),
  );
  for (const s of [-1, 1]) {
    const lowerTeeth = [
      [9, 3, 1.1, 0],
      [12.5, 3.8, 1.3, 1],
      [16, 4.6, 1.4, 0],
      [19.5, 4.4, 1.4, 1],
      [23.5, 6.6, 1.8, 0],
    ];
    for (const [i, [z, len, g, br]] of lowerTeeth.entries()) {
      jaw(z + (rand() - 0.5) * 1.2, s, tmp);
      const at = V(tmp.x - s * Math.min(2.4, Math.abs(tmp.x) * 0.32), tmp.y - 1.2, tmp.z - 1);
      const b = s < 0 ? [1, 0, 0, 0, 0][i] : br;
      tooth(
        h,
        at,
        V(s * 0.02, 1, 0.1).normalize(),
        V(0, 0, -1),
        len * (0.95 + rand() * 0.3),
        g * 0.82,
        b,
        rand,
      );
    }
    // Ridges along the lower edge of the jaw, rooted in it.
    const along = (l: number[][]) =>
      l.map(([z, t, off, w, hh]) => {
        jaw(z, t, tmp);
        return [tmp.x + off, tmp.y, tmp.z, w, hh];
      });
    for (const [i, l] of [
      along([
        [22, 0.58, -0.8, 0.8, 1],
        [17, 0.58, -0.3, 1.3, 2.4],
        [11, 0.58, -0.2, 1.4, 2.6],
        [5, 0.55, 0.8, 0.1, 0.1],
      ]),
      along([
        [11, 0.5, -0.6, 1.2, 1.8],
        [4, 0.5, -0.1, 1.6, 2.8],
        [-4, 0.5, 0.2, 1.6, 2.8],
        [-12, 0.5, 1.8, 0.1, 0.1],
      ]),
    ].entries())
      ridge(
        h,
        l.map(([x, ...q]) => [s * x, ...q]),
        V(s, 0, 0),
        V(0, 1, 0),
        { seed: 11 + s + i * 3, wear: 0.8 },
      );
    slab(h, bedOn(jawCoat, 12, s * 0.66, 0, s * 0.64, 20, 0.7), {
      len: 14,
      wide: 3,
      thick: 1.8,
      lift: 1.4,
      keel: 1,
      point: 0.9,
      seed: 45 + s,
      wear: 0.7,
      skew: 0,
      root: 0.4,
    });
  }
  // Kelp and a torn rope hang from the jaw.
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1;
    const z = mix(-2, 20, rand());
    jaw(z, s * 0.5, tmp);
    const L = 5 + rand() * 6;
    const x = tmp.x,
      y = tmp.y + 1.5,
      zz = tmp.z;
    strand(
      h,
      [
        [x * 0.95, y + 1, zz],
        [x * 1.08, y - 1.5, zz - 0.5],
        [x * 1.1 + s * rand(), y - L * 0.6, zz - 2 - rand() * 2],
        [x * 1.05, y - L, zz - 4 - rand() * 3],
      ],
      0.7 + rand() * 0.6,
      rand,
    );
  }
  jaw(6, 0.9, tmp);
  strand(
    h,
    [
      [tmp.x * 0.75, tmp.y - 1.5, tmp.z],
      [tmp.x + 1, tmp.y + 0.4, tmp.z],
      [tmp.x + 2.6, tmp.y - 2.5, tmp.z - 0.5],
      [tmp.x + 3, tmp.y - 6, tmp.z + 0.5],
      [tmp.x + 2.6, tmp.y - 9.5, tmp.z - 1],
      [tmp.x + 2.2, tmp.y - 12, tmp.z - 3.5],
    ],
    0.55,
    rand,
    true,
  );
  // Keep spurs and slabs near the box of the head.
  for (let k = first; k < h.count; k++) {
    if (h.surf[k * 4] === WEED || h.surf[k * 4] === WOOD) continue;
    const x = h.pos[k * 3],
      y = h.pos[k * 3 + 1];
    h.pos[k * 3] = Math.sign(x) * softly(Math.abs(x), 14.5);
    h.pos[k * 3 + 1] = Math.sign(y) * softly(Math.abs(y), 12);
  }
  h.move(first, rest[B.head]);
}
