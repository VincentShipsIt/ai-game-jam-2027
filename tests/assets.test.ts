import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fill, type Load, NoAccess } from "../cdn/fetch";
import { type Assets, CDN, isPrivate, keyOf, readList, refuse, sha256, write } from "../cdn/files";

const bytes = (text: string) => new TextEncoder().encode(text);
const entry = (text: string) => ({
  sha256: sha256(bytes(text)),
  size: text.length,
  source: "a test",
  licence: "MIT",
});
const list: Assets = { "game/giant.glb": entry("giant"), "sound/all.pack": entry("roar") };
const store: Record<string, string> = {
  [keyOf("game/giant.glb", sha256(bytes("giant")))]: "giant",
  [keyOf("sound/all.pack", sha256(bytes("roar")))]: "roar",
};
const load: Load = async (key) => bytes(store[key]);
const locked: Load = async (key, name) => {
  if (isPrivate(name)) throw new NoAccess("AccessDenied");
  return load(key, name);
};
const groups = ["game", "sound"];
let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "goliath-falls-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));
const read = (name: string) => readFileSync(join(folder, name), "utf8");

test("the folder gets the files of this commit, and only once", async () => {
  const order = { groups, isRelease: true, list, folder, load };
  expect(await fill(order)).toEqual({ files: 2, loaded: 2, silent: [] });
  expect(read("sound/all.pack")).toBe("roar");
  expect(await fill(order)).toEqual({ files: 2, loaded: 0, silent: [] });
});

test("a missing or a wrong file stops every build", async () => {
  for (const isRelease of [true, false]) {
    const order = { groups, isRelease, list, folder };
    const lost = fill({ ...order, load: () => Promise.reject(new Error("answers 403")) });
    expect(lost).rejects.toThrow("answers 403");
    await lost.catch(() => {});
    const wrong = fill({ ...order, load: async () => bytes("gnome") });
    expect(wrong).rejects.toThrow("game/giant.glb came with the wrong content");
    await wrong.catch(() => {});
  }
});

test("without access a build for players fails, and any other build says what is missing", async () => {
  const order = { groups, list, folder, load: locked };
  const release = fill({ ...order, isRelease: true });
  expect(release).rejects.toThrow("sound/all.pack: no access");
  await release.catch(() => {});
  expect(await fill({ ...order, isRelease: false })).toEqual({
    files: 1,
    loaded: 0,
    silent: ["sound/all.pack"],
  });
});

test("a build for players refuses files that nobody recorded", async () => {
  write(join(folder, "game/secret.glb"), "?");
  const order = { groups, list, folder, load };
  const release = fill({ ...order, isRelease: true });
  expect(release).rejects.toThrow("game/secret.glb is in");
  await release.catch(() => {});
  expect((await fill({ ...order, isRelease: false })).files).toBe(2);
});

test("an older version is replaced, and work that was never uploaded is not", async () => {
  const order = { groups: ["game"], isRelease: false, folder, load };
  await fill({ ...order, list });
  const next = { "game/giant.glb": entry("taller giant") };
  const newer: Load = async () => bytes("taller giant");
  await fill({ ...order, list: next, load: newer });
  expect(read("game/giant.glb")).toBe("taller giant");
  writeFileSync(join(folder, "game/giant.glb"), "my new giant");
  const lost = fill({ ...order, list });
  expect(lost).rejects.toThrow("was never uploaded");
  await lost.catch(() => {});
  expect(read("game/giant.glb")).toBe("my new giant");
});

test("an upload needs a source and a licence, and a sound never becomes public", () => {
  const glb = bytes("glTF and more");
  expect(refuse("game/giant.glb", glb, "us", "MIT")).toBeNull();
  expect(refuse("game/giant.glb", glb, " ", "MIT")).toContain("--source");
  expect(refuse("game/giant.glb", glb, "us")).toContain("--licence");
  expect(refuse("../package.json", glb, "us", "MIT")).toContain("must be in");
  expect(refuse("game/Giant.glb", glb, "us", "MIT")).toContain("small letters");
  expect(refuse("game/giant.exe", glb, "us", "MIT")).toContain("is not one of");
  expect(refuse("game/roar.mp3", glb, "us", "MIT")).toContain("is not one of");
  for (const sound of ["ID3\x04roar", "OggS roar", "RIFF1234WAVEfmt ", "\x00\x00\x00 ftypM4A "])
    expect(refuse("game/roar.bin", bytes(sound), "us", "MIT")).toContain("is a sound");
  expect(refuse("game/roar.bin", Uint8Array.of(0xff, 0xfb, 1), "us", "MIT")).toContain("sound");
  expect(refuse("sound/all.pack", bytes("OggS roar"), "us", "MIT")).toBeNull();
});

test("every listed file is complete, and every link to the CDN is in the list", () => {
  const known = readList();
  for (const [name, { sha256: hash, size, source, licence }] of Object.entries(known)) {
    expect(refuse(name, bytes("any"), source, licence)).toBeNull();
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(size).toBeGreaterThan(0);
  }
  const open = Object.entries(known).filter(([name]) => !isPrivate(name));
  const files = new Set(open.map(([name, { sha256: hash }]) => CDN + keyOf(name, hash)));
  const shared = ["site/public/index.html", "index.html", "town.html", "hunter.html"];
  const card = `content="${CDN}${keyOf("site/share.jpg", known["site/share.jpg"].sha256)}"`;
  for (const path of shared)
    expect([path, readFileSync(path, "utf8").includes(card)]).toEqual([path, true]);
  const pages = ["README.md", "site/public/journey.js", ...shared];
  const links = pages
    .map((path) => readFileSync(path, "utf8"))
    .flatMap((text) => text.match(/https:\/\/cdn\.goliathfalls\.com[^\s"')]*/g) ?? []);
  expect(links.length).toBeGreaterThan(0);
  expect(links.filter((link) => !files.has(link))).toEqual([]);
});

interface Answer {
  statusCode?: number;
  headers: Record<string, { value: string }>;
}
const handler: (event: object) => Answer = new Function(
  `${readFileSync("cdn/access.js", "utf8")}\nreturn handler;`,
)();

test("the CDN answers our own pages and refuses code on other websites", () => {
  const ask = (eventType: string, origin?: string) =>
    handler({
      context: { eventType },
      request: { headers: origin ? { origin: { value: origin } } : {} },
      response: { statusCode: 200, headers: {} },
    });
  for (const ours of [
    "https://goliathfalls.com",
    "https://play.goliathfalls.com",
    "http://localhost:5173",
    "https://game.localhost",
    "http://127.0.0.1:4173",
  ]) {
    expect(ask("viewer-request", ours).statusCode).toBeUndefined();
    const { headers } = ask("viewer-response", ours);
    expect(headers["access-control-allow-origin"]).toEqual({ value: ours });
    expect(headers["timing-allow-origin"]).toEqual({ value: ours });
  }
  for (const other of [
    "https://example.com",
    "http://goliathfalls.com",
    "https://goliathfalls.com.example.com",
    "https://xgoliathfalls.com",
    "https://localhost.example.com",
    "null",
  ]) {
    expect(ask("viewer-request", other).statusCode).toBe(403);
    const { headers } = ask("viewer-response", other);
    expect(headers["access-control-allow-origin"]).toBeUndefined();
    expect(headers["timing-allow-origin"]).toBeUndefined();
  }
  expect(ask("viewer-request").statusCode).toBeUndefined();
  expect(ask("viewer-response").headers.vary).toEqual({ value: "origin" });
});
