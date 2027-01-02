import {
  type BufferGeometry,
  type Camera,
  type DirectionalLight,
  type InstancedMesh,
  type Light,
  type Material,
  type MeshDepthMaterial,
  Object3D,
  Scene,
  type ShaderMaterial,
  type Texture,
  Vector4,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import type { Opened, Tally } from "./prepare";

type Drawn = Object3D & {
  isLight?: boolean;
  isInstancedMesh?: boolean;
  isBatchedMesh?: boolean;
  geometry: BufferGeometry;
  material: Material | Material[];
};
type Work = Generator<"work", void>;
/** Things in one piece while shadows are asked for, and while shapes are sent. */
const SHADOWS = 40;
const SENT = 8;

function thingsIn({ scene, camera }: Opened) {
  const all: Drawn[] = [];
  const lights: Light[] = [];
  scene.traverse((thing) => {
    const o = thing as Drawn;
    if (o.isLight && o.visible) lights.push(o as unknown as Light);
    if (o.geometry && o.material && o.layers.test(camera.layers)) all.push(o);
  });
  return { all, lights };
}

/** `compile` takes these things and no others. */
const only = (some: Object3D[]) =>
  ({
    traverse(visit: (o: Object3D) => void) {
      for (const o of some) visit(o);
    },
    traverseVisible() {},
  }) as unknown as Object3D;

const root = new Object3D();
root.matrixWorldAutoUpdate = false;

/**
 * Lets Three.js go through a draw of a few things without drawing them. They stand in a holder of
 * their own meanwhile, so that one piece does not walk the whole scene.
 */
function dry(
  renderer: WebGLRenderer,
  target: WebGLRenderTarget | null,
  some: Object3D[],
  note: WebGLRenderer["renderBufferDirect"],
  work: (root: Object3D) => void,
) {
  root.children = some;
  const was = renderer.getRenderTarget();
  const viewport = renderer.getViewport(new Vector4());
  const direct = renderer.renderBufferDirect;
  const shadows = renderer.shadowMap.autoUpdate;
  try {
    renderer.setRenderTarget(target);
    renderer.renderBufferDirect = note;
    work(root);
  } finally {
    renderer.renderBufferDirect = direct;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setViewport(viewport);
    renderer.setRenderTarget(was);
    root.children = [];
  }
}

/** What decides which shader a thing gets in the shadow map. */
function shadowKey(o: Drawn, depth: MeshDepthMaterial) {
  const g = o.geometry;
  return [
    depth.uuid,
    depth.side,
    !!depth.map,
    !!depth.alphaMap,
    depth.alphaTest > 0,
    !!o.isInstancedMesh,
    !!(o as unknown as InstancedMesh).instanceColor,
    !!o.isBatchedMesh,
    !!g.attributes.normal,
    g.morphAttributes.position?.length ?? 0,
  ].join();
}

/**
 * Three.js asks for the shaders of the shadow map only when it draws, and then waits for them.
 * Here it is led through that draw without drawing, and the same shaders are asked for at once.
 */
export function* askShadows(opened: Opened): Work {
  const { renderer, scene, camera, target, views } = opened;
  if (!renderer.shadowMap.enabled) return;
  const { all, lights } = thingsIn(opened);
  const casters = lights.filter((l) => l.castShadow && l.layers.test(camera.layers));
  if (casters.length === 0) return;
  // The shadow map takes the number of lights that was counted last for this scene.
  const last: Camera = views[views.length - 1].camera;
  renderer.compile(only([]), last, scene);
  const bare = new Scene();
  bare.traverseVisible = (visit) => {
    for (const l of lights) visit(l);
  };
  const known = new Set<string>();
  const alike = new Set<string>();
  const throwing = all.filter((o) => {
    if (!o.castShadow) return false;
    const g = o.geometry;
    const looks = [o.material].flat().map((m) => {
      const cut = m as MeshDepthMaterial;
      return `${m.side} ${m.shadowSide} ${!!cut.map} ${cut.alphaTest > 0 ? m.uuid : ""}`;
    });
    const key = [
      o.type,
      !!g.attributes.normal,
      g.morphAttributes.position?.length,
      ...looks,
    ].join();
    if (alike.has(key)) return false;
    alike.add(key);
    return true;
  });
  for (let i = 0; i < throwing.length; i += SHADOWS) {
    const wanted: { o: Drawn; depth: Material }[] = [];
    dry(
      renderer,
      target,
      throwing.slice(i, i + SHADOWS),
      (_camera, _scene, _geometry, material, object) => {
        const depth = material as MeshDepthMaterial;
        const o = object as Drawn;
        const key = shadowKey(o, depth);
        if (known.has(key)) return;
        known.add(key);
        wanted.push({ o, depth: depth.clone() });
      },
      (root) => {
        renderer.shadowMap.autoUpdate = true;
        renderer.shadowMap.render(casters, root as Scene, camera);
      },
    );
    const map = (casters[0] as DirectionalLight).shadow.map as WebGLRenderTarget | null;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(map);
    try {
      for (const { o, depth } of wanted) {
        const own = o.material;
        o.material = depth;
        try {
          renderer.compile(only([o]), last, bare);
        } finally {
          o.material = own;
        }
      }
    } finally {
      renderer.setRenderTarget(was);
    }
    yield "work";
  }
}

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

/** Hands the shapes and textures of a scene to the graphics card. That needs no shader. */
export function* send(opened: Opened, tally: Tally): Work {
  const { renderer, camera, target, views, waters } = opened;
  const things = thingsIn(opened).all;
  const textures = new Set<Texture>();
  for (const m of new Set(things.flatMap((o) => o.material))) texturesOf(renderer, m, textures);
  // Water looks for the lights of its scene the first time it is drawn, so not in the holder.
  const all = things.filter((o) => !waters.includes(o));
  tally.all = views.length + textures.size + Math.ceil(all.length / SENT);
  for (const view of views) {
    if (view.target) renderer.initRenderTarget(view.target);
    tally.done++;
    yield "work";
  }
  for (const texture of textures) {
    renderer.initTexture(texture);
    tally.done++;
    yield "work";
  }
  for (let i = 0; i < all.length; i += SENT) {
    dry(
      renderer,
      target,
      all.slice(i, i + SENT),
      () => {},
      (root) => {
        renderer.shadowMap.autoUpdate = false;
        renderer.render(root, camera);
      },
    );
    tally.done++;
    yield "work";
  }
}
