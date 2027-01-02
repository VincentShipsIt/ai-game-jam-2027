// Uploads files from assets/ and writes them into assets.json:
// bun run assets:put --source "Who made it" --licence "What allows it" assets/game/breakpalm.glb
import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  aws,
  bucketOf,
  CDN,
  FOLDER,
  isPrivate,
  keyOf,
  LIST,
  readKnown,
  readList,
  refuse,
  sha256,
  typeOf,
  writeKnown,
} from "./files";

const { values, positionals } = parseArgs({
  options: { source: { type: "string" }, licence: { type: "string" } },
  allowPositionals: true,
});

function stop(why: string): never {
  process.stderr.write(`${why}\n`);
  process.exit(1);
}

const files = positionals.map((path) => {
  const name = relative(resolve(FOLDER), resolve(path)).split(sep).join("/");
  const data = new Uint8Array(readFileSync(path));
  return { path, name, data, why: refuse(name, data, values.source, values.licence) };
});
if (!files.length) stop("Name the files to upload");
const refused = files.filter((f) => f.why);
if (refused.length) stop(refused.map((f) => `${f.path} ${f.why}`).join("\n"));

const list = readList();
const known = readKnown(FOLDER);
const links = new Map<string, string>();
for (const { path, name, data } of files) {
  const hash = sha256(data);
  const key = keyOf(name, hash);
  const sum = Buffer.from(hash, "hex").toString("base64");
  const at = ["--bucket", bucketOf(name), "--key", key];
  const cache = isPrivate(name) ? "private" : "public, max-age=31536000, immutable";
  // The store compares the hash itself, and refuses a name that exists.
  const put = aws(
    "put-object",
    ...at,
    ...["--body", path, "--content-type", typeOf(name), "--cache-control", cache],
    ...["--checksum-algorithm", "SHA256", "--checksum-sha256", sum, "--if-none-match", "*"],
  );
  if (!put.isDone && !put.said.includes("PreconditionFailed")) stop(`${name}: ${put.said}`);
  if (!put.isDone) process.stdout.write(`${name} was there already\n`);
  if (!isPrivate(name)) {
    const answer = await fetch(CDN + key);
    if (!answer.ok || sha256(new Uint8Array(await answer.arrayBuffer())) !== hash)
      stop(`${CDN}${key} does not give the file back (${answer.status})`);
    process.stdout.write(`${CDN}${key}\n`);
  } else if (!aws("head-object", ...at).isDone) stop(`${name} is not in the private store`);
  if (list[name] && list[name].sha256 !== hash)
    links.set(CDN + keyOf(name, list[name].sha256), CDN + key);
  list[name] = {
    // Preserve the conversion record only for the exact bytes that were reviewed.
    ...(list[name]?.sha256 === hash ? list[name] : {}),
    sha256: hash,
    size: data.length,
    source: values.source!,
    licence: values.licence!,
  };
  known[name] = hash;
}
const sorted = Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(LIST, `${JSON.stringify(sorted, null, 2)}\n`);
writeKnown(FOLDER, known);

// Pages and texts that show an older version now show this one.
for (const [old, now] of links) {
  const found = Bun.spawnSync(["git", "grep", "-lF", old, "--", "."]).stdout.toString().trim();
  for (const path of found ? found.split("\n") : []) {
    writeFileSync(path, readFileSync(path, "utf8").replaceAll(old, now));
    process.stdout.write(`${path} now shows the new file\n`);
  }
}
