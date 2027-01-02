/** `?duel`: one hunter against one small monster. `&bot` lets the computer play, `&seed` repeats. */
import "./duel.css";
import { TableControls } from "./controls";
import { DuelTape } from "./duel-tape";
import { type Action, AGAIN, type Binding, KEYS, nameOf } from "./keys";
import { Sound } from "./render/audio";
import { DuelView } from "./render/duel";
import type { DuelEvent } from "./sim/duel";
import { createDuelBot, STYLES } from "./sim/duel-bot";
import { T } from "./sim/tuning";

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
const isBot = query.has("bot");
const manual = query.has("manual");
let seed = Number(query.get("seed")) || (Math.random() * 1e9) | 0;
const asked = query.get("bot");
const style = STYLES.find((s) => s === asked) ?? "parries";

let tape = new DuelTape(seed);
let bot = createDuelBot(style, seed);
const view = new DuelView(
  $<HTMLCanvasElement>("view"),
  tape.duel,
  $("hud"),
  $("health").parentElement!,
);
const controls = new TableControls($("view"));
// `&effects=off` leaves out trails, chips and sparks, for filming.
view.effects = query.get("effects") !== "off";
const sound = new Sound();

document.body.classList.add("duel");
$("hud").hidden = false;
for (const id of ["cross", "town", "call", "company"]) $(id).hidden = true;
$("foe").hidden = false;
$("foe").querySelector("small")!.textContent = "";

const isTouch = () => document.body.classList.contains("touched");
let said = "";
let wasStruck = false;

function restart() {
  if (!query.has("seed")) seed = (seed + 1) | 0;
  tape = new DuelTape(seed);
  bot = createDuelBot(style, seed);
  view.reset(tape.duel);
  said = "";
}

window.addEventListener("keydown", (e) => {
  sound.start();
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.code === "KeyM") sound.swap();
  if (e.code === "KeyK") {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([tape.save()], { type: "application/json" }));
    link.download = `goliath-falls-duel-${seed}.json`;
    link.click();
  }
});
for (const type of ["pointerdown", "pointerup"])
  window.addEventListener(type, () => sound.start(), { capture: true });

const againKey = () =>
  isTouch() ? KEYS.attack.touch : controls.usesPad ? AGAIN.padName : nameOf(AGAIN);

function hear(e: DuelEvent) {
  view.hear(e);
  voice(e);
  if (e.type === "won") said = `Beaten in ${e.seconds.toFixed(1)} s`;
  else if (e.type === "next") said = "";
  else if (e.type === "lost")
    said = `You fell after ${e.seconds.toFixed(1)} s. ${againKey()} to start over`;
}

function voice(e: DuelEvent) {
  switch (e.type) {
    case "warn":
      sound.threat(e.attack);
      break;
    case "parry":
      sound.parry();
      break;
    case "guard":
      sound.knock(1);
      break;
    case "jump":
    case "dodge":
      sound.throwing();
      break;
    case "evaded":
      sound.evaded();
      break;
    case "hurt":
      sound.wounded(e.kind === "thrown");
      break;
    case "heal":
      sound.mend();
      break;
    case "land":
      if (e.attack === "slam") sound.impact(0.7);
      break;
    case "blow":
      if (e.part === "log") sound.wood(0.6 + e.weight * 0.4);
      else sound.knock(0.5 + e.weight * 0.5);
      sound.blow(e.move, true, e.weight, e.answer || e.finish ? "deep" : "fair");
      if (e.finish) sound.impact(e.move === "dive" ? 0.9 : 0.5);
      break;
    case "throw":
      sound.throwing();
      break;
    case "haul":
    case "draw":
      sound.hook(true);
      break;
    case "ward":
      sound.wood(0.5);
      break;
    case "blocked":
      sound.wood(1);
      sound.blow(e.move, true, 0.3, "dull");
      break;
    case "broken":
      sound.crack(0);
      break;
    case "whiff":
      sound.blow(e.move, false, 0, "fair");
      break;
    case "won":
      sound.crack(e.finish ? 2 : 1);
      if (e.finish) sound.impact(0.8);
      break;
  }
}

function advance() {
  const read = controls.read(T.step);
  const input = isBot ? bot(tape.duel) : read;
  if (!isBot) {
    input.look.copy(view.look);
    // Turned far away by hand: let go of the target, through the same input as the key.
    if (view.chase.letsGo && tape.duel.lock.on && !input.target) {
      input.target = true;
      view.chase.letsGo = false;
    }
  }
  // Thumbs have no key of their own to start again.
  const { me } = tape.duel;
  if (isTouch() && tape.duel.outcome === "lost" && me.downFor > 1 && input.strike && !wasStruck)
    restart();
  wasStruck = input.strike;
  tape.step(input);
  for (const e of tape.duel.events) hear(e);
  if (tape.duel.me.moves.isFilled) sound.wound();
}

const say = (id: string, text: string) => {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
};
const scale = (id: string, k: number) => {
  $(id).style.transform = `scaleX(${Math.min(1, Math.max(0, k))})`;
};
const HINTS: [Action, string][] = [
  ["attack", "attack. Tap, tap, hold to finish"],
  ["cable", "cable"],
  ["parry", "parry just before it hits, hold to guard"],
  ["dodge", "dodge"],
  ["up", "jump. After two taps, attack to lift it"],
  ["target", "let go of the target"],
];
const list = (by: (b: Pick<Binding, "keys" | "mouse" | "padName">) => string) =>
  [
    ...HINTS.map(([a, what]) => `${by(KEYS[a])}: ${what}`),
    "Leave the white ring. Mix your blows",
    `${by(AGAIN)}: start over`,
  ].join("\n");
const BY_KEYS = list(nameOf);
const BY_PAD = list((b) => b.padName);
const BY_THUMB = `${KEYS.parry.touch} just before it hits, hold to guard. ${KEYS.dodge.touch}, or ${KEYS.up.touch} over a sweep. Leave the white ring. Mix your blows.`;
const keys = () => (isTouch() ? BY_THUMB : controls.usesPad ? BY_PAD : BY_KEYS);

const turn = { x: 0, y: 0 };
let behind = 0;
let time = 0;
function frame(dt: number) {
  behind += dt;
  while (behind >= T.step - 1e-9) {
    behind -= T.step;
    advance();
  }
  time += dt;
  const { duel } = tape;
  controls.turned(turn);
  if (!isBot) view.chase.turn(turn.x, turn.y, !!duel.lock.on);
  view.draw(duel, dt, time);
  scale("health", duel.me.health / T.hurt.full);
  scale("foe-health", duel.beast.health / duel.beast.full);
  say("goal", said);
  say("hint", !isBot && duel.wins === 0 && duel.outcome === "fighting" ? keys() : "");
  $("goal").classList.toggle("fell", duel.outcome === "lost");
}

let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  frame(Math.min(0.1, Math.max(0, now - last) / 1000));
  last = now;
}

// The fight begins only once everything is there and has been drawn once.
sound.prepare();
try {
  await view.prepare(tape.duel);
} catch (error) {
  console.warn("Could not prepare the duel", error);
  view.reset(tape.duel);
}
controls.again = restart;
// Presses made while waiting do not count.
controls.read(0);
controls.turned(turn);
frame(0);
document.body.classList.remove("waits");
$("menu").hidden = true;
last = performance.now();
if (!manual) requestAnimationFrame(loop);
Object.assign(window, {
  duel: {
    view,
    get rules() {
      return tape.duel;
    },
    draw: (ms: number) => frame(ms / 1000),
    skip: (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) advance();
    },
  },
});
