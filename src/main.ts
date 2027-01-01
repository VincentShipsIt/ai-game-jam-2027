import { Vector3 } from "three";
import { Controls } from "./input";
import { Sound } from "./render/audio";
import { bestLook } from "./render/camera";
import { InsideView } from "./render/inside";
import { View } from "./render/scene";
import { createBot } from "./sim/bot";
import type { Fighter, Input } from "./sim/fighter";
import { HEART, Inside } from "./sim/inside";
import { createInsideBot } from "./sim/inside-bot";
import { DYES, type Ending, perks } from "./sim/town";
import { T } from "./sim/tuning";
import { eye, World } from "./sim/world";
import { goodsText } from "./town/goods";
import { openTown } from "./town/store";

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
/** `?bot` lets the computer play. Used for checks on other machines and for recordings. */
const watching = query.has("bot");
const seed = Number(query.get("seed")) || (Math.random() * 1e9) | 0;

const town = openTown();
const world = new World(seed);
const outside = world.join()!;
/** The hunter you control now. Going inside gives you a fresh one. */
let me: Fighter = outside;
let hall: Inside | null = null;
let hallView: InsideView | null = null;
const view = openView();
const controls = new Controls($("view"));
const sound = new Sound();
const bot = createBot();
const insideBot = createInsideBot(query.get("bot") === "spare" ? "spare" : "take");

let started = watching;
/** False only until the first hunt starts. The menu then shows the town instead of the battle. */
let begun = watching;
let time = 0;
let last = performance.now();
let behind = 0;
let freeze = 0;
let flash = 0;
/** Golden light that fills the screen when you pass through the wound. */
let light = 0;
let learned = 0;
let ended = false;
/** The town is looked at once a second, so a building finished during the hunt appears in it. */
let nextVisit = 0;
let dyed = "";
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

/** Brings the town into the hunt: its buildings, what they give, and the coat of your hunter. */
function visitTown(now: number) {
  if (now < nextVisit) return;
  nextVisit = now + 1000;
  const state = town.read();
  view.town.sync(state);
  // A hunt played by the computer is the same for everyone.
  if (!watching) world.supply(perks(state));
  const dye = state.hunter && DYES[state.hunter.dye];
  if (!dye || dye === dyed) return;
  dyed = dye;
  view.dye(dye);
}

const scale = (id: string, k: number) => {
  $(id).style.transform = `scaleX(${Math.min(1, Math.max(0, k))})`;
};

/** Point the throw at what the crosshair covers, even though the camera sits behind the player. */
function aimed(input: Input) {
  const camera = (hallView ?? view).camera;
  const aim = (hall ?? world).aimAt(camera.position, input.look, T.hook.range + 12);
  const target = aim
    ? aim.point
    : from.copy(camera.position).addScaledVector(input.look, T.hook.range);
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
        sound.rip();
        enter();
        break;
      case "lost":
        end(
          e.why === "town" ? "It reached the town" : "The company is gone",
          e.why === "town"
            ? "Break the plates on one leg first. It cannot walk on its knees."
            : "Nobody is left to take your place. Dodge through the rings on the ground.",
          "lost",
        );
        break;
    }
  }
}

/** Through the wound: the battle outside stops and the country inside begins. */
function enter() {
  const standing = world.fighters.filter((f) => f.alive).length;
  hall = new Inside(seed, 1, Math.max(1, standing + world.reserves));
  hallView = new InsideView(view.renderer, view.quality, hall);
  me = hall.fighters[0];
  controls.yaw = Math.PI;
  controls.pitch = -0.1;
  shown.set(0, 0, -1);
  light = 1;
  sound.inside();
  $("town").hidden = true;
  $("call").hidden = true;
}

