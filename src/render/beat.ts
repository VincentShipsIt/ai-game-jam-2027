import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Giant } from "../sim/giant";

const at = new Vector3();

/** Whoever is further from the blow than this has no part in it. */
const CLOSE = 45;
/** Seconds it lasts after the blow, until the fingers have let go. */
const HOLD = 0.6;

/** The hand on the wound, when the other one has made up its mind to strike that very place. */
function struckHand(g: Giant): Box | null {
  const { resting } = g;
  if (!resting || g.slapIn === null || !g.isSet || !g.hand.some((h) => g.strikes(h))) return null;
  const { half } = resting;
  resting.toLocal(g.slapAt, at);
  const isOnHand =
    Math.abs(at.x) < half.x + 2 && Math.abs(at.y) < half.y + 4 && Math.abs(at.z) < half.z + 2;
  return isOnHand ? resting : null;
}

/**
 * The moment the giant strikes its own hand off its wound: from when the hunter has left that hand
 * until its fingers have let go. Both hands belong in the picture then.
 */
export class Beat {
  private after = HOLD;
  private was = false;

  isOn(g: Giant, me: Fighter, dt: number) {
    const struck = struckHand(g);
    if (struck) {
      // Whoever still holds that hand leaps in a moment, and would drag a lens that is far out along.
      this.was = g.slapAt.distanceTo(me.pos) < CLOSE && me.on?.box !== struck;
      this.after = 0;
      return this.was;
    }
    this.after += dt;
    // Without a bare chest it hit whoever was still there: nothing to see.
    if (this.after > HOLD || g.bareFor <= 0) this.was = false;
    return this.was;
  }
}
