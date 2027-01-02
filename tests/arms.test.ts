import { describe, expect, test } from "bun:test";
import { Vector3 } from "three";
import {
  arcOf,
  grips,
  type Handling,
  LANCE_LOOK,
  MEASURES,
  progress,
  READY,
  SWORD_LOOK,
  stuckLook,
} from "../src/render/look/handling";
import { Box } from "../src/sim/boxes";
import {
  HOLD,
  LANCE,
  Lance,
  markFor,
  PIN,
  type Pin,
  Pins,
  pierce,
  pullOf,
  slingOf,
  spring,
  THROW,
  VAULT,
  wedge,
} from "../src/sim/lance";
import { type Act, Moves, type Stance } from "../src/sim/moves";
import {
  atPeak,
  BEAT,
  carriedOn,
  fallCut,
  HEFT,
  onBeat,
  PEAK,
  release,
  SWING,
  SWORD,
  Sword,
  swept,
  wayDown,
  windUp,
} from "../src/sim/sword";
import { T } from "../src/sim/tuning";
import { CUTTERS } from "../src/sim/weapons";
import type { Field, Hit, Target, Wield } from "../src/sim/wield";
import { type Choice, KINDS, type Kind, measure, over, type Pick } from "./bench";

const K = CUTTERS.knives;
const [CRACKS, LOOSENS] = T.stages;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

function plate(at = v(0, 0, -6), half = v(5, 5, 1), share = 0, toughness = 1000): Target {
  const box = new Box("plate", half);
  box.pos.copy(at);
  box.remember();
  return { box, tear: share * toughness, toughness, broken: false, seam: false };
}

const FIRM: Stance = {
  footing: "firm",
  speed: 0,
  canDive: false,
  canRise: false,
  canWrench: false,
  isComing: false,
  canSweep: false,
  isAcross: false,
  canArrive: false,
};
const AIR: Stance = { ...FIRM, footing: "air", speed: 10, canRise: true };

/** Hands on one weapon in front of some plates. */
function hands<W extends Wield<Target>>(make: (m: Moves) => W, ...targets: Target[]) {
  const w = make(new Moves());
  const f: Field<Target> = {
    stance: { ...FIRM },
    eye: v(),
    look: v(0, 0, -1),
    isAfoot: false,
    near: targets[0] ?? null,
    held: null,
    aimed: targets[0] ?? null,
  };
  const hits: Hit[] = [];
  const begun: Act[] = [];
  const take = (all: (Hit | null)[]) => {
    for (const h of all) {
      if (!h) continue;
      hits.push(h);
      h.target.tear = h.tearsOff ? h.target.toughness : h.target.tear + h.cut;
      if (h.target.tear >= h.target.toughness) h.target.broken = true;
    }
  };
  const land = (act: Act) => take(w.land(act, w.meets(act, f, targets)));
  const run = (seconds: number, strike = false, leap = false) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      const landed = w.step(strike, leap && i === 0, f, T.step);
      if (w instanceof Lance) take([w.struck]);
      if (w.moves.started) begun.push(w.moves.started);
      if (landed) land(landed);
    }
  };
  const tap = (hold = 0.05) => {
    run(hold, true);
    run(T.step);
  };
  const rest = () => run(w.moves.busy + 0.05);
  const blow = () => {
    tap();
    rest();
    return hits.at(-1)!;
  };
  const heavy = (share = 1) => {
    tap(w.moves.full * share + 0.05);
    rest();
    return hits.at(-1)!;
  };
  const stance = (s: Partial<Stance>) => {
    f.stance = { ...FIRM, ...s };
  };
  /** Leap and strike. */
  const rise = (keeps = false) => {
    w.moves.leapt(true);
    stance(AIR);
    run(0.05);
    run(0.05, true);
    if (!keeps) run(T.step);
  };
  const dive = (drop: number) => {
    stance({ ...AIR, canDive: true, canRise: false });
    run(0.3, true);
    const act = w.arrive(drop)!;
    stance({});
    land(act);
    rest();
    return hits.at(-1)!;
  };
  const wrench = () => {
    f.held = targets[0];
    stance({ canWrench: targets[0].tear / targets[0].toughness >= LOOSENS });
    run(T.step, false, true);
    rest();
    f.held = null;
    stance({});
    return hits.at(-1)!;
  };
  const come = (metres: number) => {
    w.moves.draw();
    w.moves.run = metres;
    const h = w.come(targets[0]);
    take([h]);
    return h;
  };
  return { w, f, hits, begun, run, tap, rest, blow, heavy, stance, rise, dive, wrench, come, land };
}
const sword = (...t: Target[]) => hands((m) => new Sword(m), ...t);
const lance = (...t: Target[]) => hands((m) => new Lance(m), ...t);

