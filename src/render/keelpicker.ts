import { type BufferGeometry, Mesh, type MeshStandardMaterial, type Scene, Vector3 } from "three";
import { type Plate, smooth } from "../sim/giant";
import type { Keelpicker } from "../sim/keelpicker";
import { T } from "../sim/tuning";
import { chitin } from "./look/chitin";
import { Hanging } from "./look/keelpicker-hang";
import { coarseShadow } from "./look/keelpicker-mesh";
import { B, pose, rig } from "./look/keelpicker-rig";
import { hideMaterial, type Skin } from "./look/keelpicker-skin";
import { solidBody } from "./look/keelpicker-solid";
import { patch, seal, shield, wound } from "./look/moorings";
import { reflect } from "./look/tide";
import { wreckage } from "./look/wreckage";

interface Cover extends Skin {
  piece: Mesh<BufferGeometry, MeshStandardMaterial>;
}

function grow(g: Keelpicker) {
  const body = chitin();
  // The box of the axle reaches down into the rim. The wound fills only the part around the plate.
  const cradle = g.axle.half.clone();
  cradle.y -= g.hubPlate.local.y;
  const wheel = wreckage(body.strands, B.count);
  return {
    body,
    wheel,
    wound: wound(cradle),
    seal: seal(g.chest.box.half),
    shields: [shield(g.rings[0].box.half, 0), shield(g.rings[0].box.half, 1)],
    patch: null as BufferGeometry | null,
  };
}
// Every Keelpicker has the same measures, so its shapes are grown once.
let grown: ReturnType<typeof grow> | undefined;

function solid(shape: BufferGeometry, skin: Skin) {
  const mesh = new Mesh(shape, skin.material);
  mesh.receiveShadow = true;
  return mesh;
}

