import { Group, type Material } from "three";
import { brass, bronze, glint, iron, part } from "../arms/forge";
import { type Sculpt, tau } from "../sculpt";
import { type Kind, kinds } from "./kinds";

const amber = "#ec9136";
const slate = "#1d3448";

// Hammered concentric rings on a red timber core. Local +Z faces the viewer.
function boss(s: Sculpt, kind: Kind, x: number, y: number, z: number, r: number, height: number) {
  const profile: [number, number, string][] = [
    [0, -0.6, iron],
    [0.93, -0.35, kind.face],
    [1, 0, bronze],
    [0.96, 0.21, amber],
    [0.86, 0.28, glint],
    [0.8, 0.24, kind.face],
    [0.63, 0.32, kind.crest],
    [0.6, 0.41, amber],
    [0.49, 0.46, glint],
    [0.44, 0.45, kind.face],
    [0, 0.49, kind.crest],
  ];
  s.grid(16, profile.length - 1, (u, _v, _i, j) => {
    const [radius, d, c] = profile[j];
    return [
      [x + r * radius * Math.cos(u * tau), y + height * radius * Math.sin(u * tau), z + d * r],
      c,
    ];
  });
}

// Chisel a crooked crown out of a broad root, leaving flat broken planes.
function crystal(
  s: Sculpt,
  kind: Kind,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  s.grid(5, 3, (u, _v, i, j) => {
    const r = [0.74, 1, 0.69, 0][j];
    return [
      [
        x + w * (r * Math.cos(tau * u) + [0, 0.05, 0.22, 0.69][j]),
        y + h * [0, 0.36, 0.63 + 0.12 * ((i % 5) % 2), 1][j],
        z + d * r * Math.sin(tau * u),
      ],
      ["#645f68", "#afa5a0", kind.crest, "#fffdf9"][j],
      i === 2 ? 0.78 : 1.13,
    ];
  });
}

function shoulder(s: Sculpt, kind: Kind, level: number) {
  const trim = level > 2 ? glint : brass;
  if (kind.id === "timber") {
    // A single shallow cap. Its axis points up, out and slightly back.
    const rings: [number, number, string][] = [
      [0, -0.055, kind.face],
      [0.114, -0.049, kind.face],
      [0.167, -0.018, bronze],
      [0.17, 0, amber],
      [0.16, 0.014, trim],
      [0.149, 0.019, kind.face],
      [0.112, 0.054, kind.crest],
      [0.105, 0.064, amber],
      [0.091, 0.07, trim],
      [0.077, 0.073, kind.face],
      [0, 0.089, kind.crest],
    ];
    s.grid(20, rings.length - 1, (u, _v, _i, j) => {
      const [r, d, c] = rings[j];
      const along = r * Math.cos(u * tau),
        across = r * Math.sin(u * tau);
      const outward = along * 0.72 + d * 0.694;
      return [
        [
          0.059 + 0.84 * outward - 0.543 * across,
          0.07 - 0.694 * along + 0.72 * d,
          0.024 + 0.543 * outward + 0.84 * across,
        ],
        c,
      ];
    });
    return;
  }
  if (kind.id === "reed") {
    // Each lower lip curls down around the sleeve, under the preceding plate.
    for (let n = 0; n < 3; n++) {
      s.grid(12, 7, (u, _v, _i, j) => {
        const angle = (u - 0.5) * Math.PI * 1.17;
        const t = [0, 0.19, 0.41, 0.61, 0.8, 0.93, 1, 1][j];
        const radius = (0.083 + 0.083 * Math.sin(t * 1.9)) * (j === 7 ? 0.74 : 1);
        const tip = Math.cos(angle);
        const x = -0.053 + t * (0.211 + 0.023 * tip - 0.009 * n);
        const y =
          0.088 - 0.05 * n + 0.065 * Math.sin(t * 2.7) - 0.084 * t ** 3 + 0.048 * tip * t ** 4;
        const rim = Math.min(u, 1 - u);
        return [
          [x, y + radius * 0.53 * tip, radius * Math.sin(angle)],
          j === 7 ? bronze : j === 6 || rim < 0.04 ? trim : rim < 0.11 ? kind.face : kind.crest,
          1.08 - 0.09 * n,
        ];
      });
    }
    return;
  }
  s.grid(10, 6, (u, _v, _i, j) => {
    const t = [0, 0.065, 0.13, 0.69, 0.88, 0.96, 1][j];
    const a = u * (Math.PI + 1.6) - 0.8;
    const r = [0.105, 0.13, 0.139, 0.166, 0.175, 0.18, 0.148][j];
    return [
      [-0.052 + t * 0.25, 0.055 - 0.111 * t * t + r * 0.59 * Math.sin(a), r * Math.cos(a)],
      [bronze, trim, slate, kind.face, slate, trim, bronze][j],
    ];
  });
  for (const [x, y, z, w, h, d] of [
    [0.014, 0.078, 0.018, 0.068, 0.165, 0.099],
    [0.096, 0.036, 0.055, 0.084, 0.162, 0.109],
    [0.169, -0.025, 0.012, 0.056, 0.129, 0.124],
  ]) {
    crystal(s, kind, x, y, z, w, h, d);
  }
  for (const x of [0.026, 0.113, 0.171])
    s.oval(amber, [x, 0.04 - 0.085 * (x / 0.18) ** 2, 0.14 + 0.14 * x], 0.019, 0.02, 0.018);
}

