/**
 * The bodies of the guards in the salt shaft. Each breed has one function that takes its size and
 * returns a body to pose. To give a guard another look, replace its entry in `BODIES`.
 */
import {
  type BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  type Object3D,
  ShaderMaterial,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random } from "../../sim/boxes";
import type { Breed } from "../../sim/shaft-guards";
import type { Stage } from "../../sim/stages";
import { noOutline } from "./outfit";
import { Sculpt, tau } from "./sculpt";

/** How a guard holds itself. All from 0 to 1 unless said. */
export interface Pose {
  /** Seconds, for breathing and beating wings. */
  time: number;
  /** Winding up a blow. */
  wind: number;
  /** Sunk down, winding up or spent. */
  sink: number;
  /** Just struck. */
  flinch: number;
  /** Leaning forward, in radians. */
  lean: number;
  /** Rolling sideways, in radians. */
  roll: number;
  /** Beating its wings hard. */
  flutter: number;
  strikes: boolean;
  /** Coming apart. */
  gone: number;
}
/** What state a guard is in. */
export interface Wear {
  stage: Stage;
  /** How far it is worn, 0 to 1. */
  worn: number;
  open: boolean;
  seam: boolean;
  /** A blow just glanced off. */
  blocked: boolean;
  /** Lit up as the next one to fight, 0 to 1. */
  lit: number;
  calm: boolean;
}
export interface GuardBody {
  /** Stands with its feet at the origin and looks along +z. */
  readonly root: Object3D;
  pose(pose: Pose, wear: Wear): void;
}
/** `size` is half the width, half the height and half the depth of the body in the rules. */
export type MakeBody = (size: Vector3) => GuardBody;

const DARK = "#2e2833";
const SHELL = "#d8d2c4";
const SOFT = new Color(1.9, 0.75, 0.25);

/** A curved plate: part of a ball around the origin. */
function plate(
  s: Sculpt,
  color: string,
  r: [number, number, number],
  at: [number, number, number],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  rim = "#e9c27a",
) {
  s.grid(10, 6, (u, v) => {
    const a = a0 + (a1 - a0) * u;
    const b = b0 + (b1 - b0) * v;
    const edge = u === 0 || u === 1 || v === 1;
    return [
      [
        at[0] + Math.sin(a) * Math.cos(b) * r[0],
        at[1] + Math.sin(b) * r[1],
        at[2] + Math.cos(a) * Math.cos(b) * r[2],
      ],
      edge ? rim : color,
      0.7 + 0.4 * v + 0.1 * Math.sin(u * 30),
    ];
  });
}

/** A rough block of crystal. */
function block(
  s: Sculpt,
  color: string,
  [x, y, z]: [number, number, number],
  [w, h, d]: [number, number, number],
  rand: () => number,
) {
  const turn = rand() * 3;
  const cut = Array.from({ length: 5 }, () => 0.75 + rand() * 0.4);
  s.grid(5, 3, (u, _v, i, j) => {
    const a = u * tau + turn;
    const k = [0.5, 1, 0.85, 0.2][j] * cut[i % 5];
    return [
      [x + Math.sin(a) * w * k, y + (j / 1.5 - 1) * h, z + Math.cos(a) * d * k],
      color,
      0.7 + 0.15 * j,
    ];
  });
}

interface Model {
  body: Sculpt;
  /** Armour that cracks and hangs loose. */
  armour: Sculpt;
  /** The soft part that shows where to strike. */
  soft: Sculpt;
  limbs?: { s: Sculpt; at: [number, number, number]; side: number }[];
}

function spitter(): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  // A thin stalk on three legs with a swollen throat.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * tau;
    body.sweep(DARK, [
      [0, 1.3, 0, 0.14],
      [Math.sin(a) * 0.7, 1.1, Math.cos(a) * 0.7, 0.12],
      [Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9, 0.03],
    ]);
  }
  body.sweep(
    DARK,
    [
      [0, 1.2, 0, 0.25],
      [0, 1.9, -0.1, 0.2],
      [0, 2.5, 0.1, 0.22],
    ],
    8,
  );
  body.sweep(
    SHELL,
    [
      [0, 2.5, 0, 0.3],
      [0, 2.6, 0.5, 0.26],
      [0, 2.55, 1.1, 0.12],
    ],
    8,
  );
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * tau;
    plate(armour, "#bfe3e0", [0.62, 0.75, 0.62], [0, 1.9, 0], a, a + 1.0, -0.9, 0.9, "#ffffff");
  }
  soft.oval("#fff", [0, 1.9, 0], 0.45, 0.55, 0.45, 10);
  for (let i = -1; i <= 1; i++)
    body.sweep(
      SHELL,
      [
        [i * 0.15, 2.7, 0, 0.07],
        [i * 0.4, 3.3, -0.4, 0],
      ],
      4,
    );
  return { body, armour, soft };
}

