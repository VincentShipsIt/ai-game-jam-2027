import {
  DoubleSide,
  Group,
  MeshBasicMaterial,
  PointLight,
  type Scene,
  ShaderMaterial,
} from "three";
import { random } from "../../sim/boxes";
import { type Bud, HEART } from "../../sim/inside";
import { glow } from "../shapes";
import { halo } from "./coast";
import { type Point, paint, Sculpt, tau } from "./sculpt";
import { noise, reflect } from "./tide";

/** A flower hangs from the vault. The shell opens out and up, exposing the hook point. */
export function flower(scene: Scene, bud: Bud) {
  const group = new Group(),
    stem = new Sculpt(),
    petal = new Sculpt(),
    core = new Sculpt();
  group.position.copy(bud.box.pos);
  for (let i = 0; i < 4; i++) {
    const x = Math.sin(i * 1.6),
      z = Math.cos(i * 1.6);
    stem.sweep(i % 2 ? "#774e4a" : "#473037", [
      [0, 1, 0, 0.33],
      [x * 0.36, 2, z * 0.36, 0.26],
      [z * 0.5, 4, x * 0.5, 0.21],
      [-x * 0.52, 8, -z * 0.52, 0.31],
      [x * 2, 13, z * 3, 0.42],
      [x * 7, 19, z * 4, 0.69],
      [x * 12, 27, z * 8, 1.3],
    ]);
  }
  petal.grid(7, 10, (u, v) => {
    const w = u * 2 - 1,
      r = Math.sin(v * Math.PI) ** 0.72;
    return [
      [w * r * 0.86, -v * 3.1, r * (1.31 - 0.38 * w * w) + v * 0.15],
      Math.abs(w) > 0.98 ? "#ffdaa0" : v < 0.3 ? "#8e4a50" : "#f2a89c",
      0.7 + v * 0.44,
    ];
  });
  const piece = petal.mesh(paint());
  const petals = Array.from({ length: 8 }, (_, i) => {
    const p = piece.clone();
    p.castShadow = false;
    p.position.y = 1.5;
    p.rotation.set(0, (i * tau) / 8, 0, "YXZ");
    group.add(p);
    return p;
  });
  core.oval("#ffdb89", [0, 0, 0], 0.89, 1.17, 0.89, 12);
  const lamp = core.mesh(new MeshBasicMaterial({ vertexColors: true }));
  const light = new PointLight("#ffc065", 0, 46, 1.6);
  const shine = halo(glow(), 9, "#ff922f");
  lamp.add(shine);
  group.add(stem.mesh(paint()), lamp, light);
  scene.add(group);
  let open = 0;
  return (dt: number, time: number) => {
    open += ((bud.open ? 1 : 0) - open) * (1 - Math.exp(-4 * dt));
    petals.forEach((p, i) => {
      p.rotation.x = -open * (1.24 + (i % 2) * 0.44) - 0.025 * Math.cos(time * 2 + i);
    });
    light.intensity = open * 250;
    lamp.visible = bud.open;
    lamp.scale.setScalar(0.9 + Math.sin(time * 4) * 0.1);
  };
}

