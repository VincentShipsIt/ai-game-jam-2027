import { Vector3 } from "three";
import { Controls } from "./input";
import { Sound } from "./render/audio";
import { bestLook } from "./render/camera";
import { View } from "./render/scene";
import { createBot } from "./sim/bot";
import type { Input } from "./sim/fighter";
import { T } from "./sim/tuning";
import { eye, World } from "./sim/world";

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
/** `?bot` lets the computer play. Used for checks on other machines and for recordings. */
const watching = query.has("bot");
const seed = Number(query.get("seed")) || (Math.random() * 1e9) | 0;

const world = new World(seed);
const me = world.join()!;
const view = openView();
const controls = new Controls($("view"));
const sound = new Sound();
const bot = createBot();

let started = watching;
let time = 0;
let last = performance.now();
let behind = 0;
let freeze = 0;
let flash = 0;
let learned = 0;
let ended = false;
const look = new Vector3(0, 0, -1);
const from = new Vector3();
const shown = new Vector3(0, 0, -1);

/** Some computers have 3D switched off. Say so instead of showing a dead page. */
function openView() {
  try {
    return new View($<HTMLCanvasElement>("view"), world);
  } catch (error) {
    $("title").textContent = "No 3D here";
    $("lead").textContent =
      "This browser could not start 3D graphics. Turn on hardware acceleration in its settings, or try another browser.";
    $("play").hidden = true;
    throw error;
  }
}

const scale = (id: string, k: number) => {
  $(id).style.transform = `scaleX(${Math.min(1, Math.max(0, k))})`;
};

/** Point the throw at what the crosshair covers, even though the camera sits behind the player. */
function aimed(input: Input) {
  const aim = world.aimAt(view.camera.position, input.look, T.hook.range + 12);
  const target = aim
    ? aim.point
    : from.copy(view.camera.position).addScaledVector(input.look, T.hook.range);
  input.look = target.clone().sub(eye(me, new Vector3())).normalize();
  return input;
}

function react() {
  for (const e of world.events) {
    switch (e.type) {
      case "impact":
        sound.impact(view.kick(e.at, e.size));
        break;
      case "hook":
        if (me.hook) sound.hook(e.plate);
        break;
      case "miss":
        sound.throwing();
        break;
      case "rip":
        view.rip(e.plate);
        sound.rip();
        freeze = 0.09;
        learned = Math.max(learned, 2);
        break;
      case "snap":
        sound.snap();
        break;
      case "hurt":
        if (e.who === me.id) {
          flash = Math.min(0.8, 0.25 + e.damage / 90);
          sound.hurt();
        }
        break;
      case "strike":
        view.strike();
        sound.strike(e.hit);
        break;
      case "haul":
        if (e.who !== me.id) break;
        view.haul(e.at, e.caught);
        sound.haul(e.caught);
        if (e.caught) freeze = 0.05;
        break;
      case "roar":
        sound.roar();
        break;
      case "knees":
        sound.roar();
        break;
      case "call":
        sound.horn();
        break;
      case "won":
        end(
          "You are in",
          "The chest is open. Inside waits the country that lives in it. That part is being built next.",
        );
        break;
      case "lost":
        end(
          e.why === "town" ? "It reached the town" : "The company is gone",
          e.why === "town"
            ? "Break the plates on one leg first. It cannot walk on its knees."
            : "Nobody is left to take your place. Dodge through the rings on the ground.",
        );
        break;
    }
  }
}

function end(title: string, lead: string) {
  ended = true;
  setTimeout(() => {
    started = false;
    document.exitPointerLock?.();
    $("title").textContent = title;
    const minutes = Math.floor(world.time / 60);
    const seconds = Math.floor(world.time % 60);
    const torn = world.giant.plates.filter((p) => p.broken).length;
    $("lead").textContent = `${lead} ${torn} of 7 plates torn off in ${minutes} min ${seconds} s.`;
    $("play").textContent = "Hunt again";
    $("menu").hidden = false;
    $("hud").hidden = true;
  }, 2600);
}

