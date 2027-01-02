// Fills assets/ with the files that belong to this commit: bun run assets
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Assets,
  aws,
  bucketOf,
  CDN,
  FOLDER,
  filesIn,
  isPrivate,
  keyOf,
  readKnown,
  readList,
  sha256,
  write,
  writeKnown,
} from "./files";

/** No right to read the sounds. Everything else that goes wrong stops the build. */
export class NoAccess extends Error {}

async function fromCdn(key: string) {
  const answer = await fetch(new URL(key, CDN));
  if (!answer.ok) throw new Error(`${CDN}${key} answers ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

async function fromStore(key: string, name: string) {
  const folder = mkdtempSync(join(tmpdir(), "goliath-falls-"));
  const file = join(folder, "file");
  try {
    const { isDone, said } = aws("get-object", "--bucket", bucketOf(name), "--key", key, file);
    if (isDone) return new Uint8Array(readFileSync(file));
    if (/AccessDenied|credentials|ExpiredToken|InvalidAccessKeyId|config profile/.test(said))
      throw new NoAccess(said);
    throw new Error(`${name}: ${said}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export type Load = (key: string, name: string) => Promise<Uint8Array>;
const load: Load = (key, name) => (isPrivate(name) ? fromStore(key, name) : fromCdn(key));

export interface Order {
  groups: readonly string[];
  /** A build for players: without every sound, or with files nobody recorded, it fails. */
  isRelease: boolean;
  list: Assets;
  folder?: string;
  load?: Load;
}

export async function fill({ groups, isRelease, list, folder = FOLDER, load: get = load }: Order) {
  const names = Object.keys(list).filter((name) => groups.includes(name.split("/")[0]));
  const known = readKnown(folder);
  const silent: string[] = [];
  const wrong: string[] = [];
  let loaded = 0;
  const one = async (name: string) => {
    const { sha256: hash, size } = list[name];
    const path = join(folder, name);
    if (existsSync(path)) {
      const now = sha256(readFileSync(path));
      if (now === hash) {
        known[name] = hash;
        return;
      }
      if (now !== known[name])
        throw new Error(
          `${path} is not the file of this commit and was never uploaded. Upload it with "bun run assets:put", or move it away`,
        );
    }
    const data = await get(keyOf(name, hash), name);
    if (data.length !== size || sha256(data) !== hash)
      throw new Error(`${name} came with the wrong content`);
    write(path, data);
    known[name] = hash;
    loaded++;
  };
  const queue = [...names];
  const work = async () => {
    for (let name = queue.shift(); name; name = queue.shift())
      try {
        await one(name);
      } catch (error) {
        if (error instanceof NoAccess && !isRelease) silent.push(name);
        else wrong.push(error instanceof NoAccess ? `${name}: no access` : String(error));
      }
  };
  await Promise.all(Array.from({ length: 8 }, work));
  if (names.length) writeKnown(folder, known);
  if (isRelease)
    for (const name of filesIn(folder, groups))
      if (!list[name]) wrong.push(`${name} is in ${folder}/ but not in the list`);
  if (wrong.length) throw new Error(`The assets are not complete.\n${wrong.sort().join("\n")}`);
  return { files: names.length - silent.length, loaded, silent };
}

if (import.meta.main) {
  const words = process.argv.slice(2);
  const groups = words.filter((word) => word !== "--release");
  for (const group of groups)
    if (!["game", "sound", "site", "concept", "library"].includes(group))
      throw new Error(`There is no group "${group}"`);
  try {
    const { files, loaded, silent } = await fill({
      groups: groups.length ? groups : ["game", "sound"],
      isRelease: words.includes("--release"),
      list: readList(),
    });
    process.stdout.write(`assets: ${files} files ready, ${loaded} of them new\n`);
    if (silent.length)
      process.stdout.write(
        `assets: no access to ${silent.length} sound files. This build plays the sounds made by code.\n`,
      );
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exit(1);
  }
}
