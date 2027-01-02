import { Group, type Object3D, type Scene, Vector3 } from "three";
import type { Fighter } from "../../../sim/fighter";
import { MAX_PART, newGear, type Rig, rig } from "../../../sim/gear";
import type { Cable } from "../../cable";
import { glow } from "../../shapes";
import { knives } from "../arms/knives";
import { winch } from "../arms/winch";
import { halo } from "../coast";
import { sheath } from "../held";
import { noOutline } from "../outfit";
import { paint } from "../sculpt";
import { Arc, Slash } from "../slash";
import { along, strokeOf, takesPart } from "../strokes";
import { reflect } from "../tide";
import { HIT_HOLD, smooth } from "./motion";

// The fighter exposes the effects of upgrades. Read the corresponding levels
// from the rules so changes to their prices or effects need no renderer edits.
function levels(worn: Rig) {
  const gear = newGear();
  const levels = { winch: 0, cable: 0, reel: 0 };
  for (let i = 1; i <= MAX_PART; i++) {
    gear.hook = { barbs: i, cable: i, reel: i };
    const values = rig(gear);
    if (worn.haul === values.haul) levels.winch = i;
    if (worn.strain === values.strain) levels.cable = i;
    if (worn.range === values.range) levels.reel = i;
  }
  return levels;
}
const tip = new Vector3(),
  root = new Vector3(),
  direction = new Vector3();
export class Gear {
  private readonly equipment = noOutline(paint().clone());
  private worn: Rig;
  reel: ReturnType<typeof winch>;
  private readonly blades;
  private swing = "";
  private readonly arcs = new Group();
  private readonly flare = halo(glow(), 1, "#ffb347");
  constructor(
    scene: Scene,
    body: Object3D,
    private belt: Object3D,
    grips: Object3D[],
    me: Fighter,
    readonly sheathed: boolean,
  ) {
    body.add(this.arcs);
    this.arcs.position.y = 0.95;
    const equipment = this.equipment;
    // A sliver of reflected sky keeps the narrow silver bevel visible against stone.
    const steel = equipment.clone();
    steel.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
    outgoingLight+=diffuseColor.rgb*vec3(.19,.28,.34)*smoothstep(.12,.48,diffuseColor.b);
    #include <opaque_fragment>`,
      );
    };
    this.worn = me.rig;
    this.reel = winch(levels(this.worn), equipment);
    belt.add(this.reel.root);
    const pair = knives(0, steel);
    this.blades = [pair.right, pair.left].map((blade, i) => {
      if (sheathed) {
        blade.root.add(sheath(equipment, blade.mesh));
        blade.root.position.set(i ? 0.28 : -0.28, -0.05, 0.44);
        blade.root.rotation.set(-2.04, 0, i ? 0.1 : -0.1);
        belt.add(blade.root);
      } else grips[i].add(blade.root);
      return { blade, arc: new Arc(this.arcs), slash: new Slash(scene) };
    });
    this.flare.visible = false;
    scene.add(this.flare);
  }
  get length() {
    return this.blades[0].blade.tip.position.y;
  }
  tip(out: Vector3) {
    return this.blades[0].blade.tip.getWorldPosition(out);
  }
  guide(me: Fighter, cable: Cable) {
    if (me.rig !== this.worn) {
      const changed =
        me.rig.haul !== this.worn.haul ||
        me.rig.strain !== this.worn.strain ||
        me.rig.range !== this.worn.range;
      this.worn = me.rig;
      if (changed) {
        this.reel.root.removeFromParent();
        this.reel = winch(levels(me.rig), this.equipment);
        reflect(this.reel.root);
        this.belt.add(this.reel.root);
      }
    }
    const { reel } = this;
    const line = cable.isOut ? direction.copy(cable.anchor) : null;
    reel.hook.visible = !line;
    if (line) reel.root.worldToLocal(line);
    // Keep the fairlead over the left mounting plate, even on a cross-body cast.
    reel.setGuide(1.39 + (line ? 0.28 * line.normalize().z : 0));
  }
  draw(
    me: Fighter,
    cable: Cable,
    dt: number,
    time: number,
    reduced: boolean,
    arrival: number,
    cut: ReturnType<typeof cutPose>,
    duel: boolean,
  ) {
    this.guide(me, cable);
    const { reel } = this;
    const { moves } = me;
    const { act, charge } = moves;
    reel.drum.rotation.z += Math.max(-45, Math.min(45, cable.line.reel)) * dt * 0.6;
    cable.draw(me, reel.ring.getWorldPosition(root), dt, time, reduced);

    const stroke = cut.stroke;
    const key = cut.arcing ? String(act?.id ?? "arrival") : "";
    const cutting = act
      ? act.isCarried || Math.abs(act.age - act.lands) < 0.11
      : moves.isOut || moves.isDrawn || arrival < 0.15 || me.strike > 0;
    this.flare.visible = !duel && charge > 0 && !this.sheathed;
    for (const [i, { blade, slash, arc }] of this.blades.entries()) {
      if (this.sheathed) break;
      const active = takesPart(stroke, i, 2);
      slash.behindHunter(duel);
      if (duel) {
        // Sample only the last few centimetres of the real cutting edge.
        // Never join the previous swing to the new wind-up.
        arc.clear();
        if (key !== this.swing) slash.clear();
        blade.tip.getWorldPosition(tip);
        blade.edgeFrom.getWorldPosition(root).lerp(tip, 0.94);
        const trace = active && !reduced && !!act && cutting && cut.arcing;
        slash.draw(tip, root, trace ? 0.78 : 0, dt, 1.25);
        continue;
      }
      if (key && key !== this.swing && active && !reduced) {
        const span = this.length * stroke.wide;
        arc.lay((t, end, start) => {
          sweep(cut, i ? 1 : -1, t, root, direction);
          direction.z = direction.z * 0.35 - 0.17;
          direction.normalize();
          end.copy(root).addScaledVector(direction, span);
          start
            .copy(end)
            .addScaledVector(direction, -span * 0.275 * Math.sin(Math.PI * (0.08 + 0.84 * t)));
        }, stroke.tint);
      }
      arc.draw(key && active ? cut.progress : 1, dt);
      blade.tip.getWorldPosition(tip);
      blade.edgeFrom.getWorldPosition(root);
      slash.tint(stroke.tint);
      if (cutting && !key) {
        const scale = act?.isCarried ? 1.3 : stroke.wide * 0.8;
        tip.lerpVectors(root, tip, scale);
      }
      if (cutting && (!key || reduced)) root.lerp(tip, 0.5);
      slash.draw(tip, root, cutting && active && (!key || reduced) ? (reduced ? 0.35 : 1) : 0, dt);
      if (!i && this.flare.visible) {
        this.flare.position.lerpVectors(root, tip, 0.45);
        this.flare.scale.setScalar(0.4 + charge * 1.1);
        this.flare.material.opacity = 0.25 + charge * 0.45;
      }
    }
    this.swing = key;
  }
}

