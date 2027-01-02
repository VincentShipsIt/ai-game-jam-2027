import {
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { Fighter } from "../sim/fighter";
import { Giant } from "../sim/giant";
import { GiantLook } from "./giant";
import { HunterLook } from "./hunter";
import { Quality } from "./quality";
import { SKY } from "./shapes";
import { shore, sky, water } from "./shore";

/** Your hunter on the shore, with the giant on the horizon. The same models as in the hunt. */
export class HunterScene {
  private readonly hunters: HunterLook;

  constructor(canvas: HTMLCanvasElement) {
    const quality = new Quality();
    const renderer = new WebGLRenderer({ canvas, antialias: quality.smooth, stencil: true });
    renderer.shadowMap.enabled = true;
    const scene = new Scene();
    scene.background = SKY;
    scene.fog = new FogExp2(SKY, 0.0023);
    const giant = new Giant();
    const me = new Fighter(0);
    // On a wide screen the giant stands beside the hunter, not behind their head.
    me.pos.set(innerWidth > innerHeight ? 62 : 0, 0, giant.body.z + 470);
    const sun = new DirectionalLight("#ffe9c4", 2.9);
    sun.position.copy(me.pos).add(new Vector3(-9, 9, 7));
    sun.target.position.copy(me.pos);
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -4;
    sun.shadow.camera.right = sun.shadow.camera.top = 4;
    scene.add(new HemisphereLight("#c6d8e6", "#35434a", 1.9), sun, sun.target, sky());
    const sea = water(scene);
    shore(scene);
    const mountain = new GiantLook(scene, giant, () => {});
    this.hunters = new HunterLook(scene, { fighters: [me] });

    // Seen from behind, facing the giant, until the player drags it round.
    me.facing = Math.PI - 0.55;
    let held = false;
    canvas.addEventListener("pointerdown", (e) => {
      held = true;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (held) me.facing += e.movementX * 0.01;
    });
    for (const end of ["pointerup", "pointercancel"])
      canvas.addEventListener(end, () => {
        held = false;
      });

    const lens = new PerspectiveCamera(36, 1, 0.1, 2600);
    const look = new Vector3(0, 0, 1);
    let last = 0;
    renderer.setAnimationLoop((ms) => {
      const time = ms / 1000;
      if (last) quality.frame(time - last);
      sun.castShadow = quality.shadows;
      const dt = Math.min(0.05, time - last);
      last = time;
      const ratio = quality.pixelRatio;
      // Only on a change: every call throws the drawing surface away and makes a new one.
      if (
        canvas.width !== Math.floor(innerWidth * ratio) ||
        canvas.height !== Math.floor(innerHeight * ratio)
      ) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(innerWidth, innerHeight, false);
      }
      const wide = innerWidth > innerHeight;
      lens.aspect = innerWidth / innerHeight;
      lens.setViewOffset(
        innerWidth,
        innerHeight,
        wide ? -innerWidth * 0.17 : 0,
        wide ? 0 : innerHeight * 0.2,
        innerWidth,
        innerHeight,
      );
      lens.position.copy(me.pos).add(new Vector3(0, 0.85, wide ? 4.9 : 7.5));
      lens.lookAt(me.pos.x, 1.3, me.pos.z);
      mountain.draw(dt, time);
      this.hunters.draw({ fighters: [me] }, me, look, lens.position, dt, time);
      sea.uniforms.time.value = time;
      sea.uniforms.eyeAt.value.copy(lens.position);
      renderer.render(scene, lens);
    });
  }

  dye(color: string) {
    this.hunters.dye(color);
  }
}
