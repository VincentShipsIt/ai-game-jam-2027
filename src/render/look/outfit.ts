import {
  BatchedMesh,
  BufferGeometry,
  GreaterDepth,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  PointLight,
  ReplaceStencilOp,
  ShaderMaterial,
  type Texture,
} from "three";
import { random } from "../../sim/boxes";
import { halo } from "./coast";
import { paint, Sculpt, tau } from "./sculpt";

const wool = "#213552",
  wax = "#304865",
  hem = "#455570",
  hide = "#684735",
  boot = "#352d2b",
  iron = "#252327",
  brass = "#dfac5e",
  hair = "#211f24";

/**
 * What is left of a figure behind stone: its glowing edge. The cloth marks every pixel it shows in,
 * and this draws only in the others, so it never covers the figure itself or the open view.
 */
export function ghost(parts: Mesh[]) {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthFunc: GreaterDepth,
    stencilWrite: true,
    stencilFunc: NotEqualStencilFunc,
    stencilRef: 1,
    vertexShader: `#include <batching_pars_vertex>
    varying vec3 face,eye;
    void main(){
      #include <batching_vertex>
      vec4 seen=modelViewMatrix*batchingMatrix*vec4(position,1.);
      face=normalMatrix*mat3(batchingMatrix)*normal;
      eye=-seen.xyz;
      gl_Position=projectionMatrix*seen;
    }`,
    fragmentShader: `varying vec3 face,eye;
    void main(){
      float rim=1.-abs(dot(normalize(face),normalize(eye)));
      gl_FragColor=vec4(mix(vec3(.25,.45,.7),vec3(1.,.82,.5),rim),.22+.6*rim*rim);
      #include <colorspace_fragment>
    }`,
  });
  // One draw call for the whole figure. Its parts only lend their shape and their place.
  const shapes = parts.map((part) => {
    const shape = new BufferGeometry();
    const { attributes } = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    return shape
      .setAttribute("position", attributes.position)
      .setAttribute("normal", attributes.normal);
  });
  const corners = shapes.reduce((sum, shape) => sum + shape.attributes.position.count, 0);
  const mesh = new BatchedMesh(parts.length, corners, 0, material);
  mesh.frustumCulled = mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  mesh.renderOrder = 5;
  const ids = shapes.map((shape) => mesh.addInstance(mesh.addGeometry(shape)));
  return {
    mesh,
    follow(visible: boolean) {
      mesh.visible = visible;
      if (visible) for (const [i, id] of ids.entries()) mesh.setMatrixAt(id, parts[i].matrixWorld);
    },
  };
}

/** Where this cloth shows, the outline behind stone stays away. Draw it after the stone, or stone in
 * front of the cloth would keep the mark. */
export function noOutline<M extends Material>(cloth: M) {
  cloth.stencilWrite = true;
  cloth.stencilRef = 1;
  cloth.stencilZPass = ReplaceStencilOp;
  return cloth;
}

/** Keep the facets of the painted coat, with a softer grazing highlight over the folds.
 * Clone the material so wet cloth never changes the paint on the cliffs or the giant. */
export function oilskin() {
  const m = paint().clone();
  m.roughness = 0.9;
  noOutline(m);
  // At speed the edge of the figure lights up, so it stands out from dark stone.
  const rush = { value: 0 };
  m.userData.rush = rush;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.rush = rush;
    const varying = "varying vec3 clothNormal;\n";
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        "#include <normal_vertex>",
        "#include <normal_vertex>\nclothNormal=normalize(transformedNormal);",
      );
    shader.fragmentShader =
      `uniform float rush;\n${varying}` +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 fold=normalize(clothNormal);
      float rim=1.-min(1.,abs(dot(fold,normalize(vViewPosition))));
      float sky=smoothstep(-.4,.75,fold.y);
      // Keep the backlight on the silhouette. Grazing specular on
      // the broad tails would otherwise turn the fabric silver.
      outgoingLight-=.91*reflectedLight.directSpecular;
      outgoingLight+=vec3(.38,.47,.59)*pow(rim,10.)*(.12+.54*sky);
      outgoingLight+=vec3(.72,.88,1.)*pow(rim,2.2)*rush*.95;
      outgoingLight+=diffuseColor.rgb*(.14+.3*rush);
      #include <opaque_fragment>`,
      );
  };
  return m;
}

