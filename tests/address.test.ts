import { expect, test } from "bun:test";
import { Glob } from "bun";

test("the pages ask the server at the address their mark names, never at a fixed one", async () => {
  const fixed: string[] = [];
  for await (const path of new Glob("src/**/*.ts").scan("."))
    if (/["'`](\.{0,2}|https?:\/\/[^"'`$]*)\/api\b/.test(await Bun.file(path).text()))
      fixed.push(path);
  expect(fixed).toEqual([]);
});
