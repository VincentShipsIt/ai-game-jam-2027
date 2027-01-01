import { RepeatWrapping } from "three";
import { random } from "../../sim/boxes";
import { canvas, disc, lamp, rivet, texture } from "./foundry";
import { paint, tau } from "./sculpt";

type Brush = CanvasRenderingContext2D;

// Split along the grain, with shorter branches peeling away from the fracture.
// The chips nearest the sea collect dark green weed and a crust of white salt.
function weather(g: Brush, wet: boolean, cracks: number) {
  const rand = random(7951);
  function fissure(x: number, y: number, a: number, length: number, width: number) {
    const path = new Path2D();
    path.moveTo(x, y);
    for (let i = 0; i < length; i++) {
      const d = rand() * 27 + 6;
      const angle = a + rand() * 1.7 - 0.85;
      x += Math.sin(angle) * d;
      y += Math.cos(angle) * d;
      path.lineTo(x, y);
      if (width > 2 && rand() < 0.25) fissure(x, y, angle + 1.16, 4, width * 0.4);
      if (rand() < 0.21) disc(g, x, y, rand() * width * 1.6, "#494a3b8a");
    }
    g.lineWidth = width;
    g.translate(2, 2);
    g.strokeStyle = "#fff6dcb3";
    g.stroke(path);
    g.translate(-2, -2);
    g.strokeStyle = "#25282da8";
    g.stroke(path);
  }
  for (let i = 0; i < cracks; i++)
    fissure(rand() * 1024, rand() * 1024, rand() * tau, 5 + rand() * 17, rand() * 4 + 0.6);
  if (wet)
    for (let i = 0; i < 320; i++) {
      const x = rand() * 1024,
        y = rand() * 1024;
      if (Math.abs(x - 512) < 275) continue;
      for (let j = 0; j < 57; j++) {
        const dx = x + (rand() - 0.5) * 93,
          dy = y + (rand() - 0.5) * 50;
        disc(
          g,
          dx,
          dy,
          rand() ** 4 * 8 + 0.6,
          ["#3b4d2dab", "#7e822c96", "#383d2888", "#fff4dba3"][j % 4],
        );
      }
    }
  g.globalCompositeOperation = "multiply";
  g.globalAlpha = 0.46;
  const tile = paint().map!.image as HTMLCanvasElement;
  for (let x = 0; x < 1024; x += 512) for (let y = 0; y < 1024; y += 512) g.drawImage(tile, x, y);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

function tramway(g: Brush, light: Brush) {
  const rand = random(924);
  g.fillStyle = "#74815d";
  g.fillRect(0, 0, 1024, 1024);
  // Drainage channels, flagged walkway, sleepers and two flush iron rails.
  g.fillStyle = "#343836";
  g.fillRect(287, 0, 450, 1024);
  for (let y = 0; y < 1024; y += 32) {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = rand() < 0.5 ? "#87867b" : "#969281";
      g.fillRect(291 + i * 56, y, 54, 30);
    }
    g.fillStyle = "#614733";
    g.fillRect(423, y, 178, 18);
    g.fillStyle = "#b18c62";
    g.fillRect(423, y, 178, 3);
  }
  for (const x of [308, 450, 574, 716]) {
    g.fillStyle = "#23282a";
    g.fillRect(x - 9, 0, 18, 1024);
    g.fillStyle = x === 308 || x === 716 ? "#ffca56" : "#a6a7a5";
    g.fillRect(x - 5, 0, 9, 1024);
    for (let i = 0; i < 32; i++) rivet(g, x + 8, 8 + 32 * i, 3);
  }
  light.fillStyle = "#ffb02c";
  light.fillRect(40, 40, 52, 52);
  for (const x of [308, 716]) for (let y = 128; y < 1024; y += 256) lamp(light, x, y, 94);
}

function inlay(g: Brush, light: Brush | undefined) {
  const arm = !light;
  // The brass strip is let into the stone, so the walkable plane stays unbroken.
  for (const sign of [-1, 1]) {
    const x = 512 + sign * (arm ? 51 : 121);
    for (let i = 0; i < 16; i++) {
      const y = i * 64;
      g.fillStyle = "#47382b";
      g.fillRect(x - 13, y, 26, 63);
      g.fillStyle = "#a86a36";
      g.fillRect(x - 10, y + 2, 20, 58);
      g.fillStyle = "#ffe096";
      g.fillRect(x - 7, y + 2, 10, 57);
      rivet(g, x, y + 11, 5);
    }
  }
  for (let y = 32; y < 1024; y += 64) {
    if (arm) {
      g.fillStyle = "#39302a";
      g.fillRect(453, y, 118, 11);
      g.fillStyle = "#f1bf63";
      g.fillRect(453, y, 118, 5);
    } else if (Math.abs(y - 512) > 122) {
      g.beginPath();
      g.moveTo(449, y - 8);
      g.lineTo(512, y + 17);
      g.lineTo(575, y - 8);
      g.strokeStyle = "#64402a";
      g.lineWidth = 15;
      g.stroke();
      g.strokeStyle = "#ffcc5e";
      g.lineWidth = 8;
      g.stroke();
    }
  }
  if (light) {
    for (const [r, c] of [
      [145, "#493c32"],
      [137, "#ffcf68"],
      [128, "#296058"],
      [102, "#152f34"],
      [88, "#fbd48b"],
      [80, "#313c3b"],
    ] as const)
      disc(g, 512, 512, r, c);
    for (let i = 0; i < 16; i++)
      rivet(g, 512 + 115 * Math.sin((tau * i) / 16), 512 + 115 * Math.cos((tau * i) / 16), 6);
    lamp(light, 512, 512, 105);
    g.fillStyle = "#fdcd6c";
    g.beginPath();
    g.moveTo(512, 593);
    g.lineTo(464, 469);
    g.lineTo(512, 504);
    g.lineTo(560, 469);
    g.fill();
  }
}

export function chalk(kind: "arm" | "hand" | "track" | "stone") {
  const g = canvas(1024, 1024, "#fffdf3");
  const lit = kind === "track" || kind === "hand";
  const light = lit ? canvas(1024, 1024, "black") : undefined;
  if (kind === "track" && light) tramway(g, light);
  if (kind === "arm" || kind === "hand") inlay(g, light);
  weather(g, kind === "hand" || kind === "arm", kind === "track" ? 5 : 42);
  const m = paint().clone();
  m.map = m.bumpMap = texture(g);
  m.map.wrapS = m.map.wrapT = RepeatWrapping;
  m.bumpScale = 0.28;
  if (light) {
    m.emissive.set(0xffffff);
    m.emissiveMap = texture(light);
    m.emissiveMap.wrapS = m.emissiveMap.wrapT = RepeatWrapping;
  }
  return m;
}
