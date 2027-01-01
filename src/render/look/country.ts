import {
  BackSide,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { random } from "../../sim/boxes";
import type { Floor, Inside } from "../../sim/inside";
import { mist, slab } from "./banks";
import { paint, Sculpt, tau } from "./sculpt";
import { noise, reflect, tide } from "./tide";

export const dusk = new Color("#8a8591");
/** The air in a dead body: cold, and green from the sea. */
export const drowned = new Color("#587079");

function grove(s: Sculpt, x: number, y: number, z: number, side: number, rand: () => number) {
  const h = 4 + rand() * 5;
  const dx = -side * h;
  s.sweep(
    "#362e31",
    [
      [x, y - 0.6, z, h * 0.079],
      [x + 0.23 * dx, y + h * 0.32, z, h * 0.061],
      [x + 0.19 * dx, y + h * 0.55, z - 0.6, h * 0.055],
      [x + dx * 0.44, y + h * 0.74, z, h * 0.04],
      [x + dx * 0.57, y + h * 0.91, z, 0.04],
    ],
    5,
  );
  for (let i = 0; i < 8; i++) {
    const k = i / 8,
      ax = x + dx * (0.37 + (i % 2 ? 0.54 : -0.43) * (1 - k)),
      ay = y + h * (0.62 + k * 0.42),
      az = z + h * (rand() - 0.5) * 0.51;
    s.sweep(
      "#413433",
      [
        [x + dx * (0.19 + k * 0.29), ay - 0.25 * h, z, 0.16],
        [ax, ay - 0.11 * h, az, 0.085],
        [ax - 0.22 * dx, ay, az, 0.018],
      ],
      4,
    );
    for (let j = 0; j < 3; j++) {
      const w = h * (0.12 + rand() * 0.16),
        px = ax + (rand() - 0.5) * h * 0.52,
        py = ay + rand() * 0.09 * h;
      s.loft(
        j === 0 ? "#263b34" : j === 1 ? "#415641" : "#5e713f",
        [
          [py - 0.09 * h, 0, 0, px, az],
          [py, w, w * 0.74, px, az],
          [py + 0.107 * h, 0, 0, px - 0.1 * dx, az],
        ],
        5,
      );
    }
  }
}

/** A continuous bevel follows the collision boundary, even under the moss. */
function island(f: Floor, rand: () => number) {
  const s = new Sculpt();
  const side = (u: number) => {
    const a = tau * u;
    const r = f.round ? 1 : 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return [Math.sin(a) * r * f.hx, Math.cos(a) * r * f.hz];
  };
  const count = f.round ? 120 : 8 * Math.ceil((f.hx + f.hz) / 4);
  s.grid(
    count,
    6,
    (u, _v, i, j) => {
      const [x, z] = side(u);
      const k = [0.88, 0.97, 1, 1, 0.985, 0.978, 0][j];
      const y = [
        -13,
        f.top - 0.56,
        f.top - 0.24,
        f.top + 0.095,
        f.top + 0.11,
        f.top - (f.wet ? 0.3 : 0),
        f.top - (f.wet ? 0.3 : 0),
      ][j];
      return [
        [f.x + k * x, y, f.z + k * z],
        ["#2b3542", "#464455", "#728082", "#dec89e", "#92a258", "#48505a", "#48505a"][j],
        0.66 + 0.39 * rand() + 0.14 * Math.sin(i * 1.1),
      ];
    },
    6,
  );
  for (let i = 0; i < count; i++) {
    const [x, z] = side(i / count);
    const px = f.x + x * 0.979,
      pz = f.z + z * 0.979;
    if (rand() < 0.74)
      slab(
        s,
        px,
        f.top + rand() * 0.26 + 0.1,
        pz,
        0.52 + rand() * 0.64,
        0.7 + rand() * 0.54,
        0.64,
        rand,
        true,
      );
    for (let j = 0; j < 4; j++) {
      const dx = (rand() - 0.5) * 1.6,
        dz = (rand() - 0.5) * 1.6;
      s.grid(1, 1, (u, v) => [
        [
          px + dx + u * 0.13 - v * 0.15,
          f.top + 0.03 + v * (0.22 + rand() * 0.36),
          pz + dz + v * 0.1,
        ],
        v ? "#c3b75b" : "#647833",
      ]);
    }
  }
  const n = f.wet ? 205 : Math.floor(f.hx * f.hz * 0.41);
  for (let i = 0; i < n; i++) {
    const z = (rand() - 0.5) * 1.94 * f.hz;
    const x = i % 3 ? (rand() - 0.5) * 1.9 * f.hx : Math.sin(z * 0.29) * 3 + (rand() - 0.5) * 5;
    if (f.round && Math.hypot(x, z) > f.hx - 1.6) continue;
    const y = f.top + 0.025 + rand() * 0.058;
    slab(s, f.x + x, y, f.z + z, 0.64 + rand() * 1.27, 0.42 + rand(), 0.32, rand, i % 13 === 0);
    if (i % 4 === 0)
      for (let j = 0; j < 9; j++) {
        const dx = f.x + x + (rand() - 0.5) * 3,
          dz = f.z + z + (rand() - 0.5) * 2;
        const a = rand() * tau;
        s.grid(2, 1, (u, v) => [
          [
            dx + 0.17 * u * Math.cos(a) - 0.072 * v * Math.sin(a),
            y + 0.041 + 0.032 * Math.sin(u * Math.PI),
            dz + 0.17 * u * Math.sin(a) + 0.072 * v * Math.cos(a),
          ],
          j % 2 ? "#ec9293" : "#ffb9a2",
        ]);
      }
  }
  const mesh = s.mesh(paint());
  const pos = mesh.geometry.attributes.position,
    uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.45) / 7, (pos.getZ(i) + pos.getY(i) * 0.79) / 7);
  mesh.castShadow = false;
  return mesh;
}

