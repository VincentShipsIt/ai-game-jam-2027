import {
  CanvasTexture,
  CircleGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  FogExp2,
  HemisphereLight,
  IcosahedronGeometry,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RedFormat,
  RepeatWrapping,
  RingGeometry,
  Scene,
  type ShaderMaterial,
  Shape,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { random } from "../sim/boxes";
import type { Duel, DuelEvent } from "../sim/duel";
import { T } from "../sim/tuning";
import { BeastLook } from "./beast";
import { DuelCamera } from "./duel-camera";
import { drawPair, hearPair, hideTrails, type Pair, pairOf } from "./duel-pair";
import { rehearse } from "./duel-rehearsal";
import { Debris } from "./effects";
import { HunterLook } from "./hunter";
import { clash } from "./look/clash";
import { picture } from "./picture";
import { Quality } from "./quality";
import { SKY } from "./shapes";
import { shore, sky, water } from "./shore";
import { WoundMarks } from "./wounds";

const D = T.duel;
const v = new Vector3();

function flatMark(inner: number, color: string, opacity: number) {
  const g = inner > 0 ? new RingGeometry(inner, 1, 64) : new CircleGeometry(1, 64);
  const mesh = new Mesh(
    g.rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: new Color(color),
      transparent: true,
      opacity,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** Damp stone with slabs and cracks, so that movement over it can be seen. */
function slate() {
  const N = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const rand = random(8);
  g.fillStyle = "#77705f";
  g.fillRect(0, 0, N, N);
  // Drawn again across each edge, so that the tile has no seam.
  const tiled = (draw: () => void) => {
    for (const x of [-N, 0, N])
      for (const y of [-N, 0, N]) {
        g.setTransform(1, 0, 0, 1, x, y);
        draw();
      }
  };
  for (let i = 0; i < 90; i++) {
    const [x, y, r] = [rand() * N, rand() * N, 40 + rand() * 110];
    const tone = rand() < 0.5 ? "#68645a" : "#857c69";
    const pts = Array.from({ length: 7 }, (_, k) => {
      const a = (k / 7) * Math.PI * 2;
      const l = r * (0.7 + rand() * 0.4);
      return [x + Math.cos(a) * l, y + Math.sin(a) * l];
    });
    tiled(() => {
      g.globalAlpha = 0.45;
      g.fillStyle = tone;
      g.strokeStyle = "#55524b";
      g.lineWidth = 3;
      g.beginPath();
      for (const [px, py] of pts) g.lineTo(px, py);
      g.closePath();
      g.fill();
      g.stroke();
    });
  }
  for (let i = 0; i < 1500; i++) {
    const [x, y, r] = [rand() * N, rand() * N, 1 + rand() * 5];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 0.25;
    g.fillStyle = rand() < 0.5 ? "#55524b" : "#948f84";
    g.fillRect(x, y, r * 1.6, r);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1 / 12, 1 / 12);
  t.anisotropy = 4;
  return t;
}

/** A flat shelf of rock with a broken edge, a little above the sea. */
function shelf() {
  const rand = random(21);
  const edge = new Shape();
  const n = 40;
  const r = D.ground + 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const l = r + rand() * 3 + Math.sin(a * 3) * 1.5;
    if (i) edge.lineTo(Math.cos(a) * l, Math.sin(a) * l);
    else edge.moveTo(Math.cos(a) * l, Math.sin(a) * l);
  }
  edge.closePath();
  const g = new ExtrudeGeometry(edge, {
    depth: 3,
    bevelEnabled: true,
    bevelSize: 0.8,
    bevelThickness: 0.5,
    bevelSegments: 1,
  });
  g.rotateX(-Math.PI / 2).translate(0, -3.5, 0);
  const ground = new Mesh(g, new MeshStandardMaterial({ map: slate(), roughness: 0.92 }));
  ground.receiveShadow = true;
  const stone = new MeshStandardMaterial({ color: "#4c5256", flatShading: true, roughness: 0.9 });
  const rock = new IcosahedronGeometry(1, 0);
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const l = r + 5 + rand() * 14;
    const m = new Mesh(rock, stone);
    const s = 1 + rand() * 2.5;
    m.scale.set(s * 1.4, s * 0.8, s);
    m.rotation.y = rand() * 6;
    m.position.set(Math.cos(a) * l, -0.8, Math.sin(a) * l);
    ground.add(m);
  }
  return ground;
}

/** The swell lies down around the shelf, and the sea stands below it. */
function calm(sea: ShaderMaterial) {
  const [w, h] = [256, 512];
  const px = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const d = Math.hypot((i - 127.5) * 2, (j - 399.5) * 2);
      px[j * w + i] = 255 * Math.min(1, Math.max(0, (D.ground + 50 - d) / 35));
    }
  const mask = new DataTexture(px, w, h, RedFormat);
  mask.magFilter = mask.minFilter = LinearFilter;
  mask.needsUpdate = true;
  sea.uniforms.company.value = mask;
  sea.vertexShader = sea.vertexShader.replace(
    "p=vec3(xz.x,waveHeight(xz)+swellAt(xz),xz.y);",
    "p=vec3(xz.x,waveHeight(xz)+swellAt(xz)-.7,xz.y);",
  );
}

