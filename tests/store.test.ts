import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveTowns } from "../server/town";
import { openTown, type TownStore } from "../src/town/store";

/** The browser around the store: its timers run when a test says so. */
const real = { fetch: globalThis.fetch, setTimeout, clearTimeout };
const browser = globalThis as unknown as Record<string, unknown>;
/** Other tests in the same run bring their own. */
const before = new Map<string, PropertyDescriptor | undefined>();
let server: ReturnType<typeof serveTowns>;
let folder: string;
/** Also a restart: the towns stay, and what the server only had in mind is gone. */
const start = () => {
  server = serveTowns({ data: join(folder, "towns.db"), now: () => clock, log: () => {} });
};
let clock: number;
let timers: Set<{ go: () => void; at: number; unref: () => void }>;
let time: number;
let asked: string[];
let hidden: boolean;
let seen: () => void;
/** What happens to the next requests: lost before the server, or only the answer lost. */
let faults: ("request" | "answer")[];
const settled = () => new Promise((go) => real.setTimeout(go, 30));

/** Lets the time pass in steps, as in a browser. */
async function pass(ms: number) {
  for (const end = time + ms; time < end; ) {
    time = Math.min(end, time + 1000);
    clock += 1000;
    for (const timer of [...timers])
      if (timer.at <= time && timers.delete(timer)) {
        timer.go();
        await settled();
      }
  }
}
async function open(): Promise<TownStore> {
  timers.clear();
  const store = openTown();
  await store.ready;
  await settled();
  return store;
}

beforeEach(() => {
  for (const name of ["localStorage", "location", "document"])
    before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  clock = 1e12;
  time = 0;
  timers = new Set();
  asked = [];
  faults = [];
  hidden = false;
  folder = mkdtempSync(join(tmpdir(), "towns-"));
  start();
  const kept = new Map<string, string>();
  browser.localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
    removeItem: (k: string) => kept.delete(k),
  };
  browser.location = { hash: "", pathname: "/", search: "", href: "https://play.example.com/" };
  browser.document = {
    get hidden() {
      return hidden;
    },
    querySelector: () => ({ content: server.url }),
    addEventListener: (_: string, go: () => void) => {
      seen = go;
    },
  };
  // The server runs in here too, so it gets the same timers.
  browser.setTimeout = (go: () => void, ms: number) => {
    const timer = { go, at: time + ms, unref() {} };
    timers.add(timer);
    return timer;
  };
  browser.clearTimeout = (timer: never) => timers.delete(timer);
  browser.fetch = async (url: string, options: RequestInit) => {
    const action = url.split("/").at(-1)!;
    asked.push(action);
    const fault = action === "hunt" || action === "finish" ? faults.shift() : undefined;
    if (fault === "request") throw new Error("offline");
    const answer = await real.fetch(url, options);
    if (fault === "answer") throw new Error("offline");
    return answer;
  };
});
afterEach(() => {
  server.stop();
  rmSync(folder, { recursive: true, force: true });
  Object.assign(globalThis, real);
  for (const [name, was] of before) {
    delete browser[name];
    if (was) Object.defineProperty(globalThis, name, was);
  }
});
const count = (action: string) => asked.filter((a) => a === action).length;

test("a page asks every 15 seconds during a hunt and every 4 where people gather", async () => {
  const store = await open();
  asked = [];
  await pass(60_000);
  expect(count("town")).toBe(4);
  await store.hunt();
  await pass(120_000);
  expect((await store.finish(3, "take")).error).toBe("");
  expect(store.read().round.phase).toBe("gather");
  asked = [];
  await pass(60_000);
  expect(count("town")).toBe(15);
});

test("a hidden page asks nothing, and at once when it is seen again", async () => {
  await open();
  hidden = true;
  asked = [];
  await pass(60_000);
  expect(asked).toEqual([]);
  hidden = false;
  seen();
  await settled();
  expect(asked).toEqual(["town"]);
});

test("a hunt whose first message was lost is paid", async () => {
  const store = await open();
  faults = ["request", "request"];
  const told = store.hunt();
  await settled();
  await pass(120_000);
  expect(await told).toBe("");
  expect(count("hunt")).toBe(3);
  const { won, error } = await store.finish(3, "take");
  expect(error).toBe("");
  expect(won?.bronze).toBeGreaterThan(0);
});

test("a hunt counts from its first message when only the answer was lost", async () => {
  const store = await open();
  faults = ["answer", ...Array<"request">(18).fill("request")];
  const told = store.hunt();
  await settled();
  // The first message arrives at second 0, the one with an answer only at second 57.
  await pass(61_000);
  expect(await told).toBe("");
  expect((await store.finish(0, "take")).error).toBe("");
});

test("nothing is repeated once the hunt is over", async () => {
  const store = await open();
  faults = ["request", "request"];
  const told = store.hunt();
  await settled();
  await pass(3000);
  expect(count("hunt")).toBe(2);
  void store.finish(0, "lost");
  await pass(60_000);
  expect(await told).not.toBe("");
  expect(count("hunt")).toBe(2);
});

test("after a reload the next hunt is a new one", async () => {
  faults = ["answer"];
  void (await open()).hunt();
  await settled();
  await pass(2000);
  // The page is gone with its timers. The same town starts again from the beginning.
  const store = await open();
  await pass(100_000);
  expect(count("hunt")).toBe(1);
  expect(await store.hunt()).toBe("");
  await pass(10_000);
  expect((await store.finish(0, "take")).error).toBe("That hunt was too short");
});

/** A hunt whose page is closed before any answer came. Gives back what the next page needs. */
async function unheard(lost: "request" | "answer") {
  const store = await open();
  const { hunts } = store.read();
  faults = [lost];
  void store.hunt();
  await settled();
  expect(store.unheard).toBeGreaterThan(0);
  return { number: store.unheard, hunts };
}
const restart = () => {
  server.stop();
  start();
};

for (const isRestarted of [false, true])
  for (const lost of ["request", "answer"] as const)
    test(`a hunt that was never confirmed (${lost} lost${isRestarted ? ", server restarted" : ""}) is paid once after a reload`, async () => {
      const again = await unheard(lost);
      if (isRestarted) restart();
      const store = await open();
      expect(await store.hunt(again)).toBe("");
      expect(store.unheard).toBe(0);
      await pass(61_000);
      expect((await store.finish(0, "take")).error).toBe("");
      expect((await store.finish(0, "take")).error).toBe("No hunt is under way");
      // A page that still holds the same hunt, also after another restart.
      restart();
      asked = [];
      const late = await open();
      expect(await late.hunt(again)).toBe("That hunt is over");
      expect(count("hunt")).toBe(0);
      await pass(61_000);
      expect((await late.finish(0, "take")).error).toBe("No hunt is under way");
      expect(late.read().hunts).toBe(1);
    });

test("a hunt told again keeps its first clock while the server remembers it", async () => {
  const again = await unheard("answer");
  clock += 61_000;
  const store = await open();
  expect(await store.hunt(again)).toBe("");
  expect((await store.finish(0, "take")).error).toBe("");
});
