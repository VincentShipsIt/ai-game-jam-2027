// Runs inside the real game page: feeds it a replay and draws a second view from the side.
import {
  AmbientLight,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Line,
  LineBasicMaterial,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PerspectiveCamera,
  type Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { ChaseCamera, watchLook } from "../../src/render/camera";
import type { Fighter } from "../../src/sim/fighter";
import { T } from "../../src/sim/tuning";
import type { World } from "../../src/sim/world";
import { Drawn, makeLook } from "./drawn";
import { apply, decode, type Replay } from "./replay";

interface Hunt {
  world: World;
  me: Fighter;
  skip(s: number): void;
  draw(ms: number): void;
}

const W = 640,
  H = 360;

export function stage(replay: Replay) {
  const hunt = (globalThis as unknown as { hunt: Hunt }).hunt;
  const { world, me } = hunt;
  const raw = atob(replay.inputs);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const data = new DataView(bytes.buffer);
  const length = raw.length / 16;
  const notes = [...replay.notes].sort((a, b) => a.step - b.step);
  let next = 0;
  let step = 0;
  const send = world.send.bind(world);
  const advance = world.step.bind(world);
  const side = new Drawn(world.giant, (s) => makeLook(s, world.giant));
  const glass = new MeshLambertMaterial({
    color: "#8fa8c0",
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    side: DoubleSide,
  });
  const clear = (root: Object3D) =>
    root.traverse((o) => {
      if (!(o instanceof Mesh)) {
        if ("isPoints" in o || "isSprite" in o) o.layers.mask = 0;
        return;
      }
      const m = o.material as Material;
      if (m === glass) return;
      if (m.transparent || m.type !== "MeshStandardMaterial") o.layers.mask = 0;
      else o.material = glass;
    });
  clear(side.scene);
  world.send = (id) => {
    while (next < notes.length && notes[next].step <= step) apply(world, me, notes[next++]);
    if (step < length) send(id, decode(data, step * 16));
  };
  world.step = () => {
    advance();
    step++;
    for (const e of world.events) {
      if (e.type === "rip") side.rip(e.plate);
      if (e.type === "mend") {
        side.mend(e.plate);
        clear(side.scene);
      }
    }
  };

  // The detector's camera, so that the side view shows the lens where it was counted.
  const chase = new ChaseCamera();
  chase.lens.aspect = 16 / 9;
  const look = new Vector3(0, 0, -1),
    goal = new Vector3();
  const follow = () => {
    watchLook(world, me, goal.copy(look));
    goal.y = Math.min(goal.y, 0.35);
    look.lerp(goal.normalize(), 1 - Math.exp(-2.5 * T.step)).normalize();
    chase.follow(world, me, look, T.step);
  };

  const scene: Scene = side.scene;
  scene.background = new Color("#10151c");
  const sun = new DirectionalLight("#ffffff", 2.5);
  sun.position.set(1, 2, 1);
  scene.add(sun, new AmbientLight("#ffffff", 1.2));
  const mark = (color: string) =>
    new MeshBasicMaterial({ color, depthTest: false, transparent: true });
  const body = new Mesh(new CapsuleGeometry(0.45, 1.2, 4, 12), mark("#ff3b30"));
  const lens = new Mesh(new SphereGeometry(0.5, 12, 8), mark("#ffd60a"));
  const spot = new Mesh(new SphereGeometry(0.35, 8, 6), mark("#34c759"));
  const line = new Line(
    new BufferGeometry().setFromPoints([new Vector3(), new Vector3()]),
    new LineBasicMaterial({ color: "#ffd60a", depthTest: false, transparent: true }),
  );
  line.frustumCulled = false;
  for (const o of [body, lens, spot, line]) {
    o.renderOrder = 10;
    scene.add(o);
  }
  const eye = new PerspectiveCamera(50, W / H, 0.5, 1500);
  const canvas = document.createElement("canvas");
  const gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(W, H, false);
  const sheet = document.createElement("canvas");
  sheet.width = W * 2;
  sheet.height = H;
  const pen = sheet.getContext("2d")!;
  const game = document.getElementById("view") as HTMLCanvasElement;
  const away = new Vector3();
  const focus = new Vector3();
  let far = 22;

  const one = () => {
    const was = step;
    // Heavy blows hold the picture for a moment.
    for (let i = 0; i < 30 && step === was; i++) hunt.draw(1000 / 60 + 1e-6);
    if (step !== was + 1) throw new Error(`The game went from step ${was} to ${step}`);
    follow();
  };

  return {
    get step() {
      return step;
    },
    /** Runs ahead without drawing, then lets the cameras settle. */
    seek(to: number, at: number[], depth: number) {
      if (to < step) throw new Error(`Cannot go back from step ${step} to ${to}`);
      const warm = Math.max(step, to - 90);
      if (warm > step) hunt.skip((warm - step - 0.5) / 60);
      while (step < to) one();
      spot.position.fromArray(at);
      focus.copy(spot.position);
      // From the side: across the line between the giant's middle and the fault.
      away.subVectors(focus, world.giant.torso.pos).setY(0).normalize();
      away.set(-away.z, 0.35, away.x).normalize();
      const out = new Vector3().subVectors(focus, world.giant.torso.pos).setY(0).normalize();
      away.addScaledVector(out, 0.6).normalize();
      far = Math.max(24, Math.min(60, 24 + depth * 3));
    },
    frame(label: string) {
      one();
      one();
      side.pose(2 * T.step, world.time);
      body.position.copy(me.pos).y += 0.95;
      lens.position.copy(chase.lens.position);
      line.geometry.setFromPoints([body.position, lens.position]);
      focus.lerp(body.position, 0.08);
      eye.position.copy(focus).addScaledVector(away, far);
      eye.position.y = Math.max(1, eye.position.y);
      eye.lookAt(focus);
      gl.render(scene, eye);
      pen.drawImage(game, 0, 0, W, H);
      pen.drawImage(canvas, W, 0, W, H);
      pen.fillStyle = "rgba(0,0,0,0.6)";
      pen.fillRect(0, H - 24, W * 2, 24);
      pen.fillStyle = "#fff";
      pen.font = "14px sans-serif";
      pen.fillText(`${label}  step ${step}  ${me.state}`, 8, H - 7);
      pen.fillText("side view: red hunter, yellow camera, green deepest spot", W + 8, 20);
      return {
        image: sheet.toDataURL("image/jpeg", 0.85).split(",")[1],
        step,
        at: me.pos.toArray(),
      };
    },
  };
}