export function coat(material: Material) {
  const s = new Sculpt();
  // Hips are the origin. A close-fitting yoke sits above the folded hood.
  s.loft(
    wool,
    [
      [-0.12, 0.19, 0.15],
      [0, 0.215, 0.157],
      [0.12, 0.195, 0.145],
      [0.18, 0.216, 0.16],
      [0.24, 0.21, 0.157],
      [0.41, 0.275, 0.18],
      [0.52, 0.275, 0.16],
      [0.58, 0.13, 0.115],
      [0.585, 0, 0],
    ],
    16,
  );
  s.loft(hide, [
    [0.037, 0.224, 0.17],
    [0.055, 0.231, 0.173],
    [0.12, 0.219, 0.164],
    [0.126, 0.21, 0.155],
  ]);
  for (const side of [-1, 1]) {
    s.grid(2, 12, (u, v) => {
      const x = (v - 0.5) * 0.39 + (u - 0.5) * 0.078,
        y = 0.065 + v * 0.49 - (u - 0.5) * 0.055;
      const z = side * (0.191 + 0.017 * v - 0.049 * (2 * v - 1) ** 2);
      return [[-x, y, z], u === 0 ? "#845d43" : hide];
    });
    s.oval(boot, [side * 0.222, 0.071, 0.015], 0.074, 0.095, 0.105);
    s.oval(brass, [side * 0.24, 0.097, 0.083], 0.019, 0.019, 0.016);
  }
  for (const side of [-1, 1]) {
    s.sweep(
      brass,
      [
        [side * 0.041 - 0.036 - 0.032, 0.307 - side * 0.035, -0.21, 0.009],
        [side * 0.041 + 0.036 - 0.032, 0.377 - side * 0.035, -0.21, 0.009],
      ],
      4,
    );
    s.sweep(
      brass,
      [
        [side * 0.036 - 0.041 - 0.032, 0.377 + side * 0.035, -0.21, 0.009],
        [side * 0.036 + 0.041 - 0.032, 0.307 + side * 0.035, -0.21, 0.009],
      ],
      4,
    );
  }
  s.loft(wax, [
    [0.465, 0.26, 0.167],
    [0.524, 0.314, 0.181],
    [0.59, 0.18, 0.16],
    [0.616, 0.138, 0.14],
  ]);
  s.loft(wool, [
    [0.322, 0.056, 0.052, 0, -0.157],
    [0.42, 0.155, 0.095, 0, -0.149],
    [0.506, 0.222, 0.12, 0, -0.116],
    [0.59, 0.186, 0.1, 0, -0.09],
    [0.616, 0.148, 0.08, 0, -0.068],
  ]);
  s.sweep(hem, [
    [-0.21, 0.552, -0.132, 0.014],
    [-0.148, 0.493, -0.21, 0.022],
    [0, 0.443, -0.247, 0.018],
    [0.15, 0.501, -0.208, 0.022],
    [0.214, 0.563, -0.12, 0.014],
  ]);
  s.loft(boot, [
    [0.543, 0.137, 0.134],
    [0.632, 0.128, 0.129],
    [0.655, 0.105, 0.113],
  ]);
  return s.mesh(material);
}

export function head(material: Material) {
  const s = new Sculpt(),
    rand = random(9);
  const skin = "#b97b56";
  s.loft(skin, [
    [-0.08, 0.085, 0.084],
    [0.034, 0.093, 0.095],
    [0.048, 0.08, 0.102, 0, 0.033],
    [0.109, 0.115, 0.127, 0, 0.019],
    [0.207, 0.13, 0.131],
    [0.305, 0.084, 0.085],
  ]);
  s.oval(skin, [0, 0.134, 0.139], 0.023, 0.036, 0.027);
  for (const side of [-1, 1]) {
    s.oval(skin, [side * 0.119, 0.14, 0.006], 0.021, 0.038, 0.026);
    s.oval(iron, [side * 0.051, 0.166, 0.137], 0.031, 0.008, 0.007);
    s.oval(hair, [side * 0.103, 0.188, 0.071], 0.023, 0.054, 0.036);
  }
  s.oval(hair, [0, 0.209, -0.018], 0.149, 0.159, 0.168, 15);
  for (let i = 0; i < 34; i++) {
    const a = rand() * tau;
    const x = Math.sin(a) * 0.11,
      y = 0.219 + 0.099 * Math.cos(a) - rand() * 0.044;
    const z = 0.065 - rand() * 0.13;
    s.sweep(
      i % 3 ? "#242530" : "#36343a",
      [
        [x, y, z, 0.049],
        [x + 0.025, y + 0.025, z - 0.085, 0.046],
        [x + 0.045, y + 0.021, z - 0.127, 0.024],
        [x + 0.057 + rand() * 0.031, y + 0.011 + rand() * 0.031, z - 0.157 - rand() * 0.045, 0],
      ],
      5,
    );
  }
  return s.mesh(material);
}

