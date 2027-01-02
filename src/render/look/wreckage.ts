import { Vector3 } from "three";
import { random } from "../../sim/boxes";
import { T } from "../../sim/tuning";
import type { Strand } from "./keelpicker-hang";
import {
  clamp,
  type Dot,
  ease,
  Hide,
  mix,
  noise,
  SHELL,
  SLATE,
  sq,
  tau,
  withShadow,
} from "./keelpicker-mesh";
import { bedAt, layer, tones } from "./keelpicker-scute";
import { barnacles, timber, woods } from "./keelpicker-timber";

const R = T.keelpicker.radius;
const MID = R - 8.5;

const P = (x: number, r: number, a: number) => [x, r * Math.cos(a), r * Math.sin(a)];
const V = (x: number, r: number, a: number) => new Vector3(x, r * Math.cos(a), r * Math.sin(a));
const radial = (a: number) => new Vector3(0, Math.cos(a), Math.sin(a));
const tangent = (a: number) => new Vector3(0, -Math.sin(a), Math.cos(a));

/** How far an angle is from the nearest plate, in metres along the rim. */
const fromPlate = (a: number) => {
  const q = Math.PI / 2;
  const m = ((a % q) + q) % q;
  return Math.min(m, q - m) * MID;
};

/** The wheel of wreckage, held together by the animal's own horn and shell. */
export function wreckage(strands: Strand[] = [], holder = 0) {
  const h = new Hide();
  let tuft = 0;
  const weed = (at: Vector3, out: Vector3, len: number, count: number) => {
    for (let i = 0; i < count; i++) {
      tuft++;
      const L = len * (0.5 + rand() * 0.7),
        off = (rand() - 0.5) * 3,
        wide = 0.45 + rand() * 0.5;
      strands.push({
        on: holder,
        at: at.clone().add(new Vector3(0, off, off * 0.7)),
        out: out.clone(),
        len: L,
        wide,
        seed: 100 + tuft,
      });
    }
  };
  const rand = random(1534);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const pick = <E>(l: E[]) => l[Math.floor(rand() * l.length)];
  const wood = () => (rand() < 0.72 ? pick(woods.grey) : pick(woods.brown));
  const tarry = () => (rand() < 0.3 ? rr(0.5, 0.8) : rr(0, 0.3));

  // The packed, tarred heart of the wheel.
  h.sheet(
    14,
    96,
    (u, v, d) => {
      const a = v * tau,
        b = u * tau;
      const lump = noise(Math.cos(a) * 5 + Math.cos(b), Math.sin(a) * 5, Math.sin(b) * 1.5);
      const x = sq(Math.sin(b), 0.5) * (10.6 + lump);
      const r = MID + 0.3 + sq(Math.cos(b), 0.5) * (6.9 + lump * 0.6);
      d.p.set(x, r * Math.cos(a), r * Math.sin(a));
      d.kind = 3;
      d.tint("#57504a");
      d.wear = 0.45;
      d.open = 0.6;
      d.uv(u * 60, v * 230);
    },
    (p, o) => {
      const r = Math.hypot(p.y, p.z);
      return o.set(p.x, (p.y / r) * (r - MID), (p.z / r) * (r - MID));
    },
    true,
  );

  // ---- The running surface: strakes and beams rolled flat in overlapping drifts.
  for (let c = 0; c < 84; c++) {
    const a = (c / 84) * tau + rr(-0.05, 0.05);
    const x = ((c * 0.618) % 1) * 22 - 11;
    const dir = rand() < 0.75 ? rr(-0.45, 0.45) : rr(-1.1, 1.1);
    const count = 1 + Math.floor(rand() * 3);
    const col = wood(),
      tar = tarry();
    const layer = rr(-0.5, 0.35);
    for (let k = 0; k < count; k++) {
      const w = rr(1.3, 2.4),
        t = rr(0.5, 0.85);
      const len = rr(9, 22) * (1 - 0.4 * Math.abs(Math.sin(dir)));
      const off = (k - (count - 1) / 2) * w * 2.05;
      const sh = rr(-3, 3);
      const r = R - 0.8 - t + layer + rr(-0.15, 0.15);
      const cd = Math.cos(dir),
        sd = Math.sin(dir);
      const pts = [-0.5, 0, 0.5].map((q) => {
        const s = q * len + sh;
        return P(clamp(x + s * sd + off * cd, -12.3, 12.3), r, a + (s * cd - off * sd) / R);
      });
      timber(h, {
        pts,
        w,
        t,
        up: radial(a),
        color: rand() < 0.6 ? col : wood(),
        rand,
        tar,
        steps: 2,
        ends: [rr(0.5, 2.5), rr(0.5, 3)],
        twist: rr(-0.15, 0.15),
        buried: true,
      });
    }
  }
  // Odd pieces pressed in across the strakes.
  for (let i = 0; i < 18; i++) {
    const b = rand() * tau;
    const x0 = rr(-12.5, -2),
      x1 = Math.min(12.5, x0 + rr(9, 22));
    const tilt = rr(-9, 9) / R;
    const round = rand() < 0.35;
    const t = round ? rr(1, 1.4) : rr(0.5, 0.9);
    const r = R - 0.5 - t;
    timber(h, {
      pts: [P(x0, r - 0.5, b), P((x0 + x1) / 2, r, b + tilt / 2), P(x1, r - 0.4, b + tilt)],
      w: round ? t : rr(1.2, 2),
      t,
      up: radial(b),
      color: wood(),
      rand,
      round,
      tar: tarry(),
      steps: 2,
    });
  }
  // Inner face.
  for (let i = 0; i < 44; i++) {
    const b = rand() * tau,
      x = (rand() < 0.5 ? -1 : 1) * rr(5, 11),
      len = rr(8, 18),
      skew = rr(-0.5, 0.5);
    const r = R - 15.6 + rr(-0.4, 0.6);
    const pts = [0, 0.5, 1].map((k) => {
      const s = (k - 0.5) * len;
      return P(clamp(x + Math.sin(skew) * s, -12, 12), r, b + (Math.cos(skew) * s) / r);
    });
    timber(h, {
      pts,
      w: rr(1.4, 2.2),
      t: 0.5,
      up: radial(b).negate(),
      color: wood(),
      rand,
      tar: 0.45,
      steps: 2,
      open: 0.75,
      buried: true,
    });
  }

  for (const side of [-1, 1]) {
    const out = new Vector3(side, 0, 0);
    // Keep timber under the plates a little deeper.
    const depth = (a: number, x: number) =>
      side * mix(Math.min(x, 11.2), x, ease(9, 14, fromPlate(a)));

    // ---- Loose planking over the flanks, in drifts that share a rough direction.
    for (let c = 0; c < 30; c++) {
      const a0 = ((c + rand()) / 30) * tau,
        r0 = rr(R - 13.5, R - 3.5);
      const dir = rr(-1.2, 1.2);
      const layer = rr(10.9, 12.2);
      const col = wood(),
        tar = tarry();
      const count = 1 + Math.floor(rand() * 3.5);
      for (let k = 0; k < count; k++) {
        const w = rr(1.2, 2.2);
        const off = (k - count / 2) * w * 2.1;
        const len = rr(8, 20);
        const dd = dir + rr(-0.12, 0.12);
        const ca = Math.cos(dd),
          sa = Math.sin(dd);
        const shift = rr(-3, 3);
        const pt = (s: number, lift = 0) => {
          const along = s * ca - off * sa,
            across = s * sa + off * ca;
          const r = clamp(r0 + across, R - 16, R - 0.8);
          const a = a0 + along / MID;
          return P(depth(a, layer + lift), r, a);
        };
        const lift = rr(-0.3, 0.9);
        timber(h, {
          pts: [pt(shift - len / 2), pt(shift, lift * 0.5), pt(shift + len / 2, lift)],
          w,
          t: rr(0.4, 0.65),
          up: out,
          color: rand() < 0.7 ? col : wood(),
          rand,
          tar,
          steps: 2,
          ends: [rr(0.3, 3), rr(0.3, 3)],
          twist: rr(-0.25, 0.25),
          buried: true,
        });
      }
    }

    // ---- Torn sections of hull: curved ribs that still carry some of their strakes.
    for (let c = 0; c < 4; c++) {
      const a0 = (c + 0.5) * (Math.PI / 2) + rr(-0.12, 0.12) + (side > 0 ? 0 : 0.1);
      const flip = rand() < 0.5 ? 1 : -1;
      const lean = rr(-0.5, 0.5);
      const ribs = 3 + Math.floor(rand() * 2);
      const span = rr(12, 16);
      const col = pick(woods.brown);
      // A point on the hull: s along the keel, b around the bilge.
      const hull = (s: number, b: number, lift = 0) => {
        const bend = b * 1.7;
        const across = flip * (Math.sin(bend) * 10 - 6);
        const bulge = (1 - Math.cos(bend)) * -3.2 + 1.6;
        // Ribs curve in the plane of the flank too.
        const al = (s + 7 * (1 - Math.cos(bend))) * Math.cos(lean) - across * Math.sin(lean),
          ac = s * Math.sin(lean) + across * Math.cos(lean);
        const r = clamp(MID + ac, R - 16.5, R + 0.5);
        return P(side * (11.2 + bulge * 0.8 + lift), r, a0 + al / MID);
      };
      for (let k = 0; k < ribs; k++) {
        const s = (k / (ribs - 1) - 0.5) * span + rr(-1.5, 1.5) - 3;
        const end = rr(0.55, 1.1),
          skew = rr(-3, 3);
        timber(h, {
          pts: [0, 0.25, 0.5, 0.75, 1].map((b) => hull(s + skew * b, b * end, 0.9)),
          w: 1.2,
          t: 1.1,
          up: out,
          color: col,
          rand,
          tar: 0.35,
          steps: 6,
          ends: [0.3, rr(1, 2.5)],
        });
      }
      for (let k = 0; k < 4; k++) {
        if (rand() < 0.3) continue;
        const b = 0.08 + k * 0.17 + rr(-0.03, 0.03);
        const s0 = -span / 2 - rr(0, 4),
          s1 = span / 2 + rr(-9, 3);
        timber(h, {
          pts: [hull(s0, b), hull((s0 + s1) / 2, b), hull(s1, b + rr(-0.03, 0.03), rr(0, 0.6))],
          w: 1.4,
          t: 0.4,
          up: out,
          color: k < 2 ? pick(woods.brown) : pick(woods.grey),
          rand,
          tar: k < 3 ? 0.75 : 0.2,
          steps: 2,
          ends: [rr(1, 3), rr(1, 3)],
        });
      }
      const [bx, by, bz] = hull(0, 0.2, 1.6);
      barnacles(h, new Vector3(bx, by, bz), out, 3.5, 14, rand);
    }

    // ---- Broken masts lie as long chords across the flank.
    for (let c = 0; c < 5; c++) {
      const a0 = (c / 5) * tau + rr(0, 0.8) + side;
      const half = rr(0.3, 0.48);
      const r0 = rr(R - 13, R - 4),
        r1 = rr(R - 13, R - 3);
      const A = V(side * 12.3, r0, a0 - half),
        Bp = V(side * 12.6, r1, a0 + half);
      const M = A.clone().lerp(Bp, 0.5);
      const mr = Math.hypot(M.y, M.z);
      if (mr < R - 14) M.multiply(new Vector3(1, (R - 14) / mr, (R - 14) / mr));
      const rad = rr(1.7, 2.3);
      const fix = (p: Vector3) => {
        const a = Math.atan2(p.z, p.y);
        p.x = depth(a, Math.abs(p.x));
        return p.toArray();
      };
      timber(h, {
        pts: [fix(A), fix(M), fix(Bp)],
        w: rad,
        t: rad,
        up: out,
        color: pick(rand() < 0.5 ? woods.grey : woods.brown),
        rand,
        round: true,
        taper: 0.7,
        tar: rr(0.1, 0.5),
        steps: 4,
        ends: [rr(0.2, 1), rr(2, 4)],
      });
      // A stump of a yard still hangs on some.
      if (rand() < 0.6) {
        const dir = tangent(a0).multiplyScalar(0.3).add(radial(a0)).normalize();
        const s0 = M.clone().addScaledVector(dir, -rr(3, 6)),
          s1 = M.clone().addScaledVector(dir, rr(4, 7));
        for (const p of [s0, s1]) {
          const r = Math.hypot(p.y, p.z),
            k = clamp(r, R - 17, R + 1) / r;
          p.y *= k;
          p.z *= k;
          p.x += side * 0.6;
        }
        timber(h, {
          pts: [fix(s0), fix(s1)],
          w: 0.8,
          t: 0.8,
          up: out,
          color: wood(),
          rand,
          round: true,
          taper: 0.7,
          steps: 1,
        });
      }
    }

    // ---- Pier posts, driven through at odd angles, their feet furred with weed.
    for (let c = 0; c < 9; c++) {
      const a = rand() * tau;
      const lean = rr(-0.25, 0.25);
      const rad = rr(1.5, 2.1);
      const inner = rr(R - 17, R - 14),
        outer = rr(R - 5, R);
      const xo = rr(11.5, 13);
      const A = V(depth(a, 10.5), inner, a),
        Bp = V(depth(a + lean, xo), outer, a + lean);
      if (rand() < 0.5) [A.x, Bp.x] = [depth(a, xo), depth(a + lean, 11)];
      timber(h, {
        pts: [A.toArray(), Bp.toArray()],
        w: rad,
        t: rad,
        up: out,
        color: pick(woods.grey),
        rand,
        round: true,
        tar: rr(0.3, 0.7),
        steps: 2,
        ends: [rr(0.2, 2), rr(0.5, 3)],
      });
      const foot = A.clone().lerp(Bp, 0.25);
      foot.x += side * rad;
      if (fromPlate(a) > 12) {
        barnacles(h, foot, out, 1.6, 7, rand);
        weed(foot, out, rr(5, 9), 4);
      }
    }

    // ---- Splintered ends that break the outline between the plates.
    for (let c = 0; c < 10; c++) {
      const a = rand() * tau;
      if (fromPlate(a) < 13) continue;
      const x = side * rr(7, 12.5);
      const back = rr(0.1, 0.25) * (rand() < 0.7 ? 1 : -1);
      timber(h, {
        pts: [P(x * 0.9, R - 6, a + back), P(x, R + rr(-0.5, 0.8), a)],
        w: rr(1, 1.7),
        t: rr(0.45, 0.9),
        up: out,
        color: wood(),
        rand,
        tar: tarry(),
        steps: 1,
        ends: [0.2, rr(1.5, 3)],
      });
    }
    // Weed caught along the flanks.
    for (let c = 0; c < 16; c++) {
      const a = rand() * tau;
      if (fromPlate(a) < 12) continue;
      const at = V(side * 12.8, rr(R - 15, R - 5), a);
      weed(at, out, rr(5, 10), 5);
    }
  }

  growth(h, rand);
  // Nothing reaches far past the boxes of the rim.
  for (let i = 0; i < h.pos.length; i += 3) {
    const y = h.pos[i + 1],
      z = h.pos[i + 2],
      r = Math.hypot(y, z);
    const soft = (v: number, lim: number) =>
      v > lim ? lim + 1.5 * (1 - Math.exp((lim - v) / 1.5)) : v;
    const r2 = r > R ? soft(r, R + 0.3) : R - soft(R - r, 17.5);
    h.pos[i + 1] = (y / r) * r2;
    h.pos[i + 2] = (z / r) * r2;
    h.pos[i] = Math.sign(h.pos[i]) * soft(Math.abs(h.pos[i]), 13.8);
  }

  const shade = new Hide();
  shade.sheet(
    8,
    48,
    (u, v, d) => {
      const b = u * tau,
        a = v * tau;
      const r = MID + sq(Math.cos(b), 0.5) * 7.4;
      d.p.set(sq(Math.sin(b), 0.5) * 11.5, r * Math.cos(a), r * Math.sin(a));
    },
    (p, o) => {
      const r = Math.hypot(p.y, p.z);
      return o.set(p.x, (p.y / r) * (r - MID), (p.z / r) * (r - MID));
    },
    true,
  );
  return withShadow(h, shade);
}

