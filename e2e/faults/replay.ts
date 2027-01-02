import type { Vector3 } from "three";
import { BYTES, packTurn, type Saved, type Turn, unpackTurn } from "../../src/replay";
import type { Fault } from "./detect";

/** The picture size that hunts of this tool are played at. */
export const FRAME = { width: 1280, height: 720 };

const cell = new DataView(new ArrayBuffer(BYTES));

export function along({ yaw, pitch }: Turn, out: Vector3) {
  const c = Math.cos(pitch);
  return out.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
}

/** The turn of a direction, rounded as a saved hunt keeps it. */
export function turnOf(look: Vector3, out: Turn) {
  packTurn(Math.atan2(look.x, look.z), Math.atan2(look.y, Math.hypot(look.x, look.z)), cell, 0);
  return unpackTurn(cell, 0, out);
}

/** Marks a fault in a saved hunt, so that `?replay` in the game starts shortly before it. */
export function mark(text: string, f: Pick<Fault, "step" | "seconds">) {
  const saved: Saved = JSON.parse(text);
  const steps = atob(saved.inputs).length / BYTES;
  const step = Math.max(0, f.step - 180);
  const until = Math.min(steps, Math.ceil(f.step + f.seconds * 60));
  const notes = saved.notes.filter((n) => n.kind !== "fault");
  const after = notes.findIndex((n) => n.step > step);
  notes.splice(after < 0 ? notes.length : after, 0, {
    step,
    kind: "fault",
    data: { until, seconds: Math.round(((until - step) / 60) * 100) / 100 },
  });
  return JSON.stringify({ ...saved, notes });
}
