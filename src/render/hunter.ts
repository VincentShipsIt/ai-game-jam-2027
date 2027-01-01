import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  type Material,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  type Scene,
  Vector3,
} from "three";
import { faceNormal, joint } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant } from "../sim/giant";
import type { World } from "../sim/world";
import { dyeCloth } from "./look/dye";
import { coat, extremity, head, hookLance, lantern, limb, oilskin, tail } from "./look/outfit";
import { Sculpt } from "./look/sculpt";
import { reflect } from "./look/tide";
import { glow, UP } from "./shapes";

const o = new Object3D();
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
  }));
  private stride = 0;
  private swing = 0;
  private pace = 0;
  private lastStep = new Vector3();

  private airborne = false;
  constructor(
    scene: Scene,
    world: Company,
    private readonly splash?: (at: Vector3, speed: number) => void,
  ) {
    const count = world.fighters.length;
    this.coats = new InstancedMesh(
      soldier(),
      new MeshStandardMaterial({ vertexColors: true, flatShading: true }),
      count,
    );
    this.coats.frustumCulled = false;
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
    scene.add(this.coats, this.lanterns, this.hero);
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
    this.coats.count = count;
    this.coats.instanceMatrix.needsUpdate = true;
    this.lanterns.geometry.setDrawRange(0, count);
    lights.needsUpdate = true;
    const onBell =
      "giant" in world && world.giant instanceof Giant && me.on?.box === world.giant.head;
    this.drawHero(me, look, dt, time, onBell);
  }

  private drawHero(me: Fighter, look: Vector3, dt: number, time: number, onBell: boolean) {
    const h = this.hero,
      hook = me.hook;
    const hanging = me.state === "tether" && hook?.hanging;
    const down = me.state === "down",
      zip = me.state === "zip",
      air = me.state === "air";
    const climb = me.state === "climb" && me.on;
    const wall = climb && faceNormal(climb.face, climb.box, normal).y <= 0.55;
    const dodge = me.dodge > 0;
    const k = 1 - Math.exp(-19 * dt);
    const speed = climb
      ? Math.min(11, this.lastStep.distanceTo(climb.local) / Math.max(dt, 0.001))
      : Math.hypot(me.vel.x, me.vel.z);
    if (climb) this.lastStep.copy(climb.local);
    this.pace += ((me.state === "ground" || climb ? Math.min(1, speed / 9) : 0) - this.pace) * k;
    const lastLift = Math.cos(this.stride);
    this.stride += dt * (5 + Math.min(speed, 14) * 0.76) * this.pace;
    this.swing = Math.max(0, this.swing - dt * (hook ? 2.45 : 3));
    const wave = Math.sin(this.stride),
      run = this.pace;
    // The impact already happened in the sim. Snap into the load, then let the
    // shoulders and weapon follow through more slowly than the hips.
    const pull = Math.min(1, (1 - this.swing) * 5) * this.swing ** 0.56;
    const planted = hook && !hanging && !zip && !air && !wall;
    const load = planted ? Math.min(1, me.strain * 1.6 + me.taut * 2) : 0;
    const haul = hook ? pull : 0,
      hit = hook ? 0 : pull;
    if (hook) hook.box.toWorld(hook.local, at).sub(me.pos);
    let yaw = me.facing;
    if (wall) yaw = Math.atan2(-normal.x, -normal.z);
    if (hook || hit) yaw = hook ? Math.atan2(at.x, at.z) : Math.atan2(look.x, look.z);
    const turn = yaw - h.rotation.y;
    h.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;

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
    } else if (zip) {
      lean = 0.94;
    } else if (air) {
      lean = 0.52;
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
      lean = 0.19;
    } else if (hanging) {
      height = 0.63;
      lean = -0.53 - haul * 0.34;
    } else if (hook) {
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
    this.hair.rotation.x = -body.rotation.x * 0.68 - 0.145;
    this.hair.rotation.y = -body.rotation.y * 0.7;
    this.lamp.rotation.set(
      0.46 + run * 0.49 + wave * run * 0.123 - body.rotation.x,
      -0.14,
      0.32 + 0.1 * Math.sin(time * 5),
    );
    this.lamp.position.set(hanging ? 0.292 : 0.242, 0.081, hanging ? -0.266 : -0.213);
    this.weapon.blade.visible = !hook;
    const angle = hook ? Math.atan2(Math.hypot(at.x, at.z), at.y - 1.23) : 0;
    if (hook) {
      // Haul past the right hip so the butt clears the coat as the elbows fold.
      this.lance.position.set(
        -0.218 - haul * 0.044,
        0.437 + 0.13 * Math.cos(angle) - haul * 0.154,
        0.397 + body.rotation.x * 0.37 - haul * 0.16 + load * 0.07,
      );
      this.lance.rotation.set(angle, 0, -0.205, "XYZ");
    } else {
      this.lance.position.set(
        -0.492 + hit * 0.29,
        down ? 0.03 : wall ? 0.49 : air ? 0.39 : 0.119 + wave * run * 0.106 + hit * 0.39,
        down ? 0.47 : wall ? 0.283 : 0.246 + 0.076 * wave * run + 0.36 * hit,
      );
      this.lance.rotation.set(
        down ? 1.51 : wall ? 0.18 : 1.79 + 0.076 * run * wave + 0.31 * hit,
        -0.75 + hit * 1.67,
        0.045,
        "YXZ",
      );
    }

    for (const { side, leg, arm, skirt } of this.sides) {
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
      else if (hanging) {
        end.set(side * 0.267, -0.38 + side * 0.166, 0.67 + side * 0.08);
        pitch = -0.78;
      } else if (wall) end.set(side * 0.225, -0.54 + step * run * 0.26, 0.332);
      else if (zip || air) {
        end.set(side * 0.24, -0.56 + side * 0.183, -0.455 + side * 0.174);
        pitch = 0.82;
      } else if (planted || hit) {
        end.set(
          side * (0.245 + 0.065 * load),
          0.125 - height,
          side * (planted ? 0.37 + load * 0.1 : 0.45 * hit),
        );
        pitch = 0;
      }
      leg(start, end, bend.set(side * 0.29, 0, 1), pitch);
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
      if (hook)
        end
          .set(0, side > 0 ? 0.205 : -0.104, 0)
          .applyQuaternion(this.lance.quaternion)
          .add(this.lance.position);
      else if (side < 0) end.copy(this.lance.position);
      else if (wall) end.set(0.28, 0.808 + step * 0.18, 0.41);
      else if (down) end.set(0.46, -0.11, 0.78);
      else if (air) end.set(0.82, 0.354, 0.24);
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
      arm(start, end, bend.set(side * 0.8, -1, -0.63), this.lance.rotation.x);
      skirt.rotation.x = down
        ? 1.5
        : wall
          ? 0.15
          : 0.12 +
            run * (0.58 - step * 0.2) +
            load * 0.21 +
            (zip || air ? 0.69 : 0) +
            (hanging ? 0.08 : 0) +
            0.07 * Math.sin(time * 6 + side);
      skirt.rotation.z = side * (0.04 + run * 0.084 + 0.17 * hit);
    }
    this.airborne = air || zip;
  }
}
