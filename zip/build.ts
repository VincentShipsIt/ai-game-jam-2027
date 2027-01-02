// The ZIP for the jam, in dist-zip/: bun run zip
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { build, type Plugin } from "vite";
import { readList } from "../cdn/files";
import config from "../vite.config";
import { zip } from "./archive";
import { inlineLimit, missing, packScripts } from "./assets";

const OUT = "dist-zip";
const GAME = join(OUT, "goliath-falls");
const PAGES = ["index.html", "town.html", "hunter.html"];

/**
 * Browsers refuse script modules and "crossorigin" files on a page that was opened from a folder.
 * The ZIP must start with a double click, so its pages load plain scripts. It also drops the
 * address of the online version, which only matters when somebody shares a link to it.
 */
const fromFolder: Plugin = {
  name: "from-folder",
  enforce: "post",
  transformIndexHtml: {
    order: "post",
    handler: (html) =>
      html
        .replace(/<script type="module" crossorigin/g, "<script defer")
        .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"')
        .replace(/\s*<meta (?:property="og:|name="twitter:)[^>]*>/g, ""),
  },
};

// The online version sets this. The ZIP has no outside links.
delete process.env.VITE_WEBSITE;
rmSync(OUT, { recursive: true, force: true });
// A plain script cannot share parts with another page, so each page is built by itself.
for (const page of PAGES)
  await build({
    ...config,
    // Read above. Vite would add all pages of the file to the one built here.
    configFile: false,
    logLevel: "warn",
    plugins: [packScripts, fromFolder],
    build: {
      ...config.build,
      outDir: GAME,
      emptyOutDir: false,
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: inlineLimit,
      // Three.js is in each page, because nothing is shared.
      chunkSizeWarningLimit: 1500,
      rollupOptions: { input: page, output: { format: "iife" } },
    },
  });
writeFileSync(join(GAME, "HOW TO PLAY.txt"), readFileSync("zip/how-to-play.txt"));
const list = readList();
const hasSounds = Object.keys(list).some((name) => name.startsWith("sound/"));
writeFileSync(
  join(GAME, "LICENSES.txt"),
  [
    `Goliath Falls\n\n${readFileSync("LICENSE", "utf8")}`,
    ...(hasSounds ? [readFileSync("zip/sound-licence.txt", "utf8")] : []),
    `Three.js\n\n${readFileSync("node_modules/three/LICENSE", "utf8")}`,
  ].join("\n\n"),
);

const files = readdirSync(GAME, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name))
  .sort()
  .map((path) => ({
    name: relative(GAME, path).split(sep).join("/"),
    data: readFileSync(path),
  }));
for (const { name, data } of files)
  if (name.endsWith(".html") && /type="module"|crossorigin|https?:\/\//.test(data.toString()))
    throw new Error(`${name} would not start from a folder, or links to a website`);
const scripts = files.filter((f) => f.name.endsWith(".js")).map((f) => f.data.toString());
const lost = missing(list, scripts);
if (lost.length)
  throw new Error(`In assets.json, but not in the ZIP. Does a page import it?\n${lost.join("\n")}`);

// The date of the commit, so that the same version always gives the same ZIP.
const git = Bun.spawnSync(["git", "log", "-1", "--format=%cI"]);
const packed = zip(files, new Date(git.stdout.toString().trim()));
mkdirSync(OUT, { recursive: true });
const target = join(OUT, "goliath-falls.zip");
writeFileSync(target, packed);
const size = files.reduce((sum, f) => sum + f.data.length, 0);
const sha = new Bun.CryptoHasher("sha256").update(packed).digest("hex");
process.stdout.write(
  `${target}: ${files.length} files, ${packed.length} bytes, ${size} unpacked\nsha256 ${sha}\n`,
);
