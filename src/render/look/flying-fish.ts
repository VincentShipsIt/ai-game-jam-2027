import { Group } from "three";
import { paint, Sculpt, solid, tau } from "./sculpt";

const pearl = "#fff6da";
const gold = "#ffb644";
const deep = "#173653";
const blue = "#35899a";

export function fishShapes() {
  const body = new Sculpt();
  const wing = new Sculpt();
  const tail = new Sculpt();
  const stations = [
    [-1.52, 0, 0, -0.09],
    [-1.42, 0.38, 0.29, -0.08],
    [-1.16, 0.66, 0.54, 0],
    [-0.69, 0.82, 0.69, 0],
    [-0.22, 0.84, 0.72, 0],
    [0.42, 0.76, 0.64, 0.02],
    [0.98, 0.49, 0.44, 0.05],
    [1.37, 0.26, 0.24, 0.06],
    [1.53, 0.16, 0.17, 0.07],
  ];
  body.grid(20, stations.length - 1, (u, _v, i, j) => {
    const [z, w, h, y] = stations[j];
    const c = [
      deep,
      blue,
      "#76cbd3",
      "#d8f6ff",
      "#fffef8",
      gold,
      "#b3d5ec",
      "#e6f5ff",
      pearl,
      pearl,
      pearl,
    ][Math.min(i, 20 - i)];
    return [[Math.sin(u * tau) * w, y + Math.cos(u * tau) * h, z], c, j === 4 ? 0.76 : 1.16];
  });
  for (const side of [-1, 1]) {
    body.oval(deep, [side * 0.654, 0.1, -1.02], 0.125, 0.235, 0.24, 12);
    body.oval(gold, [side * 0.703, 0.1, -1.04], 0.105, 0.186, 0.2, 12);
    body.oval("#101e32", [side * 0.75, 0.12, -1.07], 0.09, 0.145, 0.14, 12);
    body.oval("#ffffff", [side * 0.827, 0.17, -1.11], 0.03, 0.045, 0.048);
    body.sweep(
      deep,
      [
        [0, -0.16, -1.52, 0.026],
        [side * 0.35, -0.18, -1.43, 0.032],
        [side * 0.56, -0.11, -1.29, 0],
      ],
      5,
    );
    body.sweep(
      gold,
      [
        [side * 0.54, 0.51, -0.61, 0],
        [side * 0.845, 0, -0.49, 0.058],
        [side * 0.71, -0.34, -0.31, 0.045],
        [side * 0.36, -0.61, -0.38, 0],
      ],
      5,
    );
    for (let i = 0; i < 5; i++) {
      body.oval(
        pearl,
        [side * (0.39 - 0.058 * i), 0.62 - i * i * 0.014, -0.17 + i * 0.28],
        0.058,
        0.051,
        0.11,
        5,
      );
    }
    // A deeply forked tail with a dark leading spine.
    tail.grid(6, 5, (u, v, i) => [
      [
        Math.sin(v * Math.PI) * 0.072 * side,
        side * (v * (1.09 - 0.92 * u)),
        1.33 * v + u * (0.76 - 0.94 * v),
      ],
      [deep, gold, pearl, blue, "#b9ebee", pearl, deep][i],
    ]);
  }
  tail.oval(blue, [0, 0, 0.25], 0.17, 0.18, 0.36);
  // Rayed fins sweep aft and curl up at the tips.
  wing.grid(16, 8, (u, v, i) => {
    const span = v * (2.67 - 1.42 * u + 0.07 * Math.cos(i * Math.PI));
    const hem = Math.sin(Math.PI * u);
    const y = 0.31 * hem * v + 0.66 * v ** 3 - 0.36 * v + 0.058 * (i % 2);
    const z = -0.61 + u * 1.14 + v * (0.52 + 1.04 * u) + 0.4 * v * v;
    const c = i === 0 ? deep : i === 1 ? gold : i === 2 ? pearl : i % 2 ? "#91d4dc" : "#e7fbff";
    return [[span, y, z], v === 1 ? deep : v === 0.875 ? gold : c, 0.83 + 0.51 * v];
  });
  return { body: body.cast(), wing: wing.cast(), tail: tail.cast() };
}

/** The hook lands in the silver barrel. Only the thin fins and fork move around it. */
export function flyingFish(shapes: ReturnType<typeof fishShapes>) {
  const silver = paint().clone();
  silver.roughness = 0.36;
  silver.emissive.set("#2b4353");
  const barrel = solid(shapes.body, silver);
  const left = solid(shapes.wing, silver);
  left.position.set(0.54, 0.04, 0);
  const right = left.clone();
  right.position.x *= -1;
  right.scale.x = -1;
  const fork = solid(shapes.tail, silver);
  fork.position.set(0, 0.07, 1.34);
  return () => {
    const body = new Group();
    const fins = { left: left.clone(), right: right.clone(), fork: fork.clone() };
    body.add(barrel.clone(), fins.left, fins.right, fins.fork);
    for (const piece of body.children) piece.castShadow = false;
    return { body, ...fins };
  };
}