/** Two separate tails. The front opening clears the raised thigh. */
export function tail(side: number, material: Material) {
  const s = new Sculpt();
  s.grid(16, 7, (u, v) => {
    const a = 0.1 + u * (Math.PI - 0.12) + (0.67 - 0.75 * u) * v;
    const fold = 1 + Math.sin(7 * a + 0.45 * v) * 0.14 * v;
    const x = side * Math.sin(a) * (0.215 + 0.23 * v) * fold;
    const y = 0.066 - v * (0.691 - 0.13 * Math.cos(a) + 0.045 * Math.sin(a * 5));
    const z = Math.cos(a) * (0.152 + 0.194 * v) * fold - 0.29 * v * v;
    return [[x, y, z], v === 1 ? hem : wool, 0.88 + Math.cos(a * 7) * 0.29];
  });
  return s.mesh(material);
}

export function limb(leg: boolean, lower: boolean, material: Material) {
  const s = new Sculpt();
  // The animation scales each section between its two joint centres along +Y.
  if (leg) {
    if (lower) {
      s.loft(boot, [
        [-0.08, 0.081, 0.081],
        [0.06, 0.099, 0.099],
        [0.14, 0.097, 0.1],
        [0.17, 0.085, 0.09],
        [0.42, 0.092, 0.099],
        [0.78, 0.068, 0.071],
        [1, 0.074, 0.08],
      ]);
      for (const y of [0.12, 0.4, 0.73])
        s.loft(hide, [
          [y, 0.098 - y * 0.026, 0.109 - y * 0.032],
          [y + 0.062, 0.1 - y * 0.026, 0.109 - y * 0.032],
        ]);
    } else {
      s.loft("#343441", [
        [-0.12, 0.11, 0.105],
        [0.32, 0.128, 0.115],
        [0.64, 0.1, 0.092],
        [0.78, 0.108, 0.107],
        [0.87, 0.092, 0.094],
        [0.95, 0.104, 0.101],
        [1.08, 0.069, 0.073],
      ]);
    }
  } else if (lower) {
    s.loft(wax, [
      [-0.1, 0.08, 0.082],
      [0.14, 0.093, 0.096],
      [0.26, 0.085, 0.09],
      [0.38, 0.096, 0.097],
      [0.41, 0.07, 0.07],
    ]);
    s.loft(boot, [
      [0.37, 0.097, 0.096],
      [0.49, 0.088, 0.09],
      [0.86, 0.057, 0.06],
      [1, 0.055, 0.05],
    ]);
    for (const y of [0.42, 0.78])
      s.loft(hide, [
        [y, 0.118 - y * 0.066, 0.118 - y * 0.066],
        [y + 0.077, 0.118 - y * 0.066, 0.118 - y * 0.066],
      ]);
  } else {
    s.loft(wax, [
      [-0.29, 0, 0],
      [-0.19, 0.084, 0.083],
      [0.04, 0.126, 0.126],
      [0.29, 0.115, 0.118],
      [0.5, 0.095, 0.099],
      [0.56, 0.105, 0.11],
      [0.73, 0.086, 0.093],
      [0.87, 0.098, 0.092],
      [1.1, 0.075, 0.075],
      [1.16, 0, 0],
    ]);
  }
  return s.mesh(material);
}

export function extremity(foot: boolean, material: Material) {
  const s = new Sculpt();
  if (foot) {
    s.loft(boot, [
      [-0.105, 0.09, 0.16, 0, 0.061],
      [-0.065, 0.093, 0.167, 0, 0.066],
      [-0.02, 0.087, 0.152, 0, 0.065],
      [0.05, 0.075, 0.088],
      [0.12, 0.073, 0.075],
    ]);
    s.loft(iron, [
      [-0.126, 0, 0, 0, 0.066],
      [-0.122, 0.094, 0.169, 0, 0.066],
      [-0.094, 0.095, 0.172, 0, 0.065],
    ]);
  } else {
    s.oval(boot, [0, 0, 0], 0.066, 0.077, 0.079);
    for (let i = 0; i < 4; i++)
      s.oval(iron, [0.034, (i - 1.5) * 0.028, 0.018], 0.037, 0.02, 0.062, 6);
  }
  return s.mesh(material);
}

