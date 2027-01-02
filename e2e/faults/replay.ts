import { type Fighter, type Input, idle } from "../../src/sim/fighter";
import { type Gear, isGear, type Rig, rig } from "../../src/sim/gear";
import type { Perks } from "../../src/sim/town";
import { CUTTERS, type WeaponId } from "../../src/sim/weapons";
import { World } from "../../src/sim/world";

/** Something other than an input that changed the hunt, before step `step` ran. */
export interface Note {
  step: number;
  kind: string;
  data: unknown;
}
export interface Replay {
  format: 1;
  commit: string;
  map: number;
  seed: number;
  size: number;
  friends: number[];
  notes: Note[];
  inputs: string;
}

export const BYTES = 16;
type Button = { [K in keyof Input]: Input[K] extends boolean ? K : never }[keyof Input];
/** The buttons in the order `Input` declares them. Bit 0 is the first. */
export const BUTTONS = Object.entries(idle())
  .filter(([, v]) => typeof v === "boolean")
  .map(([k]) => k as Button);

const axis = (v: number) => Math.round(Math.max(-1, Math.min(1, v || 0)) * 127) || 0;

export function encode(input: Input, view: DataView, at: number) {
  view.setInt8(at, axis(input.x));
  view.setInt8(at + 1, axis(input.y));
  let bits = 0;
  BUTTONS.forEach((b, i) => {
    if (input[b]) bits |= 1 << i;
  });
  view.setUint16(at + 2, bits, true);
  view.setFloat32(at + 4, input.look.x, true);
  view.setFloat32(at + 8, input.look.y, true);
  view.setFloat32(at + 12, input.look.z, true);
}

export function decode(view: DataView, at: number, out: Input = idle()): Input {
  out.x = view.getInt8(at) / 127;
  out.y = view.getInt8(at + 1) / 127;
  const bits = view.getUint16(at + 2, true);
  BUTTONS.forEach((b, i) => {
    out[b] = (bits & (1 << i)) !== 0;
  });
  out.look.set(
    view.getFloat32(at + 4, true),
    view.getFloat32(at + 8, true),
    view.getFloat32(at + 12, true),
  );
  return out;
}

function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string) {
  const s = atob(text);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

/** Keeps the inputs of a hunt and hands back each one rounded, as the rules must see it. */
export class Recorder {
  private bytes = new Uint8Array(BYTES * 4096);
  private view = new DataView(this.bytes.buffer);
  readonly notes: Note[] = [];
  steps = 0;
  constructor(
    readonly start: { commit: string; map: number; seed: number; size: number; friends: number[] },
  ) {}
  take(input: Input): Input {
    const at = this.steps * BYTES;
    if (at + BYTES > this.bytes.length) {
      const more = new Uint8Array(this.bytes.length * 2);
      more.set(this.bytes);
      this.bytes = more;
      this.view = new DataView(more.buffer);
    }
    encode(input, this.view, at);
    this.steps++;
    return decode(this.view, at);
  }
  note(kind: string, data: unknown) {
    this.notes.push({ step: this.steps, kind, data });
  }
  done(steps = this.steps): Replay {
    const { commit, map, seed, size, friends } = this.start;
    return {
      format: 1,
      commit,
      map,
      seed,
      size,
      friends,
      notes: this.notes.filter((n) => n.step < steps),
      inputs: toBase64(this.bytes.subarray(0, Math.min(steps, this.steps) * BYTES)),
    };
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, name: string) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`Replay: ${name} is no number`);
  return v;
};

export function parse(text: string): Replay {
  const r: unknown = JSON.parse(text);
  if (!isObject(r) || r.format !== 1) throw new Error("Replay: unknown format");
  if (typeof r.inputs !== "string") throw new Error("Replay: no inputs");
  const notes = Array.isArray(r.notes) ? r.notes : [];
  return {
    format: 1,
    commit: typeof r.commit === "string" ? r.commit : "",
    map: num(r.map, "map"),
    seed: num(r.seed, "seed"),
    size: num(r.size, "size"),
    friends: (Array.isArray(r.friends) ? r.friends : []).map((f) => num(f, "friend")),
    notes: notes.map((n: unknown) => {
      if (!isObject(n) || typeof n.kind !== "string") throw new Error("Replay: bad note");
      return { step: num(n.step, "note step"), kind: n.kind, data: n.data };
    }),
    inputs: r.inputs,
  };
}

