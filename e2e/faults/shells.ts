/** Splits a mesh into shells, and sews together loose faces that close one body between them. */

export interface Shells {
  /** The shell of each triangle. */
  of: Int32Array;
  /** 1 where a triangle has to be turned to agree with the faces it was sewn to. */
  flip: Uint8Array;
  /** Per shell: true when no edge is open. */
  closed: boolean[];
}

function finder(n: number) {
  const up = new Int32Array(n).map((_, i) => i);
  const find = (i: number) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  return { find, join: (a: number, b: number) => (up[find(b)] = find(a)) };
}

function number(roots: ArrayLike<number>) {
  const ids = new Map<number, number>();
  const out = new Int32Array(roots.length);
  for (let t = 0; t < roots.length; t++) {
    let id = ids.get(roots[t]);
    if (id === undefined) {
      id = ids.size;
      ids.set(roots[t], id);
    }
    out[t] = id;
  }
  return out;
}

function byIndex(verts: number, index: ArrayLike<number>) {
  const f = finder(verts);
  for (let i = 0; i < index.length; i += 3) {
    f.join(index[i], index[i + 1]);
    f.join(index[i], index[i + 2]);
  }
  return number(Array.from({ length: index.length / 3 }, (_, t) => f.find(index[t * 3])));
}

/**
 * Sculpted grids that lost their index still come quad by quad, one grid after another. Two grids
 * that touch along an edge stay two shells that way.
 */
function byRun(weld: Int32Array) {
  const tris = weld.length / 3;
  const same = (i: number, j: number) => weld[i] === weld[j];
  if (tris % 2) return null;
  for (let t = 0; t < tris; t += 2)
    if (!same(t * 3 + 2, t * 3 + 3) || !same(t * 3 + 1, t * 3 + 4)) return null;
  const out = new Int32Array(tris);
  let id = 0,
    row = 0,
    width = 0;
  for (let t = 2; t < tris; t += 2) {
    const a = t * 3;
    const along = same(a, (t - 2) * 3 + 1) && same(a + 2, (t - 1) * 3 + 2);
    const next = same(a, row * 3 + 2) && same(a + 1, (row + 1) * 3 + 2);
    const count = (t - row) / 2;
    if (along && (!width || count < width)) {
      // The same row goes on.
    } else if (next && (!width || count === width)) {
      width = count;
      row = t;
    } else {
      id++;
      row = t;
      width = 0;
    }
    out[t] = out[t + 1] = id;
  }
  return out;
}

interface Edge {
  shell: number;
  /** +1 when the triangle runs from the lower corner to the higher. */
  way: number;
  length: number;
}

