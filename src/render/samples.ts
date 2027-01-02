/**
 * Plays the recorded sounds and the music. The recordings come in packs: plain scripts that hold
 * the sounds as text, because a page opened from a folder may not fetch files.
 */
type Index = Record<string, [start: number, length: number]>;
type Receive = (pack: string, text: string) => void;
declare global {
  var goliathPack: Receive | undefined;
}

export type Piece = "approach" | "fight" | "inside" | "heart" | "town";
export type Accent = "torn" | "fall" | "lost";
/** One bar of the pieces that keep strict time: three beats at 75 a minute. */
const BAR = 2.4;
const STRICT: ReadonlySet<Piece> = new Set(["fight", "inside"]);

/** When the next bar of a piece begins. A piece without a strict beat can be left at once. */
export const nextBar = (piece: Piece | null, began: number, now: number, bar = BAR) =>
  piece && STRICT.has(piece) ? began + Math.ceil((now - began) / bar - 1e-6) * bar : now;

const arrived = new Map<string, { index: Index; bytes: Uint8Array<ArrayBuffer> }>();
const asked = new Map<string, Promise<void>>();
/** A pack is the length of its list, the list, and then the sounds. */
export function openPack(data: Uint8Array<ArrayBuffer>) {
  const size = new DataView(data.buffer, data.byteOffset).getUint32(0, true);
  const index: Index = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + size)));
  return { index, bytes: data.subarray(4 + size) };
}
/**
 * Gets a pack from its address. In the ZIP the address is a script, because a page opened from a
 * folder may not fetch. Everywhere else it is the pack itself.
 */
export function getPack(pack: string, address: string) {
  let wait = asked.get(pack);
  if (!wait) {
    wait = address.endsWith(".js") ? byScript(pack, address) : byFetch(pack, address);
    asked.set(pack, wait);
  }
  return wait;
}
async function byFetch(pack: string, address: string) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`no sound pack ${pack}: ${answer.status}`);
  arrived.set(pack, openPack(new Uint8Array(await answer.arrayBuffer())));
}
function byScript(pack: string, address: string) {
  window.goliathPack ??= (name, text) => {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    arrived.set(name, openPack(bytes));
  };
  return new Promise<void>((done, fail) => {
    const tag = document.createElement("script");
    tag.src = address;
    tag.onload = () => (arrived.has(pack) ? done() : fail(new Error(`${pack} is empty`)));
    tag.onerror = () => fail(new Error(`no sound pack ${pack}`));
    document.head.append(tag);
  });
}

