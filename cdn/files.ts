import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";

/** Filled by `bun run assets`. Git ignores it. */
export const FOLDER = "assets";
/** Says which files belong to this commit. */
export const LIST = "assets.json";
export const CDN = "https://cdn.goliathfalls.com/";
const OPEN = "goliathfalls-assets";
const PRIVATE = "goliathfalls-sounds";

export interface Asset {
  sha256: string;
  size: number;
  source: string;
  licence: string;
  file?: string;
  sourceSha256?: string;
  changes?: string;
  triangles?: number;
  sourceTriangles?: number;
}
export type Assets = Record<string, Asset>;

const TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".bin": "application/octet-stream",
  ".glb": "model/gltf-binary",
  ".hdr": "image/vnd.radiance",
  ".jpg": "image/jpeg",
  ".ktx2": "image/ktx2",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".webp": "image/webp",
};

/** Sounds may only be handed out as a part of the built game, so they never go on the CDN. */
export const isPrivate = (name: string) => name.startsWith("sound/");
export const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** The name at the CDN holds the content, so what is behind it never changes. */
export function keyOf(name: string, hash: string) {
  const end = extname(name);
  return `${name.slice(0, name.length - end.length)}.${hash.slice(0, 16)}${end}`;
}

export function readList(path = LIST): Assets {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function typeOf(name: string) {
  return isPrivate(name) ? "application/octet-stream" : TYPES[extname(name)];
}

/** Why a file may not be uploaded, or null. */
export function refuse(name: string, data: Uint8Array, source?: string, licence?: string) {
  if (!/^(game|site|concept|sound|library)(\/[a-z0-9][a-z0-9-]*)+\.[a-z0-9]+$/.test(name))
    return "must be in assets/game, assets/site, assets/concept, assets/library or assets/sound, in small letters, digits and hyphens";
  if (!source?.trim()) return "needs --source: who or what made it, and where it is from";
  if (!licence?.trim()) return "needs --licence: what allows us to use it";
  if (!data.length) return "is empty";
  if (isPrivate(name)) return null;
  const head = Buffer.from(data.subarray(0, 12)).toString("latin1");
  const isSound =
    /^(ID3|OggS|fLaC|FORM....AIF)|^RIFF....WAVE|^....ftypM4A/s.test(head) ||
    (data[0] === 0xff && (data[1] & 0xe0) === 0xe0);
  if (isSound) return "is a sound. Sounds go in assets/sound, which stays private";
  if (!typeOf(name)) return `is not one of ${Object.keys(TYPES).join(" ")}`;
  return null;
}

/** Everything in the folder that belongs to one of the groups. */
export function filesIn(folder: string, groups: readonly string[]) {
  return groups.flatMap((group) => {
    try {
      return readdirSync(join(folder, group), { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== ".DS_Store")
        .map((f) => relative(folder, join(f.parentPath, f.name)).split(sep).join("/"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  });
}

/** Writes in one go, so a stopped download never looks like a finished one. */
export function write(path: string, data: Uint8Array | string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, data);
  renameSync(`${path}.part`, path);
}

/** Calls the AWS command line with the login of this computer or of the GitHub job. */
export function aws(...args: string[]) {
  try {
    const run = Bun.spawnSync(["aws", "s3api", ...args, "--region", "us-east-1"]);
    return { isDone: run.exitCode === 0, said: run.stderr.toString().trim() };
  } catch {
    return { isDone: false, said: "Unable to locate credentials: the aws command is missing" };
  }
}
export const bucketOf = (name: string) => (isPrivate(name) ? PRIVATE : OPEN);

/** What was downloaded or uploaded here. Anything else in the folder is somebody's work. */
const KNOWN = ".known.json";
export function readKnown(folder: string): Record<string, string> {
  try {
    return JSON.parse(readFileSync(join(folder, KNOWN), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}
export function writeKnown(folder: string, known: Record<string, string>) {
  write(join(folder, KNOWN), `${JSON.stringify(known, null, 2)}\n`);
}
