import { DoubleSide, type Scene, ShaderMaterial } from "three";
import { random } from "../../sim/boxes";
import { T } from "../../sim/tuning";
import { SKY } from "../shapes";
import { breakLight, weather } from "../storm";
import { type Point, Sculpt, tau } from "./sculpt";

const stone = "#64727b",
  iron = "#252f37",
  timber = "#624338",
  bronze = "#347770",
  brass = "#a2783e";

/** The old loading quay stands beyond the lateral limit shared by every
 * fighter. All its fittings, including the fine ironwork, share one mesh. */
function landing(detail: boolean) {
  const works = new Sculpt(),
    rand = random(228),
    chips = random(342);
  const bank = T.field.halfWidth;
  function beam(a: Point, b: Point, r: number, color = iron) {
    works.sweep(
      color,
      [
        [...a, r],
        [...b, r],
      ],
      4,
    );
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    lean = 0,
  ) {
    const chip = chips() * Math.min(0.16, h * 0.4);
    works.grid(4, 2, (_u, _v, i, j) => {
      const l = i % 4;
      const dx = (l < 2 ? -1 : 1) * w * 0.5,
        dz = (l === 0 || l === 3 ? -1 : 1) * d * 0.5;
      return [
        [
          x + (j === 2 ? 0 : dx) + (j ? lean : 0),
          y + (j ? h : 0) - (l === 0 && j === 1 ? chip : 0),
          z + (j === 2 ? 0 : dz),
        ],
        color,
        j ? 1 : 0.53,
      ];
    });
  }
  function ring(x: number, y: number, z: number, r: number) {
    const points: [number, number, number, number][] = [];
    for (let i = 0; i <= 12; i++)
      points.push([
        x,
        y + r * Math.cos((i * tau) / 12),
        z + r * Math.sin((i * tau) / 12),
        0.11 * r,
      ]);
    works.sweep(iron, points, 5);
  }
  function tower(x: number, z: number, h: number, lean: number) {
    const k = h / 30;
    function drum(color: string, b: number, t: number, r: number, s: number) {
      works.loft(
        color,
        [
          [b * k, r * k, r * k, x + b * lean, z],
          [t * k, s * k, s * k, x + t * lean, z],
        ],
        8,
      );
    }
    drum(stone, -7, 18, 8, 5.1);
    drum(iron, 1.9, 3, 7.05, 7.05);
    drum(bronze, 12, 13, 6.1, 6.1);
    drum(stone, 17, 19, 5.65, 7.35);
    drum(brass, 19, 19.5, 7.4, 7.4);
    drum(iron, 19.5, 20, 7.4, 4.4);
    drum("#ffad43", 20, 25, 4, 4);
    drum("#172328", 24.7, 25.2, 4.1, 6.1);
    drum(bronze, 25.2, 26, 6.1, 6.1);
    drum(bronze, 26, 29, 6, 1.5);
    drum(iron, 29, 31.5, 1.6, 0.01);
    const at = (a: number, y: number, r: number): Point => [
      x + lean * y + Math.sin(a) * k * r,
      y * k,
      z + Math.cos(a) * k * r,
    ];
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8;
      beam(at(a, 20, 4.2), at(a, 25, 4.2), k * 0.37);
      beam(at(a, 2, 7.5), at(a, 18, 5.55), k * 0.43, bronze);
      if (!detail) continue;
      beam(at(a, 19, 7.15), at(a, 21, 7.15), 0.13);
      if (i !== 5) beam(at(a, 21, 7.15), at(a + tau / 8, 21, 7.15), 0.11);
      beam(at(a, 15, 5.7), at(a, 19, 7.24), 0.32, brass);
      beam(at(a, 25.9, 6.1), at(a, 29.3, 1.5), 0.18, brass);
    }
    if (detail) {
      const rail = (y: number, side: number): Point => [x + lean * y - 7.72 * k, y * k, z + side];
      for (const side of [-0.65, 0.65]) {
        beam(rail(0, side), rail(19, side), 0.12);
        for (const j of [4, 10, 16])
          beam(rail(j, side), [x + lean * j - 5 * k, j * k, z + side], 0.12);
      }
      for (let j = 1; j < 19 * k; j += 0.68) beam(rail(j / k, -0.66), rail(j / k, 0.66), 0.078);
    }
  }
  function wall(x: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      const height = 3.4 + 5.7 * Math.abs(Math.sin(0.41 * i + z));
      if (i % 9 === 4) continue;
      const at = z + 6 * i;
      block(x, -6, at, 7, 6 + height, 5.94, stone, rand() * 0.51);
      block(x, height, at, 7.4, 0.61, 6, bronze);
      if (i % 3 === 0) block(x - 3.6, -4, at, 2, 5 + height, 2, stone, 0.42);
      if (i % 5 === 1) {
        beam([x - 3, height, at], [x - 3, height + 4, at], 0.3);
        beam([x - 3, height + 4, at], [x - 3, height + 4, at + 5], 0.17);
      }
    }
  }
  function derrick(x: number, y: number, z: number, s: number) {
    const p = (u: number, v: number, w: number): Point => [x + s * u, y + s * v, z + s * w];
    block(x - 1.6 * s, -6, z, 7 * s, 6 + y, 8 * s, stone);
    for (const side of [-1, 1]) {
      beam(p(0, 0, side * 3), p(-1, 15, 0), s * 0.8, timber);
      beam(p(-1, 15, 0), p(-3, 0, side * 3), s * 0.35, timber);
    }
    beam(p(1, 5, 5), p(-5, 12, -16), s * 0.9, bronze);
    beam(p(-1, 15, 0), p(-5, 12, -16), s * 0.14);
    beam(p(-1, 15, 0), p(1, 5, 5), s * 0.19);
    beam(p(-5, 12, -16), p(-5, 3, -16), s * 0.12);
    beam(p(-4, 1, -2), p(-4, 1, 2), s * 1.1, timber);
    if (detail) {
      ring(x - 5 * s, y + 2 * s, z - 16 * s, 0.88 * s);
      // A brass sheave, an axle and bands on the winch drum.
      beam(p(-5.4, 12, -16), p(-4.6, 12, -16), s * 0.68, brass);
      beam(p(-2.2, 14.7, 0), p(0.15, 14.7, 0), s * 0.5, bronze);
      for (const i of [-1, 0, 1]) beam(p(-4, 1, i), p(-4, 1, i + 0.14), s * 1.17, iron);
      for (const side of [-1, 1]) {
        beam(p(-3, 0.66, side * 3), p(-0.05, 0.66, side * 3), s * 0.36, bronze);
        beam(p(-2.25, 4, side * 2.2), p(-0.28, 4, side * 2.2), s * 0.24, iron);
      }
      for (const i of [-2, 2]) beam(p(-4, 1, i), p(-4, 1, i + 0.29), s * 1.56, bronze);
    }
  }
  tower(bank + 33, -722, 64, 0.23);
  tower(-bank - 32, -764, 46, -0.32);
  wall(bank + 32, -773, 16);
  wall(-bank - 31, -754, 10);
  derrick(bank + 23, 4, -552, 3.15);
  wall(bank + 26, -579, 9);
  tower(bank + 29, -441, 28, -0.34);
  wall(bank + 35, -487, 13);
  derrick(bank + 25, 3, -391, 1.17);
  // Iron links alternate between vertical and horizontal along a slack chain.
  function chain(a: Point, b: Point) {
    for (let i = 0; i < 10; i++) {
      const loop: [...Point, number][] = [];
      for (let j = 0; j <= 8; j++) {
        const angle = (tau * j) / 8,
          across = 0.17 * Math.cos(angle);
        const t = (i + 0.5 + 0.66 * Math.sin(angle)) / 10;
        loop.push([
          a[0] + (b[0] - a[0]) * t + (i % 2 ? across : 0),
          a[1] + (b[1] - a[1]) * t - 5.8 * t * (1 - t) + (i % 2 ? 0 : across),
          a[2] + (b[2] - a[2]) * t,
          0.064,
        ]);
      }
      works.sweep(iron, loop, 4);
    }
  }
  // The pier broke at its outer piles.
  let previous: Point | undefined;
  for (let i = 0; i < 9; i++) {
    const x = bank + 14 + rand() * 0.41,
      z = -423 + i * 5.7;
    const h = 3 + rand() * 2;
    block(x, -4, z, 1.1, 4 + h, 1.1, timber, -0.53);
    block(x - 0.5, h - 0.68, z, 1.29, 0.49, 1.31, bronze);
    block(x + 6, -4, z, 1, 4 + h * 0.9, 1, timber, 0.44);
    if (i !== 3 && i !== 5) beam([x - 1, 2, z], [x + 7, 2.55, z], 0.41, timber);
    if (i === 8) continue;
    if (i !== 2 && i !== 4) beam([x, 1.9, z], [x, 1.85, z + 5.7], 0.52, timber);
    if (!detail) continue;
    const eye: Point = [x - 1.11, h - 1.18, z];
    beam([x - 0.84, h - 0.73, z], [x - 1.28, h - 0.73, z], 0.12, brass);
    ring(...eye, 0.49);
    if (previous && i >= 3 && i <= 6) chain(previous, eye);
    previous = eye;
    if (i !== 3 && i !== 4) {
      for (let j = 0; j < 7; j++) block(x + 3, 2.32, z + j * 0.8, 7.8, 0.24, 0.71, timber);
      for (const end of [0, 5.7]) beam([x, 2.4, z + end], [x, 3.8, z + end], 0.13);
      beam([x, 3.8, z], [x, 3.8, z + 5.7], 0.084);
    }
  }
  return works;
}

