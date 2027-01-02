import type { CDPSession } from "@playwright/test";
import { play, type Stage } from "./browser";
import type { Plan, Played } from "./page";

interface Sample {
  callFrame: { functionName: string };
  selfSize: number;
  children: Sample[];
}
const total = (n: Sample): number => n.children.reduce((sum, c) => sum + total(c), n.selfSize);
/** Only what the frames themselves made. */
const made = (n: Sample): number =>
  n.callFrame.functionName === "perfDraw"
    ? total(n)
    : n.children.reduce((sum, c) => sum + made(c), 0);

interface TraceEvent {
  name?: string;
  ph?: string;
  dur?: number;
}

async function trace(cdp: CDPSession) {
  const events: TraceEvent[] = [];
  const collect = (e: { value: TraceEvent[] }) => {
    for (const v of e.value) if (v.name === "MinorGC" || v.name === "MajorGC") events.push(v);
  };
  cdp.on("Tracing.dataCollected", collect);
  await cdp.send("Tracing.start", {
    traceConfig: { includedCategories: ["disabled-by-default-v8.gc", "v8"] },
    transferMode: "ReportEvents",
  });
  return async () => {
    const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
    await cdp.send("Tracing.end");
    await done;
    cdp.off("Tracing.dataCollected", collect);
    const pauses = events.filter((e) => e.ph === "X").map((e) => (e.dur ?? 0) / 1000);
    return { count: pauses.length, longest: Math.max(0, ...pauses) };
  };
}

export interface Memory {
  /** Bytes made per frame. */
  bytes: number;
  gc?: { count: number; longest: number };
  played: Played;
}

export async function measureMemory(stage: Stage, plan: Plan, withGc: boolean): Promise<Memory> {
  const { cdp } = stage;
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const stop = withGc ? await trace(cdp) : null;
  await cdp.send("HeapProfiler.startSampling", {
    samplingInterval: 2048,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  let played: Played;
  let bytes: number;
  let gc: Memory["gc"];
  try {
    played = await play(stage, plan);
  } finally {
    const { profile } = await cdp.send("HeapProfiler.stopSampling");
    bytes = made(profile.head) / plan.frames;
    gc = await stop?.();
    await cdp.send("HeapProfiler.disable");
  }
  if (bytes === 0) throw new Error("the heap profiler saw no memory made by the frames");
  return { bytes, gc, played };
}
