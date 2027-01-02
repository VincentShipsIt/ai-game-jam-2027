import {
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import type { Town } from "../sim/town";
import { Quality } from "./quality";
import { SKY } from "./shapes";
import { shore, sky, water } from "./shore";
import { TownLook } from "./town";

/** What the distance fades into. Dark, so that the lights of the town are the brightest thing. */
const DUSK = new Color("#33455a");

/** The town page's picture: the same shore and the same buildings as in the hunt. */
export class TownScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly lens = new PerspectiveCamera(42, 1, 0.5, 2600);
  private readonly town: TownLook;
  private covered = { top: 0, bottom: 0 };

  constructor(canvas: HTMLCanvasElement) {
    const quality = new Quality();
    this.renderer = new WebGLRenderer({ canvas, antialias: quality.smooth, stencil: true });
    this.renderer.shadowMap.enabled = true;
    const s = this.scene;
    s.background = SKY;
    const fog = new FogExp2(DUSK, 0);
    s.fog = fog;
    const sun = new DirectionalLight("#e2dfd8", 2.1);
    sun.target.position.copy(TownLook.centre);
    sun.position.copy(TownLook.centre);
    sun.position.x -= 150;
    sun.position.y += 150;
    sun.position.z -= 170;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -185;
    cam.right = cam.top = 185;
    cam.far = 520;
    sun.shadow.normalBias = 0.6;
    s.add(new HemisphereLight("#a9c0d8", "#2b343c", 1.25), sun, sun.target, sky());
    // No mist: it would lie over the hand.
    const sea = water(s, true, false, false);
    sea.uniforms.fog.value = DUSK;
    shore(s);
    // The cliffs are pale chalk. Here they only frame the village, so they stand in the dusk.
    s.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial)
        o.material.color.set(DUSK);
    });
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
      const away = TownLook.frame(this.lens, time, {
        top: this.covered.top / h,
        bottom: this.covered.bottom / h,
      });
      // On a narrow screen you stand far off, and should not see any less for it.
      fog.density = 0.55 / away;
      this.town.draw(time);
      sea.uniforms.time.value = time;
      sea.uniforms.eyeAt.value.copy(this.lens.position);
      this.renderer.render(s, this.lens);
    });
  }

  /** How many pixels of the picture lie under text. The town is drawn between them. */
  cover(top: number, bottom: number) {
    this.covered = { top, bottom };
  }

  sync(town: Town) {
    this.town.sync(town);
  }
}
