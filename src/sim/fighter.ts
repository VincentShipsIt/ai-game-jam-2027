import { Vector3 } from "three";
import type { Box, Face } from "./boxes";
import { PLAIN_RIG, type Rig } from "./gear";
import type { Plate } from "./giant";
import { Moves } from "./moves";
import type { Route } from "./route";
import { T } from "./tuning";

/** What a controller asks for. A person, a network player and a bot all send the same thing. */
export interface Input {
  /** Strafe, -1 to 1. */
  x: number;
  /** Forward, -1 to 1. */
  y: number;
  /** Where the fighter looks. Unit vector. */
  look: Vector3;
  hook: boolean;
  strike: boolean;
  dodge: boolean;
  /** Tapped in time it parries, held it guards. */
  brace: boolean;
  call: boolean;
  /** Up and off: jump, leave a wall, rise. Only the duel reads it so far. */
  up: boolean;
  /** Lets go of the locked target or takes the next. */
  target: boolean;
}

export const idle = (): Input => ({
  x: 0,
  y: 0,
  look: new Vector3(0, 0, -1),
  hook: false,
  strike: false,
  dodge: false,
  brace: false,
  call: false,
  up: false,
  target: false,
});

export type State = "ground" | "air" | "zip" | "swing" | "climb" | "tether" | "down";
/** Who drives this fighter. Anyone can take over a computer fighter at any time. */
export type Driver = "computer" | "person";

export interface Hook {
  /** The hook is still flying until this reaches zero. */
  flight: number;
  box: Box;
  plate: Plate | null;
  local: Vector3;
  length: number;
  hanging: boolean;
  /** Set into the loose plate its owner clings to, ready for a wrench. */
  isSet?: true;
}

export class Fighter {
  driver: Driver = "computer";
  state: State = "ground";
  health = 100;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  facing = Math.PI;
  hook: Hook | null = null;
  /** What the hook in hand can do. */
  rig: Rig = PLAIN_RIG;
  /** What the hands hold and the move they make. */
  readonly moves = new Moves();
  /** Plates cut on this fly-past, with the strike that cut them. Leaving a plate forgets it. */
  readonly passed = new Map<Plate, number>();
  /** Where a dive, a rising cut or an answer to a dodge carries the fighter. */
  course: {
    box: Box | null;
    plate: Plate | null;
    local: Vector3;
    way: Vector3;
    from: number;
    /** A sweep: how fast, and how far it still goes on after passing. */
    sweep?: { speed: number; on: number };
  } | null = null;
  /** The way round stone that a pull or a carried move flies. */
  route: Route | null = null;
  /** The limb just leapt off. Until the hunter is clear of it, touching it is no landing. */
  left: Box | null = null;
  /** The plate the hook last bit into. */
  bitten: Plate | null = null;
  /** The plate you cut last, and when. The screen shows how far it is. */
  cut: { plate: Plate; time: number } | null = null;
  strain = 0;
  /** Seconds since the giant pulled the cable tight. Zero while it hangs loose. */
  taut = 0;
  grip: number = T.fighter.grip;
  dodge = 0;
  dodgeWait = 0;
  strike = 0;
  sinceHurt = 99;
  downFor = 0;
  airTime = 0;
  /** Seconds on the cable with the hands off the steering keys. */
  calm = 0;
  /** Seconds the steering keys push the same way. */
  push = 0;
  /** On the way down to where you can hang still. */
  isSinking = false;
  /** Speed of the reel right now. Positive draws the cable in, negative pays it out. */
  reel = 0;
  /** Seconds the reel key is held. */
  wound = 0;
  /** Seconds since a cable let go. Hooking again quickly makes you faster. */
  loose = 99;
  /** Hooks in a row without touching the ground. */
  links = 0;
  /** Landed fast, and still sliding. */
  isSliding = false;
  /** Ring ids that already touched this fighter. */
  lastRing = -1;
  on: { box: Box; face: Face; local: Vector3 } | null = null;
  transferWait = 0;
  held = { hook: false, strike: false, dodge: false, call: false };
  /** On the way to the portal with goods from the body. */
  isCarrying = false;
  /** Used by computer fighters. */
  brain = { think: 0, goal: new Vector3(), plate: null as Plate | null, nerve: 0 };

  constructor(readonly id: number) {}

  get cutter() {
    return this.moves.cutter;
  }
  get alive() {
    return this.state !== "down";
  }
  get safe() {
    return this.dodge > T.fighter.dodgeTime - T.fighter.dodgeSafe;
  }
  get onGiant() {
    return (
      this.state === "climb" ||
      this.state === "zip" ||
      (this.state === "tether" && !!this.hook?.hanging)
    );
  }
  release() {
    this.hook = null;
    this.calm = 0;
    this.push = 0;
    this.isSinking = false;
    this.reel = 0;
    this.wound = 0;
    this.strain = 0;
    this.taut = 0;
  }
  /** Off the cable with all the speed there is. */
  letGo() {
    this.release();
    this.state = "air";
    this.airTime = T.fighter.clear;
    this.loose = 0;
  }
}