// The two lower pieces follow the existing limb's unit length along +Y.
function wrap(s: Sculpt, kind: Kind, level: number, shin: boolean) {
  const start = shin ? 0.11 : 0.32,
    end = shin ? 0.85 : 0.94;
  const r = shin ? 0.119 : 0.109;
  const bands = kind.id === "reed" ? 3 : 1;
  for (let band = 0; band < bands; band++) {
    s.grid(12, 7, (u, _v, _i, j) => {
      const t = [0, 0, 0.065, 0.135, 0.63, 0.89, 0.97, 1][j];
      const f = (t + band) / bands;
      const angle = tau * u;
      const radius = r * (1 - 0.28 * f) * [0.84, 1, 1.035, 1, 1, 0.98, 1, 0.84][j];
      const sweep = bands > 1 ? 0.079 * Math.sin(angle + 0.56) : 0.023 * Math.cos(angle);
      const mid = bands > 1 ? kind.crest : kind.id === "salt" ? slate : kind.face;
      return [
        [radius * Math.sin(angle), start + f * (end - start) + sweep, radius * Math.cos(angle)],
        [iron, brass, level > 2 ? glint : brass, kind.face, mid, mid, amber, bronze][j],
      ];
    });
  }
  if (kind.id === "timber")
    boss(s, kind, 0.024, start + 0.185, r * 0.87, r * 0.68, shin ? 0.205 : 0.234);
  if (kind.id === "salt") {
    crystal(s, kind, 0.065, start + 0.41, r * 0.72, 0.058, -0.52, 0.052);
    crystal(s, kind, -0.009, start + 0.32, r, 0.042, -0.335, 0.042);
  }
}

function forge(kind: Kind) {
  const shapes = {
    shoulder: part((s, l) => shoulder(s, kind, l)),
    forearm: part((s, l) => wrap(s, kind, l, false)),
    shin: part((s, l) => wrap(s, kind, l, true)),
  };
  return (level: number, material?: Material) => {
    function side(hand: "left" | "right") {
      function mount(region: keyof typeof shapes) {
        const root = new Group();
        root.name = `${hand}-${region}`;
        const mesh = shapes[region](level, material);
        if (hand === "left") mesh.scale.x = -1;
        root.add(mesh);
        return root;
      }
      // At full arm lift slide the shoulder 0.131 m toward the back (+Z here) and tilt +0.39 rad around X.
      return { shoulder: mount("shoulder"), forearm: mount("forearm"), shin: mount("shin") };
    }
    return { left: side("left"), right: side("right") };
  };
}

const sets = new Map(kinds.map((kind) => [kind.id, forge(kind)]));
export function coat(id: Kind["id"], level: number, material?: Material) {
  return sets.get(id)!(level, material);
}
