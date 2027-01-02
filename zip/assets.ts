import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Plugin } from "vite";
import { type Assets, FOLDER } from "../cdn/files";

/**
 * A page opened from a folder may not read the files beside it, only load scripts. So each sound
 * pack becomes a script, which the game adds when it needs the pack: `?url` gives its address. All
 * pages share it.
 */
export const packScripts: Plugin = {
  name: "pack-scripts",
  enforce: "pre",
  load(id) {
    const path = /^(.+\.pack)\?url$/.exec(id)?.[1];
    if (!path) return null;
    const name = basename(path, ".pack");
    const fileName = `sound/${name}.js`;
    const text = readFileSync(path).toString("base64");
    this.emitFile({
      type: "asset",
      fileName,
      source: `goliathPack(${JSON.stringify(name)},"${text}");\n`,
    });
    return { code: `export default ${JSON.stringify(`./${fileName}`)}`, moduleType: "js" };
  },
};

/** Models and textures go into the script itself, whatever their size. The rest stays as it is. */
export const inlineLimit = (path: string) =>
  path.replaceAll("\\", "/").includes(`/${FOLDER}/game/`) ? true : undefined;

/** Files of the game that are on the list, but whose content is in none of the scripts. */
export function missing(list: Assets, scripts: readonly string[], folder = FOLDER) {
  return Object.keys(list).filter((name) => {
    if (!/^(game|sound)\//.test(name)) return false;
    const text = readFileSync(join(folder, name)).toString("base64");
    return !scripts.some((script) => script.includes(text));
  });
}
