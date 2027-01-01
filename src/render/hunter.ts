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
  BLADE,
  coat,
  extremity,
  ghost,
  head,
  hookBlade,
  lantern,
  limb,
  noOutline,
  oilskin,
  tail,
  winch,
} from "./look/outfit";
import { Sculpt } from "./look/sculpt";
import { Slash } from "./look/slash";
import { reflect } from "./look/tide";
import { glow, UP } from "./shapes";

const o = new Object3D();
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
  private readonly coats: InstancedMesh;
  private readonly lanterns: Points;
  private readonly hero = new Group();
  private readonly torso = new Group();
  private readonly material = oilskin();
  private readonly belt = winch(this.material);
  /** One blade in each hand: left, right. `at` and `to` are where the pose wants it. */
  private readonly tools = [-1, 1].map(() => ({
    group: new Group(),
    at: new Vector3(0, 0.1, 0.2),
    to: new Vector3(0, -0.4, -0.9),
    slash: null as Slash | null,
  }));
  /** The blow you see: which one of the chain, and where in it. */
  private blow = { swing: 0, age: 9, lands: 0.07, time: 0.24, isHeavy: false };
  private lastStrike = 0;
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
    this.belt.belt.position.y = 0.02;
    this.torso.add(this.belt.belt);
    for (const tool of this.tools) {
      tool.group.add(hookBlade(this.material));
      tool.slash = new Slash(scene);
      this.hero.add(tool.group);
    }
    for (const { skirt } of this.sides) this.hero.add(skirt);
    this.hero.add(this.torso);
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

  /** The point of the blade in the right hand. */
  tip(out: Vector3) {
    return this.tools[1].group.localToWorld(out.set(0, BLADE, 0));
  }

  lampPosition(out: Vector3) {
    this.lamp.localToWorld(out.set(0, -0.208, 0));
  }

  strike() {
    this.swing = 1;
  }
  /** The rules started a blow. Inside a giant they only count the seconds, so count along here. */
  private follow(me: Fighter, dt: number) {
    const { blow } = this;
    blow.age += dt;
    const isNew = me.strike > this.lastStrike + 0.01;
    this.lastStrike = me.strike;
    if (!isNew) return;
    const { chain } = me.cutter;
    const isCounted = me.landsIn > 0;
    blow.time = me.strike + dt;
    blow.isHeavy = isCounted ? !!chain[me.chain % chain.length].heavy : me.strike > 0.45;
    blow.lands = isCounted ? me.landsIn + dt : 0.04;
    blow.swing = isCounted ? me.chain % chain.length : blow.isHeavy ? 3 : blow.swing === 0 ? 1 : 0;
    blow.age = dt;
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
    this.cable.draw(me, this.belt.drum, dt, time, reduced);
    this.belt.drum.rotation.x += me.reel * dt * 0.6;
    const isCutting =
      this.blow.age > this.blow.lands * 0.6 && this.blow.age < this.blow.lands + 0.13;
    for (const [i, { group, slash }] of this.tools.entries()) {
      const mine = this.blow.swing > 1 || this.blow.swing === 1 - i;
      const shine = (isCutting && mine ? 1 : 0) + (me.isOut ? 0.55 * edge.value : 0);
      slash?.draw(
        group.localToWorld(at.set(0, BLADE, 0.2)),
        group.localToWorld(end.set(0, BLADE * 0.45, 0)),
        shine,
        dt,
      );
    }
    this.lamp.getWorldPosition(at);
    this.cable.trail(at, reduced ? 0 : edge.value, dt);
  }

  /** Where the hands and the blades go. Everything is seen from the hunter: +z is ahead, +x the right. */
  private pose(
    me: Fighter,
    p: {
      flying: boolean;
      riding: boolean;
      hanging: boolean;
      wall: boolean;
      down: boolean;
      tuck: number;
      run: number;
      wave: number;
      time: number;
    },
  ) {
    const { blow } = this;
    const isStriking = blow.age < blow.time;
    for (const [i, tool] of this.tools.entries()) {
      const side = i ? 1 : -1;
      const { at: hand, to } = tool;
      let quick = 0.3;
      if (p.down) {
        normal.set(side * 0.46, -0.11, 0.78);
        bend.set(side * 0.3, 0, 1);
      } else if (me.isOut) {
        // Spread like wings, edges first.
        normal.set(side * 0.72, 0.42, 0.24);
        bend.set(side * 0.86, 0.1, 0.5);
      } else if (p.flying || p.hanging) {
        normal.set(side * 0.62, 0.3 - 0.3 * p.tuck, -0.08 + 0.3 * p.tuck);
        bend.set(side * 0.5, -0.25, -0.85);
      } else if (p.wall) {
        // One blade holds on in the stone, the other is free.
        normal.set(side * 0.34, side < 0 ? 0.84 : 0.34, 0.4);
        bend.set(side * 0.12, side < 0 ? 0.55 : 0.2, 0.85);
      } else {
        normal.set(side * 0.42, 0.06 + 0.06 * p.run, 0.1 + 0.3 * p.wave * -side * p.run);
        bend.set(side * 0.3, -0.35 + 0.1 * p.run, -0.9);
      }
      // Wind-up, cut and follow-through. The right hand begins, then the left, then both.
      const mine = blow.swing > 1 || blow.swing === 1 - i;
      if (isStriking && mine) {
        const back = Math.min(1, blow.age / blow.lands);
        const cut = Math.min(1, Math.max(0, (blow.age - blow.lands * 0.65) / 0.1));
        const over = Math.max(0, (blow.age - blow.lands - 0.14) / (blow.time - blow.lands - 0.14));
        if (blow.isHeavy) {
          start.set(side * 0.24, 1.02, -0.06).lerp(end.set(side * 0.13, -0.08, 0.6), cut);
          toward.set(side * 0.1, 0.7, -0.75).lerp(end.set(0, -0.55, 0.85), cut);
        } else if (blow.swing === 2) {
          start.set(side * -0.1, 0.45, 0.5).lerp(end.set(side * 0.66, 0.4, 0.2), cut);
          toward.set(side * -0.9, 0.1, 0.5).lerp(end.set(side * 0.95, 0.1, 0.1), cut);
        } else {
          start.set(side * 0.58, 0.78, -0.08).lerp(end.set(side * -0.22, 0.08, 0.55), cut);
          toward.set(side * 0.55, 0.8, -0.4).lerp(end.set(side * -0.9, -0.25, 0.45), cut);
          // Halfway the blade points straight ahead.
          toward.z += 1.1 * Math.sin(Math.PI * cut);
        }
        const hold = back * (1 - over * over);
        normal.lerp(start, hold);
        bend.lerp(toward, hold);
        quick = 0.85;
      }
      hand.lerp(normal, quick);
      to.lerp(bend, quick);
      if (to.lengthSq() < 0.01) to.set(0, 0, 1);
      tool.group.quaternion.setFromUnitVectors(UP, delta.copy(to).normalize());
    }
  }

  private drawHero(
    me: Fighter,
    look: Vector3,
    dt: number,
    time: number,
    onBell: boolean,
    reduced: boolean,
  ) {
    this.follow(me, dt);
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
    if (hook) at.sub(me.pos).y -= 1.3;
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
    this.pose(me, { flying, riding, hanging, wall: !!wall, down, tuck, run, wave, time });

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
      const tool = this.tools[side < 0 ? 0 : 1];
      end.copy(tool.at);
      delta.copy(end).sub(start).clampLength(0, 0.625).add(start);
      hand.copy(delta);
      tool.group.position.copy(hand);
      arm(start, hand, bend.set(side * 0.8, -1, -0.63), 0);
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
