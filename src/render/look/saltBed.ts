import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three";
import { random } from "../../sim/boxes";
import type { Floor } from "../../sim/inside";
import { LANDING } from "../../sim/salt";

/** A height field shared across every tile. Broad pressure ridges have no relation to the cuts. */
export function* saltRelief(floors: Floor[], detail: boolean) {
  const n = detail ? 512 : 256;
  const pixels = new Uint8Array(n * n * 4);
  const rand = random(733);
  const sites = Array.from({ length: 64 }, (_, i) => ({
    x: ((i % 8) + rand()) * 6 - 24,
    z: (Math.floor(i / 8) + rand()) * 6 - 24,
  }));
  const rocks = floors.filter((f) => f.top > LANDING.top);
  for (let j = 0; j < n; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 48,
        z = ((j + 0.5) / n - 0.5) * 48;
      const u = x + 0.34 * Math.sin(z * 1.35 + x * 0.6) + 0.08 * Math.sin(z * 5.7);
      const v = z + 0.41 * Math.sin(x * 0.91 + z * 0.55) + 0.095 * Math.cos(x * 4.6);
      let a = Infinity,
        b = Infinity;
      for (const s of sites) {
        const d = (s.x - u) ** 2 + (s.z - v) ** 2;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      const ridge = Math.exp(-(((Math.sqrt(b) - Math.sqrt(a)) * 2.4) ** 2));
      let drift = 0;
      for (const rock of rocks) {
        const d = Math.hypot(
          Math.max(0, Math.abs(x - rock.x) - rock.hx),
          Math.max(0, Math.abs(z - 116 - rock.z) - rock.hz),
        );
        drift = Math.max(drift, Math.exp(-d * d * 0.83));
      }
      const k = 4 * (j * n + i);
      pixels[k] = ridge * 255;
      pixels[k + 1] = drift * 255;
      pixels[k + 2] = rand() * 255;
      pixels[k + 3] = 255;
    }
  }
  return pixels;
}

export function saltBed(pixels: Uint8Array<ArrayBuffer>) {
  const n = Math.sqrt(pixels.length / 4);
  const map = new DataTexture(pixels, n, n);
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
