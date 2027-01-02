const QUIET = 10;
const PATIENCE = 5000;
/** After a wait in vain, the next repeats wait less. */
const SHORT = 1000;
const OVERALL = 45_000;
/** The reading lags behind, and at first still shows our own frames. */
const LAG = 300;

/** How busy the graphics card is, in percent, or null where this cannot be read. */
export function cardLoad(): number | null {
  if (process.platform !== "darwin") return null;
  const out = Bun.spawnSync(["ioreg", "-r", "-d", "1", "-c", "IOAccelerator"]).stdout.toString();
  const loads = [...out.matchAll(/"Device Utilization %"=(\d+)/g)].map((m) => Number(m[1]));
  return loads.length ? Math.max(...loads) : null;
}

export class Quiet {
  waited = 0;
  private vain = false;

  /** Waits a limited time for a quiet card. True when it stayed busy. */
  async wait() {
    if (process.platform !== "darwin") return false;
    const from = performance.now();
    const limit = Math.min(this.vain ? SHORT : PATIENCE, Math.max(0, OVERALL - this.waited));
    let load = cardLoad();
    if (load !== null && load >= QUIET && limit > 0) {
      await Bun.sleep(LAG);
      load = cardLoad();
    }
    while (load !== null && load >= QUIET && performance.now() - from < limit) {
      await Bun.sleep(250);
      load = cardLoad();
    }
    this.waited += performance.now() - from;
    this.vain = load !== null && load >= QUIET;
    return this.vain;
  }
}