/** One hooked blade from the shipyard, along +y from the fist. Plain on purpose: its look comes later. */
export function hookBlade(material: Material) {
  const s = new Sculpt();
  s.loft(boot, [
    [-0.17, 0, 0],
    [-0.16, 0.032, 0.036],
    [0.14, 0.03, 0.034],
  ]);
  for (const y of [-0.15, 0.14])
    s.loft(brass, [
      [y - 0.025, 0.03, 0.035],
      [y - 0.015, 0.052, 0.06],
      [y + 0.02, 0.05, 0.058],
      [y + 0.03, 0.03, 0.035],
    ]);
  s.loft(
    "#c9d4df",
    [
      [0.15, 0.02, 0.075],
      [0.5, 0.03, 0.12],
      [0.85, 0.028, 0.13, 0, 0.03],
      [1.1, 0.02, 0.09, 0, 0.11],
      [1.24, 0.008, 0.03, 0, 0.26],
      [1.27, 0, 0, 0, 0.34],
    ],
    4,
  );
  return s.mesh(material);
}
/** How far the edge reaches from the fist. */
export const BLADE = 1.2;

/** The winch on the belt: a cable drum on its side, between two bronze cheeks. */
export function winch(material: Material) {
  const s = new Sculpt();
  const disc = (y: number, r: number, h: number, color: string) =>
    s.loft(
      color,
      [
        [y - h, 0, 0],
        [y - h, r, r],
        [y + h, r, r],
        [y + h, 0, 0],
      ],
      12,
    );
  disc(-0.085, 0.15, 0.016, brass);
  disc(0.085, 0.15, 0.016, brass);
  disc(0, 0.105, 0.075, "#1b2433");
  disc(0.115, 0.045, 0.025, iron);
  const mesh = s.mesh(material);
  mesh.rotation.z = Math.PI / 2;
  const belt = new Group();
  const strap = new Sculpt();
  strap.loft(
    boot,
    [
      [-0.035, 0.232, 0.172],
      [-0.035, 0.244, 0.184],
      [0.035, 0.244, 0.184],
      [0.035, 0.232, 0.172],
    ],
    12,
  );
  belt.add(mesh, strap.mesh(material));
  mesh.position.set(-0.29, 0, 0.02);
  return { belt, drum: mesh };
}

export function lantern(material: Material, map: Texture) {
  const lamp = new Group(),
    cage = new Sculpt();
  cage.sweep(brass, [
    [-0.051, -0.108, 0, 0.01],
    [-0.047, -0.034, 0, 0.01],
    [0, 0, 0, 0.012],
    [0.047, -0.034, 0, 0.01],
    [0.051, -0.108, 0, 0.01],
  ]);
  cage.loft(
    brass,
    [
      [-0.14, 0.082, 0.082],
      [-0.123, 0.091, 0.091],
      [-0.089, 0.054, 0.054],
      [-0.069, 0.031, 0.031],
      [-0.062, 0, 0],
    ],
    8,
  );
  for (const y of [-0.285, -0.224, -0.15])
    cage.loft(
      brass,
      [
        [y, 0.081, 0.081],
        [y + 0.012, 0.085, 0.085],
      ],
      8,
    );
  for (let i = 0; i < 6; i++) {
    const x = 0.074 * Math.sin((i * tau) / 6),
      z = 0.074 * Math.cos((i * tau) / 6);
    cage.sweep(
      brass,
      [
        [x, -0.278, z, 0.007],
        [x, -0.129, z, 0.007],
      ],
      4,
    );
  }
  const fire = new Sculpt();
  fire.oval("#fff2ac", [0, -0.208, 0], 0.082, 0.109, 0.082);
  const flame = new Mesh(fire.geometry(), new MeshBasicMaterial({ color: "#ffdf81", fog: false }));
  flame.material.color.multiplyScalar(3.2);
  const shine = halo(map, 0.41, "#ff921c");
  shine.position.set(0, -0.207, -0.096);
  const light = new PointLight("#ffab41", 0.46, 6, 1.15);
  light.position.set(0.03, -0.21, -0.105);
  lamp.add(cage.mesh(material), flame, shine, light);
  lamp.position.set(0.242, 0.081, -0.213);
  return lamp;
}
