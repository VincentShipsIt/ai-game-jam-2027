import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Inside } from "../sim/inside";
import {
  BUD,
  type Crust,
  MOUTH,
  OUTLET,
  PASSAGE,
  type Pillar,
  type Place,
  ROOM,
} from "../sim/shaft";
import type { ShaftFight } from "../sim/shaft-fight";
import { T } from "../sim/tuning";
import { Debris } from "./effects";
import { halo } from "./look/coast";
import { type Point, paint, Sculpt, tau } from "./look/sculpt";
import { noise } from "./look/tide";
import { GuardLooks } from "./shaft-guards";
import { glow } from "./shapes";

const { half: W, front: F, back: B, floor: G, roof: R } = ROOM;
const MID = (F + B) / 2;
const DEEP = (F - B) / 2;
/** How far the skin lies outside the walls of the rules. */
const SKIN = 4;
const GATE = (OUTLET.low + OUTLET.high) / 2;
/** Where the gold light comes from. */
const GOLD_AT = new Vector3(BUD.x, BUD.y + 8, BUD.z - 2);

const f1 = (v: number) => `(${v.toFixed(1)})`;
/** The space the shaft and the passage behind it take out of the old hall. */
const HOLLOW = `
float throat(vec3 p){ float t=clamp((${f1(B)}-p.z)/26.,0.,1.); return p.z>${f1(B - 31)}?length(vec2(p.x,p.y-mix(57.,39.,t*t*(3.-2.*t)))):99.; }
bool inShaft(vec3 p){
  if(abs(p.x)<${f1(W + SKIN + 3)}&&p.z<${f1(F + SKIN + 2)}&&p.z>${f1(B - SKIN - 2)}&&p.y>-4.)return true;
  return p.z<=${f1(B)}&&throat(p)<12.;
}`;

/**
 * Makes room for the shaft in the scenery of the hall, which was grown for a flat terrace.
 * Whatever of it stands inside the shaft is left out.
 */
export function makeRoom(scene: Scene) {
  const done = new Set<Material>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as Material;
    if (done.has(m) || o.position.y === -10) return;
    done.add(m);
    if (m instanceof ShaderMaterial) {
      if (!m.fragmentShader.includes("void main(){")) return;
      if ((m.uniforms as Record<string, unknown>).image) return;
      m.vertexShader = `varying vec3 shaftAt;\n${m.vertexShader.replace(
        /void main\(\)\s*\{/,
        "void main(){ shaftAt=(modelMatrix*vec4(position,1.)).xyz;",
      )}`;
      m.fragmentShader = `varying vec3 shaftAt;${HOLLOW}\n${m.fragmentShader.replace(
        "void main(){",
        "void main(){ if(inShaft(shaftAt))discard;",
      )}`;
      return;
    }
    const before = m.onBeforeCompile.bind(m);
    const key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key}-shaft`;
    m.onBeforeCompile = (shader, r) => {
      before(shader, r);
      shader.vertexShader = `varying vec3 shaftAt;\n${shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        #ifdef USE_INSTANCING
        shaftAt=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
        #else
        shaftAt=(modelMatrix*vec4(transformed,1.)).xyz;
        #endif`,
      )}`;
      shader.fragmentShader = `varying vec3 shaftAt;${HOLLOW}\n${shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif(inShaft(shaftAt))discard;",
      )}`;
    };
  });
}

const vec = (v: Vector3) => `vec3(${f1(v.x)},${f1(v.y)},${f1(v.z)})`;
/** Stone, bone and salt of the shaft. Its light is its own: gold from the top, cool from below. */
function stone(time: { value: number }) {
  return new ShaderMaterial({
    side: DoubleSide,
    vertexColors: true,
    uniforms: { time, glow: { value: 1 } },
    vertexShader: `varying vec3 at; varying vec3 nrm; varying vec3 tint;
      void main(){ at=position; nrm=normal; tint=color; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 at; varying vec3 nrm; varying vec3 tint; uniform float time,glow; ${noise} ${HOLLOW}
    void main(){
      if(at.z>${f1(F + SKIN)}&&abs(at.x)<${f1(MOUTH.half + 1)}&&at.y<${f1(MOUTH.top)}&&at.y>${f1(G + 0.3)})discard;
      if(at.z<${f1(B - 3)}&&throat(at)<10.)discard;
      vec3 eye=cameraPosition-at; float far=length(eye); eye/=far;
      vec3 N=normalize(nrm); if(dot(N,eye)<0.)N=-N;
      vec3 an=abs(N);
      vec2 q=an.y>.65?at.xz:(an.x>an.z?at.zy:at.xy);
      float grain=n(q*.4)*.55+n(q*1.6)*.3+n(q*5.)*.15;
      float strata=smoothstep(.35,.65,n(vec2(q.x*.12,at.y*1.1+grain*2.5)));
      vec3 base=tint*(.65+.6*grain);
      float top=smoothstep(.6,.85,N.y);
      base*=mix(.8+.35*strata,1.,top);
      if(top>0.){
        vec2 cell=at.xz*.38+grain*.5; vec2 id=floor(cell); float d1=8.,d2=8.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 k=id+vec2(float(i),float(j));
          float d=length(k+.15+.7*vec2(h(k),h(k+31.))-cell);
          d2=min(d2,max(d1,d)); d1=min(d1,d);
        }
        base*=mix(1.,.7+.3*smoothstep(.0,.07,d2-d1)+.15*(1.-d1),top);
      }
      vec3 toGold=${vec(GOLD_AT)}-at; float d=length(toGold); vec3 L=toGold/d;
      float gold=max(0.,dot(N,L)*.8+.2)*glow*(1.3/(1.+d*d*.0016));
      vec3 key=normalize(vec3(-.45,.8,.4));
      float sky=max(0.,dot(N,key));
      float up=smoothstep(${f1(G)},${f1(R)},at.y);
      vec3 light=vec3(.10,.12,.2)*(.65+.35*N.y)+vec3(.32,.36,.5)*sky*(.6+.6*up)+vec3(1.,.6,.25)*gold;
      light+=vec3(.05,.07,.12)*max(0.,-N.y);
      vec3 c=base*light;
      float rimL=pow(1.-max(0.,dot(N,eye)),3.);
      c+=vec3(1.,.62,.3)*rimL*.12*up*glow;
      c=mix(c,mix(vec3(.035,.04,.075),vec3(.16,.09,.08),up),(1.-exp(-far*far*.00012))*.8);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
}

