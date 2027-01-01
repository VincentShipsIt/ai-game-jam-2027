import { InstancedMesh, type Material, type Mesh, Object3D, Vector3 } from "three";
import { type Box, random } from "../../sim/boxes";
import { smooth } from "../../sim/giant";
import { type Point, Sculpt, tau } from "./sculpt";

const ivory = "#fff3dd",
  ash = "#b5b5af",
  wet = "#414f4b";

/** The elbow overlaps both bones. The wrist ends inside the heel of the hand. */
export function arm(s: Sculpt, h: Vector3, fore: boolean, side: number) {
  const rand = random(fore ? 261 : 77);
  // From the wrist to the elbow, or the elbow to the shoulder.
  const stations = [
    [-h.y - 2.8, 0],
    [-h.y - 1.6, 0.69],
    [-h.y, 0.86],
    [-h.y + 2, 0.92],
    [-16, 0.91],
    [-14, fore ? 0.86 : 0.99],
    [-12.5, 0.87],
    [-11, 0.86],
    [-8, fore ? 0.84 : 0.94],
    [-3, 0.92],
    [3, 0.99],
    [9, 1.035],
    [15, 1.05],
    [19, 0.99],
    [21, 0.94],
    [23, 0.77],
    [24.6, 0.48],
    [25, 0],
  ];
  s.grid(
    24,
    stations.length - 1,
    (u, v, i, j) => {
      const [y, width] = stations[j];
      const a = u * tau;
      const sine = Math.sin(a),
        cosine = Math.cos(a);
      const flute = Math.sin(6 * a + v * 3) + 0.6 * Math.cos(9 * a - v * 4);
      const chip = i % 24 === 0 ? 0 : rand() - 0.5;
      const r = width * (1 + 0.037 * flute + 0.079 * chip);
      const curve = Math.sin(Math.PI * v);
      return [
        [h.x * sine * r + side * 0.51 * curve, y + chip * width, h.z * cosine * r - 0.58 * curve],
        cosine < -0.65 || flute < -0.91 ? ash : ivory,
        0.88 + 0.1 * flute + 0.19 * chip - 0.24 * Math.abs(2 * v - 1) ** 6,
      ];
    },
    3,
    true,
  );
}

/** When the forearm lies across the heel after a slam the two boxes overlap.
 * Flatten the wrist into the hand there, easing back to a round section as the arm rises. */
