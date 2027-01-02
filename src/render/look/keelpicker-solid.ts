import { BufferAttribute, BufferGeometry, type Material, Matrix4, Mesh } from "three";
import { B, rest } from "./keelpicker-rig";

const unbind = rest.map((m) => m.clone().invert());

/** The corners of a skinned surface where its bones hold them now, worked out only when read. */
class Posed extends BufferAttribute {
  private readonly out: Float32Array;
  private stale = true;
  private readonly skin = rest.map(() => new Matrix4());
  private readonly back = new Matrix4();

  constructor(
    private readonly home: Float32Array,
    private readonly bones: Uint8Array,
    private readonly share: Float32Array,
    private readonly now: Matrix4[],
  ) {
    const out = new Float32Array(home.length);
    super(out, 3);
    this.out = out;
    Object.defineProperty(this, "array", { get: () => this.posed() });
  }

  moved() {
    this.stale = true;
    this.version++;
  }

  private posed() {
    if (!this.stale) return this.out;
    this.stale = false;
    const o = this.now[B.torso].elements;
    this.back.makeTranslation(-o[12], -o[13], -o[14]);
    for (let b = 0; b < this.now.length; b++)
      this.skin[b].multiplyMatrices(this.now[b], unbind[b]).premultiply(this.back);
    const { home, out, bones, share } = this;
    for (let i = 0, n = share.length; i < n; i++) {
      const x = home[i * 3],
        y = home[i * 3 + 1],
        z = home[i * 3 + 2];
      const a = this.skin[bones[i * 2]].elements,
        c = this.skin[bones[i * 2 + 1]].elements,
        w = share[i];
      for (let k = 0; k < 3; k++) {
        const p = a[k] * x + a[k + 4] * y + a[k + 8] * z + a[k + 12],
          q = c[k] * x + c[k + 4] * y + c[k + 8] * z + c[k + 12];
        out[i * 3 + k] = q + (p - q) * w;
      }
    }
    return out;
  }
}

/** The part of a skinned surface that is, or is not, held by one bone. */
function part(g: BufferGeometry, keep: (bone: number) => boolean) {
  const pos = g.attributes.position,
    bone = g.attributes.skinIndex,
    weight = g.attributes.skinWeight,
    index = g.index!;
  const ids = new Map<number, number>();
  const home: number[] = [],
    bones: number[] = [],
    share: number[] = [],
    tris: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    if (!keep(bone.getX(index.getX(t)))) continue;
    for (let k = 0; k < 3; k++) {
      const v = index.getX(t + k);
      let id = ids.get(v);
      if (id === undefined) {
        id = ids.size;
        ids.set(v, id);
        home.push(pos.getX(v), pos.getY(v), pos.getZ(v));
        bones.push(bone.getX(v), bone.getY(v));
        share.push(weight.getX(v));
      }
      tris.push(id);
    }
  }
  return {
    home: Float32Array.from(home),
    bones: Uint8Array.from(bones),
    share: Float32Array.from(share),
    tris,
  };
}

function unseen(g: BufferGeometry, material: Material, name: string) {
  const mesh = new Mesh(g, material);
  mesh.name = name;
  // No camera draws it. It only tells checks where the body is.
  mesh.layers.mask = 0;
  mesh.userData.solid = true;
  return mesh;
}

/**
 * The graphics card bends the body, so its own corners stay where the body was built. Checks that
 * ask where the drawn body is read plain corners, and get them here from its coarse copy.
 */
export function solidBody(coarse: BufferGeometry, now: Matrix4[], material: Material) {
  const body = part(coarse, (b) => b !== B.coil);
  const posed = new Posed(body.home, body.bones, body.share, now);
  const g = new BufferGeometry();
  g.setAttribute("position", posed);
  g.setIndex(body.tris);
  const mesh = unseen(g, material, "body");
  // The corners stay around the trunk and the mesh travels with it, so that checks which
  // remember where a mesh was still find the body after it has walked on.
  mesh.matrixAutoUpdate = false;

  // The curled body is folded away to nothing while the animal stands, so it is kept apart.
  const coil = part(coarse, (b) => b === B.coil);
  const c = new BufferGeometry();
  c.setAttribute("position", new BufferAttribute(coil.home, 3));
  c.setIndex(coil.tris);
  const curled = unseen(c, material, "curled body");
  curled.matrixAutoUpdate = false;
  mesh.add(curled);
  const back = new Matrix4();

  return {
    mesh,
    moved() {
      posed.moved();
      const o = now[B.torso].elements;
      mesh.matrix.makeTranslation(o[12], o[13], o[14]);
      mesh.matrixWorldNeedsUpdate = true;
      back.makeTranslation(-o[12], -o[13], -o[14]);
      curled.matrix.multiplyMatrices(back, now[B.coil]);
      const e = now[B.coil].elements;
      curled.visible = Math.hypot(e[0], e[1], e[2]) > 0.5;
      curled.matrixWorldNeedsUpdate = true;
    },
  };
}
