import { DoubleSide, MeshBasicMaterial, PointLight, type Scene, type Sprite, Vector3 } from "three";
import { LANDING } from "../../sim/salt";
import { type Street, TUBE } from "../../sim/street";
import { glow } from "../shapes";
import { halo } from "./coast";
import { block } from "./masonry";
import { paint, Sculpt, solid, tau } from "./sculpt";

const brass = "#dba75e",
  iron = "#2b3441",
  copper = "#548179";
const axle = TUBE.y + 1.4;

export function lanternShapes(street: Street) {
  const metal = new Sculpt(),
    fire = new Sculpt(),
    gate = new Sculpt();
  function collar(z: number, r: number, d: number, color: string) {
    metal.sweep(
      color,
      [
        [0, axle, z - d / 2, r],
        [0, axle, z + d / 2, r],
      ],
      16,
    );
  }
  collar((TUBE.front + TUBE.back) / 2, 0.32, TUBE.front - TUBE.back + 2, iron);
  for (const z of [TUBE.front + 0.48, TUBE.back - 0.48]) {
    collar(z, 1.34, 0.73, copper);
    for (const side of [-1, 1]) {
      collar(z + side * 0.37, 1.44, 0.14, brass);
      metal.grid(20, 1, (u, v) => [
        [
          (0.35 + v * 1.1) * Math.cos(u * tau),
          axle + (0.35 + v * 1.1) * Math.sin(u * tau),
          z + side * 0.44,
        ],
        v ? copper : iron,
      ]);
      for (let i = 0; i < 10; i++) {
        const a = (i * tau) / 10;
        metal.oval(
          brass,
          [1.09 * Math.cos(a), axle + 1.09 * Math.sin(a), z + side * 0.46],
          0.11,
          0.11,
          0.08,
          5,
        );
      }
    }
    block(metal, iron, 0, axle + 18, z, 0.69, 36, 0.66);
    for (const side of [-1, 1])
      metal.sweep(copper, [
        [side * 0.73, axle + 0.73, z, 0.26],
        [side * 6, axle + 11, z, 0.16],
        [side * 12, 59, z, 0.12],
      ]);
  }

  // The gate stands just outside the revolving rim. Keep the opening as wide as the landing.
  const front = TUBE.front + 0.46;
  for (const side of [-1, 1]) {
    const post = side * (LANDING.hx + 0.46);
    block(gate, iron, post, 21, front, 0.92, 46, 0.84);
    for (const y of [5.8, 7.2, 17, 21.4, 23.7]) {
      block(gate, copper, post, y, front, 1.2, 0.56, 0.89);
      block(gate, brass, post, y + 0.3, front, 1.31, 0.1, 0.91);
    }
    gate.sweep(
      copper,
      [
        [post, 17, front, 0.43],
        [post * 0.86, 20.6, front, 0.39],
        [post * 0.55, 22.9, front, 0.35],
        [0, axle, front, 0.47],
      ],
      8,
    );
    gate.sweep(brass, [
      [post, 21.4, front, 0.12],
      [post * 0.62, 24.7, front, 0.13],
      [0, axle + 0.62, front, 0.15],
    ]);
    for (let tier = 0; tier < 2; tier++) {
      const y = 9 + tier * 7;
      for (const slope of [-1, 1]) {
        gate.sweep(
          iron,
          [
            [post, y + 3.5 + slope * 3.5, front, 0.16],
            [post + side * 7.44, y + 3.5 - slope * 3.5, front, 0.16],
          ],
          5,
        );
      }
      gate.oval(brass, [post + side * 3.72, y + 3.5, front], 0.45, 0.45, 0.36);
    }
    for (let i = 1; i <= 16; i++) {
      const x = post + side * i * 0.93;
      const top = TUBE.y + Math.sqrt(25 ** 2 - x * x);
      block(
        gate,
        i % 4 ? iron : copper,
        x,
        TUBE.y,
        front,
        i % 4 ? 0.17 : 0.38,
        (top - TUBE.y) * 2,
        0.36,
      );
    }
    for (const y of [5, 9, 16, 24, 32]) {
      const length = Math.sqrt(25 ** 2 - (TUBE.y - y) ** 2) - Math.abs(post);
      block(gate, copper, post + (side * length) / 2, y, front, length, 0.41, 0.53);
      block(gate, brass, post + (side * length) / 2, y + 0.21, front, length, 0.085, 0.59);
    }
  }

  for (const {
    pos: { y, z },
  } of street.lamps) {
    collar(z, 0.51, 0.68, copper);
    for (const side of [-1, 1]) collar(z + 0.31 * side, 0.56, 0.1, brass);
    metal.loft(
      iron,
      [
        [y + 0.9, 0.16, 0.16, 0, z],
        [axle, 0.16, 0.16, 0, z],
      ],
      8,
    );
    metal.loft(
      copper,
      [
        [y + 0.54, 0.92, 0.92, 0, z],
        [y + 0.66, 0.91, 0.91, 0, z],
        [y + 1, 0.32, 0.32, 0, z],
        [y + 1.14, 0.24, 0.24, 0, z],
      ],
      8,
    );
    metal.loft(
      iron,
      [
        [y - 1.11, 0.05, 0.05, 0, z],
        [y - 0.84, 0.46, 0.46, 0, z],
        [y - 0.72, 0.7, 0.7, 0, z],
      ],
      8,
    );
    for (const [dy, r] of [
      [-0.78, 0.73],
      [-0.44, 0.73],
      [0.49, 0.89],
      [0.97, 0.38],
    ]) {
      metal.loft(
        brass,
        [
          [y + dy, r, r, 0, z],
          [y + dy + 0.09, r, r, 0, z],
        ],
        8,
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8;
      metal.sweep(
        iron,
        [
          [0.68 * Math.cos(a), y - 0.78, z + 0.68 * Math.sin(a), 0.067],
          [0.85 * Math.cos(a), y + 0.58, z + 0.85 * Math.sin(a), 0.072],
        ],
        5,
      );
    }
    fire.grid(8, 2, (u, v) => {
      const r = 0.66 + 0.16 * v;
      return [
        [r * Math.cos(tau * u), y - 0.75 + 1.32 * v, z + r * Math.sin(tau * u)],
        v === 0.5 ? "#fff1a7" : "#ff8b23",
        v === 0.5 ? 4 : 1.75,
      ];
    });
  }
  return { metal: metal.cast(), fire: fire.cast(), gate: gate.cast() };
}

export function lanterns(scene: Scene, street: Street, shapes: ReturnType<typeof lanternShapes>) {
  // The lens can back through the grille. Cut away only bars between the lens and the hunter.
  const hunter = new Vector3();
  const grille = paint().clone();
  grille.onBeforeCompile = (shader) => {
    shader.uniforms.streetHunter = { value: hunter };
    shader.fragmentShader =
      "uniform vec3 streetHunter;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
       vec3 target = (viewMatrix * vec4(streetHunter, 1.)).xyz;
       float t = -dot(vViewPosition, target) / max(.01, dot(target,target));
       if (t > 0. && t < 1. && length(vViewPosition + t * target) < 1.9) discard;`,
      );
  };
  const screen = solid(shapes.gate, grille);
  screen.castShadow = false;
  scene.add(screen);

  const plume = glow();
  const haloes: Sprite[] = [];
  for (const {
    pos: { y, z },
  } of street.lamps) {
    const light = new PointLight("#ffca87", 52, 23, 1.8);
    light.position.set(0, y - 2.1, z);
    const bloom = halo(plume, 6.6, "#ff9b37");
    bloom.position.set(0, y, z);
    bloom.material.opacity = 0.35;
    scene.add(light, bloom);
    haloes.push(bloom);
  }
  const cage = solid(shapes.metal, paint()),
    glass = solid(shapes.fire, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  cage.castShadow = glass.castShadow = false;
  scene.add(cage, glass);
  return { hunter, haloes };
}