export function wrist(mesh: Mesh, fore: Box, hand: Box) {
  const pos = mesh.geometry.getAttribute("position");
  const rest = pos.clone();
  const p = new Vector3();
  let bent = false;
  return () => {
    const up = p.set(0, 1, 0).applyQuaternion(fore.quat).y;
    const weight = 1 - smooth((Math.abs(up) - 0.48) / 0.34);
    if (!weight && !bent) return;
    bent = weight > 0;
    for (let i = 0; i < pos.count; i++) {
      if (rest.getY(i) > -5) continue;
      p.fromBufferAttribute(rest, i);
      if (weight) {
        fore.toWorld(p, p);
        const dz = Math.abs(p.z - hand.pos.z) - hand.half.z;
        const dx = Math.abs(p.x - hand.pos.x) - hand.half.x;
        const blend = 1 - smooth((Math.max(dx, dz) - 1.8) / 4);
        const excess = Math.max(0, p.y - hand.pos.y - hand.half.y + 0.08);
        p.y -= weight * blend * excess;
        fore.toLocal(p, p);
      }
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  };
}

function limpet() {
  const s = new Sculpt();
  s.grid(6, 3, (u, _v, i, j) => {
    const a = tau * u,
      r = [1, 0.72, 0.44, 0.28][j];
    return [
      [r * Math.sin(a), r * Math.cos(a), [0, 0.77, 0.94, 0.46][j]],
      j === 3 ? "#171f20" : j === 0 ? "#82755a" : ivory,
      i % 2 ? 0.72 : 1.1,
    ];
  });
  return s.geometry();
}

const shell = limpet();

/** Three blunt digits share one walkable surface. The clefts open underneath. */
export function palm(h: Vector3, material: Material, side: number) {
  const s = new Sculpt(),
    rand = random(side > 0 ? 731 : 51);
  const shells = new InstancedMesh(shell, material, 54);
  const o = new Object3D();
  let count = 0;
  // Each cross section runs from one edge of the flat back around to the other.
  // The web narrows into a dark crease as the digits separate.
  // Length, spread and radius. Only the heel bevel and finger ends turn down.
  const sections = [
    [-h.z, 0.95, 1],
    [-10.6, 0.97, 1],
    [-9.7, 0.99, 1],
    [-6, 0.98, 1],
    [-3, 1, 1],
    [0, 1, 1],
    [2, 1, 1],
    [4.3, 1, 1],
    [6, 1, 1],
    [7.7, 1, 1],
    [8.4, 1, 0.97],
    [9.37, 1, 0.86],
    [10.23, 1, 0.66],
    [10.8, 1, 0.34],
    [h.z, 1, 0],
  ];
  const profile = [
    [-1, 1],
    [-0.81, 1],
    [-0.45, 1],
    [0, 1],
    [0.43, 1],
    [0.84, 1],
    [1, 1],
    [1, 0.68],
    [1, 0.3],
    [1, -0.15],
    [0.9, -0.63],
    [0.64, -0.91],
    [0.24, -1],
    [-0.21, -1],
    [-0.67, -0.94],
    [-0.92, -0.62],
    [-1, -0.22],
    [-1, 0.3],
    [-1, 0.67],
    [-1, 1],
  ];
  for (const finger of [-1, 0, 1]) {
    function at(i: number, j: number): Point {
      const [z, w, d] = sections[j],
        [x, y] = profile[i];
      const tip = Math.max(0, (z + 3) / 14);
      const round = Math.min(1, Math.max(0, (z - 1) / 7));
      const length = Math.abs(finger) * 0.46 + finger * side * 0.17;
      const angle = ((i - 3) * tau) / (profile.length - 1);
      const flat = y === 1 && z <= 7.7;
      const outside = Math.abs(x + 2 * finger) >= 2.99;
      const bevel = outside ? Math.max(0, y) * 0.16 : 0;
      const shoulder = outside ? 0.14 * (1 - round) * Math.max(0, y) ** 2 : 0;
      const px = flat ? x : x + (Math.sin(angle) - x) * round;
      const py = flat ? 1 : y + (Math.cos(angle) - y) * round;
      return [
        ((finger * 2 + px * (1 - bevel) * d * (flat ? 1 : 1 - 0.09 * tip)) * w * h.x) / 3,
        h.y * ((py - shoulder) * d - (1 - d) * 0.31),
        z - tip ** 3 * (length + 0.93 * Math.max(0, py) * d),
      ];
    }
    s.grid(profile.length - 1, sections.length - 1, (_u, _v, i, j) => {
      const p = at(i, j);
      const [x, y] = profile[i];
      const cleft = Math.abs(x + 2 * finger) < 2.5 && Math.abs(x) > 0.8;
      const seam = cleft ? Math.max(0, Math.min(1, (p[2] + 3) / 10)) * sections[j][2] ** 2 : 0;
      const stain = p[1] + rand() * 0.83;
      const color = stain < -2.05 ? wet : stain < -1.35 ? "#777348" : y < 0 ? ash : ivory;
      return [p, color, (0.81 + rand() * 0.29) * (1 - seam * (y === 1 ? 0.78 : 0.97))];
    });
    // The rear edge is the first place a hunter can board after calling a slam.
    s.grid(profile.length - 1, 1, (_u, v, i) => [
      v ? [(finger * 2 * h.x * 0.95) / 3, 0, -h.z] : at(i, 0),
      ash,
    ]);
    // Encrustations grow from the actual cut faces at the tide mark.
    for (let i = 0; i < 18; i++) {
      const t = rand() * 6,
        k = 9 + Math.floor(t),
        f = t % 1;
      const row = 11 + Math.floor(rand() * 3);
      const a = at(k, row),
        b = at(k + 1, row);
      const x = a[0] + (b[0] - a[0]) * f,
        y = a[1] + (b[1] - a[1]) * f,
        z = a[2] + (b[2] - a[2]) * f;
      const size = 0.1 + rand() * 0.23;
      o.position.set(x, y + 0.02, z - 0.02);
      o.scale.setScalar(size);
      o.rotation.set(0.49, (3 - t) * 0.37, rand() * tau);
      o.updateMatrix();
      shells.setMatrixAt(count++, o.matrix);
      const length = 0.47 + rand() * 1.64;
      s.grid(1, 3, (u, v) => [
        [
          x + u * 0.17 * (1 - v) + v * (3 - t) * 0.12,
          y + v * length,
          z + Math.sin(v * Math.PI) * 0.33 + 0.23 * v,
        ],
        v > 0.6 ? "#928645" : "#485134",
      ]);
    }
  }
  const mesh = s.mesh(material);
  // Project each face along its strongest normal so the stone never smears around the tips.
  mesh.geometry = mesh.geometry.toNonIndexed();
  mesh.geometry.computeVertexNormals();
  const { position, normal, uv } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i)),
      y = Math.abs(normal.getY(i)),
      z = Math.abs(normal.getZ(i));
    uv.setXY(
      i,
      (x > y && x > z ? position.getZ(i) : position.getX(i)) / 6,
      (y >= x && y > z ? position.getZ(i) : position.getY(i)) / 6,
    );
  }
  mesh.add(shells);
  return mesh;
}
