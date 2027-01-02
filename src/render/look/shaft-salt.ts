/**
 * The salt ledges of the shaft in one draw. Every tile is made of fragments that share their
 * edges. Worn, they part and tilt; broken, they fall one by one. Free edges are chipped, and a
 * crust of crystal hangs underneath.
 */
import { DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector4 } from "three";
import { random } from "../../sim/boxes";
import type { Crust, Shaft } from "../../sim/shaft";
import { T } from "../../sim/tuning";
import { fragments, type Spot } from "./saltCuts";
import { type Point, Sculpt } from "./sculpt";
import { noise } from "./tide";

/** How deep the chips bite into a free edge, the same for both tiles that meet there. */
const chip = (x: number, z: number) =>
  0.25 + 0.3 * Math.abs(Math.sin(x * 2.3 + z * 1.7)) + 0.2 * Math.abs(Math.sin(x * 5.1 - z * 4.3));

function shape(shaft: Shaft) {
  const s = new Sculpt();
  const pivot: number[] = [];
  const tile: number[] = [];
  const rand = random(77);
  shaft.crusts.forEach((c, id) => {
    const { half } = c.solid.box;
    const open = (dx: number, dz: number) =>
      !Number.isFinite(shaft.floorAt(c.x + dx * half.x * 2, c.z + dz * half.z * 2, c.top, 0.1)) ||
      shaft.floorAt(c.x + dx * half.x * 2, c.z + dz * half.z * 2, c.top, 0.1) !== c.top;
    const sides = [open(-1, 0), open(1, 0), open(0, -1), open(0, 1)];
    const place = ([u, v]: Spot): Spot => {
      let x = c.x + u * half.x;
      let z = c.z + v * half.z;
      const bite = chip(x, z);
      // Chipped inward, fading toward the middle of the tile.
      if (sides[0]) x += bite * Math.max(0, -u) ** 3;
      if (sides[1]) x -= bite * Math.max(0, u) ** 3;
      if (sides[2]) z += bite * Math.max(0, -v) ** 3;
      if (sides[3]) z -= bite * Math.max(0, v) ** 3;
      return [x, z];
    };
    for (const f of fragments(id % 5)) {
      const [px, pz] = place([f.x, f.z]);
      const first = s.vertexCount;
      const steps = 3;
      const n = f.ring.length * steps;
      const rim: Spot[] = [];
      for (let i = 0; i < n; i++) {
        const a = f.ring[Math.floor(i / steps)];
        const b = f.ring[(Math.floor(i / steps) + 1) % f.ring.length];
        const t = (i % steps) / steps;
        rim.push(place([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
      }
      const deep = 0.8 + rand() * 0.7;
      const jag = rim.map(() => rand());
      // From the tip underneath, up the broken side, over the raised crust to the middle.
      const rows: [number, number, number][] = [
        [0, -deep - 0.3, 0],
        [0.6, -deep * 0.75, 0],
        [1.02, -0.5, 0],
        [1, -0.15, 0],
        [0.94, 0.04, 1],
        [0.65, 0, 1],
        [0, -0.02, 1],
      ];
      s.grid(n, rows.length - 1, (_u, _v, i, j) => {
        const [x, z] = rim[i % n];
        const [k, y, top] = rows[j];
        const r = jag[i % n];
        const rough = j < 3 ? (r - 0.5) * 0.3 : j === 4 ? r * 0.06 : 0;
        const at: Point = [px + (x - px) * k, c.top + y + rough, pz + (z - pz) * k];
        return [at, "#fff", 1, [j === 3 ? 1 : j === 4 ? 0.6 : j === 5 ? 0.1 : 0, top]];
      });
      // A few crystals grown on the rim.
      for (let m = 0; m < 1; m++) {
        const [x, z] = rim[Math.floor(rand() * n)];
        const cx = px + (x - px) * 0.85;
        const cz = pz + (z - pz) * 0.85;
        const h = 0.08 + rand() * 0.14;
        s.loft(
          "#fff",
          [
            [c.top - 0.02, h, h, cx, cz],
            [c.top + h, h * 0.7, h * 0.7, cx, cz],
            [c.top + h * 1.6, 0, 0, cx + h * 0.3, cz],
          ],
          4,
        );
      }
      for (let i = first; i < s.vertexCount; i++) {
        pivot.push(px, pz, f.phase);
        tile.push(id);
      }
    }
  });
  const g = s.geometry();
  g.deleteAttribute("color");
  g.setAttribute("pivot", new Float32BufferAttribute(pivot, 3));
  g.setAttribute("tile", new Float32BufferAttribute(tile, 1));
  return g;
}

export class SaltLedges {
  readonly mesh: Mesh;
  /** Per tile: wear, warning, seconds falling, and how far it has grown back. */
  private readonly state: Vector4[];
  private readonly time = { value: 0 };

  constructor(
    private readonly crusts: readonly Crust[],
    shaft: Shaft,
    private readonly calm: boolean,
  ) {
    this.state = crusts.map(() => new Vector4(0, 0, 0, 1));
    const material = new ShaderMaterial({
      side: DoubleSide,
      uniforms: { state: { value: this.state }, time: this.time },
      vertexShader: `attribute vec3 pivot; attribute float tile;
        uniform vec4 state[${crusts.length}]; uniform float time;
        varying vec3 at; varying vec3 nrm; varying vec2 q; varying vec2 hurt; varying float home;
        void main(){
          vec4 s=state[int(tile+.5)];
          float wear=s.x, warn=s.y, fall=s.z, grown=s.w, ph=pivot.z;
          vec3 p=position; vec2 l=p.xz-pivot.xy;
          float shake=warn>0.?sin(time*53.+ph*40.)*warn:0.;
          float tilt=wear*wear*.1+shake*.1+fall*1.7;
          vec2 ax=vec2(sin(ph*41.),cos(ph*41.));
          float side=dot(ax,l);
          float k=(1.-wear*(.03+wear*.12))*grown*(1.-smoothstep(.8,1.4,fall));
          vec2 m=l*k+ax*side*(cos(tilt)-1.)*k;
          q=uv; hurt=vec2(wear,warn); home=p.y;
          at=vec3(pivot.x+m.x, p.y+side*sin(tilt)-wear*wear*.12*ph+shake*.08-(9.+ph*8.)*fall*fall, pivot.y+m.y);
          nrm=normal;
          gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
        }`,
      fragmentShader: `varying vec3 at; varying vec3 nrm; varying vec2 q; varying vec2 hurt; varying float home; uniform float time; ${noise}
        void main(){
          vec3 eye=normalize(cameraPosition-at);
          vec3 N=normalize(cross(dFdx(at),dFdy(at))); if(dot(N,eye)<0.)N=-N;
          vec3 M=normalize(nrm); if(dot(M,eye)<0.)M=-M;
          N=normalize(mix(N,M,.55));
          vec2 p=at.xz;
          float haze=n(p*.45)+.33*n(p*1.7);
          float fine=(.6*n(p*9.)+.4*n(p*26.))-.5;
          float key=max(0.,dot(N,normalize(vec3(-.45,.8,.4))));
          // Pale crust with cold hollows and warm ridges, as on the salt outside.
          float ridge=pow(1.-abs(n(p*1.1+haze*1.5)-.5)*2.,5.);
          float drift=smoothstep(.5,1.1,haze+fine*.4);
          vec3 top=mix(vec3(.26,.32,.46),vec3(.62,.58,.55),drift);
          top+=vec3(.2,.17,.14)*ridge+fine*.16+q.x*.12;
          top+=step(.4,fine)*vec3(.35)*(.5+.5*sin(time*3.+p.x*20.));
          float layer=sin(home*7.+haze*6.+n(p*2.)*3.);
          vec3 wall=mix(vec3(.16,.2,.32),vec3(.42,.45,.55),.55+.2*layer+fine*.4);
          vec3 c=mix(wall,top,q.y)*(.5+.6*key)+vec3(.02,.03,.06);
          c*=1.-.4*hurt.x*q.y;
          float split=(1.-smoothstep(.0,.06,abs(fract(p.x*.7+p.y*.4+haze*1.3)-.5)))*smoothstep(.15,.6,hurt.x);
          c*=1.-split*.6;
          c+=vec3(1.,.28,.1)*(q.x*q.x*(hurt.x*hurt.x*.8+hurt.y*2.5)+split*hurt.x*.5);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(shape(shaft), material);
    this.mesh.frustumCulled = false;
  }

  draw(time: number) {
    this.time.value = this.calm ? 0 : time;
    const back = T.inside.salt.back;
    for (let i = 0; i < this.crusts.length; i++) {
      const c = this.crusts[i];
      const s = this.state[i];
      if (c.gone <= 0) {
        const warn = c.giving > 0 ? (this.calm ? 0.6 : 0.75 + 0.25 * Math.sin(time * 24)) : 0;
        s.set(c.crack, warn, 0, 1);
        continue;
      }
      const fell = back - c.gone;
      if (c.gone < 1.5) s.set(0, 0, 0, 1 - c.gone / 1.5);
      else s.set(1, 0, Math.min(fell, 2), fell < 1.5 ? 1 : 0);
    }
  }
}
