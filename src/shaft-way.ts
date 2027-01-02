/** What the screen says in the salt shaft. */
import { Vector3 } from "three";
import { knows, type Lessons } from "./guide";
import type { Fighter } from "./sim/fighter";
import type { Inside } from "./sim/inside";
import { ROOM } from "./sim/shaft";
import type { ShaftFight } from "./sim/shaft-fight";
import { type Breed, type Guard, postOf } from "./sim/shaft-guards";
import { canWrench, feelOf } from "./sim/stages";
import type { Move } from "./sim/weapons";
import type { Step } from "./way";

export const NAMES: Record<Breed, string> = {
  spitter: "Spitter",
  leaper: "Leaper",
  flier: "Flier",
  shell: "Shell guard",
  crust: "Salt brute",
};

/** What the bar calls a guard, and why it is weak where it is. */
export function barText(g: Guard) {
  const name = NAMES[g.breed];
  if (g.stage === "loose") return `${name}: loose`;
  if (g.seam) return `${name}: seam open`;
  if (g.isOpen) return `${name}: open`;
  return g.stage === "cracked" ? `${name}: cracked` : name;
}

const eye = new Vector3();

/** The guard the pointer shows: the one you fight, else the next on the way up. */
export function nextGuard(fight: ShaftFight, me: Fighter): Guard | null {
  if (fight.herald) return fight.herald.guard;
  const recent = fight.recent(me);
  if (recent && recent.pos.distanceTo(me.pos) < 25) return recent;
  eye.copy(me.pos).setY(me.pos.y + 1.7);
  let best: Guard | null = null;
  let least = Infinity;
  for (const g of fight.guards) {
    if (!g.alive) continue;
    let s = g.pos.distanceTo(me.pos) * 0.5 + postOf(g) * 2;
    if (!fight.sees(eye, g.box)) s += 8;
    if (s < least) {
      least = s;
      best = g;
    }
  }
  return best;
}

const WARN: Record<Breed, string> = {
  spitter: "It aims at you. Space to leap aside",
  leaper: "It leaps at the mark. Space to get off it",
  flier: "It dives at you. Space to leap aside",
  shell: "It charges. Space to leap aside",
  crust: "It pounds the ground. Space to get clear",
};

/** What to follow an open seam with. */
const INTO: Partial<Record<Move, string>> = {
  heavy: "Hold left mouse, then let go",
  rise: "Space, then left mouse at once",
  dive: "Space, then hold left mouse to dive",
  pass: "Leap sideways, then left mouse",
};

function lesson(g: Guard, me: Fighter, done: Lessons) {
  const teach = (what: keyof Lessons, hint: string) => (knows(done, what) ? "" : hint);
  const at = new Vector3(me.pos.x, me.pos.y + 1, me.pos.z);
  if (canWrench(g))
    return (
      teach("wrench", "Loose! Right mouse, then Space: wrench it apart") ||
      teach("rise", "Loose. Space, then left mouse at once")
    );
  if (g.seam) {
    const best = (["heavy", "rise", "dive", "pass"] as Move[]).reduce((p, q) =>
      g.share(q, at) > g.share(p, at) ? q : p,
    );
    return teach("seam", `Seam open! ${INTO[best]}`);
  }
  switch (g.breed) {
    case "spitter":
      return teach("quick", "Thin shell. Three quick taps of left mouse");
    case "leaper":
      return g.stage === "cracked"
        ? teach("heavy", "Cracked. Hold left mouse, then let go")
        : teach("rise", "Soft belly. Space, then left mouse at once");
    case "flier":
      return g.stage === "cracked"
        ? teach("heavy", "Cracked. Hold left mouse, then let go")
        : teach("dive", "Soft above. Space, then hold left mouse to dive");
    case "shell":
      if (g.blocks(at, "quick")) return "Shell in front. Space, then left mouse: cut under";
      return teach("heavy", "Behind the shell. Hold left mouse, then let go");
    case "crust":
      return (
        teach("heavy", "Thick salt. Hold left mouse, then let go") ||
        teach("dive", "Space, then hold left mouse: rise and dive")
      );
  }
}

