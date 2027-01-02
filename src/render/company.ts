import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  type Scene,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
} from "three";
import { AIR, CLING, type Company, DOWN, OUT, STRIDE, SWING, TETHER, ZIP } from "../sim/company";
import type { Fighter } from "../sim/fighter";
import { T } from "../sim/tuning";
import { Loads } from "./look/loads";
import { noOutline } from "./look/outfit";
import { reflect } from "./look/tide";
import { glow } from "./shapes";

/** Numbers per hunter that go to the graphics card. */
const WIDE = 24;
const NAMES = ["was", "now", "hookWas", "hookNow", "upWas", "upNow"] as const;
/** Pieces of one rope. */
const PIECES = 8;
/** Half the width of a rope in metres, and the least it may be in pixels. */
const ROPE = 0.025;
const THIN = 0.7;

/** What the company is drawn from. */
interface Crowd {
  readonly fighters: Fighter[];
}
const HEAD = `
attribute vec4 was, now, hookWas, hookNow, upWas, upNow;
uniform float between, clock, guard;
uniform vec3 eye, ward;
// How much of a hunter shows: nothing in front of the lens or between it and the player.
float shown(vec3 at){
  vec3 c=at+vec3(0.,1.,0.);
  vec3 line=ward-eye; float len=max(dot(line,line),1e-3);
  float t=clamp(dot(c-eye,line)/len,0.,1.);
  float off=length(c-eye-line*t);
  float close=smoothstep(3.,5.,length(c-eye));
  float wide=mix(1.2,2.6,t);
  return now.w*close*mix(1.,smoothstep(wide,wide+1.6,off),guard);
}
mat2 spin(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
`;

/** The frame of one body at this moment. */
const FRAME = `
vec3 at=mix(was.xyz,now.xyz,between);
float pose=was.w;
float size=shown(at);
vec3 go=(now.xyz-was.xyz)*${(1 / T.step).toFixed(1)};
vec3 up=normalize(mix(upWas.xyz,upNow.xyz,between));
float turnBy=upNow.w-upWas.w; turnBy-=6.2831853*floor(turnBy/6.2831853+.5);
float yaw=upWas.w+turnBy*between;
vec3 ahead=vec3(sin(yaw),0.,cos(yaw));
vec3 side=cross(up,ahead);
side=dot(side,side)<1e-4?vec3(cos(yaw),0.,-sin(yaw)):normalize(side);
vec3 fore=cross(side,up);
mat3 frame=mat3(side,up,fore);
float seed=SEED;
float run=pose<.5?min(1.,length(go.xz)/9.):0.;
float stride=sin(clock*9.+seed)*run;
// On the ground the body turns about its feet, in the air about its hips.
float pivot=pose<.5||pose>5.5?0.:.93;
vec3 root=at+vec3(0.,pivot+(pose>5.5?.2:abs(stride)*.106),0.);
`;

/** Where the lantern hangs on the pole. */
const LAMP = "vec3(.411,2.71,.3)";
/** How the limbs are held in each pose: 1 pulling, 2 free, 3 swinging, 4 drawn in, 5 clinging. */
const POLE = `
float beatOf(float seed){ return sin(clock*${((Math.PI * 2) / T.flight.cut).toFixed(2)}+seed*2.4); }
// How far an arm opens sideways and swings forward.
vec2 armOf(float pose,float s,float beat){
  // The right arm is bent forward already.
  float k=s>0.?.55:1.;
  if(pose>4.5) return s>0.?vec2(.4,.9+.6*beat):vec2(.5,2.6);
  if(pose>3.5) return vec2(.3,2.6*k);
  if(pose>2.5) return vec2(.8+.1*beat*s,.4);
  if(pose>1.5) return vec2(1.1,.2+.15*beat*s);
  return vec2(.1,1.1*k);
}
vec3 arm(vec3 q,float pose,float s,float beat){
  vec3 at=vec3(s*.2,1.39,0.), r=q-at; vec2 a=armOf(pose,s,beat);
  r.xy=spin(s*a.x)*r.xy;
  r.zy=spin(a.y)*r.zy;
  return at+r;
}
// The pole stays in the right hand and trails in flight.
vec3 pole(vec3 q,float pose,float beat){
  if(pose<.5||pose>5.5) return q;
  vec3 grip=vec3(.411,1.32,.21);
  vec3 r=(q-grip)*.75;
  float a=pose>4.5?-.9+.4*beat:pose>3.5?.1:pose>1.5?.7:-.5;
  r.zy=spin(a)*r.zy;
  return arm(grip,pose,1.,beat)+r;
}
`;

