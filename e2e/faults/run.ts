import { T } from "../../src/sim/tuning";
import { Detector, type Fault, KINDS, type Kind, type Setup, seeded, type Tally } from "./detect";
import { type Listed, NAMES } from "./drawn";
import { player } from "./players";
import { begin, Playback, Recorder, type Replay } from "./replay";

export interface Hunt extends Tally {
  map: number;
  seed: number;
  player: string;
  fps: number;
  outcome: string;
}
export interface Played {
  hunt: Hunt;
  replay: Replay;
  meshes: Listed[];
}

export function play(
  map: number,
  seed: number,
  who: string,
  minutes: number,
  more: Partial<Setup> & { commit?: string } = {},
): Played {
  return seeded(seed, () => {
    const { world, me } = begin(map, seed);
    const fps = more.fps ?? 60;
    const rec = new Recorder({
      commit: more.commit ?? "",
      map,
      seed,
      size: world.fighters.length,
      friends: [],
    });
    rec.note("player", who);
    rec.note("fps", fps);
    const d = new Detector(world, me, { ...more, player: who, seed, fps });
    const brain = player(who, map, seed);
    const most = Math.round((minutes * 60) / T.step);
    for (let i = 0; i < most && world.outcome === "fighting"; i++)
      d.advance(rec.take(brain(world, me)));
    return {
      hunt: { map, seed, player: who, fps, outcome: world.outcome, ...d.finish() },
      replay: rec.done(),
      meshes: d.drawn.listed,
    };
  });
}

export function again(replay: Replay, more: Partial<Setup> = {}) {
  return seeded(replay.seed, () => {
    const back = new Playback(replay);
    const told = (kind: string) => replay.notes.find((n) => n.kind === kind)?.data;
    const who = told("player");
    const rate = told("fps");
    const name = typeof who === "string" ? who : "replay";
    const fps = more.fps ?? (typeof rate === "number" ? rate : 60);
    const d = new Detector(back.world, back.me, { ...more, player: name, seed: replay.seed, fps });
    while (back.step < back.length) d.advance(back.input());
    const hunt: Hunt = {
      map: replay.map,
      seed: replay.seed,
      player: name,
      fps,
      outcome: back.world.outcome,
      ...d.finish(),
    };
    return { hunt, meshes: d.drawn.listed, unknown: [...back.unknown] };
  });
}

/** Deep and long is worse than either alone. */
export const badness = (f: Fault) => f.depth * Math.sqrt(f.seconds + 0.1);

