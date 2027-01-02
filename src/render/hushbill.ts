import { Matrix4, Mesh, Quaternion, type Scene, Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Plate } from "../sim/giant";
import type { Hushbill } from "../sim/hushbill";
import { T } from "../sim/tuning";
import { body } from "./look/hushbill-body";
import { frame, gill, HINGE, hingeOf, reed } from "./look/hushbill-gills";
import { clamp, ease, Rig } from "./look/hushbill-rig";
import { skin } from "./look/hushbill-skin";
import { HushbillSpray } from "./look/hushbill-spray";
import { head, restPose } from "./look/split-bill";
import { reflect } from "./look/tide";
import { foot, legFrame, shin, swan, thigh } from "./look/wader";

const H = T.hushbill;
const one = new Vector3(1, 1, 1);
const m = new Matrix4(),
  n = new Matrix4(),
  k = new Matrix4(),
  f = new Matrix4();
const unmirror = new Matrix4().makeScale(1, 1, -1);
const SPIN = new Vector3(1, 0, 0.4).normalize();
const spin = new Quaternion();
const top = new Vector3(),
  bottom = new Vector3(),
  at = new Vector3(),
  knee = new Vector3(),
  across = new Vector3();

interface Cover {
  plate: Plate;
  bone: number;
  flap: number;
  slot: number;
  seat: Matrix4;
  hinge: Vector3;
  reed: boolean;
  mirrored: boolean;
  open: number;
  loose?: { pos: Vector3; quat: Quaternion; vel: Vector3; life: number };
}

/** How hard it gulps right now, 0 to 1. */
function gulp(g: Hushbill) {
  if (g.isPinned) return Math.max(0, Math.sin(((g.clock - H.fall) / H.heave) * Math.PI * 2));
  if (g.breath !== "in") return 0;
  const t = ((g.clock - H.whistle) % (H.gulp + H.between)) / H.gulp;
  return t < 1.3 ? Math.sin((Math.PI * t) / 1.3) : 0;
}

/** Hushbill as one living animal in one skin. Every part of it follows a box of the rules. */
export class HushbillLook {
  private readonly rig = new Rig();
  private readonly mesh: Mesh;
  private readonly skin: ReturnType<typeof skin>;
  private readonly trunk: number;
  private readonly rigid: [Box, number][] = [];
  private readonly legs: [Box, number][] = [];
  private readonly neck: (origin: Vector3) => void;
  private readonly toes: ((pose: Matrix4, lift: number) => void)[] = [];
  private readonly lift = [0, 0];
  private readonly was = new Vector3();
  private readonly trail = new Vector3();
  private readonly covers: Cover[] = [];
  private readonly spray = new HushbillSpray();
  private readonly origin = new Vector3();
  private time = 0;
  private song = 0;
  private pull = 0;

