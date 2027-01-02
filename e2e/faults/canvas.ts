/**
 * The looks paint their textures on a canvas. Without a browser there is none, so this stands in
 * for it. Geometry never depends on the pixels.
 */
function nothing(): unknown {
  const store = new Map<PropertyKey, unknown>();
  const call = () => proxy;
  const proxy: unknown = new Proxy(call, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      if (store.has(key)) return store.get(key);
      if (key === "getImageData" || key === "createImageData")
        return (...n: number[]) => {
          const [w, h] = n.length > 2 ? [n[2], n[3]] : [n[0], n[1]];
          return { width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) };
        };
      if (key === "measureText") return () => ({ width: 0 });
      return proxy;
    },
    set(_, key, value) {
      store.set(key, value);
      return true;
    },
    apply: () => proxy,
  });
  return proxy;
}

export function standIn() {
  if (typeof document !== "undefined") return;
  const context = nothing();
  const make = () => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => context,
    addEventListener() {},
  });
  Object.assign(globalThis, {
    Path2D: function Path2D() {
      return context;
    },
    document: { createElement: make, createElementNS: make },
  });
}
standIn();
