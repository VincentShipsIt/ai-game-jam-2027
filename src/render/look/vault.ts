import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  type Color,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  RepeatWrapping,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random } from "../../sim/boxes";
import { TUBE } from "../../sim/street";
import type { Gap } from "./country";
import { type Point, Sculpt, tau } from "./sculpt";
import { rock } from "./terraces";
import { noise, reflect } from "./tide";

const surface = `
  varying vec2 q;
  varying vec3 p;
  void main(){
    q=uv;
    vec4 w=modelMatrix*vec4(position,1.);
    p=w.xyz;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;

/** A tile of capillaries. Main vessels are modelled separately and cast their own silhouettes. */
function capillaries() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 1024, 1024);
  const rand = random(813);
  function fork(x: number, y: number, angle: number, length: number, width: number) {
    const dx = Math.cos(angle) * length,
      dy = Math.sin(angle) * length;
    const bend = (rand() - 0.5) * 0.49;
    for (const sx of [-1024, 0, 1024])
      for (const sy of [-1024, 0, 1024]) {
        const ax = x + sx,
          ay = y + sy;
        g.beginPath();
        g.moveTo(ax, ay);
        g.bezierCurveTo(
          ax + 0.34 * dx + dy * bend,
          ay + 0.34 * dy - dx * bend,
          ax + 0.76 * dx - dy * bend,
          ay + 0.76 * dy + dx * bend,
          ax + dx,
          ay + dy,
        );
        g.lineCap = "round";
        g.strokeStyle = "#50152830";
        g.lineWidth = width * 3;
        g.stroke();
        g.strokeStyle = "#6a214899";
        g.lineWidth = width;
        g.stroke();
      }
    if (width < 1.6) return;
    for (const side of [-1, 1])
      fork(
        x + dx,
        y + dy,
        angle + side * (0.14 + 0.68 * rand()),
        length * (0.47 + rand() * 0.41),
        width * 0.56,
      );
  }
  for (let i = 0; i < 18; i++)
    fork(1024 * rand(), 1024 * rand(), rand() * tau, 156 + rand() * 133, 8 + rand() * 13);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

export function vault(
  scene: Scene,
  air: Color,
  living: boolean,
  time: { value: number },
  rand: () => number,
  falls: Sculpt,
  street: boolean,
  gap?: Gap,
) {
  // The square street sweeps out a cylinder. Arch the vault above both sets of bearings.
  function clearance(z: number) {
    if (!street) return 0;
    const away = Math.max(0, z - TUBE.front - 4, TUBE.back - z - 4);
    return Math.max(0, 1 - away / 17);
  }
  const skin = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      time,
      veins: { value: capillaries() },
      fog: { value: air },
      alive: { value: Number(living) },
    },
    vertexShader: surface,
    fragmentShader: `
    varying vec3 p;uniform sampler2D veins; uniform vec3 fog; uniform float time,alive;
    ${noise}
    void main(){
      vec2 u=vec2(p.x*.081+p.y*.053,(p.z+p.y*.35)*.093);
      u+=vec2(n(u*.81),n(u*.74+9.))*1.29;
      float grain=n(u*5.)*.18+n(u*13.)*.09;
      float blood=abs(n(u*1.1)-.5);
      float fine=abs(n(2.6*u)-.48);
      float pulse=pow(.5+.5*sin(time*2.4+p.z*.035+u.x*.2),6.);
      float shine=smoothstep(.03,.46,blood)*.64+n(u*.68)*.59+grain+pulse*.15;
      vec3 c=mix(vec3(.14,.032,.064),vec3(1.32,.32,.285),shine);
      c*=.58+.42*smoothstep(.006,.078,fine);
      c*=.61+.39*smoothstep(.008,.125,blood);
      vec2 uv=vec2(p.x+p.y*.46,p.z+p.y*.71)*.016+u*.026;
      c*=texture2D(veins,uv).rgb;
      c+=vec3(1.52,.68,.39)*smoothstep(.64,1.29,shine);
      c=mix(vec3(.054,.044,.082),c,smoothstep(5.,39.,p.y));
      c=mix(c,c*vec3(.09,.23,.33),smoothstep(209.,264.,-p.z));
      c=mix(vec3(dot(c,vec3(.32)))*vec3(.52,.92,1.),c,alive);
      gl_FragColor=vec4(mix(c,fog,1.-exp(-pow(length(p-cameraPosition)*.0057,2.))),1.);
      #include <colorspace_fragment>
    }`,
  });
  skin.addEventListener("dispose", () => skin.uniforms.veins.value.dispose());
  const tube = (from: number, to: number, rows: number) =>
    new CylinderGeometry(63, 63, from - to, 48, rows, true)
      .rotateX(Math.PI / 2)
      .translate(0, 0, (from + to) / 2 + 103);
  const roof = new Mesh(
    gap
      ? mergeGeometries([tube(83, gap.front, 1), tube(gap.back, -289, 24)])
      : new CylinderGeometry(63, 63, 372, 48, street ? 24 : 1, true).rotateX(Math.PI / 2),
    skin,
  );
  if (gap) {
    // The same flesh closes the vault on both sides of the gap.
    const both = skin.clone();
    both.uniforms = skin.uniforms;
    both.side = DoubleSide;
    const walls = new Mesh(gap.walls(), both);
    scene.add(walls);
    reflect(walls);
  }
  roof.position.set(0, 0, -103);
  roof.scale.y = 0.74;
  if (gap) {
    const p = roof.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const z = p.getZ(i) + roof.position.z;
      if (y > 0 && z < gap.back + 1) p.setY(i, y * (1 + gap.lift(z)));
    }
  }
  if (street) {
    const p = roof.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0) p.setY(i, y * (1 + 0.25 * clearance(p.getZ(i) + roof.position.z)));
    }
  }
  const cap = new Mesh(new SphereGeometry(65, 32, 14, Math.PI, Math.PI), skin);
  cap.position.set(0, 0, -249);
  cap.scale.y = 0.76;
  const entrance = cap.clone();
  entrance.position.z = 32;
  entrance.rotation.y = Math.PI;
  for (const m of [roof, cap, entrance]) {
    scene.add(m);
    reflect(m);
  }
  const ribs = new Sculpt(),
    cords = new Sculpt(),
    shafts = new Sculpt();
  for (let i = 0; i < 17; i++)
    for (const side of [-1, 1]) {
      const z = 24 - 18 * i + rand() * 5;
      const rise = 27 + rand() * 9 + 31 * Math.max(clearance(z), clearance(z + 9));
      const span = 1.31 + rand() * 0.21;
      const radius = 46 + rand() * 4;
      ribs.isOff = falls.isOff = !!gap && z > gap.back - 14 && z < gap.front + 4;
      const curve = (v: number, b: number): Point => {
        const a = span * v;
        const w =
          (5.65 - 3.65 * v) *
          (0.96 + 0.097 * Math.sin(4 * b + v * 5)) *
          Math.min(1, Math.sqrt(1 - v) * 2.64);
        return [
          side * (radius + w * Math.cos(b)) * Math.cos(a),
          -3 + (rise + w * Math.cos(b)) * Math.sin(a) + v ** 4 * 0.77,
          z + w * Math.sin(b) + v * v * 8 + Math.sin(5 * v) * 3,
        ];
      };
      ribs.grid(14, 26, (u, v) => {
        const b = tau * u;
        return [
          curve(v, b),
          Math.cos(b) < -0.39 ? "#a98e90" : "#ffebc5",
          0.65 + 0.37 * rand() - 0.19 * Math.sin(b * 3 + v * 8),
        ];
      });
      if (rand() < 0.74) {
        const k = 0.48 + rand() * 0.27;
        const [x, y, at] = curve(k, 1.15);
        for (let j = 0; j < 21; j++) {
          const [px, py, pz] = curve(k + 0.13 * (rand() - 0.5), 1.08 + rand() * 0.48);
          ribs.sweep(
            j % 3 ? "#536134" : "#949136",
            [
              [px, py + 0.5, pz - 0.88, 0.65],
              [px, py, pz + 0.45, 0.39],
              [px, py - rand() * 5 - 0.7, pz + 0.48, 0],
            ],
            4,
          );
        }
        if (i % 3 === 0 && !clearance(at))
          falls.grid(5, 7, (u, v) => [
            [x + u * 1.7, y + 0.25 - v * (y + 10), at + 0.26 + Math.sqrt(v) * 3],
            "#fff",
          ]);
      }
      // Main arteries fork along the roof, with smaller offshoots running back into the skin.
      for (let arm = 0; arm < 3; arm++) {
        const branch: [...Point, number][] = [];
        const angle = (arm - 1) * 0.52 + rand() * 0.38;
        cords.isOff =
          !!gap &&
          Math.max(z, z + angle * 32) > gap.back - 6 &&
          Math.min(z, z + angle * 32) < gap.front + 4;
        for (let j = 0; j <= 16; j++) {
          const t = j / 16,
            x = (t * 54 + 3.8 * Math.sin(t * 12 + i) * t) * side;
          const depth = z + angle * t * 32 + Math.sin(t * 11 + arm * 2) * 5 * t;
          const y =
            15 * clearance(depth) +
            42 *
              Math.sqrt(1 - (x / 63) ** 2) *
              (gap && depth < gap.back ? 1 + gap.lift(depth) : 1) +
            Math.cos(t * 13 + i + arm) * 2.2;
          branch.push([x, y, depth, (arm === 1 ? 3.05 : 1.55) * (1 - t ** 1.5)]);
          if (j > 2 && j % 3 === 0)
            cords.sweep(
              "#984952",
              [
                [x, y, depth, 0.52],
                [x + side * 2, y + 2, depth + 3, 0.42],
                [x + side * 4, y + 5, depth + 5, 0],
              ],
              5,
            );
        }
        cords.sweep(arm === 1 ? "#713d4d" : "#a15b5a", branch, 7);
      }
      if (i % 2 === (side > 0 ? 1 : 0)) {
        const x = side * (18 + rand() * 15);
        if (clearance(z) || ribs.isOff) continue;
        shafts.grid(1, 1, (u, v) => [
          [x + (u - 0.5) * (13 + 8 * v) + v * 28, 41 - v * 47, z - 5 + v * 12],
          "#fff",
        ]);
      }
    }
  falls.isOff = false;
  for (const s of [ribs, cords]) {
    const m = rock(s);
    scene.add(m);
    if (s === ribs) reflect(m);
  }
  const light = shafts.mesh(
    new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      blending: AdditiveBlending,
      uniforms: { time, alive: { value: Number(living) } },
      vertexShader: surface,
      fragmentShader: `
    varying vec2 q; varying vec3 p; uniform float time,alive;
    ${noise}
    void main(){
      float t=q.x+sin(time*.35)*.014;
      float dust=n(vec2(t*13.,p.z*.011))*.65+n(vec2(t*57.,time*.14))*.35;
      float edge=sin(q.x*3.14159)*smoothstep(.0,.16,q.y)*(1.-smoothstep(.46,.98,q.y));
      float shafts=smoothstep(.25,.91,dust)+.13;
      float d=distance(cameraPosition,p);
      gl_FragColor=vec4(mix(vec3(.5,.8,1.),vec3(1.,.75,.54),alive),shafts*edge*edge*.166*smoothstep(6.,24.,d)*(1.-smoothstep(70.,160.,d)));
      #include <colorspace_fragment>
    }`,
    }),
  );
  light.castShadow = false;
  scene.add(light);
  return light;
}