  constructor(
    scene: Scene,
    private readonly g: Hushbill,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    const rig = this.rig;
    this.trunk = rig.bone();
    body(rig, g, this.trunk);
    rig.dry.push([0, rig.mark]);
    const skull = rig.bone(),
      bill = rig.bone(restPose(g, true)),
      jaw = rig.bone(restPose(g, false));
    head(rig, skull, bill, jaw);
    this.rigid.push([g.head, skull], [g.bill, bill], [g.jaw, jaw]);
    this.neck = swan(rig, g);
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      const t = rig.bone(),
        s = rig.bone(),
        f = rig.bone();
      thigh(rig, g, t, side);
      shin(rig, g, s, side);
      this.toes.push(foot(rig, g, f, side));
      this.legs.push([g.thigh[i], t], [g.shin[i], s]);
      this.rigid.push([g.foot[i], f]);
    }
    const from = rig.mark;
    g.plates.forEach((plate, i) => {
      const bone = rig.bone(),
        isReed = plate === g.reed,
        flap = isReed ? bone : rig.bone();
      if (isReed) reed(rig, plate, this.trunk, bone, i + 1);
      else gill(rig, plate, this.trunk, bone, flap, i + 1, i);
      const seat = frame(plate, isReed);
      this.covers.push({
        plate,
        bone,
        flap,
        slot: i + 1,
        seat,
        hinge: hingeOf(plate),
        reed: isReed,
        mirrored: seat.determinant() < 0,
        open: 0,
      });
    });
    rig.dry.push([from, rig.mark]);
    this.skin = skin(rig.bones.length);
    // Head, neck and legs are mirrored in the water; the trunk high above them is not.
    const [low, high, loose] = rig.geometry().map((shape) => {
      const mesh = new Mesh(shape, this.skin.material);
      mesh.customDepthMaterial = this.skin.depth;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
    this.mesh = low;
    low.add(high, loose);
    reflect(low);
    high.layers.disable(1);
    loose.layers.disable(1);
    // Kelp and spray give way to anything that passes through them.
    loose.userData.soft = true;
    this.spray.mesh.userData.soft = true;
    scene.add(low, this.spray.mesh);
    this.draw(0, 0);
  }

  rip(p: Plate) {
    const c = this.covers.find((c) => c.plate === p);
    if (!c || c.loose) return;
    const pos = new Vector3(),
      quat = new Quaternion();
    this.coverPose(c, m);
    if (c.mirrored) m.multiply(unmirror);
    m.decompose(pos, quat, at);
    pos.add(this.origin);
    const vel = c.reed
      ? new Vector3(0, 0, 16).applyQuaternion(p.box.quat)
      : new Vector3(p.side ? 16 : -16, 0, 0);
    vel.y += 10;
    c.loose = { pos, quat, vel, life: 8 };
  }

  private follow(box: Box, out: Matrix4) {
    return out.compose(at.subVectors(box.pos, this.origin), box.quat, one);
  }

  private trunkPose(out: Matrix4) {
    this.follow(this.g.torso, out);
    return out.multiply(k.makeTranslation(0, 0, -10));
  }

  private coverPose(c: Cover, out: Matrix4) {
    const tear = Math.min(1, c.plate.tear / c.plate.toughness),
      peel = tear * tear;
    const shake = peel * 0.025 * Math.sin(this.time * 31 + c.slot);
    this.trunkPose(out).multiply(c.seat);
    if (c.reed) {
      const h = c.plate.box.half.y;
      out.multiply(k.makeTranslation(0, -h, 0));
      out.multiply(k.makeRotationX(0.18 * peel + shake));
      return out.multiply(k.makeTranslation(0, h, 0));
    }
    // The rooted top lifts a little; strain levers the whole cover off the body.
    const y = c.plate.box.half.y * 0.9;
    out.multiply(k.makeTranslation(0, y + 0.8 * c.open, 0.6 * peel));
    out.multiply(k.makeRotationX(-(0.12 * c.open + 0.25 * peel + shake)));
    return out.multiply(k.makeTranslation(0, -y, 0));
  }

  private hang(c: Cover, base: Matrix4) {
    this.rig.pose(c.bone, base);
    if (c.reed) return;
    const r = c.hinge,
      o = c.loose ? 0.5 : c.open;
    const tear = Math.min(1, c.plate.tear / c.plate.toughness);
    f.copy(base)
      .multiply(k.makeTranslation(r.x - 2.6 * o, r.y + 4 * o, r.z + 0.8 * o))
      .multiply(k.makeRotationAxis(HINGE, 1.2 * o + 0.15 * tear * tear))
      .multiply(k.makeTranslation(-r.x, -r.y, -r.z));
    this.rig.pose(c.flap, f);
  }

  draw(dt: number, time: number) {
    this.time = time;
    const g = this.g,
      dead = g.mood === "dead",
      asleep = g.mood === "asleep";
    const { state, breath, alive, clock, maw, drift } = this.skin.uniforms;
    const toward = (now: number, goal: number, rate: number) =>
      now + (goal - now) * (1 - Math.exp(-rate * dt));
    this.origin.set(g.body.x, 0, g.body.z);
    this.mesh.position.copy(this.origin);
    this.rig.pose(this.trunk, this.trunkPose(m));
    for (const [box, bone] of this.rigid) this.rig.pose(bone, this.follow(box, m));
    for (const i of [0, 1]) {
      const box = g.foot[i];
      const up = clamp((box.pos.y - box.half.y - 0.5) / 11);
      this.lift[i] = dt > 0 ? toward(this.lift[i], up, up > this.lift[i] ? 10 : 18) : up;
      this.toes[i](this.follow(box, m), this.lift[i]);
    }
    for (let i = 0; i < 4; i += 2) {
      const [up, upper] = this.legs[i],
        [low, lower] = this.legs[i + 1];
      up.toWorld(top.set(0, up.half.y, 0), top).sub(this.origin);
      up.toWorld(knee.set(0, -up.half.y, 0), knee).sub(this.origin);
      low.toWorld(bottom.set(0, -low.half.y, 0), bottom).sub(this.origin);
      // Across the plane in which the leg bends, so that the heel always points back.
      across.subVectors(bottom, knee).cross(at.subVectors(knee, top));
      if (across.lengthSq() < 1) across.set(1, 0, 0);
      across.normalize();
      this.rig.pose(upper, legFrame(top, knee, across, m));
      this.rig.pose(lower, legFrame(knee, bottom, across, m));
    }
    this.neck(this.origin);

    this.song = toward(this.song, g.breath === "whistle" ? 1 : 0, 6);
    this.pull = toward(this.pull, gulp(g), 12);
    this.spray.draw(g, this.pull, dt, time);
    const idle = dead
      ? 0
      : asleep
        ? 0.15 * (1 - Math.cos(g.clock * 0.8))
        : 0.05 * Math.sin(time * 1.3);
    const shiver = this.song * (0.5 + 0.5 * Math.sin(time * 38));
    // x fills the chest, y the throat, z shuts the eyes.
    breath.value.set(
      dead ? -0.25 : g.air + idle + 0.18 * this.pull,
      dead ? -0.3 : g.air * 0.8 + 0.5 * this.pull + 0.5 * this.song + 0.12 * shiver,
      dead || asleep ? 1 : 0,
      0,
    );
    const gape = clamp((g.gape - 0.1) / 0.45);
    state.value[0].set(0, dead ? 0 : asleep ? 0.1 : 0.15 + 0.4 * gape + 0.2 * this.pull, 0, 0);
    alive.value = dead ? 0 : asleep ? 0.6 : 1;
    g.head.toWorld(at.set(0, -3, 1), at);
    maw.value.set(at.x, at.y, at.z, state.value[0].y * 1.4);
    // Kelp trails behind the head as it moves.
    if (dt > 0) {
      at.subVectors(this.was, g.head.pos).divideScalar(dt * 40);
      if (at.length() > 1) at.setLength(1);
      this.trail.lerp(at, 1 - Math.exp(-4 * dt));
    }
    this.was.copy(g.head.pos);
    drift.value.set(this.trail.x, this.trail.y, this.trail.z, time);
    clock.value = time;

    const drawing = g.breath === "in" || g.isPinned;
    // The covers stir just before the first gulp.
    const ready = g.breath === "whistle" ? 0.15 * ease(H.whistle - 0.8, H.whistle, g.clock) : 0;
    for (const c of this.covers) {
      const p = c.plate,
        tear = Math.min(1, p.tear / p.toughness);
      const s = state.value[c.slot];
      const life = dead ? 0.04 : asleep ? 0.35 : 1;
      if (c.reed) {
        const gasp = g.low ? 0.5 + 0.5 * Math.sin(g.clock * 2.1) : 0;
        const glow = p.broken
          ? 1.5
          : 0.35 + 0.6 * this.song + 0.2 * shiver + 0.45 * gasp + 0.6 * tear;
        s.set(
          p.broken ? 0 : tear,
          glow * life,
          dead ? 0 : this.song * 0.8 + shiver * 0.3 + gasp + this.pull * 0.6,
          0,
        );
      } else {
        const want = drawing ? 0.85 + 0.25 * this.pull : ready;
        c.open = toward(c.open, want, want > c.open ? 9 : 6);
        s.set(
          p.broken ? 0 : tear,
          (p.broken ? 1.5 + 0.15 * Math.sin(time * 2 + c.slot) : tear * 1.1) * life,
          c.open,
          0,
        );
      }
      if (c.loose) {
        const l = c.loose;
        l.life -= dt;
        l.vel.y -= 26 * dt;
        l.pos.addScaledVector(l.vel, dt);
        if (l.pos.y > 1.5) l.quat.multiply(spin.setFromAxisAngle(SPIN, dt));
        else {
          if (l.vel.y < -12) this.onLand(l.pos.clone().setY(0), 18);
          l.pos.y = 1.5;
          l.vel.set(0, 0, 0);
        }
        at.subVectors(l.pos, this.origin);
        if (l.life < 2) at.y -= 6 * (2 - l.life);
        n.compose(at, l.quat, one);
        if (c.mirrored) n.multiply(unmirror);
        if (l.life <= 0) c.loose = undefined;
        this.hang(c, n);
      } else if (p.broken) this.hang(c, n.makeScale(0, 0, 0));
      else this.hang(c, this.coverPose(c, m));
    }
    this.skin.send(this.rig.bones);
  }
}
