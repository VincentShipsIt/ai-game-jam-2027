import { type BufferGeometry, Matrix4, type Mesh, type SkinnedMesh, Vector3 } from "three";
import type { Box } from "../../sim/boxes";
import { clamp, ss } from "./breakpalm-form";

/** The hand turns around a point inside the heel. Compress the loose skin
 * in hand space, so the wrist can lie across a tilted palm or a level one. */
export function wrist(mesh: Mesh, fore: Box, hand: Box) {
  const pos = mesh.geometry.getAttribute("position");
  const rest = pos.clone();
  const toHand = new Matrix4(),
    toFore = new Matrix4();
  const p = new Vector3();
  let bent = false;
  return () => {
    toHand.makeRotationFromQuaternion(hand.quat).setPosition(hand.pos).invert();
    toFore.makeRotationFromQuaternion(fore.quat).setPosition(fore.pos);
    toHand.multiply(toFore);
    const weight = ss(0.82, 0.48, Math.abs(toHand.elements[5]));
    if (!weight && !bent) return;
    bent = weight > 0;
    toFore.copy(toHand).invert();
    for (let i = 0; i < pos.count; i++) {
      if (rest.getY(i) > -5) continue;
      p.fromBufferAttribute(rest, i);
      if (weight) {
        p.applyMatrix4(toHand);
        const edge = Math.max(Math.abs(p.x) - hand.half.x, Math.abs(p.z) - hand.half.z);
        const press = weight * ss(5.8, 1.8, edge);
        p.y += press * (clamp(p.y, -hand.half.y + 0.12, hand.half.y - 0.08) - p.y);
        p.applyMatrix4(toFore);
      }
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  };
}

/** Curl both phalanges around their flexion creases. The same deformation
 * runs through the hide, nail bed and horn, leaving the plate seated.
 * The resting geometry stays shared until a hand first moves. */
export function grip(mesh: SkinnedMesh, rest: BufferGeometry, hands: Box[]) {
  const ranges = hands.map((hand) =>
    rest.userData.parts.find((part: { name: string }) => part.name === hand.name),
  );
  const last = [0, 0],
    braced = [0, 0];
  const p = rest.attributes.position,
    n = rest.attributes.normal;
  return (side: 0 | 1, curl: number, brace = 0) => {
    const t = clamp(curl);
    if (last[side] === t && braced[side] === brace) return;
    braced[side] = brace;
    last[side] = t;
    if (mesh.geometry === rest) mesh.geometry = rest.clone();
    const { position, normal } = mesh.geometry.attributes;
    const { from, to } = ranges[side];
    // Two tangent arcs keep the inside radius positive even at full
    // flexion. Past the nail bed the claw follows the last tangent rigidly.
    const first = 0.83 * t,
      second = 0.86 * t;
    const r1 = t ? 4.5 / first : 0;
    const r2 = t ? 4.3 / second : 0;
    const jointY = r1 * (Math.cos(first) - 1);
    const jointZ = 5 + r1 * Math.sin(first);
    for (let i = from; i < to; i++) {
      const z = p.getZ(i);
      if (z <= 5) continue;
      const y = p.getY(i);
      const angle = first * clamp((z - 5) / 4.5) + second * clamp((z - 9.5) / 4.3);
      const co = Math.cos(angle),
        si = Math.sin(angle);
      const tip = Math.max(0, z - 13.8);
      const cy = z < 9.5 ? r1 * (co - 1) : jointY + r2 * (co - Math.cos(first));
      const cz = z < 9.5 ? 5 + r1 * si : jointZ + r2 * (si - Math.sin(first));
      // The hide on the back rolls forward under the bronze before
      // turning down with the finger. Keep the pad and nail free to curl.
      const tuck = ss(0, 4.7, y) * ss(13.9, 10.3, z);
      const drop = y - (cy + y * co - tip * si);
      // Spread the knuckles of the weight-bearing hand, leaving the
      // ground contact, outer silhouette and the plate seat in place.
      const x = p.getX(i),
        span = Math.abs(x);
      const spread = brace * ss(6, 16, z) * ss(2, 7, span) * ss(11, 9, span);
      const press = brace * ss(10, 17, z) * ss(-5, -3, y);
      position.setXYZ(
        i,
        x + Math.sign(x) * 0.42 * spread,
        t ? y - drop * (1 - tuck) : y - 0.42 * press,
        t ? cz + y * si + tip * co : z,
      );
      const ny = n.getY(i),
        nz = n.getZ(i);
      const bend = angle * (1 - tuck);
      const c = tuck ? Math.cos(bend) : co,
        s = tuck ? Math.sin(bend) : si;
      normal.setXYZ(i, n.getX(i), ny * c - nz * s, nz * c + ny * s);
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}
