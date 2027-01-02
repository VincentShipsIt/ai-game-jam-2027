export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const paris = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

/** What a clock in Paris shows at this moment, written as if it were UTC. */
function wall(t: number) {
  const part: Record<string, number> = {};
  for (const { type, value } of paris.formatToParts(t)) part[type] = Number(value);
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
}

/** The moment a day begins in Paris. Days count from January 1, 1970. */
export function startOf(day: number) {
  const midnight = day * DAY;
  // Clocks change at night after midnight, so the offset an hour before midnight is the one at it.
  const guess = midnight - 2 * HOUR;
  return midnight - (wall(guess) - guess);
}

let current = { day: 0, from: 0, to: 0 };

/** The day in Paris at this moment. */
export function dayOf(t: number) {
  if (t >= current.from && t < current.to) return current.day;
  const day = Math.floor(wall(t) / DAY);
  current = { day, from: startOf(day), to: startOf(day + 1) };
  return day;
}

export const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
