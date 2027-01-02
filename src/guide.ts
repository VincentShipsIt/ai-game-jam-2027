import type { Colossus } from "./sim/colossus";
import type { Fighter } from "./sim/fighter";
import type { Friend } from "./sim/friend";
import type { Giant, Plate } from "./sim/giant";
import type { Hushbill } from "./sim/hushbill";
import type { Keelpicker } from "./sim/keelpicker";
import { LANDS } from "./sim/round";
import { bite, canWrench, feelOf, type Stage, stageOf } from "./sim/stages";
import { BEAT } from "./sim/sword";
import { T } from "./sim/tuning";
import type { Move } from "./sim/weapons";

/** How often each thing has been done. Its hint goes away once it is known. */
export type Lessons = Partial<
  Record<Move | "stick" | "escape" | "brace" | "seam" | "beat" | "fall", number>
>;
const KNOWN: Record<keyof Lessons, number> = {
  quick: 9,
  seam: 4,
  arrive: 3,
  heavy: 3,
  pass: 3,
  dive: 2,
  rise: 3,
  counter: 3,
  wrench: 2,
  stick: 3,
  escape: 4,
  brace: 2,
  beat: 4,
  fall: 2,
};
export const knows = (done: Lessons, what: keyof Lessons) => (done[what] ?? 0) >= KNOWN[what];

/** What the bar over a plate calls its state, and the move that suits it. */
export const STAGE_NAMES: Record<Stage, string> = {
  whole: "Whole armour",
  cracked: "Cracked",
  loose: "Loose",
  gone: "",
};

/** What to do against Breakpalm right now: the move that fits this moment, until it is known. */
export function fightGuide(g: Giant, me: Fighter, near: Plate | null, done: Lessons) {
  const teach = (what: keyof Lessons, hint: string) => (knows(done, what) ? "" : hint);
  const { moves } = me;
  if (me.state === "down") return "Another hunter takes your place";
  if (me.state === "climb" && g.threatens(me))
    return teach(
      "escape",
      g.slapIn === null
        ? "It stomps with this leg. Space to get off"
        : g.isSet
          ? "Now! Space to get off"
          : "Its hand comes. Wait for the white ring",
    );
  if (g.shaken !== null && me.state === "climb")
    return teach("brace", "Hold Shift to hang on, or leap off");
  if (moves.isClose)
    return teach(
      "counter",
      me.wield ? "It missed! Left mouse to wheel back in" : "It missed! Left mouse to strike back",
    );
  const held = me.hook?.plate;
  if (me.wield && held && me.hook!.flight <= 0 && canWrench(held) && me.state !== "zip")
    return teach(
      "wrench",
      near === held ? "Space: lever the plate off" : "Space: fly in and lever it off",
    );
  if (held && me.hook!.flight <= 0 && canWrench(held) && me.state !== "zip")
    return teach(
      "wrench",
      near === held
        ? "Space: kick off and wrench the plate away"
        : "Space: fly in and wrench it off",
    );
  if (held && feelOf(bite(held, "arrive", me.cutter.bite)) === "deep") {
    if (me.state === "tether" && !near) return teach("arrive", "Left mouse: fly in and cut");
    if (me.state === "zip" && !moves.isDrawn && !moves.isFetching)
      return teach("arrive", "Left mouse to cut as you arrive");
  }
  if (me.wield) return swordGuide(g, me, near, teach);
  if (moves.charge >= 1) return teach("heavy", "Let go!");
  if (me.state === "air" || me.state === "swing") {
    // Leapt clear of a blow that is still coming: the answer is to wait for it.
    if (moves.act || (moves.isFleeing && g.threatens(me))) return "";
    const isNear = g.plates.some(
      (p) => !p.broken && p.box.pos.distanceTo(me.pos) < me.cutter.pass.far,
    );
    if (!isNear) return "";
    const dive = teach("dive", "Hold left mouse to dive where you look");
    if (me.cut && stageOf(me.cut.plate) === "cracked" && me.vel.y < 0 && dive) return dive;
    return me.state === "air"
      ? teach("pass", "Tap left mouse to sweep past the plate")
      : me.vel.length() > me.cutter.pass.from
        ? teach("pass", "Tap left mouse as you swing past a plate")
        : "";
  }
  if (!near)
    return me.state === "climb"
      ? teach("stick", "Climb to a plate, or hook one with right mouse")
      : "";
  const stage = stageOf(near);
  if (near.seam && stage !== "loose") {
    const next =
      me.state !== "climb"
        ? "Hold left mouse, then let go"
        : stage === "cracked"
          ? "Space, then hold left mouse to dive"
          : "Leap sideways, then left mouse";
    return teach("seam", `Seam open! ${next}`);
  }
  if (stage === "whole")
    return teach(
      "quick",
      me.state === "climb"
        ? "Three quick taps of left mouse, then leap and cut"
        : "Three quick taps of left mouse, then a heavy blow",
    );
  if (stage === "cracked")
    return (
      teach("heavy", "Cracked. Hold left mouse, then let go") ||
      (me.state === "climb" ? teach("dive", "Space, then hold left mouse: rise and dive") : "")
    );
  if (stage === "loose") {
    const wrench = teach("wrench", "Loose! Right mouse, then Space: wrench");
    const rise = teach("rise", "Loose. Space, then left mouse at once");
    if (me.state !== "climb") return "";
    return (done.wrench ?? 0) > (done.rise ?? 0) ? rise || wrench : wrench || rise;
  }
  return "";
}

