import { Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { View } from "./render/scene";
import { createBot } from "./sim/bot";
import { createHushbillBot } from "./sim/hushbill-bot";
import { createKeelpickerBot } from "./sim/keelpicker-bot";
import { TRIALS, trialOf } from "./sim/trials";
import { World } from "./sim/world";

/** Look around a giant in the real game. Drag to turn, scroll to come closer. */
const query = new URLSearchParams(location.search);
const trial = trialOf(query.get("giant"));
const map = trial?.map ?? (Number(query.get("map")) || 0);
const nav = document.getElementById("nav")!;
["Breakpalm", "Keelpicker", "Hushbill"].forEach((name, i) => {
  const a = document.createElement("a");
  a.href = `?map=${i}`;
  a.textContent = name;
  if (i === map && !trial) a.setAttribute("aria-current", "page");
  nav.append(a);
});
for (const t of TRIALS) {
  const a = document.createElement("a");
  a.href = `?giant=${t.id}`;
  a.textContent = t.name;
  if (t === trial) a.setAttribute("aria-current", "page");
  nav.append(a);
}
const canvas = document.getElementById("view") as HTMLCanvasElement;
const world = new World(1, map, undefined, trial?.make());
world.invite([]);
const me = world.join()!;
const view = new View(canvas, world);
const bot = trial
  ? trial.bot()
  : map === 2
    ? createHushbillBot()
    : map === 1
      ? createKeelpickerBot(false)
      : createBot(false);
const lens = view.camera;
const orbit = new OrbitControls(lens, canvas);
orbit.enableDamping = true;
orbit.maxDistance = 420;
const g = world.giant;
const center = () => new Vector3(g.body.x, 34, g.body.z);
orbit.target.copy(center());
const place = (deg: number, far: number, high: number) => {
  const a = (deg * Math.PI) / 180;
  orbit.target.copy(center());
  lens.position
    .copy(orbit.target)
    .add(new Vector3(Math.sin(a) * far, 0, Math.cos(a) * far))
    .setY(high);
  orbit.update();
};
place(35, 150, 22);
// biome-ignore lint/suspicious/noExplicitAny: a viewer may reach into the camera.
(view as any).chase.follow = () => {
  const now = center();
  lens.position.add(now.clone().sub(orbit.target).setY(0));
  orbit.target.x = now.x;
  orbit.target.z = now.z;
  orbit.update();
};
let paused = false;
const stop = document.createElement("button");
stop.textContent = "Pause";
stop.onclick = () => {
  paused = !paused;
  stop.textContent = paused ? "Move" : "Pause";
};
nav.append(stop);
let time = 0;
let last = performance.now();
let behind = 0;
const look = new Vector3(0, 0, -1);
const step = () => {
  const input = bot(world, me);
  look.copy(input.look);
  world.send(me.id, input);
  world.step();
  for (const e of world.events) {
    if (e.type === "rip") view.rip(e.plate);
    else if (e.type === "mend") view.mend(e.plate);
    else if (e.type === "impact") view.kick(e.at, e.size);
  }
};
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) {
    time += dt;
    for (behind += dt; behind >= 1 / 60; behind -= 1 / 60) step();
  }
  view.draw(world, me, look, paused ? 0 : dt, time);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
Object.assign(window, {
  giants: {
    place,
    world,
    skip: (n: number) => {
      for (let i = 0; i < n * 60; i++) step();
    },
    pause: () => {
      paused = true;
    },
  },
});
