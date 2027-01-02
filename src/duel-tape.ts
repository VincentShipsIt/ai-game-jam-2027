/** Keeps the inputs of a duel, in the same bytes as a saved hunt, so that it can be played again. */
import { BYTES, pack, unpack } from "./replay";
import { Duel } from "./sim/duel";
import { type Input, idle } from "./sim/fighter";

export class DuelTape {
  readonly duel: Duel;
  private bytes = new Uint8Array(BYTES * 4096);
  private view = new DataView(this.bytes.buffer);
  steps = 0;
  constructor(readonly seed: number) {
    this.duel = new Duel(seed);
  }
  /** One step. The input is rounded to what is kept. */
  step(input: Input) {
    if ((this.steps + 1) * BYTES > this.bytes.length) {
      const more = new Uint8Array(this.bytes.length * 2);
      more.set(this.bytes);
      this.bytes = more;
      this.view = new DataView(more.buffer);
    }
    this.duel.send(0, pack(input, this.view, this.steps++ * BYTES));
    this.duel.step();
  }
  save() {
    let text = "";
    const used = this.bytes.subarray(0, this.steps * BYTES);
    for (let i = 0; i < used.length; i += 8192)
      text += String.fromCharCode(...used.subarray(i, i + 8192));
    return JSON.stringify({ duel: 1, seed: this.seed, inputs: btoa(text) });
  }
}

/** Plays a saved duel again, one step at a time. */
export function replayDuel(text: string) {
  const file = JSON.parse(text) as { duel?: number; seed?: number; inputs?: string };
  if (file.duel !== 1 || typeof file.seed !== "number" || typeof file.inputs !== "string")
    throw new Error("This is not a saved duel.");
  const raw = atob(file.inputs);
  const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const duel = new Duel(file.seed);
  const input = idle();
  const steps = Math.floor(bytes.length / BYTES);
  let at = 0;
  return {
    duel,
    get isOver() {
      return at >= steps;
    },
    step() {
      if (at >= steps) return;
      duel.send(0, unpack(view, at++ * BYTES, input));
      duel.step();
    },
  };
}
