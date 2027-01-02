import { execSync } from "node:child_process";
import { chromium } from "@playwright/test";

const [out = ".", secs = "40"] = process.argv.slice(2);
const load = () =>
  Number(
    /"Device Utilization %"=(\d+)/.exec(String(execSync("ioreg -r -d 1 -c IOAccelerator")))?.[1] ??
      0,
  );
const browser = await chromium.launch({
  args: [
    "--use-angle=metal",
    "--ignore-gpu-blocklist",
    "--disable-gpu-vsync",
    "--disable-frame-rate-limit",
  ],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => console.log("error", e.message));
page.on("console", (m) => m.type() === "error" && console.log("error", m.text().slice(0, 600)));
await page.goto("http://localhost:4392/trial-flight.html");
await page.waitForFunction(() => "trial" in window, null, { timeout: 60000 });
await page.evaluate(() => {
  const { trial } = window as any,
    R = trial.view.renderer,
    gl = R.getContext(),
    ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const wait = () =>
    new Promise<void>((d) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => d();
      c.port2.postMessage(0);
    });
  R.info.autoReset = false;
  const batch = async (kind: string, n: number) => {
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    const own: number[] = [],
      all: number[] = [];
    for (let i = 0; i < n; i++) {
      R.info.reset();
      const t = performance.now();
      own.push(trial.draw(kind));
      all.push(performance.now() - t);
    }
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    gl.flush();
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await wait();
    const g = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / n;
    gl.deleteQuery(q);
    return {
      kind,
      gpu: g,
      own: own.reduce((a, b) => a + b) / n,
      most: Math.max(...own),
      cpu: all.reduce((a, b) => a + b) / n,
      calls: R.info.render.calls,
      tris: R.info.render.triangles,
    };
  };
  const px = new Uint8Array(4),
    settle = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      R.state.reset();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
  const wall = (kind: string, n: number) => {
    settle();
    const t = performance.now();
    for (let i = 0; i < n; i++) trial.draw(kind);
    settle();
    return (performance.now() - t) / n;
  };
  (window as any).round = async () => {
    const r: any[] = [];
    await batch("none", 10);
    for (const k of [...trial.kinds, "none"]
      .map((k) => [Math.random(), k])
      .sort((a: any, b: any) => a[0] - b[0])
      .map((x) => x[1] as string)) {
      trial.shown(k);
      await batch(k, 5);
      r.push({ ...(await batch(k, 10)), wall: wall(k, 25) });
    }
    return r;
  };
});
for (const k of ["bulk 200", "bulk 800", "single 200"]) {
  await page.evaluate((k) => {
    const { trial } = window as any;
    trial.shown(k);
    for (let i = 0; i < 5; i++) trial.draw(k);
  }, k);
  await page.screenshot({ path: `${out}/${k.replace(" ", "-")}.png` });
}
const got = new Map<string, any[]>();
const t0 = Date.now();
let quiet = 0,
  busy = 0;
while (Date.now() - t0 < +secs * 1000) {
  if (load() > 30) {
    busy++;
    await new Promise((d) => setTimeout(d, 250));
    continue;
  }
  for (const r of await page.evaluate(() => (window as any).round()))
    (got.get(r.kind) ?? got.set(r.kind, []).get(r.kind)!).push(r);
  quiet++;
  await new Promise((d) => setTimeout(d, 250));
}
console.log(
  `quiet rounds ${quiet}, busy ${busy}; lower quarter / median. own = processor time of the flyers`,
);
for (const [k, v] of got) {
  const q = (f: string) => {
    const s = v.map((x) => x[f]).sort((a, b) => a - b);
    return `${s[s.length >> 2].toFixed(2)}/${s[s.length >> 1].toFixed(2)}`;
  };
  console.log(
    `  ${k.padEnd(11)} timer ${q("gpu")}  clock ${q("wall")}  own ${q("own")} (worst frame ${q("most")})  all processor ${q("cpu")}  calls ${v[0].calls} triangles ${v[0].tris}`,
  );
}
await browser.close();