export function heart(scene: Scene) {
  const root = new Group(),
    s = new Sculpt(),
    veins = new Sculpt(),
    branches = new Sculpt(),
    rand = random(88);
  root.position.copy(HEART);
  // Share the same surface between the flesh and the filaments to keep them attached as it beats.
  const surface = (a: number, v: number, pad = 0): Point => {
    const t = a + v * 0.97 + 0.11 * Math.sin(7 * v + a);
    const r =
      6.9 *
        Math.sin(Math.PI * v) ** 0.59 *
        (0.54 + 0.71 * v) *
        (0.96 + 0.047 * Math.sin(8 * a + v * 5) + 0.028 * Math.cos(4 * a - 4 * v)) +
      pad;
    return [
      Math.sin(t) * r - 0.68 * (1 - v) ** 3,
      -7.65 + v * 13.4 + 1.36 * Math.abs(Math.sin(t)) * Math.sin(v * Math.PI) ** 0.55 * v ** 3,
      Math.cos(t) * r * 0.78,
    ];
  };
  s.grid(84, 46, (u, v) => [surface(tau * u, v), "#ffffff"]);
  for (let i = 0; i < 13; i++) {
    const offset = (i * tau) / 13;
    const path = (v: number) =>
      offset +
      0.14 * Math.sin(v * 10 + i) +
      0.065 * Math.sin(19 * v + i * 6) +
      0.017 * Math.cos(54 * v + i);
    const vein = (start: number, length: number, turn: number, width: number) => {
      veins.grid(4, 26, (u, v) => {
        const t = start + length * v;
        return [
          surface(path(t) + turn * v + (u - 0.5) * width * (1 - 0.88 * v), t, 0.055),
          u === 0.5 ? "#fff1a7" : u === 0 || u === 1 ? "#b05a39" : "#ffba52",
          0.71 + 0.28 * Math.sin(v * 4 + i),
        ];
      });
    };
    vein(0.88, -0.85, 0, 0.105);
    for (let j = 0; j < 4; j++)
      vein(0.74 - j * 0.14, -0.11 - rand() * 0.13, (j % 2 ? 1 : -1) * 0.39, 0.041);
    const [x, y, z] = surface(path(0.12), 0.12);
    veins.sweep(
      "#e99751",
      [
        [x, y, z, 0.043],
        [x, y - 1.6 * rand(), z, 0],
      ],
      4,
    );
  }
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10,
      dx = Math.sin(a),
      dz = Math.cos(a);
    const path: [...Point, number][] = [];
    for (let j = 0; j <= 18; j++) {
      const v = j / 18;
      const r = 3 + v * v * 33;
      const t = a + Math.sin(9 * v + i) * 0.62;
      path.push([
        Math.sin(t) * r,
        2 + v * 30 + 1.8 * Math.sin(v * 11 + i),
        Math.cos(t) * r * 0.72,
        (1.8 - 0.95 * v) * (0.9 + 0.16 * Math.cos(16 * v)),
      ]);
    }
    branches.sweep(i % 3 ? "#975755" : "#77474c", path, 10);
    branches.sweep(
      "#c4816b",
      path.map(([x, y, z, r], j) => [
        x + dx * r * 0.83,
        y + r * 0.24,
        z + dz * r * 0.83,
        r * (0.24 + 0.09 * Math.sin(j)),
      ]),
      5,
    );
  }
  const flesh = new ShaderMaterial({
    uniforms: { beat: { value: 0 }, cuts: { value: 0 } },
    side: DoubleSide,
    vertexShader: `varying vec3 p,m;void main(){p=position;m=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 p,m; uniform float beat,cuts;${noise}
     void main(){
       vec2 q=vec2(atan(p.x,p.z)*4.,p.y*.48);
       q.x-=q.y*.77+.5*sin(q.y*1.4);
       float grain=n(q*.7)*.34+n(q*2.)*.18+n(q*6.)*.07;
       float core=exp(-dot(p.xy,p.xy)*.117);
       vec3 c=mix(vec3(.091,.027,.048),vec3(.62,.27,.189),grain+.19*m.y+.25*pow(1.-abs(m.z),2.));
       c+=vec3(1.,.51,.15)*core*(.46+beat*.42);
       gl_FragColor=vec4(c*(1.-cuts*.18),1.);
       #include <colorspace_fragment>
     }`,
  });
  const fibre = veins.mesh(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  fibre.castShadow = false;
  const bloom = halo(glow(), 14, "#ff9b37");
  bloom.position.z = 5.28;
  const drop = new Sculpt();
  drop.loft("#ffd379", [
    [0, 0, 0],
    [0.23, 0.165, 0.165],
    [1, 0, 0],
  ]);
  const tear = drop.mesh(new MeshBasicMaterial({ vertexColors: true }));
  root.add(s.mesh(flesh), fibre, bloom, tear);
  reflect(root);
  fibre.layers.disable(1);
  scene.add(root);
  const wood = branches.mesh(paint());
  wood.castShadow = false;
  wood.position.copy(HEART);
  scene.add(wood);
  return (beat: number, cuts: number, time: number, lean: number) => {
    flesh.uniforms.beat.value = beat;
    flesh.uniforms.cuts.value = cuts;
    root.scale.set(1 + 0.049 * beat, 1 + 0.027 * beat, 1 + 0.049 * beat);
    root.rotation.z = Math.sin(time * 0.7) * 0.03 - lean * 0.7;
    bloom.material.opacity = (0.15 + beat * 0.13) * (1 - cuts * 0.23);
    fibre.material.color.setScalar((0.89 + beat * 0.71) * (1 - 0.18 * cuts));
    tear.position.set(-0.68, -7.7 - 7.5 * ((time * 0.51) % 1) ** 2, 0);
  };
}
