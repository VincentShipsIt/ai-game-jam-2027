import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readList, sha256 } from "../cdn/files";

test("the optional shore set has traceable sources and smaller distance meshes", () => {
  const list = readList();
  const names = Object.keys(list).filter((name) => name.startsWith("library/"));
  expect(names.filter((name) => !name.endsWith("-far.bin"))).toHaveLength(12);
  for (const name of names) {
    const item = list[name];
    expect(item.licence).toBe("CC0 1.0");
    expect(item.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(item.file).toMatch(/\.obj$/);
    expect(item.changes).toBeTruthy();
    expect(item.triangles).toBeGreaterThan(0);
    expect(item.triangles).toBeLessThan(item.sourceTriangles!);
    if (name.endsWith("-far.bin")) {
      const near = list[name.replace("-far.bin", ".bin")];
      expect(item.sourceSha256).toBe(near.sourceSha256);
      expect(item.triangles).toBeLessThan(near.triangles!);
    }
    const path = `assets/${name}`;
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    expect(sha256(bytes)).toBe(item.sha256);
    expect(bytes.length).toBe(item.size);
    const glb = gunzipSync(bytes);
    expect(glb.toString("ascii", 0, 4)).toBe("glTF");
    const doc = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
    expect(doc.buffers).toHaveLength(1);
    expect(doc.buffers[0].uri).toBeUndefined();
    expect(doc.images).toBeUndefined();
    expect(doc.meshes).toHaveLength(1);
    const [primitive] = doc.meshes[0].primitives;
    expect(primitive.attributes.COLOR_0).toBeDefined();
    expect(doc.accessors[primitive.indices].count / 3).toBe(item.triangles!);
  }
});
