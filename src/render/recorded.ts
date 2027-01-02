import type { GiantEvent, Warning } from "../sim/giant";
import type { Kind } from "../sim/inside";
import type { Feel } from "../sim/stages";
import { T } from "../sim/tuning";
import type { Move } from "../sim/weapons";
import { type Piece, Samples, type Shelf } from "./samples";

/** What the music follows. */
export type Mood =
  "approach" | "hunt" | "fall" | "inside" | "heart" | "body" | "calm" | "portal" | "lost";
/** What came down on the ground, or on the giant's own body. */
export type Landing =
  | Extract<GiantEvent, { type: "impact" }>["kind"]
  | "slap"
  | "bell"
  | "wipe";
export type Ground = "water" | "stone" | "salt";

const MUSIC = 0.55;
/** As far as a step is heard, in metres, and how fast its sound travels. */
const FAR = 230;
const SPEED = 343;
/** The game tells all the time that a giant hears you. The bell rings when it begins to, after this. */
const QUIET = 6;
/** Your own steps are always there, so they stay far below the blows. */
const STEP = 0.32;
/** Who falls into the water faster than this, in metres a second, makes more than a step. */
const SPLASH = 18;
/** A browser's compressor makes everything this much louder by itself. Measured: 3 dB. */
const BOOST = 1.413;

const PIECES: Record<Mood, Piece | null> = {
  approach: "approach",
  hunt: "fight",
  fall: null,
  inside: "inside",
  heart: "heart",
  body: "inside",
  calm: "town",
  portal: "town",
  lost: null,
};
const MOVES: Record<Exclude<Move, "quick" | "heavy">, string> = {
  arrive: "arrive",
  pass: "pass-cut",
  dive: "dive-land",
  rise: "rise-cut",
  counter: "counter",
  wrench: "wrench",
};
/** The sound of each announced blow, and how long and how far the rest steps back for it. */
const WARNINGS: Record<Warning, [sound: string, seconds: number, depth: number] | null> = {
  stomp: ["stomp-warn", 1, 0.65],
  slam: ["hand-warn", 1.4, 0.6],
  sweep: ["hand-warn", 1.4, 0.6],
  slap: ["hand-warn", 1.4, 0.6],
  wipe: ["hand-warn", 1.4, 0.6],
  bell: ["stomp-warn", 1, 0.65],
  roll: ["roll-warn", 2.2, 0.5],
  dig: ["dig-warn", 1.2, 0.6],
  set: null,
};
const NAMES = ["breakpalm", "keelpicker", "hushbill"];

/** The recorded sounds. The levels between them are in the recordings; here is only distance. */
export class Recorded {
  private samples: Samples | null = null;
  private ctx: BaseAudioContext | null = null;
  private was: Mood | null = null;
  private isIndoors = false;
  private isAlive = false;
  private lastHeard = -QUIET - 1;
  private volume = MUSIC;

  constructor(
    private map: number,
    private shelf: Shelf,
  ) {}

  /** Call it from a click: a browser allows sound only then. */
  start() {
    if (!this.ctx) this.open(new AudioContext());
    if (this.ctx instanceof AudioContext) void this.ctx.resume();
  }
  open(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const out = ctx.createGain();
    out.gain.value = 0.8;
    // Catches the moments when much happens at once. A single sound passes as it is.
    const top = ctx.createDynamicsCompressor();
    top.threshold.value = -8;
    top.knee.value = 6;
    top.ratio.value = 8;
    top.attack.value = 0.002;
    top.release.value = 0.18;
    const back = ctx.createGain();
    back.gain.value = 1 / BOOST;
    out.connect(top).connect(back).connect(ctx.destination);
    this.samples = new Samples(ctx, out, this.shelf);
    this.samples.loud(this.volume);
    this.places();
  }
  /** The music on or off. */
  music(isOn: boolean) {
    this.volume = isOn ? MUSIC : 0;
    this.samples?.loud(this.volume);
  }

