import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { random } from "../../../sim/boxes";
import { glow } from "../../shapes";
import { sky } from "../../storm";
import { coat, lantern, oilskin, tail } from "../outfit";
import { shelf } from "../reef";
import { paint, Sculpt } from "../sculpt";
import { knives } from "./knives";
import { lance } from "./lance";
import { sword } from "./sword";
import { winch } from "./winch";

const canvas = document.querySelector("canvas")!;
const renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true });
const material = oilskin();
const scene = new Scene();
const sun = new DirectionalLight("#fff1d9", 3.1);
sun.position.set(-4, 7, 9);
scene.add(new HemisphereLight("#d3e6ff", "#8d8581", 2.05), sun);
const page = new Group();
scene.add(page);
const mode = location.hash.slice(1) || "side";
document.querySelector(`a[href="#${CSS.escape(mode)}"]`)?.setAttribute("aria-current", "page");
window.addEventListener("hashchange", () => location.reload());

function label(text: string, x: number, y: number) {
  const element = document.createElement("span");
  element.textContent = text;
  if (mode === "sky") element.style.textShadow = "0 0 3px #fff,0 0 7px #fff";
  element.style.left = `${x * 100}%`;
  element.style.top = `${y * 100}%`;
  element.style.color =
    mode === "rock" || mode === "ring" || mode === "upgrades" ? "#ffe3a2" : "#1d3c42";
  canvas.parentElement!.append(element);
}

function equipment(row: number, level: number) {
  if (row === 1) return [sword(level, material)];
  if (row === 2) return [lance(level, material)];
  const pair = knives(level, material);
  return [pair.left, pair.right];
}

function side(column: number, row: number, level: number) {
  const cell = new Group();
  const items = equipment(row, level);
  for (const [i, item] of items.entries()) {
    item.root.rotation.set(0, Math.PI / 2, row === 0 ? -1.285 : -1.23, "ZXY");
    const scale = [1.715, 1.04, 0.83][row];
    item.root.scale.setScalar(scale);
    item.root.position.set([-0.71, -0.82, -0.43][row], [-0.378 - i * 0.377, -0.25, 0.04][row], 0);
    cell.add(item.root);
  }
  cell.position.set((column - 1) * 2.85, (1 - row) * 1.44, 0);
  page.add(cell);
}

function figure() {
  const s = new Sculpt();
  s.loft("#213552", [
    [0.57, 0.26, 0.18],
    [0.94, 0.205, 0.152],
    [1.41, 0.279, 0.177],
    [1.51, 0.115, 0.111],
    [1.55, 0, 0],
  ]);
  s.oval("#292732", [0, 1.655, 0], 0.13, 0.145, 0.132);
  for (const side of [-1, 1]) {
    s.sweep("#292732", [
      [side * 0.117, 0.62, 0, 0.104],
      [side * 0.155, 0.32, 0, 0.086],
      [side * 0.17, 0.07, 0, 0.071],
      [side * 0.17, 0.07, 0.111, 0.07],
    ]);
    s.sweep("#304865", [
      [side * 0.188, 1.405, 0, 0.101],
      [side * 0.362, 1.18, 0, 0.08],
      [side * 0.483, 0.948, 0, 0.064],
    ]);
    s.oval("#352d2b", [side * 0.483, 0.948, 0], 0.067, 0.077, 0.07);
  }
  return s.geometry();
}

function rear(row: number, level: number, dummy: ReturnType<typeof figure>) {
  const body = new Group();
  body.add(new Mesh(dummy, material));
  body.rotation.y = Math.PI;
  if (row === 3) {
    const kit = winch({ winch: level, cable: level, reel: level }, material);
    kit.root.position.set(0, 1.011, -0.17);
    body.add(kit.root);
  } else {
    const weapons = equipment(row, level);
    for (const [i, m] of weapons.entries()) {
      const sign = i === 0 ? -1 : 1;
      m.root.position.set(sign * 0.483, 0.948, 0);
      m.root.rotation.set(0, (sign * Math.PI) / 2, -sign * (row === 0 ? 2.36 : 1.047), "ZXY");
      body.add(m.root);
    }
    if (row > 0) body.position.x = -0.8;
  }
  return body;
}