/** Marks each corner of the body with the limb it belongs to: 1 leg, 2 arm, 3 pole, signed by side. */
function limbs(body: BufferGeometry) {
  const pos = body.getAttribute("position");
  const index = body.index!;
  const group = Int32Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => {
    while (group[i] !== i) {
      group[i] = group[group[i]];
      i = group[i];
    }
    return i;
  };
  for (let i = 0; i < index.count; i += 3) {
    const a = find(index.getX(i));
    group[find(index.getX(i + 1))] = a;
    group[find(index.getX(i + 2))] = a;
  }
  const boxes = new Map<number, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const g = find(i);
    const b = boxes.get(g) ?? [1e9, 1e9, -1e9, -1e9];
    boxes.set(g, b);
    b[0] = Math.min(b[0], pos.getX(i));
    b[1] = Math.min(b[1], pos.getY(i));
    b[2] = Math.max(b[2], pos.getX(i));
    b[3] = Math.max(b[3], pos.getY(i));
  }
  const marks = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const [x0, y0, x1, y1] = boxes.get(find(i))!;
    const mid = (x0 + x1) / 2;
    if (x0 < 0 && x1 > 0) continue;
    if (y1 > 2 || (y1 - y0 > 1.5 && x1 - x0 < 0.15)) marks[i] = 3;
    else if (y0 < 0.2) marks[i] = Math.sign(mid);
    else if (y0 > 0.6) marks[i] = 2 * Math.sign(mid);
  }
  return new BufferAttribute(marks, 1);
}

/**
 * Draws the whole company and its ropes. On each rule step the last two moments of every hunter go
 * to the graphics card, which works out the moments between, the pose of each body and the curve
 * of each rope.
 */
