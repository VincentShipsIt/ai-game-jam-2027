/**
 * The music, played by code like every other sound. One tune of eight bars is used everywhere;
 * what happens in the game decides who plays it and how hard. Each bar is written just before it
 * is heard, so the music turns with the hunt at the next bar.
 */
export type Mood = "calm" | "hunt" | "inside" | "body" | "portal";
export type Style = "horns" | "strings" | "voices";
type Voice = "horn" | "bow" | "choir" | "low";

/** The tune: [note, beats] for each bar. It climbs once and then falls. */
const TUNE: [number, number][][] = [
  [
    [62, 3],
    [69, 1],
  ],
  [
    [70, 2],
    [69, 2],
  ],
  [
    [67, 3],
    [65, 1],
  ],
  [[64, 4]],
  [
    [62, 3],
    [69, 1],
  ],
  [
    [72, 2],
    [70, 2],
  ],
  [[69, 4]],
  [[62, 4]],
];
/** Root, third and fifth under each bar. */
const CHORDS = [
  [50, 53, 57],
  [46, 50, 53],
  [43, 46, 50],
  [45, 49, 52],
  [50, 53, 57],
  [41, 45, 48],
  [46, 50, 53],
  [50, 57, 62],
];
/** The same walk in a major key, for the open portal. */
const OPEN = [
  [50, 54, 57],
  [43, 47, 50],
  [45, 49, 52],
  [50, 54, 57],
];
const TEMPO: Record<Style, Record<Mood, number>> = {
  horns: { calm: 66, hunt: 88, inside: 60, body: 60, portal: 72 },
  strings: { calm: 84, hunt: 126, inside: 72, body: 76, portal: 92 },
  voices: { calm: 60, hunt: 104, inside: 54, body: 56, portal: 66 },
};
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export class Music {
  private dry: GainNode;
  private hall: GainNode;
  private noise: AudioBuffer;
  private plucked = new Map<number, AudioBuffer>();
  private bar = 0;
  private at = 0;
  private was: Mood | null = null;

  constructor(
    private ctx: BaseAudioContext,
    out: AudioNode,
    public style: Style,
  ) {
    const rate = ctx.sampleRate;
    this.dry = ctx.createGain();
    this.dry.connect(out);
    // A big room: noise that dies away over four seconds.
    const room = ctx.createConvolver();
    const echo = ctx.createBuffer(2, rate * 4, rate);
    for (let c = 0; c < 2; c++) {
      const data = echo.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.42 * t);
        data[i] = soft * (1 - t) ** 3.2;
      }
    }
    room.buffer = echo;
    this.hall = ctx.createGain();
    this.hall.connect(room).connect(out);
    this.noise = ctx.createBuffer(1, rate, rate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Call often. Writes the next bar when the last one is nearly over. */
  play(mood: Mood, ahead = 0.25) {
    const now = this.ctx.currentTime;
    if (this.at < now) this.at = now + 0.06;
    while (this.at < now + ahead) this.write(mood);
  }
  /** Writes one bar and returns when it ends. */
  write(mood: Mood) {
    if (mood !== this.was) this.bar = 0;
    this.was = mood;
    const beat = 60 / TEMPO[this.style][mood];
    this[this.style](mood, this.bar++, this.at, beat);
    this.at += beat * 4;
    return this.at;
  }

  // The three ways to play it.

  private horns(mood: Mood, n: number, t: number, b: number) {
    const chord = this.chord(mood, n);
    if (this.quiet(mood, n, t, b, "horn")) return;
    if (mood === "hunt") {
      for (const [at, v] of [
        [0, 1],
        [1.5, 0.6],
        [2, 0.85],
        [3.5, 0.5],
      ])
        this.drum(t + at * b, v, 62);
      if (n % 4 === 3)
        for (let i = 0; i < 4; i++) this.drum(t + (3 + i / 4) * b, 0.4 + i * 0.15, 90);
      for (let i = 0; i < 8; i++)
        this.held(
          "low",
          chord[0] - (i % 4 === 3 ? 0 : 12),
          t + (i * b) / 2,
          b * 0.42,
          i % 2 ? 0.1 : 0.17,
        );
      if (n % 16 >= 2) this.tune(n, t, b, "horn", -12, 0.2);
      if (n % 16 >= 8) this.tune(n, t, b, "horn", 0, 0.13);
      return;
    }
    for (const note of chord) this.held("horn", note, t, b * 4.2, 0.05);
    this.held("low", chord[0] - 12, t, b * 4.2, 0.1);
    this.drum(t, 0.35, 48);
    this.tune(n, t, b, "horn", mood === "portal" ? 0 : -12, 0.11, mood);
  }

  private picked(chord: number[], t: number, b: number, v: number) {
    const walk = [0, 2, 1, 0, 2, 1, 0, 2];
    for (let i = 0; i < 8; i++) {
      const strong = i === 0 || i === 3 || i === 6;
      this.pluck(chord[walk[i]] + (i % 3 === 2 ? 12 : 0), t + (i * b) / 2, strong ? v : v * 0.55);
    }
  }
  private strings(mood: Mood, n: number, t: number, b: number) {
    const chord = this.chord(mood, n);
    if (this.quiet(mood, n, t, b, "bow")) return;
    this.picked(chord, t, b, mood === "hunt" ? 0.42 : 0.26);
    if (mood === "hunt") {
      for (const i of [0, 3, 6]) {
        this.drum(t + (i * b) / 2, i ? 0.6 : 0.95, 78);
        this.pluck(chord[0] - 12, t + (i * b) / 2, 0.5);
      }
      for (let i = 0; i < 16; i++) this.bone(t + (i * b) / 4, i % 6 === 0 ? 0.16 : 0.06);
      if (n % 16 >= 2) this.tune(n, t, b, "bow", 0, 0.12);
      if (n % 16 >= 8) this.tune(n, t, b, "bow", 12, 0.05);
      this.held("bow", chord[0], t, b * 4, 0.07);
      return;
    }
    this.held("bow", chord[0], t, b * 4.1, 0.05);
    this.held("bow", chord[2], t, b * 4.1, 0.035);
    this.tune(n, t, b, "bow", 0, 0.06, mood);
  }

  private voices(mood: Mood, n: number, t: number, b: number) {
    const chord = this.chord(mood, n);
    if (this.quiet(mood, n, t, b, "choir")) return;
    if (mood === "hunt") {
      for (let i = 0; i < 8; i++)
        this.drum(t + (i * b) / 2, i % 4 === 0 ? 0.9 : 0.3, i % 4 === 0 ? 56 : 84);
      // Short calls on a limping beat.
      for (const i of [0, 3, 6])
        for (const note of chord)
          this.held("choir", note, t + (i * b) / 2, b * 0.55, i ? 0.13 : 0.19);
      this.held("low", chord[0] - 12, t, b * 4, 0.16);
      if (n % 16 >= 2) this.tune(n, t, b, "choir", 0, 0.24);
      if (n % 16 >= 8) this.tune(n, t, b, "choir", 12, 0.1);
      return;
    }
    for (const note of chord) this.held("choir", note, t, b * 4.4, 0.085);
    this.held("low", chord[0] - 12, t, b * 4.2, 0.07);
    this.tune(n, t, b, "choir", 0, 0.14, mood);
    this.bell(chord[n % 3] + 24, t + b * 2, 0.05);
  }

  /** Inside a giant and inside a dead one: almost nothing, so that every sound is heard. */
  private quiet(mood: Mood, n: number, t: number, b: number, lead: Voice) {
    if (mood !== "inside" && mood !== "body") return false;
    const loud = lead === "choir" ? 1.7 : 1;
    const [root, , fifth] = CHORDS[n % 8];
    this.held("low", root - 12, t, b * 4.3, 0.09);
    if (mood === "inside") {
      this.held(lead, root + 12, t, b * 4.3, 0.035 * loud);
      this.held(lead, fifth + 12, t + b, b * 3.2, 0.03 * loud);
      for (const [i, [note]] of TUNE[n % 8].entries()) this.bell(note + 12, t + i * 2 * b, 0.07);
    } else if (n % 2 === 0) {
      for (const [i, [note]] of TUNE[n % 8].entries()) this.pluck(note - 12, t + i * 2 * b, 0.28);
      this.bone(t + 3.5 * b, 0.1);
    }
    return true;
  }
  private chord(mood: Mood, n: number) {
    return mood === "portal" ? OPEN[n % 4] : CHORDS[n % 8];
  }
  private tune(n: number, t: number, b: number, who: Voice, up: number, v: number, mood?: Mood) {
    if (mood === "portal") {
      const notes = [
        [66, 69],
        [71, 74],
        [73, 69],
        [74, 74],
      ][n % 4];
      for (const [i, note] of notes.entries()) this.held(who, note + up, t + i * 2 * b, b * 2.1, v);
      return;
    }
    let from = t;
    for (const [note, beats] of TUNE[n % 8]) {
      this.held(who, note + up, from, beats * b * 1.04, v);
      from += beats * b;
    }
  }

  // The instruments.

  /** A long note: a few slightly different saws through the shape of a horn, a bow or a mouth. */
  private held(who: Voice, note: number, t: number, time: number, v: number) {
    const { ctx } = this;
    const f = hz(note);
    const slow = Math.min(time * 0.35, { horn: 0.12, bow: 0.16, choir: 0.22, low: 0.03 }[who]);
    const loud = v * { horn: 1.25, bow: 1.25, choir: 2.6, low: 0.7 }[who];
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(loud, t + slow);
    gain.gain.setValueAtTime(loud, t + Math.max(slow, time - 0.12));
    gain.gain.linearRampToValueAtTime(0, t + time + 0.25);
    const mix = ctx.createGain();
    const end = t + time + 0.3;
    const shake = ctx.createOscillator();
    shake.frequency.value = who === "choir" ? 5.1 : 5.6;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(
      who === "low" ? 0 : who === "horn" ? 5 : 13,
      t + Math.min(time, 0.9),
    );
    shake.connect(depth);
    shake.start(t);
    shake.stop(end);
    for (const off of who === "low" ? [0, 5] : [-8, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = off;
      depth.connect(o.detune);
      o.connect(mix);
      o.start(t);
      o.stop(end);
    }
    if (who === "choir") {
      // An open "ah", closing to "oh" on low notes.
      const shape =
        note < 58
          ? [
              [480, 1],
              [820, 0.5],
              [2500, 0.08],
            ]
          : [
              [720, 1],
              [1150, 0.6],
              [2700, 0.16],
            ];
      for (const [at, much] of shape) {
        const band = ctx.createBiquadFilter();
        band.type = "bandpass";
        band.frequency.value = at;
        band.Q.value = 5;
        const part = ctx.createGain();
        part.gain.value = much;
        mix.connect(band).connect(part).connect(gain);
      }
    } else {
      const low = ctx.createBiquadFilter();
      low.type = "lowpass";
      const top = { horn: 2700, bow: 2900, low: 620 }[who];
      low.Q.value = 0.8;
      low.frequency.setValueAtTime(top * 0.25, t);
      low.frequency.linearRampToValueAtTime(top, t + slow * 1.5);
      low.frequency.linearRampToValueAtTime(top * 0.6, t + time);
      mix.connect(low).connect(gain);
    }
    this.send(gain, who === "low" ? 0.1 : 0.55);
  }
  /** A plucked string: a short noise that runs around a loop as long as the note's wave. */
  private pluck(note: number, t: number, v: number) {
    const { ctx } = this;
    let buffer = this.plucked.get(note);
    if (!buffer) {
      const rate = ctx.sampleRate;
      const loop = Math.round(rate / hz(note));
      buffer = ctx.createBuffer(1, rate * 2, rate);
      const data = buffer.getChannelData(0);
      let soft = 0;
      for (let i = 0; i < loop; i++) {
        soft += (Math.random() * 2 - 1 - soft) * 0.45;
        data[i] = soft;
      }
      for (let i = loop; i < data.length; i++)
        data[i] = 0.4985 * (data[i - loop] + data[Math.max(0, i - loop - 1)]);
      this.plucked.set(note, buffer);
    }
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = v;
    s.connect(gain);
    s.start(t);
    this.send(gain, 0.3);
  }
  private drum(t: number, v: number, f: number) {
    const { ctx } = this;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f * 2.4, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.7);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(v * 0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    o.connect(gain);
    o.start(t);
    o.stop(t + 0.85);
    this.send(gain, 0.35);
    this.hit(t, v * 0.5, 900, 0.1);
  }
  private bone(t: number, v: number) {
    this.hit(t, v * 1.6, 3200, 0.05);
  }
  private hit(t: number, v: number, f: number, time: number) {
    const { ctx } = this;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = f;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(v, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + time);
    s.connect(band).connect(gain);
    s.start(t, Math.random() * 0.8, time + 0.02);
    this.send(gain, 0.3);
  }
  private bell(note: number, t: number, v: number) {
    const { ctx } = this;
    for (const [times, loud, time] of [
      [1, 1, 3],
      [2.76, 0.4, 1.6],
      [5.4, 0.15, 0.8],
    ]) {
      const o = ctx.createOscillator();
      o.frequency.value = hz(note) * times;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(v * loud, t);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + time);
      o.connect(gain);
      o.start(t);
      o.stop(t + time);
      this.send(gain, 0.7);
    }
  }
  private send(from: AudioNode, far: number) {
    const gain = this.ctx.createGain();
    gain.gain.value = far;
    from.connect(this.dry);
    from.connect(gain).connect(this.hall);
  }
}
