import { Scene, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Current, duration, motion, Rigged } from "./motion";
import { camera, frame, shore } from "./shore";

const canvas = document.querySelector("canvas")!;
const renderer = new WebGLRenderer({
  canvas,
  antialias: true,
  stencil: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(1280, 720, false);
renderer.setScissorTest(true);
const asset = await new GLTFLoader().loadAsync("./hunter.glb");
const scenes = [new Scene(), new Scene()];
const stages = scenes.map(shore);
const view = camera();
const right = new Rigged(scenes[1], asset);
const left = new Current(scenes[0]);
const time = document.querySelector<HTMLInputElement>("#time")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const size = document.querySelector<HTMLButtonElement>("#size")!;
const clip = document.querySelector<HTMLSelectElement>("#clip")!;
let far = false;
let playing = !location.search.includes("capture");
let last = -1;
function draw(t: number, gameSize = far) {
  const m = motion(t);
  frame(view, m, gameSize);
  if (t < last || t - last > 0.15 || last < 0) {
    last = t - 0.8;
  }
  while (last < t - 1e-6) {
    const dt = Math.min(1 / 60, t - last);
    last += dt;
    left.draw(motion(last), dt, view.position);
  }
  right.draw(m);
  for (let i = 0; i < 2; i++) {
    stages[i].travel.value = m.ground + right.travel;
    stages[i].lift.value = m.height;
    renderer.setScissor(i * 640, 0, 640, 720);
    renderer.setViewport(i * 640, 0, 640, 720);
    renderer.render(scenes[i], view);
  }
  time.value = String(t);
  for (const o of clip.options) if (t >= Number(o.value)) clip.value = o.value;
}
const pause = () => {
  playing = false;
  play.textContent = "Play";
};
time.oninput = () => {
  pause();
  draw(+time.value);
};
play.onclick = () => {
  if (playing) pause();
  else {
    playing = true;
    play.textContent = "Pause";
  }
};
clip.onchange = () => {
  draw(+clip.value);
  playing = true;
  play.textContent = "Pause";
};
size.onclick = () => {
  far = !far;
  size.textContent = far ? "Close view" : "Game size";
  draw(+time.value);
};
let now = performance.now();
function tick(clock: number) {
  if (playing) draw((last + Math.min(0.1, (clock - now) / 1000)) % duration);
  now = clock;
  requestAnimationFrame(tick);
}
draw(0);
if (location.search.includes("capture")) pause();
else requestAnimationFrame(tick);
if (location.search.includes("capture"))
  Object.assign(window, { draw, right, left, view, renderer, asset });