  mood(now: Mood) {
    const s = this.samples;
    if (!s) return;
    // A piece whose pack is still on its way is asked for again with the next picture.
    const piece = PIECES[now];
    if (piece) s.music(piece);
    if (now === this.was) return;
    this.was = now;
    if (piece) return;
    s.silence();
    if (now === "fall" || now === "lost") s.accent(now);
  }

  impact(near: number, what: Landing) {
    const s = this.samples;
    if (!s || near <= 0) return;
    const metres = (1 - near) * FAR;
    const loud = near ** 1.3;
    if (what === "step") {
      // Only a step may come late. A blow that can hit you must be heard when it lands.
      const late = metres / SPEED;
      const close = Math.max(0, Math.min(1, (90 - metres) / 60));
      s.play("step-near", { gain: loud * Math.sqrt(close), late, dull: metres / FAR / 2 });
      s.play("step-far", { gain: Math.sqrt(near * (1 - close)), late });
      return;
    }
    if (what === "wipe") {
      // Its hand went over bronze, and did not fall on it.
      s.play("hand-land", { gain: 0.6 * loud });
      s.play("plate-loose", { gain: 0.5 * loud });
      return;
    }
    const kind = what === "stab" ? "hushbill-stab" : what === "stomp" ? "" : "hand-land";
    // Each pack has the blows of one giant.
    if (!s.has(kind) || !s.play(kind, { gain: loud })) s.play("step-near", { gain: 1.15 * loud });
    if (what === "bell") s.play("bell-heard", { gain: loud, bend: 0 });
  }
  roar(isWarning = false) {
    // Together they would blur, and the warning matters more.
    if (isWarning) return;
    this.samples?.play(`roar-${NAMES[this.map]}`, { bend: 0.03 });
  }
  rolls(near: number) {
    this.samples?.loop("roll-loop", near ** 1.3, 0.12);
  }
  /** It shakes itself, and all its armour with it. */
  shakes() {
    this.samples?.play("shudder");
  }
  /** Its hand closes a plate that hung loose. */
  press(near: number) {
    this.samples?.play("plate-loose", { gain: 0.9 * near ** 1.3 });
  }
  /** Call it with every picture: how near its waterfalls are. */
  falling(near: number) {
    this.samples?.loop("sea-storm-loop", 0.5 * near, 0.3, 700);
  }
  knees() {
    this.samples?.play(`knees-${NAMES[this.map]}`, { bend: 0.02 });
  }
  breath(part: "whistle" | "gulp" | "hush") {
    const s = this.samples;
    if (!s) return;
    const { whistle, gulp, hush } = T.hushbill;
    if (part === "whistle") s.warn("hushbill-whistle", whistle);
    else if (part === "gulp") s.warn("hushbill-gulp", gulp, 0.7);
    else s.warn("hushbill-hush", hush, 0.06);
  }
  heard() {
    const now = this.ctx?.currentTime ?? 0;
    const isNews = now - this.lastHeard > QUIET;
    this.lastHeard = now;
    if (isNews) this.samples?.warn("bell-heard", 0.8, 0.7);
  }
  foretell(kind: Warning, near: number, isMine: boolean) {
    const warning = WARNINGS[kind];
    // What is meant for you is always heard in full.
    const gain = isMine ? 1 : near ** 1.3;
    if (warning && gain >= 0.05) this.samples?.warn(...warning, gain);
  }
  mend() {
    this.samples?.play("mend");
  }
  falls() {
    this.samples?.play("tear-off");
    this.samples?.play("collapse", { late: 0.5 });
  }

  throwing() {
    this.samples?.play("hook-throw");
  }
  hook(plate: boolean) {
    this.samples?.play(plate ? "bite-bronze" : "bite-stone");
  }
  haul(caught: boolean) {
    this.samples?.play("winch-haul", { gain: caught ? 1.2 : 0.7 });
  }
  strain(amount: number) {
    this.samples?.loop("rope-load-loop", amount, 0.05);
  }
  snap() {
    this.samples?.play("rope-snap");
  }

