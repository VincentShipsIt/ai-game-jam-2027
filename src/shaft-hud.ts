/** Sound, sparks and the bar for the fight in the salt shaft. */
import type { Vector3 } from "three";
import type { Lessons } from "./guide";
import type { Sound } from "./render/audio";
import type { InsideView } from "./render/inside";
import { barText } from "./shaft-way";
import type { Fighter } from "./sim/fighter";
import type { Inside, InsideEvent } from "./sim/inside";
import { worn } from "./sim/stages";

const $ = (id: string) => document.getElementById(id)!;

export function reactShaft(
  e: InsideEvent,
  view: InsideView,
  sound: Sound,
  stop: (seconds: number) => void,
  learn: (what: keyof Lessons) => void,
) {
  switch (e.type) {
    case "hook":
      learn("stick");
      break;
    case "blow": {
      const { move, weight, feel } = e;
      sound.blow(move, true, weight, feel);
      view.blow(e.at, weight, feel);
      if (e.seam) learn("seam");
      if (move === "arrive") {
        view.arrive();
        stop(0.06);
        learn(move);
        break;
      }
      if (e.on === "armour") {
        stop(feel === "dull" ? 0.015 : 0.02 + 0.08 * weight * weight);
        if (feel !== "dull") learn(move);
      }
      break;
    }
    case "seam":
      view.chips(e.at, 14, 9, 0.14);
      sound.seam();
      break;
    case "whiff":
      if (e.move !== "pass") sound.blow(e.move, false, 0, "fair");
      break;
    case "wound":
      sound.wound();
      break;
    case "evaded":
      sound.evaded();
      learn("escape");
      break;
    case "flow":
      view.flow(e.part, e.speed);
      if (e.part !== "run") sound.throwing();
      break;
    case "worn":
      view.chips(e.guard.box.pos, 24, 10, 0.2);
      sound.crack(e.to === "loose" ? 2 : 1);
      break;
    case "shatter":
      view.chips(e.at, 60, 14, 0.35);
      view.rumble(0.6);
      sound.impact(0.8);
      if (e.crushed) stop(0.08);
      break;
  }
}

/** How far the guard in reach is, or the one cut last. */
export function shaftBar(hall: Inside, me: Fighter, look: Vector3) {
  const fight = hall.salt!;
  const g = fight.guardOf(me.hook?.box) ?? fight.inReach(me, look) ?? fight.recent(me);
  $("hint").classList.toggle("herald", !!fight.herald);
  const bar = $("cable");
  bar.hidden = !g?.alive;
  if (!g?.alive) return;
  const { charge } = me.moves;
  bar.className = `staged shaft ${g.stage}${charge >= 1 ? " now" : ""}${g.seam ? " seam" : ""}`;
  $("cable-text").textContent = barText(g);
  $("tear").style.transform = `scaleX(${worn(g)})`;
  $("strain").style.transform = `scaleX(${charge})`;
}
