import { Color, DoubleSide, MeshBasicMaterial, Scene, WebGLRenderer } from "three";
import { decode, measure } from "./measure";
import { Current, Rigged } from "./motion";
import { plate } from "./plate";
import { duration, motion, shots } from "./sequence";
import { camera, frame, shore } from "./shore";

async function start() {
  const started = performance.now();
  const canvas = document.querySelector("canvas")!;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    stencil: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(1280, 720, false);
  renderer.setScissorTest(true);
  const asset = await decode();
  const scenes = [new Scene(), new Scene()];
  const stages = scenes.map(shore);
  const view = camera();
  const right = new Rigged(scenes[1], asset);
  const left = new Current(scenes[0]);
  const plates = [plate(scenes[0], left.gear!.reel.hook), plate(scenes[1], right.gear.reel.hook)];
  const time = document.querySelector<HTMLInputElement>("#time")!;
  const clip = document.querySelector<HTMLSelectElement>("#clip")!;
  const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
  const play = button("play"),
    size = button("size"),
    rock = button("rock"),
    ink = button("ink");
  const black = new MeshBasicMaterial({ color: 0, side: DoubleSide, fog: false });
  const glow = right.joints.lamp.children.find((n) => n.type === "Sprite");
  for (const shot of shots) clip.add(new Option(shot.label, String(shot.start)));
  time.max = String(duration);
  const capture = location.search.includes("capture");
  let far = false,
    dark = false,
    solo = false,
    playing = !capture,
    last = -1;
  function draw(t: number, gameSize = far, cliff = dark, silhouette = solo) {
    const m = motion(t);
    frame(view, m, gameSize, silhouette);
    if (t < last || t - last > 0.15 || last < 0) last = t - 0.55;
    while (last < t - 1e-6) {
      const dt = Math.min(1 / 60, t - last);
      last += dt;
      left.draw(motion(Math.max(0, last)), dt, view.position);
    }
    right.draw(m);
    if (glow) glow.visible = !silhouette;
    for (const pass of right.outlines) pass.visible = !silhouette;
    for (let i = silhouette ? 1 : 0; i < 2; i++) {
      plates[i](m);
      const stage = stages[i],
        scene = scenes[i];
      stage.landscape.visible = !silhouette;
      stage.rock.value = Number(cliff);
      stage.travel.value = m.ground;
      stage.lift.value = m.height;
      scene.background = new Color(silhouette ? 0xffffff : 0x9eafbf);
      scene.overrideMaterial = silhouette ? black : null;
      const x = silhouette ? 0 : 640 * i,
        w = silhouette ? 1280 : 640;
      renderer.setScissor(x, 0, w, 720);
      renderer.setViewport(x, 0, w, 720);
      renderer.render(scene, view);
    }
    time.value = String(t);
    for (const o of clip.options) if (t >= Number(o.value)) clip.value = o.value;
  }
  function toggle(on: boolean) {
    playing = on;
    play.textContent = on ? "Pause" : "Play";
  }
  time.oninput = () => {
    toggle(false);
    draw(+time.value);
  };
  play.onclick = () => toggle(!playing);
  clip.onchange = () => {
    draw(+clip.value);
    toggle(true);
  };
  size.onclick = () => {
    far = !far;
    size.textContent = far ? "Close view" : "8 metres";
    draw(+time.value);
  };
  rock.onclick = () => {
    dark = !dark;
    rock.textContent = dark ? "Bright sky" : "Dark rock";
    draw(+time.value);
  };
  ink.onclick = () => {
    solo = !solo;
    ink.textContent = solo ? "Compare" : "Silhouette";
    document.querySelector("section")!.style.visibility = solo ? "hidden" : "visible";
    draw(+time.value);
  };
  draw(0);
  let now = performance.now();
  function tick(clock: number) {
    if (playing) draw((last + (clock - now) / 1000) % duration);
    now = clock;
    requestAnimationFrame(tick);
  }
  if (capture) {
    const gl = renderer.getContext();
    gl.readPixels(960, 360, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    Object.assign(window, {
      draw,
      right,
      left,
      view,
      renderer,
      asset,
      shots,
      motion,
      duration,
      measure,
      startup: performance.now() - started,
    });
  } else requestAnimationFrame(tick);
}
void start();