function leaper(): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  // A hard dome over long folded legs and a glowing belly.
  plate(armour, "#6f6a78", [1.7, 1.3, 1.9], [0, 1.5, 0], -Math.PI, Math.PI, 0.05, 1.55, "#cfc6b4");
  for (let i = 0; i < 5; i++)
    armour.sweep(
      "#cfc6b4",
      [
        [0, 2.7 - Math.abs(i - 2) * 0.12, (i - 2) * 0.6, 0.2],
        [0, 3.3 - Math.abs(i - 2) * 0.2, (i - 2) * 0.7 - 0.2, 0],
      ],
      5,
    );
  body.oval(DARK, [0, 1.5, 0], 1.4, 0.5, 1.6, 10);
  body.oval(SHELL, [0, 1.6, 1.7], 0.5, 0.4, 0.5, 8);
  soft.oval("#fff", [0, 1.15, 0], 1.15, 0.45, 1.3, 10);
  for (const side of [-1, 1])
    for (const z of [-0.9, 0.9]) {
      const big = z < 0 ? 1.5 : 1;
      body.sweep(DARK, [
        [side * 1, 1.5, z, 0.25 * big],
        [side * 1.9, 2.6 * (z < 0 ? 1.1 : 0.8), z * 1.3, 0.2 * big],
        [side * 2.1, 0, z * 1.5, 0.05],
      ]);
    }
  return { body, armour, soft };
}

function flier(): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  body.sweep(
    "#e8dccb",
    [
      [0, 1.2, -2.6, 0.05],
      [0, 1.3, -1, 0.4],
      [0, 1.4, 0.3, 0.7],
      [0, 1.4, 1.4, 0.45],
      [0, 1.2, 2.2, 0.1],
    ],
    8,
  );
  for (let i = 0; i < 4; i++)
    plate(
      armour,
      "#f2c14e",
      [0.8 - i * 0.1, 0.7, 0.6],
      [0, 1.45, 0.8 - i * 0.7],
      -1.6,
      1.6,
      0.1,
      1.5,
    );
  soft.oval("#fff", [0, 1.1, 0.3], 0.75, 0.6, 1.3, 8);
  soft.oval("#fff", [0, 1.3, -2.4], 0.3, 0.3, 0.5, 6);
  const limbs = [-1, 1].map((side) => {
    const s = new Sculpt();
    s.sweep(
      DARK,
      [
        [0, 0, 0.3, 0.15],
        [side * 1.6, 0.4, 0.6, 0.12],
        [side * 3.8, 0.1, -0.4, 0.03],
      ],
      5,
    );
    s.grid(8, 4, (u, v) => {
      const x = side * (0.2 + u * 3.6);
      const lead = 0.3 + Math.sin(u * 2.6) * 0.5 - u * 0.6;
      const chord = (2.4 - u * 1.6) * (0.8 + 0.2 * Math.cos(u * 18));
      return [
        [x, Math.sin(u * 3) * 0.4 - v * 0.2, lead - v * chord],
        v > 0.7 ? "#fff0c0" : "#ffb347",
        1.1 + 0.5 * u,
      ];
    });
    return { s, at: [side * 0.5, 1.6, 0.2] as [number, number, number], side };
  });
  return { body, armour, soft, limbs };
}