export class KeelpickerLook {
  private readonly shapes;
  private readonly skin = hideMaterial();
  private readonly sore = hideMaterial();
  private readonly body;
  private readonly shape: ReturnType<typeof solidBody>;
  private readonly wheel: Mesh;
  private readonly hub: Mesh;
  private readonly hanging: Hanging;
  private readonly holders;
  private readonly plates = new Map<Plate, Cover>();
  private readonly fallen: { cover: Cover; vel: Vector3; life: number }[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly g: Keelpicker,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    grown ??= grow(g);
    this.shapes = grown;
    this.body = rig(this.shapes.body.full, this.shapes.body.coarse, this.skin.material);
    coarseShadow(this.body.mesh);
    // Only the coarse copy shows in the water.
    reflect(this.body.mirror);
    this.body.mirror.layers.disable(0);
    this.body.mesh.userData.solid = false;
    this.body.mirror.userData.solid = false;
    this.shape = solidBody(this.shapes.body.coarse, this.body.now, this.skin.material);
    this.body.mesh.add(this.shape.mesh);
    this.wheel = solid(this.shapes.wheel, hideMaterial());
    coarseShadow(this.wheel);
    this.hub = solid(this.shapes.wound, this.sore);
    this.hanging = new Hanging(this.shapes.body.strands, this.skin.material);
    this.holders = [...this.body.now, this.wheel.matrix];
    scene.add(this.body.mesh, this.wheel, this.hub, this.hanging.mesh);
    for (const [i, p] of g.plates.entries())
      this.mount(p, p === g.chest ? this.shapes.seal : this.shapes.shields[i % 2]);
  }
  private mount(p: Plate, shape: BufferGeometry) {
    const skin = hideMaterial();
    const piece = solid(shape, skin);
    this.plates.set(p, { ...skin, piece });
    this.scene.add(piece);
  }
  mend(p: Plate) {
    const old = this.plates.get(p);
    if (old) {
      this.scene.remove(old.piece);
      old.material.dispose();
    }
    this.shapes.patch ??= patch(p.box.half);
    this.mount(p, this.shapes.patch);
  }
  rip(p: Plate) {
    const cover = this.plates.get(p);
    if (!cover) return;
    this.plates.delete(p);
    cover.mood.set(0, 0, 1, 0.3);
    cover.piece.position.copy(p.box.pos);
    cover.piece.quaternion.copy(p.box.quat);
    const vel = new Vector3(0, 1, 0).applyQuaternion(p.box.quat).multiplyScalar(14);
    vel.x += p.box.pos.x > 0 ? 14 : -14;
    vel.y += 10;
    this.fallen.push({ cover, vel, life: 8 });
  }
  draw(dt: number, time: number) {
    const g = this.g;
    this.wheel.position.copy(g.hub);
    this.wheel.quaternion.copy(g.rim[0].quat);
    this.hub.position.copy(g.hubPlate.box.pos);
    this.hub.quaternion.copy(g.axle.quat);
    const dead = g.mood === "dead";
    this.sore.mood.x = dead ? 0.04 : g.chest.broken ? 1.38 + 0.18 * Math.sin(time * 3) : 0.78;

    const k = T.keelpicker;
    const t = g.clock;
    const release = k.warn + 2 * (k.pull + k.breath);
    const dig = g.jammed
      ? 1 - smooth(t / 0.7)
      : g.mood === "brace"
        ? // The claws lift as the dig is announced, and bite in when the rules land the blow.
          smooth((t - 0.37) / 0.43) * (1 - smooth((t - release + 0.52) / 0.52)) -
          0.6 * Math.sin(Math.PI * Math.min(1, t / 0.6))
        : 0;
    const impact = g.mood === "eat" ? 2 : 1.6;
    const span = (a: number, b: number, c: number) =>
      smooth((t - a) / b) * (1 - smooth((t - c) / 0.5));
    let open = 0;
    if (g.mood === "bite" || g.mood === "eat")
      open = smooth(t / 0.9) * (1 - smooth((t - impact + 0.28) / 0.28));
    else if (g.mood === "brace") {
      // It roars as it digs in, and snarls through both heaves.
      const pull = (n: number) =>
        Math.sin(
          Math.PI * Math.min(1, Math.max(0, (t - k.warn - n * (k.pull + k.breath)) / k.pull)),
        );
      const heave = Math.max(pull(0), pull(1));
      open = Math.max(
        span(0, 0.6, k.warn - 0.2),
        span(0, 0.6, release - 0.6) * (0.45 + 0.45 * heave),
      );
    } else if (g.mood === "shake") open = span(0, 0.6, T.giant.shakeWarn + T.giant.shake - 0.6);
    // The roll is announced: a last roar while the body starts to fold into the wheel.
    else if (g.mood === "roll") open = span(0, 0.15, 0.45);
    else if (g.mood === "kneel" || g.mood === "rest") open = 0.8 * span(0, 0.3, 1.2);
    const shake = open * 0.03 * Math.sin(time * 31);
    const gape = g.lying ? 0.06 : 0.015 + 0.012 * Math.sin(time * 1.9) + open * 0.62 + shake;
    this.skin.mood.z = g.lying ? 0 : 1;
    pose(this.body.now, g, gape, 0.3 * dig);
    this.shape.moved();
    this.wheel.updateMatrix();
    this.hanging.draw(this.holders, dt, time);

    for (const [p, { piece, mood }] of this.plates) {
      const tear = Math.min(1, p.tear / p.toughness);
      piece.position.copy(p.box.pos);
      piece.quaternion.copy(p.box.quat);
      piece.visible = !p.broken;
      const lift = tear * tear * (1 + 0.11 * Math.sin(time * 13));
      // It shudders in place, and never leaves its box.
      piece.rotateX(0.004 * lift * Math.sin(time * 17));
      mood.y = tear < 0.08 ? 0 : tear;
      mood.x = dead ? 0 : p === g.chest ? 1 + 0.12 * Math.sin(time * 2.7) : 1;
      mood.w = dead ? 0.2 : 1;
    }
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const scrap = this.fallen[i],
        { cover, vel } = scrap,
        piece = cover.piece;
      scrap.life -= dt;
      vel.y -= 26 * dt;
      piece.position.addScaledVector(vel, dt);
      if (piece.position.y > 1.5) {
        piece.rotateX(dt);
        piece.rotateZ(dt * 0.57);
      } else {
        if (vel.y < -12) this.onLand(piece.position.clone().setY(0), 18);
        piece.position.y = 1.5;
        vel.set(0, 0, 0);
      }
      if (scrap.life < 2) piece.position.y -= 12 * (2 - scrap.life);
      if (scrap.life <= 0) {
        this.scene.remove(piece);
        cover.material.dispose();
        this.fallen.splice(i, 1);
      }
    }
  }
}
