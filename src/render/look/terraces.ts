import type { Vector4 } from "three";
import type { Floor, Inside } from "../../sim/inside";
import { BED } from "../../sim/lung";
import type { Steps } from "../steps";
import { type Cast, paint, Sculpt, solid, tau } from "./sculpt";
import { noise } from "./tide";
import { Plants } from "./undergrowth";

// Nearest two grains of salt determine the cracks. Only the dry tops run this part.
const paving = `
  vec2 cell = stoneAt.xz*vec2(.51,.68)+vec2(stain*.184,canopy*.72+n(stoneAt.xz*1.8)*.081);
  vec2 id=floor(cell);
  float nearD=8.,nextD=8.,tone=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 k=id+vec2(i,j);
    vec2 delta=k+.18+.64*vec2(h(k),h(k+51.))-cell;
    float d=dot(delta,delta);
    nextD=min(nextD,max(nearD,d));
    if(d<nearD){tone=h(k-18.);nearD=d;}
  }
  float seam=nextD-nearD;
  float split=smoothstep(.003,.051,seam);
  vec3 slate=mix(vec3(.056,.067,.089),vec3(.203,.208,.229),tone*.65+.37*stain);
  slate*=.28+.72*split;
  slate+=vec3(.142,.11,.09)*split*(1.-smoothstep(.057,.12,seam));
  float lichen=smoothstep(1.02,1.31,canopy+.36*stain+.15*(1.-split)+.15*grit);
  slate=mix(slate,vec3(.113,.149,.032)*(.22+grit*1.25)*stain,lichen);
  float hollow=n(stoneAt.xz*.35+stain*.11)*.53+canopy*.47;
  puddle=1.-smoothstep(.306,.329,hollow);
  vec3 sight=normalize(stoneAt-cameraPosition);
  float glimmer=pow(max(0.,dot(sight,normalize(vec3(.55,-.34,-.78)))),14.);
  vec3 wet=mix(vec3(.048,.077,.12),vec3(.85,.392,.216),glimmer*(.38+grit));
  diffuseColor.rgb=mix(slate,wet,puddle)*(.58+.76*grit);
`;

/** Project the same broken brush strokes across the rock and down its flutes. */
export function* rockShape(s: Sculpt): Steps<Cast> {
  yield;
  const shape = s.cast();
  yield;
  const { position: p, uv } = shape.attributes;
  for (let i = 0; i < uv.length / 2; i++) {
    uv[i * 2] = (p[i * 3] + p[i * 3 + 1] * 0.45) / 6;
    uv[i * 2 + 1] = (p[i * 3 + 2] + p[i * 3 + 1] * 0.79) / 6;
  }
  return shape;
}