export function shellsOf(pos: ArrayLike<number>, index: ArrayLike<number> | null): Shells {
  const verts = pos.length / 3;
  const seen = new Map<string, number>();
  const weld = new Int32Array(verts);
  for (let i = 0; i < verts; i++) {
    const key = `${Math.round(pos[i * 3] * 2000)},${Math.round(pos[i * 3 + 1] * 2000)},${Math.round(pos[i * 3 + 2] * 2000)}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = seen.size;
      seen.set(key, id);
    }
    weld[i] = id;
  }
  const corner = (i: number) => (index ? index[i] : i);
  const tris = (index ? index.length : verts) / 3;
  const of = index ? byIndex(verts, index) : (byRun(weld) ?? byIndex(seen.size, weld));
  let n = 0;
  for (let t = 0; t < tris; t++) n = Math.max(n, of[t] + 1);

  // Edges used once within their shell are open.
  const W = seen.size;
  const uses = new Map<number, Map<number, Edge & { uses: number }>>();
  for (let t = 0; t < tris; t++) {
    const s = of[t];
    let mine = uses.get(s);
    if (!mine) {
      mine = new Map();
      uses.set(s, mine);
    }
    for (let k = 0; k < 3; k++) {
      const i = corner(t * 3 + k),
        j = corner(t * 3 + ((k + 1) % 3));
      const a = weld[i],
        b = weld[j];
      if (a === b) continue;
      const key = a < b ? a * W + b : b * W + a;
      const e = mine.get(key);
      if (e) e.uses++;
      else
        mine.set(key, {
          shell: s,
          way: a < b ? 1 : -1,
          uses: 1,
          length: Math.hypot(
            pos[i * 3] - pos[j * 3],
            pos[i * 3 + 1] - pos[j * 3 + 1],
            pos[i * 3 + 2] - pos[j * 3 + 2],
          ),
        });
    }
  }
  const open = new Float64Array(n);
  const shared = new Map<number, Edge[]>();
  for (const [s, mine] of uses)
    for (const [key, e] of mine) {
      if (e.uses !== 1) continue;
      open[s] += e.length;
      const list = shared.get(key);
      if (list) list.push(e);
      else shared.set(key, [e]);
    }

  // Sew faces along shared open edges. Where several bodies meet on one edge, faces made one
  // after another belong together.
  const links: { a: number; b: number; turn: number; length: number }[][] = Array.from(
    { length: n },
    () => [],
  );
  for (const list of shared.values()) {
    if (list.length < 2) continue;
    list.sort((p, q) => p.shell - q.shell);
    for (let i = 0; i + 1 < list.length; i += 2) {
      const p = list[i],
        q = list[i + 1];
      const link = { a: p.shell, b: q.shell, turn: p.way === q.way ? -1 : 1, length: p.length };
      links[p.shell].push(link);
      links[q.shell].push(link);
    }
  }
  const group = new Int32Array(n).map((_, i) => i);
  const side = new Int8Array(n);
  const closed = Array.from({ length: n }, (_, i) => open[i] === 0);
  for (let s = 0; s < n; s++) {
    if (side[s] || !links[s].length) continue;
    side[s] = 1;
    const all = [s];
    let total = 0,
      sewn = 0;
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      total += open[a];
      for (const l of links[a]) {
        const b = l.a === a ? l.b : l.a;
        sewn += l.length;
        if (side[b]) continue;
        side[b] = side[a] * l.turn;
        all.push(b);
      }
    }
    // Only what closes most of its edges is one body.
    if (sewn < total * 0.6) {
      for (const a of all) side[a] = 2;
      continue;
    }
    for (const a of all) {
      group[a] = s;
      closed[a] = sewn > total * 0.98;
    }
  }
  const flip = new Uint8Array(tris);
  const isClosed = new Map<number, boolean>();
  const joined = number(Array.from(of, (s) => group[s]));
  for (let t = 0; t < tris; t++) {
    if (side[of[t]] === -1) flip[t] = 1;
    isClosed.set(joined[t], closed[of[t]]);
  }
  return {
    of: joined,
    flip,
    closed: Array.from({ length: isClosed.size }, (_, i) => !!isClosed.get(i)),
  };
}

/**
 * A small mesh of loose faces whose edges do not match, such as a hut with an overhanging roof.
 * All its faces together, each turned away from the middle.
 */
export function gathered(pos: ArrayLike<number>, index: ArrayLike<number> | null): Shells {
  const tris = (index ? index.length : pos.length / 3) / 3;
  const at = (i: number, a: number) => pos[(index ? index[i] : i) * 3 + a];
  const mid = [0, 0, 0];
  for (let i = 0; i < tris * 3; i++) for (let a = 0; a < 3; a++) mid[a] += at(i, a) / (tris * 3);
  const flip = new Uint8Array(tris);
  for (let t = 0; t < tris; t++) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((a) => at(t * 3 + k, a)));
    const u = p[1].map((v, a) => v - p[0][a]),
      v = p[2].map((w, a) => w - p[0][a]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let out = 0;
    for (let a = 0; a < 3; a++) out += n[a] * ((p[0][a] + p[1][a] + p[2][a]) / 3 - mid[a]);
    if (out < 0) flip[t] = 1;
  }
  return { of: new Int32Array(tris), flip, closed: [false] };
}
