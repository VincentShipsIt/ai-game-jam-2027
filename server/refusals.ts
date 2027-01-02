import { MOST_PLATES } from "../src/sim/town";

/** Why the server refuses a result. These words are the only ones that reach the log. */
export type Reason =
  | "Unknown ending"
  | "Unknown plates"
  | "Unknown monsters"
  | "Unknown goods"
  | "No hunt is under way"
  | "That hunt was too short"
  | "No giant lies on your shore"
  | "That was too quick";

interface Refusal {
  action: "finish" | "haul";
  reason: Reason;
  /** From the town's own round, counted from 0. */
  map: number;
  /** As the browser sent it, for a hunt only. */
  plates?: unknown;
}

/** Few different words, whatever the browser sent, so that nobody can make the list grow. */
function platesText(plates: unknown) {
  if (typeof plates !== "number" || !Number.isInteger(plates)) return "not a number";
  if (plates > MOST_PLATES) return `over ${MOST_PLATES}`;
  return plates < 0 ? "below 0" : `${plates}`;
}

/**
 * Tells the log which results were refused, because otherwise only the browser that sent one knows.
 * It counts equal ones and writes one line a minute at most, so requests cannot fill the log.
 */
export function countRefusals(write: (line: string) => void, every = 60_000) {
  const counted = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!counted.size) return;
    write(
      [...counted].map(([what, n]) => `${what}, ${n} ${n === 1 ? "time" : "times"}`).join("; "),
    );
    counted.clear();
  }
  return {
    note({ action, reason, map, plates }: Refusal) {
      const torn = action === "finish" ? `, plates ${platesText(plates)}` : "";
      const what = `${action} refused: ${reason}, land ${map + 1}${torn}`;
      counted.set(what, (counted.get(what) ?? 0) + 1);
      timer ??= setTimeout(flush, every);
      timer.unref();
    },
    /** Writes what is still counted. */
    stop: flush,
  };
}
