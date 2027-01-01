import { expect, type Page, test } from "@playwright/test";
import { TOWNS } from "../playwright.config";

const online = `http://localhost:${TOWNS}`;
const slow = { timeout: 60_000 };
const t0 = Date.now();
const at = () => `${((Date.now() - t0) / 1000).toFixed(1)} ${new Date().toISOString().slice(14, 23)}`;
const log = (...x: unknown[]) => console.log("DIAG", at(), ...x);
const listen = (p: Page, who: string) => {
  p.on("request", (r) => r.url().includes("/api/shore") && log(who, "asks shore"));
  p.on("response", async (r) => {
    if (r.url().includes("/api/shore")) log(who, "shore", r.status(), (await r.text().catch(String)).slice(0, 60));
  });
  p.on("requestfailed", (r) => r.url().includes("/api/") && log(who, "FAILED", r.url().split("/api/")[1], r.failure()?.errorText));
};
test("diagnose the town list", async ({ page, browser }) => {
  test.setTimeout(240_000);
  listen(page, "pc");
  await page.goto(`${online}/`);
  await expect(page).toHaveURL(/hunter\.html/, slow);
  await page.getByLabel("Name").fill("Ren");
  await page.getByRole("button", { name: "Join the company" }).click();
  await expect(page).toHaveURL(/index\.html/, slow);
  const key = await page.evaluate(() => localStorage.getItem("town-key"));
  await page.getByRole("button", { name: "Start the hunt" }).click();
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  listen(phone, "phone");
  await phone.goto(`${online}/town.html#town=${key}`);
  await expect(phone.locator("#title")).toHaveText("Ren's town", slow);
  await phone.evaluate(() => {
    const w = window as unknown as { beats: number[] };
    w.beats = [];
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      w.beats.push(Math.round(now - last));
      last = now;
    }, 250);
  });
  await phone.getByRole("button", { name: "Quarry: Build" }).click();
  log("ordered");
  // The same server asked from outside the browser. Shows which side is stuck.
  let probing = true;
  const probe = (async () => {
    while (probing) {
      const a = Date.now();
      const r = await fetch(`${online}/api/health`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.status, String);
      if (Date.now() - a > 500 || r !== 200) log("OUTSIDE health", Date.now() - a, "ms", r);
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
  const from = Date.now();
  let seen = "";
  while (Date.now() - from < 110_000 && !seen) {
    const s = await phone.evaluate(() => {
      const w = window as unknown as { beats: number[] };
      const b = w.beats.splice(0);
      return { list: document.querySelector("#towns")!.textContent, hidden: document.hidden, worst: Math.max(0, ...b), n: b.length,
        level: document.querySelector("#buildings article:nth-child(2) .level")?.getAttribute("aria-label") };
    });
    const pc = await page.evaluate(() => [document.hidden]).catch(String);
    seen = s.list ?? "";
    log(JSON.stringify(s), "pc hidden", pc);
    await new Promise((r) => setTimeout(r, 4000));
  }
  probing = false;
  await probe;
  log("RESULT", seen ? "listed" : "NEVER", "after order", ((Date.now() - from) / 1000).toFixed(0));
  await phone.context().close();
});
