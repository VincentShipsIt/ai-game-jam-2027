import {
  CanvasTexture,
  CatmullRomCurve3,
  DoubleSide,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Scene,
  SRGBColorSpace,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import type { Made, Steps } from "../steps";
import { type Cast, geometryOf, paint, Sculpt, solid, tau } from "./sculpt";

function fern() {
  const s = new Sculpt();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = 0.36 + 0.37 * Math.sin(i * 17) ** 2;
    s.grid(2, 3, (u, v) => {
      const w = (u - 0.5) * 0.178 * Math.sin(v * Math.PI) ** 0.6;
      return [
        [
          Math.cos(a) * r * v - Math.sin(a) * w,
          (0.9 - r) * v + 0.275 * Math.sin(v * 3.35) - Math.abs(w) * 0.46,
          Math.sin(a) * r * v + Math.cos(a) * w,
        ],
        v === 0 ? "#23322b" : u === 0.5 ? "#54753c" : "#233e31",
      ];
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5;
    s.grid(2, 2, (u, v) => {
      const w = (u - 0.5) * 0.121 * (v === 0 ? 0 : v === 1 ? 0.46 : 1);
      return [
        [
          Math.sin(a) * v * 0.132 + Math.cos(a) * w,
          0.47 + 0.06 * v + Math.abs(w) * 0.4,
          Math.cos(a) * v * 0.132 - Math.sin(a) * w,
        ],
        v === 0 ? "#ffc776" : i % 2 ? "#ff8b97" : "#ffc6b3",
      ];
    });
  }
  return s.cast();
}

/** A notched, curled leaf and two whorls of blush petals. */
function lily() {
  const s = new Sculpt();
  s.grid(13, 2, (u, v) => {
    const a = 0.23 + u * (tau - 0.46);
    return [
      [Math.cos(a) * v * 0.51, v * v * (0.05 + 0.016 * Math.sin(5 * a)), Math.sin(a) * v * 0.43],
      v === 1 ? "#829443" : "#2e563c",
    ];
  });
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4,
      r = i < 6 ? 0.22 : 0.13;
    s.grid(2, 2, (u, v) => {
      const w = (u - 0.5) * (v === 0.5 ? 0.163 : 0.014);
      return [
        [
          Math.cos(a) * r * v + w * Math.sin(a) - 0.11,
          0.043 + v * v * (i < 6 ? 0.14 : 0.24) + 0.045 * v - Math.abs(w) * 0.29,
          Math.sin(a) * r * v - w * Math.cos(a),
        ],
        v === 0 ? "#ffa84d" : v === 1 ? "#ffd2c3" : "#ff7187",
        1.4,
      ];
    });
  }
  return s.cast();
}

/** Fold the crown into overlapping sprays. The low twigs follow the bend of the trunk. */
function* needles(): Steps<CanvasTexture> {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d")!,
    rand = random(52);
  // Clusters of broken strokes leave sky visible through the needles.
  for (let i = 0; i < 64; i++) {
    if (i % 16 === 0) yield;
    const x = 24 + rand() * 208,
      y = 42 + rand() * 42 + (x - 128) ** 2 * 0.0011;
    for (let j = 0; j < 21; j++) {
      const dy = rand() * 32 - 16;
      g.fillStyle =
        dy < -9 ? (rand() > 0.8 ? "#bdba74" : "#6c8443") : dy < 0 ? "#3b5f38" : "#243f35";
      g.beginPath();
      g.ellipse(x + rand() * 29 - 14, y + dy, rand() * 8 + 2, rand() * 4 + 2, rand() - 0.5, 0, tau);
      g.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
function pine() {
  const s = new Sculpt(),
    crown = new Sculpt(),
    rand = random(304);
  s.sweep(
    "#32272b",
    [
      [0, -0.19, 0, 0.115],
      [0.15, 0.22, 0, 0.069],
      [0.09, 0.43, 0.04, 0.055],
      [0.28, 0.6, 0, 0.046],
      [0.35, 0.8, -0.05, 0.029],
      [0.67, 0.96, 0, 0],
    ],
    7,
  );
  for (let i = 0; i < 8; i++) {
    const k = i / 8,
      x = 0.15 + 0.31 * k + (i % 2 ? 1 : -1) * (0.46 - 0.17 * k),
      y = 0.5 + 0.51 * k,
      z = 0.28 * Math.sin(i * 4);
    s.sweep(
      "#382c2c",
      [
        [0.09 + k * 0.27, 0.4 + 0.39 * k, 0, 0.034],
        [x * 0.69 + 0.08, y - 0.11, z * 0.76, 0.024],
        [x, y - 0.095, z, 0.014],
        [x + 0.07, y, z, 0],
      ],
      4,
    );
    for (let j = 0; j < 4; j++) {
      const dx = x + (rand() - 0.5) * 0.45,
        dz = z + (rand() - 0.5) * 0.32,
        dy = y + rand() * 0.094,
        r = 0.095 + rand() * 0.119;
      if (j % 2 === 0)
        s.sweep(
          "#35292c",
          [
            [x, y - 0.095, z, 0.011],
            [dx, dy, dz, 0],
          ],
          3,
        );
      const angle = rand() * tau;
      for (let k = 0; k < 2; k++) {
        const turn = angle + k * Math.PI * 0.5;
        crown.grid(1, 1, (u, v) => [
          [
            dx + (u - 0.5) * r * 3 * Math.cos(turn),
            dy + (v - 0.5) * r * 1.52,
            dz + (u - 0.5) * r * 3 * Math.sin(turn),
          ],
          v ? "#ffffff" : "#839183",
        ]);
      }
    }
  }
  return { bark: s.cast(), crown: crown.cast() };
}

/** A windswept pine rooted behind the entrance. Leave gaps of sky between each fork. */
function entrance() {
  const s = new Sculpt(),
    crown = new Sculpt(),
    rand = random(77);
  type Knot = [number, number, number, number];
  function branch(knots: Knot[]) {
    const curve = new CatmullRomCurve3(knots.map(([x, y, z]) => new Vector3(x, y, z)));
    const path: Knot[] = curve.getPoints((knots.length - 1) * 4).map(({ x, y, z }, j) => {
      const i = Math.floor(j / 4);
      const r = knots[i][3];
      return [x, y, z, r + (((knots[i + 1]?.[3] ?? 0) - r) * (j % 4)) / 4];
    });
    s.sweep("#392b2b", path, 9);
    // Ridges twist around the trunk. Catch the overhead light on the upper bark.
    for (let i = 0; i < 7; i++) {
      s.sweep(
        i === 0 ? "#c78252" : i % 2 ? "#312d33" : "#745041",
        path.map(([x, y, z, r], j) => {
          const a = (i * tau) / 7 + 0.45 * Math.sin(j * 0.66 + i);
          return [
            x,
            y + 0.91 * r * Math.cos(a),
            z + 0.94 * r * Math.sin(a),
            r * (0.054 + 0.11 * rand()),
          ];
        }),
        4,
      );
    }
  }
  branch([
    [-10, -0.6, 6.72, 0.87],
    [-8, 2.1, 6.4, 0.59],
    [-5.65, 3.54, 4.87, 0.4],
    [-4.67, 4.46, 4.55, 0.29],
    [-4.32, 4.91, 4.44, 0.22],
    [-3.61, 5.03, 4.43, 0.16],
    [-3.04, 5.42, 4.5, 0.1],
    [-2.15, 5.64, 4.37, 0],
  ]);
  branch([
    [-4.64, 4.46, 4.54, 0.12],
    [-4.16, 4.64, 4.41, 0.112],
    [-3.74, 4.54, 4.41, 0.079],
    [-3.47, 4.67, 4.42, 0.045],
    [-2.96, 4.74, 4.43, 0],
  ]);
  branch([
    [-4.36, 4.92, 4.45, 0.14],
    [-4.08, 5.41, 4.61, 0.12],
    [-4.33, 5.6, 4.72, 0.076],
    [-4.07, 5.88, 4.76, 0],
  ]);
  for (const [x, y, z, r] of [
    [-3.42, 4.67, 4.42, 0.54],
    [-3.05, 5.4, 4.48, 0.65],
    [-2.31, 5.56, 4.36, 0.71],
    [-4.24, 5.45, 4.63, 0.69],
  ]) {
    for (let i = 0; i < 8; i++) {
      const dx = (i / 7 - 0.5) * r * 1.8,
        dz = (rand() - 0.5) * 0.49;
      const h = y + 0.22 + 0.1 * rand() - dx * dx * 0.52;
      s.sweep(
        "#3c3031",
        [
          [x - 0.17, y - 0.07, z, 0.043],
          [x + dx * 0.53, y + 0.03, z + dz * 0.73, 0.031],
          [x + dx * 0.78, h - 0.106, z + dz, 0.02],
          [x + dx, h, z + dz, 0],
        ],
        5,
      );
      const size = 0.32 + rand() * 0.28;
      crown.grid(2, 2, (u, v) => [
        [x + dx + (u - 0.5) * size, h + (v - 0.5) * size * 0.63, z + dz + (u - 0.5) * dz],
        v === 1 ? "#ffdb97" : v === 0.5 ? "#b6b989" : "#525a5a",
        v === 1 ? 1.65 : 1.12,
      ]);
    }
  }
  return { bark: s.cast(), crown: crown.cast() };
}

// Keep the lens and the space between it and the hunter clear on a turn.
const clearLens = `
  #include <alphatest_fragment>
  if(length(vViewPosition)<1.9||(length(vViewPosition.xy)<1.46&&vViewPosition.z<7.))discard;`;

/** Where one kind of plant stands: a matrix of 16 numbers for each. */
export class Plants {
  private readonly place = new Object3D();
  private readonly numbers: number[] = [];

  add(x: number, y: number, z: number, size: number, angle: number) {
    const { place, numbers } = this;
    place.position.set(x, y, z);
    place.rotation.y = angle;
    place.scale.setScalar(size);
    place.updateMatrix();
    // Not toArray: a growing list slows that function down for every matrix in every picture.
    numbers.push(...place.matrix.elements);
  }
  places() {
    return new Float64Array(this.numbers);
  }
}

/** A small dungeon has no pools for lilies, and no pine behind its entrance. */
export function* undergrowthShapes(hollow: boolean) {
  yield;
  const small = { pine: pine(), fern: fern(), lily: hollow ? null : lily() };
  yield;
  return { ...small, bough: hollow ? null : entrance() };
}

/** Instance the silhouettes and bend the tips only, so the roots never slide. */
export function* undergrowth(
  scene: Scene,
  time: { value: number },
  shapes: Made<typeof undergrowthShapes>,
  trees: Float64Array,
  pads: Float64Array,
  plants: Float64Array,
) {
  const spray = yield* needles();
  yield;
  function batch(shape: Cast, list: Float64Array, canopy = false) {
    const material = new MeshStandardMaterial({
      map: canopy ? spray : paint().map,
      alphaTest: canopy ? 0.44 : 0,
      vertexColors: true,
      side: DoubleSide,
      flatShading: true,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { time });
      shader.vertexShader =
        "uniform float time;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        float wind = .024*sin(time*1.6+instanceMatrix[3].z*.6+position.x*4.);
        transformed.x+=wind*max(0.,position.y);
        transformed.y+=.012*sin(time*2.4+instanceMatrix[3].x)*position.y;`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        clearLens,
      );
    };
    const mesh = new InstancedMesh(geometryOf(shape), material, list.length / 16);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  if (shapes.bough) {
    const bark = solid(
      shapes.bough.bark,
      new MeshBasicMaterial({ map: paint().map, vertexColors: true, side: DoubleSide }),
    );
    const pad = solid(
      shapes.bough.crown,
      new MeshBasicMaterial({
        map: spray,
        alphaTest: 0.48,
        vertexColors: true,
        side: DoubleSide,
      }),
    );
    for (const m of [bark, pad]) {
      m.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "varying vec3 vViewPosition;\n" +
          shader.vertexShader.replace(
            "#include <project_vertex>",
            "#include <project_vertex>\n vViewPosition=-mvPosition.xyz;",
          );
        shader.fragmentShader =
          "varying vec3 vViewPosition;\n" +
          shader.fragmentShader.replace("#include <alphatest_fragment>", clearLens);
      };
      m.castShadow = false;
      m.position.set(0.5, -0.51, 0);
    }
    scene.add(bark, pad);
  }
  const crowns = [batch(shapes.pine.bark, trees), batch(shapes.pine.crown, trees, true)],
    flowers = [batch(shapes.fern, plants)],
    lilies = shapes.lily ? [batch(shapes.lily, pads)] : [];
  function visible(list: Float64Array, meshes: InstancedMesh[], eye: Vector3, limit: number) {
    let n = 0;
    for (let i = 0; i < list.length; i += 16) {
      if ((eye.x - list[i + 12]) ** 2 + (eye.z - list[i + 14]) ** 2 > limit ** 2) continue;
      for (const { instanceMatrix } of meshes)
        for (let k = 0; k < 16; k++) instanceMatrix.array[n * 16 + k] = list[i + k];
      n++;
    }
    for (const mesh of meshes) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return (detail: boolean, eye: Vector3) => {
    visible(trees, crowns, eye, detail ? 154 : 86);
    visible(pads, lilies, eye, detail ? 46 : 20);
    visible(plants, flowers, eye, detail ? 68 : 32);
  };
}
