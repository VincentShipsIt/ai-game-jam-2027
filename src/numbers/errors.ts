import { ERROR } from "./format";
import { addressOf } from "./origin";

interface Thrown {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
}
interface Spot {
  file: string;
  line: string;
  column: string;
}

/** One line of a stack: "at f (url:1:2)" or "at url:1:2" in Chrome, "f@url:1:2" elsewhere. */
const CHROME = /^\s*at (?:.*\()?([a-z-]+:\/\/[^\s()]+?):(\d+):(\d+)\)?$/;
const OTHERS = /^[^@\s]*@([a-z-]+:\/\/\S+?):(\d+):(\d+)$/;

function spotIn(stack: string, message: string): Spot | null {
  // Chrome begins the stack with the message, which may hold anything.
  const from = message ? stack.indexOf(message) : -1;
  const isHeaded =
    from >= 0 && !stack.slice(0, from).includes("\n") && !/^\s*at |@/.test(stack.slice(0, from));
  const lines = (isHeaded ? stack.slice(from + message.length) : stack).split("\n");
  for (const line of lines) {
    const found = CHROME.exec(line) ?? OTHERS.exec(line);
    if (found) return { file: found[1], line: found[2], column: found[3] };
  }
  return null;
}

/** The name of one of our own scripts, or empty for anything else. `home` is the folder they lie in. */
function ownFile(address: string, home: string) {
  const url = addressOf(address);
  if (!url) return "";
  const { origin, pathname, protocol } = url;
  if (protocol !== "http:" && protocol !== "https:") return "";
  if (!`${origin}${pathname}`.startsWith(home) || !/\.m?[jt]s$/.test(pathname)) return "";
  return pathname.slice(pathname.lastIndexOf("/") + 1);
}

/**
 * Kind and place of an error in our own scripts, such as "TypeError index-Bx1.js:12:80". Empty for
 * errors from elsewhere. The message is never part of it.
 */
export function errorOf(
  thrown: unknown,
  home: string,
  at?: { filename: string; lineno: number; colno: number },
) {
  const e: Thrown = typeof thrown === "object" && thrown !== null ? thrown : {};
  const kind = typeof e.name === "string" && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : "Error";
  const spot =
    at?.filename && at.lineno > 0
      ? { file: at.filename, line: String(at.lineno), column: String(at.colno) }
      : typeof e.stack === "string"
        ? spotIn(e.stack, typeof e.message === "string" ? e.message : "")
        : null;
  if (!spot) return "";
  const file = ownFile(spot.file, home);
  const text = `${kind} ${file}:${spot.line}:${spot.column}`;
  return file && ERROR.test(text) ? text : "";
}