export function rock(shape: Cast, dryTop?: number, falling?: Vector4) {
  const finish = paint().clone();
  finish.customProgramCacheKey = () =>
    falling ? (dryTop === undefined ? "pool" : "paving") : "country";
  // Broad wet stains cut across faces. The light pools on the upper edge of the moss.
  finish.onBeforeCompile = (shader) => {
    if (falling) shader.uniforms.falling = { value: falling };
    if (dryTop !== undefined) shader.uniforms.dryTop = { value: dryTop };
    shader.vertexShader =
      "varying vec3 stoneAt;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n stoneAt=position;",
      );
    shader.fragmentShader =
      "varying vec3 stoneAt; uniform float dryTop; uniform vec4 falling;\n" +
      noise +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      ${
        falling
          ? `if(falling.w>0.){
        // A hunter can fall back under a ledge. Cut only the rock between them and the lens.
        vec3 axis=falling.xyz-cameraPosition;
        vec3 toRock=stoneAt-cameraPosition;
        float t=clamp(dot(axis,toRock)/max(.01,dot(axis,axis)),0.,1.);
        if(t<1. && length(toRock-axis*t)<1.86)discard;
      }`
          : ""
      }
      vec2 grain=stoneAt.xz+stoneAt.y*vec2(.26,.41);
      float stain=n(grain*.48)+.62*n(grain*1.7)+.39*n(grain*5.);
      float canopy=n(grain*.18);
      float fine=1.-smoothstep(.05,.18,length(fwidth(grain)));
      float grit=mix(.5,.63*n(grain*12.)+.37*n(grain*32.),fine);
      float puddle=0.;
      diffuseColor.rgb*=(.22+.43*stain+.48*canopy)*(.52+.92*grit);
      float moss=smoothstep(.78,1.17,stain)*smoothstep(.0,.04,diffuseColor.g-diffuseColor.r*.9)*smoothstep(.0,.032,diffuseColor.g-diffuseColor.b);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.078,.132,.029)*stain*(.3+grit),moss*.69);
      diffuseColor.rgb+=vec3(.17,.124,.038)*smoothstep(1.29,1.78,stain*.83+grit*.64)*moss;
      ${dryTop === undefined ? "" : `if(abs(stoneAt.y-dryTop)<.018){${paving}}`}
      // Slanting pools of sunlight cross the ribs, banks and broken stones.
      float windowLight=n((stoneAt.xz+stoneAt.y*vec2(.61,.26))*.115);
      diffuseColor.rgb*=mix(vec3(.33,.48,.68),vec3(1.35,1.19,1.04),smoothstep(.22,.77,windowLight));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.8,.93),smoothstep(215.,250.,-stoneAt.z));
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.115,puddle);
    `,
        );
  };
  const m = solid(shape, finish);
  m.castShadow = false;
  return m;
}

function stone(
  s: Sculpt,
  rand: () => number,
  x: number,
  y: number,
  z: number,
  r: number,
  d: number,
  h: number,
  moss: boolean,
) {
  const cuts = Array.from({ length: 9 }, () => 0.73 + rand() * 0.36);
  const tilt = rand() - 0.5;
  s.grid(9, 4, (u, _v, i, j) => {
    const a = u * tau,
      scale = cuts[i % 9] * [0.78, 1, 0.9, 0.68, 0][j];
    const dx = Math.sin(a) * r * scale,
      dz = Math.cos(a) * d * scale;
    return [
      [
        x + dx + dz * tilt,
        y +
          h * [-1, -0.28, -0.057, 0, 0.048][j] +
          (j === 4
            ? 0
            : (moss ? 0.07 : 0.022) * cuts[i % 9] +
              (moss ? 0.05 * Math.sin(5 * a + x) : 0.014 * Math.cos(a * 4 + z))),
        z + dz,
      ],
      (moss
        ? ["#253335", "#425035", "#657533", "#879344", "#344d31"]
        : ["#29313a", "#48434b", "#a29181", "#ceba9b", "#958375"])[j],
      0.66 + 0.48 * rand(),
    ];
  });
  // A ragged fringe of shoots breaks up the bevel of each cushion.
  if (moss && r < 1.6) {
    for (let i = 0; i < 6; i++) {
      const angle = Math.sin(x * 5 + z * 4) + i * 1.03;
      const dx = Math.cos(angle) * r * 0.62,
        dz = Math.sin(angle) * d * 0.62;
      const height = 0.07 + 0.14 * Math.cos(i * 13.8 + x) ** 2;
      s.grid(1, 1, (u, v) => [
        [
          x + dx + dz * tilt + (u - 0.5) * 0.11 * (1 - v) + v * 0.06,
          y + 0.013 + v * height,
          z + dz + (u - 0.5) * 0.08 * (1 - v) - v * 0.08,
        ],
        v ? "#a8a247" : "#485527",
      ]);
    }
  }
}

/** One floor with the ferns on it. `x` is where that floor lies. */
export interface Island {
  x: number;
  shape: Cast;
  ferns: Float64Array;
}

/** Erode the wall below the lip. The walkable top still goes all the way to each corner. */
export function* islandShape(
  f: Floor,
  rand: () => number,
  trees: Plants,
  hall: Inside,
): Steps<Island> {
  yield;
  const s = new Sculpt();
  const ferns = new Plants();
  function* done(): Steps<Island> {
    return { x: f.x, shape: yield* rockShape(s), ferns: ferns.places() };
  }
  const n = f.round ? 168 : 8 * Math.ceil((f.hx + f.hz) / 2.3);
  const edge = Array.from({ length: n }, (_, i) => {
    const a = (tau * i) / n,
      rx = Math.sin(a),
      rz = Math.cos(a);
    const k = f.round ? 1 : 1 / Math.max(Math.abs(rx), Math.abs(rz));
    const x = rx * f.hx * k,
      z = rz * f.hz * k;
    const bulge = 0.47 + 0.24 * Math.cos(i * 0.52) + rand() * 0.45;
    return { x, z, rx, rz, bulge, moss: Math.sin(i * 0.47) + 0.56 * Math.cos(i * 0.84) > -0.43 };
  });
  const step = f.hx < 12;
  const base = -14;
  s.grid(n, 7, (_u, _v, i, j) => {
    const { x, z, rx, rz, bulge: b, moss } = edge[i % n];
    const setback = [
      3.7 - b * 2.7,
      1.75 - b * 2.2,
      step ? -0.47 * b : b * 0.28,
      -0.21 * b,
      0,
      b * 0.43,
      b * 1.52,
      0,
    ][j];
    const y = [
      base,
      f.top + (base - f.top) * 0.55,
      f.top - 0.41 - b ** 2 * (step ? 0.47 : 1.75),
      f.top - 0.13,
      f.top + 0.02,
      f.top + 0.08 * b,
      f.top - (f.wet ? 0.28 : 0),
      f.top - (f.wet ? 0.28 : 0),
    ][j];
    return [
      [f.x + (j === 7 ? 0 : x - rx * setback), y, f.z + (j === 7 ? 0 : z - rz * setback)],
      [
        "#252836",
        "#343746",
        step ? "#847668" : "#454149",
        moss ? "#445132" : "#665c57",
        moss ? "#93a344" : "#a69882",
        moss ? "#617336" : "#74665c",
        "#514d51",
        "#393842",
      ][j],
      0.49 + rand() * 0.61,
    ];
  });
  // Only the cliff belongs here. The lung lays its own skin over the rock.
  if (f === BED) return yield* done();
  for (const [i, { x, z, rx, rz, bulge: b, moss }] of edge.entries()) {
    if (i % 16 === 0) yield;
    // At a low step the apron of scree rests on the lower playable floor.
    if (step) {
      const bx = f.x + x + rx * 0.45,
        bz = f.z + z + rz * 0.45;
      const floor = hall.floorAt(bx, bz, Infinity);
      // The entire apron (including offset ferns) needs a permanent lower floor.
      if (Number.isFinite(floor) && floor < f.top && floor !== hall.salt?.top) {
        stone(
          s,
          rand,
          bx,
          floor + (f.top - floor) * (0.06 + 0.18 * b),
          bz,
          0.69 + b * 0.55,
          0.71 + b * 0.53,
          1.62,
          moss,
        );
        if (moss && i % 2)
          ferns.add(bx + rx * 0.74, floor + 0.052, bz + rz * 0.74, 0.82, rand() * tau);
      }
    }
    if (step && i % 2 === 0) {
      // Split the exposed vertical band into outcrops, tapering before the walking edge.
      const bx = f.x + x,
        bz = f.z + z;
      s.sweep(
        moss ? "#617043" : "#857266",
        [
          [bx, f.top - 2, bz, 0.35],
          [bx + 0.21 * rx, f.top - 1.11, bz + 0.21 * rz, 0.33 + 0.24 * b],
          [bx + 0.28 * rx, f.top - 0.45 * b - 0.28, bz + 0.28 * rz, 0.28 + 0.16 * b],
          [bx - 0.13 * rx, f.top + 0.06, bz - 0.13 * rz, 0.094],
        ],
        6,
      );
    }
    if (!step && !f.wet && i % 3 === 0) {
      const bx = f.x + x,
        bz = f.z + z;
      s.sweep(
        moss ? "#394432" : "#4d4750",
        [
          [bx - rx, base, bz - rz, 0.5],
          [bx + rx * 0.48, f.top - 3 - b, bz + rz * 0.48, 0.6 + b],
          [bx + rx * 0.35, f.top - 0.78, bz + rz * 0.35, 0.43 + b * 0.48],
          [bx - rx * 0.17, f.top + 0.14 * b, bz - rz * 0.17, 0.08],
        ],
        6,
      );
    }
    if (moss && i % 2) {
      const bx = f.x + x,
        bz = f.z + z;
      const drop = step ? 0.83 + b * 0.93 : 1.7 + b * 4.3;
      s.sweep(
        "#354535",
        [
          [bx - rx * 0.32, f.top + 0.095, bz - rz * 0.32, 0.26],
          [bx + rx * 0.21, f.top - 0.42, bz + rz * 0.21, 0.48],
          [bx + rx * 0.19, f.top - 0.36 * drop, bz + rz * 0.19, 0.28],
          [bx + rx * 0.09, f.top - drop, bz + rz * 0.09, 0],
        ],
        4,
      );
    }
    if (!moss && i % 3) continue;
    const px = f.x + x - rx * 0.54,
      pz = f.z + z - rz * 0.54;
    stone(
      s,
      rand,
      px,
      f.top + 0.013 + b ** 2 * (step ? 0.19 : 0.36),
      pz,
      0.53 + b * 0.52,
      0.49 + b * 0.5,
      0.5 + b * 0.39,
      moss,
    );
    if (!moss) continue;
    if (i % 3 === 0) ferns.add(px, f.top + 0.14, pz, 0.4 + rand() * 0.59, tau * rand());
    for (let j = 0; j < 3; j++) {
      const ax = px + 0.53 * rx + 0.54 * (rand() - 0.5),
        az = pz + 0.53 * rz + 0.54 * (rand() - 0.5);
      s.sweep(
        j ? "#53612e" : "#493930",
        [
          [px, f.top + 0.16, pz, 0.103],
          [ax, f.top + 0.024, az, 0.11],
          [ax + rx * 0.21, f.top - 0.29, az + rz * 0.21, 0.074],
          [ax + rx * 0.18, f.top - 0.34 - rand() * 1.23, az + rz * 0.18, 0],
        ],
        3,
      );
    }
  }
  if (!f.wet) {
    // Wind roots in from the rim. Keep every ridge below the warning rings.
    for (const side of [-1, 1]) {
      for (let j = 0; j < Math.ceil(f.hz / 3); j++) {
        const z = f.z + (rand() - 0.5) * 1.48 * f.hz;
        const length = Math.min(f.hx * 0.68, 2 + rand() * 5);
        for (let branch = 0; branch < 3; branch++) {
          const path: [number, number, number, number][] = [];
          for (let k = 0; k <= 9; k++) {
            const t = k / 9;
            path.push([
              f.x + side * (f.hx - 0.18 - length * t),
              f.top + 0.024 + 0.033 * Math.sin(k * 2),
              z + (Math.sin(k * 1.6 + j) * 0.31 + (branch - 1) * 1.8 * t) * t,
              0.128 * (1 - t) * (branch ? 0.54 : 1),
            ]);
          }
          s.sweep(branch ? "#594137" : "#413337", path, 5);
        }
      }
    }
    if (!step) {
      // These small pines cling to the cliff face, outside the approach down the centre.
      for (const side of [-1, 1]) {
        for (const [offset, height] of [
          [0.82, 6.4],
          [0.64, 4.65],
        ]) {
          const x = f.x + side * f.hx * offset,
            z = f.z + f.hz;
          const root = f.top - 1.6;
          s.sweep(
            "#464238",
            [
              [x, root - 4, z - 0.47, 0.71],
              [x, root - 1, z + 0.61, 0.69],
              [x, root, z + 0.78, 0.38],
            ],
            7,
          );
          trees.add(x, root, z + 0.78, height * (side < 0 ? 1 : 0.78), side < 0 ? Math.PI : 0);
        }
      }
    }
  }
  // An unbroken shallow pool between stones. No stones lead across a zip.
  if (f.wet && f.hx >= 12) {
    for (let z = f.hz - 1.6; z > 1.3 - f.hz; z -= 1.46 + rand() * 0.49) {
      const x = Math.sin((z + f.z) * 0.185) * 3.35 + rand() * 0.49;
      if (f.round && z < 6) break;
      stone(s, rand, x, f.top + 0.093, z + f.z, 1.32 + rand() * 0.44, 1.03, 0.44, false);
      if (rand() < 0.68)
        stone(
          s,
          rand,
          x + (rand() < 0.5 ? -1 : 1) * 1.33,
          f.top + 0.082,
          z + f.z - 0.34,
          0.63,
          0.54,
          0.38,
          true,
        );
    }
  }
  const scatter = f.wet ? Math.floor(f.hx * 2) : Math.ceil(f.hx * f.hz * 0.082);
  for (let i = 0; i < scatter; i++) {
    if (i % 16 === 0) yield;
    const x = (rand() - 0.5) * 2 * (f.hx - 1.4),
      z = (rand() - 0.5) * 2 * (f.hz - 1.4);
    if (f.round && Math.hypot(x, z) > f.hx - 1.6) continue;
    if (f.wet && Math.abs(x) < 6) continue;
    const moss = rand() < 0.46;
    stone(
      s,
      rand,
      x + f.x,
      f.top + 0.025 + rand() * 0.068,
      z + f.z,
      0.38 + rand() * 1.35,
      0.47 + rand() * 1.03,
      0.38,
      moss,
    );
    if (moss && i % 4 === 0)
      ferns.add(x + f.x, f.top + 0.06, z + f.z, 0.36 + rand() * 0.4, rand() * tau);
  }
  if (f.wet && !f.round) {
    // A thick root anchors the pine behind the rim.
    s.sweep(
      "#382e2b",
      [
        [-10, -4, 5.4, 0.51],
        [-9.8, -1, 6.42, 1.13],
        [-9.1, 0.04, 5.27, 0.53],
        [-8, 0.19, 4.12, 0.28],
        [-6.3, 0.04, 4.64, 0],
      ],
      7,
    );
    for (const side of [-1, 1])
      for (let i = 0; i < 17; i++) {
        const x = side * ((side < 0 ? 2.45 : 4.7) + rand() * 5),
          z = 5.56 - rand() * 3;
        stone(s, rand, x, 0.095 + rand() * 0.22, z, 0.83, 0.68, 0.67, true);
        ferns.add(x, 0.2, z, 0.48 + rand() * 1.08, rand() * tau);
      }
  }
  return yield* done();
}

export function island(f: Floor, { shape }: Island, falling: Vector4) {
  if (f !== BED) return rock(shape, f.wet ? undefined : f.top, falling);
  const shelf = rock(shape, undefined, falling);
  shelf.position.y = -0.15;
  return shelf;
}

/** Vary the shelf profile continuously along the gorge. Plant trees and waterfalls at its crests. */
export function* terraceShapes(rand: () => number, trees: Plants, falls: Sculpt, hollow: boolean) {
  const s = new Sculpt(),
    detail = new Sculpt();
  for (const side of [-1, 1])
    for (let layer = 0; layer < 3; layer++) {
      yield;
      const phase = layer * 8 + side * 2;
      const profile = (z: number) => {
        const reach = Math.min(1, Math.max(0, (-z - 132) / 32));
        const swell =
          Math.sin(z * 0.116 + phase) + 0.58 * Math.sin(z * 0.28 + side) + 0.3 * Math.sin(z * 0.76);
        const x = side * (27 + layer * 9 + (hollow ? 0 : reach * (14 - 4 * layer)) + 2.1 * swell);
        const y =
          2.2 +
          layer * 8 +
          2.25 * swell +
          Math.cos(z * 0.077 + phase) * 2.5 +
          (hollow ? reach * 9 : 0);
        return { x, y };
      };
      const wall = Array.from({ length: 241 }, (_, i) => {
        const z = 36 - i * 1.25;
        return { ...profile(z), z, cut: rand() };
      });
      s.grid(wall.length - 1, 8, (_u, _v, i, j) => {
        const { x, y, z, cut: c } = wall[i];
        return [
          [
            x + side * [2 * c, c * 2.7, c, 0, c - 0.8, c - 0.51, 1.2, 5, 17][j],
            [
              -16,
              y - 8 - c * 3,
              y - 3 - c * 2,
              y - 0.5 - c ** 2 * 3,
              y - 0.12,
              y + 0.4 * c,
              y + 0.67,
              y + 1.4,
              y + 2,
            ][j],
            z + 0.34 * c,
          ],
          [
            "#242935",
            "#2c303c",
            c < 0.42 ? "#43444b" : "#393942",
            "#354034",
            "#697838",
            "#899542",
            "#425a31",
            "#435434",
            "#263c32",
          ][j],
          0.59 + rand() * 0.64,
        ];
      });
      yield;
      for (const { x, y, z, cut } of wall) {
        if (cut > 0.79) stone(detail, rand, x + side * 1.2, y + 0.46, z, 2.1, 2.3, 3.8, true);
        if (cut > 0.66) {
          for (let j = 0; j < 3; j++) {
            const dz = z + rand() - 0.5;
            detail.sweep(
              j ? "#55642f" : "#8c9138",
              [
                [x, y + 0.32, dz, 0.37],
                [x - side * 0.62, y - 0.24, dz, 0.31],
                [x - side * 0.6, y - rand() * 4 - 0.56, dz + 0.13, 0],
              ],
              3,
            );
          }
        }
        if (cut < 0.078) {
          const height = 3 + rand() * 4.6;
          const angle = (side === 1 ? Math.PI : 0) + rand() - 0.5;
          // Keep the taller crowns in the windows between ribs.
          if (layer > 0 && Math.abs(z - 27 - Math.round((z - 27) / 18) * 18) < 5.4) continue;
          trees.add(x + side * 2, y + 0.12, z, height, angle);
        }
      }
      yield;
      const cascades =
        side < 0
          ? [-8, -37, -41, -79, -123, -144, -178, -217, -250]
          : [-19, -54, -88, -101, -163, -190, -236];
      for (const at of cascades) {
        if (layer === 2 || (layer === 1 && rand() < 0.43)) continue;
        const z = at + layer * 5,
          { x, y } = profile(z),
          w = 1.6 + rand() * 4.3;
        falls.grid(9, 9, (u, v) => {
          const dz = z + (u - 0.5) * w;
          const lip = profile(dz);
          return [
            [
              lip.x * (1 - v) + v * x + side * (1.9 - 6.1 * Math.sqrt(v)),
              lip.y * (1 - v) + v * y + 0.85 - (layer ? 12 : y + 11) * v,
              dz + v * (u - 0.5),
            ],
            "#fff",
          ];
        });
      }
    }
  // Scalloped coves behind the last pool and behind the arrival shelf.
  for (const end of [-1, 1])
    for (let layer = 0; layer < 3; layer++) {
      yield;
      const ridge = Array.from({ length: 94 }, (_, i) => {
        const x = i - 47,
          z =
            (end < 0 ? -250 : 24) +
            end * (layer * 8 - 0.007 * x * x + 2 * Math.cos(x * 0.25 + layer));
        const y =
          2 + layer * 7 + Math.sin(x * 0.29 + layer) * 1.6 + Math.abs(x) * 0.12 + rand() * 0.84;
        return { x, y, z };
      });
      s.grid(93, 6, (_u, _v, i, j) => {
        const { x, y, z } = ridge[i];
        return [
          [
            x,
            [-14, y - 7, y - 1 - rand() * 3, y - 0.29, y, y + 0.55, y + 0.89][j],
            z + end * [3, 1 + rand() * 1.7, rand() * 1.5, 0, 0, 1.3, 13][j],
          ],
          ["#242633", "#2f3440", "#424554", "#384536", "#859344", "#566a32", "#284335"][j],
          0.48 + rand() * 0.51,
        ];
      });
      for (const { x, y, z } of ridge) {
        if (rand() < 0.31) stone(detail, rand, x, y + 0.31, z + end * 1.8, 2.3, 2.43, 4.6, true);
        if (rand() < 0.062) trees.add(x, y + 0.27, z + end * 2, 3 + rand() * 5, rand() * tau);
        if (rand() < 0.48)
          detail.sweep(
            "#455329",
            [
              [x, y + 0.16, z, 0.36],
              [x, y - 0.35, z - end * 0.32, 0.23],
              [x, y - 1 - rand() * 3, z - end * 0.43, 0],
            ],
            3,
          );
      }
    }
  return { banks: yield* rockShape(s), fringe: yield* rockShape(detail) };
}