function hornPaint(d: Dot, t: number, a: number) {
  d.kind = SLATE;
  d.c.copy(tones.slate).multiplyScalar(0.9 + 0.2 * Math.sin(t * 7));
  d.c.lerp(tones.slateEdge, ease(0.6, 1, t) * 0.4);
  d.wear = ease(0.55, 1, t) * 0.7 + 0.35 * ease(0.8, 1, Math.cos(a));
  d.open = mix(0.45, 1, ease(0, 0.35, t)) * mix(0.6, 1, 0.5 + 0.5 * Math.cos(a));
}
/** Flat, keeled and notched, like a rib of horn. */
const blade = (t: number, b: number) =>
  (0.5 + 0.7 * Math.abs(Math.sin(b)) ** 1.2 + 0.3 * Math.max(0, Math.cos(b)) ** 10) *
  (1 + 0.1 * ((t * 9) % 1));

/** The animal grows through its wheel: a spine inside the rim and ribs of horn through the wood. */
function growth(h: Hide, rand: () => number) {
  const rr = (a: number, b: number) => a + (b - a) * rand();
  // Overlapping slabs line the inside of the rim.
  const knots = 26;
  for (let i = 0; i < knots; i++) {
    const a = ((i + rr(-0.2, 0.2)) / knots) * tau;
    const o = V(rr(-1.5, 1.5), R - 15.2, a);
    const dir = tangent(a).addScaledVector(new Vector3(1, 0, 0), rr(-0.25, 0.25));
    layer(h, bedAt(o, dir, radial(a).negate(), 0.02), {
      len: rr(11, 14),
      wide: rr(6, 8),
      thick: 2,
      lift: 1.6,
      keel: 1.4,
      point: rr(0.2, 0.5),
      seed: 900 + i,
      wear: 0.7,
    });
  }
  // Ribs of horn leave the spine, dive under the timber and come out again.
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const a = ((i + rr(-0.35, 0.35)) / 14) * tau;
    const sweep = rr(0.15, 0.4) * (rand() < 0.7 ? -1 : 1);
    const reach = rr(R - 8, R - 2);
    const girth = rr(2.2, 3);
    const under = fromPlate(a) < 13 || fromPlate(a + sweep) < 13 || fromPlate(a + sweep / 2) < 13;
    const X = (k: number) => side * (under ? Math.min(k, 10.6) : Math.min(k, 13.3));
    const dive = rand() < 0.5 ? 11.2 : 13.2;
    const pts = [
      [...P(side * 4, R - 15.8, a), girth * 1.1],
      [...P(X(10.5), R - 16.6, a + sweep * 0.1), girth * 1.1],
      [...P(X(13.2), R - 14.5, a + sweep * 0.3), girth],
      [...P(X(dive), mix(R - 14.5, reach, 0.5), a + sweep * 0.6), girth * 0.8],
      [...P(X(13.2), reach, a + sweep), girth * 0.5],
      [...P(X(12), reach + 1.5, a + sweep * 1.25), 0.1],
    ];
    const nrm = new Vector3(side, 0, 0);
    h.tube(pts, 8, 18, hornPaint, blade, nrm);
    const f = pts[2];
    h.tube(
      [
        [f[0] * 0.97, f[1], f[2], girth * 0.7],
        [...P(X(13.2), R - 12, a - sweep * 0.05), girth * 0.55],
        [...P(X(12.2), R - 9.5, a - sweep * 0.45), 0.1],
      ],
      6,
      8,
      (d, t, b) => hornPaint(d, 0.3 + t * 0.7, b),
      blade,
      nrm,
    );
  }
  // Crusts of shell spread over the wood between the plates.
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const a = (((i >> 1) % 4) + 0.5) * (Math.PI / 2) + rr(-0.3, 0.3);
    const r = rr(R - 14, R - 6);
    const size = rr(3, 5.5);
    const ph = rand() * 9;
    for (let l = 0; l < 2; l++) {
      const S = size * (1 - l * 0.4);
      h.sheet(
        14,
        4,
        (u, v, d, _k, j) => {
          const b = u * tau;
          const rad =
            S *
            [1, 1, 0.75, 0.4, 0][j] *
            (1 + 0.3 * noise(Math.cos(b) * 1.5 + ph, Math.sin(b) * 1.5, l));
          const lift = [-1.5, 0.3, 0.9, 1.4, 1.6][j] + l * 0.9;
          const q = r + Math.cos(b) * rad * 0.8 + l;
          const aa = a + (Math.sin(b) * rad * 1.3) / MID;
          d.p.set(side * (12 + lift * 0.8), q * Math.cos(aa), q * Math.sin(aa));
          d.kind = SHELL;
          d.tint("#3a4038", 0.8);
          d.wear = j === 1 ? 0.3 : 0;
          d.open = j === 0 ? 0.4 : 0.9;
          d.uv(u * S * 5, v * S);
        },
        (_p, o) => o.set(side, 0, 0),
        true,
      );
    }
  }
}