// ---------------------------------------------------------------- sword

describe("sword", () => {
  test("it is slow, reaches wide, has few blows and each is bigger than a knife's", () => {
    expect(SWORD.chain.length).toBeLessThan(K.chain.length);
    expect(SWORD.reach).toBeGreaterThan(K.reach);
    expect(SWORD.heavy.full).toBeGreaterThan(K.heavy.full);
    for (const b of SWORD.chain) {
      expect(b.lands).toBeGreaterThan(2 * Math.max(...K.chain.map((k) => k.lands)));
      expect(b.cut).toBeGreaterThan(Math.max(...K.chain.map((k) => k.cut)));
      expect(b.weight).toBeGreaterThan(0.7);
    }
    // One blade for both hands.
    expect(SWORD.hands).toHaveLength(1);
  });

  test("one blow cuts through everything in its arc, the foremost fully", () => {
    const [mid, left, right, behind] = [
      plate(v(0, 0, -6), v(1, 1, 1)),
      plate(v(-5, 1.5, -5), v(1, 1, 1)),
      plate(v(5, 2.5, -5), v(1, 1, 1)),
      plate(v(0, 0, 8), v(1, 1, 1)),
    ];
    const h = sword(mid, left, right, behind);
    h.blow();
    expect(h.hits.map((x) => x.target)).toEqual([mid, right, left]);
    expect(h.hits[1].cut).toBeCloseTo(h.hits[0].cut * SWING.through);
    expect(behind.tear).toBe(0);
  });

  test("an upright arc takes what is above and below, and finds wide armour by any part", () => {
    const above = plate(v(0, 8, -4), v(2, 1, 1));
    const beside = plate(v(9, 0, -3), v(1, 1, 1));
    const look = v(0, 0, -1);
    const cut = (arc: typeof HEFT.cleave.arc, ...t: Target[]) =>
      swept(v(), look, arc, t).map((s) => s.target);
    expect(cut(HEFT.cleave.arc, above, beside)).toEqual([above]);
    expect(cut({ ...HEFT.cleave.arc, tilt: 0 }, above, beside)).toEqual([beside]);
    // Its nearest point is behind the shoulder, but it reaches round into the arc.
    const wall = plate(v(8, 0, -10), v(1, 5, 30));
    expect(cut({ reach: 14, wide: 0.8, tilt: 0, thick: 1, way: 1 }, wall)).toEqual([wall]);
    // A cleave comes down from above, a heave goes up.
    const below = plate(v(0, -8, -4), v(2, 1, 1));
    expect(cut(HEFT.cleave.arc, below, above)).toEqual([above, below]);
    expect(cut(HEFT.heave.arc, above, below)).toEqual([below, above]);
  });

  test("the weight of a blow carries the body along", () => {
    const h = sword(plate());
    const moved = v();
    const step = v();
    h.run(0.05, true);
    for (let i = 0; i < 70; i++) {
      h.run(T.step);
      moved.addScaledVector(h.w.carry(T.step, step), T.step);
    }
    const [x, y, z] = HEFT.sweep.carry;
    expect(moved.distanceTo(v(x, y, z))).toBeLessThan(0.05);
    // Over the ground ahead is ahead. On a wall it stays on the wall.
    const floor = carriedOn(v(0, 0, 2), v(0, 0, -1), v(0, 1, 0), v());
    expect(floor.z).toBeCloseTo(-2);
    const wall = carriedOn(v(-2, -1, 1), v(0, 0, -1), v(0, 0, 1), v());
    expect(wall.z).toBeCloseTo(0);
    expect(wall.x).toBeCloseTo(-3);
    expect(wall.y).toBeCloseTo(-1);
  });

  test("a miss costs time, throws the body further and loses the swing", () => {
    const h = sword(plate());
    h.blow();
    expect(h.w.swing).toBeGreaterThan(0);
    h.f.near = null;
    h.f.eye.set(0, 0, 50);
    h.tap();
    const act = h.w.moves.act!;
    h.run(act.lands + 0.02);
    expect(h.w.hasMissed).toBe(true);
    expect(act.time).toBeCloseTo(SWORD.chain[1].time + HEFT.hew.miss);
    expect(h.w.swing).toBe(0);
    const drag = h.w.carry(T.step, v()).length();
    h.w.hasMissed = false;
    expect(drag).toBeCloseTo(h.w.carry(T.step, v()).length() * SWING.overreach);
  });

  test("two blows fill the swing, and a cleave out of it comes sooner and cuts far deeper", () => {
    const cold = sword(plate(undefined, undefined, CRACKS + 0.01)).heavy();
    const h = sword(plate(undefined, undefined, CRACKS + 0.01));
    h.blow();
    h.blow();
    expect(h.w.swing).toBeCloseTo(1);
    expect(h.w.moves.windScale).toBeCloseTo(windUp(1));
    expect(h.w.moves.full).toBeLessThan(SWORD.heavy.full * 0.7);
    const warm = h.heavy();
    expect(warm.cut).toBeGreaterThan(cold.cut * 2.5);
    expect(h.w.swing).toBe(0);
    expect(h.w.moves.cutter).toBe(SWORD);
  });

  test("the second blow struck on the beat is worth far more than a rushed or a late one", () => {
    const second = (off: number) => {
      const h = sword(plate());
      h.tap();
      h.run(h.w.untilBeat + off);
      const onBeatNow = h.w.isOnBeat;
      h.tap();
      h.run(Math.max(0, -off));
      const isTrue = h.w.isTrue;
      h.rest();
      return { cut: h.hits[1].cut, swing: h.w.swing, isTrue, onBeatNow };
    };
    const good = second(0);
    expect(good.isTrue && good.onBeatNow).toBe(true);
    expect(good.swing).toBeCloseTo(1);
    for (const off of [-0.55, 0.62]) {
      const bad = second(off);
      expect(bad.isTrue).toBe(false);
      expect(bad.cut).toBeLessThan(good.cut * 0.65);
      expect(bad.swing).toBeLessThan(0.65);
    }
    // Mashing on does not turn a rushed press into a good one.
    const h = sword(plate());
    h.tap();
    for (let i = 0; i < 12 && h.hits.length < 2; i++) {
      h.tap();
      h.run(0.1);
    }
    expect(h.hits[1].cut).toBeLessThan(good.cut * 0.7);
    expect(onBeat(BEAT.late / 2)).toBe(1);
  });

  test("a cleave let go at the top of its wind-up beats one let go early or held too long", () => {
    const cleave = (extra: number) => {
      const h = sword(plate(undefined, undefined, CRACKS + 0.01));
      h.tap(SWORD.heavy.full + extra);
      const isTrue = h.w.isTrue;
      h.rest();
      return { cut: h.hits[0].cut, isTrue };
    };
    const top = cleave(0.1);
    expect(top.isTrue).toBe(true);
    expect(top.cut).toBeGreaterThan(cleave(-0.4).cut * 1.8);
    expect(top.cut).toBeGreaterThan(cleave(PEAK.lasts + PEAK.sags + 0.2).cut * 1.6);
    expect(atPeak(1, 0)).toBe(PEAK.best);
  });

  test("the swing fades when one waits, survives a heave, and is kept if the cleave is broken off", () => {
    const h = sword(plate());
    h.blow();
    h.blow();
    h.tap(0.4);
    h.w.moves.cancel();
    expect(h.w.swing).toBeCloseTo(1);
    h.rise();
    h.run(0.4);
    expect(h.hits.at(-1)!.form).toBe("heave");
    expect(h.w.swing).toBeCloseTo(1);
    h.w.moves.cancel();
    h.stance({});
    h.run(SWING.keeps + 1 / SWING.fades + 0.1);
    expect(h.w.swing).toBe(0);
  });

  test("a fall from high up is the biggest single blow there is", () => {
    const at = CRACKS + 0.01;
    const h = sword(plate(undefined, undefined, at));
    const fall = h.dive(40);
    expect(fall.form).toBe("fall");
    expect(h.w.isTrue).toBe(true);
    const most = (c: typeof K) => {
      const top = (m: keyof typeof c.bite) => Math.max(...c.bite[m]) * T.moves.seam * T.moves.mixed;
      return Math.max(
        c.heavy.cut * top("heavy"),
        (c.dive.cut + 40 * c.dive.perMetre) * top("dive"),
        c.counter.cut * c.counter.close * top("counter"),
        50 * c.pass.perSpeed * top("pass"),
      );
    };
    expect(fall.cut).toBeGreaterThan(most(K));
    expect(fall.cut).toBeGreaterThan(most({ ...LANCE, id: "knives" }));
    expect(fall.cut).toBeGreaterThan((THROW.cut + 40 * THROW.perMetre) * LANCE.bite.pass[0] * 2.2);
    const c = sword(plate(undefined, undefined, at));
    c.blow();
    c.blow();
    expect(fall.cut).toBeGreaterThan(c.heavy().cut);
    // Height is what pays: forty metres are worth several short drops.
    expect(fallCut(40)).toBeGreaterThan(fallCut(10) * 3);
    expect(release("fall", 10, 1)).toBe(10 + SWING.fall);
  });

  test("the way down goes round what stands between", () => {
    const from = v(0, 50, 0);
    const to = v(10, 0, 0);
    const land = () => to.clone();
    expect(wayDown(from, v(1, 0, 0), land, () => true)!.way).toEqual([]);
    // A roof over the mark, open only far out.
    const roofed = wayDown(from, v(1, 0, 0), land, (p, q) => p.x > 25 || q.x > 25)!;
    expect(roofed.way.length).toBeGreaterThan(0);
    expect(roofed.way[0].x).toBeGreaterThan(25);
    expect(wayDown(from, v(1, 0, 0), land, () => false)).toBeNull();
  });

  test("it opens no seam itself and splits one that is open; flight gives it swing", () => {
    const p = plate();
    const h = sword(p);
    h.blow();
    h.blow();
    expect(p.seam).toBe(false);
    p.seam = true;
    const hit = h.w.pass(p, 40);
    expect(hit.seam).toBe(true);
    expect(p.seam).toBe(false);
    const g = sword(plate());
    expect(g.come(30)!.form).toBe("crash");
    expect(g.w.swing).toBe(SWING.flown);
    g.w.drop();
    expect(g.w.swing).toBe(0);
  });

  test("loose armour is levered off", () => {
    const p = plate(undefined, undefined, LOOSENS + 0.01);
    expect(sword(p).wrench().tearsOff).toBe(true);
    expect(p.broken).toBe(true);
  });
});

