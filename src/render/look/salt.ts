import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { random } from "../../sim/boxes";
import { paint, type Sculpt, tau } from "./sculpt";

type Brush = CanvasRenderingContext2D;
type Dice = () => number;

function blot(c: Brush, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

// Rust gathers at the heads, then runs down the panel in thinning streaks.
function runoff(c: Brush, rand: Dice, x: number, y: number, length: number) {
  for (let i = 0; i < 7; i++) {
    const dx = x + (rand() - 0.5) * 17,
      w = 1 + rand() * 7,
      h = length * (0.23 + rand() * 0.77);
    const stain = c.createLinearGradient(0, y, 0, y + h);
    stain.addColorStop(0, i < 4 ? "#251215a8" : "#db6c2464");
    stain.addColorStop(1, "#67321b00");
    c.fillStyle = stain;
    c.fillRect(dx, y, w, h);
  }
}

function fastener(c: Brush, rand: Dice, x: number, y: number) {
  runoff(c, rand, x, y, 52 + rand() ** 2 * 215);
  blot(c, x, y, 9, "#612c2166");
  blot(c, x, y + 1.6, 5.6, "#d39362");
  blot(c, x, y, 5.5, "#2c1919");
  blot(c, x, y - 0.6, 3.8, "#784539");
  blot(c, x - 1, y - 2, 1.8, "#edc290");
}

// Drifted seams on courses of rolled iron. Match the top streaks to the
// projecting rivets on the metal lip. A single UV square covers an entire face.
function plating(c: Brush, rand: Dice) {
  c.fillStyle = "#962e29";
  c.fillRect(0, 0, 1024, 1024);
  const rows = [0, 178, 491, 826, 1024];
  for (let j = 1; j < rows.length; j++) {
    const top = rows[j - 1],
      bottom = rows[j];
    const joins = j % 2 ? [0, 258, 741, 1024] : [0, 129, 507, 887, 1024];
    for (let i = 1; i < joins.length; i++) {
      const left = joins[i - 1],
        right = joins[i];
      c.fillStyle = rand() < 0.5 ? "#4a162839" : "#e473492b";
      c.fillRect(left, top, right - left, bottom - top);
      c.fillStyle = "#eb966a";
      c.fillRect(left + 3, top, 2, bottom - top);
      c.fillRect(left, top + 3, right - left, 2);
      c.fillStyle = "#351920";
      c.fillRect(left, top, 3, bottom - top);
      c.fillRect(left, top, right - left, 3);
      for (let y = top + 18; y < bottom - 10; y += 72) fastener(c, rand, left + 14, y);
      for (let x = left + 41; x < right - 16; x += 77) fastener(c, rand, x, top + 15);
    }
  }
  for (const x of [98, 347, 677, 926]) runoff(c, rand, x, 0, 310);
  for (let i = 0; i < 370; i++) {
    let x = rand() * 1024,
      y = rand() * 1024;
    if (i % 3 === 0) y = rows[i % rows.length] + rand() * 11;
    for (let k = 0; k < 12; k++) {
      x += rand() * 7 - 2;
      y += rand() * 6 - 3;
      const r = rand() ** 3 * 4 + 0.4;
      blot(c, x, y + 1, r, "#e49965");
      blot(c, x, y, r, rand() < 0.65 ? "#632d23" : "#3b2b2b");
    }
  }
  for (const [x, y, ex, ey] of [
    [0, 0, 68, 0],
    [1024, 0, 946, 0],
    [0, 1024, 0, 950],
    [0, 0, 0, 68],
  ]) {
    const edge = c.createLinearGradient(x, y, ex, ey);
    edge.addColorStop(0, "#241317c7");
    edge.addColorStop(1, "#31181700");
    c.fillStyle = edge;
    c.fillRect(0, 0, 1024, 1024);
  }
}

function planks(c: Brush, rand: Dice) {
  for (let i = 0; i < 12; i++) {
    const x = (i * 1024) / 12;
    c.fillStyle = ["#92603f", "#b97f51", "#87614b", "#996c4e", "#775039"][i % 5];
    c.fillRect(x, 0, 87, 1024);
    const knot = x + 19 + rand() * 46,
      y = 150 + rand() * 730;
    // Grain separates around the knot and comes together again beyond it.
    for (let n = 0; n < 128; n++) {
      const a = x + rand() * 85,
        t = rand() * 1120 - 96;
      const r = rand() * 5;
      c.beginPath();
      for (let k = 0; k < 17; k++) {
        const b = t + k * 8;
        const bend = 13 * Math.exp(-(((b - y) / 31) ** 2) - ((a - knot) / 19) ** 2);
        c.lineTo(a + Math.sin(k * 0.48 + r) * 1.3 + Math.sign(a - knot) * bend, b);
      }
      c.lineWidth = 0.5 + rand() * 1.8;
      c.strokeStyle = n % 3 ? "#29192353" : "#efbd8269";
      c.stroke();
    }
    c.fillStyle = "#4a2d21";
    c.beginPath();
    c.ellipse(knot, y, 6, 14, 0.12, 0, tau);
    c.fill();
    c.fillStyle = "#251b1b";
    c.fillRect(x, 0, 4, 1024);
    c.fillStyle = "#e9b77d";
    c.fillRect(x + 4, 0, 2, 1024);
    for (const seam of [0, 250 + rand() * 340, 1020]) {
      c.fillStyle = "#291c19";
      c.fillRect(x, seam, 86, 5);
      for (const dx of [16, 68]) fastener(c, rand, x + dx, seam + (seam > 1000 ? -14 : 15));
    }
  }
}

let finish: CanvasTexture | undefined;
// Two colour fields share one material. The narrow bottom strip is unpainted
// hardware, so the ring, the deck and torn planks still draw in one call.
export function shipSkin() {
  if (finish) return finish;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1280;
  const c = canvas.getContext("2d")!,
    rand = random(10423);
  plating(c, rand);
  c.translate(1024, 0);
  planks(c, rand);
  c.resetTransform();
  const base = paint().map!.image as HTMLCanvasElement;
  c.globalCompositeOperation = "multiply";
  c.globalAlpha = 0.52;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) c.drawImage(base, i * 512, j * 512);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  c.fillStyle = "#d1c9bf";
  c.fillRect(0, 1024, 2048, 256);
  c.globalAlpha = 0.31;
  for (let i = 0; i < 8; i++) c.drawImage(base, 256 * i, 1024, 256, 256);
  c.globalAlpha = 1;
  for (let i = 0; i < 48000; i++) {
    c.fillStyle = i % 2 ? "#1e181c47" : "#ffc98042";
    c.fillRect(rand() * 2048, rand() * 1280, 0.5 + rand() * 2, rand() * 6);
  }
  finish = new CanvasTexture(canvas);
  finish.colorSpace = SRGBColorSpace;
  finish.wrapS = RepeatWrapping;
  finish.anisotropy = 4;
  return finish;
}

// One caulked, nailed section per sector. Narrower cuts of the same timber
// line the jaws, with the grain along the length of the splinters.
export function hullWood(s: Sculpt, cut = false) {
  const skin = paint().clone();
  skin.map = skin.bumpMap = shipSkin();
  skin.bumpScale = 0.24;
  skin.roughness = 0.68;
  const mesh = s.mesh(skin),
    uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    uv.setXY(i, 0.502 + (cut ? 0.118 : 0.496) * u, 0.204 + 0.792 * v);
  }
  return mesh;
}