/** The same with the great sword: its beat, the top of its wind-up, and the fall from high up. */
function swordGuide(
  g: Giant,
  me: Fighter,
  near: Plate | null,
  teach: (what: keyof Lessons, hint: string) => string,
) {
  const sword = me.wield!;
  const { moves } = me;
  if (moves.charge > 0) return sword.isAtPeak ? teach("heavy", "Now! Let go of left mouse") : "";
  const mark = sword.foreseen;
  if (me.state === "air" || me.state === "swing") {
    if (moves.act || (moves.isFleeing && g.threatens(me))) return "";
    if (mark?.isGreat) return teach("fall", "Hold left mouse: fall on the marked plate");
    if (mark) return teach("dive", "Hold left mouse to drop on the marked plate");
    return "";
  }
  if (!near) {
    if (me.state !== "climb") return "";
    const fall = mark && teach("fall", "High up! Hold left mouse to fall on the marked plate");
    return fall || teach("stick", "Climb to a plate, or hook one with right mouse");
  }
  if (stageOf(near) === "loose")
    return me.state === "climb"
      ? teach("wrench", "Loose! Right mouse, then Space: lever it off") ||
          teach("rise", "Loose. Space, then left mouse at once to heave it up")
      : "";
  if (sword.swing > 0.95)
    return (
      teach("heavy", "The blade swings! Hold left mouse, let go at the top") ||
      (me.state === "climb" ? teach("dive", "Or Space, then hold left mouse to fall") : "") ||
      teach("fall", "Hook somewhere high above, then hold left mouse to fall")
    );
  if (sword.untilBeat < 1 && sword.untilBeat > -BEAT.late)
    return teach("beat", sword.isOnBeat ? "Now! Left mouse" : "Wait for the blade to come round");
  return teach("quick", "Left mouse for a heavy swing, again as the blade comes round");
}

/** The moment to press or let go with the sword: on its beat, at the top, or over a great fall. */
export function swordCue(me: Fighter) {
  const s = me.wield;
  if (!s) return false;
  if (me.moves.charge > 0) return s.isAtPeak;
  return (s.isOnBeat && s.swing < 0.95) || !!s.foreseen?.isGreat;
}

/** What the screen says on foot about a giant that hunts by sound. Empty when nothing is urgent. */
export function hearing(g: Colossus, me: Fighter, knowsQuiet: boolean) {
  if (!g.listens || me.state !== "ground") return "";
  if (g.mood === "slam" && g.clock > 2 && g.clock < 4.6) return "Its hand is down. Run up it";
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
