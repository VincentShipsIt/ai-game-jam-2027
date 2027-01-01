import type { Colossus } from "./sim/colossus";
import type { Fighter } from "./sim/fighter";
import type { Friend } from "./sim/friend";
import type { Giant } from "./sim/giant";
import type { Hushbill } from "./sim/hushbill";
import type { Keelpicker } from "./sim/keelpicker";
import { LANDS } from "./sim/round";
import { T } from "./sim/tuning";

/** What to do against Breakpalm right now: fly in, cut, stick, and get away in time. */
export function bladeGuide(g: Giant, me: Fighter, near: boolean, learned: number) {
  const { slapIn } = g;
  const isStuck = me.state === "climb";
  if (me.state === "down") return "Another hunter takes your place";
  if (slapIn !== null && g.slapAt.distanceTo(me.pos) < T.hit.slap.radius)
    return "Its hand comes for you. Leap off with Space";
  if (g.mood === "stomp" && me.on && /thigh|shin|foot/.test(me.on.box.name) && g.clock < 1.6)
    return "It stomps with this leg. Leap off with Space";
  if (g.mood === "shake" && me.onGiant) return "Hold Shift to hang on, or leave by cable";
  if (me.state === "tether")
    return near ? "Hold left mouse to cut" : "Left mouse: fly in with the blades";
  if (isStuck && near && learned < 3)
    return "Hold left mouse to cut. The fourth blow is the heavy one";
  if (isStuck && !near) return "Climb to a plate, or hook one with right mouse";
  return "";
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

const and = (names: string[]) => names.join(", ").replace(/, ([^,]*)$/, " and $1");

/** What the screen says after the last land, about the hearts you took and those you left. */
export function farewell(spared: readonly number[]) {
  const asleep = LANDS.filter((_, map) => spared.includes(map));
  const taken = LANDS.filter((_, map) => !spared.includes(map));
  const parts: string[] = [];
  if (asleep.length)
    parts.push(
      `You spared ${and(asleep)}, and the land grows around ${asleep.length > 1 ? "them" : "it"}.`,
    );
  if (taken.length)
    parts.push(
      `You took the heart${taken.length > 1 ? "s" : ""} of ${and(taken)}, and new land was born.`,
    );
  return parts.join(" ");
}

/** What the screen says while a giant you spared is there. Null when it has nothing to add. */
export function friendGuide(friends: readonly Friend[], g: Hushbill, me: Fighter) {
  const friend = friends.find((f) => f.state === "coming" || f.state === "helping");
  if (!friend || g.reed.broken || me.state === "down" || g.mood === "shake") return null;
  const name = LANDS[friend.map];
  if (g.isPinned)
    return {
      goal: `${name} holds its bill down!`,
      hint:
        me.state === "tether" ? "Keep holding while it heaves" : "Hook a shutter while it heaves",
    };
  if (g.mood === "rest" && friend.map === 1)
    return {
      goal: `${name} took its legs away!`,
      hint:
        me.state === "tether"
          ? "Keep holding while it gasps"
          : "It is down. Hook the reed or a shutter",
    };
  // The bill goes for the friend's hand, so only those right under it have to move.
  const strikes = g.breath === "hush" || (g.mood === "stab" && g.clock < 0.5);
  if (friend.map === 0 && friend.state === "helping" && strikes) {
    if (Math.hypot(me.pos.x - g.aim.x, me.pos.z - g.aim.z) < T.hit.stab.ring) return null;
    return {
      goal: `It stabs at ${name}!`,
      hint: me.state === "tether" ? "Keep holding. It is not after you" : "Hook a shutter now",
    };
  }
  if (friend.state !== "coming" || g.low) return null;
  return {
    goal: `${name} heard you. You spared it, and it comes`,
    hint: breathGuide(g, me).hint,
  };
}