/** Notes that only describe the hunt and change nothing in it. */
const TOLD = new Set(["player", "fps", "fault", "camera", "look"]);

/** Applies a note. False when its kind is unknown. */
export function apply(world: World, me: Fighter, { kind, data }: Note): boolean {
  const d = isObject(data) ? data : {};
  switch (kind) {
    case "perks":
    case "supply": {
      const perks: Perks = {
        reserves: num(d.reserves, "reserves"),
        tear: num(d.tear, "tear"),
        cooldown: num(d.cooldown, "cooldown"),
      };
      world.supply(perks);
      return true;
    }
    case "gear": {
      const gear = data as Gear;
      if (!isGear(gear)) throw new Error("Replay: bad gear");
      me.rig = rig(gear);
      me.moves.cutter = CUTTERS[gear.weapons[0].id];
      return true;
    }
    case "rig": {
      const r: Rig = {
        range: num(d.range, "range"),
        haul: num(d.haul, "haul"),
        strain: num(d.strain, "strain"),
      };
      me.rig = r;
      return true;
    }
    case "weapon":
    case "cutter": {
      const id = typeof data === "string" ? data : d.id;
      if (typeof id !== "string" || !Object.hasOwn(CUTTERS, id))
        throw new Error("Replay: unknown weapon");
      me.moves.cutter = CUTTERS[id as WeaponId];
      return true;
    }
    case "portal":
    case "portalOpen":
      world.portalOpen = data === true || d.open === true;
      return true;
    case "rest":
      world.rest(data === true || d.spared === true);
      return true;
    case "stepOut":
      world.stepOut(me);
      return true;
    case "fillPortal":
      world.fillPortal();
      return true;
    case "out":
      if (world.outcome === "calm") world.stepOut(me);
      else world.rest(d.spared === true);
      if (d.fill === true) world.fillPortal();
      return true;
    case "inside":
    case "hollow":
      return true;
    case "dead":
      world.giant.setMood("dead");
      return true;
    default:
      return TOLD.has(kind);
  }
}

export function begin(map: number, seed: number, size?: number, friends: number[] = []) {
  const world = new World(seed, map, size);
  world.invite(friends);
  const me = world.join();
  if (!me) throw new Error("No fighter to play");
  return { world, me };
}

/** Plays a recorded hunt again, one step at a time. */
export class Playback {
  readonly world: World;
  readonly me: Fighter;
  readonly length: number;
  readonly unknown = new Set<string>();
  step = 0;
  /** The hunter is inside the body, where the world outside stands still. */
  isInside = false;
  private readonly view: DataView;
  private readonly notes: Note[];
  private next = 0;
  constructor(readonly replay: Replay) {
    ({ world: this.world, me: this.me } = begin(
      replay.map,
      replay.seed,
      replay.size,
      replay.friends,
    ));
    const bytes = fromBase64(replay.inputs);
    if (bytes.length % BYTES) throw new Error("Replay: inputs are cut off");
    this.view = new DataView(bytes.buffer);
    this.length = bytes.length / BYTES;
    this.notes = [...replay.notes].sort((a, b) => a.step - b.step);
  }
  /** The input of the next step, after its notes took effect. */
  input(): Input {
    while (this.next < this.notes.length && this.notes[this.next].step <= this.step) {
      const n = this.notes[this.next++];
      if (!apply(this.world, this.me, n)) this.unknown.add(n.kind);
      if (n.kind === "inside" || n.kind === "hollow") this.isInside = true;
      if (n.kind === "out") this.isInside = false;
    }
    return decode(this.view, this.step++ * BYTES);
  }
  advance() {
    const input = this.input();
    if (this.isInside) return;
    this.world.send(this.me.id, input);
    this.world.step();
    if (this.world.events.some((e) => e.type === "won")) this.world.giant.setMood("dead");
  }
}