function shell(): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  // Tall on its legs, a great pale shell in front and a bare, glowing back.
  for (const side of [-1, 1])
    body.sweep(
      DARK,
      [
        [side * 0.6, 1.8, -0.2, 0.35],
        [side * 1, 1, 0.1, 0.3],
        [side * 1, 0, -0.1, 0.25],
      ],
      7,
    );
  body.oval(DARK, [0, 2.5, -0.2], 1.1, 1.2, 0.9, 10);
  body.oval(SHELL, [0, 3.7, 0.1], 0.45, 0.4, 0.5, 8);
  plate(armour, "#e6dcc6", [2.3, 2.1, 1.3], [0, 2.2, 0.3], -1.25, 1.25, -0.75, 1.0, "#c99a4a");
  for (let i = -2; i <= 2; i++)
    armour.sweep(
      "#b8a888",
      [
        [i * 0.7, 0.9, 1.2 - Math.abs(i) * 0.15, 0.12],
        [i * 0.8, 2.2, 1.68 - Math.abs(i) * 0.25, 0.16],
        [i * 0.6, 3.6, 1.1 - Math.abs(i) * 0.15, 0.08],
      ],
      5,
    );
  soft.oval("#fff", [0, 2.6, -0.95], 0.7, 0.85, 0.35, 10);
  soft.oval("#fff", [0, 1.45, -0.1], 0.7, 0.3, 0.6, 8);
  soft.oval("#fff", [0, 3.55, -0.6], 0.4, 0.25, 0.35, 8);
  return { body, armour, soft };
}

function crust(): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  const rand = random(35);

  // The brute: a hunched mass under thick, split blocks of salt, with light in the seams.
  for (const side of [-1, 1]) {
    body.sweep(
      DARK,
      [
        [side * 0.8, 1.5, 0, 0.6],
        [side * 1.05, 0.7, 0.1, 0.5],
        [side * 1.1, 0, 0.1, 0.65],
      ],
      7,
    );
    body.sweep(
      DARK,
      [
        [side * 1.4, 2.9, 0.2, 0.55],
        [side * 2.2, 1.8, 0.6, 0.5],
        [side * 2.2, 0.6, 1.1, 0.6],
      ],
      7,
    );
    block(armour, "#b9c0d0", [side * 2.2, 0.7, 1.1], [0.75, 0.7, 0.75], rand);
    block(armour, "#cdd3e0", [side * 1.7, 3.1, 0.1], [0.8, 0.6, 0.8], rand);
  }
  body.oval(DARK, [0, 2.4, 0], 1.5, 1.35, 1.2, 10);
  soft.oval("#fff", [0, 2.45, 0], 1.56, 1.4, 1.26, 12);
  for (let i = 0; i < 22; i++) {
    const b = -0.6 + (i / 22) * 2.1;
    const a = i * 2.4;
    const r = 0.42 + rand() * 0.16;
    block(
      armour,
      i % 2 ? "#d6dbe6" : "#b4bbcc",
      [Math.sin(a) * Math.cos(b) * 1.5, 2.45 + Math.sin(b) * 1.35, Math.cos(a) * Math.cos(b) * 1.2],
      [r, r, r],
      rand,
    );
  }
  for (let i = 0; i < 5; i++)
    armour.sweep(
      "#e4e8f0",
      [
        [(i - 2) * 0.5, 3.5, -0.4, 0.3],
        [(i - 2) * 0.7, 4.6 - Math.abs(i - 2) * 0.3, -0.9, 0],
      ],
      4,
    );
  body.oval(SHELL, [0, 3.0, 1.35], 0.45, 0.4, 0.35, 6);
  return { body, armour, soft };
}

/** Body, armour, soft parts and wings of one guard in a single mesh. */
function joined(m: Model) {
  const parts: [BufferGeometry, number][] = [
    [m.body.geometry(), 0],
    [m.armour.geometry(), 1],
    [m.soft.geometry(), 2],
  ];
  for (const { s, at, side } of m.limbs ?? [])
    parts.push([s.geometry().translate(...at), side > 0 ? 3 : 4]);
  return mergeGeometries(
    parts.map(([g, k]) => {
      g.deleteAttribute("uv");
      g.setAttribute(
        "part",
        new Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1),
      );
      return g;
    }),
  );
}

