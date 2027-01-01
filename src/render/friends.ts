import { Group, type Object3D, type Scene, type Vector3 } from "three";
import type { Friend } from "../sim/friend";
import { Giant } from "../sim/giant";
import { GiantLook } from "./giant";
import { KeelpickerLook } from "./keelpicker";

/** The giants you spared. Each is drawn in its own space, which is then put on this shore. */
export class FriendsLook {
  private readonly all: {
    friend: Friend;
    space: Object3D;
    look: GiantLook | KeelpickerLook;
  }[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {}

  /** Built before the hunt, so that nothing stutters when one comes. */
  sync(friends: readonly Friend[]) {
    for (const friend of friends.slice(this.all.length)) {
      const space = new Group();
      const { actor } = friend;
      // A look only ever adds and removes its meshes, and a group does that just as well.
      const stage = space as unknown as Scene;
      const look =
        actor instanceof Giant
          ? new GiantLook(stage, actor, this.onLand)
          : new KeelpickerLook(stage, actor, this.onLand);
      // A shadow draws every part a second time, and they stand in the mist at the edge of the fight.
      space.traverse((part) => {
        part.castShadow = false;
      });
      space.visible = false;
      this.scene.add(space);
      this.all.push({ friend, space, look });
    }
  }

  draw(dt: number, time: number) {
    for (const { friend, space, look } of this.all) {
      space.visible = friend.state !== "away";
      if (!space.visible) continue;
      space.position.copy(friend.at);
      space.quaternion.copy(friend.quat);
      look.draw(dt, time);
    }
  }
}
