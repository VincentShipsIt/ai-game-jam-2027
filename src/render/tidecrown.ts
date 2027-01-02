import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  type Scene,
  SRGBColorSpace,
  Vector3,
} from "three";
import { type Box, random } from "../sim/boxes";
import type { Plate } from "../sim/giant";
import { faceOf, leanOf } from "../sim/route";
import { stageOf, within } from "../sim/stages";
import type { Tidecrown } from "../sim/tidecrown";
import { reflect } from "./look/tide";

/** Metres covered by one tile of the skin. */
const TILE = 16;
const HIDE = "#6d7782";
const DARK = "#4a535e";
const STORM = "#4f7fae";
const PLOUGH = "#a8693c";
const LAND = "#56683f";
const SHELL = { whole: "#c79a45", cracked: "#a8763a", loose: "#d08a3a" };

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const q = new Quaternion();
const tint = new Color();

/** A faint grid, so that size and speed can be read off plain boxes. */
function grid() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e6e6e6";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#d4d4d4";
  g.fillRect(0, 0, 128, 128);
  g.fillRect(128, 128, 128, 128);
  g.fillStyle = "#a8a8a8";
  for (let i = 0; i < 256; i += 64) {
    g.fillRect(i, 0, i ? 2 : 4, 256);
    g.fillRect(0, i, 256, i ? 2 : 4);
  }
  const map = new CanvasTexture(c);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Exactly the box of the rules, with the grid laid on in metres. */
function block({ x, y, z }: Vector3) {
  const geo = new BoxGeometry(2 * x, 2 * y, 2 * z);
  const uv = geo.attributes.uv;
  // Faces of a box geometry: x, x, y, y, z, z, four corners each.
  const size = [
    [z, y],
    [z, y],
    [x, z],
    [x, z],
    [x, y],
    [x, y],
  ];
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = size[i >> 2];
    uv.setXY(i, (uv.getX(i) * 2 * a) / TILE, (uv.getY(i) * 2 * b) / TILE);
  }
  return geo;
}

/** Glowing cracks over a face `wide` by `high`, in the order they appear. */
function cracks(wide: number, high: number, seed: number) {
  const rand = random(seed);
  const at: number[] = [];
  const lines: [number, number, number, number][] = [];
  for (let n = 0; n < 7; n++) {
    let x = (rand() - 0.5) * wide * 0.5,
      y = (rand() - 0.5) * high * 0.5;
    let turn = (n / 7) * Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      turn += (rand() - 0.5) * 1.1;
      const long = Math.min(wide, high) * (0.18 + rand() * 0.15);
      const nx = Math.max(-wide * 0.95, Math.min(wide * 0.95, x + Math.cos(turn) * long));
      const ny = Math.max(-high * 0.95, Math.min(high * 0.95, y + Math.sin(turn) * long));
      lines[i * 7 + n] = [x, y, nx, ny];
      x = nx;
      y = ny;
    }
  }
  for (const [x0, y0, x1, y1] of lines) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ox = (-(y1 - y0) / len) * 0.12,
      oy = ((x1 - x0) / len) * 0.12;
    at.push(x0 - ox, y0 - oy, 0, x1 - ox, y1 - oy, 0, x1 + ox, y1 + oy, 0);
    at.push(x0 - ox, y0 - oy, 0, x1 + ox, y1 + oy, 0, x0 + ox, y0 + oy, 0);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(at, 3));
  return geo;
}

interface Cover {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  cracks: Mesh;
  wound: Mesh;
  /** The way out of the plate in its own space. */
  out: Vector3;
}

/** Tidecrown in plain boxes. Every mesh is exactly one box of the rules. */
export class TidecrownLook {
  private readonly parts: { box: Box; mesh: Mesh; own: Color }[] = [];
  private readonly covers = new Map<Plate, Cover>();
  private readonly fallen: { mesh: Mesh; vel: Vector3; life: number }[] = [];
  private readonly glow = new MeshBasicMaterial({
    color: new Color(2.2, 1.1, 0.3),
    side: DoubleSide,
  });
  private readonly fire = new MeshBasicMaterial({
    color: new Color(1.8, 0.8, 0.2),
    side: DoubleSide,
  });
  private readonly land = new Color(LAND);
  private green = 0;

