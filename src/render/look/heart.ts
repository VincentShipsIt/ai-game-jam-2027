import {
  DoubleSide,
  Group,
  MeshBasicMaterial,
  PointLight,
  type Scene,
  ShaderMaterial,
  type Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { type Bud, HEART } from "../../sim/inside";
import { goesOut } from "../prepare";
import { glow } from "../shapes";
import { weather } from "../storm";
import { halo } from "./coast";
import { type Point, paint, Sculpt, tau } from "./sculpt";
import { reflect } from "./tide";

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
  const lamp = core.mesh(new MeshBasicMaterial({ vertexColors: true, fog: false }));
  const light = new PointLight("#ffc065", 0, 46, 1.6);
  // Flowers stand far apart, so the camera is near one at most.
  goesOut(light);
  const shine = halo(glow(), 9, "#ff922f");
  lamp.add(shine);
  group.add(stem.mesh(paint()), lamp, light);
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

export function heart(scene: Scene) {
  const root = new Group(),
    muscle = new Sculpt(),
    roots = new Sculpt(),
    rand = random(88);
  root.position.copy(HEART);

  // The left ventricle hangs below the other one. Follow its twist with the outer
  // muscle and the cords so they stay bedded in the same skin through a beat.
  const surface = (a: number, v: number, pad = 0): Point => {
    const belly = Math.sin(Math.PI * v) ** 0.53;
    const seam = a - 0.48 + 1.65 * (v - 0.47) + 0.16 * Math.sin(v * 7);
    const cleft = Math.exp(-13 * (1 - Math.cos(seam)));
    const shape =
      1 -
      cleft * (0.055 + 0.16 * v) +
      0.095 * Math.sin(2 * a - v * 4) +
      0.045 * Math.cos(5 * a + v * 3) +
      0.023 * Math.sin(9 * a - v * 8 + Math.sin(3 * a + v * 11));
    const r = 6.72 * belly * (0.68 + 0.61 * v) * shape + pad;
    return [
      Math.sin(a) * r - 2.45 * (1 - v) ** 2 + 0.42 * Math.sin(v * 5),
      -7.65 + 14.2 * v + belly * (1.42 * Math.sin(a + 0.44) * v - cleft * v ** 2 * 1.84),
      Math.cos(a) * r * 0.85 + 0.45 * Math.sin(v * 6),
    ];
  };
  // Vertex brightness measures transmission. The root and the thick folds
  // absorb much more of the amber light than the stretched lower wall.
  muscle.grid(92, 56, (u, v) => [surface(tau * (u - 0.5), v), "#ffffff"]);
  for (const [angle, turn, start, end, span, height] of [
    [-0.88, 1.04, 0.04, 0.96, 0.46, 0.95],
    [-1.22, -0.23, 0.23, 0.94, 0.52, 0.79],
    [0.86, -0.96, 0.14, 0.95, 0.49, 1.09],
    [0.45, -0.91, 0.54, 0.97, 0.42, 0.88],
    [1.73, -0.84, 0.23, 0.99, 0.43, 0.82],
    [2.41, 0.84, 0.09, 0.96, 0.72, 1.13],
    [-2.46, 0.65, 0.16, 0.91, 0.65, 0.87],
  ]) {
    muscle.grid(10, 28, (u, t) => {
      const w = u * 2 - 1,
        v = start + t * (end - start),
        arch = Math.sin(Math.PI * t);
      const a =
        angle + turn * (t - 0.46) + span * w * arch ** 0.45 + 0.13 * Math.sin(t * 5 + angle);
      const lift =
        height * arch ** 0.7 * (1 - w * w) ** 0.66 * (1 + 0.14 * Math.sin(w * 9 + v * 4)) - 0.12;
      return [surface(a, v, lift), "#ffffff", 0.11 + 0.18 * (1 - w * w) + 0.2 * (1 - t)];
    });
  }
  // One main descending vessel with forks, smaller tributaries along the sides.
  for (const [angle, turn, end, radius] of [
    [-0.26, 0.98, 0.12, 0.34],
    [0.98, 0.46, 0.31, 0.22],
    [-1.42, 0.84, 0.24, 0.28],
    [2.28, -1.23, 0.1, 0.36],
    [-2.8, 0.85, 0.39, 0.2],
  ]) {
    const path = (t: number) =>
      angle + turn * t + 0.17 * Math.sin(6 * t + angle) + 0.053 * Math.sin(16 * t);
    for (const [start, length, bend, size] of [
      [0, 1, 0, 1],
      [0.34, 0.51, -0.47, 0.55],
      [0.55, 0.29, 0.43, 0.34],
      [0.25, 0.25, -0.28, 0.26],
    ]) {
      const cord: [...Point, number][] = [];
      for (let i = 0; i <= 24; i++) {
        const f = i / 24,
          t = start + length * f;
        const r = radius * size * (1 - f) ** 0.74 * (1 + 0.12 * Math.sin(t * 31));
        cord.push([...surface(path(t) + bend * f, 0.94 - t * (0.94 - end), 0.12 * r), r]);
      }
      muscle.sweep("#474747", cord, 6);
    }
  }

  for (const [a, spread, width] of [
    [-0.72, 31, 2.4],
    [0.59, 39, 2.05],
    [1.68, 27, 1.76],
    [-1.73, 44, 1.91],
    [2.63, 31, 2.14],
    [-2.69, 23, 1.42],
  ]) {
    const branch: [...Point, number][] = [];
    const turn = (rand() - 0.5) * 1.46;
    for (let i = 0; i <= 22; i++) {
      const t = i / 22,
        d = 3 + spread * t ** 1.82;
      const theta = a + turn * t + 0.17 * Math.sin(t * 8 + a);
      branch.push([
        d * Math.sin(theta),
        2.1 + 32 * t - 2.7 * Math.sin(t * 6 + a) * t,
        d * Math.cos(theta) * 0.75,
        width * (0.99 - 0.53 * t + 0.085 * Math.sin(14 * t + a)),
      ]);
    }
    roots.sweep("#393939", branch, 12);
    roots.sweep(
      "#585858",
      branch.map(([x, y, z, r], i) => [
        x + Math.sin(a + i * 0.14) * r * 0.92,
        y + 0.19 * r,
        z + Math.cos(a + i * 0.14) * r * 0.92,
        r * 0.29,
      ]),
      6,
    );
  }

  const flesh = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      cuts: { value: 0 },
      spared: { value: 0 },
      grain: { value: weather },
    },
    vertexColors: true,
    side: DoubleSide,
    vertexShader: `
      uniform float time,cuts;
      varying vec3 p,m,eye;
      varying float thickness,pulse;
      void main(){
        p=position;
        thickness=color.r;
        float down=clamp((6.-p.y)/13.,0.,1.);
        float phase=time*2.4-down*.69;
        pulse=(pow(max(0.,sin(phase)),6.)+.5*pow(max(0.,sin(phase-.9)),8.))*(1.-cuts/3.);
        vec3 pos=p;
        pos.xz*=1.+pulse*.054*down;
        pos.y+=pulse*.61*down;
        vec4 seen=modelViewMatrix*vec4(pos,1.);
        eye=-seen.xyz;
        m=normalMatrix*normal;
        gl_Position=projectionMatrix*seen;
      }`,
    fragmentShader: `
      uniform sampler2D grain;
      uniform float cuts,spared;
      varying vec3 p,m,eye;
      varying float thickness,pulse;
      vec3 field(vec2 q){return texture2D(grain,q/256.).rgb;}
      void main(){
        vec2 q=vec2(p.x+.42*p.y-.51*p.z+.46*sin(.59*p.y),p.y+.37*p.z);
        vec3 cloud=field(q*.83);
        q+=cloud.rg*.44;
        vec3 tissue=field(q*vec2(4.,1.4));
        vec3 strand=field(q*vec2(29.,3.4)+tissue.xy);
        float fibre=dot(strand,vec3(.48,.31,.21))-.5;
        float density=.64*cloud.r+.27*tissue.g+.09*strand.b;
        vec3 N=normalize(m);
        vec3 V=normalize(eye);
        if(dot(N,V)<0.)N=-N;
        N=normalize(N+vec3(tissue.xy-.5,0.)*.16+vec3(fibre,-fibre,0.)*.23);
        float face=max(0.,dot(N,V));
        float wet=max(0.,dot(N,normalize(V+vec3(-.69,.67,-.23))));
        float rim=1.-face;
        float top=smoothstep(2.,16.,p.y);
        float light=.48+.32*N.y-.19*N.x+.23*cloud.b+.23*fibre;
        vec3 c=mix(vec3(.051,.012,.023),vec3(.245,.061,.041),density)*light;
        c*=.39+thickness*.64;
        c+=vec3(.44,.49,.59)*(.23*pow(wet,13.)+1.6*pow(wet,118.)+.25*rim*rim)*(.26+tissue.b);
        c=mix(c,vec3(.048,.026,.057),top*.69);
        vec2 center=vec2(p.x+.45-.34*p.y,p.y+1.25);
        float core=exp(-dot(center*center,vec2(.068,.056)));
        float warmth=core*(.44+1.21*density+.14*fibre)*(.23+.77*face);
        float depth=thickness*warmth;
        float farLight=smoothstep(39.,147.,length(eye));
        float energy=(1.+pulse*.48+spared*.47)*(1.-cuts/3.);
        c+=energy*(vec3(.65,.087,.014)*warmth*sqrt(thickness)
            +vec3(2.6,.89,.12)*depth*depth+vec3(1.,.51,.1)*farLight*2.*thickness);
        for(int i=0;i<3;i++){
          float g=float(i);
          float seam=abs(p.y+3.1-g*2.85+p.x*(.47-g*.43)+density*.39);
          if(g<cuts)c=mix(c,vec3(.032,.009,.014),1.-smoothstep(.035,.21,seam));
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const bloom = halo(glow(), 27, "#ff9b37");
  bloom.position.z = 6.6;
  bloom.renderOrder = 3;
  const drop = new Sculpt();
  drop.loft("#ffd379", [
    [0, 0, 0],
    [0.08, 0.132, 0.132],
    [0.21, 0.17, 0.17],
    [0.48, 0.094, 0.094],
    [1, 0, 0],
  ]);
  const tear = drop.mesh(new MeshBasicMaterial({ vertexColors: true, fog: false }));
  const glint = halo(glow(), 1.36, "#ffaf3d");
  tear.add(glint);
  root.add(muscle.mesh(flesh), bloom, tear);
  reflect(root);
  const wood = roots.mesh(flesh);
  wood.castShadow = false;
  wood.position.copy(HEART);
  scene.add(root, wood);
  return (beat: number, cuts: number, time: number, spared: boolean, eye: Vector3) => {
    flesh.uniforms.time.value = time;
    flesh.uniforms.spared.value = Number(spared);
    flesh.uniforms.cuts.value = cuts;
    const far = Math.min(1, Math.max(0, (eye.distanceTo(HEART) - 45) / 117));
    bloom.material.opacity = (spared ? 0.49 : 0.067 + beat * 0.064 + far * 0.52) * (1 - cuts / 3);
    tear.visible = cuts < 3;
    tear.position.set(-2.45, -7.7 - 7.5 * ((time * 0.51) % 1) ** 2, -0.13);
  };
}
