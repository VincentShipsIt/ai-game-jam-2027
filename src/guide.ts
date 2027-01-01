import type { Colossus } from "./sim/colossus";
import type { Fighter } from "./sim/fighter";
import type { Serpent } from "./sim/serpent";

/** What the screen says during the second hunt. `learned` counts plates torn off so far. */
export function serpentGuide(g: Serpent, me: Fighter, learned: number) {
  const goal =
    g.mood === "shake"
      ? "It is shaking you off!"
      : g.chest.broken
        ? "The collar is off. Hook into the light"
        : g.stuck && g.crippled > 0
          ? "Its head is stuck! Hook the collar on its neck"
          : g.crippled > 0
            ? "Let it bite at you, or break another coil"
            : "Break both bands on one coil";
  const pulling = me.state === "tether";
  const collar = me.hook?.plate === g.chest;
  let hint = "";
  if (me.state === "down") hint = "Another fighter takes your place";
  else if (g.mood === "shake" && me.state === "climb") hint = "Hold Shift to hang on";
  else if (pulling && collar) hint = "Hold on while it pulls its head free";
  else if (pulling && learned < 2) hint = "Keep holding. The band tears as the coil rises";
  else if (g.chest.broken) hint = "Hold right mouse on the glowing neck";
  else if (learned < 2)
    hint =
      Math.abs(me.pos.x - g.body.x) > 60 || me.pos.z > g.body.z + 20
        ? "Run along its side to one of the three coils"
        : "Hook a green band while the coil lies low";
  else if (g.crippled > 0 && !g.stuck) hint = "Stand in front of its head and dodge the bite";
  return { goal, hint };
}

/** What the screen says about a giant that hunts by sound. Empty when nothing is urgent. */
export function hearing(g: Colossus, me: Fighter, knowsQuiet: boolean) {
  if (!g.listens) return "";
  if (me.state === "climb" && me.on && g.ramp(me.on.box) && g.mood !== "shake")
    return "Stay on. When the hand rises, hold right mouse on the shoulder plate";
  if (me.state !== "ground") return "";
  if (g.mood === "slam" && g.clock > 2 && g.clock < 4.6)
    return "Its hand is down. Run up it and hook the shoulder";
  if (g.heard.who !== me.id || g.heard.loud < 0.3) return "";
  if (g.heard.call) return "It heard the horn. Its hand comes down where you blew it";
  return knowsQuiet ? "" : "It is blind, but it hears you run. Hold Shift to walk quietly";
}
