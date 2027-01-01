import type { Fighter } from "./sim/fighter";
import type { Hauler } from "./sim/hauler";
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

/** What the screen says during the last hunt. */
export function haulerGuide(g: Hauler, me: Fighter) {
  const bare = [0, 1].some((i) => g.bands[i].broken && !g.limp(i));
  const arm = me.on ? g.hand.indexOf(me.on.box) : -1;
  const riding = arm >= 0 && g.bands[arm].broken && !g.limp(arm);
  const goal =
    g.mood === "shake"
      ? "It is shaking you off!"
      : g.hatch.broken
        ? "The gate is open. Hook into the light"
        : riding
          ? "Ride the fist up and hook the armour on its shoulder"
          : g.gives && g.crippled > 0
            ? "The gate gives! Hook it and hold"
            : bare
              ? "Run up the bare hand"
              : g.crippled > 0
                ? "Hook the gate when it rears up, or break the other arm"
                : "Break the band on one wrist";
  const pulling = me.state === "tether";
  const plate = me.hook?.plate;
  let hint = "";
  if (me.state === "down") hint = "Another fighter takes your place";
  else if (pulling && me.hook?.anchored)
    hint = "Hold on, and hold Shift. Its own blow tears the armour off";
  else if (pulling && plate?.kind === "wrist")
    hint = "Keep holding. The band tears as the hand lifts";
  else if (pulling && plate === g.hatch) hint = "Hold while it rises. Let go before it drops";
  else if (riding)
    hint =
      g.mood === "hammer" && g.hands[arm].y > 60
        ? "Now! Right mouse on its shoulder"
        : "Hold Shift to stay on when the hand comes down";
  else if (g.hatch.broken) hint = "Hold right mouse on the glowing chest";
  else if (!bare && g.crippled === 0) hint = "Hook the green band above its hand";
  return { goal, hint };
}
