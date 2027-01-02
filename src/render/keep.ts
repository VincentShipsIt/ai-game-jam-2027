import {
  type BatchedMesh,
  type BufferAttribute,
  type BufferGeometry,
  type Color,
  type DataTexture,
  DynamicDrawUsage,
  type InstancedBufferGeometry,
  type InstancedMesh,
  type Light,
  type Material,
  Matrix4,
  type MeshStandardMaterial,
  type Object3D,
  type ShaderMaterial,
} from "three";

type Thing = Object3D & {
  isLight?: boolean;
  isPoints?: boolean;
  isInstancedMesh?: boolean;
  isBatchedMesh?: boolean;
  geometry?: BufferGeometry;
  material?: Material | Material[];
};
type Copyable = { clone(): unknown; copy(other: unknown): unknown };
type Numbers = { slice(): Numbers; length: number; [i: number]: number; set(a: Numbers): void };

const isCopyable = (v: unknown): v is Copyable => {
  const c = v as (Copyable & { isTexture?: boolean; isObject3D?: boolean }) | null;
  return (
    !!c && typeof c === "object" && !c.isTexture && !c.isObject3D && "clone" in c && "copy" in c
  );
};

/**
 * Remembers what a scene shows now: where each thing stands, whether it shows, its lights, colours
 * and the numbers its shaders read. The function it gives puts all of that back.
 */
export function keepScene(scene: Object3D) {
  const undo: (() => void)[] = [];
  const seen = new Set<object>();
  const once = (o: object) => !seen.has(o) && !!seen.add(o);
  const keep = <O extends object, K extends keyof O>(o: O, k: K) => {
    const was = o[k];
    undo.push(() => {
      o[k] = was;
    });
  };
  const copy = (v: Copyable) => {
    if (!once(v)) return;
    const was = v.clone();
    undo.push(() => v.copy(was));
  };
  const numbers = (now: Numbers, changed: () => void) => {
    if (!once(now)) return;
    const was = now.slice();
    undo.push(() => {
      for (let i = 0; i < was.length; i++)
        if (now[i] !== was[i]) {
          now.set(was);
          changed();
          return;
        }
    });
  };
  const attribute = (a: BufferAttribute | null | undefined) => {
    if (!a?.array || !once(a)) return;
    numbers(a.array as unknown as Numbers, () => {
      a.needsUpdate = true;
    });
  };
  const value = (v: unknown) => {
    if (Array.isArray(v)) {
      for (const one of v) value(one);
    } else if (isCopyable(v)) copy(v);
    else {
      const t = v as DataTexture | null;
      if (t?.isDataTexture && t.image.data)
        numbers(t.image.data as unknown as Numbers, () => {
          t.needsUpdate = true;
        });
    }
  };
  const uniform = (u: { value: unknown } | undefined) => {
    if (!u || typeof u !== "object" || !("value" in u) || !once(u)) return;
    keep(u, "value");
    value(u.value);
  };
  const material = (m: Material) => {
    if (!once(m)) return;
    const lit = m as MeshStandardMaterial;
    keep(m, "visible");
    keep(m, "opacity");
    for (const c of [lit.color, lit.emissive] as (Color | undefined)[]) if (c) copy(c);
    for (const u of Object.values((m as ShaderMaterial).uniforms ?? {})) uniform(u);
    for (const u of Object.values(m.userData)) uniform(u);
  };

  scene.traverse((thing) => {
    const o = thing as Thing;
    keep(o, "visible");
    copy(o.position);
    copy(o.quaternion);
    copy(o.scale);
    if (o.isLight) keep(o as unknown as Light, "intensity");
    const g = o.geometry as InstancedBufferGeometry | undefined;
    if (!g || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) material(m);
    if (o.isInstancedMesh) {
      const many = o as unknown as InstancedMesh;
      keep(many, "count");
      attribute(many.instanceMatrix);
      attribute(many.instanceColor);
    }
    if (o.isBatchedMesh) {
      const many = o as unknown as BatchedMesh;
      for (let i = 0; i < many.instanceCount; i++) {
        const was = many.getMatrixAt(i, new Matrix4());
        const shown = many.getVisibleAt(i);
        undo.push(() => many.setMatrixAt(i, was).setVisibleAt(i, shown));
      }
      return;
    }
    if (!once(g)) return;
    keep(g.drawRange, "start");
    keep(g.drawRange, "count");
    if (g.isInstancedBufferGeometry) keep(g, "instanceCount");
    // Shapes that a picture rewrites say so, or are points and crowds. The giant's own bending
    // parts are left out: whoever draws next bends them again.
    for (const a of Object.values(g.attributes) as (BufferAttribute & {
      isInstancedBufferAttribute?: boolean;
    })[])
      if (o.isPoints || a.usage === DynamicDrawUsage || a.isInstancedBufferAttribute) attribute(a);
  });
  return () => {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
  };
}
