/** How the two fighters of the duel are drawn in each picture. Shared with measuring tools. */
import { Mesh, type Object3D, ShaderMaterial, Vector3 } from "three";
import type { Duel, DuelEvent } from "../sim/duel";
import type { BeastLook } from "./beast";
import type { HunterLook } from "./hunter";

export type Pair = { fighters: Duel["fighters"]; giant: { isDirect: boolean } };
export const pairOf = (duel: Duel): Pair => ({
  fighters: duel.fighters,
  giant: { isDirect: true },
});
const v = new Vector3();

export function hearPair(hunters: HunterLook, e: DuelEvent) {
  if (e.type === "left" || e.type === "hurt") hunters.leave();
  else if (e.type === "blow") hunters.hit(e.move, false);
  else if (e.type === "blocked") hunters.hit(e.move, true);
}

export function drawPair(
  hunters: HunterLook,
  beast: BeastLook,
  pair: Pair,
  duel: Duel,
  eye: Vector3,
  dt: number,
  time: number,
) {
  const { me, wounds } = duel;
  v.set(Math.sin(me.facing), 0, Math.cos(me.facing));
  hunters.guard = me.alive && (duel.isGuarding || duel.isParrying || duel.sinceParry < 0.3);
  hunters.flick = Math.max(0, 1 - Math.min(duel.sinceRaise, duel.sinceParry) / 0.25);
  hunters.reeling = duel.reply === "hit" ? wounds.strength : 0;
  hunters.isThrown = wounds.kind === "thrown";
  hunters.isAiling = wounds.isLow;
  hunters.duel = duel;
  hunters.draw(pair, me, v, eye, dt, time);
  beast.draw(
    duel.beast,
    dt,
    time,
    duel.gap,
    (duel.isGuarding && !duel.isParrying) || (duel.reply === "guard" && duel.reels > 0),
  );
}

/** Hides the trails of the blades, whichever hunter draws them. They are known by their band. */
export function hideTrails(root: Object3D) {
  root.traverse((o) => {
    if (
      o instanceof Mesh &&
      o.material instanceof ShaderMaterial &&
      o.geometry.getAttribute("fade") &&
      o.geometry.getAttribute("across")
    )
      o.visible = false;
  });
}
