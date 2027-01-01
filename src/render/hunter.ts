import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  type Scene,
  Vector3,
} from "three";
import { faceNormal, joint } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant } from "../sim/giant";
import { T } from "../sim/tuning";
import type { Flow, World } from "../sim/world";
import { Cable } from "./cable";
import { dyeCloth } from "./look/dye";
import { Loads } from "./look/loads";
import {
  coat,
  extremity,
  ghost,
  head,
  hookLance,
  lantern,
  limb,
  noOutline,
  oilskin,
  tail,
} from "./look/outfit";
import { Sculpt } from "./look/sculpt";
import { reflect } from "./look/tide";
import { glow, UP } from "./shapes";

const o = new Object3D();
const target = new Object3D(),
  inverse = new Quaternion();
const toward = new Vector3(),
  right = new Vector3();
const at = new Vector3(),
  normal = new Vector3(),
  start = new Vector3(),
  end = new Vector3(),
  bend = new Vector3(),
  middle = new Vector3(),
  delta = new Vector3();
type Company = Pick<World, "fighters">;

function soldier() {
  const s = new Sculpt();
  s.loft(
    "#253a52",
    [
      [0.37, 0.37, 0.31, 0, -0.12],
      [0.93, 0.203, 0.151],
      [1.37, 0.29, 0.19],
      [1.5, 0.15, 0.13],
      [1.54, 0, 0],
    ],
    8,
  );
  s.oval("#201f24", [0, 1.66, 0.038], 0.156, 0.195, 0.161, 6);
  s.oval("#314159", [0, 1.46, -0.08], 0.235, 0.117, 0.19, 6);
  for (const side of [-1, 1]) {
    s.sweep(
      "#292732",
      [
        [side * 0.13, 0.68, 0, 0.115],
        [side * 0.14, 0.38, side * 0.13, 0.093],
        [side * 0.15, 0.075, side * 0.19 - 0.08, 0.075],
        [side * 0.15, 0.053, side * 0.19 + 0.08, 0.06],
      ],
      5,
    );
    s.sweep(
      "#293951",
      [
        [side * 0.2, 1.39, 0, 0.109],
        [side * 0.337, 1.085, -0.025, 0.092],
        [side * 0.411, side > 0 ? 1.32 : 0.91, 0.21, 0.067],
      ],
      5,
    );
  }
  s.sweep(
    "#453225",
    [
      [0.409, 0.34, 0.15, 0.029],
      [0.411, 2.77, 0.3, 0.026],
    ],
    5,
  );
  s.loft(
    "#ffcd69",
    [
      [2.55, 0.088, 0.088, 0.411, 0.29],
      [2.75, 0.096, 0.096, 0.411, 0.3],
      [2.82, 0, 0, 0.411, 0.3],
    ],
    5,
  );
  return s.geometry();
}

/** One rigid mesh between each pair of animated joints. */
function reach(parent: Group, material: Material, leg: boolean) {
  const upper = limb(leg, false, material),
    lower = limb(leg, true, material),
    tip = extremity(leg, material);
  parent.add(upper, lower, tip);
  function segment(m: Object3D, a: Vector3, b: Vector3) {
    m.position.copy(a);
    m.scale.y = delta.subVectors(b, a).length();
    m.quaternion.setFromUnitVectors(UP, delta.normalize());
  }
  return (a: Vector3, b: Vector3, pole: Vector3, pitch: number) => {
    joint(a, b, leg ? 0.44 : 0.326, leg ? 0.439 : 0.305, pole, middle);
    segment(upper, a, middle);
    segment(lower, middle, b);
    tip.position.copy(b);
    tip.rotation.x = pitch;
  };
}