export function quay(scene: Scene, detail: boolean) {
  const mesh = landing(detail).mesh(
    new ShaderMaterial({
      side: DoubleSide,
      vertexColors: true,
      uniforms: { grain: { value: weather }, sun: { value: breakLight }, fog: { value: SKY } },
      vertexShader: `varying vec3 p,tint; varying vec2 grainUV;
   void main(){p=position;tint=color;grainUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p,tint; varying vec2 grainUV;
   uniform sampler2D grain;uniform vec3 sun,fog;
   void main(){
     vec3 n=normalize(cross(dFdx(p),dFdy(p)));
     vec3 ray=p-cameraPosition;
     float d=length(ray);
     vec2 q=vec2(p.x+p.z,p.y);
     vec3 streak=texture2D(grain,q*vec2(1.7,.19)/256.).rgb;
     vec3 fleck=texture2D(grain,(q*vec2(3.2,8.)+streak.xy)/256.).rgb;
     float salt=1.-smoothstep(.07,.53,abs(p.y-1.2+.63*(streak.y-.5)));
     float course=p.y*.67+fleck.g*.042;
     float joint=(1.-smoothstep(.01,.046+fwidth(course),abs(fract(course)-.5)))*(1.-smoothstep(.1,.45,fwidth(course)));
     float rust=smoothstep(.57,.84,streak.x+.21*(fleck.x-.5))*(1.-smoothstep(20.,72.,d));
     vec3 c=mix(tint,vec3(.23,.071,.022),rust*.71);
     float wood=smoothstep(.025,.055,tint.r-tint.b)*(1.-step(.16,tint.r));
     float fibres=texture2D(grain,(grainUV*vec2(63.,4.)+.39*fleck.xy)/256.).b;
     c*=.43+.64*streak.z+.37*fleck.y+mix(-.49*joint,(fibres-.5)*.81,wood);
     c*=mix(vec3(.32,.43,.58),vec3(1.52,1.38,1.16),max(0.,dot(n,sun)))*(.8+.45*n.y);
     // Smoke trapped under the eaves and lime deposited at high water.
     float soot=smoothstep(.03,.16,tint.g-tint.r)*smoothstep(19.,23.,p.y)*(1.-smoothstep(26.,29.,p.y));
     c*=1.-soot*(.4+.55*streak.g);
     c+=vec3(.23,.28,.31)*salt*fleck.r;
     float shine=max(0.,dot(n,normalize(sun-ray/d)));
     vec3 metal=vec3(.47,.51,.57)*pow(shine,32.)*streak.r;
     vec3 damp=vec3(.065,.067,.067)*pow(shine,7.)*(.25+.75*fibres);
     c*=mix(1.,.62+.38*streak.g,wood);
     c+=mix(metal,damp,wood);
     if(tint.r>.94)c=vec3(3.2,1.14,.24)*(.81+.4*fleck.r);
     gl_FragColor=vec4(mix(c,fog,1.-exp(-d*d*.0000024)),1.);
     #include <colorspace_fragment>
   }`,
    }),
  );
  mesh.castShadow = mesh.receiveShadow = false;
  scene.add(mesh);
  if (detail) {
    // Fine chain links and rails are below a texel in the moving mirror.
    const mirror = landing(false).mesh(mesh.material);
    mirror.castShadow = mirror.receiveShadow = false;
    mirror.layers.set(1);
    scene.add(mirror);
  }
}