  strike(hit: boolean, heavy: boolean, gain = 1) {
    this.samples?.play(hit ? (heavy ? "heavy-hide" : "quick-hide") : "whiff", { gain });
  }
  windup() {
    this.samples?.play("windup");
  }
  wound() {
    this.samples?.play("seam", { gain: 0.35, bend: 0 });
  }
  blow(move: Move, hit: boolean, weight: number, feel: Feel, on: "armour" | "stone") {
    const s = this.samples;
    if (!s) return;
    if (!hit) {
      s.play("whiff", { gain: 0.8 + 0.5 * weight });
      return;
    }
    if (feel === "dull") {
      s.play("dull-clink");
      return;
    }
    const gain = feel === "deep" ? 1.1 : 0.85;
    const ground = on === "armour" ? "bronze" : "hide";
    if (move === "quick" || move === "heavy") s.play(`${move}-${ground}`, { gain });
    else s.play(MOVES[move], { gain });
  }
  seam() {
    this.samples?.play("seam");
  }
  evaded() {
    this.samples?.play("evaded");
  }
  crack(stage: number) {
    this.samples?.play(stage > 1 ? "plate-loose" : "plate-crack");
  }
  rip() {
    this.samples?.play("tear-off");
    if (!this.isIndoors) this.samples?.accent("torn");
  }
  hurt() {
    this.samples?.play("hurt");
  }
  horn() {
    this.samples?.play("horn", { bend: 0 });
  }
  leap() {
    this.samples?.play("leap");
  }
  rush(speed: number) {
    const air = Math.max(0, Math.min(1, (speed - 15) / 45));
    this.samples?.loop("flight-wind-loop", 1.4 * air * air, 0.09);
  }
  step(hard: number, ground: Ground) {
    this.samples?.play(`foot-${ground}`, { gain: STEP * hard, bend: 0.08 });
  }
  /** You come down, this fast in metres a second. */
  touch(speed: number, ground: Ground) {
    this.step(Math.max(0.6, Math.min(1.6, speed / 12)), ground);
    if (ground === "water" && speed > SPLASH)
      this.samples?.play("fall-water", { gain: Math.min(0.7, speed / 50) });
  }

  inside(isAlive: boolean) {
    this.isIndoors = true;
    this.isAlive = isAlive;
    this.samples?.play("bloom");
    this.places();
  }
  outside() {
    this.isIndoors = false;
    this.places();
  }
  /** The air around you: the sea, or the body and what fills it. */
  places() {
    const s = this.samples;
    if (!s) return;
    const indoors = this.isIndoors ? 1 : 0;
    s.loop("sea-storm-loop", 1 - 0.92 * indoors, 0.6);
    s.loop("inside-giant-loop", indoors, 0.6);
    s.loop("salt-hall-loop", indoors, 0.6);
    s.loop("street-water-loop", indoors, 0.6);
  }
  /** One beat of its heart. The picture says when. */
  beat() {
    if (this.isIndoors && this.isAlive) this.samples?.play("heart-loop", { gain: 0.8, bend: 0 });
  }
  warn(kind: Kind) {
    this.samples?.warn("guard-warn", 0.7, 0.7, kind === "guardian" ? 1.2 : 0.8);
  }
  gone() {
    this.samples?.play("gone");
  }
  bloom() {
    this.samples?.play("bloom");
  }
  flood() {
    this.samples?.play("flood");
  }
  groan() {
    const s = this.samples;
    if (this.map === 1) s?.warn("street-groan", 2, 0.6);
    else if (this.map === 2) s?.warn("lung-fold", 1.6, 0.6, 1.3);
    else s?.play("roar-breakpalm", { gain: 0.6 });
  }
  turn() {
    this.samples?.play("street-turn");
  }
  lung(isIn: boolean) {
    this.samples?.play(isIn ? "lung-in" : "lung-out");
  }
  give() {
    this.samples?.warn("tile-give", 0.5, 0.75);
  }
  land() {
    this.samples?.play("step-near", { gain: 0.7 });
  }
  /** A cut into the flesh of its heart. */
  cut() {
    this.samples?.play("heavy-hide");
    this.samples?.play("bite-stone");
    this.roar();
  }
  /** The heart is out, and the mountain lies down. */
  taken() {
    this.samples?.play("heavy-hide");
    this.samples?.play("collapse");
  }
}