/** Goal, hint and pointers in the shaft. */
export function shaftStep(hall: Inside, me: Fighter, where: string, done: Lessons = {}): Step {
  const fight = hall.salt!;
  const bud = hall.buds[1];
  const left = fight.guards.filter((g) => g.alive).length;
  eye.copy(me.pos).setY(me.pos.y + 1.7);
  if (fight.isCarried(me) || hall.area === 0) {
    const next = hall.starts[hall.area + 1];
    return {
      where,
      goal: "Go on toward the heart",
      hint: "",
      marks: [{ at: next.clone().setY(next.y + 2), label: "This way" }],
    };
  }
  if (!left) {
    const far = eye.distanceTo(bud.box.pos) > me.rig.range - 6 || !fight.sees(eye, bud.box);
    const up = far ? wayUp(fight, me, bud.box.pos) : null;
    return {
      where,
      goal: up
        ? "The way is open. Climb to the gold light"
        : "The way is open. Hook the glowing bud",
      hint: me.hook
        ? ""
        : up
          ? "Look at the ledge and press right mouse"
          : "Look at it and press right mouse",
      marks: [{ at: (up ?? bud.box.pos).clone(), label: up ? "Up" : "Bud" }],
    };
  }
  const g = nextGuard(fight, me)!;
  const goal = `Beat the guards to open the way at the top: ${left} left`;
  const mark = {
    at: g.box.pos.clone().setY(g.box.pos.y + g.box.half.y + 1),
    label: fight.herald ? `Next: ${NAMES[g.breed]}` : NAMES[g.breed],
  };
  const marks = [mark];
  const { moves } = me;
  const say = (hint: string): Step => ({ where, goal, hint, marks });

  const under = me.state === "ground" ? fight.shaft.crustAt(me.pos.x, me.pos.z, me.pos.y) : null;
  if (under && under.giving > 0) return say("The salt breaks. Space to get off it!");
  const foe = fight.threat(me);
  if (
    foe &&
    foe.mood === "windup" &&
    (done.escape ?? 0) < 8 &&
    (me.state === "ground" || me.state === "climb")
  )
    return say(
      foe.doing === "shake"
        ? "It shakes you off. Space to leap clear"
        : foe.doing === "quake"
          ? "It leaps at the mark. Space to get off it"
          : foe.doing === "lob"
            ? "Salt falls on the mark. Space to get off it"
            : WARN[foe.breed],
    );
  if (moves.isClose)
    return say(knows(done, "counter") ? "" : "It missed! Left mouse to strike back");
  const held = fight.guardOf(me.hook?.box);
  if (held && me.hook?.isSet) return say("Space: kick off and wrench it apart");

  const look = g.box.pos.clone().sub(eye).normalize();
  const near = fight.inReach(me, look);
  if (near && moves.charge >= 1 && !knows(done, "heavy")) return say("Let go!");
  if (near && (me.state === "ground" || me.state === "climb")) return say(lesson(near, me, done));
  if (me.state === "zip") {
    const bites = held && feelOf(held.share("arrive", eye)) === "deep";
    return say(
      bites && !moves.isDrawn && !moves.isFetching && !knows(done, "arrive")
        ? "Left mouse to cut as you arrive"
        : "",
    );
  }
  if (me.state === "air" && !knows(done, "pass") && me.airTime > 0.4) {
    if (moves.act || (moves.isFleeing && foe)) return say("");
    const past = fight.sweepAt(me, look);
    if (past && feelOf(past.share("pass", eye)) === "deep")
      return say("Tap left mouse to sweep past it");
  }
  if (under && under.crack > 0.5) return say("Running cracks the salt. Hold Shift to walk softly");

  eye.copy(me.pos).setY(me.pos.y + 1.7);
  if (eye.distanceTo(g.box.pos) > me.rig.range - 6 || !fight.sees(eye, g.box)) {
    const up = wayUp(fight, me, g.box.pos);
    if (up)
      return {
        where,
        goal,
        hint: (done.stick ?? 0) >= 12 ? "" : "Look at the ledge and press right mouse",
        marks: [mark, { at: up, label: "Ledge" }],
      };
  }
  if (me.pos.y < ROOM.floor + 1 && fight.clock < 12)
    return say("Climb up. Look at a guard and press right mouse");
  if (g.yields(me.pos)) return say("Look at it and press right mouse to pull it down");
  // In the air between two blows there is no need to be told again.
  const flown = (done.stick ?? 0) >= 12;
  if (
    g.flies &&
    !knows(done, "pass") &&
    g.pos.distanceTo(me.pos) < 35 &&
    Math.floor(fight.clock / 6) % 2
  )
    return say("Look at it and press right mouse, or sweep past");
  if (flown || (me.state === "air" && (done.stick ?? 0) >= 3 && me.airTime < 1.5)) return say("");
  return say("Look at it and press right mouse to fly in");
}

/** A ledge in reach that brings you nearer to `target`. */
function wayUp(fight: ShaftFight, me: Fighter, target: Vector3) {
  const from = me.pos.clone().setY(me.pos.y + 1.7);
  let best: Vector3 | null = null;
  let least = from.distanceTo(target);
  for (const p of fight.shaft.places) {
    if (p.stuff === "floor" || p.stuff === "salt") continue;
    const s = p.parts[0];
    const at = from.clone().clamp(s.min, s.max);
    at.lerp(s.box.pos, 0.15).setY(p.top - 0.5);
    const dir = at.clone().sub(from);
    const d = dir.length();
    if (d < 6 || d > me.rig.range - 8) continue;
    const hit = fight.shaft.cast(from, dir.normalize(), d + 2);
    if (hit?.solid !== s) continue;
    const left = at.distanceTo(target);
    if (left < least) {
      least = left;
      best = from.clone().addScaledVector(dir, hit.t);
    }
  }
  return best;
}