export class DuelView {
  readonly renderer: WebGLRenderer;
  readonly quality = new Quality();
  readonly scene = new Scene();
  readonly chase = new DuelCamera();
  readonly camera = this.chase.lens;
  /** The way the camera looks, level. */
  readonly look = this.chase.look;
  private readonly hunters: HunterLook;
  private readonly company: Pair;
  /** False leaves out trails, chips, sparks and rings of blows, for filming. */
  effects = true;
  private readonly beast = new BeastLook();
  private readonly sea: ShaderMaterial;
  private readonly sun = new DirectionalLight("#ffebc8", 3.2);
  private readonly sparks;
  private readonly chips = new Debris(120, "#a98a63", 20, 1, true);
  private readonly ring = flatMark(0.94, "#ffffff", 0.95);
  private readonly fill = flatMark(0, "#ffffff", 0.16);
  private readonly wave = flatMark(0.85, "#ffffff", 0);
  private readonly guard = flatMark(0.92, "#d8efff", 0);
  private held = false;
  private waveAge = 9;
  private guardAge = 9;
  /** A small quiet mark above the held target. */
  private readonly mark = new Mesh(
    new OctahedronGeometry(0.13).scale(1, 1.4, 1),
    new MeshBasicMaterial({ color: "#dfe9ee", transparent: true, opacity: 0.6, depthWrite: false }),
  );
  readonly wounds: WoundMarks | null = null;
  private readonly reduced =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(canvas: HTMLCanvasElement, duel: Duel, hud?: HTMLElement, bar?: HTMLElement) {
    if (hud && bar) this.wounds = new WoundMarks(hud, bar);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: this.quality.smooth,
      stencil: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    const s = this.scene;
    s.background = SKY;
    s.fog = new FogExp2("#607a96", 0.0016);
    const rim = new DirectionalLight("#adceff", 1.4);
    rim.position.set(-0.5, 0.6, -1);
    s.add(new HemisphereLight("#c0d3ec", "#606d83", 1.5), this.sun, this.sun.target, rim, sky());
    this.sun.position.set(30, 45, 25);
    this.sun.castShadow = this.quality.shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -32;
    cam.right = cam.top = 32;
    cam.far = 140;
    this.sun.shadow.normalBias = 0.04;
    this.sea = water(s, this.quality.hdr);
    calm(this.sea);
    const before = s.children.length;
    shore(s);
    for (const thing of s.children.slice(before)) thing.position.y -= 0.7;
    const ground = shelf();
    this.company = pairOf(duel);
    this.hunters = new HunterLook(s, this.company);
    this.hunters.calm();
    this.sparks = clash(s);
    this.guard.geometry.rotateX(Math.PI / 2);
    s.add(
      ground,
      this.beast.root,
      this.chips.mesh,
      this.ring,
      this.fill,
      this.wave,
      this.guard,
      this.mark,
    );
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private resize() {
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    picture(this.renderer, this.quality).resize();
    this.chase.size(innerWidth / innerHeight);
  }

  /** Whether the hunter with the new motion is drawn. */
  get rigged() {
    return this.hunters.rigged;
  }

  /**
   * Waits for the hunter, plays everything once out of sight and builds every shader, so that
   * nothing stops the fight later.
   */
  async prepare(duel: Duel) {
    await this.hunters.ready;
    let shown = 0;
    let time = 0;
    const pic = picture(this.renderer, this.quality);
    rehearse(
      (d, dt) => {
        this.company.fighters = d.fighters;
        // Only some pictures go to the graphics card. The first builds every shader, hidden
        // things included.
        time += dt;
        this.pose(d, dt, time);
        if (shown++ % 40 === 0) pic.render(this.scene, this.camera, "outside");
      },
      (e) => this.hear(e),
    );
    pic.render(this.scene, this.camera, "outside");
    // Let every effect run out.
    for (let i = 0; i < 60; i++) {
      this.chips.update(0.1);
      this.sparks.update(0.1);
    }
    this.waveAge = this.guardAge = 9;
    this.chase.shake = 0;
    this.hunters.leave();
    this.reset(duel);
    for (let i = 0; i < 30; i++) this.pose(duel, 1 / 30, 0);
    this.chase.reset();
    this.draw(duel, 1 / 60, 0);
    // Wait until the graphics card has done it all.
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** A new fight: the camera jumps into place. */
  reset(duel: Duel) {
    this.company.fighters = duel.fighters;
    this.chase.reset();
    this.wounds?.reset();
  }
  /** Only heavy hits shake the view. */
  private bump(k: number) {
    if (!this.reduced && this.effects && k >= 0.25)
      this.chase.shake = Math.max(this.chase.shake, k);
  }
  private spark(at: Vector3, heavy: boolean) {
    if (this.effects) this.sparks.strike(at, heavy, false);
  }
  private chip(...how: Parameters<Debris["burst"]>) {
    if (this.effects) this.chips.burst(...how);
  }

  hear(e: DuelEvent) {
    hearPair(this.hunters, e);
    switch (e.type) {
      case "blow":
        if (e.part === "log")
          this.chip(e.at, 8 + Math.round(12 * e.weight), 6 + 4 * e.weight, 0.1, 0.2);
        else this.spark(e.at, e.finish);
        if (e.finish) this.chip(e.at, 16, 9, 0.1, 0.4);
        if (e.move === "dive") {
          this.chip(e.at, 30, 12, 0.14, 1.5);
          this.wave.position.copy(e.at).setY(0.06);
          this.waveAge = 0;
        }
        this.bump(e.finish ? 0.28 : 0.04 + 0.1 * e.weight);
        break;
      case "blocked":
        this.chip(e.at, 14, 7, 0.1, 0.3);
        this.bump(0.08);
        break;
      case "broken":
        this.chip(e.at, 26, 10, 0.13, 0.8);
        this.bump(0.2);
        break;
      case "won":
        if (e.finish) {
          const at = this.beast.root.position.clone().setY(1);
          this.chip(at, 40, 13, 0.16, 1.5);
          this.wave.position.copy(at).setY(0.06);
          this.waveAge = 0;
          this.bump(0.4);
        }
        break;
      case "parry":
        this.spark(e.at, true);
        this.guard.position.copy(e.at);
        this.guardAge = 0;
        this.bump(0.12);
        break;
      case "guard":
        this.spark(e.at, false);
        this.bump(0.08);
        break;
      case "hurt":
        this.bump(e.kind === "thrown" ? 0.35 : 0.2);
        {
          const me = this.company.fighters[0].pos;
          const x = e.from.x - me.x;
          const z = e.from.z - me.z;
          // Held on, ahead is where the target stands. Otherwise where the view goes.
          const look = this.held
            ? v.copy(this.beast.root.position).sub(me).setY(0).normalize()
            : this.look;
          this.wounds?.hit(x * -look.z + z * look.x, x * look.x + z * look.z);
        }
        break;
      case "land":
        if (e.attack === "slam") {
          this.wave.position.copy(e.at).setY(0.06);
          this.waveAge = 0;
          this.chip(e.at, 24, 10, 0.14, 2);
          this.bump(0.3);
        }
        break;
      case "next":
        this.chase.reset();
        this.wounds?.reset();
        break;
    }
  }

  draw(duel: Duel, dt: number, time: number) {
    this.pose(duel, dt, time);
    picture(this.renderer, this.quality).render(this.scene, this.camera, "outside");
  }

  private pose(duel: Duel, dt: number, time: number) {
    const { me, beast } = duel;
    this.chase.follow(duel, dt, time);
    this.wounds?.draw(me.health, duel.wounds.isLow || !me.alive, dt, time, this.reduced);
    drawPair(this.hunters, this.beast, this.company, duel, this.camera.position, dt, time);
    if (!this.effects) hideTrails(this.scene);

    const target = duel.lock.on;
    // It makes way for every warning.
    this.mark.visible = !!target && target.landsIn === null && target.mood !== "rise";
    this.held = !!target;
    if (target) {
      this.mark.position.set(target.pos.x, target.pos.y + 1.9, target.pos.z);
      this.mark.rotation.y = time * 1.5;
    }
    // The white ring of a slam.
    const slams = beast.attack === "slam" && beast.landsIn !== null;
    this.ring.visible = this.fill.visible = slams;
    if (slams) {
      const { reach, warn, lands } = D.attacks.slam;
      const k = 1 - beast.landsIn! / (warn + lands);
      this.ring.position.copy(beast.spot).setY(0.05);
      this.ring.scale.setScalar(reach);
      this.fill.position.copy(beast.spot).setY(0.04);
      this.fill.scale.setScalar(Math.max(0.01, reach * k));
    }
    this.waveAge += dt;
    this.wave.visible = this.effects && this.waveAge < 0.4;
    if (this.wave.visible) {
      this.wave.scale.setScalar(D.attacks.slam.reach * (0.6 + this.waveAge * 2));
      this.wave.material.opacity = 1 - this.waveAge / 0.4;
    }
    this.guardAge += dt;
    this.guard.visible = this.effects && this.guardAge < 0.3;
    if (this.guard.visible) {
      this.guard.quaternion.copy(this.camera.quaternion);
      this.guard.scale.setScalar(0.25 + this.guardAge * 2);
      this.guard.material.opacity = 1 - this.guardAge / 0.3;
    }
    this.sparks.update(dt);
    this.chips.update(dt);
    this.sea.uniforms.time.value = time;
    this.sea.uniforms.eyeAt.value.copy(this.camera.position);
  }
}
