import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build, createServer, type Plugin } from "vite";

// Read the arms team's unmerged modules without copying or editing game files.
const revision = process.env.ARMS_REVISION ?? "0d9b6492353f4b48aa4e9e4bafb40d0e7981f786";
const arms: Plugin = {
  name: "trial-arms",
  resolveId(id, from) {
    if (from?.startsWith("\0arms/")) {
      if (id === "../sculpt") return resolve("src/render/look/sculpt.ts");
      if (id === "./forge") return "\0arms/forge";
    }
    if (id.startsWith("arms/")) return `\0${id}`;
  },
  load(id) {
    if (id.startsWith("\0arms/"))
      return execFileSync("git", ["show", `${revision}:src/render/look/${id.slice(1)}.ts`], {
        encoding: "utf8",
      });
  },
  transform(code, id) {
    if (id.startsWith("\0arms/")) return new Bun.Transpiler({ loader: "ts" }).transformSync(code);
  },
};
const config = {
  assetsInclude: ["**/*.glb"],
  configFile: false as const,
  plugins: [arms],
  publicDir: false as const,
};
if (process.argv[2] === "--dev") {
  const server = await createServer(config);
  await server.listen();
  server.printUrls();
} else {
  const out = resolve(process.argv[2] ?? "trial/dist");
  const result = await build({
    ...config,
    build: {
      write: false,
      modulePreload: false,
      lib: { entry: "trial/hunter.ts", name: "HunterTrial", formats: ["iife"] },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!("output" in bundle) || bundle.output.length !== 1 || bundle.output[0].type !== "chunk")
    throw Error("Expected one script");
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, "hunter.js"), bundle.output[0].code);
  writeFileSync(
    resolve(out, "hunter.html"),
    readFileSync("trial/hunter.html", "utf8").replace(
      'type="module" src="./hunter.ts"',
      'defer src="./hunter.js"',
    ),
  );
}
