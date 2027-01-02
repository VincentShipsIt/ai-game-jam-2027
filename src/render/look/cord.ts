import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GreaterDepth,
  HalfFloatType,
  LessEqualDepth,
  Mesh,
  NotEqualStencilFunc,
  OneMinusSrcAlphaFactor,
  type Scene,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  ZeroFactor,
} from "three";
import { arcOf, BACK, type Bend, BITE, bend, type Line } from "../line";

/**
 * The colour of the cable alone. Red, orange and gold belong to warnings, cracks, lamps and the
 * bar of a cable about to tear; blue to seams and violet to the counter. This rose lies between.
 */
export const CORD = "#ff2f92";
const CORE = "#ffc2de";
const EDGE = "#14060f";

/** The least width of the cable in CSS pixels, without its outline: 3 on a phone, 3.5 on a desk. */
export const leastWidth = (width: number, height: number) =>
  3 + 0.5 * Math.min(1, Math.max(0, (Math.max(width, height) - 844) / (1440 - 844)));

/** Width in metres, and the most it may take on screen close by, in CSS pixels. */
const THICK = 0.06;
const MOST = 8;
const ROWS = 48;
/** The least width of the dark edge on each side, in CSS pixels. Softened, one whole pixel stays dark. */
export const RIM = 2;

const vertex = `
attribute vec3 dir;
attribute vec2 corner;
attribute vec3 info;
uniform vec2 screen;
uniform vec4 shape;
uniform float behind,bold;
uniform vec4 mark;
uniform vec3 ends[2];
varying vec2 q;
varying vec3 v;
varying vec2 px;
void main(){
  q=corner; v=info; px=vec2(1.);
  if(info.x>2.5){
    // The marker at the edge of the picture, in pixels from its middle.
    vec2 n=mark.zw;
    vec2 at=mark.xy+(n*corner.x+vec2(-n.y,n.x)*corner.y)*16.;
    gl_Position=vec4(at/screen*2.,0.,1.);
    return;
  }
  vec3 at=position, way=dir;
  if(info.x<1.5){
    // Seen end on, a bend would look like a loop. It flattens as the eye comes in line with it.
    vec3 axis=ends[1]-ends[0];
    vec3 base=ends[0]+axis*(info.x<.5?corner.x:1.);
    float l=max(length(axis),1e-3);
    axis/=l;
    float open=length(cross(axis,normalize(base-cameraPosition)));
    float keep=clamp(open*1.6,.12,1.);
    at=mix(base,position,keep);
    way=mix(axis*max(dot(dir,axis),.05),dir,keep);
  }
  vec4 a=viewMatrix*vec4(at,1.);
  vec4 b=viewMatrix*vec4(at+way,1.);
  const float near=-.4;
  if(a.z>near&&b.z>near){gl_Position=vec4(2.,2.,2.,1.);return;}
  if(a.z>near) a=mix(a,b,(near-a.z)/(b.z-a.z));
  if(b.z>near) b=mix(b,a,(near-b.z)/(a.z-b.z));
  vec4 ca=projectionMatrix*a, cb=projectionMatrix*b;
  vec2 d=(cb.xy/cb.w-ca.xy/ca.w)*screen;
  d=length(d)>1e-3?normalize(d):vec2(1.,0.);
  vec2 n=vec2(-d.y,d.x);
  float scale=projectionMatrix[1][1]*screen.y*.5/max(.01,-a.z);
  vec2 off;
  if(info.x<.5){
    float core=clamp(shape.x*scale,shape.y,shape.z)*shape.w;
    float rim=max(${RIM.toFixed(1)},core*.5)*bold+core*.5;
    if(behind>.5){core=max(1.8,core*.5);rim=0.;}
    float reach=core*.5+rim+1.;
    off=n*corner.y*reach;
    px=vec2(corner.y*reach,core*.5);
  }else{
    float size=info.x<1.5?clamp(.4*scale,13.,22.)*(1.+.6*info.y):clamp(1.6*scale,26.,60.)*(.4+.8*sqrt(info.y));
    off=(d*corner.x+n*corner.y)*size;
    px=vec2(size,0.);
    // A little toward the eye, so that the stone it sits in does not cut it.
    a.xyz*=1.-min(.6,2.5/max(.1,length(a.xyz)));
    ca=projectionMatrix*a;
  }
  ca.xy+=off/screen*2.*ca.w;
  gl_Position=ca;
}`;

