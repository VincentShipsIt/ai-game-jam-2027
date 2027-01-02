import {
  type BufferGeometry,
  DoubleSide,
  Group,
  MeshBasicMaterial,
  PointLight,
  type Scene,
  ShaderChunk,
  ShaderMaterial,
  type Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { type Bud, HEART } from "../../sim/inside";
import { goesOut } from "../prepare";
import { glow } from "../shapes";
import type { Made } from "../steps";
import { halo } from "./coast";
import { geometryOf, type Point, paint, Sculpt, solid, tau } from "./sculpt";
import { noise, reflect } from "./tide";

export function flowerShapes() {
  const stem = new Sculpt(),
    petal = new Sculpt(),
    core = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const x = Math.sin(i * 1.6),
      z = Math.cos(i * 1.6);
    stem.sweep(i % 2 ? "#774e4a" : "#473037", [
      [0, 1, 0, 0.33],
      [x * 0.36, 2, z * 0.36, 0.26],
      [z * 0.5, 4, x * 0.5, 0.21],
      [-x * 0.52, 8, -z * 0.52, 0.31],
      [x * 1.6 + z * 2, 11, z * 1.4 - x * 2, 0.5],
      [x * 4 + z, 14, z * 3 - x, 0.6],
      [x * 8, 18, z * 4, 0.83],
      [x * 13, 22, z * 9, 1.15],
      [x * 18, 30, z * 12, 1.6],
    ]);
  }
  petal.grid(7, 10, (u, v) => {
    const w = u * 2 - 1,
      r = Math.sin(v * Math.PI) ** 0.72;
    return [
      [
        w * r * 0.99 + Math.sin(v * Math.PI) * v * 0.54,
        -v * 3.1,
        r * (1.53 - 0.48 * w * w + 0.09 * Math.cos(w * 9)) + v * 0.15,
      ],
      Math.abs(w) > 0.98 ? "#ffdaa0" : v < 0.3 ? "#89364b" : "#fa8e86",
      0.7 + v * 0.44,
    ];
  });
  core.oval("#ffdb89", [0, 0, 0], 0.89, 1.17, 0.89, 12);
  return { stem: stem.cast(), petal: petal.cast(), core: core.cast() };
}

/** Flowers hang from the vault. All in a hall share their shapes. */
export function flowers(scene: Scene, buds: Bud[], shapes: ReturnType<typeof flowerShapes>) {
  const stem = geometryOf(shapes.stem),
    petal = geometryOf(shapes.petal),
    core = geometryOf(shapes.core);
  return buds.map((bud) => flower(scene, bud, stem, petal, core));
}

/** The shell opens out and up, exposing the hook point. */
function flower(
  scene: Scene,
  bud: Bud,
  stem: BufferGeometry,
  petal: BufferGeometry,
  core: BufferGeometry,
) {
  const group = new Group();
  group.position.copy(bud.box.pos);
  const piece = solid(petal, paint());
  const petals = Array.from({ length: 8 }, (_, i) => {
    const p = piece.clone();
    p.castShadow = false;
    p.position.y = 1.5;
    p.rotation.set(0, (i * tau) / 8, 0, "YXZ");
    group.add(p);
    return p;
  });
  const lamp = solid(core, new MeshBasicMaterial({ vertexColors: true, fog: false }));
  const light = new PointLight("#ffc065", 0, 46, 1.6);
  // Flowers stand far apart, so the camera is near one at most.
  goesOut(light);
  const shine = halo(glow(), 9, "#ff922f");
  lamp.add(shine);
  group.add(solid(stem, paint()), lamp, light);
  scene.add(group);
  let open = 0;
  return (dt: number, time: number, eye: Vector3, hunter: Vector3) => {
    // During a zip the flower can pass between the lens and the hunter.
    const d = eye.distanceTo(group.position);
    group.visible =
      d > 4 && !(bud.open && d + hunter.distanceTo(group.position) < eye.distanceTo(hunter) + 1.85);
    open += ((bud.open ? 1 : 0) - open) * (1 - Math.exp(-4 * dt));
    petals.forEach((p, i) => {
      p.rotation.x = -open * (1.24 + (i % 2) * 0.44) - 0.025 * Math.cos(time * 2 + i);
    });
    light.intensity = open * 250;
    lamp.visible = bud.open;
    lamp.scale.setScalar(0.9 + Math.sin(time * 4) * 0.1);
  };
}

