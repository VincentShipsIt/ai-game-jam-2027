import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { type Assets, sha256 } from "../cdn/files";
import { inlineLimit, missing, packScripts } from "../zip/assets";

// Larger than what Vite writes into a script by itself.
const model = Buffer.alloc(9000, "giant");
const pack = Buffer.alloc(9000, "roar");
const entry = (data: Buffer) => ({
  sha256: sha256(data),
  size: data.length,
  source: "a test",
  licence: "MIT",
});
const list: Assets = {
  "game/giant.glb": entry(model),
  "sound/core.pack": entry(pack),
  "site/picture.png": entry(pack),
};
let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "goliath-falls-"));
  for (const folder of ["assets/game", "assets/sound"])
    mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, "assets/game/giant.glb"), model);
  writeFileSync(join(root, "assets/sound/core.pack"), pack);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function scriptsOf(code: string) {
  writeFileSync(join(root, "main.js"), code);
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [packScripts],
    build: {
      assetsInlineLimit: inlineLimit,
      rollupOptions: {
        input: join(root, "main.js"),
        output: { format: "iife", entryFileNames: "main.js" },
      },
    },
  });
  return ["main.js", "sound/core.js"]
    .map((name) => join(root, "dist", name))
    .filter((path) => existsSync(path))
    .map((path) => readFileSync(path, "utf8"));
}
const MODEL = 'import giant from "./assets/game/giant.glb?url"; window.giant = giant;';
const PACKS =
  'window.packs = import.meta.glob("./assets/sound/*.pack", { query: "?url", import: "default", eager: true });';

test("the ZIP holds models in the page's script and each sound pack in its own", async () => {
  const [main, sound] = await scriptsOf(`${MODEL}${PACKS}`);
  expect(main).toContain(`data:model/gltf-binary;base64,${model.toString("base64")}`);
  expect(main).toContain("./sound/core.js");
  expect(main).not.toContain(pack.toString("base64"));
  expect(sound).toBe(`goliathPack("core","${pack.toString("base64")}");\n`);
  expect(missing(list, [main, sound], join(root, "assets"))).toEqual([]);
});

test("a listed file that no page imports is missed, and pictures of the website are not", async () => {
  const scripts = await scriptsOf(MODEL);
  expect(missing(list, scripts, join(root, "assets"))).toEqual(["sound/core.pack"]);
  expect(missing(list, [], join(root, "assets"))).toEqual(["game/giant.glb", "sound/core.pack"]);
});