/** `tide` gives the height of the rising sea in a dead body. Without it the body still lives. */
export function country(scene: Scene, hall: Inside, tideAt?: () => number) {
  const air = tideAt ? drowned : dusk;
  const rand = random(57);
  const { material: water, pool } = tide(air, true);
  const time = water.uniforms.time;
  const membrane = new ShaderMaterial({
    side: BackSide,
    uniforms: { time, fog: { value: air }, alive: { value: tideAt ? 0 : 1 } },
    vertexShader: `varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 p;uniform vec3 fog;uniform float time,alive;${noise}
    void main(){
      vec2 u=vec2(p.x*.101+p.y*.052,p.z*.081+p.y*.035);
      u+=vec2(n(u*.78),n(u*.69+9.))*1.36;
      float v=abs(n(u)-.51),b=abs(n(2.4*u)-.47);
      float veins=.68*(1.-smoothstep(.01,.08,v))+.35*(1.-smoothstep(.01,.05,b));
      float pulse=pow(.5+.5*sin(time*2.4+p.z*.035+u.x*.2),6.);
      vec3 c=mix(vec3(.18,.062,.1),vec3(.95,.36,.25),n(u*.7)+pulse*.13*alive);
      c*=.81+.27*n(u*5.)+.16*n(u*12.)-veins*.54;
      c=mix(vec3(dot(c,vec3(.4)))*vec3(.5,.82,.86),c,alive);
      c=mix(vec3(.058,.08,.105),c,smoothstep(0.,39.,p.y));
      gl_FragColor=vec4(mix(c,fog,1.-exp(-pow(length(p-cameraPosition)*.006,2.))),1.);
      #include <colorspace_fragment>
    }`,
  });
  const roof = new Mesh(
    new CylinderGeometry(63, 63, 372, 48, 1, true).rotateX(Math.PI / 2),
    membrane,
  );
  roof.position.set(0, 0, -103);
  roof.scale.y = 0.74;
  const cap = new Mesh(new SphereGeometry(65, 32, 14, Math.PI, Math.PI), membrane);
  cap.position.set(0, 0, -249);
  cap.scale.y = 0.76;
  const entrance = cap.clone();
  entrance.position.z = 32;
  entrance.rotation.y = Math.PI;
  scene.add(roof, cap, entrance, mist(rand, true, time));
  reflect(entrance);
  reflect(roof);
  reflect(cap);
  const deep = new Mesh(new PlaneGeometry(160, 400).rotateX(-Math.PI / 2), water);
  deep.position.set(0, -10, -110);
  deep.frustumCulled = false;
  pool(
    deep,
    (eye) =>
      tideAt?.() ?? hall.floors.find((f) => f.wet && Math.abs(eye.z - f.z) < f.hz + 16)?.top ?? -10,
  );
  scene.add(deep);
  for (const f of hall.floors) {
    scene.add(island(f, rand));
    if (!f.wet) continue;
    const wet = new Mesh(
      (f.round ? new CircleGeometry(f.hx, 96) : new PlaneGeometry(f.hx * 2, f.hz * 2)).rotateX(
        -Math.PI / 2,
      ),
      water,
    );
    wet.position.set(f.x, f.top + 0.014, f.z);
    scene.add(wet);
  }
  const ribs = new Sculpt(),
    banks = new Sculpt(),
    trees = new Sculpt(),
    falls = new Sculpt();
  for (let i = 0; i < 19; i++) {
    for (const side of [-1, 1]) {
      const z = 24 - 16 * i + rand() * 3;
      const r = 46 + rand() * 6;
      const rise = 32 + rand() * 6;
      const span = 1.38 + rand() * 0.19;
      ribs.grid(
        12,
        21,
        (u, v) => {
          const a = span * v,
            b = u * tau,
            w =
              (5.4 - v * 2.65) *
              (0.91 + 0.15 * Math.sin(4 * b + v * 5) + 0.055 * rand()) *
              Math.min(1, Math.sqrt(1 - v) * 3.2);
          const dx = (r + w * Math.cos(b)) * Math.cos(a);
          return [
            [
              side * dx,
              (rise + w * Math.cos(b)) * Math.sin(a) - 2,
              z + w * Math.sin(b) + v * v * 6 + Math.sin(4 * v) * 2,
            ],
            Math.cos(b) < -0.4 ? "#c7c1af" : "#f8edd2",
            0.74 + 0.43 * rand() - 0.21 * Math.sin(b * 3 + v * 8),
          ];
        },
        3,
      );
      const x = side * (z < -146 ? 43 : 32) + side * rand() * 3;
      const y = 4 + rand() * 10;
      // Interlocking terraces leave the entire floor and the chase camera clear.
      for (let layer = 0; layer < 2; layer++) {
        const h = y + layer * 10,
          bx = x + side * (12 + layer * 7);
        const cuts = Array.from({ length: 28 }, () => rand());
        banks.grid(
          28,
          6,
          (u, v, i, j) => {
            const a = u * tau,
              cut = cuts[i % 28],
              k = (0.9 + cut * 0.13 + (1 - v) * 0.1) * (j === 6 ? 0 : 1);
            return [
              [
                bx + k * 12 * Math.sin(a),
                -14 +
                  (14 + h) * [0, 0.62, 0.92, 0.966, 1, 1.03, 1.1][j] +
                  2.15 * Math.cos(a * 3) +
                  cut,
                z + k * 15 * Math.cos(a),
              ],
              j < 3 ? (cut < 0.45 ? "#485056" : "#343844") : j === 4 ? "#85974b" : "#4d663c",
              0.79 + 0.3 * rand(),
            ];
          },
          4,
        );
        for (let j = 0; j < 26; j++) {
          const a = -side * (1 + rand() * 1.5),
            px = bx + 12 * Math.sin(a),
            pz = z + 15 * Math.cos(a),
            tip = h + Math.cos(a * 3) * 1.55;
          banks.sweep(
            j % 3 ? "#667744" : "#8c934c",
            [
              [px, tip + 0.4, pz, 0.52],
              [px, tip - 1, pz, 0.24],
              [px - side * 0.28, tip - 1 - rand() * 3, pz, 0],
            ],
            3,
          );
        }
      }
      for (let j = 0; j < 6; j++) {
        const r = 1.5 + rand() * 2.9;
        const pz = z + rand() * 14 - 7;
        banks.oval(
          j % 2 ? "#506441" : "#708341",
          [x + side * 0.4, y - 0.6 + Math.sin(j) * 1.5, pz],
          r,
          1 + r * 0.22,
          r * 1.1,
          5,
        );
      }
      if (i % 2 === 0 || side < 0) grove(trees, x + side * 2, y + 1, z, side, rand);
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        const width = 3 + rand() * 4;
        falls.grid(8, 10, (u, v) => [
          [x + side * (0.2 - 4.1 * Math.sqrt(v)), y + 0.6 - (y + 11) * v, z + (u - 0.5) * width],
          "#ffffff",
        ]);
      }
    }
  }
  // Seal both ends with receding ledges beyond the last walkable shore.
  for (const end of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      const x = i * 10,
        z = end === -1 ? -263 + Math.abs(i) * 2 : 35 - Math.abs(i) * 2;
      const y = 2 + rand() * 9;
      banks.loft(
        "#46544a",
        [
          [-14, 11, 12, x, z],
          [y - 3, 10, 10, x, z],
          [y, 7, 7, x, z],
          [y + 1, 0, 0, x, z],
        ],
        9,
      );
      for (let j = 0; j < 13; j++) {
        const dx = (rand() - 0.5) * 15;
        const dz = (rand() - 0.5) * 13;
        const r = 2 + rand() * 2.9;
        banks.oval(
          j % 2 ? "#627446" : "#394c42",
          [x + dx, y - 0.067 * (dx * dx + dz * dz), z + dz],
          r,
          1 + rand() * 1.7,
          r,
          5,
        );
      }
      if (i % 2) grove(trees, x, y, z, i > 0 ? 1 : -1, rand);
    }
  }
  for (const s of [ribs, banks, trees]) {
    const mesh = s.mesh(paint());
    const pos = mesh.geometry.attributes.position,
      uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++)
      uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.45) / 7, (pos.getZ(i) + pos.getY(i) * 0.79) / 7);
    mesh.castShadow = false;
    scene.add(mesh);
    if (s === ribs) reflect(mesh);
  }
  const stream = falls.mesh(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { time },
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q; uniform float time;${noise}
    void main(){float a=n(vec2(q.x*24.,sqrt(q.y)*10.-time*2.3));
      float edge=smoothstep(.0,.19,min(q.x,1.-q.x))*(1.-smoothstep(.61,1.,q.y));
      gl_FragColor=vec4(vec3(.67,.74,.85),edge*(.17+.59*a));
      #include <colorspace_fragment>
    }`,
    }),
  );
  stream.castShadow = false;
  scene.add(stream);
  return { water, deep };
}
