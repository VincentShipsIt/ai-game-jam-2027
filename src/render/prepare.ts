import {
  type BatchedMesh,
  type BufferGeometry,
  type Camera,
  DoubleSide,
  type InstancedBufferGeometry,
  type InstancedMesh,
  type Light,
  type Material,
  Object3D,
  type Scene,
  type Sphere,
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

/**
 * Builds every shader a scene can need and draws each thing in it once, hidden or not, into one
 * pixel of the current target. Shadows and reflections come along. Afterwards the scene is as it was.
 */
export function drawAll(renderer: WebGLRenderer, scene: Scene, camera: Camera, full: boolean) {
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
  const shrink = (into: WebGLRenderTarget | null) => {
    if (into) keep(into, "viewport", new Vector4(0, 0, 1, 1));
    else {
      const was = renderer.getViewport(new Vector4());
      undo.push(() => renderer.setViewport(was));
      renderer.setViewport(0, 0, 1, 1);
    }
  };
  const target = renderer.getRenderTarget();
  const views: View[] = [{ camera, target }];
  const all: Drawn[] = [];
  try {
    keep(renderer.shadowMap, "autoUpdate");
    scene.traverse((thing) => {
      const o = thing as Drawn;
      keep(o, "visible", true);
      keep(o.layers, "mask");
      const g = o.geometry;
      if (!g || !o.material) return;
      all.push(o);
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
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (!m.visible) keep(m, "visible", true);
      fill(o);
      const mirror = mirrors.get(o);
      if (mirror) views.push(mirror);
    });
    // The water only reflects while the sun casts shadows, and lends its lights to the mirror.
    const live = lights.some((l) => l.parent === scene && l.castShadow);
    if (!live) views.length = 1;
    else if (views.length > 1) for (const l of lights) if (l.parent === scene) l.layers.enable(1);
    // Asked for all at once, the driver builds the shaders side by side.
    const built = new Set<Material>();
    for (const set of sets) {
      shine(set);
      for (const view of views) {
        renderer.setRenderTarget(view.target);
        const seen = all.filter(
          (o) =>
            o.layers.test(view.camera.layers) &&
            (Array.isArray(o.material) || !built.has(o.material) || followsLights(o.material)),
        );
        // `compile` would also take parts that no camera ever draws.
        const only = {
          traverse(visit: (o: Object3D) => void) {
            for (const o of seen) visit(o);
          },
          traverseVisible() {},
        } as unknown as Object3D;
        for (const m of renderer.compile(only, view.camera, scene)) built.add(m);
      }
    }
    // A draw builds what it needs however small it is. Without a graphics card, whole pictures
    // would take seconds here.
    for (const view of views) shrink(view.target);
    renderer.setRenderTarget(target);
    for (const set of sets) {
      shine(set);
      renderer.render(scene, camera);
      // Shadows do not depend on the number of lights.
      renderer.shadowMap.autoUpdate = false;
    }
  } finally {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    renderer.setRenderTarget(target);
  }
}