export interface Row {
  name: string;
  count: number;
  perMinute: number;
  deepest: number;
  longest: number;
}
export interface Summary {
  map: number;
  giant: string;
  hunts: number;
  minutes: number;
  kinds: (Row & { share: number; doing: Row[] })[];
  players: { player: string; fps: number; minutes: number; perMinute: Record<Kind, number> }[];
  worst: Fault[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
function row(name: string, faults: Fault[], minutes: number): Row {
  return {
    name,
    count: faults.length,
    perMinute: r2(faults.length / (minutes || 1)),
    deepest: r2(faults.reduce((m, f) => Math.max(m, f.depth), 0)),
    longest: r2(faults.reduce((m, f) => Math.max(m, f.seconds), 0)),
  };
}

export function summarize(map: number, hunts: Hunt[], giant = NAMES[map] ?? `map ${map}`): Summary {
  const steps = hunts.reduce((s, h) => s + h.steps, 0);
  const minutes = (steps * T.step) / 60;
  const all = hunts.flatMap((h) => h.faults);
  const groups = new Map<string, Hunt[]>();
  for (const h of hunts) {
    const k = `${h.player}@${h.fps}`;
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  return {
    map,
    giant,
    hunts: hunts.length,
    minutes: r2(minutes),
    kinds: KINDS.map((kind) => {
      const mine = all.filter((f) => f.kind === kind);
      const names = [...new Set(mine.map((f) => f.doing))];
      return {
        ...row(kind, mine, minutes),
        share:
          Math.round((hunts.reduce((s, h) => s + h.inside[kind], 0) / (steps || 1)) * 1e4) / 1e4,
        doing: names
          .map((n) =>
            row(
              n,
              mine.filter((f) => f.doing === n),
              minutes,
            ),
          )
          .sort((a, b) => b.count - a.count),
      };
    }),
    players: [...groups.values()].map((g) => {
      const m = (g.reduce((s, h) => s + h.steps, 0) * T.step) / 60;
      const per = (k: Kind) =>
        r2(g.reduce((s, h) => s + h.faults.filter((f) => f.kind === k).length, 0) / (m || 1));
      return {
        player: g[0].player,
        fps: g[0].fps,
        minutes: r2(m),
        perMinute: {
          hunter: per("hunter"),
          camera: per("camera"),
          rope: per("rope"),
          hover: per("hover"),
        },
      };
    }),
    worst: all
      .filter((f) => f.kind === "hunter" || f.kind === "camera")
      .sort((a, b) => badness(b) - badness(a))
      .slice(0, 10),
  };
}

export function table(head: string[], rows: (string | number)[][]) {
  const cells = [head, ...rows.map((r) => r.map(String))];
  const wide = head.map((_, i) => Math.max(...cells.map((r) => r[i].length)));
  return cells
    .map((r) => r.map((c, i) => (i ? c.padStart(wide[i]) : c.padEnd(wide[i]))).join("  "))
    .join("\n");
}

const TITLES: Record<string, string> = {
  hunter: "hunter inside",
  camera: "camera inside",
  rope: "rope through",
  hover: "hovering",
};

export const faultTable = (faults: Fault[]) =>
  table(
    ["kind", "player", "seed", "step", "m", "s", "part", "doing", "m/s", "limb m/s", "since jump"],
    faults.map((f) => [
      f.kind,
      f.player,
      f.seed,
      f.step,
      f.depth.toFixed(2),
      f.seconds.toFixed(2),
      f.part,
      f.doing,
      f.speed,
      f.limbSpeed,
      f.sinceJump < 0 ? "-" : f.sinceJump.toFixed(2),
    ]),
  );

export function show(s: Summary) {
  const rows: (string | number)[][] = [];
  for (const k of s.kinds) {
    const line = (name: string, r: Row, share = "") => [
      name,
      r.count,
      r.perMinute.toFixed(2),
      share,
      r.deepest.toFixed(2),
      r.longest.toFixed(2),
    ];
    rows.push(line(TITLES[k.name], k, `${(k.share * 100).toFixed(2)}%`));
    for (const d of k.doing) rows.push(line(`  ${d.name}`, d));
  }
  return [
    `== ${s.giant}: ${s.hunts} hunts, ${s.minutes.toFixed(1)} minutes ==`,
    table(["", "faults", "per min", "time", "deepest m", "longest s"], rows),
    "",
    table(
      ["player", "fps", "min", ...KINDS],
      s.players.map((p) => [
        p.player,
        p.fps,
        p.minutes.toFixed(1),
        ...KINDS.map((k) => p.perMinute[k].toFixed(2)),
      ]),
    ),
    "",
    "Ten worst (hunter and camera):",
    s.worst.length ? faultTable(s.worst) : "none",
  ].join("\n");
}

export function showMeshes(meshes: Listed[]) {
  const used = meshes.filter((m) => m.used);
  const out = new Map<string, number>();
  for (const m of meshes) if (!m.used) out.set(m.why, (out.get(m.why) ?? 0) + 1);
  return [
    `Meshes used: ${used.length}`,
    table(
      ["part", "triangles", "copies", "shells", "solid", "weed left out", "bends"],
      used.map((m) => [
        m.part,
        m.triangles,
        m.copies,
        m.shells,
        m.solid,
        m.weed,
        m.bends ? "yes" : "",
      ]),
    ),
    `Left out: ${[...out].map(([why, n]) => `${n} ${why}`).join("; ") || "none"}`,
  ].join("\n");
}