function reactInside(hall: Inside, view: InsideView) {
  for (const e of hall.events) {
    if ("who" in e && e.who !== me.id) continue;
    switch (e.type) {
      case "strike":
        view.strike(e.at, e.hit, e.heavy);
        sound.strike(e.hit);
        if (e.hit) freeze = e.heavy ? 0.07 : 0.03;
        break;
      case "haul":
        view.haul(e.at, e.caught);
        sound.haul(e.caught);
        if (e.caught) freeze = 0.05;
        break;
      case "hook":
        sound.hook(e.plate);
        break;
      case "miss":
        sound.throwing();
        break;
      case "warn":
        sound.warn(e.spirit.kind === "guardian");
        break;
      case "gone":
        view.burst(e.at, 26);
        sound.gone();
        break;
      case "rip":
        view.burst(e.at, 34);
        view.rumble(0.8);
        sound.rip();
        freeze = 0.1;
        break;
      case "snap":
        sound.snap();
        break;
      case "hurt":
        flash = Math.min(0.8, 0.3 + e.damage / 70);
        sound.hurt();
        break;
      case "bloom":
        sound.bloom();
        break;
      case "groan":
        sound.roar();
        view.rumble(0.45);
        break;
      case "sway":
        view.rumble(0.6);
        break;
      case "land":
        view.land(e.at);
        sound.impact(0.7);
        break;
      case "kneel":
        sound.bloom();
        break;
      case "cut":
        sound.haul(true);
        sound.roar();
        light = 0.35;
        view.rumble(0.8);
        break;
      case "end":
        light = 0.8;
        if (e.choice === "take") {
          sound.rip();
          end(
            "The heart is yours",
            "The mountain lies down where it stood. Nobody lives inside it now.",
            "take",
          );
        } else {
          sound.bloom();
          end(
            "You let it live",
            "You leave its country as you found it. Behind you, the mountain turns back to the sea.",
            "spare",
          );
        }
        break;
      case "lost":
        end("The company is gone", "Nobody is left to follow you in.", "lost");
        break;
    }
  }
}

function hudInside(hall: Inside, view: InsideView) {
  const plate = me.hook?.plate;
  const pulling = me.state === "tether" && plate;
  $("cable").hidden = !pulling;
  if (pulling) cable(plate.tear / plate.toughness, "Its dance is tearing it");
  const aim = hall.aimAt(view.camera.position, controls.look(from), T.hook.range);
  const gold = aim && (aim.plate || aim.box.name === "bud");
  $("cross").className = aim ? (gold ? "plate" : "stone") : "";
  scale("health", me.health / 100);
  $("company").textContent = `Company: ${hall.company}`;
  const g = hall.guardian;
  const inReach = Math.hypot(me.pos.x - HEART.x, me.pos.z - HEART.z) < T.inside.heart.reach;
  const bud = hall.buds.some((b) => b.open && b.area === hall.area);
  const met = hall.area === 2 && g.alive && g.mood !== "wait";
  $("foe").hidden = !met;
  if (met) scale("foe-health", g.health / g.full);
  $("mercy").hidden = !(hall.choosing && inReach);
  scale("mercy-bar", hall.mercy);
  $("goal").textContent = hall.choosing
    ? inReach
      ? "Take the heart, or spare it"
      : "It kneels. Go to the heart"
    : hall.swayIn < T.inside.sway.warn
      ? "It is trying to get up!"
      : hall.area === 2
        ? g.bare
          ? "Its armour is gone. Strike!"
          : "Tear off both shoulder plates of the guardian"
        : bud
          ? "The bud is open. Hook it"
          : "Cross the country inside the giant";
  $("hint").textContent =
    me.state === "down"
      ? "Another hunter follows you in"
      : hall.swayIn < T.inside.sway.warn && !hall.choosing
        ? "Hold Shift to plant your lance"
        : hall.area === 2 && !hall.choosing && !g.bare && me.state !== "tether"
          ? "Aim at a shoulder plate and hold right mouse"
          : hall.area === 0 && hall.time < 9
            ? "Left mouse to strike. Hook a defender to pull it close"
            : hall.area === 0 && hall.time < 18
              ? "When a mask glows, dodge with Space"
              : "";
}

function cable(torn: number, tearing: string, useless = "") {
  const now = !useless && me.taut > 0 && me.taut < T.hook.catchTime;
  $("cable-text").textContent =
    me.strain > 0.72
      ? "Too tight: move toward it or let go"
      : useless || (now ? "Now! Left mouse" : me.taut > 0 ? tearing : "Haul with left mouse");
  $("cable").className = now ? "now" : "";
  scale("tear", torn);
  scale("strain", me.strain);
}

