import { BoxGeometry, type BufferAttribute, CanvasTexture, Color, Vector3 } from "three";

export const SKY = new Color("#8797a5");
export const STONE = "#b9b7aa";
export const BRONZE = "#3f7f72";
export const GOLD = "#d9a441";
export const UP = new Vector3(0, 1, 0);
const v = new Vector3();

/** Plain shapes in the colours of the approved look. The final art will replace these. */
export function rock(half: Vector3, rough: number) {
  const g = new BoxGeometry(half.x * 2, half.y * 2, half.z * 2, 3, 5, 3).toNonIndexed();
  const p = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The same corner always moves the same way, so the faces stay joined.
    const h = Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7) * 43758.5;
    const k = h - Math.floor(h);
    const corner =
      Math.abs(v.x) > half.x * 0.9 && Math.abs(v.z) > half.z * 0.9 ? 1 - rough * 0.16 : 1;
    p.setXYZ(
      i,
      v.x * corner + (k - 0.5) * rough,
      v.y + (((k * 7.3) % 1) - 0.5) * rough,
      v.z * corner + (((k * 3.1) % 1) - 0.5) * rough,
    );
  }
  g.computeVertexNormals();
  return g;
}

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