// ---------------------------------------------------------------- lance

describe("lance", () => {
  test("long and narrow: one target, the first on the line", () => {
    expect(LANCE.reach).toBeGreaterThan(K.reach);
    const near = plate(v(0, 0, -5), v(1, 1, 1));
    const far = plate(v(0, 0, -10), v(1, 1, 1));
    const off = plate(v(3, 0, -8), v(1, 1, 1));
    const look = v(0, 0, -1);
    expect(pierce(v(), look, [far, near, off])!.target).toBe(near);
    expect(pierce(v(), look, [far])!.target).toBe(far);
    expect(pierce(v(), look, [off])).toBeNull();
    expect(pierce(v(1.5, 0, 0), look, [near])!.target).toBe(near);
    const h = lance(off);
    h.tap();
    h.rest();
    expect(h.hits).toHaveLength(0);
    // Pressed against it, no aim is needed.
    const close = lance(plate(v(0, 0, -2)));
    close.f.look.set(1, 0, 0);
    expect(close.blow().form).toBe("jab");
  });

  test("the third thrust opens a seam", () => {
    const p = plate();
    const h = lance(p);
    h.blow();
    h.blow();
    const third = h.blow();
    expect(third.form).toBe("bore");
    expect(third.opens).toBe(true);
    expect(p.seam).toBe(true);
  });

  test("a held thrust pins the lance in the armour, deeper the longer it was held", () => {
    const h = lance(plate());
    expect(h.heavy().form).toBe("pin");
    expect(h.w.inHand).toBe(false);
    expect(h.w.pin!.seat).toBeCloseTo(1);
    expect(slingOf(h.w.pin!, v()).z).toBeCloseTo(-5 + HOLD.out);
    const short = lance(plate());
    short.heavy(0.4);
    expect(short.w.pin!.seat).toBeLessThan(0.7);
    expect(short.w.pin!.seat).toBeGreaterThanOrEqual(PIN.least);
    const p = plate();
    p.seam = true;
    const seamed = lance(p);
    seamed.heavy(0.4);
    expect(seamed.w.pin!.seat).toBe(1);
  });

  test("a pinned plate takes more from every blow, also another hunter's", () => {
    const pins = new Pins();
    const p = plate();
    const mine = hands((m) => new Lance(m, pins), p);
    const other = hands((m) => new Lance(m, pins), p);
    const before = other.blow().cut;
    other.run(3);
    mine.heavy();
    expect(other.blow().cut).toBeGreaterThan(before * 1.5);
    expect(mine.w.pin!.split).toBeGreaterThan(0);
    expect(pins.through(plate(), 10)).toBe(10);
  });

  test("working the shaft loosens it and widens the split, however the work is divided", () => {
    const pin = (): Pin => ({ target: plate(), local: v(), out: v(0, 0, 1), seat: 1, split: 0 });
    const [one, many] = [pin(), pin()];
    const a = wedge(one, 12);
    let b = 0;
    for (let i = 0; i < 12; i++) b += wedge(many, 1);
    expect(a).toBeCloseTo(b);
    expect(one.split).toBeCloseTo(many.split);
    expect(one.seat).toBeLessThan(0.5);
  });

  test("each further blow on the shaft gains less, until it rattles", () => {
    const h = lance(plate());
    h.heavy();
    const first = h.blow();
    expect(first.form).toBe("rock");
    expect(h.w.rattles).toBe(false);
    h.blow();
    h.blow();
    expect(h.w.rattles).toBe(true);
    h.blow();
    expect(h.blow().cut).toBeLessThan(first.cut * 0.5);
    expect(h.heavy().form).toBe("twist");
  });

  test("a wrench pulls it out and the split comes with it", () => {
    const fresh = lance(plate());
    fresh.heavy();
    const little = fresh.wrench();
    const p = plate();
    const h = lance(p);
    h.heavy();
    h.blow();
    h.blow();
    const owed = pullOf(h.w.pin!);
    h.f.held = p;
    h.run(T.step, false, true);
    expect(h.w.staysOn).toBe(true);
    h.rest();
    const hit = h.hits.at(-1)!;
    expect(hit.form).toBe("pull");
    expect(hit.tearsOff).toBe(false);
    expect(hit.cut).toBeCloseTo(owed);
    expect(hit.cut).toBeGreaterThan(little.cut * 3);
    expect(h.w.inHand).toBe(true);
    expect(h.w.pins.all).toHaveLength(0);
  });

  test("without the cable a leap leaves the lance where it is; loose armour comes off with it", () => {
    const p = plate();
    const h = lance(p);
    h.heavy();
    h.run(T.step, false, true);
    expect(h.w.moves.act).toBeNull();
    expect(h.w.pin).not.toBeNull();
    p.tear = p.toughness * (LOOSENS + 0.01);
    h.f.held = p;
    h.run(T.step, false, true);
    expect(h.w.staysOn).toBe(false);
    h.rest();
    expect(p.broken).toBe(true);
    expect(h.w.inHand).toBe(true);
  });

  test("from afar the wrench draws in first", () => {
    const p = plate();
    const h = lance(p);
    h.heavy();
    h.f.eye.set(0, 0, 30);
    h.f.near = null;
    h.run(T.step);
    expect(h.w.fetches(p)).toBe(true);
    h.w.moves.fetch();
    h.f.eye.set(0, 0, 0);
    const act = h.w.kick()!;
    expect(h.w.formOf(act)).toBe("pull");
    h.rest();
    expect(h.w.inHand).toBe(true);
  });

  const thrown = (from = v(0, 0, 25), p = plate()) => {
    const h = lance(p);
    h.f.eye.copy(from);
    h.f.look.subVectors(p.box.pos, from).normalize();
    h.f.near = null;
    h.stance({ ...AIR, canRise: false });
    h.tap();
    return h;
  };

  test("a tap in flight throws it, and it sticks where it strikes", () => {
    const h = thrown();
    expect(h.w.form).toBe("throw");
    expect(h.w.flight).not.toBeNull();
    expect(h.begun[0].isCarried).toBe(false);
    // The hook may follow at once.
    h.w.moves.cancel();
    h.run(0.5);
    expect(h.hits.map((x) => x.form)).toEqual(["throw"]);
    expect(h.w.pin!.seat).toBeCloseTo(1);
    expect(h.w.pass()).toBeNull();
  });

  test("a longer throw strikes harder and a glancing one sits less deep", () => {
    const [short, long, slant] = [thrown(v(0, 0, 10)), thrown(), thrown(v(28, 0, 0))];
    for (const h of [short, long, slant]) h.run(0.6);
    expect(long.hits[0].cut).toBeGreaterThan(short.hits[0].cut);
    expect(slant.w.pin!.seat).toBeLessThan(long.w.pin!.seat);
  });

  test("it is thrown only at what one aims at, from the cable and from afar on foot too", () => {
    const p = plate(v(0, 0, -30));
    expect(markFor(v(), v(0, 0, -1), [p])).toBe(p);
    expect(markFor(v(), v(0.3, 0, -1).normalize(), [p])).toBe(p);
    expect(markFor(v(), v(1, 0, -1).normalize(), [p])).toBeNull();
    expect(markFor(v(0, 0, 60), v(0, 0, -1), [p])).toBeNull();
    const hung = lance(p);
    hung.f.near = null;
    hung.stance({ footing: "cable", speed: 30 });
    hung.tap();
    expect(hung.w.flight).not.toBeNull();
    const afoot = lance(p);
    afoot.f.near = null;
    afoot.tap(0.8);
    expect(afoot.w.form).toBe("throw");
  });

  test("the hook catches the sling of one's own lance", () => {
    const h = thrown();
    expect(h.w.catches(h.f.eye, h.f.look, T.hook.range)).toBeNull();
    h.run(0.5);
    const p = h.w.pin!.target;
    const aside = h.f.look.clone().applyAxisAngle(v(0, 1, 0), 0.35);
    const hold = h.w.catches(h.f.eye, aside, T.hook.range)!;
    expect(hold.target).toBe(p);
    expect(HOLD.assist).toBeGreaterThan(T.hook.assist);
    expect(p.box.toWorld(hold.local, v()).distanceTo(hold.at)).toBeLessThan(1e-9);
    expect(h.w.catches(h.f.eye, v(1, 0, 0), T.hook.range)).toBeNull();
    expect(h.w.catches(h.f.eye, aside, 10)).toBeNull();
    expect(h.w.catches(h.f.eye, aside, T.hook.range, plate())).toBeNull();
    // Hanging on it works the split.
    for (let i = 0; i < 60; i++) h.w.hang(20, T.step);
    expect(h.w.pin!.split).toBeGreaterThan(0);
  });

  test("coming in on the cable to it drives the point deeper", () => {
    const h = thrown(v(28, 0, 0));
    h.run(0.6);
    const was = h.w.pin!.seat;
    expect(h.come(30)!.form).toBe("stamp");
    expect(h.w.pin!.seat).toBeGreaterThan(was);
    expect(h.w.come(plate())).toBeNull();
    expect(lance(plate()).come(30)!.form).toBe("charge");
  });

  test("away from the stuck lance empty hands strike nothing", () => {
    const h = thrown();
    h.run(0.6);
    const n = h.begun.length;
    h.stance({});
    h.tap();
    h.stance({ ...AIR, canDive: true });
    h.tap();
    h.run(0.5);
    expect(h.begun).toHaveLength(n);
    // Holding on in the air above it still brings one down onto it.
    h.f.near = h.w.bound;
    expect(h.dive(10).form).toBe("stamp");
  });

  test("planted, it springs up and out and comes back to the wall higher", () => {
    const vel = v();
    const pull = v();
    spring(v(0, 0, 1), v(0, 0, -1), vel, pull);
    const at = v();
    let top = 0;
    let out = 0;
    do {
      vel.addScaledVector(pull, T.step);
      vel.y -= T.fighter.gravity * T.step;
      at.addScaledVector(vel, T.step);
      top = Math.max(top, at.y);
      out = Math.max(out, at.z);
    } while (at.z > 0);
    expect(top).toBeCloseTo(VAULT.high, 0);
    expect(out).toBeCloseTo(VAULT.out, 0);
    expect(at.y).toBeGreaterThan(VAULT.high * 0.6);
    spring(v(0, 1, 0), v(1, 0, 0), vel, pull);
    expect(vel.x).toBeGreaterThan(0);
    expect(pull.length()).toBe(0);
  });

  test("a vault leaves the seam for what follows, and holding on plunges from the top", () => {
    const p = plate();
    p.seam = true;
    const h = lance(p);
    h.rise(true);
    h.run(LANCE.rise.lands, true);
    expect(h.hits[0].form).toBe("vault");
    expect(p.seam).toBe(true);
    h.w.takeOff(v(0, 0, 1), v());
    h.run(0.5, true);
    expect(h.w.form).toBe("vault");
    h.run(0.6, true);
    expect(h.w.form).toBe("plunge");
    expect(h.w.arc).toBeNull();
    h.land(h.w.arrive(12)!);
    expect(h.hits[1].seam).toBe(true);
    expect(h.w.pin!.seat).toBe(1);
  });

  test("out of a dodge it lunges; on open ground, or looking up, the same press vaults", () => {
    const dodge = (h: ReturnType<typeof lance>) => {
      h.f.isAfoot = true;
      h.w.moves.leapt(false);
      h.run(0.05, true);
      return h.w.form;
    };
    expect(dodge(lance(plate()))).toBe("lunge");
    expect(dodge(lance())).toBe("vault");
    const up = lance(plate());
    up.f.look.set(0, 0.8, -0.6);
    expect(dodge(up)).toBe("vault");
    const close = lance(plate());
    close.w.moves.missed();
    close.f.near = null;
    expect(dodge(close)).toBe("lunge");
  });

  test("out of a missed blow one kicks back in at the stuck lance", () => {
    const h = thrown(v(0, 0, 20));
    h.run(0.5);
    h.w.moves.missed();
    h.run(0.05, true);
    expect(h.w.form).toBe("kick");
    expect(h.w.bound).toBe(h.w.pin!.target);
    h.w.arrive();
    h.f.near = h.w.bound;
    h.rest();
    expect(h.hits.at(-1)!.form).toBe("kick");
  });

  test("it stays stuck when its owner is knocked away, and returns when the plate is gone", () => {
    const p = plate();
    const h = lance(p);
    h.heavy();
    h.w.drop();
    expect(h.w.pin).not.toBeNull();
    p.broken = true;
    h.run(T.step);
    expect(h.w.inHand).toBe(true);
    expect(h.w.pins.all).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- look

describe("look", () => {
  const sets = [
    [SWORD_LOOK, MEASURES.sword],
    [LANCE_LOOK, MEASURES.lance],
  ] as const;

  test("every move has a pose of its own that both hands can hold", () => {
    for (const [set, m] of sets) {
      const all: Handling[] = Object.values(set);
      expect(new Set(all.map((h) => h.pose)).size).toBe(all.length);
      for (const h of all)
        for (let t = 0; t <= 1; t += 0.1) {
          const [lead, other, to] = [v(), v(), v()];
          grips(h, m, -1, t, lead, other, to);
          expect(to.length()).toBeCloseTo(1);
          expect(lead.distanceTo(other)).toBeCloseTo(Math.abs(h.hold ?? m.grip2));
          // Within an arm's length or so of the chest.
          expect(lead.distanceTo(v(0, 0.45, 0))).toBeLessThan(0.8);
        }
    }
    expect(Object.keys(READY)).toEqual(["sword", "lance"]);
  });

  test("the sword sweeps wide and heavy, the lance goes straight", () => {
    const sweep = arcOf(SWORD_LOOK.sweep, MEASURES.sword);
    const jab = arcOf(LANCE_LOOK.jab, MEASURES.lance);
    expect(sweep.turn).toBeGreaterThan(2.5);
    expect(jab.turn).toBeLessThan(0.2);
    expect(jab.travel).toBeGreaterThan(0.5);
    expect(SWORD_LOOK.sweep.heft).toBeGreaterThan(LANCE_LOOK.jab.heft * 2);
    expect(SWORD_LOOK.sweep.draw + SWORD_LOOK.sweep.sweep * 0.6).toBeLessThanOrEqual(
      SWORD.chain[0].lands + 0.05,
    );
    const stops = [...Object.values(SWORD_LOOK), ...Object.values(LANCE_LOOK)].map((h) => h.stop);
    expect(SWORD_LOOK.fall.stop).toBe(Math.max(...stops));
  });

  test("a cut is under way when it lands and settles at its end", () => {
    const h = SWORD_LOOK.sweep;
    expect(progress(h, 0, 0.4)).toBe(0);
    expect(progress(h, 0.4, 0.4)).toBeGreaterThan(0.3);
    expect(progress(h, 2, 0.4)).toBeCloseTo(1);
    expect(stuckLook(0.2, 10).rattle).toBeGreaterThan(stuckLook(1, 0).rattle);
    expect(stuckLook(1, 10).split).toBeGreaterThan(stuckLook(1, 0).split);
  });
});

// ---------------------------------------------------------------- bench

describe("bench", () => {
  const r = Object.fromEntries(KINDS.map((k) => [k, measure(k)])) as Record<
    Kind,
    ReturnType<typeof measure>
  >;
  const few = [1, 2, 3, 4];
  /** The same few choices over and over, and a wrench once it is loose. */
  const always =
    (...c: Choice[]): Pick =>
    (_, m) =>
      m.stage === "loose" ? "wrench" : c[m.turn++ % c.length];
  const time = (k: Kind, pick?: Pick) => over(k, pick, 0, few).time;

  test("numbers", () => {
    for (const k of KINDS) {
      const x = r[k];
      console.log(
        `${k}: ${x.time.toFixed(1)} s (whole ${x.whole.toFixed(1)}, cracked ${x.cracked.toFixed(1)}), ${x.kinds}+ moves, longest run ${x.longest}, tap only ${x.tap.toFixed(0)} s, hold only ${x.hold.toFixed(0)} s`,
      );
    }
  });

  test("in good hands all three need about the same time", () => {
    for (const k of ["sword", "lance"] as const) {
      expect(r[k].time).toBeGreaterThan(r.knives.time * 0.85);
      expect(r[k].time).toBeLessThan(r.knives.time * 1.15);
    }
  });

  test("each is best at another state of armour", () => {
    expect(r.lance.whole).toBeLessThan(r.knives.whole);
    expect(r.lance.whole).toBeLessThan(r.sword.whole);
    expect(r.sword.cracked).toBeLessThan(r.knives.cracked);
    expect(r.sword.cracked).toBeLessThan(r.lance.cracked);
  });

  test("good hands mix moves and never repeat one for long", () => {
    for (const k of KINDS) {
      expect(r[k].kinds).toBeGreaterThanOrEqual(5);
      expect(r[k].longest).toBeLessThanOrEqual(4);
    }
    for (const form of ["throw", "stamp", "pin", "pull", "vault", "plunge"])
      expect(r.lance.used.get(form)).toBeGreaterThan(0);
  });

  test("tapping only or holding only takes more than twice as long", () => {
    for (const k of KINDS) {
      expect(r[k].tap).toBeGreaterThan(r[k].time * 2);
      expect(r[k].hold).toBeGreaterThan(r[k].time * 2);
    }
  });

  test("no single move repeated beats the mix, even with the wrench to finish", () => {
    for (const k of ["sword", "lance"] as const) {
      const mixed = time(k);
      for (const c of ["tap", "hold", "dive"] as const)
        expect(time(k, always(c))).toBeGreaterThan(mixed * 1.15);
    }
  });

  test("the sword's rhythm is two blows and a release", () => {
    const rhythm = time("sword", always("tap", "tap", "hold"));
    expect(rhythm).toBeLessThan(time("sword", always("tap", "hold")));
    expect(rhythm).toBeLessThan(time("sword", always("tap", "tap", "tap", "tap", "hold")));
  });

  test("the lance's rhythm is pin, a little work, pull", () => {
    const cycle = (works: number): Pick => {
      let n = 0;
      return (b, m) => {
        if (m.stage === "loose") return "wrench";
        if (!b.lance!.pin) {
          n = 0;
          return "hold";
        }
        return n++ < works ? "tap" : "wrench";
      };
    };
    const rhythm = time("lance", cycle(2));
    expect(rhythm).toBeLessThan(time("lance", cycle(0)) * 0.7);
    expect(rhythm).toBeLessThan(time("lance", cycle(8)));
  });

  test("the sword's biggest blows on the bench outweigh any of the knives", () => {
    const biggest = (k: Kind) =>
      Math.max(...r[k].all.flatMap((run) => run.log.slice(0, -1).map((e) => e.cut)));
    expect(biggest("sword")).toBeGreaterThan(biggest("knives"));
    expect(biggest("sword")).toBeGreaterThan(biggest("lance"));
  });

  test("with blows to dodge the answer out of a dodge is used and the times stay close", () => {
    const d = KINDS.map((k) => over(k, undefined, 6, few));
    expect(d[1].used.get("wheel")).toBeGreaterThan(0);
    expect((d[2].used.get("kick") ?? 0) + (d[2].used.get("lunge") ?? 0)).toBeGreaterThan(0);
    for (const x of d) expect(Math.abs(x.time / d[0].time - 1)).toBeLessThan(0.25);
  });
});