// Drive both the wrists and the interpolated trail from the game's stroke keys.
export function cutPose(me: Fighter, arrival: number, impact: number) {
  const { act, charge, isDrawn } = me.moves;
  const move = act?.move ?? (charge ? "heavy" : arrival < 0.24 || isDrawn ? "arrive" : "pass");
  const stroke = strokeOf(move, act?.index ?? 0, me.cutter.chain.length);
  const arcing =
    !act?.isCarried &&
    (move === "quick" ||
      move === "counter" ||
      move === "arrive" ||
      move === "heavy" ||
      move === "dive") &&
    !charge &&
    !isDrawn;
  const span = move === "quick" ? 0.13 : 0.16;
  // Both arm IK targets and the blade arc stay at 0.5 for the hold.
  // Recovery uses presentation time, even on repeated simulation steps.
  const progress = Number.isFinite(impact)
    ? 0.5 + 0.5 * smooth((impact - HIT_HOLD) / 0.14)
    : arcing
      ? Math.max(0, Math.min(1, 0.5 + (act ? act.age - act.lands : arrival - 0.07) / span))
      : 0;
  return { stroke, progress, arcing, move };
}
export function sweep(
  cut: ReturnType<typeof cutPose>,
  side: number,
  t: number,
  hand: Vector3,
  to: Vector3,
) {
  along(cut.stroke, side, t, hand, to);
  // Keep the edge in the plane of the armour as it crosses the body.
  hand.z = Math.min(0.29, hand.z);
  hand.x *= 1.13;
  if (cut.move === "counter") {
    // Fold down across the plate. The knife on the off side finishes low,
    // leaving a diagonal silhouette rather than a pair of straight wings.
    const lead = side < 0;
    const wind = smooth(t * 2),
      fold = smooth(t * 2 - 1);
    hand.set(
      side * (0.55 - 0.24 * wind - 0.1 * fold),
      0.62 - 0.39 * wind - 0.14 * fold + (lead ? 0.1 : -0.09),
      0.12 + 0.17 * wind - 0.14 * fold,
    );
    const angle = (lead ? 1.27 : 0.89) - (lead ? 1.66 : 1.75) * wind - 1.08 * fold;
    to.set(side * Math.cos(angle), Math.sin(angle), 0.18);
  }
  to.z = Math.min(0.23, to.z);
  to.normalize();
}
