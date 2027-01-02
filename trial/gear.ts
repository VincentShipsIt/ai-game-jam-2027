import { DoubleSide, MeshStandardMaterial, type Object3D, type Quaternion, Vector3 } from "three";
import { noOutline } from "../src/render/look/outfit";
import { Sculpt, tau } from "../src/render/look/sculpt";

const bronze = "#bb894a",
  green = "#396761",
  steel = "#b1c6de";
const metal = noOutline(
  new MeshStandardMaterial({
    vertexColors: true,
    side: DoubleSide,
    flatShading: true,
    roughness: 0.43,
    metalness: 0.16,
  }),
);
// Blade lies along +Y. A hollow grind and a narrow spine meet at the tip.
function weapon(heavy: boolean) {
  const s = new Sculpt();
  const end = heavy ? 0.42 : 0.123;
  s.loft(
    "#37282a",
    [
      [-0.154, 0.025, 0.025],
      [end, 0.025, 0.025],
    ],
    9,
  );
  for (let y = -0.148; y < end - 0.008; y += 0.03)
    s.loft(
      "#a37344",
      [
        [y, 0.029, 0.029],
        [y + 0.011, 0.03, 0.03],
      ],
      8,
    );
  for (const y of [-0.151, end - 0.025, end])
    s.loft(
      bronze,
      [
        [y - 0.014, 0.032, 0.032],
        [y, 0.037, 0.037],
        [y + 0.014, 0.032, 0.032],
      ],
      8,
    );
  const width = heavy ? 0.143 : 0.052;
  if (heavy)
    s.sweep(
      bronze,
      [
        [-width * 1.36, end - 0.043, 0, 0.01],
        [-width, end + 0.008, 0, 0.023],
        [0, end + 0.024, 0, 0.041],
        [width, end + 0.008, 0, 0.023],
        [width * 1.36, end - 0.044, 0, 0.01],
      ],
      7,
    );
  else
    s.loft(green, [
      [end, 0.038, 0.038],
      [end + 0.047, 0.037, 0.037],
    ]);
  for (const side of [-1, 1])
    s.grid(4, 16, (u, t, i) => {
      const r = width * (heavy ? (1 - 0.18 * t) * Math.min(1, 5 * (1 - t)) : 1 - t ** 2);
      const curve = heavy ? 0.085 * t * t : 0.158 * t * t * t;
      return [
        [
          curve + r * (2 * u - 1),
          end + 0.039 + (heavy ? 0.98 : 0.78) * t,
          side * (i === 0 || i === 4 ? 0 : i === 2 ? 0.018 : 0.009) * (1 - t ** 4),
        ],
        (heavy
          ? [steel, "#f1f8ff", green, green, bronze]
          : ["#fffefa", "#d6e0e8", steel, "#7f92ab", "#475361"])[i],
      ];
    });
  if (heavy)
    for (let i = 1; i < 6; i++) s.oval(bronze, [0.062, end + 0.143 * i, 0], 0.017, 0.017, 0.024, 6);
  return s.mesh(metal);
}
const knife = weapon(false),
  cleaver = weapon(true);
const belt = new Sculpt();
const coil = "#ce9455";
for (const [r, z, c, w] of [
  [0.139, -0.19, bronze, 0.013],
  [0.122, -0.2, green, 0.014],
  [0.099, -0.209, coil, 0.012],
  [0.074, -0.21, coil, 0.011],
  [0.051, -0.213, coil, 0.011],
  [0.134, -0.221, bronze, 0.008],
] as const) {
  belt.sweep(
    c,
    Array.from({ length: 25 }, (_, i) => [
      r * Math.cos((tau * i) / 24),
      r * Math.sin((tau * i) / 24),
      z,
      w,
    ]),
    6,
  );
}
belt.oval("#352c2a", [0, 0, -0.179], 0.141, 0.138, 0.027);
belt.oval(bronze, [0, 0, -0.235], 0.044, 0.044, 0.024);
belt.oval("#fac47b", [0, 0, -0.255], 0.024, 0.024, 0.014);
for (const a of [0, tau / 3, (2 * tau) / 3]) {
  belt.sweep(green, [
    [0, 0, -0.231, 0.04],
    [0.103 * Math.sin(a), 0.103 * Math.cos(a), -0.229, 0.017],
    [0.131 * Math.sin(a), 0.131 * Math.cos(a), -0.223, 0.024],
  ]);
}
belt.sweep(
  coil,
  Array.from({ length: 19 }, (_, i) => [
    -0.231 * Math.sin((i * Math.PI) / 18),
    0,
    -0.188 * Math.cos((i * Math.PI) / 18),
    0.011,
  ]),
);
belt.sweep(
  bronze,
  Array.from({ length: 15 }, (_, i) => [
    0,
    0.05 * Math.cos((tau * i) / 14),
    0.216 + 0.05 * Math.sin((tau * i) / 14),
    0.013,
  ]),
);
const winch = belt.mesh(metal);
const cord = new Sculpt();
cord.loft(
  "#835b32",
  [
    [0, 0.021, 0.021],
    [10, 0.021, 0.021],
  ],
  8,
);
const rope = cord.mesh(metal);
const up = new Vector3(0, 1, 0);
export class Gear {
  readonly right = knife.clone();
  readonly left = knife.clone();
  readonly heavy = cleaver.clone();
  readonly winch = winch.clone();
  readonly rope = rope.clone();
  constructor(scene: Object3D) {
    scene.add(this.right, this.left, this.heavy, this.winch, this.rope);
  }
  belt(center: Vector3, q: Quaternion, load: number, arc: number) {
    this.winch.position.copy(center);
    this.winch.quaternion.copy(q);
    this.rope.visible = load > 0.01;
    this.rope.position.copy(this.winch.localToWorld(new Vector3(0, 0, 0.216)));
    this.rope.quaternion.setFromUnitVectors(
      up,
      new Vector3(-0.2 - 0.17 * arc, 1, 0.65 + arc * 0.31).normalize(),
    );
    this.rope.scale.y = load;
  }
  show(t: number) {
    this.heavy.visible = t > 17.43 && t < 19.86;
    this.left.visible = this.right.visible = !this.heavy.visible && (t < 19.86 || t > 21.13);
  }
}
