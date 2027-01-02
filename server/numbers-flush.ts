import type { Database } from "bun:sqlite";
import { resolve } from "node:path";

const IDLE = 0;
const ASKED = 1;
const WORKING = 2;
const STOPPED = 3;
/** Writes between two rounds of the helper. */
const EVERY = 100;
const INLINE = 500;
/** Pages that may wait before the writer moves them itself, should the helper fall behind. */
export const MOST_WAITING = 3000;

// The helper's code is text, so that it travels inside the one file the server is shipped as.
const HELPER = `
const { Database } = require("bun:sqlite");
onmessage = ({ data: [file, shared] }) => {
  const state = new Int32Array(shared);
  if (Atomics.compareExchange(state, 0, ${ASKED}, ${WORKING}) !== ${ASKED}) return;
  try {
    const db = new Database(file);
    try {
      db.query("PRAGMA wal_checkpoint(PASSIVE)").get();
    } finally {
      db.close(true);
    }
  } catch {
    Atomics.store(state, 1, 1);
  }
  Atomics.store(state, 0, ${IDLE});
  Atomics.notify(state, 0);
};`;

/**
 * SQLite writes changes to a second file first and now and then moves them into the main one,
 * waiting for the disk meanwhile. A helper thread does that, so that no request has to wait.
 */
export class Flusher {
  private helper: Worker | undefined;
  private url = "";
  /** What the helper does, and whether it failed. */
  private readonly state = new Int32Array(new SharedArrayBuffer(8));
  private readonly file: string;
  private writes = 0;

  constructor(
    private readonly db: Database,
    data: string,
  ) {
    this.file = data === ":memory:" ? data : resolve(data);
    db.run(`PRAGMA wal_autocheckpoint = ${INLINE}`);
  }

  get busy() {
    const now = Atomics.load(this.state, 0);
    return now === ASKED || now === WORKING;
  }

  private start() {
    this.url = URL.createObjectURL(new Blob([HELPER], { type: "text/javascript" }));
    const helper = new Worker(this.url) as Worker & { unref?: () => void };
    helper.unref?.();
    helper.onerror = (e) => {
      e.preventDefault();
      Atomics.store(this.state, 0, IDLE);
      this.giveUp();
    };
    this.db.run(`PRAGMA wal_autocheckpoint = ${MOST_WAITING}`);
    return helper;
  }

  private giveUp() {
    this.stop();
    try {
      this.db.run(`PRAGMA wal_autocheckpoint = ${INLINE}`);
    } catch {
      // Closed in the meantime.
    }
  }

  wrote(count = 1) {
    this.writes += count;
    if (this.writes >= EVERY) this.flush();
  }

  flush() {
    if (!this.writes || this.file === ":memory:") return;
    if (Atomics.load(this.state, 1)) return this.giveUp();
    if (Atomics.compareExchange(this.state, 0, IDLE, ASKED) !== IDLE) return;
    this.writes = 0;
    try {
      this.helper ??= this.start();
      this.helper.postMessage([this.file, this.state.buffer]);
    } catch {
      this.giveUp();
    }
  }

  /** Returns once the helper has let go of the file. */
  stop() {
    for (;;) {
      const now = Atomics.load(this.state, 0);
      if (now === WORKING) Atomics.wait(this.state, 0, WORKING, 100);
      else if (Atomics.compareExchange(this.state, 0, now, STOPPED) === now) break;
    }
    this.helper?.terminate();
    this.helper = undefined;
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
