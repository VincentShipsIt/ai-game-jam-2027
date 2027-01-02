import { DoubleSide, type Scene, ShaderMaterial } from "three";
import { random } from "../../sim/boxes";
import { LANDING, type Salt, TILE } from "../../sim/salt";
import type { Made } from "../steps";
import { paint, Sculpt, solid } from "./sculpt";
import { noise } from "./tide";

/** Remains of the brine works. Everything along a breakable edge hangs outside the cut. */
export function* saltworksShapes(salt: Salt, detail: boolean) {
  const rand = random(548);
  const grow = random(196);
  const wood = new Sculpt(),
    brine = new Sculpt();
  const { top } = salt;
  const front = LANDING.z + LANDING.hz;
  let width = 0,
    end = front;
  for (const t of salt.tiles)
    if (t) {
      width = Math.max(width, Math.abs(t.x) + TILE.hx);
      end = Math.min(end, t.z - TILE.hz);
    }
  for (const side of [-1, 1]) {
    const x = side * (width + 0.62);
    let last = front - 0.56;
    for (let i = 0; i <= 6; i++) {
      if (i % 2 === 0) yield;
      const z = last + (end + 0.38 - last) / (7 - i);
      const high = top + 0.1 + rand() * 0.44;
      const lean = side * (0.4 + rand() * 0.5);
      wood.sweep(
        "#503639",
        [
          [x + lean * 2, -11, last + 0.8, 0.36],
          [x + lean, top - 5, last, 0.3],
          [x, high - 0.17, last, 0.225],
          [x, high, last, 0.16],
          [x - 0.03, high + 0.035, last, 0.01],
        ],
        7,
      );
      for (let j = 0; j < 4; j++) {
        const y = top - 0.49 + j * 0.084;
        wood.loft(
          j === 0 ? "#3e2d32" : "#bb895e",
          [
            [y, 0.238, 0.238, x, last],
            [y + 0.048, 0.25, 0.25, x, last],
            [y + 0.08, 0.239, 0.239, x, last],
          ],
          8,
        );
      }
      // Crystals climb the abandoned posts, always beyond the walking edge.
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        for (let k = 0; k < (detail ? 13 : 5); k++) {
          const a = grow() * Math.PI * 2,
            r = 0.036 + grow() * 0.067;
          const dx = Math.cos(a) * 0.18,
            dz = Math.sin(a) * 0.18;
          const tip = high + 0.13 + grow() * 0.56;
          wood.loft(
            k % 3 ? "#ffebd4" : "#eab3a4",
            [
              [high - 0.22, r, r, x + dx, last + dz],
              [tip - 0.09, r * 0.8, r * 0.8, x + dx * 1.8, last + dz * 1.8],
              [tip, 0, 0, x + dx * 1.87, last + dz * 1.87],
            ],
            4,
          );
        }
      }
      if (i < 6) {
        const rope: [number, number, number, number][] = [];
        for (let j = 0; j <= 10; j++) {
          const u = j / 10,
            y = top - 0.3 - 3.1 * u * (1 - u),
            az = last + (z - last) * u;
          rope.push([x, y, az, 0.059]);
          if (detail || j % 2 === 0) {
            const r = 0.07 + 0.14 * rand();
            wood.loft(
              "#d9cbbc",
              [
                [y - r * 4 * rand() - 0.16, 0.012, 0.02, x, az],
                [y, r, r, x, az],
                [y + 0.19, 0.03, 0.01, x + 0.03, az],
              ],
              4,
            );
            if (j % 4 === 0) brine.grid(1, 1, (u, v) => [[x + u * 0.06, y - v * 5, az], "#fff"]);
          }
        }
        wood.sweep("#9e7654", rope, 5);
      }
      last = z;
    }
    // A spill only at the two shoulders of the permanent landing, clear of the zip.
    for (let j = 0; j < 2; j++) {
      const lip = side * (LANDING.hx * 0.59 + j * 1.6);
      brine.grid(5, 12, (u, v) => [
        [
          lip + side * u * (j ? 0.47 : 1.32),
          top + 0.084 - v * 16,
          front - 0.22 + 2.6 * Math.sqrt(v),
        ],
        "#fff",
      ]);
      for (let k = 0; k < 15; k++) {
        const px = lip + side * (rand() - 0.2) * 1.62,
          pz = front + 0.15 + rand() * 0.21;
        const r = 0.1 + rand() * 0.23;
        wood.loft(
          "#ebc8b1",
          [
            [top - 0.5 - 2 * rand(), 0.015, 0.013, px, pz],
            [top - 0.27, r, r, px, pz],
            [top - 0.04, r * 0.34, r * 0.34, px, pz - 0.18],
          ],
          5,
        );
      }
    }
  }
  yield;
  return { wood: wood.cast(), brine: brine.cast() };
}

export function saltworks(scene: Scene, shapes: Made<typeof saltworksShapes>) {
  const frame = solid(shapes.wood, paint());
  frame.castShadow = false;
  const clock = { value: 0 };
  const flow = solid(
    shapes.brine,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { time: clock },
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;uniform float time;${noise}
    void main(){
      float beads=n(vec2(q.x*21.,sqrt(q.y)*18.-time*4.4));
      float a=smoothstep(.04,.21,min(q.x,1.-q.x))*smoothstep(.24,.81,beads)*(1.-smoothstep(.25,1.,q.y));
      gl_FragColor=vec4(vec3(.74,.74,.92),a*.81);
      #include <colorspace_fragment>
    }`,
    }),
  );
  flow.castShadow = false;
  scene.add(frame, flow);
  return clock;
}