function hud() {
  const g = world.giant;
  const plate = me.hook?.plate;
  const pulling = me.state === "tether" && plate;
  $("cable").hidden = !pulling;
  if (pulling) {
    $("cable-text").textContent =
      me.strain > 0.72
        ? "Too tight: move toward it or let go"
        : plate.kind === "chest" && !g.low && g.mood !== "shake"
          ? "It only gives when the giant kneels or shakes"
          : me.taut > 0 && me.taut < T.hook.catchTime
            ? "Now! Left mouse"
            : me.taut > 0
              ? "Its step is tearing it"
              : "Haul with left mouse";
    $("cable").className = me.taut > 0 && me.taut < T.hook.catchTime ? "now" : "";
    scale("tear", plate.tear / plate.toughness);
    scale("strain", me.strain);
  }
  const aim = world.aimAt(view.camera.position, controls.look(from), T.hook.range);
  $("cross").className = aim ? (aim.plate ? "plate" : "stone") : "";
  scale("health", me.health / 100);
  const standing = world.fighters.filter((f) => f.alive).length;
  $("company").textContent = `Company: ${standing + world.reserves}`;
  const far = Math.max(0, T.field.town - g.body.z);
  $("town-text").textContent = `Town: ${Math.round(far)} m away`;
  scale("distance", 1 - g.progress);
  $("call").className = world.callWait > 0 ? "wait" : "";
  $("call-text").textContent =
    world.callLeft > 0
      ? "They are pulling with you"
      : world.callWait > 0
        ? `Ready in ${Math.ceil(world.callWait)} s`
        : "Call the company";

  $("goal").textContent =
    g.mood === "shake"
      ? "It is shaking you off!"
      : g.chest.broken
        ? "The chest is open. Hook into the light"
        : g.low
          ? "It is down! Climb and hook the chest plate"
          : g.legsBroken > 0 || g.chest.tear > 30
            ? "Tear off the chest plate, or break the other leg"
            : "Break both plates on one leg";
  let hint = "";
  if (me.state === "down") hint = "Another fighter takes your place";
  else if (g.mood === "shake" && me.state === "climb") hint = "Hold Shift to hang on";
  else if (me.state === "climb" && g.low) hint = "Look at the chest plate, then hold right mouse";
  else if (learned === 0) {
    const d = Math.hypot(me.pos.x - g.body.x, me.pos.z - g.body.z);
    hint = d > 62 ? "Run with the company. W to move" : "Aim at a green plate and hold right mouse";
    if (me.state === "tether") learned = 1;
  } else if (learned === 1)
    hint =
      me.state === "tether"
        ? "Keep holding. Left mouse to haul, best just as its leg pulls away"
        : "Dodge through the white rings with Space";
  $("hint").textContent = hint;
}

/** `?manual` draws only when asked, for smooth recordings. */
let manual = query.has("manual");
let next = 0;

function frame(now: number) {
  if (!manual) next = requestAnimationFrame(frame);
  if (!manual) view.pace((now - last) / 1000);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const live = started && (watching || controls.active || ended);
  if (live) {
    if (freeze > 0) freeze -= dt;
    else behind += dt;
    while (behind >= T.step) {
      behind -= T.step;
      const input = watching ? bot(world, me) : aimed(controls.read(T.step));
      world.send(me.id, input);
      world.step();
      react();
    }
    time += dt;
  } else time += dt * 0.25;
  if (watching) {
    // The camera eases toward what the bot looks at.
    const goal = from;
    if (bestLook(me, goal)) goal.normalize();
    else if (me.onGiant) goal.set(0.95, 0.12, -0.8);
    else goal.copy(world.giant.torso.pos).sub(me.pos).normalize();
    goal.y = Math.min(goal.y, 0.34);
    shown.lerp(goal.normalize(), 1 - Math.exp(-2.5 * dt)).normalize();
    look.copy(shown);
  } else {
    const better = live && bestLook(me, from);
    if (better) controls.guide(better, dt);
    controls.look(look);
  }
  view.draw(world, me, look, dt, time);
  if (!$("hud").hidden) hud();
  flash = Math.max(0, flash - dt * 1.4);
  $("flash").style.opacity = String(flash);
  sound.strain(me.state === "tether" ? me.strain : 0);
}

$("play").onclick = () => {
  if (ended) {
    location.reload();
    return;
  }
  sound.start();
  started = true;
  controls.lock();
  $("menu").hidden = true;
  $("hud").hidden = false;
};
document.addEventListener("pointerlockchange", () => {
  if (controls.locked || ended || watching) return;
  $("title").textContent = "Paused";
  $("lead").textContent = "The mountain waits. For now.";
  $("play").textContent = "Continue";
  $("menu").hidden = false;
});
if (watching) {
  $("menu").hidden = true;
  $("hud").hidden = false;
}
/** Stop the picture, or let it run again. A slow computer cannot take a screenshot while it draws. */
const hold = (still: boolean) => {
  cancelAnimationFrame(next);
  manual = still;
  last = performance.now();
  if (!still) next = requestAnimationFrame(frame);
};
// Lets the automatic check read the state of the fight.
const skip = (seconds: number) => {
  for (let i = 0; i < seconds * 60 && world.outcome === "fighting"; i++) {
    world.send(me.id, bot(world, me));
    world.step();
    react();
  }
};
Object.assign(window, {
  hunt: { world, me, view, controls, skip, hold, draw: (ms: number) => frame(last + ms) },
});
next = requestAnimationFrame(frame);