  constructor(
    private readonly scene: Scene,
    private readonly g: Tidecrown,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    const map = grid();
    const bodies = new Map<Box, Mesh>();
    for (const box of g.parts) {
      const own = new Color(
        g.storm.includes(box)
          ? STORM
          : g.plough.includes(box)
            ? PLOUGH
            : box === g.head || box === g.neck || g.foot.includes(box)
              ? DARK
              : HIDE,
      );
      const mesh = new Mesh(
        block(box.half),
        new MeshStandardMaterial({ map, color: own, roughness: 0.85 }),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      if (g.foot.includes(box) || box === g.head) reflect(mesh);
      scene.add(mesh);
      bodies.set(box, mesh);
      this.parts.push({ box, mesh, own });
    }
    for (const [i, p] of g.plates.entries()) {
      const face = faceOf(p)!;
      const h = p.box.half;
      const out = new Vector3().setComponent(face.axis, face.sign);
      const wide = face.axis === 0 ? h.z : h.x;
      const deep = h.getComponent(face.axis);
      const facing = new Quaternion().setFromUnitVectors(Z, out);
      const mesh = new Mesh(
        block(h),
        new MeshStandardMaterial({
          map,
          color: SHELL.whole,
          emissive: "#6a4410",
          emissiveIntensity: p === g.chest ? 0.9 : 0.55,
          roughness: 0.6,
        }),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      const split = new Mesh(cracks(wide, h.y, i + 3), this.glow);
      split.quaternion.copy(facing);
      split.position.copy(out).multiplyScalar(deep + 0.04);
      mesh.add(split);
      scene.add(mesh);
      // The light behind it lies flat on the part that wore it.
      const wound = new Mesh(new PlaneGeometry(wide * 1.5, h.y * 1.5), this.fire);
      wound.quaternion.copy(facing);
      wound.position
        .copy(p.local)
        .setComponent(face.axis, face.sign * (p.part.half.getComponent(face.axis) + 0.06));
      wound.visible = false;
      bodies.get(p.part)!.add(wound);
      this.covers.set(p, { mesh, cracks: split, wound, out });
    }
    this.green = g.lying ? 1 : 0;
    this.draw(0);
  }

  rip(plate: Plate) {
    const c = this.covers.get(plate);
    if (!c) return;
    this.covers.delete(plate);
    c.wound.visible = true;
    c.cracks.visible = false;
    c.mesh.position.copy(plate.box.pos);
    c.mesh.quaternion.copy(plate.box.quat);
    const vel = c.out.clone().applyQuaternion(plate.box.quat).multiplyScalar(16).setY(10);
    this.fallen.push({ mesh: c.mesh, vel, life: 8 });
  }

  draw(dt: number) {
    const g = this.g;
    // Lying on the shore it turns green, as land does.
    this.green = g.lying ? Math.min(1, this.green + (dt ? dt / 3 : 1)) : 0;
    for (const { box, mesh, own } of this.parts) {
      mesh.position.copy(box.pos);
      mesh.quaternion.copy(box.quat);
      const isHorn = g.storm.includes(box) || g.plough.includes(box);
      (mesh.material as MeshStandardMaterial).color.lerpColors(
        own,
        this.land,
        this.green * (isHorn ? 0.25 : 0.8),
      );
    }
    const dead = g.mood === "dead";
    this.fire.color.setRGB(dead ? 0.12 : 1.3, dead ? 0.08 : 0.55, dead ? 0.05 : 0.12);
    this.glow.color.setRGB(dead ? 0.1 : 1.4, dead ? 0.08 : 0.65, dead ? 0.06 : 0.15);
    for (const [p, c] of this.covers) {
      const stage = stageOf(p);
      c.mesh.visible = stage !== "gone";
      c.wound.visible = stage === "loose" || stage === "gone";
      if (stage === "gone") continue;
      c.mesh.material.color.copy(tint.set(SHELL[stage]));
      c.mesh.material.emissiveIntensity = g.lying ? 0 : p === g.chest ? 0.9 : 0.55;
      const shown =
        stage === "whole" ? within(p) * 0.3 : stage === "cracked" ? 0.4 + within(p) * 0.6 : 1;
      c.cracks.geometry.setDrawRange(0, 6 * Math.floor(shown * 35));
      if (stage === "loose") leanOf(p, c.mesh.position, c.mesh.quaternion);
      else {
        c.mesh.position.copy(p.box.pos);
        c.mesh.quaternion.copy(p.box.quat);
      }
    }
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const f = this.fallen[i];
      f.life -= dt;
      f.vel.y -= 26 * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      if (f.mesh.position.y > 1.5) f.mesh.quaternion.multiply(q.setFromAxisAngle(X, dt * 1.2));
      else {
        if (f.vel.y < -12) this.onLand(f.mesh.position.clone().setY(0), 18);
        f.mesh.position.y = 1.5;
        f.vel.set(0, 0, 0);
      }
      if (f.life > 0) continue;
      this.scene.remove(f.mesh);
      this.fallen.splice(i, 1);
    }
  }
}