type Playing = { from: AudioBufferSourceNode; gain: GainNode };
export class Samples {
  private sounds = new Map<string, AudioBuffer>();
  private kinds = new Map<string, string[]>();
  private last = new Map<string, string>();
  private loops = new Map<string, Playing>();
  private piece: Piece | null = null;
  private began = 0;
  private track: Playing | null = null;
  private musicOut: GainNode;
  /** Warnings turn down everything that runs through this. */
  private under: GainNode;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode,
  ) {
    this.under = ctx.createGain();
    this.under.connect(out);
    this.musicOut = ctx.createGain();
    this.musicOut.connect(this.under);
  }

  /** Decodes a few sounds at a time, so that the game keeps its frames. */
  async load(pack: string, address: string) {
    await getPack(pack, address);
    const { index, bytes } = arrived.get(pack) ?? { index: {}, bytes: new Uint8Array() };
    const names = Object.keys(index);
    const take = async () => {
      for (let name = names.pop(); name; name = names.pop()) {
        const [start, length] = index[name];
        const buffer = await this.ctx.decodeAudioData(bytes.slice(start, start + length).buffer);
        this.sounds.set(name, buffer);
        const kind = name.replace(/-\d+$/, "");
        this.kinds.set(kind, [...(this.kinds.get(kind) ?? []), name]);
      }
    };
    await Promise.all([take(), take(), take()]);
    arrived.delete(pack);
  }
  has(kind: string) {
    return this.kinds.has(kind);
  }

  /** Plays one of the recordings of a sound, never the same one twice in a row. */
  play(kind: string, { gain = 1, late = 0, pan = 0, dull = 0, bend = 0.05 } = {}) {
    const all = this.kinds.get(kind);
    if (!all || gain < 0.01) return false;
    const fresh = all.length > 1 ? all.filter((n) => n !== this.last.get(kind)) : all;
    const name = fresh[Math.floor(Math.random() * fresh.length)];
    this.last.set(kind, name);
    const from = this.ctx.createBufferSource();
    from.buffer = this.sounds.get(name) ?? null;
    from.playbackRate.value = 1 + (Math.random() * 2 - 1) * bend;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    let end: AudioNode = from.connect(g);
    if (dull > 0) {
      const low = this.ctx.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = 14000 * (1 - dull) ** 2 + 500;
      end = end.connect(low);
    }
    if (pan) {
      const side = this.ctx.createStereoPanner();
      side.pan.value = pan;
      end = end.connect(side);
    }
    end.connect(this.out);
    from.start(this.ctx.currentTime + late);
    return true;
  }
  /** A warning comes first: music and sea step back while it lasts. */
  warn(kind: string, seconds: number, depth = 0.45, gain = 1) {
    if (!this.play(kind, { gain, bend: 0 })) return false;
    this.hold(depth, seconds);
    return true;
  }
  hold(depth: number, seconds: number) {
    const now = this.ctx.currentTime;
    this.under.gain.cancelScheduledValues(now);
    this.under.gain.setTargetAtTime(depth, now, 0.03);
    this.under.gain.setTargetAtTime(1, now + seconds, 0.25);
  }
  /** Sets how loud a sound that runs all the time is. */
  loop(name: string, gain: number, soft = 0.15) {
    let l = this.loops.get(name);
    if (!l) {
      const buffer = this.sounds.get(name);
      if (!buffer || gain < 0.005) return;
      l = this.run(buffer, this.under, this.ctx.currentTime);
      this.loops.set(name, l);
    }
    l.gain.gain.setTargetAtTime(gain, this.ctx.currentTime, soft);
  }
  private run(buffer: AudioBuffer, to: AudioNode, at: number): Playing {
    const from = this.ctx.createBufferSource();
    from.buffer = buffer;
    from.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    from.connect(gain).connect(to);
    from.start(at);
    return { from, gain };
  }

  loud(volume: number) {
    this.musicOut.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1);
  }
  /** Changes the music at the next bar. The old piece rings out under the new one. */
  music(piece: Piece) {
    const buffer = this.sounds.get(`music-${piece}`);
    if (piece === this.piece || !buffer) return;
    const now = this.ctx.currentTime;
    const at = Math.max(now + 0.05, nextBar(this.piece, this.began, now + 0.05));
    const next = this.run(buffer, this.musicOut, at);
    // A strict piece starts on its first drum; a free one rises out of the last one.
    next.gain.gain.setValueAtTime(0, at);
    next.gain.gain.linearRampToValueAtTime(1, at + (STRICT.has(piece) ? 0.02 : BAR));
    this.leave(at, STRICT.has(piece) ? 0.25 : 0.7);
    this.track = next;
    this.piece = piece;
    this.began = at;
  }
  /** Lets the music die away. */
  silence() {
    this.leave(this.ctx.currentTime, 0.5);
    this.piece = null;
  }
  private leave(at: number, soft: number) {
    if (!this.track) return;
    const { from, gain } = this.track;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.setTargetAtTime(0, at, soft);
    from.stop(at + soft * 8);
    this.track = null;
  }
  /** A short figure. Over the music it waits for the next beat, and the music steps back. */
  accent(name: Accent) {
    const buffer = this.sounds.get(`music-${name}`);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    const at = Math.max(now, nextBar(this.piece, this.began, now, BAR / 3));
    const gain = this.ctx.createGain();
    gain.connect(this.musicOut);
    const from = this.ctx.createBufferSource();
    from.buffer = buffer;
    from.connect(gain);
    from.start(at);
    if (this.track) {
      const g = this.track.gain.gain;
      g.setTargetAtTime(0.3, at, 0.04);
      g.setTargetAtTime(1, at + buffer.duration - 0.8, 0.3);
      return;
    }
    // Without music under it, it is the music, until the next piece begins.
    this.track = { from, gain };
  }
}
