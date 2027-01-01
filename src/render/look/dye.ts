import { type BufferAttribute, Color, Mesh, type Object3D } from "three";

/** The cloth colours the hunter is sculpted in, darkest first. See outfit.ts. */
const CLOTH = ["#213552", "#304865", "#455570"].map((c) => new Color(c));
const wool = CLOTH[0];
const tint = new Color();

/** How much light this colour holds of `base`, or 0 when it is another material. */
function share(c: Color, base: Color) {
  const k = c.b / base.b;
  const same = Math.abs(c.r - base.r * k) < 0.004 && Math.abs(c.g - base.g * k) < 0.004;
  return same && k > 0.4 && k < 1.6 ? k : 0;
}

/**
 * Dyes the cloth of a sculpted figure and leaves leather, brass, skin and hair alone. The sculpted
 * colours are kept, so the coat can be dyed again.
 */
export function dyeCloth(figure: Object3D, color: string) {
  const dye = new Color(color);
  figure.traverse((part) => {
    // The outline shares its shape with the coat, so it must not be dyed a second time.
    if (!(part instanceof Mesh) || part.name === "ghost") return;
    const shown = part.geometry.getAttribute("color") as BufferAttribute | undefined;
    if (!shown) return;
    part.userData.cloth ??= shown.clone();
    const first = part.userData.cloth as BufferAttribute;
    for (let i = 0; i < first.count; i++) {
      tint.fromBufferAttribute(first, i);
      for (const base of CLOTH) {
        const k = share(tint, base);
        if (!k) continue;
        // Trim stays as much lighter than the wool as it was sculpted.
        const light = (k * (base.r + base.g + base.b)) / (wool.r + wool.g + wool.b);
        shown.setXYZ(i, dye.r * light, dye.g * light, dye.b * light);
        break;
      }
    }
    shown.needsUpdate = true;
  });
}
