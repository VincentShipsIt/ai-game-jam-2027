import { DoubleSide, type Scene, ShaderMaterial } from "three";
import { random } from "../../sim/boxes";
import { SKY } from "../shapes";
import { breakLight, weather } from "../storm";
import { paint, Sculpt, tau } from "./sculpt";
import { reflect } from "./tide";

/** Offset tiers of slate. Each ledge shares its broken outline with the turf and
 * the spillway at its lip, so streams stay attached when seen from above. */
export function headlands(scene: Scene, clock?: { value: number }) {
  const outlets: number[] = [];
  const rand = random(334);
  const coast = new Sculpt(),
    streams = new Sculpt();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 19; i++) {
      const centre = -870 + i * 61 + rand() * 19;
      const ridge = 62 + rand() * 57;
      for (let tier = 0; tier < 3; tier++) {
        const x = side * (183 + tier * 72 + rand() * 42),
          z = centre + rand() * 42,
          top = ridge * (0.31 + tier * 0.36) * (0.82 + rand() * 0.32),
          width = 39 + rand() * 29,
          depth = 41 + rand() * 19;
        const n = clock ? 20 : 12;
        const cut = Array.from({ length: n }, () => 0.78 + rand() * 0.34);
        const lip = Array.from(
          { length: n },
          (_, i) => top * (0.94 + 0.11 * Math.sin((2 * tau * i) / n) + rand() * 0.075),
        );
        const spill = Math.round(n * (side === 1 ? 0.79 : 0.21));
        // A low shelf with a dark recess under the upper return.
        coast.grid(n, 7, (u, _v, i, j) => {
          const a = tau * u,
            k = i % n;
          const radius =
            (cut[k] + (j > 0 && j < 5 ? 0.09 * Math.sin(7 * k + j) : 0)) *
            [1.23, 1.14, 1.1, 0.94, 0.9, 0.95, 0.89, 0][j];
          const h = j === 7 ? top * 1.06 : lip[k] * [0, 0.34, 0.41, 0.43, 0.83, 0.97, 1, 1.06][j];
          return [
            [x + Math.sin(a) * width * radius, j === 0 ? -12 : h, z + Math.cos(a) * depth * radius],
            j >= 6 ? "#525e38" : j === 3 ? "#202934" : j === 2 ? "#475157" : "#303c48",
            (0.42 + rand() * 0.78) * (cut[k] - 0.59) * 2.65,
          ];
        });
        if (!clock || tier === 2 || rand() < 0.4) continue;
        const a = (tau * spill) / n,
          r = cut[spill] * 0.905;
        const span = 2 + rand() * 6;
        outlets.push(x + Math.sin(a) * (width * r + 14), z + Math.cos(a) * (depth * r + 14));
        streams.grid(1, 7, (u, v) => {
          const reach = Math.sqrt(v) * 14;
          return [
            [
              x + Math.sin(a) * (width * r + reach),
              lip[spill] * (1 - v),
              z + Math.cos(a) * (depth * r + reach) + (u - 0.5) * span * (1 + v),
            ],
            "#ffffff",
          ];
        });
      }
    }
  }
  for (let i = 0; i < 23; i++) {
    const x = -360 + 32 * i,
      z = -869 - rand() * 140,
      h = 20 + rand() * 68;
    coast.loft(
      "#445263",
      [
        [-10, 86, 55, x, z],
        [h * 0.38, 79, 51, x + 4, z],
        [h * 0.43, 56, 39, x + 10, z],
        [h * 0.79, 54, 38, x + 14, z],
        [h, 52, 36, x + 21, z],
        [h + 2, 0, 0, x + 22, z],
      ],
      10,
    );
  }
  const banks = coast.mesh(
    new ShaderMaterial({
      vertexColors: true,
      side: DoubleSide,
      uniforms: {
        time: clock ?? { value: 0 },
        grain: { value: weather },
        strokes: { value: paint().map },
        fog: { value: SKY },
        sun: { value: breakLight },
      },
      vertexShader: `varying vec3 p,tint;
    void main(){p=position;tint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p,tint;uniform float time;uniform sampler2D strokes,grain;uniform vec3 fog,sun;
    void main(){
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      float d=distance(cameraPosition,p);
      vec3 brush=texture2D(strokes,(p.xz+vec2(.16,.42)*p.y)/21.).rgb;
      float wet=pow(max(0.,dot(n,normalize(vec3(-.4,.75,-.53)))),5.);
      vec3 rock=tint*brush*(.54+1.18*abs(n.y)+.92*wet)+.047*wet*brush;
      float strata=texture2D(strokes,p.xz/54.+p.y*vec2(.002,.003)).r;
      vec2 joints=texture2D(grain,(p.xz+vec2(.11,.035)*p.y)/970.).rg;
      float fissure=smoothstep(.21,.56,joints.x+strata*.23-.15);
      rock*=(.37+1.25*strata)*(.37+fissure*.97);
      rock+=.063*brush*smoothstep(.61,.86,joints.y)*smoothstep(.0,.54,n.y+.16);
      float side=pow(max(0.,dot(n,sun)),3.);
      rock=rock*vec3(.68,.76,.89)+vec3(.39,.27,.15)*side*brush*(.4+fissure);
      vec2 drift=vec2(p.x+.81*p.z+time*4.,p.y-time*.88);
      float bank=texture2D(grain,drift*vec2(.018,.054)/256.).x;
      float haze=smoothstep(183.,921.,d)*.87;
      haze+=smoothstep(27.,148.,d)*(.14+.57*bank)*(1.-smoothstep(1.,22.+39.*bank,p.y));
      gl_FragColor=vec4(mix(rock,fog,min(.97,haze*(.63+.26*strata+.11*fissure))),1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  banks.castShadow = false;
  reflect(banks);
  scene.add(banks);
  if (!clock) return outlets;
  const falls = streams.mesh(
    new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      forceSinglePass: true,
      depthWrite: false,
      uniforms: { grain: { value: weather }, time: clock },
      vertexShader: `varying vec2 q; varying float d;
    void main(){q=uv;d=distance(cameraPosition,position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q; varying float d;uniform sampler2D grain;uniform float time;
    void main(){
      vec2 p=vec2(q.x*9.,q.y*4.-time*1.6);
      float flow=texture2D(grain,p/256.).r*.7+texture2D(grain,p/91.).g*.3;
      float edge=1.-smoothstep(.15,.55,abs(q.x-.5)+.22*(.5-flow));
      float a=edge*(.23+.82*flow)*(1.-smoothstep(.46,1.,q.y))*(1.-smoothstep(250.,650.,d));
      gl_FragColor=vec4(.34,.44,.55,a);
      #include <colorspace_fragment>
    }`,
    }),
  );
  falls.castShadow = false;
  scene.add(falls);
  return outlets;
}
