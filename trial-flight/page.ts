import {
  BufferAttribute,
  type BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector2,
  Vector3,
} from "three";
import { View } from "../src/render/scene";
import { createBot } from "../src/sim/bot";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { World } from "../src/sim/world";
import { Bulk } from "./flight";

const ask = new URLSearchParams(location.search);
const map = Number(ask.get("map") ?? 0);
const world = new World(1, map),
  me = world.join()!;
const bot = [createBot, createKeelpickerBot, createHushbillBot][map]();
const view = new View(document.getElementById("view") as HTMLCanvasElement, world);
const look = new Vector3(0, 0.1, -1),
  UP = new Vector3(0, 1, 0);
const inner = view as unknown as { hunters: { coats: InstancedMesh } };
const body = inner.hunters.coats.geometry;

/** In bulk: two moments of every hunter go to the card on a rule step. It works out the rest. */
function bulkLook(n: number) {
  const names = ["was", "now", "hookWas", "hookNow"] as const;
  const data = names.map(() =>
    new InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage),
  );
  const between = { value: 0 },
    clock = { value: 0 },
    screen = { value: new Vector2() };
  const head = `attribute vec3 was,now,hookWas,hookNow; uniform float between,clock;\n`;
  const place = `vec3 at=mix(was,now,between),hk=mix(hookWas,hookNow,between),up=normalize(hk-at);vec3 go=now-was+vec3(1e-4,0.,0.);
    vec3 side=normalize(cross(up,go)+vec3(1e-4)),fore=cross(side,up);float beat=sin(clock*5.+float(gl_InstanceID)*2.4);`;
  const geo = new InstancedBufferGeometry();
  for (const [k, a] of Object.entries(body.attributes)) geo.setAttribute(k, a);
  geo.index = body.index;
  geo.instanceCount = n;
  names.forEach((k, i) => geo.setAttribute(k, data[i]));
  const coat = new MeshStandardMaterial({ vertexColors: true, flatShading: true });
  coat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { between, clock });
    // Legs trail and tuck below the hip, and the whole body hangs from the rope.
    s.vertexShader =
      head +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `${place}
      vec3 q=position; float leg=smoothstep(.9,.1,q.y); q.z-=leg*(.35+.25*beat*sign(q.x)); q.y+=leg*.22;
      vec3 transformed=at+side*q.x+up*(q.y-2.)+fore*q.z;`,
      );
  };
  const people = new Mesh(geo, coat);
  people.frustumCulled = false;
  people.renderOrder = 4;
  people.layers.enable(1);
  // A flat ribbon that faces the camera: 12 pieces, at least a pixel and a bit wide, so that it never flickers.
  const K = 12,
    strip = new InstancedBufferGeometry(),
    t = new Float32Array((K + 1) * 6),
    idx: number[] = [];
  for (let i = 0; i <= K; i++) {
    t.set([i / K, -1, 0, i / K, 1, 0], i * 6);
    if (i < K) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  strip.setAttribute("position", new BufferAttribute(t, 3));
  strip.setIndex(idx);
  strip.instanceCount = n;
  strip.setAttribute("normal", new BufferAttribute(new Float32Array((K + 1) * 6).fill(0.577), 3));
  names.forEach((k, i) => strip.setAttribute(k, data[i]));
  const line = new MeshStandardMaterial({
    color: "#162233",
    roughness: 0.38,
    emissive: "#101622",
    side: 2,
  });
  line.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { between, clock, screen });
    s.vertexShader = `uniform vec2 screen;${head}${s.vertexShader.replace(
      "#include <begin_vertex>",
      `${place}
      float k=position.x,len=distance(at,hk); vec3 a=at+up*.5,p=mix(a,hk,k);
      p+=(fore*.012*len-vec3(0.,.02*len,0.))*4.*k*(1.-k);
      vec3 eye=cameraPosition-p; float d=length(eye);
      vec3 transformed=p+normalize(cross(up,eye))*position.y*max(.05,1.3*d/(projectionMatrix[1].y*screen.y));`,
    )}`;
  };
  const ropes = new Mesh(strip, line);
  ropes.frustumCulled = false;
  return {
    objects: [people, ropes],
    /** Once a rule step. */
    step(s: Float64Array) {
      const [was, now, hookWas, hookNow] = data.map((d) => d.array as Float32Array);
      was.set(now);
      hookWas.set(hookNow);
      for (let i = 0, o = 0, k = 0; i < n; i++, o += 9, k += 3) {
        now[k] = s[o];
        now[k + 1] = s[o + 1];
        now[k + 2] = s[o + 2];
        hookNow[k] = s[o + 6];
        hookNow[k + 1] = s[o + 7];
        hookNow[k + 2] = s[o + 8];
      }
      for (const d of data) d.needsUpdate = true;
    },
    frame(alpha: number, time: number) {
      between.value = alpha;
      clock.value = time;
      screen.value.set(innerWidth, innerHeight);
    },
  };
}

