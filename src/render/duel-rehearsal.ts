/**
 * Everything the duel can show, played once out of sight before the first picture, so that nothing
 * has to be built in the middle of the fight. A new kind of event does not compile until it has
 * its place here.
 */
import { Vector3 } from "three";
import { type Attack, Duel, type DuelEvent } from "../sim/duel";
import { type Input, idle } from "../sim/fighter";
import { T } from "../sim/tuning";

type Kind = DuelEvent["type"];
type Of<K extends Kind> = Extract<DuelEvent, { type: K }>;

/** One or more of every kind of event. */
export function everyEvent(at: Vector3): DuelEvent[] {
  const blow = (more: Partial<Of<"blow">>): Of<"blow"> => ({
    type: "blow",
    move: "quick",
    index: 0,
    at,
    cut: 5,
    weight: 0.5,
    answer: false,
    part: "body",
    side: 1,
    finish: false,
    ...more,
  });
  const attacks: Attack[] = ["rush", "sweep", "slam", "shove"];
  const all: { [K in Kind]: Of<K>[] } = {
    warn: attacks.map((attack) => ({ type: "warn", attack, at })),
    loose: attacks.map((attack) => ({ type: "loose", attack, at })),
    land: attacks.map((attack) => ({ type: "land", attack, at, met: "hit" })),
    raise: [{ type: "raise", ready: true }],
    parry: [{ type: "parry", attack: "rush", at }],
    guard: [{ type: "guard", attack: "rush", at, damage: 5 }],
    dodge: [{ type: "dodge" }],
    jump: [{ type: "jump" }],
    lock: [{ type: "lock", on: true }],
    evaded: [{ type: "evaded", attack: "rush" }],
    hurt: [
      { type: "hurt", attack: "rush", damage: 20, from: at, kind: "thrown" },
      { type: "hurt", attack: "sweep", damage: 18, from: at, kind: "stagger" },
    ],
    heal: [{ type: "heal", amount: 10 }],
    begin: [{ type: "begin", move: "quick", index: 0 }],
    left: [{ type: "left", move: "quick" }],
    blow: [
      blow({}),
      blow({ part: "log" }),
      blow({ move: "counter", answer: true }),
      blow({ move: "heavy", finish: true, weight: 1 }),
      blow({ move: "dive", finish: true, weight: 1 }),
    ],
    throw: [{ type: "throw", caught: true }],
    haul: [{ type: "haul", at }],
    draw: [{ type: "draw", at }],
    ward: [{ type: "ward" }],
    blocked: [{ type: "blocked", at, move: "quick" }],
    broken: [{ type: "broken", at }],
    whiff: [{ type: "whiff", move: "quick" }],
    won: [{ type: "won", seconds: 1, finish: true }],
    lost: [{ type: "lost", seconds: 1 }],
    next: [{ type: "next" }],
  };
  return Object.values(all).flat();
}

/**
 * A short fight of its own that shows each state once: the cable, blows, guard, dodge, the air,
 * every warning, low health, a fall. `show` is called for each picture worth drawing.
 */
export function rehearse(show: (d: Duel, dt: number) => void, hear: (e: DuelEvent) => void) {
  const d = new Duel(1);
  const { me } = d;
  const place = (gap: number) => {
    me.pos.set(0, 0, 0);
    me.vel.set(0, 0, 0);
    d.beast.pos.set(0, 0, -gap);
    d.beast.vel.set(0, 0, 0);
    d.beast.facing = 0;
    d.beast.set("drift");
    d.beast.patience = 1e9;
    d.beast.health = 1000;
  };
  let owed = 0;
  const play = (seconds: number, input: Partial<Input> = {}, every = 4) => {
    const n = Math.max(1, Math.round(seconds / T.step));
    for (let i = 0; i < n; i++) {
      d.send(0, { ...idle(), ...input });
      d.step();
      for (const e of d.events) hear(e);
      owed += T.step;
      if (i % every === every - 1 || i === n - 1) {
        show(d, owed);
        owed = 0;
      }
    }
  };
  const tap = () => {
    play(0.05, { strike: true });
    play(0.3);
  };
  place(10);
  play(0.1);
  play(T.step, { hook: true });
  play(0.7);
  place(3);
  tap();
  tap();
  play(0.4, { strike: true });
  play(0.7);
  place(3);
  tap();
  tap();
  play(T.step, { up: true });
  play(T.step, { strike: true });
  play(0.45);
  tap();
  play(0.3, { strike: true });
  play(0.7);
  place(3);
  play(0.4, { brace: true });
  play(0.1);
  play(T.step, { dodge: true, x: 1 });
  play(0.7);
  for (const attack of ["rush", "sweep", "slam"] as const) {
    place(3);
    me.health = 100;
    d.provoke(attack);
    play(1.1, {}, 6);
    play(1, {}, 12);
  }
  me.health = 20;
  play(0.3);
  place(2.6);
  d.beast.health = 1;
  me.moves.drop();
  me.moves.missed();
  tap();
  play(0.5);
  for (const e of everyEvent(new Vector3(0, 1, -2))) hear(e);
  show(d, T.step);
  return d;
}
