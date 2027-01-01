import { DoubleSide, type MeshStandardMaterial } from "three";
import { Debris } from "../effects";
import { STONE } from "../shapes";
import { Sculpt, tau } from "./sculpt";

/** Only impact debris gets the split, pale bands. A separate pool leaves
 * the hunter's strike fragments and the indoor splinters unchanged. */
export function fallingSlate() {
  const chips = new Debris(96, STONE, 30);
  const shale = new Sculpt();
  const cut = [1, 0.72, 1.05, 0.78, 0.92, 0.6];
  const bands = ["#182332", "#33404a", "#81969b", "#192531", "#415661", "#9dabac", "#435360"];
  shale.grid(6, 6, (u, _v, i, j) => {
    const a = tau * u,
      r = cut[i % 6] * [0, 1.1, 1.06, 0.81, 0.94, 0.88, 0][j];
    const y = [-0.94, -0.66, -0.47, -0.31, 0.45, 0.6, 0.81][j];
    return [[r * Math.sin(a) + y * 0.18, y + 0.19 * Math.cos(a) * r, r * Math.cos(a)], bands[j]];
  });
  const mesh = chips.mesh;
  mesh.geometry.dispose();
  mesh.geometry = shale.geometry();
  const material = mesh.material as MeshStandardMaterial;
  material.vertexColors = true;
  material.side = DoubleSide;
  material.color.set("#ffffff");
  material.roughness = 0.38;
  return chips;
}