/** As the game draws the player's rope and the company today, hunter by hunter, every frame. */
function singleLook(n: number) {
  const K = 12,
    people = new InstancedMesh(
      body as BufferGeometry,
      new MeshStandardMaterial({ vertexColors: true, flatShading: true }),
      n,
    );
  const ropes = new InstancedMesh(
    new CylinderGeometry(0.052, 0.052, 1, 5),
    new MeshStandardMaterial({ color: "#162233", roughness: 0.38, emissive: "#101622" }),
    n * K,
  );
  people.frustumCulled = ropes.frustumCulled = false;
  people.renderOrder = 4;
  people.layers.enable(1);
  const o = new Object3D(),
    a = new Vector3(),
    b = new Vector3(),
    up = new Vector3(),
    p = new Vector3(),
    q = new Vector3(),
    d = new Vector3(),
    fore = new Vector3();
  let s = new Float64Array(n * 9);
  return {
    objects: [people, ropes],
    step(now: Float64Array) {
      s = now;
    },
    frame(_alpha: number, _time: number) {
      for (let i = 0; i < n; i++) {
        a.fromArray(s, i * 9);
        b.fromArray(s, i * 9 + 6);
        up.copy(b).sub(a);
        const len = up.length();
        up.divideScalar(len || 1);
        o.quaternion.setFromUnitVectors(UP, up);
        o.scale.set(1, 1, 1);
        o.position.copy(a).addScaledVector(up, -2);
        o.updateMatrix();
        people.setMatrixAt(i, o.matrix);
        fore.fromArray(s, i * 9 + 3).normalize();
        a.addScaledVector(up, 0.5);
        p.copy(a);
        for (let k = 1; k <= K; k++) {
          const t = k / K;
          q.copy(a)
            .lerp(b, t)
            .addScaledVector(fore, 0.012 * len * 4 * t * (1 - t));
          q.y -= 0.02 * len * 4 * t * (1 - t);
          d.copy(q).sub(p);
          const l = d.length();
          o.position.copy(p).add(q).multiplyScalar(0.5);
          o.quaternion.setFromUnitVectors(UP, d.divideScalar(l || 1));
          o.scale.set(1, l, 1);
          o.updateMatrix();
          ropes.setMatrixAt(i * K + k - 1, o.matrix);
          p.copy(q);
        }
      }
      people.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = true;
    },
  };
}
void [Matrix4, Quaternion];

const step = () => {
  world.send(me.id, bot(world, me));
  world.step();
  world.events = [];
};
for (let i = 0; i < 2400; i++) step();
const parts = [...world.giant.parts];
const kinds: Record<
  string,
  { flight: Bulk; look: ReturnType<typeof bulkLook> | ReturnType<typeof singleLook> } | null
> = { none: null };
for (const n of [200, 800]) {
  kinds[`bulk ${n}`] = { flight: new Bulk(n, parts), look: bulkLook(n) };
  kinds[`single ${n}`] = { flight: new Bulk(n, parts), look: singleLook(n) };
}
const shown = (k: string | null) => {
  for (const [name, one] of Object.entries(kinds))
    for (const o of one?.look.objects ?? []) o.visible = name === k;
};
for (const one of Object.values(kinds)) if (one) view.scene.add(...one.look.objects);
let time = 0,
  sub = 0;
/** One picture at 300 a second: every fifth carries a rule step. Returns the processor time of the flyers only. */
function draw(kind: string) {
  const one = kinds[kind];
  let own = 0;
  if (sub % 5 === 0) {
    step();
    for (const k of Object.values(kinds))
      if (k && k !== one) k.flight.step(0, 1 / 60), k.look.step(k.flight.s);
    const t = performance.now();
    if (one) {
      one.flight.step(0, 1 / 60);
      one.look.step(one.flight.s);
    }
    own += performance.now() - t;
  }
  const t = performance.now();
  one?.look.frame((sub % 5) / 5, time);
  own += performance.now() - t;
  me.state = "ground";
  me.hook = null;
  me.on = null;
  me.pos.set(world.giant.body.x + 30, 0, world.giant.body.z + 85);
  me.vel.set(0, 0, 0);
  look.copy(world.giant.body).setY(25).sub(me.pos).normalize();
  view.draw(world, me, look, 1 / 300, time);
  time += 1 / 300;
  sub++;
  return own;
}
for (const k of Object.keys(kinds)) {
  shown(k);
  for (let i = 0; i < 10; i++) draw(k);
}
Object.assign(window, { trial: { draw, shown, view, kinds: Object.keys(kinds) } });
