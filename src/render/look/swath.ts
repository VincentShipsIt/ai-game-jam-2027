import { Matrix4, type MeshStandardMaterial, Quaternion, Vector3, Vector4 } from "three";
import type { Giant, Plate } from "../../sim/giant";
import { T } from "../../sim/tuning";
import { type Stroke, smooth } from "../../sim/wipe";

/** Half the width, the length and the thickness of a hand. */
const HAND = new Vector3(12, 5, 16.5);
/** Half the width of whoever clings there, and how near to the hand they are met by it. */
const BODY = 0.5 + T.wipe.near;
/** Under a palm that runs this far above the stone somebody fits. Only raised armour is wiped. */
const ROOM = 2;
const mid = new Vector3();
const half = new Vector3();
const back = new Quaternion();

/**
 * The strip of the body that a wiping hand sweeps, in the space of the stroke, whose way is +Z:
 * along it from where the fingertips wait to where they come to rest, and across it. `plate` is
 * the armour that stands out from that side.
 */
export function swathOf(stroke: Stroke, plate: Plate) {
  const { box, face, end, turn, from, beyond } = stroke;
  const strip = {
    start: HAND.z - from - T.wipe.draw,
    end: HAND.z + beyond + BODY,
    left: -HAND.x - BODY,
    right: HAND.x + BODY,
  };
  const stone = box.half.getComponent(face.axis);
  if (plate.part !== box || Math.abs(end.getComponent(face.axis)) - HAND.y - stone < ROOM)
    return strip;
  back.copy(turn).invert();
  mid.copy(plate.local).sub(end).applyQuaternion(back);
  half.copy(plate.box.half).applyQuaternion(back);
  const wide = Math.abs(half.x) + T.wipe.near,
    long = Math.abs(half.z) + T.wipe.near;
  return {
    start: Math.max(strip.start, mid.z - long),
    end: Math.min(strip.end, mid.z + long),
    left: Math.max(strip.left, mid.x - wide),
    right: Math.min(strip.right, mid.x + wide),
  };
}

/**
 * Marks the way a wiping hand will take. They are painted by the armour itself, so they lie on it
 * however it curves, and cover exactly the strip where the hand meets you.
 */
export class Swath {
  /** From the world to the space of the stroke. */
  private readonly into = { value: new Matrix4() };
  /** Where it starts, how far it shows by now, and its left and right edge. */
  private readonly strip = { value: new Vector4() };
  /** How far the chevrons have run. */
  private readonly run = { value: 0 };
  /** Colour and strength. */
  private readonly ink = { value: new Vector4() };
  private readonly place = new Matrix4();
  private readonly one = new Vector3(1, 1, 1);
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** Lets this material show the marks. */
  paint(material: MeshStandardMaterial) {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `swath ${key}`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, {
        swathInto: this.into,
        swathStrip: this.strip,
        swathRun: this.run,
        swathInk: this.ink,
      });
      shader.vertexShader = `uniform mat4 swathInto; varying vec3 swathAt;\n${shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 swathP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          swathP = instanceMatrix * swathP;
        #endif
        swathAt = (swathInto * modelMatrix * swathP).xyz;`,
      )}`;
      shader.fragmentShader = `uniform vec4 swathStrip; uniform vec4 swathInk; uniform float swathRun; varying vec3 swathAt;
      ${shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (swathInk.w > 0.) {
          vec3 facing = cross(dFdx(swathAt), dFdy(swathAt));
          float wide = (swathStrip.w - swathStrip.z) * .5;
          float side = abs(swathAt.x - swathStrip.z - wide);
          // Only what faces the hand, and nothing above its palm: not the other hand that lies there.
          float on = step(side, wide) * step(swathStrip.x, swathAt.z) * step(swathAt.z, swathStrip.y)
            * smoothstep(.12, .35, abs(facing.y) / max(1e-9, length(facing)))
            * smoothstep(-15., -12., swathAt.y) * step(swathAt.y, -2.5);
          float soft = max(.02, fwidth(swathAt.z) + fwidth(side));
          float edge = smoothstep(wide - .4 - soft, wide - .4, side);
          float turn = abs(mod(swathAt.z + side * .5 - swathRun, ${CHEVRON.toFixed(1)}) - ${(CHEVRON / 2).toFixed(2)});
          float mark = on * swathInk.w * max(.06, max(edge, 1. - smoothstep(.42, .42 + soft, turn)));
          diffuseColor.rgb *= 1. - mark;
          totalEmissiveRadiance = mix(totalEmissiveRadiance, swathInk.rgb, mark);
        }`,
      )}`;
    };
  }

  draw(g: Giant, time: number) {
    const arm = g.drawn;
    const { value: ink } = this.ink;
    ink.w = 0;
    if (!arm?.stroke || arm.left === null) return;
    const { box, end, turn } = arm.stroke;
    this.into.value
      .compose(box.pos, box.quat, this.one)
      .multiply(this.place.compose(end, turn, this.one))
      .invert();
    const { start, end: last, left, right } = swathOf(arm.stroke, g.chest);
    // It runs out from the hand, and lies there long before the hand comes.
    const shown = smooth(arm.clock / 0.35);
    this.run.value = this.isCalm ? 0 : (time * 7) % CHEVRON;
    this.strip.value.set(start, start + (last - start) * shown, left, right);
    if (arm.left < 0.4) ink.set(0.9, 0.88, 0.82, 0.9);
    else ink.set(0.85, 0.4, 0.06, 0.85);
  }
}

/** How far apart the chevrons are. */
const CHEVRON = 6;