function belt(column: number, row: number, upgrade: boolean) {
  const level = upgrade ? column : 3;
  const kit = winch(
    {
      winch: !upgrade || row === 0 ? level : 0,
      cable: !upgrade || row === 1 ? level : 0,
      reel: !upgrade || row === 2 ? level : 0,
    },
    material,
  );
  const cell = new Group();
  kit.root.position.set(0, 0, -0.17);
  cell.add(kit.root);
  cell.rotation.y = Math.PI;
  if (upgrade) {
    cell.position.set((column - 1.5) * 0.87, (1 - row) * 0.54 + 0.02, 0);
  } else {
    const a = [0, Math.PI / 2, -Math.PI / 2, Math.PI][row * 2 + column];
    kit.setGuide(a);
    cell.rotation.y += a;
    cell.rotation.x = 0.25;
    cell.position.set((column - 0.5) * 1.3, (0.5 - row) * 0.68 + 0.03, 0);
  }
  page.add(cell);
}

function backdrop() {
  if (mode === "sky") {
    const clouds = sky();
    clouds.material.uniforms.fog.value = new Color("#e8f4ff");
    clouds.material.uniforms.calm.value = 1;
    scene.add(clouds);
  } else {
    const cliff = new Sculpt(),
      rand = random(41);
    for (let i = 0; i < 140; i++) shelf(cliff, null, rand() * 30 - 15, rand() * 18 - 9, rand);
    const rock = cliff.mesh(paint());
    rock.rotation.x = Math.PI / 2;
    rock.position.z = -3;
    scene.add(rock);
  }
}

const field = mode === "sky" || mode === "rock";
const fitted = mode === "fit";
const upgrades = mode === "upgrades",
  ring = mode === "ring";
scene.background = new Color(upgrades || ring ? "#142433" : "#e7e8e2");
if (fitted) {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.81;
  const lamp = lantern(material, glow());
  lamp.rotation.set(0.41, -0.14, 0.32);
  const kit = winch({ winch: 3, cable: 3, reel: 3 }, material);
  kit.root.position.set(0, 0.081, -0.17);
  page.add(kit.root, coat(material), lamp, tail(-1, material), tail(1, material));
  page.rotation.y = Math.PI;
  page.position.y = -0.044;
} else if (field) {
  backdrop();
  const dummy = figure();
  for (let i = 0; i < 6; i++) label(String(i), (i + 0.5) / 6, 0.002);
  for (const [i, caption] of ["Knives", "Sword", "Lance", "Winch"].entries())
    label(caption, 0.831, 0.785 + i * 0.05);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < (row === 3 ? 4 : 6); col++) page.add(rear(row, col, dummy));
} else if (ring) {
  for (const [i, name] of ["Back", "Left", "Right", "Front"].entries()) {
    label(name, ((i % 2) + 0.5) / 2, Math.floor(i / 2) * 0.5 + 0.01);
    belt(i % 2, Math.floor(i / 2), false);
  }
} else if (upgrades) {
  for (let col = 0; col < 4; col++) {
    label(String(col), (col + 0.5) / 4, 0);
    for (let row = 0; row < 3; row++) belt(col, row, true);
  }
  for (const [i, name] of ["Winch", "Cable", "Reel"].entries()) label(name, 0.066, (i + 0.12) / 3);
} else {
  const levels = mode === "steps" ? [1, 2, 4] : [0, 3, 5];
  for (const [i, level] of levels.entries()) {
    label(`Level ${level}`, (i + 0.5) / 3, 0.015);
    for (let j = 0; j < 3; j++) side(i, j, level);
  }
}

function render() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(w, h, false);
  if (!field) {
    const height = fitted ? 0.71 : ring ? 1.42 : upgrades ? 1.66 : 4.48;
    const width = fitted ? 1.12 : ring ? 2.6 : upgrades ? 3.5 : 8.55;
    const b = Math.max(height, (width * h) / w) * 0.5,
      a = (b * w) / h;
    const camera = new OrthographicCamera(-a, a, b, -b, 0.1, 20);
    camera.position.z = 6;
    renderer.render(scene, camera);
    return;
  }
  // Crop each view from the same 62-degree full frame. Even the outer columns see the back square on.
  const camera = new PerspectiveCamera(62, w / innerHeight, 0.1, 2600);
  camera.position.set(0, 1.02, 8);
  page.visible = false;
  renderer.render(scene, camera);
  page.visible = true;
  const bg = scene.background;
  scene.background = null;
  renderer.autoClear = false;
  for (const item of page.children) item.visible = false;
  for (const [i, item] of page.children.entries()) {
    item.visible = true;
    const x = (((i % 6) + 0.5) * w) / 6,
      y = ((Math.floor(i / 6) + 0.52) * h) / 4;
    camera.setViewOffset(w, innerHeight, w * 0.5 - x, innerHeight * 0.5 - y, w, h);
    renderer.render(scene, camera);
    item.visible = false;
  }
  renderer.autoClear = true;
  scene.background = bg;
}
render();
window.addEventListener("resize", render);
