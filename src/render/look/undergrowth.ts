import {
  DoubleSide,
  InstancedMesh,
  type Matrix4,
  MeshStandardMaterial,
  Object3D,
  type Scene,
} from "three";
import { random } from "../../sim/boxes";
import { paint, Sculpt, tau } from "./sculpt";

function fern() {
  const s = new Sculpt();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = 0.36 + 0.37 * Math.sin(i * 17) ** 2;
    s.grid(2, 3, (u, v) => {
      const w = (u - 0.5) * 0.24 * Math.sin(v * Math.PI) ** 0.6;
      return [
        [
          Math.cos(a) * r * v - Math.sin(a) * w,
          (0.9 - r) * v + 0.32 * Math.sin(v * 2.9) - Math.abs(w) * 0.46,
          Math.sin(a) * r * v + Math.cos(a) * w,
        ],
        v === 0 ? "#23322b" : u === 0.5 ? "#97ad50" : "#456136",
      ];
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5;
    s.grid(2, 2, (u, v) => {
      const w = (u - 0.5) * 0.18 * (v === 0 ? 0 : v === 1 ? 0.46 : 1);
      return [
        [
          Math.sin(a) * v * 0.19 + Math.cos(a) * w,
          0.51 + 0.06 * v + Math.abs(w) * 0.4,
          Math.cos(a) * v * 0.19 - Math.sin(a) * w,
        ],
        v === 0 ? "#ffc776" : i % 2 ? "#ff8b97" : "#ffc6b3",
      ];
    });
  }
  return s;
}

/** Fold the crown into overlapping sprays. The low twigs follow the bend of the trunk. */
function pine() {
  const s = new Sculpt(),
    rand = random(304);
  s.sweep(
    "#32272b",
    [
      [0, -0.12, 0, 0.115],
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
        [0.09 + k * 0.23, 0.37 + 0.39 * k, 0, 0.034],
        [x * 0.69 + 0.08, y - 0.11, z * 0.76, 0.024],
        [x, y - 0.095, z, 0.014],
        [x + 0.07, y, z, 0],
      ],
      4,
    );
    for (let j = 0; j < 6; j++) {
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
      s.grid(7, 3, (u, _v, _i, l) => {
        const a = u * tau,
          w = l === 0 || l === 3 ? 0 : r * (0.54 + rand() * 0.66);
        return [
          [
            dx + w * Math.sin(a),
            dy + [-0.05, -0.01, 0.037, 0.06][l] + rand() * 0.026,
            dz + w * Math.cos(a),
          ],
          ["#182624", "#20372e", "#405838", "#8f9849"][l],
          0.63 + rand() * 0.62,
        ];
      });
    }
  }
  return s;
}

/** Instance the silhouettes and bend the tips only, so the roots never slide. */
export function undergrowth(scene: Scene, time: { value: number }) {
  const lean = { value: 0 },
    place = new Object3D();
  const trees: Matrix4[] = [],
    plants: Matrix4[] = [];
  function plant(list: Matrix4[], x: number, y: number, z: number, size: number, angle: number) {
    place.position.set(x, y, z);
    place.rotation.y = angle;
    place.scale.setScalar(size);
    place.updateMatrix();
    list.push(place.matrix.clone());
  }
  function batch(s: Sculpt, list: Matrix4[]) {
    const material = new MeshStandardMaterial({
      map: paint().map,
      vertexColors: true,
      side: DoubleSide,
      flatShading: true,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { time, lean });
      shader.vertexShader =
        "uniform float time,lean;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        float wind = .024*sin(time*1.6+instanceMatrix[3].z*.6+position.x*4.)-lean*.23;
        transformed.x+=wind*max(0.,position.y);
        transformed.y+=.012*sin(time*2.4+instanceMatrix[3].x)*position.y;`,
        );
    };
    const mesh = new InstancedMesh(s.geometry(), material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    scene.add(mesh);
    return mesh;
  }
  return {
    pine: (x: number, y: number, z: number, size: number, angle: number) =>
      plant(trees, x, y, z, size, angle),
    fern: (x: number, y: number, z: number, size: number, angle: number) =>
      plant(plants, x, y, z, size, angle),
    finish() {
      const tree = batch(pine(), trees),
        leaf = batch(fern(), plants);
      return (roll: number, detail: boolean) => {
        lean.value = roll;
        tree.count = detail ? trees.length : Math.ceil(trees.length * 0.6);
        leaf.count = detail ? plants.length : Math.ceil(plants.length * 0.45);
      };
    },
  };
}
export type Garden = ReturnType<typeof undergrowth>;