const fragment = `
uniform vec3 tint,light,edge;
uniform vec4 look;
uniform float behind,gain,bold;
varying vec2 q;
varying vec3 v;
varying vec2 px;
void main(){
  vec3 body=tint*gain, core=light*gain;
  vec3 c; float a;
  if(v.x<.5){
    float r=abs(px.x), w=px.y;
    if(behind>.5){
      gl_FragColor=vec4(mix(body,core,.25),(1.-smoothstep(w-.5,w+.7,r))*.6);
      #include <colorspace_fragment>
      return;
    }
    // Light that runs toward the hip while the drum draws in, and swells the cable as it passes.
    float run=fract(v.y/look.w+look.z);
    float pulse=look.y*smoothstep(.0,.1,run)*(1.-smoothstep(.25,.55,run));
    float rim=max(${RIM.toFixed(1)},w)*bold;
    w*=1.+.7*pulse;
    a=1.-smoothstep(w+rim-.4,w+rim+.6,r);
    float inner=mix(.22,.8,pulse)*mix(.5,1.,look.x);
    vec3 fill=mix(body*mix(.8,1.,look.x),core,(1.-smoothstep(w*inner-.7,w*inner+.5,r))*.85);
    fill=mix(fill,core,pulse*.6);
    c=mix(fill,edge,smoothstep(w-.5,w+.5,r));
  }else if(v.x<1.5){
    // The head of the hook: a barbed point.
    vec2 p=q;
    float y=abs(p.y);
    float head=max(y-(.55-p.x)*.62,-.35-p.x+y*.5);
    float shaft=max(y-.13,max(-1.-p.x,p.x));
    float s=min(head,shaft)*px.x;
    if(behind>.5){
      gl_FragColor=vec4(mix(body,core,.25),(1.-smoothstep(-.5,.5,s))*.6);
      #include <colorspace_fragment>
      return;
    }
    a=1.-smoothstep(1.6,2.6,s);
    c=mix(mix(core,body,smoothstep(-2.6,-1.2,s)),edge,smoothstep(-.4,.5,s));
  }else if(v.x<2.5){
    // The bite: a ring that snaps shut on the point, and four short rays.
    float r=length(q);
    float t=v.y;
    float ring=abs(r-.62)*px.x;
    vec2 k=abs(vec2(q.x+q.y,q.x-q.y)*.7071);
    float ray=max(min(k.x,k.y)*px.x-1.2*(1.-r),max(.7-r,r-1.)*px.x);
    float w=mix(3.2,1.4,t);
    float s=min(ring-w,ray);
    a=(1.-smoothstep(1.4,2.4,s))*(1.-smoothstep(.55,1.,t));
    c=mix(mix(core,body,smoothstep(-w,-.3,s)),edge,smoothstep(-.3,.6,s));
  }else{
    // A chevron at the edge, where the cable leaves the picture.
    vec2 p=vec2(q.x,abs(q.y));
    vec2 e=vec2(-.75,.62), o=p-vec2(.4,0.);
    float s=(length(o-e*clamp(dot(o,e)/dot(e,e),0.,1.))-.17)*16.;
    a=1.-smoothstep(2.,3.,s);
    c=mix(mix(core,body,smoothstep(-2.2,-.8,s)),edge,smoothstep(-.4,.5,s));
  }
  if(a<.01) discard;
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;

/** The size of the picture in CSS pixels, and whether it is drawn in high range. */
function fit(renderer: WebGLRenderer, screen: Vector2) {
  // Asked of the renderer: asking the page would lay it out again in every picture.
  renderer.getSize(screen);
  return renderer.getRenderTarget()?.texture.type === HalfFloatType;
}

const QUADS = 3;
const COUNT = ROWS * 2 + QUADS * 4;
const along = new Vector3(),
  p = new Vector3(),
  e0 = new Vector3(),
  e1 = new Vector3();

/**
 * Where the cable from `from` to `to` leaves the picture, in pixels from its middle, and the way it
 * runs there. False while `to` is inside the picture.
 */
export function exitOf(
  camera: Camera,
  from: Vector3,
  to: Vector3,
  screen: Vector2,
  inset: number,
  at: Vector2,
  way: Vector2,
) {
  e0.copy(from).applyMatrix4(camera.matrixWorldInverse);
  e1.copy(to).applyMatrix4(camera.matrixWorldInverse);
  const near = -0.5;
  const m = camera.projectionMatrix.elements;
  const hw = screen.x / 2,
    hh = screen.y / 2;
  if (e1.z < near) {
    const x = ((e1.x * m[0]) / -e1.z) * hw,
      y = ((e1.y * m[5]) / -e1.z) * hh;
    if (Math.abs(x) <= hw && Math.abs(y) <= hh) return false;
  }
  if (e0.z > near && e1.z > near) {
    // Both behind the eye: point the way the hook lies.
    way.set(e1.x, e1.y);
    if (way.lengthSq() < 1e-6) way.set(0, -1);
    way.normalize();
    const k = Math.min(
      (hw - inset) / Math.max(1e-4, Math.abs(way.x)),
      (hh - inset) / Math.max(1e-4, Math.abs(way.y)),
    );
    at.copy(way).multiplyScalar(k);
    return true;
  }
  if (e1.z > near) e1.lerp(e0, (near - e1.z) / (e0.z - e1.z));
  if (e0.z > near) e0.lerp(e1, (near - e0.z) / (e1.z - e0.z));
  const x0 = ((e0.x * m[0]) / -e0.z) * hw,
    y0 = ((e0.y * m[5]) / -e0.z) * hh,
    x1 = ((e1.x * m[0]) / -e1.z) * hw,
    y1 = ((e1.y * m[5]) / -e1.z) * hh;
  const dx = x1 - x0,
    dy = y1 - y0;
  const bx = hw - inset,
    by = hh - inset;
  let t = 1;
  if (dx > 1e-6) t = Math.min(t, (bx - x0) / dx);
  if (dx < -1e-6) t = Math.min(t, (-bx - x0) / dx);
  if (dy > 1e-6) t = Math.min(t, (by - y0) / dy);
  if (dy < -1e-6) t = Math.min(t, (-by - y0) / dy);
  t = Math.max(0, t);
  at.set(Math.max(-bx, Math.min(bx, x0 + dx * t)), Math.max(-by, Math.min(by, y0 + dy * t)));
  way.set(dx, dy);
  if (way.lengthSq() < 1e-6) way.copy(at);
  way.normalize();
  return true;
}

/** The hunter's own cable, its head, the sign of its bite and its marker: one draw, and one more behind stone. */
export class Cord {
  private readonly pos = new Float32Array(COUNT * 3);
  private readonly dir = new Float32Array(COUNT * 3);
  private readonly info = new Float32Array(COUNT * 3);
  private readonly path = new Float32Array(ROWS * 3);
  private readonly geometry = new BufferGeometry();
  private readonly uniforms = {
    screen: { value: new Vector2(1280, 720) },
    shape: { value: new Vector4(THICK, 3.5, MOST, 1) },
    look: { value: new Vector4(1, 0, 0, 6) },
    tint: { value: new Color(CORD) },
    light: { value: new Color(CORE) },
    edge: { value: new Color(EDGE) },
    gain: { value: 1 },
    mark: { value: new Vector4() },
    ends: { value: [new Vector3(), new Vector3()] },
    bold: { value: 1 },
  };
  private readonly front: Mesh;
  private readonly back: Mesh;
  private readonly at = new Vector2();
  private readonly way = new Vector2();
  private readonly end = new Vector3();
  private readonly start = new Vector3();
  private readonly mark = new Vector3();
  private readonly bend: Bend = { hang: 0, side: 0, wave: 0, turns: 2, phase: 0, tremble: 0 };
  private sag = 0;
  private tight = 0;
  private run = 0;
  private flow = 0;
  private isMarked = false;
  /** The height of the ground under the hunter. */
  floor = Number.NEGATIVE_INFINITY;

  constructor(
    scene: Scene,
    private readonly isInside = false,
  ) {
    const g = this.geometry;
    if (isInside) this.uniforms.bold.value = 1.5;
    const live = (a: Float32Array) => new BufferAttribute(a, 3).setUsage(DynamicDrawUsage);
    g.setAttribute("position", live(this.pos));
    g.setAttribute("dir", live(this.dir));
    g.setAttribute("info", live(this.info));
    const corner = new Float32Array(COUNT * 2);
    const index: number[] = [];
    for (let i = 0; i < ROWS; i++) {
      corner.set([i / (ROWS - 1), -1, i / (ROWS - 1), 1], i * 4);
      if (i < ROWS - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const ribbon = index.length;
    for (let k = 0; k < QUADS; k++) {
      const i = ROWS * 2 + k * 4;
      corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 2);
      index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    g.setAttribute("corner", new BufferAttribute(corner, 2));
    g.setIndex(index);
    const make = (behind: number) =>
      new ShaderMaterial({
        uniforms: { ...this.uniforms, behind: { value: behind } },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        depthFunc: behind ? GreaterDepth : LessEqualDepth,
        // In front it takes its share out of the alpha of the picture, which keeps glow off it.
        ...(behind
          ? {}
          : {
              blending: CustomBlending,
              blendSrc: SrcAlphaFactor,
              blendDst: OneMinusSrcAlphaFactor,
              blendSrcAlpha: ZeroFactor,
              blendDstAlpha: OneMinusSrcAlphaFactor,
            }),
        // Behind the hunter's own body it stays hidden.
        stencilWrite: !!behind,
        stencilFunc: NotEqualStencilFunc,
        stencilRef: 1,
      });
    this.front = new Mesh(g, make(0));
    const under = new BufferGeometry();
    for (const name of ["position", "dir", "info", "corner"])
      under.setAttribute(name, g.getAttribute(name));
    under.setIndex(g.index);
    under.setDrawRange(0, ribbon + 6);
    this.back = new Mesh(under, make(1));
    for (const m of [this.front, this.back]) m.frustumCulled = m.visible = false;
    // After rain, sparks, wind and trails.
    this.back.renderOrder = 20;
    this.front.renderOrder = 21;
    this.quad(2, 0, 0, 0, 0, 0, 0, 3, 0, 0);
    this.back.onBeforeRender = (renderer, _s, camera) => this.ready(renderer, camera);
    this.front.onBeforeRender = (renderer, _s, camera) => this.ready(renderer, camera);
    scene.add(this.back, this.front);
  }

  private ready(renderer: WebGLRenderer, camera: Camera) {
    const screen = this.uniforms.screen.value;
    const isHigh = fit(renderer, screen);
    // Inside, bright colours bloom sooner.
    this.uniforms.gain.value = !isHigh ? 1 : this.isInside ? 0.9 : 1.45;
    this.uniforms.shape.value.y = leastWidth(screen.x, screen.y) + (this.isInside ? 1.5 : 0);
    const shows =
      this.isMarked && exitOf(camera, this.start, this.mark, screen, 26, this.at, this.way);
    // A uniform, because what is written to the corners here would only arrive a picture later.
    if (shows) {
      // Beside the cable, toward the middle of that edge, so that neither hides the other.
      const { at, way } = this;
      const side = way.x * at.y - way.y * at.x > 0 ? -1 : 1;
      const x = Math.max(24 - screen.x / 2, Math.min(screen.x / 2 - 24, at.x - way.y * 30 * side)),
        y = Math.max(24 - screen.y / 2, Math.min(screen.y / 2 - 24, at.y + way.x * 30 * side));
      this.uniforms.mark.value.set(x, y, way.x, way.y);
    } else this.uniforms.mark.value.set(0, 0, 0, 0);
  }

  private quad(
    k: number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    kind: number,
    a: number,
    b: number,
  ) {
    for (let i = 0; i < 4; i++) {
      const o = (ROWS * 2 + k * 4 + i) * 3;
      this.pos[o] = x;
      this.pos[o + 1] = y;
      this.pos[o + 2] = z;
      this.dir[o] = dx;
      this.dir[o + 1] = dy;
      this.dir[o + 2] = dz;
      this.info[o] = kind;
      this.info[o + 1] = a;
      this.info[o + 2] = b;
    }
  }
  private hide(k: number) {
    this.quad(k, 0, 0, 0, 1, 0, 0, 3, 0, 0);
  }

  draw(line: Line, dt: number, time: number, reduced: boolean) {
    const shows = line.isOut && line.out > 0.001;
    this.front.visible = this.back.visible = shows;
    if (!shows) {
      this.sag = 1;
      this.tight = this.flow = 0;
      return;
    }
    const { state } = line;
    if (line.threw) {
      this.sag = 1;
      this.tight = 0;
    }
    const pulls = line.pulls;
    // It snaps tight, and goes slack a little slower.
    this.sag += ((pulls ? 0 : 1) - this.sag) * (1 - Math.exp(-(pulls ? 40 : 14) * dt));
    if (pulls && this.sag < 0.03) this.sag = 0;
    this.tight += ((pulls ? 1 : 0) - this.tight) * (1 - Math.exp(-25 * dt));
    const reels = state === "reeling";
    this.flow += ((reels ? 1 : 0) - this.flow) * (1 - Math.exp(-20 * dt));

    this.start.copy(line.from);
    this.end.copy(line.to);
    this.uniforms.ends.value[0].copy(this.start);
    this.uniforms.ends.value[1].copy(this.end);
    this.mark.copy(line.anchor);
    this.isMarked = state !== "back";
    const length = along.subVectors(this.end, this.start).length();
    along.divideScalar(length || 1);

    const room = Math.min(1, length / 14);
    const still = reduced ? 0 : 1;
    const b = this.bend;
    b.tremble = 0;
    if (state === "thrown") arcOf(length, line.out, b);
    else if (state === "back") {
      const k = Math.min(1, line.age / BACK);
      const big = Math.min(2.5, length / 16);
      b.hang = (1.6 + 1.2 * k) * big;
      b.side = 0;
      b.wave = (0.7 + 0.5 * k) * big;
      b.turns = 1.5;
      b.phase = time * -20 * still;
    } else if (pulls) {
      // Whatever bend it had is drawn straight.
      const k = this.sag > 0 ? Math.exp(-40 * dt) : 0;
      b.hang *= k;
      b.side *= k;
      b.wave *= k;
      // A tight cable trembles finely, most just after the bite.
      const snap = Math.max(0, 1 - line.sinceBite / 0.35);
      b.tremble =
        still * room * (0.025 + 0.05 * line.tension + 0.12 * snap * snap) * Math.sin(time * 95);
    } else {
      const k = 1 - Math.exp(-14 * dt);
      // It never sags through the ground the hunter stands on.
      const hang = Math.min(
        2.6,
        0.07 * length + 0.3,
        Math.max(0.3, (this.start.y + this.end.y) / 2 - this.floor),
      );
      b.hang += (hang - b.hang) * k;
      b.side -= b.side * k;
      b.wave += (0.35 * room - b.wave) * k;
      b.turns = 2;
      b.phase = time * 7 * still;
    }
    bend(this.start, this.end, b, this.path);
    for (let i = 0; i < ROWS; i++) {
      const a = Math.max(0, i - 1) * 3,
        b = Math.min(ROWS - 1, i + 1) * 3;
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 3;
        for (let c = 0; c < 3; c++) {
          this.pos[o + c] = this.path[i * 3 + c];
          this.dir[o + c] = (this.path[b + c] - this.path[a + c]) * 0.5;
        }
        this.info[o] = 0;
        // Metres from the hip, so the light keeps its place on the cable.
        this.info[o + 1] = (i / (ROWS - 1)) * length;
        this.info[o + 2] = 0;
      }
    }
    const gap = Math.max(4, Math.min(9, length / 4));
    if (reels) this.run = (this.run + (dt * Math.min(26, 10 + line.reel * 0.3)) / gap) % 1;
    const look = this.uniforms.look.value;
    // Without motion, reeling in is a broader, brighter cable.
    look.set(
      this.tight,
      reduced ? this.flow * 0.8 : this.flow,
      reduced ? 0.2 : this.run,
      reduced ? 1e6 : gap,
    );
    this.uniforms.shape.value.w = 0.9 + 0.1 * this.tight + (reduced ? 0.35 : 0.15) * this.flow;

    // The head points along the last piece of cable.
    const o = (ROWS - 2) * 3;
    p.set(this.end.x - this.path[o], this.end.y - this.path[o + 1], this.end.z - this.path[o + 2]);
    if (p.lengthSq() < 1e-8) p.copy(along);
    p.normalize();
    this.quad(0, this.end.x, this.end.y, this.end.z, p.x, p.y, p.z, 1, line.holds ? 0 : 1, 0);
    if (line.holds && line.sinceBite < BITE)
      this.quad(
        1,
        this.end.x,
        this.end.y,
        this.end.z,
        along.x,
        along.y,
        along.z,
        2,
        line.sinceBite / BITE,
        0,
      );
    else this.hide(1);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.dir.needsUpdate = true;
    this.geometry.attributes.info.needsUpdate = true;
  }
}

const quiet = `
attribute vec3 dir;
attribute float side;
uniform vec2 screen;
varying float s;
void main(){
  vec4 a=viewMatrix*vec4(position,1.);
  vec4 b=viewMatrix*vec4(dir,1.);
  const float near=-.4;
  s=side;
  if(a.z>near&&b.z>near){gl_Position=vec4(2.,2.,2.,1.);return;}
  if(a.z>near) a=mix(a,b,(near-a.z)/(b.z-a.z));
  if(b.z>near) b=mix(b,a,(near-b.z)/(a.z-b.z));
  vec4 ca=projectionMatrix*a, cb=projectionMatrix*b;
  vec2 d=(cb.xy/cb.w-ca.xy/ca.w)*screen;
  d=length(d)>1e-3?normalize(d):vec2(1.,0.);
  float scale=projectionMatrix[1][1]*screen.y*.5/max(.01,-a.z);
  float w=clamp(.05*scale,1.3,2.6);
  ca.xy+=vec2(-d.y,d.x)*side*(w*.5+.5)/screen*2.*ca.w;
  gl_Position=ca;
}`;

/** The cables of everyone else: thinner, duller, without an outline, all in one draw. */
export class Cords {
  private readonly pos: Float32Array;
  private readonly dir: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;
  private count = 0;

  constructor(
    scene: Scene,
    private readonly most: number,
  ) {
    this.pos = new Float32Array(most * 12);
    this.dir = new Float32Array(most * 12);
    const side = new Float32Array(most * 4);
    const index: number[] = [];
    for (let i = 0; i < most; i++) {
      // The far end looks back, so its sides swap.
      side.set([-1, 1, 1, -1], i * 4);
      const k = i * 4;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = this.geometry;
    g.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("dir", new BufferAttribute(this.dir, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("side", new BufferAttribute(side, 1));
    g.setIndex(index);
    const screen = { value: new Vector2(1280, 720) };
    const tint = new Color(CORD).lerp(new Color("#6d7480"), 0.62);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: { screen, tint: { value: tint } },
        vertexShader: quiet,
        fragmentShader: `uniform vec3 tint; varying float s;
        void main(){gl_FragColor=vec4(tint,.7*(1.-smoothstep(.5,1.,abs(s))));
        #include <colorspace_fragment>
        }`,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.onBeforeRender = (renderer) => {
      fit(renderer, screen.value);
    };
    scene.add(this.mesh);
  }
  add(from: Vector3, to: Vector3) {
    if (this.count >= this.most) return;
    const o = this.count++ * 12;
    for (let i = 0; i < 4; i++) {
      (i < 2 ? from : to).toArray(this.pos, o + i * 3);
      (i < 2 ? to : from).toArray(this.dir, o + i * 3);
    }
  }
  draw() {
    this.geometry.setDrawRange(0, this.count * 6);
    this.mesh.visible = this.count > 0;
    if (this.count) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.dir.needsUpdate = true;
    }
    this.count = 0;
  }
}