function hide() {
  const u = {
    hard: { value: new Color() },
    heat: { value: new Color() },
    loose: { value: new Vector3() },
    beat: { value: 0 },
    seam: { value: 0 },
    rim: { value: new Color() },
  };
  const material = noOutline(
    new ShaderMaterial({
      vertexColors: true,
      side: DoubleSide,
      uniforms: u,
      vertexShader: `attribute float part; uniform vec3 loose; uniform float beat;
        varying vec3 tint; varying vec3 nrm; varying float kind; varying vec3 toEye; varying vec3 own;
        vec2 turn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
        void main(){
          vec3 p=position; vec3 n=normal; kind=part; own=position; tint=color;
          if(part==1.){ p*=1.+loose.x*.08; p.xy=turn(p.xy,loose.y)+vec2(loose.x*.35,-loose.x*.25); n.xy=turn(n.xy,loose.y); }
          if(part>2.5){ float side=part<3.5?1.:-1.; vec2 o=vec2(side*.5,1.6); p.xy=turn(p.xy-o,side*beat)+o; n.xy=turn(n.xy,side*beat); }
          nrm=mat3(modelMatrix)*n; toEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `uniform vec3 hard,heat,rim; uniform float seam; varying vec3 tint; varying vec3 nrm; varying float kind; varying vec3 toEye; varying vec3 own;
        void main(){
          vec3 N=normalize(nrm); if(dot(N,toEye)<0.)N=-N;
          float key=max(0.,dot(N,normalize(vec3(-.5,.7,.3))));
          vec3 c=tint*(vec3(.3,.3,.4)*(.7+.3*N.y)+vec3(1.,.86,.7)*key);
          c+=rim*pow(1.-max(0.,dot(N,normalize(toEye))),2.);
          if(kind>.5&&kind<1.5)c+=hard;
          if(kind>1.5&&kind<2.5)c=heat;
          if(seam>0.){ float s=abs(own.x*.8+own.y*.6-own.z*.5-1.1+sin(own.y*7.)*.08); c=mix(c,vec3(.5,1.3,1.7),seam*(1.-smoothstep(.06,.14,s))); }
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  return { material, u };
}

/** The size each stand-in was shaped for. */
const SHAPED: Record<Breed, [number, number]> = {
  spitter: [0.9, 1.4],
  leaper: [1.5, 1.4],
  flier: [1.6, 1.3],
  shell: [1.6, 1.9],
  crust: [1.8, 1.9],
};

function standIn(breed: Breed, shape: () => Model, glow = 0.15): MakeBody {
  return (size) => {
    const { material, u } = hide();
    const mesh = new Mesh(joined(shape()), material);
    mesh.renderOrder = 4;
    mesh.rotation.order = "YXZ";
    const root = new Group();
    root.add(mesh);
    const [w, h] = SHAPED[breed];
    const kx = size.x / w;
    const ky = size.y / h;
    return {
      root,
      pose(p, s) {
        const wide = 1 + p.sink * 0.08 + p.flinch * 0.1;
        const left = Math.max(0.01, 1 - p.gone);
        mesh.scale.set(
          kx * wide * left,
          ky * (1 - p.sink * 0.18 + Math.sin(p.time * 2.5) * 0.03) * left,
          kx * (1 + p.sink * 0.08) * left,
        );
        mesh.rotation.set(p.lean, p.gone * 4.4, p.roll);
        u.beat.value =
          p.flutter > 0
            ? Math.sin(p.time * 40) * 0.9 + 0.3
            : s.open
              ? -0.7
              : p.strikes
                ? 0.9
                : Math.sin(p.time * 9) * 0.55 + p.wind * 0.5;
        // Cracked armour glows along its seams; loose armour hangs off and rattles.
        const k = s.worn;
        if (s.blocked) u.hard.value.setRGB(0.6, 0.6, 0.7);
        else if (s.stage === "whole") u.hard.value.setRGB(0.04, 0.04, 0.04);
        else u.hard.value.setRGB(0.14 + k * 0.16, 0.05 + k * 0.06, 0.02);
        // An open seam shows in the same blue as on armour outside.
        u.seam.value = s.seam ? 1 : 0;
        const loose = s.stage === "loose" ? 1 : s.stage === "cracked" ? 0.25 : 0;
        u.loose.value.set(loose, loose * (0.22 + (s.calm ? 0 : Math.sin(p.time * 13) * 0.05)), 0);
        u.heat.value
          .copy(SOFT)
          .multiplyScalar((s.open ? 1.5 : 0.8) + p.flinch + 0.15 * Math.sin(p.time * 5));
        const r = glow + s.lit * 1.6;
        u.rim.value.setRGB(r, r * 0.75, r * 0.4);
      },
    };
  };
}

export const BODIES: Record<Breed, MakeBody> = {
  spitter: standIn("spitter", spitter),
  leaper: standIn("leaper", leaper),
  // Bright, with a rim of light, so that it stands out against the walls.
  flier: standIn("flier", flier, 0.9),
  shell: standIn("shell", shell),
  crust: standIn("crust", crust),
};