export class CompanyLook {
  readonly bodies: Mesh<InstancedBufferGeometry, MeshStandardMaterial>;
  readonly ropes: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly lamps: Points<BufferGeometry, PointsMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: InstancedInterleavedBuffer;
  private readonly lampBuffer: InterleavedBuffer;
  private readonly loads: Loads;
  private readonly uniforms = {
    between: { value: 1 },
    clock: { value: 0 },
    guard: { value: 0 },
    eye: { value: new Vector3() },
    ward: { value: new Vector3() },
    screen: { value: new Vector2(1280, 720) },
  };
  private readonly jumps: Uint16Array;
  private field: { readonly company: Company; readonly outcome: string } | null = null;
  private seen = -1;
  private viewer = -1;
  private readonly reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  constructor(scene: Scene, body: BufferGeometry, world: Crowd) {
    const n = Math.max(1, world.fighters.length);
    this.data = new Float32Array(n * WIDE);
    this.jumps = new Uint16Array(n).fill(0xffff);
    this.buffer = new InstancedInterleavedBuffer(this.data, WIDE).setUsage(DynamicDrawUsage);
    this.lampBuffer = new InterleavedBuffer(this.data, WIDE).setUsage(DynamicDrawUsage);
    const fill = (g: BufferGeometry, from: InterleavedBuffer) => {
      for (const [k, name] of NAMES.entries())
        g.setAttribute(name, new InterleavedBufferAttribute(from, 4, k * 4));
    };
    const u = this.uniforms;

    const shape = new InstancedBufferGeometry();
    for (const [k, a] of Object.entries(body.attributes)) shape.setAttribute(k, a);
    shape.index = body.index;
    shape.setAttribute("limb", limbs(body));
    shape.instanceCount = world.fighters.length;
    fill(shape, this.buffer);
    // Someone who runs past in front is no stone to see the player through.
    const cloth = noOutline(new MeshStandardMaterial({ vertexColors: true, flatShading: true }));
    cloth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader =
        `attribute float limb;\n${HEAD}${POLE}` +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          `${FRAME.replace("SEED", "float(gl_InstanceID)")}
          vec3 q=position;
          float kind=abs(limb), s=sign(limb);
          float beat=beatOf(seed);
          if(pose>5.5){ q.zy=spin(-1.52)*q.zy; }
          else if(pose<.5){ q.zy=spin(-run*.13)*q.zy; q.xy=spin(stride*.061)*q.xy; }
          else if(kind>2.5) q=pole(q,pose,beat);
          else if(kind>1.5) q=arm(q,pose,s,beat);
          else if(kind>.5){          } else if(kind>.5){
            vec3 r=q-vec3(s*.13,.75,0.);
            float kick=pose>4.5?-.7+.2*s:pose>3.5?.15:pose>1.5?(s>0.?-.9:.35)+.2*beat*s:-.3*s;
            r.zy=spin(-kick)*r.zy;
            q=vec3(s*.13,.75,0.)+r;
          } else if(pose>1.5&&q.y<.9) q.z-=(.9-q.y)*.5;
          vec3 transformed=root+frame*(q-vec3(0.,pivot,0.))*size;`,
        );
    };
    cloth.customProgramCacheKey = () => "company";
    this.bodies = new Mesh(shape, cloth);
    this.bodies.frustumCulled = false;
    this.bodies.renderOrder = 4;

    const lights = new BufferGeometry();
    lights.setAttribute("position", new InterleavedBufferAttribute(this.lampBuffer, 3, 4));
    fill(lights, this.lampBuffer);
    lights.setDrawRange(0, world.fighters.length);
    const light = new PointsMaterial({
      map: glow(),
      color: "#ffb54d",
      size: 0.68,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    });
    light.color.multiplyScalar(2.75);
    light.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader =
        `${HEAD}${POLE}` +
        s.vertexShader
          .replace(
            "#include <begin_vertex>",
            `${FRAME.replace("SEED", "float(gl_VertexID)")}
            float beat=beatOf(seed);
            vec3 q=pole(${LAMP},pose,beat);
            if(pose<.5){ q.zy=spin(-run*.13)*q.zy; q.xy=spin(stride*.061)*q.xy; }
            vec3 transformed=root+frame*(q-vec3(0.,pivot,0.));`,
          )
          .replace(
            "#include <fog_vertex>",
            `gl_PointSize*=size; if(size<.01||pose>5.5) gl_Position=vec4(2.,2.,2.,1.);`,
          );
    };
    light.customProgramCacheKey = () => "company lamps";
    this.lamps = new Points(lights, light);
    this.lamps.frustumCulled = false;

    // A flat ribbon that faces the lens, never thinner than a pixel or so, so it does not flicker.
    const strip = new InstancedBufferGeometry();
    const t = new Float32Array((PIECES + 1) * 6);
    const idx: number[] = [];
    for (let i = 0; i <= PIECES; i++) {
      t.set([i / PIECES, -1, 0, i / PIECES, 1, 0], i * 6);
      const a = i * 2;
      if (i < PIECES) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    strip.setAttribute("position", new BufferAttribute(t, 3));
    strip.setIndex(idx);
    strip.instanceCount = world.fighters.length;
    fill(strip, this.buffer);
    const line = new ShaderMaterial({
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        ...u,
        tint: { value: new Color("#9a9c9c") },
      },
      fog: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      vertexShader: `${HEAD}
      uniform vec2 screen;
      varying float alpha;
      #include <fog_pars_vertex>
      void main(){
        float paid=mix(hookWas.w,hookNow.w,between);
        vec3 at=mix(was.xyz,now.xyz,between);
        vec3 hk=mix(hookWas.xyz,hookNow.xyz,between);
        vec3 hip=at+vec3(0.,1.,0.);
        vec3 way=hk-hip; float len=max(length(way),1e-3); way/=len;
        vec3 end=hip+way*len*paid;
        vec3 go=(now.xyz-was.xyz)*${(1 / T.step).toFixed(1)};
        float k=position.x, bow=4.*k*(1.-k)*len*paid;
        // Tight on a pull, a little bowed on a swing, slack on the way out and back.
        float slack=paid<.999?.07:was.w>3.5?.004:was.w>2.5?.014:.02;
        vec3 p=mix(hip,end,k);
        p.y-=slack*bow;
        p-=clamp(go/40.,-1.,1.)*.012*bow;
        vec3 toEye=cameraPosition-p; float d=length(toEye);
        vec3 across=cross(way,toEye);
        across=dot(across,across)<1e-8?vec3(1.,0.,0.):normalize(across);
        float least=${THIN.toFixed(2)}*2.*d/(projectionMatrix[1].y*screen.y);
        float wide=max(${ROPE.toFixed(3)},least);
        // Thinner than a pixel it fades instead of growing fat.
        alpha=shown(at)*clamp(${ROPE.toFixed(3)}/least*1.5,.42,.62);
        vec3 c=ward-eye; float along=clamp(dot(p-eye,c)/max(dot(c,c),1e-3),0.,1.);
        alpha*=mix(1.,smoothstep(1.,3.,length(p-eye-c*along)),guard);
        vec4 mvPosition=viewMatrix*vec4(p+across*position.y*wide,1.);
        gl_Position=paid<.01||now.w<.01?vec4(2.,2.,2.,1.):projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
      fragmentShader: `uniform vec3 tint; varying float alpha;
      #include <fog_pars_fragment>
      void main(){
        gl_FragColor=vec4(tint,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    });
    this.ropes = new Mesh(strip, line);
    this.ropes.frustumCulled = false;
    this.ropes.renderOrder = 3;

    // The company is reflected in the tide, which has no shadow receiver.
    reflect(this.bodies);
    reflect(this.lamps);
    this.loads = new Loads(scene);
    scene.add(this.bodies, this.lamps, this.ropes);
  }

  /** Follows the company of a battle. Without one, other fighters are shown as they stand. */
  follow(field: Crowd & { readonly company: Company; readonly outcome: string }) {
    this.field = field;
    this.take(field, field.company, -1);
  }

  /** The size of the picture in pixels. */
  resize(width: number, height: number) {
    this.uniforms.screen.value.set(width, height);
  }

  /** Where the lens ended up for this picture. */
  watch(eye: Vector3) {
    this.uniforms.eye.value.copy(eye);
  }

  /** Every picture. Only after a rule step is there anything to do for each hunter. */
  draw(world: Crowd, me: Fighter, eye: Vector3, time: number, between = 1) {
    const u = this.uniforms;
    const field = this.field;
    if (!field) this.plain(world, me);
    else {
      const c = field.company;
      if (c.steps !== this.seen || me.id !== this.viewer) {
        this.take(world, c, me.id);
        if (field.outcome === "calm") this.loads.draw(world.fighters);
      }
    }
    u.between.value = between;
    u.clock.value = time;
    u.eye.value.copy(eye);
    u.ward.value.set(me.pos.x, me.pos.y + 1, me.pos.z);
    u.guard.value = field?.outcome === "fighting" ? 1 : 0;
  }

  private take(world: Crowd, c: Company, viewer: number) {
    const D = this.data,
      B = c.body,
      P = c.before;
    const gap = this.seen < 0 ? 1 : Math.max(1, c.steps - this.seen);
    const ease = 1 - Math.exp(-10 * T.step * gap);
    const calm = this.reduced?.matches ? 0.5 : 1;
    this.seen = c.steps;
    this.viewer = viewer;
    let any = false,
      roped = false;
    for (let i = 0; i < c.count; i++) {
      const d = i * WIDE,
        o = i * STRIDE,
        k = i * 6;
      const mode = c.mode[i];
      const f = world.fighters[i];
      if (mode === OUT || i === viewer) {
        // Another person, drawn where they are.
        if (i === viewer) D[d + 7] = 0;
        else {
          this.one(i, f);
          any = true;
        }
        continue;
      }
      const isNew = this.jumps[i] !== c.jumps[i] || D[d + 7] === 0;
      this.jumps[i] = c.jumps[i];
      const x = B[o],
        y = B[o + 1],
        z = B[o + 2];
      D[d] = isNew ? x : P[k];
      D[d + 1] = isNew ? y : P[k + 1];
      D[d + 2] = isNew ? z : P[k + 2];
      D[d + 4] = x;
      D[d + 5] = y;
      D[d + 6] = z;
      D[d + 7] = mode === DOWN && f.downFor > 3 ? 0 : 1;
      D[d + 8] = P[k + 3];
      D[d + 9] = P[k + 4];
      D[d + 10] = P[k + 5];
      D[d + 11] = c.paidBefore[i];
      D[d + 12] = B[o + 6];
      D[d + 13] = B[o + 7];
      D[d + 14] = B[o + 8];
      D[d + 15] = c.paid[i];
      any = true;
      if (c.paid[i] > 0 || c.paidBefore[i] > 0) roped = true;

      const fx = c.facing[i * 2],
        fz = c.facing[i * 2 + 1];
      let ux = 0,
        uy = 1,
        uz = 0,
        pose = 0;
      if (mode === SWING || mode === ZIP) {
        let hx = B[o + 6] - x,
          hy = B[o + 7] - y,
          hz = B[o + 8] - z;
        const l = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
        hx /= l;
        hy /= l;
        hz /= l;
        if (mode === ZIP) {
          pose = 4;
          ux = hx;
          uy = hy + 0.35;
          uz = hz;
        } else {
          pose = 3;
          ux = hx * 0.8 * calm + fx * 0.25;
          uy = Math.max(0.2, hy) + 0.5;
          uz = hz * 0.8 * calm + fz * 0.25;
        }
      } else if (mode === AIR) {
        pose = 2;
        const vx = B[o + 3],
          vz = B[o + 5];
        const sp = Math.sqrt(vx * vx + vz * vz);
        const lean = Math.min(0.8, sp / 40) * calm;
        ux = fx * lean;
        uz = fz * lean;
        uy = 1;
      } else if (mode === CLING) {
        pose = 5;
        const nx = c.normal[i * 3],
          ny = c.normal[i * 3 + 1],
          nz = c.normal[i * 3 + 2];
        if (ny > 0.55) {
          ux = fx * 0.3;
          uz = fz * 0.3;
        } else {
          // Along the wall, leaning in a little.
          ux = -nx * (ny + 0.2);
          uy = 1 - ny * ny;
          uz = -nz * (ny + 0.2);
          if (uy < 0.3) uy = 0.3;
        }
      } else if (mode === TETHER) {
        pose = 1;
        ux = -fx * 0.2;
        uz = -fz * 0.2;
      } else if (mode === DOWN) pose = 6;
      D[d + 3] = pose;
      const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      ux /= l;
      uy /= l;
      uz /= l;
      const yaw = Math.atan2(fx, fz);
      if (isNew) {
        D[d + 16] = D[d + 20] = ux;
        D[d + 17] = D[d + 21] = uy;
        D[d + 18] = D[d + 22] = uz;
        D[d + 19] = D[d + 23] = yaw;
      } else {
        D[d + 16] = D[d + 20];
        D[d + 17] = D[d + 21];
        D[d + 18] = D[d + 22];
        D[d + 19] = D[d + 23];
        D[d + 20] += (ux - D[d + 20]) * ease;
        D[d + 21] += (uy - D[d + 21]) * ease;
        D[d + 22] += (uz - D[d + 22]) * ease;
        let turn = yaw - D[d + 23];
        turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
        let next = D[d + 23] + turn * ease;
        if (next > Math.PI) next -= Math.PI * 2;
        else if (next < -Math.PI) next += Math.PI * 2;
        D[d + 23] = next;
      }
    }
    this.bodies.visible = this.lamps.visible = any;
    this.ropes.visible = roped;
    this.buffer.needsUpdate = true;
    this.lampBuffer.needsUpdate = true;
  }

  private plain(world: Crowd, me: Fighter) {
    let any = false;
    for (let i = 0; i < world.fighters.length; i++) {
      const f = world.fighters[i];
      if (f === me) this.data[i * WIDE + 7] = 0;
      else {
        this.one(i, f);
        any = true;
      }
    }
    this.bodies.visible = this.lamps.visible = any;
    this.ropes.visible = false;
    if (!any) return;
    this.buffer.needsUpdate = true;
    this.lampBuffer.needsUpdate = true;
  }
  private one(i: number, f: Fighter) {
    const D = this.data,
      d = i * WIDE;
    const down = f.state === "down";
    D[d] = f.pos.x - f.vel.x * T.step;
    D[d + 1] = f.pos.y;
    D[d + 2] = f.pos.z - f.vel.z * T.step;
    D[d + 3] = down ? 6 : 0;
    D[d + 4] = f.pos.x;
    D[d + 5] = f.pos.y;
    D[d + 6] = f.pos.z;
    D[d + 7] = down && f.downFor > 3 ? 0 : 1;
    D[d + 11] = D[d + 15] = 0;
    D[d + 16] = D[d + 20] = D[d + 18] = D[d + 22] = 0;
    D[d + 17] = D[d + 21] = 1;
    D[d + 19] = D[d + 23] = f.facing;
  }
}
