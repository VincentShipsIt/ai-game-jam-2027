import {
  CanvasTexture,
  DoubleSide,
  InstancedMesh,
  type Matrix4,
  MeshStandardMaterial,
  Object3D,
  type Scene,
  SRGBColorSpace,
  type Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { paint, Sculpt, tau } from "./sculpt";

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
  return s;
}

/** Fold the crown into overlapping sprays. The low twigs follow the bend of the trunk. */
function needles() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d")!,
    rand = random(52);
  // Clusters of broken strokes leave sky visible through the needles.
  for (let i = 0; i < 64; i++) {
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
function pine(crown: Sculpt) {
  const s = new Sculpt(),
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
  function batch(s: Sculpt, list: Matrix4[], canopy = false) {
    const material = new MeshStandardMaterial({
      map: canopy ? needles() : paint().map,
      alphaTest: canopy ? 0.44 : 0,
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
      // Keep the eye clear if the chase camera swings through an overhanging bough.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
        #include <alphatest_fragment>
        float radius=length(vViewPosition.xy);
        if(length(vViewPosition)<1.9||(radius<1.46&&vViewPosition.z<7.))discard;
      `,
      );
    };
    const mesh = new InstancedMesh(s.geometry(), material, list.length);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  return {
    pine: (x: number, y: number, z: number, size: number, angle: number) =>
      plant(trees, x, y, z, size, angle),
    fern: (x: number, y: number, z: number, size: number, angle: number) =>
      plant(plants, x, y, z, size, angle),
    finish() {
      const crown = new Sculpt();
      const tree = batch(pine(crown), trees),
        canopy = batch(crown, trees, true),
        leaf = batch(fern(), plants);
      const crowns = [tree, canopy],
        flowers = [leaf];
      function visible(list: Matrix4[], meshes: InstancedMesh[], eye: Vector3, limit: number) {
        let n = 0;
        for (const m of list) {
          const e = m.elements;
          if ((eye.x - e[12]) ** 2 + (eye.z - e[14]) ** 2 > limit ** 2) continue;
          for (const mesh of meshes) mesh.setMatrixAt(n, m);
          n++;
        }
        for (const mesh of meshes) {
          mesh.count = n;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      return (roll: number, detail: boolean, eye: Vector3) => {
        lean.value = roll;
        visible(trees, crowns, eye, detail ? 166 : 95);
        visible(plants, flowers, eye, detail ? 68 : 32);
      };
    },
  };
}
export type Garden = ReturnType<typeof undergrowth>;
