import { EDGES } from "../src/numbers/format";
import { DAY } from "./numbers-days";
import { SPANS, STARTS, shareAt, sum } from "./numbers-totals";

/** Markup that is safe to put into the page. */
export class Html {
  constructor(readonly text: string) {}
  toString() {
    return this.text;
  }
}
type Part = Html | string | number | false | null | undefined | readonly Part[];

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);

function show(part: Part): string {
  if (part instanceof Html) return part.text;
  if (Array.isArray(part)) return part.map(show).join("");
  if (part === false || part === null || part === undefined) return "";
  return escapeHtml(String(part));
}

/** Everything put into the markup is escaped, unless it is markup itself. */
export const html = (strings: TemplateStringsArray, ...parts: Part[]) =>
  new Html(strings.reduce((out, s, i) => out + s + (i < parts.length ? show(parts[i]) : ""), ""));

export const ENOUGH = 5;
export const FEW = "not enough yet";

const numbers = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
export const n = (x: number) => numbers.format(Number.isFinite(x) ? x : 0);
export const many = (x: number, one: string, more = `${one}s`) => `${n(x)} ${x === 1 ? one : more}`;

export function percent(part: number, all: number) {
  if (all < ENOUGH) return FEW;
  const p = (100 * part) / all;
  if (p > 0 && p < 1) return "under 1%";
  if (p > 99 && p < 100) return "over 99%";
  return `${Math.round(p)}%`;
}

export function duration(seconds: number) {
  if (seconds < 60) return many(Math.round(seconds), "second");
  if (seconds < 7200) return many(Math.round((seconds / 60) * 2) / 2, "minute");
  return many(Math.round(seconds / 360) / 10, "hour");
}
export const minutes = (seconds: number) => n(Math.round(seconds / 60));

/** "at least 5 minutes": the lower edge of the span in the middle. */
export function atLeast(counts: number[]) {
  if (sum(counts) < ENOUGH) return FEW;
  const i = shareAt(counts, 0.5);
  return i === 0 ? `less than ${duration(SPANS[0])}` : `at least ${duration(SPANS[i - 1])}`;
}
export function atMost(counts: number[]) {
  if (sum(counts) < ENOUGH) return FEW;
  const i = shareAt(counts, 0.5);
  return i === SPANS.length
    ? `more than ${duration(SPANS[i - 1])}`
    : `at most ${duration(SPANS[i])}`;
}
/** Like `atMost`, for any count, where the count itself stands beside it. */
export function halfWithin(counts: number[] = []) {
  const i = shareAt(counts, 0.5);
  if (i < 0) return "";
  return i === SPANS.length ? `over ${duration(SPANS[i - 1])}` : `within ${duration(SPANS[i])}`;
}
export function startWithin(counts: number[], share: number) {
  const i = shareAt(counts, share);
  if (i < 0) return "";
  const edge = (ms: number) => many(ms / 1000, "second");
  return i < STARTS.length ? `within ${edge(STARTS[i])}` : `over ${edge(STARTS.at(-1)!)}`;
}
/** The upper edge of the span that holds this share of pictures. */
export function within(counts: number[], share: number) {
  if (sum(counts) < ENOUGH) return FEW;
  const i = shareAt(counts, share);
  return i < EDGES.length ? `within ${EDGES[i]} ms` : `in over ${EDGES.at(-1)} ms`;
}

const dates = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const longDates = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const moments = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});
export const dayName = (day: number) => dates.format(day * DAY);
export const longDay = (day: number) => longDates.format(day * DAY);
export const moment = (t: number) => moments.format(t);

export function bytes(b: number) {
  if (b >= 1e9) return `${n(b / 1e9)} GB`;
  if (b >= 1e6) return `${n(b / 1e6)} MB`;
  return `${n(Math.ceil(b / 1e3))} KB`;
}

const width = (part: number, all: number) =>
  all > 0 ? Math.round(Math.min(1, Math.max(0, part / all)) * 1000) / 10 : 0;

export function bar(part: number, all: number, tone = "a") {
  return html`<svg class="bar" aria-hidden="true" preserveAspectRatio="none"><rect class="track" width="100%" height="100%"/><rect class="${tone}" width="${width(part, all)}%" height="100%"/></svg>`;
}

export const quiet = (text: string) => html`<p class="quiet">${text}</p>`;

export interface Line {
  name: string;
  count: number;
  tone?: string;
}

/** A table of counts with a bar and a share for each. */
export function shares(
  title: string,
  unit: string,
  lines: Line[],
  all = sum(lines.map((l) => l.count)),
) {
  const shown = lines.filter((l) => l.count > 0);
  if (!shown.length)
    return html`<div class="block"><h3>${title}</h3>${quiet("Nothing counted yet.")}</div>`;
  return html`<div class="block"><table class="shares">
<thead><tr><th scope="col" class="title">${title}</th><th scope="col" class="num">${unit}</th><th scope="col" class="num">Share</th></tr></thead>
<tbody>${shown.map(
    (l) =>
      html`<tr><th scope="row">${l.name}${bar(l.count, all, l.tone)}</th><td class="num">${n(l.count)}</td><td class="num">${percent(l.count, all)}</td></tr>`,
  )}</tbody></table></div>`;
}

export const lines = (names: readonly string[], counts: number[]): Line[] =>
  names.map((name, i) => ({ name, count: counts[i] ?? 0 })).sort((a, b) => b.count - a.count);
