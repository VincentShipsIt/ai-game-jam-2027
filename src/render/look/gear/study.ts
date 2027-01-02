import {
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { random } from "../../../sim/boxes";
import { sky } from "../../storm";
import { coat, extremity, head, limb, oilskin, tail } from "../outfit";
import { shelf } from "../reef";
import { paint, Sculpt } from "../sculpt";
import { coat as armour } from "./coats";
import { kinds } from "./kinds";
import { knives } from "./knives";
import { lance } from "./lance";
import { sword } from "./sword";
import { trophy } from "./trophies";

// /gear.html?piece=trophy&outline&phone or ?piece=coat&view=raised
// /gear.html?piece=knives&view=side&kind=salt&level=5 or view=mist|full|sky|rock|swing&phase=0.5
const query = new URLSearchParams(location.search);
const view = query.get("view") ?? "mist";
const raw = query.get("piece") === "trophy";
const outline = query.has("outline")
  ? new MeshBasicMaterial({ color: "#16212c", side: DoubleSide })
  : undefined;
const dressed = query.get("piece") === "coat";
const raised = dressed && view === "raised";
const showWeapon = !dressed || query.has("sword");
const pole = query.get("piece") === "lance";
const paired = query.get("piece") === "knives";
const level = Number(query.get("level") ?? 5);
const phase = Number(query.get("phase") ?? 0);
const selected = kinds.filter((k) => !query.has("kind") || k.id === query.get("kind"));
const canvas = document.querySelector("canvas")!;
const renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true });
const scene = new Scene();
const sun = new DirectionalLight("#ffebcf", 3.1);
sun.position.set(-4, 7, 9);
scene.add(new HemisphereLight("#d3e6ff", "#958b88", 2.05), sun);
scene.background = new Color(view === "side" ? "#f6ead6" : view === "rock" ? "#262f36" : "#d2d7df");
if (view === "sky") {
  const clouds = sky();
  clouds.material.uniforms.fog.value = new Color("#e8f4ff");
  clouds.material.uniforms.calm.value = 1;
  scene.add(clouds);
} else if (view === "rock") {
  const cliff = new Sculpt(),
    rand = random(41);
  for (let i = 0; i < 140; i++) shelf(cliff, null, rand() * 30 - 15, rand() * 18 - 9, rand);
  const rock = cliff.mesh(paint());
  rock.rotation.x = Math.PI / 2;
  rock.position.z = -3;
  scene.add(rock);
}
const material = oilskin();
const up = new Vector3(0, 1, 0);
type Equipment = ReturnType<typeof sword> | ReturnType<typeof knives>;
function hunter(item: Equipment, kit?: ReturnType<typeof armour>) {
  const body = new Group();
  const torso = coat(material);
  torso.position.y = 0.87;
  torso.rotation.y = Math.PI;
  body.add(torso);
  const hair = head(material);
  hair.position.y = 1.432;
  hair.rotation.y = Math.PI;
  body.add(hair);
  if (showWeapon && "root" in item) {
    const held = item.root;
    held.rotation.set(0, Math.PI / 2, -0.49, "ZXY");
    held.position.set(0.447, 1.08, -0.13);
    if (view === "swing") {
      if (pole) {
        held.rotation.set(-0.31 - 1.42 * phase, Math.PI, 0.41, "ZXY");
        held.position.set(0.2, 1.16, -0.32 - 0.21 * phase);
      } else {
        held.rotation.set(0.36 - 2.14 * phase, Math.PI, -0.32, "ZXY");
        held.position.set(0.18 - 0.26 * phase, 1.64 - 0.48 * phase, -0.42 - 0.2 * phase);
      }
    }
    body.add(held);
  }
  function fit(piece: Group, a: Vector3, b: Vector3) {
    piece.position.copy(a);
    piece.scale.y = -a.distanceTo(b);
    piece.quaternion.setFromUnitVectors(up, a.clone().sub(b).normalize());
    body.add(piece);
  }
  function segment(leg: boolean, lower: boolean, a: Vector3, b: Vector3) {
    const mesh = limb(leg, lower, material);
    mesh.position.copy(a);
    mesh.scale.y = a.distanceTo(b);
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    body.add(mesh);
  }
  for (const sign of [-1, 1]) {
    const skirt = tail(sign, material);
    skirt.position.y = 0.87;
    skirt.rotation.y = Math.PI;
    if (kit) skirt.rotation.set(view === "stride" ? 0.7 : 0.12, Math.PI, sign * 0.04, "YXZ");
    body.add(skirt);
    const plates = sign === 1 ? kit?.right : kit?.left;
    const knee = new Vector3((kit ? 0.214 : 0.162) * sign, 0.514, -0.055);
    const foot = extremity(true, material);
    foot.position.set((kit ? 0.263 : 0.213) * sign, 0.126, 0);
    foot.rotation.y = Math.PI - 0.18 * sign;
    body.add(foot);
    segment(true, false, new Vector3(0.115 * sign, 0.87, 0), knee);
    segment(true, true, knee, foot.position);
    const hand = extremity(false, material);
    if ("left" in item) {
      const blade = (sign === 1 ? item.right : item.left).root;
      const swing = view === "swing";
      hand.position.set(sign * 0.421, swing ? 1.49 - 0.55 * phase : 0.985, swing ? -0.405 : -0.12);
      blade.position.copy(hand.position);
      blade.rotation.set(
        0,
        (sign * Math.PI) / 2,
        -sign * (swing ? 0.33 + 2.18 * phase : 2.46),
        "ZXY",
      );
      body.add(blade);
    } else if (raised) hand.position.set(0.426 * sign, 1.959, -0.264);
    else if (!showWeapon) hand.position.set(0.41 * sign, 0.832, -0.061);
    else if (sign === 1) hand.position.copy(item.root.position);
    else if (view === "swing") item.root.localToWorld(hand.position.copy(item.grip2.position));
    else hand.position.set(-0.347, 0.844, -0.061);
    const shoulder = new Vector3(0.24 * sign, 1.34, 0);
    const elbow = shoulder.clone().lerp(hand.position, 0.5);
    elbow.x += sign * 0.097;
    elbow.y -= view === "swing" ? 0.156 : sign === 1 ? 0.193 : 0.038;
    elbow.z += 0.105;
    if (!showWeapon) elbow.set(0.407 * sign, 1.116, 0.044);
    if (raised) elbow.set(0.484 * sign, 1.604, -0.19);
    if (plates) {
      plates.shoulder.position.copy(shoulder);
      if (raised) {
        plates.shoulder.position.z = 0.131;
        plates.shoulder.rotation.x = 0.39;
      }
      body.add(plates.shoulder);
      fit(plates.shin, knee, foot.position);
      fit(plates.forearm, elbow, hand.position);
    }
    segment(false, false, shoulder, elbow);
    segment(false, true, elbow, hand.position);
    body.add(hand);
  }
  return body;
}

