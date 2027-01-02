import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Source } from "./numbers";
import { MINUTE } from "./numbers-days";
import { Html, html } from "./numbers-html";
import type { Period } from "./numbers-keep";
import { Allowance } from "./numbers-limits";
import { STYLE } from "./numbers-style";
import { type Choice, RANGES, view } from "./numbers-view";

const COOKIE = "numbers";
const STAYS = 180 * 24 * 3600;
const TRIES = 10;

const sha = (text: string) => createHash("sha256").update(text).digest();
const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "content-security-policy": `default-src 'none'; style-src 'sha256-${sha(STYLE).toString("base64")}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
};

const STYLE_TAG = new Html(STYLE);

function sheet(body: Html, status = 200, refresh = false) {
  const page = html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">${refresh && html`<meta http-equiv="refresh" content="60">`}<title>Goliath Falls in numbers</title><style>${STYLE_TAG}</style></head><body>${body}</body></html>`;
  return new Response(page.text, { status, headers: HEADERS });
}

const gate = (problem = "", status = 200) =>
  sheet(
    html`<main class="gate"><h1>Goliath Falls</h1><p>These numbers are private.</p>
${problem && html`<p class="wrong" role="alert">${problem}</p>`}
<form method="post" action="/numbers">
<input type="text" name="username" value="owner" autocomplete="username" hidden>
<label>Key<input type="password" name="key" autocomplete="current-password" required autofocus></label>
<button>Open</button></form></main>`,
    status,
  );

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
function goHome(url: URL, value: string, age: number) {
  // Behind the gateway every request arrives as plain http, so only this computer goes without.
  const secure = url.protocol === "http:" && LOCAL.has(url.hostname) ? "" : "; Secure";
  return new Response(null, {
    status: 303,
    headers: {
      ...HEADERS,
      location: "/numbers",
      "set-cookie": `${COOKIE}=${value}; Path=/numbers; HttpOnly${secure}; SameSite=Strict; Max-Age=${age}`,
    },
  });
}

const cookieOf = (request: Request) =>
  (request.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1) ?? "";

function choose(query: URLSearchParams, versions: string[]): Choice {
  const known = (v: string | null) => (v && versions.includes(v) ? v : "");
  return {
    range: RANGES.find(([r]) => r === query.get("days"))?.[0] ?? "7",
    version: known(query.get("v")),
    versus: known(query.get("vs")),
    kind: query.get("who") === "computer" ? "computer" : "person",
  };
}

const missing = () => new Response("Not found", { status: 404 });

/** The private page. Without a proper hash of its key it does not exist. */
export function numbersPage(keyHash: string | undefined, source: Source) {
  if (!keyHash || !/^[0-9a-f]{64}$/.test(keyHash)) return async () => missing();
  const hash = Buffer.from(keyHash, "hex");
  // Made from the hash alone, so that the page opens also when the numbers file is broken.
  // A new key signs everybody out.
  const pass = createHmac("sha256", hash).update("numbers page").digest("base64url");
  const passHash = sha(pass);
  const tries = new Allowance(TRIES, MINUTE);
  let line: Promise<unknown> = Promise.resolve();

  async function enter(request: Request, url: URL, who: string) {
    if (!tries.take(who, source.now())) return gate("Too many tries. Please wait a minute.", 429);
    const form = new URLSearchParams(await request.text());
    if (timingSafeEqual(sha(form.get("key") ?? ""), hash)) return goHome(url, pass, STAYS);
    return gate("That key is not right. Please try again.", 403);
  }

  async function show(url: URL) {
    const versions = source.versions().sort().reverse().slice(0, 200);
    const choice = choose(url.searchParams, versions);
    const length = choice.range === "all" ? "all" : Number(choice.range);
    const sides: Period[] = [];
    for (const v of choice.versus ? [choice.version, choice.versus] : [choice.version]) {
      const side = await source.period(length, choice.kind, v);
      if (!side) {
        sides.length = 0;
        break;
      }
      sides.push(side);
    }
    const state = source.state();
    return sheet(
      view({ choice, versions, playing: source.playing(choice.kind), sides, state }),
      sides.length ? 200 : 503,
      true,
    );
  }

  return async (request: Request, who: string): Promise<Response> => {
    try {
      const url = new URL(request.url);
      const { method } = request;
      if (url.pathname === "/numbers/out" && method === "POST") return goHome(url, "", 0);
      if (url.pathname !== "/numbers" && url.pathname !== "/numbers/") return missing();
      if (method === "POST") return await enter(request, url, who);
      if (method !== "GET") return missing();
      if (!timingSafeEqual(sha(cookieOf(request)), passHash)) return gate();
      // One page at a time, so that many open tabs cannot pile up work.
      const next = line.then(() => show(url));
      line = next.catch(() => undefined);
      return await next;
    } catch {
      return sheet(
        html`<main class="gate"><h1>Goliath Falls</h1><p>This page could not be made. The game and the towns still work.</p></main>`,
        500,
      );
    }
  };
}