export function* heartShapes() {
  const s = new Sculpt(),
    veins = new Sculpt(),
    branches = new Sculpt(),
    rand = random(88);
  // Share the same surface between the flesh and the filaments to keep them attached as it beats.
  const surface = (a: number, v: number, pad = 0): Point => {
    const t = a + v * 0.97 + 0.11 * Math.sin(7 * v + a);
    const r =
      6.9 *
        Math.sin(Math.PI * v) ** 0.59 *
        (0.54 + 0.71 * v) *
        (0.96 + 0.105 * Math.sin(6 * a + v * 7) + 0.058 * Math.cos(3 * a - 5 * v)) +
      pad;
    return [
      Math.sin(t) * r - 0.68 * (1 - v) ** 3,
      -7.65 + v * 13.4 + 2.1 * Math.abs(Math.sin(t)) * Math.sin(v * Math.PI) ** 0.55 * v ** 3,
      Math.cos(t) * r * 0.78,
    ];
  };
  s.grid(84, 46, (u, v) => [surface(tau * u, v), "#ffffff"]);
  for (let i = 0; i < 13; i++) {
    yield;
    const offset = (i * tau) / 13 + rand() * 0.23;
    const path = (v: number) =>
      offset +
      0.24 * Math.sin(v * 9 + i) +
      0.067 * Math.sin(17 * v + i * 6) +
      0.017 * Math.cos(54 * v + i);
    const vein = (start: number, length: number, turn: number, width: number) => {
      veins.grid(4, 18, (u, v) => {
        const t = start + length * v;
        return [
          surface(path(t) + turn * v + (u - 0.5) * width * (1 - 0.88 * v), t, 0.055),
          u === 0.5 ? "#fff1a7" : u === 0 || u === 1 ? "#b05a39" : "#ffba52",
          0.71 + 0.28 * Math.sin(v * 4 + i),
        ];
      });
    };
    vein(0.91, -0.89, 0, 0.095 + rand() * 0.104);
    for (let j = 0; j < 4; j++)
      vein(0.74 - j * 0.14, -0.11 - rand() * 0.13, (j % 2 ? 1 : -1) * 0.35, 0.068);
    const [x, y, z] = surface(path(0.15), 0.15);
    const length = 0.53 + rand() * 1.34;
    veins.loft(
      "#ffe3a2",
      [
        [y - length - 0.16, 0, 0, x, z],
        [y - length, 0.078, 0.078, x, z],
        [y - length + 0.31, 0, 0, x, z],
      ],
      6,
    );
    veins.sweep(
      "#e99751",
      [
        [x, y, z, 0.043],
        [x, y - length, z, 0.013],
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
        (2.15 - 1.05 * v) * (0.9 + 0.16 * Math.cos(16 * v)),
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
  yield;
  // Raised lobes twist away from the core and up into the roots.
  const lobes = new Sculpt();
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    lobes.grid(8, 25, (u, v) => {
      const w = u * 2 - 1;
      const t = 0.32 + v * 0.68;
      const angle = a + 0.42 * w * Math.sin(v * Math.PI) + 0.58 * Math.sin(v * 4 + i);
      const pad = (1 - w * w) * Math.sin(v * Math.PI) * 1.23 - 0.13;
      return [
        surface(angle, t, pad),
        Math.abs(w) > 0.92 ? "#723d46" : w < 0 ? "#ae6558" : "#cc8165",
        0.54 + rand() * 0.45,
      ];
    });
  }
  yield;
  const drop = new Sculpt();
  drop.loft("#ffd379", [
    [0, 0, 0],
    [0.08, 0.132, 0.132],
    [0.21, 0.17, 0.17],
    [0.48, 0.094, 0.094],
    [1, 0, 0],
  ]);
  const flesh = s.cast();
  yield;
  const fibre = veins.cast();
  yield;
  return {
    flesh,
    lobes: lobes.cast(),
    veins: fibre,
    branches: branches.cast(),
    drop: drop.cast(),
  };
}

export function heart(scene: Scene, shapes: Made<typeof heartShapes>) {
  const root = new Group();
  root.position.copy(HEART);
  const flesh = new ShaderMaterial({
    uniforms: { beat: { value: 0 }, cuts: { value: 0 }, heartAt: { value: HEART } },
    side: DoubleSide,
    vertexShader: `varying vec3 p,m;void main(){p=position;m=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 p,m; uniform float beat,cuts;uniform vec3 heartAt;${noise}
     void main(){
       vec2 q=vec2(atan(p.x,p.z)*4.,p.y*.48);
       q.x-=q.y*.77+.5*sin(q.y*1.4);
       float grain=n(q*.7)*.54+n(q*2.)*.32+n(q*6.)*.14;
       float farGlow=smoothstep(42.,170.,distance(cameraPosition,heartAt));
       float core=exp(-p.x*p.x*.14-p.y*p.y*.061);
       core+=farGlow*1.35;
       float rim=pow(1.-clamp(abs(m.z),0.,1.),2.);
       float fold=abs(sin(q.x*1.55+grain*3.1));
       vec3 c=mix(vec3(.045,.016,.034),vec3(.41,.148,.098),grain+.19*m.y+.25*rim);
       c*=.53+.47*fold;
       c+=vec3(1.,.316,.047)*(core*(1.45+beat*.6)*(.46+grain+fold*.41)+.31*rim);
       c+=vec3(1.,.36,.06)*smoothstep(.72,.99,grain);
       for(int i=0;i<3;i++){
         float g=float(i);
         float seam=abs(p.y+3.1-g*2.85+p.x*(.47-g*.43)+grain*.9);
         if(g<cuts)c=mix(c,vec3(.075,.017,.007),1.-smoothstep(.02,.23,seam));
       }
       gl_FragColor=vec4(c*(1.-cuts*.18),1.);
       #include <colorspace_fragment>
     }`,
  });
  const fibre = solid(
    shapes.veins,
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }),
  );
  // With MSAA the pixel centre can fall outside a thin vein. Sample its colour inside the triangle.
  fibre.material.onBeforeCompile = (shader) => {
    const centroid = (chunk: string) =>
      chunk.replace("varying vec4 vColor;", "centroid varying vec4 vColor;");
    shader.vertexShader = shader.vertexShader.replace(
      "#include <color_pars_vertex>",
      centroid(ShaderChunk.color_pars_vertex),
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_pars_fragment>",
      centroid(ShaderChunk.color_pars_fragment),
    );
  };
  fibre.castShadow = false;
  const bloom = halo(glow(), 27, "#ff9b37");
  bloom.position.z = 6.6;
  bloom.renderOrder = 3;
  const tear = solid(shapes.drop, new MeshBasicMaterial({ vertexColors: true, fog: false }));
  const glint = halo(glow(), 1.36, "#ffaf3d");
  tear.add(glint);
  root.add(solid(shapes.flesh, flesh), solid(shapes.lobes, paint()), fibre, bloom, tear);
  reflect(root);
  fibre.layers.disable(1);
  scene.add(root);
  const wood = solid(shapes.branches, paint());
  wood.castShadow = false;
  wood.position.copy(HEART);
  scene.add(wood);
  return (beat: number, cuts: number, time: number, spared: boolean, eye: Vector3) => {
    flesh.uniforms.beat.value = spared ? 1 : beat;
    flesh.uniforms.cuts.value = cuts;
    root.scale.set(1 + 0.049 * beat, 1 + 0.027 * beat, 1 + 0.049 * beat);
    root.rotation.z = Math.sin(time * 0.7) * 0.03;
    const far = Math.min(1, Math.max(0, (eye.distanceTo(HEART) - 45) / 117));
    bloom.material.opacity = (spared ? 0.72 : 0.108 + beat * 0.084 + far * 0.52) * (1 - cuts / 3);
    tear.visible = cuts < 3;
    fibre.material.color.setScalar((0.89 + beat * 0.71) * (1 - 0.18 * cuts));
    tear.position.set(-0.68, -7.7 - 7.5 * ((time * 0.51) % 1) ** 2, 0);
  };
}