/** The player's hunter and the company around them. */
export class HunterLook {
  /** The cable leaves the ferrule at local y = 1.1. */
  readonly lance = new Group();
  private readonly coats: InstancedMesh;
  private readonly lanterns: Points;
  private readonly hero = new Group();
  private readonly torso = new Group();
  private readonly material = oilskin();
  private readonly weapon = hookLance(this.material);
  private readonly hair = head(this.material);
  private readonly lamp = lantern(this.material, glow());
  private readonly sides = [-1, 1].map((side) => ({
    side,
    arm: reach(this.hero, this.material, false),
    leg: reach(this.hero, this.material, true),
    skirt: tail(side, this.material),
    foot: new Vector3(side * 0.15, -0.8, 0),
    hand: new Vector3(side * 0.35, 0.1, 0.2),
  }));
  private stride = 0;
  private swing = 0;
  private pace = 0;
  private readonly cable: Cable;
  private readonly loads: Loads;
  private readonly outline: ReturnType<typeof ghost>;
  private readonly reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  private vault = 0;
  private kick = 0;
  private roll = 1;
  private slide = 0;
  private skim = 0;
  private wasSwinging = false;

  private airborne = false;
  constructor(
    scene: Scene,
    world: Company,
    private readonly splash?: (at: Vector3, speed: number) => void,
  ) {
    this.cable = new Cable(scene);
    this.loads = new Loads(scene);
    const count = world.fighters.length;
    this.coats = new InstancedMesh(
      soldier(),
      // Someone who runs past in front is no stone to see the player through.
      noOutline(new MeshStandardMaterial({ vertexColors: true, flatShading: true })),
      count,
    );
    this.coats.frustumCulled = false;
    this.coats.renderOrder = 4;
    // The company is reflected in the tide, which has no shadow receiver.
    const lights = new BufferGeometry();
    lights.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
    this.lanterns = new Points(
      lights,
      new PointsMaterial({
        map: glow(),
        color: "#ffb54d",
        size: 0.68,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    );
    (this.lanterns.material as PointsMaterial).color.multiplyScalar(2.75);
    this.lanterns.frustumCulled = false;
    this.hair.position.y = 0.6;
    this.torso.add(coat(this.material), this.hair, this.lamp);
    this.lance.add(this.weapon.shaft, this.weapon.blade);
    for (const { skirt } of this.sides) this.hero.add(skirt);
    this.hero.add(this.lance, this.torso);
    reflect(this.coats);
    reflect(this.lanterns);
    reflect(this.hero);
    const solid: Mesh[] = [];
    this.hero.traverse((m) => {
      if (m instanceof Mesh && m.material === this.material) solid.push(m);
    });
    // After all the stone, so that stone in front has already won its pixels.
    for (const m of solid) m.renderOrder = 4;
    this.outline = ghost(solid);
    scene.add(this.coats, this.lanterns, this.hero, this.outline.mesh);
  }

  /** Colours the cloth of the player's own coat. */
  dye(color: string) {
    dyeCloth(this.hero, color);
  }

  lampPosition(out: Vector3) {
    this.lamp.localToWorld(out.set(0, -0.208, 0));
  }

  strike() {
    this.swing = 1;
  }

  flow(part: Flow, speed: number) {
    if (part === "vault") this.vault = 1;
    if (part === "leap") this.kick = 1;
    if (part === "leap" || (part === "release" && speed >= 38)) this.roll = 0;
  }

  draw(world: Company, me: Fighter, look: Vector3, camera: Vector3, dt: number, time: number) {
    const lights = this.lanterns.geometry.getAttribute("position") as BufferAttribute;
    let count = 0;
    for (const f of world.fighters) {
      if (f === me || f.pos.distanceToSquared(camera) < 16 || (f.state === "down" && f.downFor > 3))
        continue;
      const run = Math.min(1, Math.hypot(f.vel.x, f.vel.z) / 9);
      const step = Math.sin(time * 9 + f.id) * run;
      const down = f.state === "down";
      o.position.copy(f.pos);
      o.position.y += down ? 0.2 : Math.abs(step) * 0.106;
      o.rotation.set(down ? 1.52 : run * 0.13, f.facing, step * 0.061, "YXZ");
      o.updateMatrix();
      this.coats.setMatrixAt(count, o.matrix);
      at.set(0.411, 2.71, 0.3).applyMatrix4(o.matrix);
      lights.setXYZ(count++, at.x, down ? -100 : at.y, at.z);
    }
    this.loads.draw(world.fighters);
    this.coats.count = count;
    this.coats.instanceMatrix.needsUpdate = true;
    this.lanterns.geometry.setDrawRange(0, count);
    lights.needsUpdate = true;
    const onBell =
      "giant" in world && world.giant instanceof Giant && me.on?.box === world.giant.head;
    const reduced = this.reduced?.matches ?? false;
    // The buds inside have no flow events.
    if (!("giant" in world) && this.wasSwinging && me.state === "air")
      this.flow("release", me.vel.length());
    this.wasSwinging = me.state === "swing";
    this.drawHero(me, look, dt, time, onBell, reduced);
    const fast = (me.vel.length() - T.swing.flow) / (T.swing.fast - T.swing.flow);
    const edge: { value: number } = this.material.userData.rush;
    const bright = me.state === "ground" ? 0 : Math.max(0, Math.min(1, fast));
    edge.value += (bright - edge.value) * (1 - Math.exp(-6 * dt));
    this.hero.updateMatrixWorld();
    this.outline.follow(this.hero.visible);
    this.cable.draw(me, this.lance, dt, time, reduced);
    this.lamp.getWorldPosition(at);
    this.cable.trail(at, reduced ? 0 : edge.value, dt);
  }

  private drawHero(
    me: Fighter,
    look: Vector3,
    dt: number,
    time: number,
    onBell: boolean,
    reduced: boolean,
  ) {
    const h = this.hero,
      hook = me.hook;
    const hanging = me.state === "tether" && !!hook?.hanging;
    const down = me.state === "down",
      zip = me.state === "zip",
      air = me.state === "air";
    const climb = me.state === "climb" && me.on;
    const wall = climb && faceNormal(climb.face, climb.box, normal).y <= 0.55;
    const dodge = me.dodge > 0 && !hook && me.state === "ground";
    const k = 1 - Math.exp(-19 * dt);
    const speed = me.vel.length();
    const cast = hook && hook.flight > 0;
    const returning = !hook && air && this.cable.returning;
    const riding = me.state === "swing" || zip || (hanging && speed > T.swing.flow);
    const flying = air || riding;
    const rush = Math.min(1, speed / T.swing.fast);
    const sliding = me.state === "ground" && me.isSliding && !dodge;
    this.slide += ((sliding ? 1 : 0) - this.slide) * k;
    this.kick = Math.max(0, this.kick - dt * 4);
    this.vault = climb ? Math.max(0, this.vault - dt * 3) : 0;
    const vault = Math.sin(Math.PI * this.vault);
    // Give the boot time to push away. On a low, quick release leave the arms
    // open for another throw instead of starting a roll that cannot finish.
    if (reduced || (this.roll < 0.14 && (cast || !air || (!this.kick && me.vel.y < 12))))
      this.roll = 1;
    if (!air && this.roll < 0.5) this.roll = Math.max(0, this.roll - dt * 5);
    else this.roll = Math.min(1, this.roll + dt * (!air ? 5 : cast ? 3.8 : 1.85));
    const turnOver = Math.max(0, (this.roll - 0.14) / 0.86);
    const tuck = Math.sin(Math.PI * turnOver) ** 2;
    const stride = (me.state === "ground" || climb) && !sliding ? Math.min(1, speed / 9) : 0;
    this.pace += (stride - this.pace) * k;
    const lastLift = Math.cos(this.stride);
    this.stride += dt * (5 + Math.min(speed, 14) * 0.76) * this.pace;
    this.swing = Math.max(0, this.swing - dt * (hook ? 2.45 : 3));
    const wave = Math.sin(this.stride),
      run = this.pace;
    // The impact already happened in the sim. Snap into the load, then let the
    // shoulders and weapon follow through more slowly than the hips.
    const pull = Math.min(1, (1 - this.swing) * 5) * this.swing ** 0.56;
    const planted = me.state === "tether" && !hanging;
    const load = planted ? Math.min(1, me.strain * 1.6 + me.taut * 2) : 0;
    const haul = hook ? pull : 0,
      hit = hook ? 0 : pull;
    if (hook) hook.box.toWorld(hook.local, at);
    else if (returning) at.copy(this.cable.anchor);
    if (hook || returning) at.sub(me.pos).y -= 1.3;
    let yaw = me.facing;
    if (wall) yaw = Math.atan2(-normal.x, -normal.z);
    else if (flying && Math.hypot(me.vel.x, me.vel.z) > 2) yaw = Math.atan2(me.vel.x, me.vel.z);
    else if (hook) yaw = Math.atan2(at.x, at.z);
    else if (hit) yaw = Math.atan2(look.x, look.z);
    const turn = yaw - h.rotation.y;
    const facing = h.rotation.y + Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    right.set(Math.cos(facing), 0, -Math.sin(facing));
    const wallRun = wall ? Math.max(0, Math.min(1, (speed - T.fighter.climbWall) / 8)) : 0;
    const bank = riding
      ? (-right.dot(at) / Math.max(1, at.length())) * (0.62 + 0.65 * rush)
      : wallRun
        ? (-right.dot(me.vel) / speed) * wallRun * 1.12
        : -this.slide * 0.32;
    const flip = turnOver < 1 ? turnOver * turnOver * (3 - 2 * turnOver) * Math.PI * 2 : 0;
    h.rotation.set(flip, facing, h.rotation.z + (bank - h.rotation.z) * k, "YZX");

    // Root at the pelvis, so a change of lean doesn't lift both boots off the beach.
    h.position.copy(me.pos);
    let height = 0.93 + run * (0.07 * wave * wave - 0.09) - hit * 0.16;
    let lean = 0.048 + 0.36 * run + 0.49 * hit;
    if (down) {
      height = 0.22;
      lean = 1.54;
    } else if (dodge) {
      height = 0.553;
      lean = 1.14;
    } else if (riding) {
      lean = zip ? 1.06 : 0.22 + 0.46 * rush - (0.4 * at.y) / Math.max(1, at.length());
      height = 0.78;
    } else if (air) {
      lean = 0.42 + rush * 0.45 + tuck * 0.56 - this.kick * 0.52;
    } else if (vault) {
      lean = 0.5 + vault * 0.85;
      height += vault * 0.27;
    } else if (me.state === "ground" && this.slide > 0.01) {
      height -= this.slide * 0.45;
      lean = 0.28 + this.slide * 0.44;
    } else if (wall) {
      // The glowing lip projects beyond the flat climb face. Keep the torso in front
      // of it as the head tips down, without moving the fighter or hook in the sim.
      const lip =
        onBell && climb.face.axis === 2 && climb.face.sign === 1
          ? Math.max(0, 1 - Math.abs(climb.local.x) / 3) *
            Math.max(0, 1 - Math.abs(climb.local.y + 2) / 7)
          : 0;
      h.position.addScaledVector(normal, 0.43 + lip * (0.9 + Math.max(0, -normal.y)));
      height = 0.74;
      lean = 0.19 - wallRun * 0.21;
    } else if (hanging) {
      height = 0.63;
      lean = -0.53 - haul * 0.34;
    } else if (cast) {
      lean = 0.6;
    } else if (planted) {
      height = 0.795 - haul * 0.071 - load * 0.066;
      lean = -0.22 - haul * 0.36 - load * 0.24;
    }
    h.position.y += height;
    const body = this.torso;
    body.rotation.x += (lean - body.rotation.x) * k;
    body.rotation.y +=
      ((hook ? 0.2 + 0.21 * load + 0.22 * haul : run * wave * 0.29 - hit * 1.08) -
        body.rotation.y) *
      k;
    body.rotation.z += ((dodge ? 0.52 : run * wave * 0.08) - body.rotation.z) * k;
    const trail = 1 - Math.exp(-11 * dt);
    this.hair.rotation.x +=
      (-body.rotation.x * 0.68 -
        0.145 +
        (flying ? 0.1 * rush * Math.sin(time * 21) : 0) -
        this.hair.rotation.x) *
      trail;
    this.hair.rotation.y += (-body.rotation.y * 0.7 - bank * 0.32 - this.hair.rotation.y) * trail;
    this.lamp.rotation.set(
      0.46 + run * 0.49 + wave * run * 0.123 - body.rotation.x,
      -0.14,
      0.32 + 0.1 * Math.sin(time * 5),
    );
    this.lamp.position.set(hanging ? 0.292 : 0.242, 0.081, hanging ? -0.266 : -0.213);
    this.weapon.blade.visible = !hook && !returning;
    const reaching = riding || cast;
    if ((hook && reaching) || returning) {
      // The pole follows the moving anchor in the hunter's banked frame. Keep
      // the butt outside the shoulder, even on a throw across the chest.
      toward.copy(at).normalize().applyQuaternion(inverse.copy(h.quaternion).invert());
      target.position.set(-0.41, 0.54, 0.31).addScaledVector(toward, cast ? 0.44 : 0.39);
      target.position.x = Math.min(-0.26, target.position.x);
      target.quaternion.setFromUnitVectors(UP, toward);
    } else if (hook) {
      const angle = Math.atan2(Math.hypot(at.x, at.z), at.y);
      target.position.set(
        -0.218 - haul * 0.044,
        0.437 + 0.13 * Math.cos(angle) - haul * 0.154,
        0.397 + body.rotation.x * 0.37 - haul * 0.16 + load * 0.07,
      );
      target.rotation.set(angle, 0, -0.205, "XYZ");
    } else {
      target.position.set(
        -0.492 + hit * 0.29 - (air ? 0.18 * (1 - tuck) : 0),
        down ? 0.03 : wall ? 0.49 : air ? 0.39 : 0.119 + wave * run * 0.106 + hit * 0.39,
        down ? 0.47 : wall ? 0.283 : 0.246 + 0.076 * wave * run + 0.36 * hit,
      );
      target.rotation.set(
        down
          ? 1.51
          : wall
            ? 0.18
            : air
              ? 1.22 + tuck * 0.36
              : 1.79 + 0.076 * run * wave + 0.31 * hit,
        -0.75 + hit * 1.67 + tuck * 0.72,
        0.045,
        "YXZ",
      );
    }
    if (flying || cast) {
      start.set(-0.239, 0.485, 0).applyQuaternion(body.quaternion);
      target.position.sub(start).clampLength(0, 0.62).add(start);
    }
    const grip = 1 - Math.exp(-(hook || returning ? 36 : 20) * dt);
    this.lance.position.lerp(target.position, grip);
    this.lance.quaternion.slerp(target.quaternion, grip);

    for (const { side, leg, arm, skirt, foot, hand } of this.sides) {
      const step = wave * side;
      const lift = Math.max(0, side * Math.cos(this.stride));
      start.set(side * 0.117, 0, 0);
      end.set(
        side * (0.15 + 0.04 * run),
        0.125 - height + run * lift * 0.275,
        run * step * 0.48 + 0.048 * side,
      );
      let pitch = lift * run * 0.96;
      if (down) end.set(side * 0.17, -0.1, -0.82);
      else if (dodge) end.set(side * 0.21, -0.415, side * 0.62);
      else if (vault) {
        end.lerp(delta.set(side * 0.32, -0.23, side * 0.48), vault);
        pitch += vault * 0.7;
      } else if (sliding) {
        end.set(side * 0.29, 0.13 - height, side > 0 ? 0.67 : -0.38);
        pitch = side > 0 ? -0.5 : 0.88;
      } else if (flying) {
        const drift = 0.07 * Math.sin(time * 7);
        if (side > 0) end.set(0.31, -0.32 + drift, -0.08 + drift);
        else end.set(-0.26, -0.69, -0.48 - drift);
        if (riding) end.x += bank * 0.17;
        end.lerp(delta.set(side * 0.19, -0.22, side > 0 ? 0.24 : 0.09), tuck);
        end.lerp(
          delta.set(side * 0.28, side > 0 ? -0.2 : -0.64, side > 0 ? 0.42 : -0.54),
          this.kick,
        );
        pitch = 0.82 + tuck * 0.64;
      } else if (hanging) {
        end.set(side * 0.267, -0.38 + side * 0.166, 0.67 + side * 0.08);
        pitch = -0.78;
      } else if (wall) {
        end.set(side * 0.225, -0.48 + step * run * 0.32, 0.33 - lift * wallRun * 0.4);
        pitch = -0.42 + lift * wallRun;
      } else if (planted || hit) {
        end.set(
          side * (0.245 + 0.065 * load),
          0.125 - height,
          side * (planted ? 0.37 + load * 0.1 : 0.45 * hit),
        );
        pitch = 0;
      }
      foot.lerp(end, 1 - Math.exp(-(flying ? 15 : 36) * dt));
      leg(start, foot, bend.set(side * 0.29, 0, 1), pitch);
      if (climb && speed > T.fighter.climbTop && lastLift * side > 0 && lift === 0)
        this.cable.scrape(delta.copy(foot).applyQuaternion(h.quaternion).add(h.position), me.vel);
      if (
        this.splash &&
        me.pos.y < 0.15 &&
        me.state === "ground" &&
        (this.airborne || (run > 0.4 && lastLift * side > 0 && lift === 0))
      ) {
        this.splash(
          delta.copy(end).applyQuaternion(h.quaternion).add(h.position),
          this.airborne ? 5.4 : 4.5 * run,
        );
      }

      start.set(side * 0.239, 0.485, 0).applyQuaternion(body.quaternion);
      if (hook && !reaching)
        end
          .set(0, side > 0 ? 0.205 : -0.104, 0)
          .applyQuaternion(this.lance.quaternion)
          .add(this.lance.position);
      else if (side < 0) end.copy(this.lance.position);
      else if (reaching) end.set(0.74, 0.25 + bank * 0.16, -0.14);
      else if (vault) end.set(0.39, 0.3 - 0.58 * vault, 0.6);
      else if (sliding) end.set(0.62, -0.22, -0.08);
      else if (wall) end.set(0.28, 0.808 + step * 0.18, 0.41);
      else if (down) end.set(0.46, -0.11, 0.78);
      else if (air) end.set(0.82 - 0.53 * tuck, 0.48 - 0.52 * tuck, 0.24 + 0.21 * tuck);
      else
        end.set(
          0.35 + hit * 0.365,
          0.04 + run * 0.2 + 0.12 * hit,
          0.137 + 0.326 * step * run - 0.32 * hit,
        );
      if (!hook && side > 0 && hit > 0) {
        delta.set(0, 0.35, 0).applyQuaternion(this.lance.quaternion).add(this.lance.position);
        end.lerp(delta, Math.min(1, hit * 2.6));
      }
      if (side > 0 && (air || reaching || sliding)) end.sub(start).clampLength(0, 0.625).add(start);
      hand.lerp(end, side < 0 || planted || hit ? 1 : k);
      arm(start, hand, bend.set(side * 0.8, -1, -0.63), this.lance.rotation.x);
      const hem = down
        ? 1.5
        : wall
          ? 0.15
          : 0.12 +
            run * (0.58 - step * 0.2) +
            load * 0.21 +
            (flying ? 0.37 + rush * (0.43 + 0.115 * Math.sin(time * 19 + side)) - 0.32 * tuck : 0) +
            this.slide * 0.79 +
            vault * 0.69 +
            (hanging ? 0.08 : 0) +
            0.07 * Math.sin(time * 6 + side);
      skirt.rotation.x += (hem - skirt.rotation.x) * trail;
      skirt.rotation.z +=
        (side * (0.04 + run * 0.084 + 0.17 * hit + 0.19 * rush) + bank * 0.28 - skirt.rotation.z) *
        trail;
    }
    this.skim = Math.max(0, this.skim - dt);
    if (
      this.splash &&
      !this.skim &&
      (flying || sliding) &&
      me.pos.y < 1.1 &&
      speed > T.swing.flow
    ) {
      this.splash(me.pos, 5 + 3 * rush);
      this.skim = 0.045;
    }
    this.airborne = flying;
  }
}
