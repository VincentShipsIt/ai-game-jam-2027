import {
  CARDS,
  DEVICES,
  EDGES,
  ENDINGS,
  KILLERS,
  MOVES,
  PLACES,
  type PlaceName,
  ROAD,
  STEPS,
  WEAPONS,
} from "../src/numbers/format";
import { LANDS } from "../src/sim/round";
import type { State } from "./numbers";
import { BROWSERS } from "./numbers-check";
import type { Kind } from "./numbers-count";
import {
  atLeast,
  atMost,
  bar,
  bytes,
  dayName,
  ENOUGH,
  FEW,
  type Html,
  halfWithin,
  html,
  type Line,
  lines,
  longDay,
  many,
  minutes,
  moment,
  n,
  percent,
  quiet,
  shares,
  startWithin,
  within,
} from "./numbers-html";
import { type Day, KEPT, type Period } from "./numbers-keep";
import {
  largest,
  type Named,
  noLand,
  RATES,
  ranked,
  type Speed,
  sum,
  type Totals,
} from "./numbers-totals";
import {
  BROWSER_WORDS,
  CARD_WORDS,
  DEVICE_WORDS,
  KILLER_WORDS,
  LOSS_WORDS,
  landName,
  MOVE_WORDS,
  PLACE_WORDS,
  STEP_WORDS,
  WEAPON_WORDS,
  words,
} from "./numbers-words";

