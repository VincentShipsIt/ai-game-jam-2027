/** What the page shows and plays of the fight with the small monsters on the shore. */
import { Vector3 } from "three";
import type { Sound } from "./render/audio";
import type { View } from "./render/scene";
import type { Fighter } from "./sim/fighter";
import type { World } from "./sim/world";
import { forThumbs } from "./words";

const middle = new Vector3();
const giant = new Vector3();

export class Skirmish {
  private readonly done = { hit: 0, dodged: 0, answer: 0, heavy: 0, caught: 0 };

  constructor(
    private readonly world: World,
    private readonly view: View,
    private readonly sound: Sound,
  ) {}

  /** After every step of the rules. */
  hear(me: Fighter) {
    const { view, sound, done } = this;
    for (const e of this.world.pack.events) {
      if (e.who !== me.id) continue;
      switch (e.type) {
        case "warn":
          sound.warn(false);
          break;
        case "hit": {
          const feel = e.deep ? "deep" : "fair";
          view.splinter(e.at, e.move, e.weight, e.deep, e.felled);
          sound.blow(e.move, true, e.weight, feel);
          if (e.felled) sound.crack(0);
          done.hit++;
          if (e.move === "counter") done.answer++;
          if (e.move === "heavy") done.heavy++;
          break;
        }
        case "bowled":
          view.chips(e.at, e.felled ? 14 : 6);
          sound.strike(true);
          break;
        case "dodged":
          sound.evaded();
          done.dodged++;
          break;
        case "caught":
          sound.hook(false);
          done.caught++;
          break;
      }
    }
  }

  /**
   * One short line while a group fights the hunter, until each thing is known. `isIdle` when
   * `otherwise` only says to go on.
   */
  hint(me: Fighter, otherwise: string, isIdle = false) {
    const { pack } = this.world;
    if (!me.alive || !pack.fights(me)) return otherwise;
    const { done } = this;
    const group = pack.groups.find((g) => g.foe === me && g.left)!;
    const warns = group.members.some((m) => m.mood === "windup");
    const near = pack.nearest(me.pos, 40);
    const far = near ? Math.hypot(near.pos.x - me.pos.x, near.pos.z - me.pos.z) : 0;
    const words =
      me.moves.isClose && done.answer < 2
        ? "It missed! Left mouse to strike back"
        : warns && done.dodged < 2
          ? "It is about to rush. Space to dodge"
          : done.hit < 3
            ? "Left mouse to strike. They carry timber"
            : far > 9 && done.caught < 1
              ? "Right mouse pulls one to you"
              : done.heavy < 1 && done.hit >= 5
                ? "Hold left mouse to throw one into the others"
                : "";
    if (!words) return isIdle ? "" : otherwise;
    return document.body.classList.contains("touched") ? forThumbs(words) : words;
  }

  /** Where the camera looks while the computer plays: at the group it goes for. */
  watch(me: Fighter, out: Vector3) {
    const group = this.world.pack.groups.find((g) => g.hasCome && g.left);
    if (!group || me.onGiant) return out;
    middle.set(0, 0, 0);
    let sum = 0;
    let far = Number.POSITIVE_INFINITY;
    for (const m of group.members) {
      if (!m.alive) continue;
      const d = Math.hypot(m.pos.x - me.pos.x, m.pos.z - me.pos.z);
      far = Math.min(far, d);
      // The near ones and those about to rush count most.
      const w = (m.mood === "windup" || m.mood === "attack" ? 3 : 1) / (4 + d);
      middle.x += ((m.pos.x - me.pos.x) / (d || 1)) * w;
      middle.z += ((m.pos.z - me.pos.z) / (d || 1)) * w;
      sum += w;
    }
    if (far > 70) return out;
    middle.divideScalar(sum);
    // A little toward the giant keeps the view calm when they stand all around.
    giant.copy(this.world.giant.body).sub(me.pos).setY(0).normalize();
    const near = Math.min(1, Math.max(0, (20 - far) / 12));
    out.copy(middle).addScaledVector(giant, 0.35 * near);
    return out
      .normalize()
      .setY(-0.14 - 0.24 * near)
      .normalize();
  }
}
