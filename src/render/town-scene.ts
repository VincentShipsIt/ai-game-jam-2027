import {
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import type { Town } from "../sim/town";
import { Quality } from "./quality";
import { SKY } from "./shapes";
import { shore, sky, water } from "./shore";
import { TownLook } from "./town";

/** The town page's picture: the same shore and the same buildings as in the hunt. */
export class TownScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly lens = new PerspectiveCamera(40, 1, 0.5, 2600);
  private readonly town: TownLook;

  constructor(canvas: HTMLCanvasElement) {
    const quality = new Quality();
    this.renderer = new WebGLRenderer({ canvas, antialias: quality.smooth, stencil: true });
    this.renderer.shadowMap.enabled = true;
    const s = this.scene;
    s.background = SKY;
    s.fog = new FogExp2(SKY, 0.0023);
    const sun = new DirectionalLight("#ffe9c4", 2.6);
    sun.target.position.copy(TownLook.centre);
    sun.position.copy(TownLook.centre);
    sun.position.x -= 150;
    sun.position.y += 190;
    sun.position.z -= 90;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -130;
    cam.right = cam.top = 130;
    cam.far = 520;
    sun.shadow.normalBias = 0.6;
    s.add(new HemisphereLight("#c6d8e6", "#35434a", 1.8), sun, sun.target, sky());
    const sea = water(s);
    shore(s);
    this.town = new TownLook(s);
    let last = 0;
    this.renderer.setAnimationLoop((ms) => {
      if (document.hidden) return;
      const time = ms / 1000;
      if (last) quality.frame(time - last);
      last = time;
      sun.castShadow = quality.shadows;
      const box = canvas.parentElement!;
      const ratio = quality.pixelRatio;
      const { clientWidth: w, clientHeight: h } = box;
      if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(w, h, false);
        this.lens.aspect = w / h;
        this.lens.updateProjectionMatrix();
      }
      this.town.frame(this.lens, time, 0);
      this.town.draw(time);
      sea.uniforms.time.value = time;
      sea.uniforms.eyeAt.value.copy(this.lens.position);
      this.renderer.render(s, this.lens);
    });
  }

  sync(town: Town) {
    this.town.sync(town);
  }
}