for (const [i, kind] of selected.entries()) {
  const offset = i - (selected.length - 1) / 2;
  if (raw) {
    const piece = trophy(kind.id, outline ?? paint());
    piece.position.x = offset * 0.96;
    piece.rotation.y = Number(query.get("turn") ?? 0);
    scene.add(piece);
    continue;
  }
  const item = (paired ? knives : pole ? lance : sword)(kind.id, level, material);
  if (view === "side" && !dressed) {
    const models = "left" in item ? [item.left, item.right] : [item];
    for (const [j, model] of models.entries()) {
      model.root.rotation.set(0, Math.PI / 2, -Math.PI / 2, "ZXY");
      model.root.position.set(
        paired ? -0.49 : pole ? -0.58 : -0.87,
        (paired ? 0.087 - j * 0.343 : pole ? 0.02 : -0.08) - offset * 0.76,
        0,
      );
      scene.add(model.root);
    }
  } else {
    const figure = hunter(item, dressed ? armour(kind.id, level, material) : undefined);
    figure.position.x = paired
      ? offset * (view === "swing" ? 3.06 : 2.78)
      : offset * 1.94 - (view === "swing" ? 0 : 0.49);
    if (!showWeapon) {
      figure.position.x = offset * 1.52;
      if (view === "side") figure.rotation.y = Math.PI / 2;
    }
    scene.add(figure);
  }
}
function render() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(w, h, false);
  const b = raw
      ? Math.max(0.51, (0.49 * selected.length * h) / w) * (query.has("phone") ? 4 : 1)
      : Math.max(0.38 * selected.length, ((paired ? 0.685 : pole ? 1.54 : 1.34) * h) / w),
    a = (b * w) / h;
  const swinging = view === "swing";
  const [fov, height] = !showWeapon
    ? [17, 1.04]
    : paired
      ? swinging
        ? [31, 1.32]
        : [27, 0.93]
      : swinging
        ? [29, 1.8]
        : view === "full"
          ? [24, 1.56]
          : [22, 1.45];
  const camera =
    raw || (view === "side" && !dressed)
      ? new OrthographicCamera(-a, a, b, -b, 0.1, 20)
      : new PerspectiveCamera(Number(query.get("fov") ?? fov), w / h, 0.1, 2600);
  camera.position.set(0, raw || (view === "side" && !dressed) ? 0 : height, 8);
  renderer.render(scene, camera);
  canvas.dataset.ready = "true";
}
render();
window.addEventListener("resize", render);