function skin(time: { value: number }) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { time },
    vertexShader: `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 p; uniform float time; ${noise}
    void main(){
      if(p.z>${f1(F)}&&abs(p.x)<${f1(MOUTH.half + 1)}&&p.y<${f1(MOUTH.top + 1)}&&p.y>${f1(G - 3)})discard;
      if(p.z<${f1(B)}&&length(vec2(p.x,p.y-${f1(GATE)}))<${f1(OUTLET.half + 1.5)})discard;
      vec2 u=vec2((p.x+p.z)*.11,p.y*.13);
      u+=vec2(n(u*.8),n(u*.7+9.))*1.6;
      float vein=abs(n(u*1.3)-.5);
      float fine=abs(n(u*3.1)-.5);
      float up=smoothstep(${f1(G)},${f1(R)},p.y);
      vec3 c=mix(vec3(.03,.035,.07),vec3(.2,.06,.09),up*(.4+n(u*.6)));
      c*=.5+.5*smoothstep(.0,.14,vein);
      c*=.75+.25*smoothstep(.0,.1,fine);
      float run=smoothstep(.6,.85,n(vec2(u.x*3.,p.y*.04)))*smoothstep(.35,.7,n(u*2.));
      c=mix(c,vec3(.22,.24,.3)*(.5+.7*up),run*.5);
      float pulse=pow(.5+.5*sin(time*2.4-p.y*.08),6.);
      float gold=exp(-distance(p,vec3(${f1(GOLD_AT.x)},${f1(GOLD_AT.y)},${f1(GOLD_AT.z)}))*.05);
      c+=vec3(1.,.52,.18)*gold*.6*(.45+.55*(1.-smoothstep(.0,.12,vein)))*(.8+.3*pulse);
      float d=distance(p,cameraPosition);
      c=mix(c,vec3(.07,.07,.12),1.-exp(-d*d*.00005));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
}

/** A point on the rounded wall around the room. `a` goes around, `out` pushes outward. */
function around(a: number, y: number, out: number): Point {
  const s = Math.sin(a);
  const c = Math.cos(a);
  const k = 1 / (Math.abs(s) ** 16 + Math.abs(c) ** 16) ** (1 / 16);
  const dome = Math.min(1, Math.max(0, (y - (R - 4)) / 20));
  const shrink = Math.sqrt(Math.max(0, 1 - dome * dome));
  return [s * k * (W + out) * shrink, y, MID + c * k * (DEEP + out) * shrink];
}

const BONE = "#a8988a";
const BARK = "#4a3434";
type Limb = [number, number, number, number];
const wave = (x: number, y: number) =>
  Math.sin(x * 1.7 + y * 0.9) * 0.5 +
  Math.sin(x * 0.63 - y * 1.31 + 1) * 0.35 +
  Math.sin(x * 3.1 + y * 2.3) * 0.15;

function ledge(s: Sculpt, p: Place, rand: () => number) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  const hx = (p.x1 - p.x0) / 2;
  const hz = (p.z1 - p.z0) / 2;
  const wx = p.x0 <= -W ? -1 : p.x1 >= W ? 1 : 0;
  const wz = p.z0 <= B ? -1 : 0;
  const n = 56;
  const seed = cx * 0.37 + cz * 0.11;
  // The outline keeps close to the box of the rules, with worn corners and a wavy lip.
  const edge = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * tau;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    const k = 1 / (Math.abs(sx) ** 7 + Math.abs(sz) ** 7) ** (1 / 7);
    const wob = 1 + 0.035 * wave(a * 3 + seed, seed);
    return { x: sx * k * hx * wob, z: sz * k * hz * wob, a };
  });
  const stretch = (x: number, z: number): [number, number] => [
    wx && (x - cx) * wx > 0 ? x + wx * (((x - cx) * wx) / hx) ** 2 * (SKIN + 4) : x,
    wz && z < cz ? z - ((cz - z) / hz) ** 2 * (SKIN + 4) : z,
  ];
  if (p.stuff === "root") {
    for (let i = 0; i < 9; i++) {
      const path: Limb[] = [];
      const lane = ((i % 5) - 2) / 2;
      for (let j = 0; j <= 18; j++) {
        const t = j / 18;
        const x = p.x0 - 4 + (p.x1 - p.x0 + 8) * t;
        const end = Math.abs(t - 0.5) * 2;
        const tw = Math.sin(t * 7 + i * 1.9);
        const deep = i >= 5 ? 1 : 0;
        path.push([
          x,
          p.top - 0.75 - deep * 1.1 - end ** 4 * (2 + deep * 4) + tw * 0.12,
          cz + lane * (hz - 0.9) * (1 - deep * 0.4) * (1 + end ** 3 * 0.6) + tw * 0.5,
          0.85 + end ** 3 * 0.8 - deep * 0.1,
        ]);
      }
      s.sweep(["#6a5046", "#54403c", "#7a5e50"][i % 3], path, 7);
    }
    for (let i = 0; i < 16; i++) {
      const x = p.x0 + rand() * (p.x1 - p.x0);
      const z = cz + (rand() - 0.5) * hz * 1.6;
      const l = 1.5 + rand() * 4;
      s.sweep(
        BARK,
        [
          [x, p.top - 1.6, z, 0.25],
          [x + 0.5, p.top - 1.6 - l * 0.5, z + 0.3, 0.15],
          [x + 0.3, p.top - 1.6 - l, z, 0],
        ],
        4,
      );
    }
    return;
  }
  if (p.stuff === "rib") {
    // A knuckle of fused bone.
    const rows = 12;
    s.grid(n, rows + 2, (_u, _v, i, j) => {
      const e = edge[i % n];
      const t = Math.min(1, j / rows);
      const y = G - 1 + t * (p.thick + 1);
      const flute =
        1 + 0.05 * Math.sin(e.a * 9 + t * 3) + 0.06 * (1 - t) ** 3 - 0.05 * Math.sin(t * Math.PI);
      const k = j <= rows ? (j === rows ? 0.97 : flute) : j === rows + 1 ? 0.6 : 0;
      const [x, z] = stretch(cx + e.x * k, cz + e.z * k);
      return [
        [x, y, z],
        j >= rows ? "#8f8a92" : t < 0.3 ? "#5d5866" : "#9c918c",
        0.75 + 0.3 * Math.sin(e.a * 9 + t * 3),
      ];
    });
    return;
  }
  // A shelf like a bracket fungus: flat on top, swelling under the lip, drawn back into the wall.
  const ax = wx ? wx * (W + 2) : cx;
  const az = wz && !wx ? B - 2 : cz;
  const rings: [number, number, number, string][] = [
    [p.thick + 9, 0.1, 1, "#2a2a38"],
    [p.thick + 6, 0.35, 0.8, "#33333f"],
    [p.thick + 3.6, 0.6, 0.55, "#3e3d4c"],
    [p.thick + 1.8, 0.8, 0.3, "#4c4a5a"],
    [p.thick + 0.5, 0.93, 0.1, "#5f5c6c"],
    [1.2, 1.02, 0, "#7d7a88"],
    [0.4, 1.03, 0, "#a9a8b4"],
    [0, 0.99, 0, "#9c9caa"],
    [0, 0.7, 0, "#84849a"],
    [0, 0.35, 0, "#7c7c90"],
    [0, 0, 0, "#7c7c90"],
  ];
  s.grid(n, rings.length - 1, (_u, _v, i, j) => {
    const e = edge[i % n];
    const [drop, k, pull, tone] = rings[j];
    const gill = j < 6 ? 1 + 0.06 * Math.sin(e.a * 14 + seed) * (1 - j / 7) : 1;
    let x = cx + e.x * k * gill;
    let z = cz + e.z * k * gill;
    x += (ax - x) * pull;
    z += (az - z) * pull;
    [x, z] = stretch(x, z);
    const y = p.top - drop - (j < 6 ? wave(e.a * 4 + seed, j) * 0.7 : 0);
    return [[x, y, z], tone, 0.85 + 0.15 * Math.sin(e.a * 14 + seed)];
  });
  for (let i = 0; i < n; i += 1) {
    const e = edge[i];
    if (rand() < 0.6 || (wx && e.x * wx > hx * 0.5) || (wz && e.z < -hz * 0.5)) continue;
    const l = 0.8 + rand() ** 2 * 3;
    const x = cx + e.x * 0.95;
    const z = cz + e.z * 0.95;
    const r = 0.25 + rand() * 0.3;
    s.sweep(
      "#c8cede",
      [
        [x, p.top - 1, z, r],
        [x, p.top - 2.2, z, r * 0.8],
        [x, p.top - 2.2 - l, z, 0],
      ],
      5,
    );
  }
}

/** A curved bone from `a` through `b` to `c`. */
function bone(
  s: Sculpt,
  a: Point,
  b: Point,
  c: Point,
  r0: number,
  r1: number,
  tone = BONE,
  flat = 1,
) {
  const N = 16;
  const pts: Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = 1 - t;
    pts.push(
      new Vector3(
        ...([0, 1, 2].map((k) => u * u * a[k] + 2 * u * t * b[k] + t * t * c[k]) as Point),
      ),
    );
  }
  const side = new Vector3();
  const up = new Vector3();
  const dir = new Vector3();
  const ref = new Vector3(0.3, 0.1, 1).normalize();
  s.grid(8, N, (u, v, _i, j) => {
    dir.subVectors(pts[Math.min(N, j + 1)], pts[Math.max(0, j - 1)]).normalize();
    side.crossVectors(dir, ref).normalize();
    up.crossVectors(side, dir);
    const r = (r0 + (r1 - r0) * v) * (1 + 0.12 * Math.sin(v * 23 + a[2]));
    const ang = u * tau;
    const q = pts[j]
      .clone()
      .addScaledVector(side, Math.cos(ang) * r)
      .addScaledVector(up, Math.sin(ang) * r * flat);
    return [q.toArray() as Point, tone, 0.7 + 0.35 * Math.sin(ang) + 0.1 * Math.sin(v * 40)];
  });
}

function grow(fight: ShaftFight) {
  const s = new Sculpt();
  const rand = random(12);
  s.grid(22, 34, (u, v) => {
    const x = (u * 2 - 1) * (W + SKIN + 2);
    const z = F + SKIN + 2 - v * (DEEP * 2 + SKIN * 2 + 4);
    const edge = Math.max(Math.abs(x) - W, Math.abs(z - MID) - DEEP, 0);
    const open = z > F && Math.abs(x) < MOUTH.half + 2;
    return [
      [x, G + (open ? 0 : edge * 0.7), z],
      wave(x * 0.3, z * 0.3) > 0.1 ? "#8a8fa4" : "#6c7088",
      1,
    ];
  });
  for (const p of fight.shaft.places)
    if (p.stuff !== "floor" && p.stuff !== "salt") ledge(s, p, rand);

  // Great ribs bow out of the floor and arch over toward the middle.
  for (let i = 0; i < 7; i++) {
    const z = F - 6 - i * 11 + (rand() - 0.5) * 3;
    for (const side of [-1, 1]) {
      const lean = (rand() - 0.5) * 8;
      const r = 2.6 + rand() * 1.2;
      bone(
        s,
        [side * (W + 1), G - 3, z],
        [side * (W + 10), G + 48, z + lean],
        [side * (4 + rand() * 6), R + 8 + rand() * 6, z + lean - 6],
        r,
        0.6,
        i % 2 ? BONE : "#978a84",
        0.6,
      );
      bone(
        s,
        [side * (W + 2), G + 20 + rand() * 20, z + 3],
        [side * (W + 6), G + 50, z + 9],
        [side * (W - 4), R + 2, z + 12],
        1.3,
        0.2,
        "#8a7d7c",
        0.7,
      );
    }
  }
  for (const [z, dir] of [
    [F, 1],
    [B, -1],
  ] as const)
    for (const side of [-1, 1]) {
      bone(
        s,
        [side * 13, G - 3, z + dir],
        [side * 20, G + 40, z + dir * 6],
        [side * 6, R + 10, z - dir * 8],
        2.8,
        0.6,
        BONE,
        0.7,
      );
      bone(
        s,
        [side * 19, G - 3, z + dir * 2],
        [side * 12, G + 30, z + dir * 5],
        [side * 16, R, z - dir * 4],
        1.6,
        0.4,
        "#8a7d7c",
        0.7,
      );
    }
  // Roots wander over the walls.
  for (let i = 0; i < 34; i++) {
    const a0 = rand() * tau;
    const y0 = G + 25 + rand() * 60;
    const len = 18 + rand() * 35;
    const drift = (rand() - 0.5) * 0.5;
    const path: Limb[] = [];
    const thick = 0.7 + rand() * 1.1;
    for (let j = 0; j <= 14; j++) {
      const t = j / 14;
      const [x, y, z] = around(
        a0 + Math.sin(t * 6 + i) * 0.05 + t * drift,
        y0 - t * len,
        1 + Math.sin(t * 8 + i) * 0.8,
      );
      if (z > F - 3 && Math.abs(x) < MOUTH.half + 4 && y < MOUTH.top + 4) break;
      if (z < B + 3 && Math.hypot(x, y - GATE) < 13) break;
      path.push([x, y, z, thick * (1 - t * 0.95)]);
    }
    if (path.length > 4) s.sweep(i % 2 ? BARK : "#3c2c34", path, 6);
  }
  // Salt in clusters on the walls and under the roof.
  for (let i = 0; i < 46; i++) {
    const a = rand() * tau;
    const y = G + 6 + rand() * (R - G - 6);
    const [x, , z] = around(a, y, 1.2);
    if (Math.abs(x) < 13 && (y < MOUTH.top + 4 || Math.abs(y - GATE) < 14)) continue;
    for (let k = 0; k < 4; k++) {
      const l = 1.5 + rand() * 5;
      const r = 0.4 + rand() * 0.8;
      const ox = x + (rand() - 0.5) * 3;
      const oz = z + (rand() - 0.5) * 3;
      s.sweep(
        k % 2 ? "#aeb6c6" : "#cdd3df",
        [
          [ox, y + 1.5, oz, r * 1.2],
          [ox, y - l * 0.3, oz, r * 0.8],
          [ox, y - l, oz, 0],
        ],
        5,
      );
    }
  }
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * W * 1.9;
    const z = MID + (rand() - 0.5) * DEEP * 1.9;
    if (Math.hypot(x - GOLD_AT.x, z - GOLD_AT.z) < 14) continue;
    const l = 4 + rand() * 10;
    const r = 1 + rand() * 1.8;
    s.sweep(
      "#b9c0cf",
      [
        [x, R + 14, z, r * 1.8],
        [x, R + 3, z, r],
        [x + 0.3, R + 3 - l * 0.7, z, 0],
      ],
      6,
    );
  }
  // Knots to hook.
  for (const k of fight.shaft.solids) {
    if (k.stuff !== "knot") continue;
    const { x, y, z } = k.box.pos;
    const ox = Math.abs(x) > W - 3 ? Math.sign(x) : 0;
    const oz = ox ? 0 : z > MID ? 1 : -1;
    s.oval("#6b4c40", [x, y, z], 1.9, 1.9, 1.9, 8);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7;
      bone(
        s,
        [x + ox * 6 + oz * Math.cos(a) * 7, y + Math.sin(a) * 8, z + oz * 6 + ox * Math.cos(a) * 7],
        [x + ox * 2, y + Math.sin(a) * 3, z + oz * 2],
        [x, y, z],
        1.1,
        0.6,
        BARK,
      );
    }
  }
  // Each hanging pillar grows from the underside of a ledge or from a root out of the wall.
  for (const p of fight.shaft.pillars) {
    const { x, y, z } = p.home;
    s.oval("#aab2c2", [x, y + 0.5, z], 2, 1.1, 2, 8);
    if (fight.shaft.touching(new Vector3(x, y + 0.5, z), 0)) continue;
    const toSide = W - Math.abs(x) < z - B;
    for (let k = 0; k < 3; k++) {
      const o = (k - 1) * 5;
      const from: Point = toSide
        ? [Math.sign(x) * (W + 5), y + 12 + k * 4, z + o]
        : [x + o, y + 12 + k * 4, B - 5];
      bone(
        s,
        from,
        [(from[0] + x) / 2, y + 3 + k, (from[2] + z) / 2],
        [x, y + 0.8, z],
        1.2,
        0.45,
        k === 1 ? "#5e443c" : BARK,
      );
    }
  }
  // Roots that hold the bud.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * tau;
    bone(
      s,
      [BUD.x, BUD.y + 2.4, BUD.z],
      [BUD.x + Math.sin(a) * 3, BUD.y + 14, BUD.z + Math.cos(a) * 3],
      [BUD.x + Math.sin(a) * 16, R + 12, BUD.z + Math.cos(a) * 12],
      0.35,
      1.6,
      i % 2 ? "#6a4a40" : BARK,
    );
  }
  const lip = (z: number, cy: number, rx: number, ry: number, from: number, to: number) => {
    const path: Limb[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = from + ((to - from) * i) / 28;
      path.push([
        Math.sin(a) * rx,
        cy + Math.cos(a) * ry,
        z + Math.sin(i * 1.3) * 0.6,
        2.2 + Math.sin(i * 2.1) * 0.5,
      ]);
    }
    s.sweep("#6e4048", path, 8);
  };
  lip(F + 2, G + 6, MOUTH.half + 3, MOUTH.top - G - 3, -1.9, 1.9);
  lip(B - 1.5, GATE, OUTLET.half + 3, 11, 0, tau);
  // The outer hide, seen from the halls before and after.
  s.grid(56, 16, (u, v) => {
    const y = -12 + v * (R + 32);
    const [x, , z] = around(u * tau, y, SKIN + 3 + wave(u * 40, v * 8) * 1.5);
    return [[x, y, z], v < 0.25 ? "#34303c" : "#54404c", 0.8 + 0.2 * wave(u * 30, v * 9)];
  });
  return s;
}

function crustGeometry() {
  const s = new Sculpt();
  const rand = random(4);
  const n = 16;
  const cut = Array.from({ length: n }, () => rand());
  s.grid(n, 5, (u, _v, i, j) => {
    const a = u * tau + Math.PI / 4;
    const rx = Math.sin(a);
    const rz = Math.cos(a);
    const k = 1 / Math.max(Math.abs(rx), Math.abs(rz));
    const c = cut[i % n];
    const sc = [0, 0.4, 0.8, 1.04, 1, 0][j];
    const y = [-1.1, -0.8 - c * 1.3, -0.5 - c * 0.7, -0.25, 0, 0][j];
    return [
      [rx * k * sc, y, rz * k * sc],
      ["#6d7790", "#8791a8", "#a4adc2", "#c9d0de", "#dfe4ee", "#d5dbe8"][j],
      0.92 + c * 0.1,
    ];
  });
  return s.geometry();
}

function crustMaterial() {
  const m = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    side: DoubleSide,
    roughness: 0.5,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 wear; varying vec2 worn; varying vec3 here;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nworn=wear; here=(instanceMatrix*vec4(position,1.)).xyz;",
    )}`;
    shader.fragmentShader = `varying vec2 worn; varying vec3 here;${noise}\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 cell=here.xz*.9; vec2 id=floor(cell); float d1=8.,d2=8.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 k=id+vec2(float(i),float(j));
          float d=length(k+.2+.6*vec2(h(k),h(k+31.))-cell);
          d2=min(d2,max(d1,d)); d1=min(d1,d);
        }
        float seam=1.-smoothstep(.0,.03+worn.x*.12,d2-d1);
        diffuseColor.rgb*=1.-seam*(.12+.8*worn.x);
        float crack=seam*smoothstep(.1,.5,worn.x);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.12,.14,.2)+vec3(1.,.25,.1)*crack*(.5+worn.y*2.5);`,
      )}`;
  };
  return m;
}

function pillarGeometry(long: number, seed: number) {
  const s = new Sculpt();
  const rand = random(seed);
  const spike = (x: number, z: number, r: number, l: number, y0: number) =>
    s.loft(
      "#f2f5fa",
      [
        [y0 - l, 0, 0, x, z],
        [y0 - l * 0.6, r * 0.55, r * 0.55, x, z],
        [y0 - l * 0.25, r, r, x, z],
        [y0 - 0.9, r * 0.8, r * 0.8, x, z],
        [y0, r * 0.3, r * 0.3, x, z],
      ],
      7,
    );
  spike(0, 0, 1.35, long, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * tau + rand();
    spike(
      Math.sin(a) * 0.9,
      Math.cos(a) * 0.9,
      0.5 + rand() * 0.3,
      long * (0.3 + rand() * 0.4),
      -0.8,
    );
  }
  return s.geometry();
}

const m4 = new Matrix4();
const o3 = new Object3D();

export class ShaftLook {
  private readonly time = { value: 0 };
  private readonly stone: ShaderMaterial;
  private readonly crusts: InstancedMesh;
  private readonly wear: InstancedBufferAttribute;
  private readonly pillars: InstancedMesh;
  private readonly necks: InstancedMesh;
  /** The scenery of the halls around the shaft. */
  private readonly outside = new Group();
  private readonly mouth: Mesh;
  private readonly outlet: Mesh;
  private readonly beam: ShaderMaterial;
  private readonly fire = halo(glow(), 40, "#ffb347");
  private readonly light = new PointLight("#ffb45a", 250, 70, 1.4);
  private readonly motes: Points;
  private readonly chips = new Debris(160, "#c9cfdb", 20);
  readonly guards: GuardLooks;
  private readonly group = new Group();
  private shut = 0;
  private opened = 0;
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(
    scene: Scene,
    private readonly fight: ShaftFight,
    detail: boolean,
  ) {
    makeRoom(scene);
    for (const o of [...scene.children])
      if (!("isLight" in o) && o.type !== "Object3D") this.outside.add(o);
    scene.add(this.outside);
    const shell = new Sculpt();
    shell.grid(64, 24, (u, v) => [around(u * tau, G - 6 + v * (R + 22 - G), SKIN + 1.5), "#fff"]);
    this.group.add(new Mesh(shell.geometry(), skin(this.time)));

    this.stone = stone(this.time);
    const mesh = new Mesh(grow(fight).geometry(), this.stone);
    mesh.castShadow = false;
    this.group.add(mesh);

    // The passage down to the heart.
    const tube = new Sculpt();
    const curve = new CatmullRomCurve3([
      new Vector3(0, GATE, B - 1),
      ...PASSAGE.slice(1),
      new Vector3(0, 37, PASSAGE[3].z - 3),
    ]);
    const pts = curve.getSpacedPoints(20);
    tube.grid(20, 20, (u, v, _i, k) => {
      const dir = curve.getTangentAt(v);
      const up = new Vector3(1, 0, 0).cross(dir).normalize();
      const r = 11.5 + Math.sin(k * 1.6) * 0.7;
      const q = pts[k].clone().addScaledVector(up, Math.cos(u * tau) * r);
      q.x += Math.sin(u * tau) * r;
      return [q.toArray() as Point, k % 3 ? "#7a5046" : "#a07a60", 1];
    });
    const passage = tube.mesh(
      new MeshStandardMaterial({
        vertexColors: true,
        side: DoubleSide,
        emissive: "#24140a",
        roughness: 0.9,
      }),
    );
    passage.castShadow = false;
    this.group.add(passage);

    const fold = (rx: number, ry: number) => {
      const s = new Sculpt();
      s.grid(24, 6, (u, v) => {
        const a = u * tau;
        return [
          [Math.sin(a) * rx * v, Math.cos(a) * ry * v, Math.sin(a * 8) * 0.5 * v + (1 - v) * 1.5],
          v < 0.5 ? "#8a4c55" : "#5e3640",
          0.8 + 0.3 * Math.sin(a * 8),
        ];
      });
      const f = s.mesh(paint());
      f.castShadow = false;
      this.group.add(f);
      return f;
    };
    this.mouth = fold(MOUTH.half + 4, 17);
    this.mouth.position.set(0, G + 10, F + 1.5);
    this.outlet = fold(OUTLET.half + 4, 12);
    this.outlet.position.set(0, GATE, B - 1.5);

    const count = fight.shaft.crusts.length;
    const geo = crustGeometry();
    this.wear = new InstancedBufferAttribute(new Float32Array(count * 2), 2);
    geo.setAttribute("wear", this.wear);
    this.crusts = new InstancedMesh(geo, crustMaterial(), count);
    this.crusts.frustumCulled = false;
    this.crusts.receiveShadow = true;
    this.group.add(this.crusts);

    const ice = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.35,
      emissive: "#39414f",
      side: DoubleSide,
    });
    const neckMat = new MeshBasicMaterial({ color: new Color(2.2, 1.5, 0.7) });
    const many = fight.shaft.pillars.length;
    this.pillars = new InstancedMesh(pillarGeometry(8, 3), ice, many);
    this.necks = new InstancedMesh(
      new CylinderGeometry(0.55, 0.75, 0.7, 8).translate(0, -0.5, 0),
      neckMat,
      many,
    );
    this.pillars.frustumCulled = this.necks.frustumCulled = false;
    this.group.add(this.pillars, this.necks);

    // Gold light falls from the top through the whole height.
    this.beam = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { time: this.time, strength: { value: 1 } },
      vertexShader: `varying vec2 q; varying float rim; varying float far;
        void main(){ q=uv; vec4 p=modelViewMatrix*vec4(position,1.); rim=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz))); far=length(p.xyz); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `varying vec2 q; varying float rim; varying float far; uniform float time,strength; ${noise}
        void main(){
          float band=.6+.4*n(vec2(q.x*30.,q.y*3.+time*.25));
          float a=(.1+pow(q.y,1.8))*band*smoothstep(.0,.8,rim)*smoothstep(10.,40.,far)*strength*.35;
          gl_FragColor=vec4(vec3(1.,.66,.28)*a,a);
        }`,
    });
    const tall = R + 12 - G;
    const beam = new Mesh(new CylinderGeometry(4, 9, tall, 32, 1, true), this.beam);
    beam.position.set(BUD.x, G + tall / 2, BUD.z + 6);
    beam.rotation.x = -0.1;
    const core = halo(glow(), 14, "#ffe0a0");
    core.material.color.multiplyScalar(1.3);
    this.fire.add(core);
    core.scale.setScalar(0.4);
    this.fire.position.copy(GOLD_AT);
    this.light.position.set(BUD.x, BUD.y + 4, BUD.z + 8);
    this.group.add(beam, this.fire);
    // Beside the group, so that hiding the shaft leaves the number of lights as it is.
    if (detail) scene.add(this.light);

    const rand = random(8);
    const dust = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++)
      dust.set([(rand() - 0.5) * W * 2, G + rand() * (R - G), B + rand() * DEEP * 2], i * 3);
    this.motes = new Points(
      new BufferGeometry().setAttribute("position", new BufferAttribute(dust, 3)),
      new PointsMaterial({
        map: glow(),
        color: "#ffd28a",
        size: 0.35,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.group.add(this.motes, this.chips.mesh);
    scene.add(this.group);
    this.guards = new GuardLooks(fight);
    this.group.add(this.guards.group);
  }

  /**
   * Scenery added later that belongs to the other halls. Its lights move out to the scene, because
   * a change in the number of lights rebuilds every shader.
   */
  elsewhere(o: Object3D) {
    this.steady(o);
    this.outside.add(o);
  }
  private steady(o: Object3D) {
    const scene = this.group.parent!;
    const lights: Object3D[] = [];
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      if ("isLight" in c) lights.push(c);
    });
    for (const l of lights) scene.attach(l);
  }
  /** Whether the walls hide everything outside. */
  get isClosed() {
    return !this.outside.visible;
  }
  /** The bud of the shaft is larger and hangs from roots of its own. */
  adopt(bud: Object3D) {
    this.steady(bud);
    for (const part of bud.children)
      if (part instanceof Mesh) {
        part.geometry.computeBoundingBox();
        if (part.geometry.boundingBox!.max.y > 10) part.visible = false;
      }
    bud.scale.setScalar(1.3);
  }

  /**
   * Draws everything once, also what only shows later, so that no shader is built in the middle
   * of the fight or on the way out.
   */
  warm(scene: Scene, draw: () => void) {
    const kept: [Object3D, boolean, boolean][] = [];
    scene.traverse((o) => {
      kept.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    draw();
    this.outside.visible = false;
    draw();
    for (const [o, visible, culled] of kept) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }

  burst(at: Vector3, count: number, speed = 9, size = 0.18) {
    this.chips.burst(at, count, speed, size * 0.6, 1);
  }

  draw(hall: Inside, me: Fighter, eye: Vector3, dt: number, time: number) {
    const { shaft } = this.fight;
    this.time.value = time;
    const S = T.inside.salt;
    shaft.crusts.forEach((c: Crust, i) => {
      const { half } = c.solid.box;
      const fell = c.gone > 0 ? S.back - c.gone : 0;
      const grows = c.gone > 0 && c.gone < 1.5 ? 1 - c.gone / 1.5 : 0;
      const shake = c.giving > 0 && !this.isCalm ? Math.sin(time * 60 + i) * 0.08 : 0;
      o3.position.set(c.x + shake, c.top, c.z);
      o3.rotation.set(0, 0, 0);
      let k = 1;
      if (c.gone > 0) {
        if (grows > 0) k = grows;
        else if (fell < 1.2) {
          o3.position.y -= 12 * fell * fell;
          o3.rotation.set(fell * 0.8 * ((i % 3) - 1), 0, fell * 0.6);
          k = 1 - fell / 1.2;
        } else k = 0;
      }
      o3.scale.set(half.x * k, Math.max(0.01, k), half.z * k);
      o3.updateMatrix();
      this.crusts.setMatrixAt(i, m4.copy(o3.matrix));
      this.wear.setXY(
        i,
        grows > 0 ? 0 : c.crack,
        c.giving > 0 ? 0.6 + 0.4 * Math.sin(time * 24) : 0,
      );
    });
    this.crusts.instanceMatrix.needsUpdate = true;
    this.wear.needsUpdate = true;

    shaft.pillars.forEach((p: Pillar, i) => {
      const grows = p.state === "gone" ? Math.max(0, 1 - (S.back - p.clock) / 3) : 1;
      o3.position.set(p.home.x, p.state === "falls" ? p.tip + p.long : p.home.y, p.home.z);
      if (p.state === "trembles" && !this.isCalm) o3.position.x += Math.sin(time * 70) * 0.12;
      o3.rotation.set(0, i * 1.7, 0);
      o3.scale.set(grows, (grows * p.long) / 8, grows);
      o3.updateMatrix();
      this.pillars.setMatrixAt(i, o3.matrix);
      if (p.state !== "hangs" && p.state !== "trembles") o3.matrix.makeScale(0, 0, 0);
      this.necks.setMatrixAt(i, o3.matrix);
    });
    this.pillars.instanceMatrix.needsUpdate = this.necks.instanceMatrix.needsUpdate = true;

    this.shut += ((shaft.mouth.isThere ? 1 : 0) - this.shut) * (1 - Math.exp(-5 * dt));
    this.mouth.visible = this.shut > 0.02;
    this.mouth.scale.set(1, Math.max(0.01, this.shut), 1);
    this.opened += ((hall.buds[1].open ? 1 : 0) - this.opened) * (1 - Math.exp(-2 * dt));
    this.outlet.visible = this.opened < 0.98;
    this.outlet.scale.set(1 + this.opened * 0.2, Math.max(0.01, 1 - this.opened), 1);

    const open = hall.buds[1].open ? 1 : 0;
    this.beam.uniforms.strength.value = 0.8 + open * 0.6;
    this.stone.uniforms.glow.value = 1 + open * 0.3;
    // Bright from afar, gentle up close.
    const far = Math.min(1, Math.max(0.15, (eye.distanceTo(GOLD_AT) - 8) / 40));
    this.fire.material.opacity = (0.7 + open * 0.2 + Math.sin(time * 2.4) * 0.05) * far;
    (this.fire.children[0] as typeof this.fire).material.opacity = far;
    this.motes.position.y = this.isCalm ? 0 : Math.sin(time * 0.3) * 1.5;
    this.chips.update(dt, eye);
    // With both ways shut, nothing of the other halls can be seen from in here.
    // Through the open way out only the passage shows, until you are in it.
    this.outside.visible = !(
      this.fight.isOn &&
      this.shut > 0.9 &&
      !(this.fight.isCarried(me) && me.pos.z < B + 6)
    );
    this.group.visible = hall.area < 2 || me.pos.z > B - 40;
    this.guards.group.visible = hall.area < 2;
    if (hall.area < 2) this.guards.draw(dt, time);
  }
}
