import { CanvasTexture, Color, Vector3 } from "three";

export const SKY = new Color("#8797a5");
export const STONE = "#535f6a";
export const GOLD = "#d9a441";
export const UP = new Vector3(0, 1, 0);

export function glow() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#fff");
  r.addColorStop(0.25, "#fffc");
  r.addColorStop(1, "#fff0");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
