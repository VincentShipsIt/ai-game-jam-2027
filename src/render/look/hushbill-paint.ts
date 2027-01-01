import { CanvasTexture, RepeatWrapping } from "three";
import { random } from "../../sim/boxes";
import { paint } from "./sculpt";

type Surface = "scale" | "bronze" | "shutter" | "horn" | "brick";

/** Salt, scoring and layers of oxide. Dark pits in the colour tile also
 * interrupt wet highlights. No material outside Hushbill shares these maps. */
export function weathered(kind: Surface) {
  const skin = paint().clone();
  const tile = document.createElement("canvas");
  const size = 1024;
  tile.width = tile.height = size;
  const c = tile.getContext("2d")!,
    rand = random(685);
  c.drawImage(skin.map!.image as HTMLCanvasElement, 0, 0, size, size);
  const stroke = (color: string, width: number, x: number, y: number, dx: number, dy: number) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx, y + dy);
    c.stroke();
  };
  function trail(x: number, y: number, length: number) {
    for (let i = 0; i < 24; i++) {
      const dx = (rand() - 0.5) * 43;
      const h = length * rand() ** 2;
      const gradient = c.createLinearGradient(0, y, 0, y + h);
      gradient.addColorStop(0, i % 3 ? "#8b3c18ba" : "#1c5a51b0");
      gradient.addColorStop(1, "#30342c00");
      c.fillStyle = gradient;
      c.fillRect(x + dx, y, rand() * 8 + 1, h);
    }
  }
  function rivet(x: number, y: number, r: number) {
    c.fillStyle = "#130c0be0";
    c.beginPath();
    c.arc(x, y + r * 0.36, r * 1.35, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ad8054";
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    stroke("#ffefc3", r * 0.5, x - r * 0.7, y - r * 0.61, r, 0);
  }
  if (kind === "scale") {
    for (let j = -1; j < 21; j++)
      for (let i = -1; i < 17; i++) {
        const x = 64 * i + 32 * (j % 2),
          y = j * 52,
          h = 15 + rand() * 19;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 48, y + 4);
        c.lineTo(x + 64, y + 39);
        c.lineTo(x + 21, y + 39 + h);
        c.lineTo(x - 3, y + 42);
        c.closePath();
        c.fillStyle = rand() < 0.48 ? "#20172138" : "#6c666422";
        c.fill();
        stroke("#261d239e", 3, x + 21, y + 39 + h, 43, -h);
        stroke("#ffebce85", 1.3, x + 21, y + 35 + h, 43, -h);
      }
  } else if (kind === "brick") {
    for (let j = 0; j < 20; j++) {
      stroke("#201c1cb5", 6, 0, j * 51.2, size, 0);
      for (let i = -1; i < 10; i++) {
        const x = 102.4 * (i + 0.5 * (j % 2));
        stroke("#201c1cb5", 5, x, j * 51.2, 0, 51.2);
        c.fillStyle = rand() < 0.5 ? "#280e0d41" : "#fffffa20";
        c.fillRect(x + 2, j * 51.2 + 4, 98, 45);
      }
    }
  } else if (kind === "horn") {
    for (let i = 0; i < 360; i++) {
      const x = rand() * size,
        y = rand() * size;
      const h = rand() ** 3 * 370;
      stroke("#291b1894", 1 + rand() * 4, x, y, 0.038 * h, h);
      stroke("#fff2dd76", 2, x + 4, y, 0.038 * h, h * 0.86);
    }
    for (let j = 0; j < 16; j++) {
      const x = rand() * size,
        y = rand() * size;
      for (let k = 0; k < 4; k++) {
        stroke("#100906cb", 5 - k, x + k * 9, y, 98, -84);
        stroke("#ffdfa19c", 2, x + k * 9 + 4, y, 98, -84);
      }
    }
  } else {
    // Alternating plates. Rain carries verdigris from the nail heads.
    for (let j = 0; j < 5; j++) {
      const y = j * 204.8;
      for (let i = 0; i < 4; i++) {
        const x = i * 256 + (j % 2 ? 72 : 0);
        c.fillStyle = rand() < 0.5 ? "#48261628" : "#142b3c28";
        c.fillRect(x, y, 256, 205);
        stroke("#1e1914bb", 5, x, y, 0, 205);
        stroke("#ffe5b6b0", 2, x + 4, y, 0, 205);
        for (const n of [16, 238]) {
          trail(x + n, y + 25, 119 + rand() * 150);
          rivet(x + n, y + 25, 5.5);
          rivet(x + n, y + 179, 5.5);
        }
      }
      stroke("#1b1616b0", 5, 0, y, size, 0);
      stroke("#ffda9d99", 2, 0, y + 4, size, 0);
    }
    if (kind === "shutter") {
      for (const x of [51, 381, 643, 973]) {
        trail(x, 515, 410);
        trail(x, 18, 441);
      }
      const shade = c.createRadialGradient(512, 525, 39, 512, 525, 232);
      shade.addColorStop(0, "#140e0b21");
      shade.addColorStop(0.5, "#160d0bc7");
      shade.addColorStop(1, "#120e0c00");
      c.fillStyle = shade;
      c.fillRect(0, 0, size, size);
    }
  }
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size,
      y = rand() * size,
      length = 1 + rand() ** 5 * 28;
    stroke(i % 2 ? "#4d322083" : "#fff0ccab", 0.7 + rand() * 3, x, y, length, -length * rand());
  }
  const map = new CanvasTexture(tile);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  skin.map = skin.bumpMap = map;
  skin.bumpScale = kind === "scale" ? 0.26 : 0.14;
  skin.roughness =
    kind === "brick" ? 0.85 : kind === "scale" ? 0.57 : kind === "shutter" ? 0.68 : 0.49;
  return skin;
}
