import { type Object3D, type Scene, Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Plate } from "../sim/giant";
import type { Hushbill } from "../sim/hushbill";
import { lung, shutterMetal, valve } from "./look/bellows";
import { weathered } from "./look/hushbill-paint";
import { rainCape, station } from "./look/pumping-station";
import { mandible, mask, sails } from "./look/split-bill";
import { reflect } from "./look/tide";
import { roots, stilt, swan } from "./look/wader";

type Valve = ReturnType<typeof valve>;

export class HushbillLook {
  private readonly skin = weathered("scale");
  private readonly horn = weathered("horn");
  private readonly metal = shutterMetal(weathered("shutter"));
  private readonly face = mask(this.horn);
  private readonly lining = sails(this.skin);
  private readonly neck;
  private readonly body = lung(this.skin);
  private readonly town = station();
  private readonly cape = rainCape();
  private readonly parts: [Box, Object3D][] = [];
  private readonly armour = new Map<Plate, Valve>();
  private readonly exposed = new Set<Valve["light"]>();
  private readonly fallen: { piece: Object3D; velocity: Vector3; life: number }[] = [];
  constructor(
    private readonly scene: Scene,
    private readonly g: Hushbill,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    this.neck = swan(g.neck, g.head, this.skin);
    this.face.group.add(this.lining.fan);
    this.parts.push(
      [g.head, this.face.group],
      [g.bill, mandible(this.horn, true)],
      [g.jaw, mandible(this.horn, false)],
      [g.torso, this.body.group],
      [g.rump, this.body.rump],
      [g.cape, this.cape.group],
      [g.deck, this.town.group],
    );
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      this.parts.push(
        [g.foot[i], roots(this.skin, side)],
        [g.thigh[i], stilt(this.skin, false, side)],
        [g.shin[i], stilt(this.skin, true, side)],
      );
    }
    scene.add(this.neck.mesh);
    for (const [box, mesh] of this.parts) {
      if (g.foot.includes(box) || box === g.head || box === g.bill || box === g.jaw) reflect(mesh);
      scene.add(mesh);
    }
    for (const p of g.plates) {
      const cover = valve(p === g.reed, this.metal);
      cover.seat.position.copy(p.local);
      cover.seat.rotation.y = p === g.reed ? 0 : p.side ? Math.PI / 2 : -Math.PI / 2;
      this.body.group.add(cover.seat);
      this.armour.set(p, cover);
      scene.add(cover.group);
    }
  }

  rip(p: Plate) {
    const cover = this.armour.get(p);
    if (!cover) return;
    const piece = cover.group;
    piece.position.copy(p.box.pos);
    piece.quaternion.copy(p.box.quat);
    piece.rotateY(cover.seat.rotation.y);
    const velocity = new Vector3(0, 0, 16).applyQuaternion(piece.quaternion);
    velocity.y += 10;
    cover.cracks.visible = false;
    this.fallen.push({ piece, velocity, life: 8 });
    this.exposed.add(cover.light);
    this.armour.delete(p);
  }

  draw(dt: number, time: number) {
    const g = this.g,
      dead = g.mood === "dead";
    for (const [box, mesh] of this.parts) {
      mesh.position.copy(box.pos);
      mesh.quaternion.copy(box.quat);
    }
    this.neck.draw();
    this.lining.open(g.gape);
    this.face.light.visible = !dead;
    this.face.light.material.color.setScalar(g.lying ? 0.44 : 1.16);
    this.body.draw(g.air, dead);
    this.metal.emissiveIntensity = dead ? 0 : 0.29;
    this.town.draw(time, dead);
    this.cape.draw(time);

    for (const [p, { group, seat, cracks, light }] of this.armour) {
      const tear = Math.min(1, p.tear / p.toughness);
      group.visible = !p.broken;
      group.position.copy(p.box.pos);
      group.quaternion.copy(p.box.quat);
      group.rotateY(seat.rotation.y);
      // The bottom hinge stays put as the louvers are pulled towards the hunter.
      group.translateY(-p.box.half.y);
      group.rotateX(0.18 * tear * tear);
      group.translateY(p.box.half.y);
      cracks.visible = tear > 0;
      cracks.geometry.setDrawRange(0, 6 * Math.floor((cracks.geometry.index!.count * tear) / 6));
      light.material.color.setScalar(dead ? 0.1 : p.broken ? 1.46 : 0.51 + tear);
    }
    for (const light of this.exposed) light.material.color.setScalar(dead ? 0.08 : 1.55);
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const scrap = this.fallen[i],
        { piece, velocity } = scrap;
      scrap.life -= dt;
      velocity.y -= 26 * dt;
      piece.position.addScaledVector(velocity, dt);
      if (piece.position.y > 1.5) {
        piece.rotateX(dt);
        piece.rotateZ(dt * 0.42);
      } else {
        if (velocity.y < -12) this.onLand(piece.position.clone().setY(0), 18);
        piece.position.y = 1.5;
        velocity.set(0, 0, 0);
      }
      if (scrap.life < 2) piece.position.y -= 12 * (2 - scrap.life);
      if (scrap.life <= 0) {
        this.scene.remove(piece);
        this.fallen.splice(i, 1);
      }
    }
  }
}
