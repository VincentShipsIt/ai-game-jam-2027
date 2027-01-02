import { DoubleSide, Group, type Material, MeshBasicMaterial, type Vector3 } from "three";
import type { Mood } from "../../sim/giant";
import { Sculpt, tau } from "./sculpt";

/** A single facial disc. Its two folds meet over the sound canal when the animal goes deaf. */
export function listeningHead(h: Vector3, hide: Material) {
  const group = new Group();
  group.scale.set(h.x / 10, h.y / 14, h.z / 10);
  const skull = new Sculpt();
  skull.loft(
    "#88918b",
    [
      [-12, 0, 0, 0, -1],
      [-10, 5, 5, 0, -1],
      [-6, 8.4, 6.4, 0, -2],
      [-1, 9.3, 6.5, 0, -3],
      [5, 9.4, 6.6, 0, -3.6],
      [10, 8.1, 6.7, 0, -3.6],
      [13, 6.2, 5.1, 0, -4],
      [14, 3, 3, 0, -4],
      [14, 0, 0, 0, -4],
    ],
    32,
  );
  skull.loft(
    "#aca997",
    [
      [-14, 0, 0, 0, 2],
      [-13.6, 4.2, 4.5, 0, 2],
      [-12.3, 6.7, 6, 0, 1.9],
      [-10, 8, 7.8, 0, 1],
      [-8.8, 7.6, 7.7, 0, 1],
      [-7.6, 6.8, 5.5, 0, -0.8],
      [-6, 0, 0],
    ],
    26,
  );
  skull.oval("#211e29", [0, -8.1, 2.4], 7.7, 2, 6.5, 28);
  for (const s of [-1, 1]) {
    skull.sweep(
      "#818a87",
      [
        [s * 6, 5, -4, 2.8],
        [s * 7, 1, -1, 3],
        [s * 7, -3, 1, 3],
        [s * 6, -6, 3, 2.6],
        [s * 4, -7, 4, 0],
      ],
      14,
    );
    skull.oval("#a4a493", [s * 3.1, -5.7, 5.2], 4.4, 3.65, 4.7, 20);
    skull.oval("#181b21", [s * 1.7, -4.75, 10.22], 0.64, 0.37, 0.31, 12);
    for (let i = 0; i < 18; i++) {
      const a = i * 0.88;
      const x = 3.55 + 1.6 * Math.cos(a),
        y = -6.1 + 1.35 * Math.sin(a);
      skull.sweep(
        i % 3 ? "#dfd0a6" : "#6c6860",
        [
          [s * x, y, 8.2, 0.15],
          [s * (x + 0.74), y - 0.24, 9.95, 0.104],
          [s * (x + 2.25), y - 1.28, 10, 0.06],
          [s * (x + 3.46), y - 3.1 - (i % 4) * 0.52, 9, 0.01],
        ],
        4,
      );
    }
    skull.sweep(
      "#e3d4b0",
      [
        [s * 6.2, -9.6, 5, 1.32],
        [s * 7, -8, 6.5, 1.36],
        [s * 7.9, -6.2, 7.4, 1.01],
        [s * 8.6, -4.3, 7.6, 0.6],
        [s * 8.85, -2, 7, 0],
      ],
      12,
    );
  }
  skull.loft(
    "#363c42",
    [
      [-6.3, 0, 0, 0, 9],
      [-5.7, 2.2, 1.3, 0, 9],
      [-4.7, 3.6, 1.7, 0, 8.9],
      [-3.4, 2.8, 1.5, 0, 8.5],
      [-3, 0, 0, 0, 8.4],
    ],
    20,
  );
  group.add(skull.mesh(hide));

  // A cut from the inner membrane over the rolled lip and around to the back of the skull.
  const rings: [number, number, string][] = [
    [0, 3.9, "#281e27"],
    [0.23, 4, "#582e32"],
    [0.36, 5.6, "#955242"],
    [0.4, 6, "#bf8563"],
    [0.46, 5.2, "#5a3739"],
    [0.58, 5.9, "#8d584d"],
    [0.65, 7.7, "#daaa80"],
    [0.69, 7.4, "#ac765d"],
    [0.74, 6.2, "#59383a"],
    [0.83, 6.6, "#926454"],
    [0.88, 8.4, "#e7cf9f"],
    [0.93, 8.8, "#d1c5a6"],
    [1, 7.5, "#afafa0"],
    [1.035, 5, "#8c958e"],
    [1.01, 2, "#868e88"],
    [0.92, -2, "#6e7977"],
    [0.65, -6, "#666e70"],
    [0, -6, "#53595c"],
  ];
  const ear = new Sculpt();
  ear.grid(64, rings.length - 1, (u, _v, _i, j) => {
    const a = u * tau;
    const [r, z, c] = rings[j];
    const y = Math.cos(a),
      x = Math.sin(a);
    const ripple = Math.sin(9 * a + r * 3) * 0.17 + Math.cos(5 * a - r * 4) * 0.26;
    const spread = 9.6 + 1.25 * y;
    const notch = 4.75 * Math.max(0, y) ** 12;
    return [
      [
        x * r * spread + 1.25 * Math.sin(a * 2 + 4 * r) * r * (1 - r) + 0.63 * (1 - r),
        1.2 + r * (y * (9.6 + 3.1 * y) - notch + ripple),
        z + r * (0.9 * y - 1.6 * x * x + ripple) + 1.4 * Math.sin(a * 2 + r * 6) * r * (1 - r),
      ],
      c,
      1 + 0.12 * Math.sin(a * 19 + r * 4),
    ];
  });
  ear.sweep(
    "#b68768",
    [
      [-5, -2, 5, 0.1],
      [-3.4, 0.4, 6.52, 0.89],
      [-2.8, 2.4, 6.9, 0.98],
      [-1.28, 4.2, 7.27, 0.83],
      [1.3, 4.7, 7, 0.68],
      [3.6, 4.1, 6.76, 0.49],
      [4.3, 2.7, 5.92, 0],
    ],
    12,
  );
  ear.sweep(
    "#976655",
    [
      [4.8, 2, 6, 0],
      [3.15, 0.42, 6.12, 1.21],
      [1.6, -0.51, 6.78, 1.42],
      [0.44, -1.76, 7.2, 1.22],
      [-1.1, -2.85, 7.4, 0.5],
      [-3.1, -3, 6, 0],
    ],
    12,
  );
  const disc = ear.mesh(hide);
  const rest = disc.geometry.attributes.position;
  const shut = rest.clone(),
    slack = rest.clone();
  for (let i = 0; i < rest.count; i++) {
    const x = rest.getX(i),
      y = rest.getY(i),
      z = rest.getZ(i);
    const lip = Math.max(0, Math.min(1, (z - 1) / 5));
    shut.setXYZ(i, x * (1 - 0.98 * lip), y - 1.6 * lip, z + 0.53 * lip);
    slack.setXYZ(i, x * (1 - 0.23 * lip), y - lip * (2 + 0.28 * y), z - 0.9 * lip);
  }
  disc.geometry.morphAttributes.position = [shut, slack];
  disc.updateMorphTargets();
  const heart = new Sculpt();
  heart.sweep(
    "#ffac47",
    [
      [-1.58, -0.52, 5.32, 0],
      [-1.21, 0.65, 5.6, 0.59],
      [-0.18, 1.83, 5.48, 0.78],
      [1.45, 2.1, 5.32, 0.56],
      [2.5, 1.36, 5.45, 0],
    ],
    12,
  );
  const light = heart.mesh(
    new MeshBasicMaterial({ side: DoubleSide, transparent: true, color: "#ffac4a" }),
  );
  light.castShadow = false;
  group.add(disc, light);
  function draw(mood: Mood, time: number) {
    const dead = mood === "dead",
      deaf = mood === "blind",
      asleep = mood === "asleep";
    const closed = dead ? 0 : deaf ? 1 : asleep ? 0.55 : 0.035 * (1 + Math.sin(time * 2));
    disc.morphTargetInfluences![0] = closed;
    disc.morphTargetInfluences![1] = dead ? 1 : 0;
    light.visible = !dead;
    light.scale.x = 1 - closed;
    light.material.opacity = deaf ? 0.04 : asleep ? 0.34 : 0.95 + 0.05 * Math.sin(time * 3);
  }
  return { group, draw };
}
