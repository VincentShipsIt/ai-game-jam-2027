/** Counts what makes players lose their way in a hunt seen through the camera. */
import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { Track } from "./hunts";
import { watch } from "./hunts";
import { see } from "./look";
import { DT, type Page } from "./page";

const UP = new Vector3(0, 1, 0);
const deg = Math.PI / 180;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Above these it counts. Degrees a second, metres and degrees from one picture to the next. */
export const LIMITS = { turn: 60, against: 5, after: 0.3, cutTurn: 6, cutPlace: 1, shake: 0.03 };

export interface Moment {
  kind: string;
  /**
   * Seconds of the hunt where it begins, as the rules count them, and the step where it is worst.
   * What is counted in seconds is worst at its end.
   */
  from: number;
  step: number;
  seconds: number;
  /** How bad: degrees a second, seconds, metres or degrees, by kind. */
  worst: number;
  state: string;
  cause: string;
  note: string;
}
export interface Result {
  place: string;
  who: string;
  seed: number;
  map: number;
  seconds: number;
  fight: number;
  targetSeen: number;
  targetIn: number;
  bothSeen: number;
  /** Seconds in which the player did not look away on purpose, and those with the target visible. */
  meant: number;
  meantSeen: number;
  /** Seconds without the target, by reason. */
  lostBy: Record<string, number>;
  hidden: number;
  hiddenLongest: number;
  outLongest: number;
  still: number[];
  against: number;
  handTime: number;
  cuts: number;
  cutCauses: Record<string, number>;
  /** Times the rules put the hunter somewhere else. */
  set: number;
  /** Pictures in which the lens swept after them by more than a metre. */
  sweep: number;
  shake: number;
  /** Pixels the background moves from one picture to the next at a hit, in a picture 720 high. */
  hits: number[];
  /** On the ground with the target near: where hunter and target stand, size, distance. */
  duel: { hunter: number; target: number; tall: number; far: number; fov: number }[];
  covers: number;
  close: number;
  cost: number[];
  turned: Record<string, number>;
  drift: number;
  moments: Moment[];
}

/** One stretch of pictures in which something is wrong. */
class Run {
  private now: Moment | null = null;
  private good = 0;
  private readonly causes = new Map<string, number>();
  constructor(
    private readonly kind: string,
    private readonly into: Moment[],
    /** Seconds that may lie between two pictures of the same moment. */
    private readonly gap: number,
    private readonly least: number,
  ) {}
  add(
    isBad: boolean,
    worst: number,
    page: Page,
    steps: number,
    causes: Record<string, number>,
    note = "",
  ) {
    if (!isBad) {
      this.good += DT;
      if (this.now && this.good > this.gap) this.end();
      return;
    }
    const time = (page.hall ?? page.world).time;
    this.now ??= {
      kind: this.kind,
      from: time,
      step: steps,
      seconds: 0,
      worst: 0,
      state: page.me.state,
      cause: "",
      note,
    };
    const { now } = this;
    now.seconds += DT + (now.seconds ? this.good : 0);
    this.good = 0;
    if (worst > now.worst) {
      now.worst = worst;
      now.step = steps;
      now.state = page.me.state;
      if (note) now.note = note;
    }
    for (const [name, by] of Object.entries(causes))
      this.causes.set(name, (this.causes.get(name) ?? 0) + Math.abs(by));
  }
  end() {
    const { now } = this;
    if (now && now.seconds >= this.least) {
      const all = [...this.causes].filter(([, by]) => by > 0.01).sort((p, q) => q[1] - p[1]);
      const sum = all.reduce((n, [, by]) => n + by, 0);
      now.cause = all
        .slice(0, 3)
        .map(([name, by]) => `${name} ${Math.round((100 * by) / sum)}%`)
        .join(", ");
      this.into.push(now);
    }
    this.now = null;
    this.causes.clear();
  }
}

