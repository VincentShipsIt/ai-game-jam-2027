import type { Colossus } from "./sim/colossus";
import type { Fighter } from "./sim/fighter";
import type { Hushbill } from "./sim/hushbill";
import type { Keelpicker } from "./sim/keelpicker";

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

/** What the screen says during the second hunt. */
export function keelGuide(g: Keelpicker, me: Fighter) {
  const { lane } = g;
  const goal =
    g.mood === "shake"
      ? "It is shaking you off!"
      : g.hubPlate.broken
        ? "The hub is open. Hook into the light"
        : g.low
          ? "The wheel is down! Hook the plate over the hub"
          : g.mood === "eat"
            ? "It eats a pier and mends its armour"
            : lane
              ? "It rolls! Get off the lane"
              : "Tear two ringed plates off the wheel";
  let hint = "";
  if (me.state === "down") hint = "Another fighter takes your place";
  else if (lane)
    hint = lane.sure
      ? "It can no longer turn. Run to the side"
      : "It rolls where you stand. Lead it";
  else if (g.jammed) hint = "The cables jammed the wheel";
  else if (g.mood === "brace")
    hint =
      me.state !== "tether"
        ? "It digs in. Hook a plate at the front of the wheel"
        : "Keep holding while it heaves. The call brings cables to the other side";
  else if (g.mood === "walk" && !g.hubPlate.broken)
    hint = "Wait beside the wheel until it digs its claws in";
  return { goal, hint };
}

/** What the screen says during the hunt for the giant that breathes. */
export function breathGuide(g: Hushbill, me: Fighter) {
  const { breath } = g;
  const pulling = me.state === "tether";
  const goal =
    g.mood === "shake"
      ? "It is shaking you off!"
      : g.reed.broken
        ? "The reed is gone. Hook into the light"
        : g.low
          ? "It is out of breath! Hook the reed on its chest"
          : breath === "hush"
            ? "Silence. It stabs!"
            : "Tear two shutters off its sides";
  let hint = "";
  if (me.state === "down") hint = "Another fighter takes your place";
  else if (g.mood === "shake" && me.onGiant) hint = "Hold Shift to hang on";
  else if (g.low || g.reed.broken) hint = pulling ? "Keep holding while it gasps" : "";
  else if (breath === "hush")
    hint = pulling ? "Let go and get off the gold spot" : "Get off the gold spot";
  else if (breath === "in")
    hint = pulling ? "Keep holding. Haul with every gulp" : "Hold Shift to plant your lance";
  else if (breath === "whistle")
    hint = pulling
      ? "Hold on. It is about to breathe in"
      : "It whistles. Hook a shutter on its side";
  else if (breath === "out") hint = "Stay beside it until it whistles";
  return { goal, hint };
}
