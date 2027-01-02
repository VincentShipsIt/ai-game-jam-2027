import { DoubleSide, MeshStandardMaterial, RepeatWrapping } from "three";
import { random } from "../../sim/boxes";
import { canvas, disc, texture } from "./foundry";
import { type Sculpt, tau } from "./sculpt";

/** Stretched creases, patches of salt and mottling. Wrap the strokes across tile boundaries. */
export function hide() {
  const ctx = canvas(768, 768, "#d4d0c1");
  const rand = random(914);
  for (let i = 0; i < 430; i++) {
    const x = rand() * 768,
      y = rand() * 768,
      w = rand() ** 3 * 95 + 4;
    const crease = new Path2D();
    crease.moveTo(-w, 0);
    crease.quadraticCurveTo(-0.12 * w, 0.29 * w, w, -0.1 * w);
    crease.quadraticCurveTo(0.26 * w, 0.34 * w, -w, 0);
    const angle = 0.33 * Math.sin(y * 0.025) + rand() * 0.41;
    for (const dx of [0, x < 384 ? 768 : -768])
      for (const dy of [0, y < 384 ? 768 : -768]) {
        ctx.setTransform(1, angle, 0, 1, x + dx, y + dy);
        ctx.fillStyle = "#ffffedad";
        ctx.fill(crease);
        ctx.translate(0, w * 0.04);
        ctx.fillStyle = i % 3 ? "#35454c86" : "#79654482";
        ctx.fill(crease);
      }
  }
  ctx.resetTransform();
  for (let i = 0; i < 790; i++) {
    const x = rand() * 768,
      y = rand() * 768;
    for (let j = 0; j < 20; j++) {
      const w = rand() ** 4 * 5 + 0.42;
      disc(
        ctx,
        (x + rand() * 43) % 768,
        (y + rand() * 27) % 768,
        w,
        ["#3a443c43", "#fffde895", "#42596733"][i % 3],
      );
    }
  }
  const map = texture(ctx);
  map.wrapS = map.wrapT = RepeatWrapping;
  const material = new MeshStandardMaterial({
    side: DoubleSide,
    vertexColors: true,
    map,
    roughness: 0.71,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
    outgoingLight+=diffuseColor.rgb*vec3(.16,.19,.24);
    #include <opaque_fragment>`,
    );
  };
  return material;
}

/** Irregular crowns with a hollow centre. Even the largest stay below a hunter's knee. */
export function colony(s: Sculpt, x: number, y: number, z: number, rand: () => number) {
  for (let i = 0; i < 5; i++) {
    const a = tau * rand(),
      spread = rand() * 1.45;
    const cx = x + Math.sin(a) * spread,
      cz = z + Math.cos(a) * spread;
    const r = 0.1 + 0.45 * rand() * (1 - 0.38 * spread);
    s.grid(5, 3, (u, _v, k, j) => {
      const w = [1, 0.72, 0.44, 0.28][j] * r;
      return [
        [
          cx + Math.sin(u * tau) * w,
          y + [-0.45, 0.68, 0.78, 0.28][j] * r,
          cz + Math.cos(u * tau) * w,
        ],
        j === 3 ? "#1e2c32" : j === 0 ? "#71654b" : "#f2dfb6",
        k % 2 ? 0.74 : 1.04,
      ];
    });
  }
}
