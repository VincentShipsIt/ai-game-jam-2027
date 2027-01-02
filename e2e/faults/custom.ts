import "./canvas";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Scene } from "three";
import type { Box } from "../../src/sim/boxes";
import type { Colossus } from "../../src/sim/colossus";
import type { Plate } from "../../src/sim/giant";
import { Drawn, type Frame, type Look, type MakeLook } from "./drawn";

type LookClass = new (scene: Scene, giant: Frame, onLand: () => void, isFought: boolean) => Look;

/**
 * A module for a giant that is not in the game yet. It exports a look class built like the
 * others, `new Look(scene, giant, onLand)`, or a function `make(scene, giant)`. It may also export
 * `frame()`, which returns `{ parts, plates? }`, the boxes the look is drawn around. Without
 * `frame` the look is drawn around the giant of `--map` and can be hunted.
 */
export interface Custom {
  name: string;
  make: MakeLook;
  frame?: () => Frame;
}

const isLook = (v: unknown): v is LookClass =>
  typeof v === "function" && typeof v.prototype?.draw === "function";

export async function loadLook(path: string): Promise<Custom> {
  const mod: Record<string, unknown> = await import(pathToFileURL(resolve(path)).href);
  const frame = typeof mod.frame === "function" ? (mod.frame as () => Frame) : undefined;
  const name = typeof mod.name === "string" ? mod.name : path.replace(/^.*\//, "");
  if (typeof mod.make === "function") return { name, make: mod.make as MakeLook, frame };
  const cls = [mod.default, ...Object.values(mod)].find(isLook);
  if (!cls) throw new Error(`${path} exports no look class with draw() and no make()`);
  return {
    name: typeof mod.name === "string" ? mod.name : cls.name,
    make: (scene: Scene, g: Colossus) => new cls(scene, g, () => {}, true),
    frame,
  };
}

export function drawCustom(c: Custom, giant: Colossus) {
  const frame: { parts: readonly Box[]; plates?: readonly Plate[] } = c.frame?.() ?? giant;
  return { frame, drawn: new Drawn(frame, (s) => c.make(s, frame as Colossus)) };
}
