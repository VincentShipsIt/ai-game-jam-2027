import {
  type BatchedMesh,
  type BufferGeometry,
  type Camera,
  type DirectionalLight,
  DoubleSide,
  type InstancedBufferGeometry,
  type InstancedMesh,
  type Light,
  type Material,
  type MeshDepthMaterial,
  Object3D,
  Scene,
  type ShaderMaterial,
  type Sphere,
  type Texture,
  Vector4,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";

type Drawn = Object3D & {
  isLight?: boolean;
  isInstancedMesh?: boolean;
  isBatchedMesh?: boolean;
  geometry: BufferGeometry;
  material: Material | Material[];
  boundingSphere?: Sphere | null;
};
interface View {
  camera: Camera;
  target: WebGLRenderTarget | null;
}

/** With a `turn` a light comes on at that moment and stays. Without one it goes out briefly. */
const switches = new WeakMap<Object3D, { turn?: number; fullOnly?: boolean }>();
const mirrors = new WeakMap<Object3D, View>();

/**
 * Three.js builds other shaders for each number of lights. Say when the lights in `holder` come
 * on, so that those shaders are built ahead. Lights of turn 1 come first, then turn 2 joins them.
 * With `fullOnly` they never shine in the light picture.
 */
export function comesOn(holder: Object3D, turn: number, fullOnly = false) {
  holder.traverse((o) => {
    if ((o as Drawn).isLight) switches.set(o, { turn, fullOnly });
  });
}
/** A light that goes out for a moment. Only one such light is out at a time. */
export function goesOut(light: Light) {
  switches.set(light, {});
}
/** Water that draws the scene a second time, through a camera of its own. */
export function reflects(water: Object3D, camera: Camera, target: WebGLRenderTarget) {
  mirrors.set(water, { camera, target });
}

/**
 * Whether Three.js looks for another shader when the number of lights changes. Others keep the
 * first one they got. Should one be missed here, the draw below still builds it.
 */
function followsLights(m: Material) {
  const kind = m as Material & { isMeshStandardMaterial?: boolean; lights?: boolean };
  if (kind.isMeshStandardMaterial || kind.lights) return true;
  return m.transparent && m.side === DoubleSide && !m.forceSinglePass;
}

function isShown(o: Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Every set of lights that can shine in this scene. The one that shines now comes last. */
function lightSets(scene: Scene, full: boolean) {
  const lights: Object3D[] = [];
  scene.traverse((o) => {
    if ((o as Drawn).isLight) lights.push(o);
  });
  const now = new Set(lights.filter(isShown));
  const turns = new Set([0]);
  let brief: Object3D | undefined;
  for (const light of lights) {
    const how = switches.get(light);
    if (!how) continue;
    if (how.turn === undefined) brief ??= light;
    else if (full || !how.fullOnly) turns.add(how.turn);
  }
  // Only the number of lights of each kind counts, in the picture and in the reflection.
  const key = (set: Set<Object3D>) =>
    [...set]
      .map((l) => `${l.type} ${l.castShadow} ${l.parent === scene || l.layers.isEnabled(1)}`)
      .sort()
      .join();
  const sets = new Map<string, Set<Object3D>>();
  for (const turn of turns)
    for (const out of brief ? [undefined, brief] : [undefined]) {
      const set = new Set<Object3D>();
      for (const light of lights) {
        const how = switches.get(light);
        let on = now.has(light);
        if (how)
          on = how.turn === undefined ? light !== out : how.turn <= turn && (full || !how.fullOnly);
        if (on) set.add(light);
      }
      sets.set(key(set), set);
    }
  sets.delete(key(now));
  return { lights, sets: [...sets.values(), now] };
}

function* pieces<T>(list: T[], size: number) {
  // Nothing at all is one empty piece.
  for (let i = 0; i === 0 || i < list.length; i += size) yield list.slice(i, i + size);
}

/** Does something with the renderer and gives it back as it was. */
function lend(renderer: WebGLRenderer, target: WebGLRenderTarget | null, work: () => void) {
  const was = renderer.getRenderTarget();
  const shadows = renderer.shadowMap.autoUpdate;
  const checks = renderer.debug?.checkShaderErrors;
  const viewport = renderer.getViewport(new Vector4());
  try {
    renderer.setRenderTarget(target);
    work();
  } finally {
    renderer.shadowMap.autoUpdate = shadows;
    if (renderer.debug) renderer.debug.checkShaderErrors = checks;
    renderer.setViewport(viewport);
    renderer.setRenderTarget(was);
  }
}

/** Asks the driver about one shader at a time, until all are built. Asking does not wait for it. */
function* built(renderer: WebGLRenderer): Generator<"work" | "wait", void> {
  // The types of Three.js leave `isReady` out.
  const now = () => (renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
  for (const p of [...now()]) {
    // One that was thrown away meanwhile never gets ready.
    while (now().includes(p) && !p.isReady()) yield "wait";
    yield "work";
  }
}

/** Draws everything in a scene once, all in one go. See `drawInPieces`. */
export function drawAll(renderer: WebGLRenderer, scene: Scene, camera: Camera, full: boolean) {
  const target = renderer.getRenderTarget();
  for (const _ of drawInPieces(renderer, scene, camera, target, full, Number.POSITIVE_INFINITY));
}

/**
 * Builds every shader a scene can need and draws each thing in it once, hidden or not, into one
 * pixel of `target`. Shadows and reflections come along. Afterwards the scene is as it was.
 *
 * Each piece takes `size` things. Between two pieces other scenes may be drawn, but not this one.
 * It says "wait" while the driver still builds shaders: whoever goes on at once waits for it.
 * Call `return()` on it to stop early.
 */
export function* drawInPieces(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  target: WebGLRenderTarget | null,
  full: boolean,
  size: number,
): Generator<"work" | "wait", void> {
  const parts = inParts(renderer, scene, camera, target, full, size);
  try {
    yield* parts.ask();
    // Without pieces there is no later moment to come back in.
    if (parts.isSplit) yield* built(renderer);
    yield* parts.draw();
  } finally {
    parts.close();
  }
}

/** How many pieces of some work are done, out of how many. */
export interface Tally {
  done: number;
  all: number;
}
type Work = Generator<"work", void>;
/** Things in one piece while shadows are asked for, and while shapes are sent. */
const SHADOWS = 40;
const SENT = 8;

/** The work of `drawInPieces` in parts, so that other work can go on between them. */
export interface Parts {
  readonly isSplit: boolean;
  /** Asks the driver for every shader. It builds them side by side. */
  ask(withShadows?: boolean): Work;
  /** Hands shapes and textures to the graphics card. Needs no shader. */
  send(): Work;
  /** Draws each thing once. Only after the shaders are built. */
  draw(): Work;
  readonly asked: Tally;
  readonly sent: Tally;
  readonly drawn: Tally;
  /** Puts the scene back as it was. */
  close(): void;
}

/** `compile` would also take parts that no camera ever draws. */
const only = (some: Object3D[]) =>
  ({
    traverse(visit: (o: Object3D) => void) {
      for (const o of some) visit(o);
    },
    traverseVisible() {},
  }) as unknown as Object3D;

const materialsOf = (o: Drawn) => (Array.isArray(o.material) ? o.material : [o.material]);

/** The textures a material reads, also those that its own shader code adds. */
function texturesOf(renderer: WebGLRenderer, m: Material, into: Set<Texture>) {
  const take = (value: unknown) => {
    const t = value as Texture | null;
    if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0 && t.image) into.add(t);
  };
  for (const value of Object.values(m)) take(value);
  const kept = renderer.properties.get(m) as { uniforms?: Record<string, { value?: unknown }> };
  for (const uniforms of [(m as ShaderMaterial).uniforms, kept.uniforms])
    for (const uniform of Object.values(uniforms ?? {})) {
      const value = uniform?.value;
      if (Array.isArray(value)) value.forEach(take);
      else take(value);
    }
}

/** What decides which shader a thing gets in the shadow map. */
function shadowKey(o: Drawn, depth: MeshDepthMaterial) {
  const g = o.geometry;
  const many = o as unknown as InstancedMesh;
  return [
    depth.uuid,
    depth.side,
    !!depth.map,
    !!depth.alphaMap,
    depth.alphaTest > 0,
    !!o.isInstancedMesh,
    !!many.instanceColor,
    !!o.isBatchedMesh,
    !!g.attributes.normal,
    g.morphAttributes.position?.length ?? 0,
  ].join();
}

/** Opens a scene for `drawInPieces`. Close it in any case. */
export function inParts(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  target: WebGLRenderTarget | null,
  full: boolean,
  size: number,
): Parts {
  const { lights, sets } = lightSets(scene, full);
  const shine = (set: Set<Object3D>) => {
    for (const light of lights) light.visible = set.has(light);
  };
  const undo: (() => void)[] = [];
  const keep = <O extends object, K extends keyof O>(o: O, k: K, value: O[K] = o[k]) => {
    const was = o[k];
    undo.push(() => {
      o[k] = was;
    });
    o[k] = value;
  };
  const close = () => {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    undo.length = 0;
  };
  /** Something that shows nothing now still has to be drawn once. */
  const fill = (o: Drawn) => {
    const g = o.geometry as InstancedBufferGeometry;
    if (g.drawRange.count <= 0) g.setDrawRange(0, 6);
    if (o.isInstancedMesh) {
      const many = o as unknown as InstancedMesh;
      if (many.count === 0 && many.instanceMatrix.count > 0) many.count = 1;
    }
    if (g.isInstancedBufferGeometry && g.instanceCount === 0) g.instanceCount = 1;
  };
  const views: View[] = [{ camera, target }];
  const all: Drawn[] = [];
  const masks = new Map<Drawn, number>();
  const waters: Drawn[] = [];
  try {
    scene.traverse((thing) => {
      const o = thing as Drawn;
      keep(o, "visible", true);
      keep(o.layers, "mask");
      const g = o.geometry;
      if (!g || !o.material) return;
      all.push(o);
      masks.set(o, o.layers.mask);
      keep(o, "frustumCulled", false);
      // Bounds taken before a shape has moved into place would hide it later.
      keep(g, "boundingSphere");
      keep(g, "boundingBox");
      if (o.boundingSphere !== undefined) keep(o, "boundingSphere");
      keep(g.drawRange, "start");
      keep(g.drawRange, "count");
      if (o.isInstancedMesh) keep(o as unknown as InstancedMesh, "count");
      if ((g as InstancedBufferGeometry).isInstancedBufferGeometry)
        keep(g as InstancedBufferGeometry, "instanceCount");
      if (o.isBatchedMesh) keep(o as unknown as BatchedMesh, "perObjectFrustumCulled", false);
      else if (o.onBeforeRender !== Object3D.prototype.onBeforeRender) {
        const before = o.onBeforeRender;
        keep(o, "onBeforeRender", (...args) => {
          before.apply(o, args);
          fill(o);
        });
      }
      for (const m of materialsOf(o)) if (!m.visible) keep(m, "visible", true);
      fill(o);
      const mirror = mirrors.get(o);
      if (mirror) {
        views.push(mirror);
        waters.push(o);
      }
    });
    // The water only reflects while the sun casts shadows, and lends its lights to the mirror.
    const live = lights.some((l) => l.parent === scene && l.castShadow);
    if (!live) views.length = 1;
    else if (views.length > 1) for (const l of lights) if (l.parent === scene) l.layers.enable(1);
  } catch (error) {
    close();
    throw error;
  }
  const isSplit = size < all.length;
  const count = (n: number) => Math.max(1, Math.ceil(n / size));
  const seenBy = (view: View) => all.filter((o) => o.layers.test(view.camera.layers));
  // Counted before the first piece. Later sets of lights ask again only for what follows them.
  const asked: Tally = { done: 0, all: 0 };
  for (const view of views) {
    const seen = seenBy(view);
    const again = seen.filter((o) => Array.isArray(o.material) || followsLights(o.material));
    asked.all += count(seen.length) + (sets.length - 1) * count(again.length);
  }
  const drawn: Tally = { done: 0, all: sets.length * count(all.length) };
  const sent: Tally = { done: 0, all: all.length };
  const casters = lights.filter((l) => l.castShadow && sets[0].has(l)) as Light[];

  /** Lets Three.js go through a draw without drawing anything. */
  const dry = (into: WebGLRenderer["renderBufferDirect"], work: () => void) => {
    const direct = renderer.renderBufferDirect;
    renderer.renderBufferDirect = into;
    try {
      work();
    } finally {
      renderer.renderBufferDirect = direct;
    }
  };
  /** A stand-in that holds only these things, so that one piece does not walk the whole scene. */
  const holder = new Object3D();
  holder.matrixWorldAutoUpdate = false;
  const holding = <T>(some: Object3D[], work: (root: Object3D) => T) => {
    holder.children = some;
    try {
      return work(holder);
    } finally {
      holder.children = [];
    }
  };

  /**
   * Three.js only asks for the shaders of the shadow map when it draws. Here it is led through
   * that draw without drawing, and the shaders it would use are asked for at once.
   */
  function* askShadows(): Work {
    if (!renderer.shadowMap.enabled || casters.length === 0) return;
    const known = new Set<string>();
    const wanted: { o: Drawn; depth: Material }[] = [];
    const throwing = all.filter((o) => o.castShadow && o.layers.test(camera.layers));
    asked.all += Math.ceil(throwing.length / SHADOWS);
    // The shadow map takes the number of lights that was counted last for this scene.
    shine(sets[sets.length - 1]);
    const last = views[views.length - 1];
    lend(renderer, last.target, () => renderer.compile(only([]), last.camera, scene));
    const bare = new Scene();
    bare.traverseVisible = (visit) => {
      for (const l of lights) if (l.visible) visit(l);
    };
    for (let i = 0; i < throwing.length; i += SHADOWS) {
      const some = throwing.slice(i, i + SHADOWS);
      lend(renderer, target, () => {
        renderer.shadowMap.autoUpdate = true;
        dry(
          (_camera, _scene, _geometry, material, object) => {
            const depth = material as MeshDepthMaterial;
            const o = object as Drawn;
            const key = shadowKey(o, depth);
            if (known.has(key)) return;
            known.add(key);
            wanted.push({ o, depth: depth.clone() });
          },
          () => holding(some, (root) => renderer.shadowMap.render(casters, root as Scene, camera)),
        );
        const map = (casters[0] as DirectionalLight).shadow.map as WebGLRenderTarget | null;
        renderer.setRenderTarget(map);
        for (const { o, depth } of wanted.splice(0)) {
          const own = o.material;
          o.material = depth;
          try {
            renderer.compile(only([o]), last.camera, bare);
          } finally {
            o.material = own;
          }
        }
      });
      asked.done++;
      yield "work";
    }
  }

  function* ask(withShadows = false): Work {
    // Asked for all at once, the driver builds the shaders side by side.
    // A material that does not follow the lights keeps the shader of its first draw. That may be the
    // one in the mirror, which sees fewer lights, so each view asks for its own.
    const had = views.map(() => new Set<Material>());
    for (const set of sets) {
      for (const [k, view] of views.entries()) {
        const before = had[k];
        const seen = seenBy(view).filter(
          (o) => Array.isArray(o.material) || !before.has(o.material) || followsLights(o.material),
        );
        for (const some of pieces(seen, size)) {
          shine(set);
          lend(renderer, view.target, () => {
            for (const m of renderer.compile(only(some), view.camera, scene)) before.add(m);
          });
          asked.done++;
          yield "work";
        }
      }
    }
    if (withShadows) yield* askShadows();
    asked.done = asked.all;
  }

  function* send(): Work {
    const textures = new Set<Texture>();
    for (const m of new Set(all.flatMap(materialsOf))) texturesOf(renderer, m, textures);
    const things = seenBy(views[0]).filter((o) => !waters.includes(o));
    sent.all = textures.size + Math.ceil(things.length / SENT) + views.length;
    for (const view of views) {
      if (view.target) renderer.initRenderTarget(view.target);
      sent.done++;
      yield "work";
    }
    for (const texture of textures) {
      renderer.initTexture(texture);
      sent.done++;
      yield "work";
    }
    for (let i = 0; i < things.length; i += SENT) {
      const some = things.slice(i, i + SENT);
      lend(renderer, target, () => {
        renderer.shadowMap.autoUpdate = false;
        dry(
          () => {},
          () => holding(some, (root) => renderer.render(root, camera)),
        );
      });
      sent.done++;
      yield "work";
    }
  }

  function* draw(): Work {
    // A draw builds what it needs however small it is. Without a graphics card, whole pictures
    // would take seconds here.
    for (const [i, set] of sets.entries()) {
      for (const some of pieces(all, size)) {
        // The reflection only draws together with its water.
        const now = new Set([...some, ...waters]);
        for (const o of all) o.layers.mask = now.has(o) ? masks.get(o)! : 0;
        shine(set);
        lend(renderer, target, () => {
          // Reading the error log of a shader takes 2 to 3 ms. In one go it is still read.
          if (isSplit) renderer.debug.checkShaderErrors = false;
          const small = views.flatMap((view) => view.target ?? []);
          const were = small.map((t) => t.viewport.clone());
          for (const t of small) t.viewport.set(0, 0, 1, 1);
          if (!target) renderer.setViewport(0, 0, 1, 1);
          // Shadows do not depend on the number of lights.
          if (i > 0) renderer.shadowMap.autoUpdate = false;
          try {
            renderer.render(scene, camera);
          } finally {
            for (const [k, t] of small.entries()) t.viewport.copy(were[k]);
          }
        });
        drawn.done++;
        yield "work";
      }
    }
  }

  return { isSplit, ask, send, draw, asked, sent, drawn, close };
}
