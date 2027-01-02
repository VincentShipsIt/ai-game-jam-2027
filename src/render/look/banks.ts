import { DoubleSide, ShaderMaterial } from "three";
import { Sculpt, tau } from "./sculpt";
import { noise } from "./tide";

/** Fluted slate, with a bevel catching light at the waterline. */
export function slab(
  s: Sculpt,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  height: number,
  rand: () => number,
  moss = false,
) {
  const turn = rand() * 0.9 - 0.45;
  const cut = Array.from({ length: 7 }, () => 0.74 + 0.34 * rand());
  s.grid(7, 3, (u, _v, i, j) => {
    const a = tau * u,
      r = cut[i % 7] * [0.95, 1, 0.92, 0][j];
    const dx = Math.cos(a) * w * r,
      dz = Math.sin(a) * d * r;
    return [
      [
        x + dx * Math.cos(turn) - dz * Math.sin(turn),
        y + [-height, -0.065, 0, 0.025][j],
        z + dz * Math.cos(turn) + dx * Math.sin(turn),
      ],
      j < 1
        ? "#202730"
        : moss
          ? j === 2
            ? "#778946"
            : "#4b653a"
          : j === 2
            ? "#526371"
            : "#394855",
      0.64 + rand() * 0.6,
    ];
  });
}

/** Thin bands of ground fog. Their ends and camera-facing edges fade out. */
export function mist(
  rand: () => number,
  inside: boolean,
  clock: { value: number },
  gap?: { front: number; back: number },
) {
  const s = new Sculpt();
  for (let i = 0; i < (inside ? 105 : 82); i++) {
    const k = inside ? 1 : 6;
    const x = inside ? (i % 2 ? 1 : -1) * (18 + rand() * 26) : (rand() - 0.5) * 95 * k,
      y = inside ? rand() * 13 - 2 : rand() * 8 * k - 1,
      z = (inside ? 23 : 130) - rand() * (inside ? 293 : 907);
    const w = (15 + rand() * 40) * k,
      h = (3 + rand() * 8) * k;
    if (gap && z < gap.front && z > gap.back) continue;
    s.grid(1, 1, (u, v) => [[x + (u - 0.5) * w, y + (v - 0.5) * h, z], "#ffffff"]);
  }
  if (inside) {
    // Thin spill mist at the foot of the falls, behind the playing surface.
    for (const z of [-92, -151, -243, -248]) {
      for (const side of [-1, 1]) {
        if (gap && z < gap.front && z > gap.back) continue;
        s.grid(1, 1, (u, v) => [
          [side * 15 + (u - 0.5) * 53, (z < -230 ? 4 : 1) + (v - 0.5) * 10, z + side * 2],
          "#ffffff",
        ]);
      }
    }
  }
  const m = new ShaderMaterial({
    uniforms: { time: clock },
    transparent: true,
    side: DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `varying vec2 q;varying vec3 p;void main(){q=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 q; varying vec3 p;uniform float time;
   ${noise}
   void main(){
     float d=length(cameraPosition-p);
     vec2 st=p.xy*${inside ? ".22" : ".041"}+vec2(time*.1,p.z*.7);
     float a=(.4+n(st)+.5*n(st*3.))*max(0.,1.-length(q*2.-1.));
     a*=smoothstep(${inside ? "7.,26." : "24.,105."},d);
     gl_FragColor=vec4(${inside ? "vec3(.43,.412,.53)" : "vec3(.56,.64,.76)"},a*${inside ? ".152" : ".22"});
     #include <colorspace_fragment>
   }`,
  });
  const fog = s.mesh(m);
  fog.castShadow = false;
  return fog;
}