function end(title: string, lead: string, ending: Ending) {
  ended = true;
  const plates = world.giant.plates.filter((p) => p.broken).length;
  if (!watching) void bringHome(plates, ending);
  setTimeout(() => {
    started = false;
    document.exitPointerLock?.();
    $("title").textContent = title;
    const total = world.time + (hall?.time ?? 0);
    $("lead").textContent =
      `${lead} ${plates} of 7 plates torn off. The hunt took ${Math.floor(total / 60)} min ${Math.floor(total % 60)} s.`;
    $("play").textContent = "Hunt again";
    $("menu").hidden = false;
    $("hud").hidden = true;
  }, 2600);
}

async function bringHome(plates: number, ending: Ending) {
  const { won, error } = await town.finish(plates, ending);
  $("spoils").textContent = won ? `You bring home ${goodsText(won) || "nothing"}.` : error;
  $("spoils").hidden = false;
}

function hud() {
  const g = world.giant;
  const plate = me.hook?.plate;
  const pulling = me.state === "tether" && plate;
  $("cable").hidden = !pulling;
  if (pulling)
    cable(
      plate.tear / plate.toughness,
      "Its step is tearing it",
      plate.kind === "chest" && !g.low && g.mood !== "shake"
        ? "It only gives when the giant kneels or shakes"
        : "",
    );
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

/** Where the camera points while the computer plays inside. */
function watchInside(hall: Inside, out: Vector3) {
  const near = hall.spirits
    .filter((s) => s.alive && s.area === hall.area)
    .sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0];
  const bud = hall.buds.find((b) => b.open && b.area === hall.area);
  out.copy(hall.choosing ? HEART : (near?.box.pos ?? bud?.box.pos ?? HEART)).sub(me.pos);
  if (!near && !hall.choosing && me.state === "air") out.set(0, -0.1, -1);
  out.normalize();
  if (near) out.setY(-0.14).normalize();
}

/** One step of whichever part of the hunt is being played. */
function advance(computer: boolean) {
  if (hall && hallView) {
    hall.send(me.id, computer ? insideBot(hall, me) : aimed(controls.read(T.step)));
    hall.step();
    reactInside(hall, hallView);
    return;
  }
  world.send(me.id, computer ? bot(world, me) : aimed(controls.read(T.step)));
  world.step();
  react();
}

function frame(now: number) {
  if (!manual) next = requestAnimationFrame(frame);
  if (!manual) view.pace((now - last) / 1000);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  visitTown(now);
  const live = started && (watching || controls.active || ended);
  if (live) {
    if (freeze > 0) freeze -= dt;
    else behind += dt;
    while (behind >= T.step) {
      behind -= T.step;
      advance(watching);
    }
    time += dt;
  } else time += dt * 0.25;
  if (watching) {
    // The camera eases toward what the bot looks at.
    const goal = from;
    if (hall) watchInside(hall, goal);
    else if (bestLook(me, goal)) goal.normalize();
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
  if (hall && hallView) {
    hallView.draw(hall, me, look, dt, time);
    if (!$("hud").hidden) hudInside(hall, hallView);
  } else if (!begun) view.overview(time);
  else {
    view.draw(world, me, look, dt, time);
    if (!$("hud").hidden) hud();
  }
  light = Math.max(0, light - dt * 0.55);
  $("light").style.opacity = String(light);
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
  if (!begun) void town.hunt();
  started = begun = true;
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
// A first visit begins with your hunter. Links with a seed or a computer player skip that.
if (!location.search)
  void town.ready.then(() => {
    if (!town.read().hunter && !started) location.replace("./hunter.html");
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
  for (let i = 0; i < seconds * 60 && !ended; i++) advance(true);
};
if (query.has("inside")) enter();
Object.assign(window, {
  hunt: {
    world,
    view,
    controls,
    hold,
    skip,
    draw: (ms: number) => frame(last + ms),
    get me() {
      return me;
    },
    get hall() {
      return hall;
    },
  },
});
next = requestAnimationFrame(frame);