export const RANGES = [
  ["1", "Today"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["all", "All time"],
] as const;
export interface Choice {
  range: (typeof RANGES)[number][0];
  version: string;
  versus: string;
  kind: Kind;
}
export interface View {
  choice: Choice;
  versions: string[];
  playing: number;
  sides: Period[];
  state: State;
}

const SHOWN = 30;
const rangeName = (c: Choice) => RANGES.find(([r]) => r === c.range)![1];
const versionName = (v: string) =>
  v === "" ? "All versions" : v === "unknown" ? "Unknown version" : `Version ${v}`;

const fact = (value: string, label: string, note = "") =>
  html`<div class="fact"><dt>${label}</dt><dd><strong>${value}</strong>${note && html`<span>${note}</span>`}</dd></div>`;

function glance(p: Period, playing: number, c: Choice) {
  const { today, totals } = p;
  const split = (t: Totals) => `${n(t.fresh)} new, ${n(t.players - t.fresh)} returning`;
  const once = p.players !== undefined;
  const played = atLeast(totals.played);
  return html`<dl class="facts">
${fact(n(playing), "Playing right now", c.version && "all versions")}
${fact(n(today.players), "Players today", split(today))}
${
  p.from !== p.to &&
  (once
    ? fact(
        n(p.players!),
        `Players, ${rangeName(c).toLowerCase()}`,
        `each counted once, ${n(totals.fresh)} new`,
      )
    : fact(
        n(totals.players),
        `Player days, ${rangeName(c).toLowerCase()}`,
        `one player on one day each, ${n(totals.fresh)} new players`,
      ))
}
${fact(played === FEW ? FEW : capital(played.replace("at least ", "")), "How long they play", played === FEW ? "" : played.startsWith("at least") ? "half of the players play at least this long in a day" : "half of the players, in one day")}
${fact(n(totals.hunts), "Hunts started", rangeName(c).toLowerCase())}
</dl>${blowsOf(totals) >= ENOUGH && html`<p class="lead"><a href="#fight">${taps(totals)}</a></p>`}`;
}
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

function chart(days: Day[]) {
  const top = Math.max(...days.map((d) => d.players));
  const step = 10;
  const h = 100;
  // A few days stand in the middle instead of filling the chart.
  const slots = Math.max(days.length, 7);
  const left = ((slots - days.length) / 2) * step;
  const bars = days.map((d, i) => {
    const all = (d.players / top) * h;
    const fresh = (d.fresh / top) * h;
    const r = (x: number) => Math.round(x * 100) / 100;
    return html`<g><title>${dayName(d.day)}: ${n(d.fresh)} new, ${n(d.players - d.fresh)} returning</title><rect class="b" x="${left + i * step + 1}" width="${step - 2}" y="${r(h - all)}" height="${r(all - fresh)}"/><rect class="a" x="${left + i * step + 1}" width="${step - 2}" y="${r(h - fresh)}" height="${r(fresh)}"/></g>`;
  });
  return html`<figure class="chart">
<div class="plot"><span class="top">${n(top)}</span><svg viewBox="0 0 ${slots * step} ${h}" preserveAspectRatio="none" role="img" aria-label="Players per day. The table below has the numbers.">${bars}</svg></div>
<figcaption><span>${days.length > 1 && dayName(days[0].day)}</span><span class="key"><i class="a"></i>New <i class="b"></i>Returning</span><span>${dayName(days.at(-1)!.day)}</span></figcaption>
</figure>`;
}

function perDay({ days }: Period) {
  const from = days.findIndex((d) => d.players > 0);
  if (from < 0) return quiet("Nobody played in these days.");
  const rows = days
    .slice(from)
    .reverse()
    .filter((d) => days.length <= 31 || d.players > 0);
  return html`<div class="days">${chart(days)}
<div class="scroll"><table>
<thead><tr><th scope="col">Day</th><th scope="col" class="num">Players</th><th scope="col" class="num">New</th><th scope="col" class="num">Returning</th><th scope="col" class="num">Hunts</th><th scope="col" class="num">Minutes</th></tr></thead>
<tbody>${rows.map(
    (d) =>
      html`<tr><th scope="row">${dayName(d.day)}</th><td class="num">${n(d.players)}</td><td class="num">${n(d.fresh)}</td><td class="num">${n(d.players - d.fresh)}</td><td class="num">${n(d.hunts)}</td><td class="num">${minutes(d.seconds)}</td></tr>`,
  )}</tbody></table></div></div>`;
}

function journey({ totals: t }: Period) {
  const opened = t.reached[0];
  if (!opened) return quiet("No new players in these days.");
  const names = words(STEPS, STEP_WORDS);
  const hunters = t.reached[ROAD];
  // Whoever came to the last step has not stopped on the way.
  const losses = t.stopped.slice(0, ROAD - 1);
  const worst = Math.max(...losses);
  const at = opened >= ENOUGH && worst > 0 ? losses.indexOf(worst) : -1;
  return html`<p>What ${many(opened, "new player")} did on their first day.</p>
${at >= 0 && html`<p class="callout"><strong>Largest loss:</strong> ${many(worst, "player")} (${percent(worst, opened)}) got no further than “${names[at]}”.</p>`}
<p class="quiet">${many(hunters, "new player")} named a hunter${hunters >= ENOUGH && html` (${percent(hunters, opened)}), half of them ${halfWithin(t.reachedAfter[ROAD])}`}.</p>
<p class="quiet">Times count from opening the game, with the page in sight: when half of those who reached a step had got there, and when half of those who stopped there had left.</p>
<table class="shares journey">
<thead><tr><th scope="col">Step</th><th scope="col" class="num">Reached</th><th scope="col" class="num">Share</th><th scope="col" class="num">Half there</th><th scope="col" class="num">Stopped here</th><th scope="col" class="num">Half left</th></tr></thead>
<tbody>${names
    .slice(0, ROAD)
    .map(
      (name, i) =>
        html`<tr${i === at && html` class="worst"`}><th scope="row">${name}${bar(t.reached[i], opened)}</th><td class="num">${n(t.reached[i])}</td><td class="num">${percent(t.reached[i], opened)}</td><td class="num">${i ? halfWithin(t.reachedAfter[i]) : ""}</td><td class="num">${n(t.stopped[i])}${i === at && html`<span class="flag">most</span>`}</td><td class="num">${halfWithin(t.stoppedAfter[i])}</td></tr>`,
    )}</tbody></table>`;
}

const TAPS = new Set<string>(["quick", "strike"]);
const ORDER = Object.keys(MOVE_WORDS) as (typeof MOVES)[number][];

/** Pulling a plate off with the cable is a move, but no blow. */
const blowsOf = (t: Totals) => sum(t.moves) - t.moves[MOVES.indexOf("haul")];
function taps(t: Totals) {
  const quick = sum(MOVES.map((m, i) => (TAPS.has(m) ? t.moves[i] : 0)));
  return `${percent(quick, blowsOf(t))} of all blows are quick taps`;
}

function fight({ totals: t }: Period) {
  if (!t.hunts) return quiet("No hunts in these days.");
  const blows = blowsOf(t);
  const pulls = sum(t.moves) - blows;
  const moves: Line[] = ORDER.filter((m) => m !== "haul").map((m) => ({
    name: MOVE_WORDS[m],
    count: t.moves[MOVES.indexOf(m)],
    tone: TAPS.has(m) ? "a" : "b",
  }));
  const time = t.outside + t.within;
  return html`<p class="big">${blows >= ENOUGH ? taps(t) : `Quick taps: ${FEW}`}</p>
<p class="quiet">Quick taps and plain strikes, out of ${many(blows, "blow")}.</p>
<dl class="facts small">
${fact(t.hunts >= ENOUGH && t.outside >= 60 ? n(t.plates / (t.outside / 60)) : FEW, "Plates torn off per minute", "in the fight outside")}
${fact(t.hunts >= ENOUGH && time > 0 ? percent(Math.min(t.idle, time), time) : FEW, "Time doing nothing", "of the whole fight")}
</dl>
${shares("Blows", "Times", moves, blows)}
${pulls > 0 && quiet(`Beside these, ${many(pulls, "pull")} on the cable.`)}
${shares("Weapons", "Hunts", lines(words(WEAPONS, WEAPON_WORDS), t.weapons))}`;
}

const ending = (counts: number[], ...names: (typeof ENDINGS)[number][]) =>
  sum(names.map((e) => counts[ENDINGS.indexOf(e)]));

function giants({ totals: t }: Period) {
  const maps = new Set([...LANDS.keys(), ...Object.keys(t.lands).map(Number)]);
  return html`<div class="cards">${[...maps]
    .sort((a, b) => a - b)
    .map((map) => {
      const l = t.lands[map] ?? noLand();
      if (!l.started)
        return html`<div class="card"><h3>${landName(map)}</h3>${quiet("No hunts yet.")}</div>`;
      const won = ending(l.endings, "take", "spare");
      const lost = ending(l.endings, "town", "company", "inside");
      const going = ending(l.endings, "going") - l.left;
      const took = atMost(l.won);
      const outcome = (name: string, c: number) =>
        html`<tr><th scope="row">${name}</th><td class="num">${n(c)}</td><td class="num">${percent(c, l.started)}</td></tr>`;
      return html`<div class="card"><h3>${landName(map)}</h3>
<table><thead><tr><th scope="col">Hunts</th><th scope="col" class="num">Count</th><th scope="col" class="num">Share</th></tr></thead>
<tbody><tr><th scope="row">Started</th><td class="num">${n(l.started)}</td><td></td></tr>
${outcome("Won", won)}${outcome("Lost", lost)}${outcome("Left", l.left)}${going > 0 && outcome("Still going", going)}</tbody></table>
<p>${took === FEW ? `Length of a won hunt: ${FEW}.` : `Half of the won hunts took ${took}.`}</p>
${won > 0 && html`<p class="quiet">${n(ending(l.endings, "take"))} took the heart, ${n(ending(l.endings, "spare"))} spared it.</p>`}
${shares("What killed the hunters", "Deaths", lines(words(KILLERS, KILLER_WORDS), l.deaths))}
${shares(
  "How hunts were lost",
  "Hunts",
  lines(
    ENDINGS.map((e) => LOSS_WORDS[e] ?? ""),
    ENDINGS.map((e, i) => (LOSS_WORDS[e] ? l.endings[i] : 0)),
  ),
)}</div>`;
    })}</div>`;
}

function named(all: Named, empty: string): Line[] {
  const { top, other } = largest(all, SHOWN);
  return [
    ...ranked(top, (c) => c).map(([name, count]) => ({ name: name || empty, count })),
    { name: "Other", count: other, tone: "b" },
  ];
}

function origin({ totals: t }: Period) {
  if (!t.visits) return quiet("No visits in these days.");
  const tagged = sum(Object.values(t.tags.top)) + t.tags.other;
  return html`<p class="quiet">Counted per visit. One player can visit more than once.</p>
<div class="cards">
${shares("Sites that sent them", "Visits", named(t.sites, "Came directly or unknown"))}
<div>${shares("Link tags", "Visits", named(t.tags, ""))}${tagged > 0 && html`<p class="quiet">${many(t.visits - tagged, "visit")} came without a tag.</p>`}</div>
<div>${shares("Device", "Visits", lines(words(DEVICES, DEVICE_WORDS), t.devices))}
${shares("Browser", "Visits", lines(words(BROWSERS, BROWSER_WORDS), t.browsers))}</div>
</div>`;
}

const QUICK = EDGES.indexOf(3.3) + 1;
const LATE = EDGES.indexOf(50) + 1;
/** Of pictures that came over 50 ms after the one before. */
const late = (gaps: number[]) => sum(gaps.slice(LATE));

const pace = (counts: number[], what: string) =>
  sum(counts) < ENOUGH
    ? FEW
    : html`Half ${what} ${within(counts, 0.5)}, <span class="nw">99 of 100 ${within(counts, 0.99)}</span>`;

function speed(place: string, s: Speed) {
  const name = PLACE_WORDS[place as PlaceName] ?? place;
  if (s.pictures < ENOUGH)
    return html`<tr><th scope="row">${name}</th><td colspan="6">${FEW}</td></tr>`;
  return html`<tr><th scope="row">${name}</th>
<td class="wide">${pace(s.gaps, "of all pictures come")}</td>
<td class="wide">${pace(s.works, "of the work is done")}</td>
<td data-label="Average work" class="num">${n(s.work / s.pictures)} ms</td>
<td data-label="Over 50 ms" class="num">${n(late(s.gaps))} (${percent(late(s.gaps), sum(s.gaps))})</td>
<td data-label="Longest gap / work" class="num">${n(s.longestGap)} / ${n(s.longestWork)} ms</td>
<td data-label="Work within 3.3 ms" class="num">${percent(sum(s.works.slice(0, QUICK)), sum(s.works))}</td></tr>`;
}

function speeds(t: Totals) {
  const all = Object.entries(t.places).map(([key, s]) => {
    const [place, map] = key.split(" ");
    return { place, map: Number(map), s, order: PLACES.indexOf(place as PlaceName) };
  });
  if (!all.length) return quiet("No pictures measured yet.");
  all.sort((a, b) => a.map - b.map || a.order - b.order);
  const works = sum(all.map((p) => sum(p.s.works)));
  const quick = sum(all.map((p) => sum(p.s.works.slice(0, QUICK))));
  const maps = [...new Set(all.map((p) => p.map))];
  return html`<p>${works < ENOUGH ? `Pictures with 3.3 ms of work or less: ${FEW}.` : html`<strong>${percent(quick, works)}</strong> of all pictures needed 3.3 ms of work or less.`}</p>
<p class="quiet">Smaller is better: 16.8 ms between pictures is 60 pictures a second. “Work” is the time our own code spends on one picture.</p>
${maps.map(
  (map) => html`<table class="stack">
<thead><tr><th scope="col" class="title">${landName(map)}</th><th scope="col">Time between pictures</th><th scope="col">Work per picture</th><th scope="col" class="num">Average work</th><th scope="col" class="num">Over 50 ms</th><th scope="col" class="num">Longest gap / work</th><th scope="col" class="num">Work within 3.3 ms</th></tr></thead>
<tbody>${all.filter((p) => p.map === map).map((p) => speed(p.place, p.s))}</tbody></table>`,
)}`;
}

function errors(p: Period) {
  const list = ranked(p.totals.errors, (e) => e[0]);
  if (!list.length) return html`<h3>Script errors</h3>${quiet("No errors reported.")}`;
  return html`<table><caption>Script errors</caption>
<thead><tr><th scope="col">Version</th><th scope="col">Error</th><th scope="col" class="num">Visits</th><th scope="col" class="num">${p.from === p.to ? "Players" : "Player days"}</th></tr></thead>
<tbody>${list.map(([key, [count, players]]) => {
    const cut = key.indexOf("|");
    return html`<tr><td>${key.slice(0, cut)}</td><td class="code">${key.slice(cut + 1)}</td><td class="num">${n(count)}</td><td class="num">${n(players)}</td></tr>`;
  })}</tbody></table>`;
}

function starts({ totals: t }: Period) {
  const row = (name: string, counts: number[]) =>
    html`<tr><th scope="row">${name}</th><td class="num">${n(sum(counts))}</td><td class="num">${startWithin(counts, 0.5)}</td><td class="num">${startWithin(counts, 0.9)}</td></tr>`;
  if (!sum(t.ready) && !sum(t.entering))
    return html`<h3>Loading</h3>${quiet("No start measured yet.")}`;
  return html`<table><caption>Loading</caption>
<thead><tr><th scope="col">From</th><th scope="col" class="num">Visits</th><th scope="col" class="num">Half</th><th scope="col" class="num">9 of 10</th></tr></thead>
<tbody>${row("Opening the page to the first picture", t.ready)}${row("Pressing play to the next picture", t.entering)}</tbody></table>
<p class="quiet">Real loading feels longer. Whoever leaves before the first screen is never counted, and a new player’s first page and the page of the hunter are not in here.</p>`;
}

function running(p: Period) {
  const t = p.totals;
  const soon = atMost(t.drops);
  return html`${starts(p)}
${speeds(t)}
<h3>Lighter picture</h3>
<p>${t.hunts < ENOUGH ? `How often the picture was made lighter: ${FEW}.` : `The picture was made lighter in ${percent(t.lowered, t.hunts)} of hunts (${n(t.lowered)} of ${n(t.hunts)}).`}
${t.lowered > 0 && (soon === FEW ? ` How soon: ${FEW}.` : ` In half of these hunts it happened after ${soon}.`)}</p>
<div class="cards">
${shares(
  "Screen speed, pictures a second",
  "Visits",
  RATES.map((r, i) => ({ name: r ? String(r) : "Unknown", count: t.screens[i] })),
)}
${shares("Graphics cards", "Visits", lines(words(CARDS, CARD_WORDS), t.cards))}
</div>
${errors(p)}`;
}

function smallPrint(s: State) {
  return html`<footer>
<h2>Good to know</h2>
<ul>
<li>Not counted here: players of the downloaded ZIP, people who switched counting off, and people whose browser asks not to be tracked.</li>
<li>Days run from midnight to midnight, Paris time. A visit belongs to the day its first report arrived.</li>
<li>Single visits are kept for ${KEPT} days. After that only the totals of each day remain.</li>
<li>With fewer than ${ENOUGH} of something, this page says “${FEW}” instead of a percentage.</li>
<li>Size of the numbers file: ${s.size === undefined ? "unknown" : bytes(s.size)}. Free disk space: ${s.free === undefined || !Number.isFinite(s.free) ? "unknown" : bytes(s.free)}.</li>
<li>Last report: ${s.last === undefined ? "none yet" : `${moment(s.last)}, Paris time`}. This page refreshes every minute.</li>
<li>${s.faults.length ? `Problem: ${s.faults.join(" ")}` : "No problems with the counting."}</li>
</ul></footer>`;
}

const option = (value: string, label: string, chosen: string) =>
  html`<option value="${value}"${value === chosen && html` selected`}>${label}</option>`;

function chooser(c: Choice, versions: string[]) {
  const pick = (chosen: string) => versions.map((v) => option(v, v, chosen));
  return html`<form class="choose" method="get" action="/numbers">
<label>Days<select name="days">${RANGES.map(([v, l]) => option(v, l, c.range))}</select></label>
<label>Version<select name="v">${option("", "All versions", c.version)}${pick(c.version)}</select></label>
<label>Compare with<select name="vs">${option("", "Nothing", c.versus)}${pick(c.versus)}</select></label>
<label>Players<select name="who">${option("person", "People", c.kind)}${option("computer", "Computer players and our own tests", c.kind)}</select></label>
<button>Show</button></form>`;
}

const faults = (s: State) =>
  s.faults.length > 0 &&
  html`<div class="fault" role="alert"><strong>Something is wrong with the counting.</strong> The game and the towns still work.<ul>${s.faults.map((f) => html`<li>${f}</li>`)}</ul></div>`;

export function view({ choice, versions, playing, sides, state }: View) {
  const two = sides.length > 1;
  const section = (title: string, draw: (p: Period) => Html, id = "") =>
    html`<section${id && html` id="${id}"`}><h2>${title}</h2><div class="${two ? "pair" : "one"}">${sides.map(
      (p) =>
        html`<div class="side">${two && html`<p class="which">${versionName(p.version)}</p>`}${draw(p)}</div>`,
    )}</div></section>`;
  const first = sides[0];
  return html`<header><h1>Goliath Falls in numbers</h1><form method="post" action="/numbers/out"><button class="plain">Sign out</button></form></header>
${choice.kind === "computer" && html`<p class="banner">TEST DATA: computer players and our own hunts, not players</p>`}
${faults(state)}
${chooser(choice, versions)}
${
  first &&
  html`<p class="quiet">${rangeName(choice)}: ${first.from === first.to ? longDay(first.to) : `${longDay(first.from)} to ${longDay(first.to)}`}. ${two ? "Two versions side by side." : `${versionName(choice.version)}.`}</p>
<main class="${two ? "compare" : "single"}">
${section("At a glance", (p) => glance(p, playing, choice))}
${section("Per day", perDay)}
<div class="duo">${section("The journey of new players", journey)}${section("How they fight", fight, "fight")}</div>
${section("Each giant", giants)}
${section("Where they come from", origin)}
${section("How it runs", running)}
</main>`
}
${!first && html`<p>The numbers cannot be shown right now.</p>`}
${smallPrint(state)}`;
}