const side = new Vector3();
const over = new Vector3();
/** An offset as seen along a look: to the side, up, and ahead. */
function along(off: Vector3, look: Vector3, out: Vector3) {
  side.crossVectors(look, UP).normalize();
  over.crossVectors(side, look);
  return out.set(off.dot(side), off.dot(over), off.dot(look));
}
/** A player who looks this far past the target means to, and this long it takes to look back. */
const AWAY = 40 * deg;
const BACK = 0.7;
const before = new Vector3();
const after = new Vector3();
/** Metres the lens moved against the hunter in one picture, beyond what the look explains. */
export function stride(off: Vector3, was: Vector3, look: Vector3, lookWas: Vector3) {
  const turned = along(off, look, after).distanceTo(along(was, lookWas, before));
  return Math.min(turned, off.distanceTo(was));
}

const ray = new Vector3();
/** How far the middle and the corners of the background moved, in pixels. */
function background(lens: PerspectiveCamera, was: Quaternion, fov: number) {
  const tall = Math.tan((lens.fov * deg) / 2),
    before = Math.tan((fov * deg) / 2);
  let most = 0;
  for (const [x, y] of [
    [0, 0],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    ray.set(x * before * lens.aspect, y * before, -1).applyQuaternion(was);
    ray.applyQuaternion(turnBack.copy(lens.quaternion).invert());
    const px = (ray.x / -ray.z / (tall * lens.aspect) - x) * 640,
      py = (ray.y / -ray.z / tall - y) * 360;
    most = Math.max(most, Math.hypot(px, py));
  }
  return most;
}
const turnBack = new Quaternion();

/** A defender or a bud between the hunter and where the lens wants to be inside, or "". */
function pulledBy({ hall, me, look }: Page) {
  const chest = before.copy(me.pos).setY(me.pos.y + 1.3);
  return hall?.aimAt(chest, after.copy(look).negate(), 9, 0)?.box.name ?? "";
}

export function judge(track: Track, eyes: "same" | "live", aspect?: number): Result {
  const moments: Moment[] = [];
  const runs = {
    turn: new Run("turns by itself", moments, 0.15, 0.03),
    against: new Run("turns against the hand", moments, 0.15, 0.03),
    hidden: new Run("hunter hidden or outside", moments, 0.05, 0.25),
    lost: new Run("target not in the picture", moments, 0.1, 1),
    shake: new Run("shakes", moments, 0.05, 0.1),
    company: new Run("company before the hunter", moments, 0.1, 0.4),
  };
  const r: Result = {
    place: track.place,
    who: track.who,
    seed: track.seed,
    map: track.map,
    seconds: 0,
    fight: 0,
    targetSeen: 0,
    targetIn: 0,
    bothSeen: 0,
    meant: 0,
    meantSeen: 0,
    lostBy: {},
    hidden: 0,
    hiddenLongest: 0,
    outLongest: 0,
    still: [],
    against: 0,
    handTime: 0,
    cuts: 0,
    cutCauses: {},
    set: 0,
    sweep: 0,
    shake: 0,
    hits: [],
    duel: [],
    covers: 0,
    close: 0,
    cost: [],
    turned: {},
    drift: 0,
    moments,
  };
  const way = new Vector3(),
    last = new Vector3(),
    off = new Vector3(),
    was = new Vector3(),
    stood = new Vector3(),
    lookWas = new Vector3();
  const toGaze = new Vector3(),
    toTarget = new Vector3();
  let seen = 0,
    sinceAway = 9,
    hidden = 0,
    out = 0,
    since = 9,
    handX = 0,
    handY = 0,
    fell = false,
    sinceHit = 99,
    wide = 62,
    sinceSet = 9,
    fixedWas = 0,
    stateWas = "",
    lost = 0;
  const facing = new Quaternion();
  const { drift } = watch(
    track,
    eyes,
    (page, hand, steps, twin, gaze) => {
      const { lens, me, world, hall } = page;
      // Once it is down the lens goes far away on purpose.
      if (!hall && world.outcome !== "fighting") {
        if (!fell) {
          fell = true;
          moments.push({
            kind: "cut to the fall",
            from: world.time,
            step: steps,
            seconds: 0,
            worst: lens.position.distanceTo(was.clone().add(me.pos)),
            state: me.state,
            cause: "watchFall sets the lens elsewhere in one picture",
            note: "",
          });
        }
        return;
      }
      r.seconds += DT;
      r.cost.push(page.cost);
      lens.getWorldDirection(way);
      off.subVectors(lens.position, me.pos);
      const s = see(page);
      const isHand = hand.x !== 0 || hand.y !== 0;
      if (isHand) {
        since = 0;
        r.handTime += DT;
        if (Math.abs(hand.x) > 1e-3) handX = -Math.sign(hand.x);
        if (Math.abs(hand.y) > 1e-3) handY = -Math.sign(hand.y);
      } else since += DT;
      sinceHit = page.wasHit ? 0 : sinceHit + 1;
      if (twin) {
        if (seen > 30 && sinceHit < 8 && !isHand) r.hits.push(background(twin.lens, facing, wide));
        facing.copy(twin.lens.quaternion);
        wide = twin.lens.fov;
      }
      if (s.target && me.state === "ground" && s.target.box.pos.distanceTo(me.pos) < 12)
        r.duel.push({
          hunter: s.hunterAt,
          target: s.targetIn ? s.targetAt : Number.NaN,
          tall: s.tall,
          far: lens.position.distanceTo(me.pos),
          fov: lens.fov,
        });
      if (seen++ > 30) {
        const level = Math.cos(Math.asin(way.y));
        const yaw = wrap(Math.atan2(way.x, way.z) - Math.atan2(last.x, last.z));
        const pitch = Math.asin(way.y) - Math.asin(last.y);
        // What is left after the hand is what the game did by itself.
        const ownX = wrap(yaw + hand.x) * level,
          ownY = pitch + hand.y;
        const own = Math.hypot(ownX, ownY);
        const speed = own / DT / deg;
        const causes = page.turns(level);
        // The rest comes from where the lens was put: it looks at a point ahead of the hunter.
        causes["lens moved aside"] = Math.max(
          0,
          own - Object.values(causes).reduce((n, c) => n + c),
        );
        for (const [name, by] of Object.entries(causes))
          r.turned[name] = (r.turned[name] ?? 0) + by;
        if (!isHand) r.still.push(speed);
        runs.turn.add(!isHand && speed > LIMITS.turn, speed, page, steps, causes);
        const isAfter = since < LIMITS.after;
        const limit = LIMITS.against * deg * DT;
        const isAgainst =
          isAfter &&
          ((handX !== 0 && ownX * handX < -limit) || (handY !== 0 && ownY * handY < -limit));
        if (isAgainst) r.against += DT;
        if (!isAfter) handX = handY = 0;
        runs.against.add(isAgainst, speed, page, steps, causes);

        // The look swings the lens around the hunter, or leaves it where it is. Neither is a jump.
        const step = stride(off, was, page.look, lookWas);
        // A new hunter, or one the rules put somewhere else: the lens has to go along.
        const isSet = me.pos.distanceTo(stood) > 2;
        if (isSet) r.set++;
        sinceSet = isSet ? 0 : sinceSet + DT;
        if (sinceSet < SETTLE && step > LIMITS.cutPlace) r.sweep++;
        // A view that refuses the hand stands still. That counts as against the hand, not as a jump.
        const swing = Math.min(speed * DT, way.angleTo(last) / deg);
        const isCut = sinceSet >= SETTLE && (step > LIMITS.cutPlace || swing > LIMITS.cutTurn);
        if (isCut) {
          r.cuts++;
          const fixed = lens.position.distanceTo(page.placed);
          const cause =
            swing > LIMITS.cutTurn
              ? `turn: ${Object.entries(causes).sort((p, q) => q[1] - p[1])[0][0]}`
              : hall && Math.abs(fixed - fixedWas) > 0.6 * step
                ? "place: terrace correction"
                : hall && pulledBy(page)
                  ? `place: pulled in by the ${pulledBy(page)} behind the hunter`
                  : hall && page.look.y > Math.sin(36 * deg)
                    ? "place: looking up steeply"
                    : `place: ${hall ? "trail" : "boom"}, ${stateWas}>${me.state}`;
          r.cutCauses[cause] = (r.cutCauses[cause] ?? 0) + 1;
          moments.push({
            kind: "jump",
            from: (hall ?? world).time,
            step: steps,
            seconds: DT,
            worst: Math.max(step, 0),
            state: me.state,
            cause,
            note: `${step.toFixed(1)} m, ${swing.toFixed(1)} degrees`,
          });
        }
      }
      last.copy(way);
      was.copy(off);
      stood.copy(me.pos);
      lookWas.copy(page.look);
      fixedWas = lens.position.distanceTo(page.placed);
      stateWas = me.state;

      // Who fell is gone until the next one of the company stands up.
      const isLost = me.alive && !s.hunterSeen;
      hidden = isLost ? hidden + DT : 0;
      out = me.alive && !s.hunterIn ? out + DT : 0;
      if (isLost) r.hidden += DT;
      r.hiddenLongest = Math.max(r.hiddenLongest, hidden);
      r.outLongest = Math.max(r.outLongest, out);
      const far = lens.position.distanceTo(me.pos);
      const place = `lens ${far.toFixed(1)} m off, ${off.y.toFixed(1)} m above, ${fixedWas.toFixed(1)} m moved by the terrace lines`;
      runs.hidden.add(
        isLost,
        hidden,
        page,
        steps,
        {},
        `${s.hunterIn ? "behind stone" : "outside the picture"}, ${place}`,
      );
      const near =
        hall || Math.hypot(me.pos.x - world.giant.body.x, me.pos.z - world.giant.body.z) < 80;
      if (s.target && near) {
        r.fight += DT;
        if (s.targetIn) r.targetIn += DT;
        if (s.targetSeen) r.targetSeen += DT;
        if (s.targetSeen && s.hunterSeen) r.bothSeen += DT;
        lost = s.targetSeen ? 0 : lost + DT;
        const elsewhere =
          gaze.kind === "at" &&
          toGaze
            .subVectors(gaze.at, me.pos)
            .angleTo(toTarget.subVectors(s.target.box.pos, me.pos)) > AWAY;
        sinceAway = !page.isWatched && (gaze.kind === "aside" || elsewhere) ? 0 : sinceAway + DT;
        const isMeant = sinceAway > BACK;
        if (isMeant) r.meant += DT;
        if (isMeant && s.targetSeen) r.meantSeen += DT;
        if (!s.targetSeen) {
          const why = !isMeant
            ? gaze.kind === "aside"
              ? "glances aside"
              : "looks at something else"
            : s.targetIn
              ? "behind stone"
              : gaze.kind === "rest"
                ? "outside, hand at rest"
                : "outside, hand on its way";
          r.lostBy[why] = (r.lostBy[why] ?? 0) + DT;
        }
        runs.lost.add(
          !s.targetSeen,
          lost,
          page,
          steps,
          {},
          `${s.target.what}, ${s.targetIn ? "behind stone" : "outside the picture"}`,
        );
      }
      const { shake } = page;
      if (shake > LIMITS.shake) r.shake += DT;
      runs.shake.add(shake > LIMITS.shake, shake, page, steps, {}, `up to ${shake.toFixed(2)} m`);
      if (s.covers) r.covers += DT;
      if (s.close) r.close += DT;
      runs.company.add(
        s.covers > 0,
        s.covers,
        page,
        steps,
        {},
        `${s.covers} before the hunter, ${s.close} at the lens`,
      );
    },
    true,
    aspect,
  );
  for (const run of Object.values(runs)) run.end();
  r.drift = drift;
  return r;
}
/** Seconds after that in which the lens may travel there. Its steps are counted apart. */
const SETTLE = 0.5;
