import { Database } from "bun:sqlite";
import { dirname, join } from "node:path";
import { PLAYERS } from "../src/numbers/format";
import type { Town } from "../src/sim/town";
import { isMachine } from "./numbers-check";
import { HOUR, MINUTE } from "./numbers-days";
import { Allowance } from "./numbers-limits";
import { Foreign } from "./numbers-store";

/** Who may vote. */
const EARNED = {
  breakpalm: (town: Town) => (town.fallen.breakpalm ?? 0) > 0,
  /** Also whoever lost it. */
  hunt: (town: Town) => town.hunts > 0,
};
type Who = keyof typeof EARNED;
const MISSING: Record<Who, string> = {
  breakpalm: "Bring down Breakpalm first",
  hunt: "Finish a hunt first",
};

export interface VoteSettings {
  /** Off until the Hall of Giants is released. */
  open: boolean;
  who: Who;
  round: number;
  /** The giants to choose from, by id. Nobody can vote while there are fewer than two. */
  giants: readonly string[];
  /** When voting ends, in milliseconds. The round is counted after that, with `close`. */
  ends?: number;
  /** Our own villages, by id. Their votes stay out of the totals. */
  ours: readonly number[];
}
const SETTINGS: VoteSettings = { open: false, who: "breakpalm", round: 1, giants: [], ours: [] };

interface VotesOptions extends Partial<VoteSettings> {
  /** A file path, or ":memory:". */
  data: string;
  /** The village this key opens. */
  villageOf: (key: string) => { id: number; town: Town } | undefined;
  /**
   * Whether this village has a confirmed hunt with which it earned its vote. Counting starts later:
   * until this is given, totals are provisional and no round can close.
   */
  proof?: (village: number, who: Who) => boolean;
  /** Whether every hunt that finished before this time has its answer. The round waits for them. */
  settled?: (before: number) => boolean;
  now?: () => number;
  headers?: Record<string, string>;
  /** New votes from one address in an hour. */
  most?: number;
}
type Proven = "unproven" | "proven" | "refused";
interface Vote {
  giant: string;
  state: Proven;
}
export interface Totals {
  round: number;
  /** When voting ends, if that is known. */
  ends: number | null;
  /** Counted for good. Between the end of voting and this, the totals may still change. */
  closed: boolean;
  /** True while a counted vote is not proven yet. */
  provisional: boolean;
  votes: Record<string, number>;
}

export const votesBeside = (towns: string) =>
  towns === ":memory:" ? towns : join(dirname(towns), "votes.sqlite");

// A round has a row in `rounds` once it is closed. From then on the file itself refuses changes.
const isClosed = (row: string) =>
  `WHEN EXISTS (SELECT 1 FROM rounds WHERE round = ${row}.round)
   BEGIN SELECT RAISE(ABORT, 'This round is closed'); END`;
const SCHEMA = `
CREATE TABLE votes (
  round INTEGER NOT NULL, village INTEGER NOT NULL, giant TEXT NOT NULL, time INTEGER NOT NULL,
  state TEXT NOT NULL, computer INTEGER NOT NULL, PRIMARY KEY (round, village)) WITHOUT ROWID;
CREATE TABLE rounds (round INTEGER PRIMARY KEY, time INTEGER NOT NULL, votes TEXT NOT NULL);
CREATE TRIGGER no_late_vote BEFORE INSERT ON votes ${isClosed("NEW")};
CREATE TRIGGER no_late_change BEFORE UPDATE ON votes ${isClosed("OLD")};
CREATE TRIGGER no_late_removal BEFORE DELETE ON votes ${isClosed("OLD")};
CREATE TRIGGER no_second_end BEFORE INSERT ON rounds ${isClosed("NEW")};
CREATE TRIGGER no_other_end BEFORE UPDATE ON rounds ${isClosed("OLD")};
CREATE TRIGGER no_reopening BEFORE DELETE ON rounds ${isClosed("OLD")};`;

function openStore(data: string) {
  const db = new Database(data, { create: true, strict: true });
  try {
    const tables = db
      .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name);
    if (tables.length && !(tables.includes("votes") && tables.includes("rounds")))
      throw new Foreign();
    db.run("PRAGMA journal_mode = WAL");
    if (!tables.length) db.transaction(() => db.run(SCHEMA))();
    return {
      db,
      vote: db.query<Vote, [number, number]>(
        "SELECT giant, state FROM votes WHERE round = ? AND village = ?",
      ),
      add: db.query("INSERT INTO votes VALUES (?, ?, ?, ?, 'unproven', ?)"),
      mark: db.query("UPDATE votes SET state = ? WHERE round = ? AND village = ?"),
      voters: db.query<{ village: number }, [number]>("SELECT village FROM votes WHERE round = ?"),
      count: db.query<{ giant: string; state: Proven; n: number }, [number, string]>(
        `SELECT giant, state, COUNT(*) AS n FROM votes WHERE round = ? AND computer = 0
          AND state <> 'refused' AND village NOT IN (SELECT value FROM json_each(?))
          GROUP BY giant, state`,
      ),
      end: db.query<{ votes: string }, [number]>("SELECT votes FROM rounds WHERE round = ?"),
      close: db.query("INSERT INTO rounds VALUES (?, ?, ?)"),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

/**
 * Counts which giant players want next, one vote for each village and round. Totals are public, and
 * only the village itself learns its own vote. Whatever breaks here stays here, so the towns go on.
 */
export function openVotes(options: VotesOptions) {
  const { data, villageOf, proof, settled, now = Date.now, headers = {}, most = 20 } = options;
  const { open, who, round, giants, ends, ours } = { ...SETTINGS, ...options };
  const isOn = open && giants.length > 1;
  const isOver = () => ends !== undefined && now() >= ends;
  const fresh = new Allowance(most, HOUR);
  const posts = new Allowance(30, MINUTE);
  let opened: ReturnType<typeof openStore> | undefined;
  let fault = "";

  const store = () => {
    opened ??= openStore(data);
    return opened;
  };
  const answer = (body: unknown, status = 200) => Response.json(body, { status, headers });
  const no = (error: string, status: number) => answer({ error }, status);

  function totals(): Totals {
    const about = { round, ends: ends ?? null };
    const end = store().end.get(round);
    if (end) return { ...about, closed: true, provisional: false, votes: JSON.parse(end.votes) };
    const votes = Object.fromEntries(giants.map((id) => [id, 0]));
    let provisional = !proof;
    for (const { giant, state, n } of store().count.all(round, JSON.stringify(ours))) {
      if (!Object.hasOwn(votes, giant)) continue;
      votes[giant] += n;
      if (state === "unproven") provisional = true;
    }
    return { ...about, closed: false, provisional, votes };
  }

  function check(village: number) {
    if (proof?.(village, who)) store().mark.run("proven", round, village);
  }

  /** What a village learns about itself. */
  function own({ id, town }: { id: number; town: Town }) {
    let vote = store().vote.get(round, id);
    if (vote?.state === "unproven" && !store().end.get(round)) {
      check(id);
      vote = store().vote.get(round, id);
    }
    return {
      mine: vote?.giant ?? null,
      may: !vote && !isOver() && !store().end.get(round) && EARNED[who](town),
      needsWin: !!proof && !proof(id, who),
    };
  }

  function vote(key: string, text: string, from: string, agent: string) {
    const village = villageOf(key);
    if (!village) return no("Unknown town", 401);
    let body: { giant?: unknown; player?: unknown } | null;
    try {
      body = JSON.parse(text);
    } catch {
      return no("Not JSON", 400);
    }
    const giant = giants.find((id) => id === body?.giant);
    const player = PLAYERS.find((kind) => kind === body?.player);
    if (!giant || !player) return no("Not a vote", 400);
    const { id, town } = village;
    const reply = (error?: string, status?: number) =>
      answer({ error, ...totals(), ...own(village) }, status);
    // The answer to the first try may have been lost on its way.
    const before = store().vote.get(round, id);
    if (before)
      return before.giant === giant ? reply() : reply("This village has already voted", 409);
    if (isOver() || store().end.get(round)) return reply("This round is closed", 409);
    if (!EARNED[who](town)) return reply(MISSING[who], 403);
    const t = now();
    if (!fresh.left(from, t)) return reply("Too many votes. Try again later", 429);
    store().add.run(round, id, giant, t, player === "computer" || isMachine(agent) ? 1 : 0);
    fresh.take(from, t);
    return reply();
  }

  /** GET reads the totals, and with a key also the village's own vote. POST votes. */
  async function take(request: Request, from: string) {
    if (!isOn || !["GET", "POST"].includes(request.method)) return no("Not found", 404);
    if (request.method === "POST" && !posts.take(from, now())) return no("Too many requests", 429);
    const key = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
    const text = request.method === "POST" ? await request.text().catch(() => "") : "";
    if (text.length > 200) return no("Too long", 413);
    try {
      let response: Response;
      if (request.method === "POST")
        response = vote(key, text, from, request.headers.get("user-agent") ?? "");
      else {
        const village = key ? villageOf(key) : undefined;
        response = answer({ ...totals(), ...(village && own(village)) });
      }
      fault = "";
      return response;
    } catch (error) {
      const { code, name } = error as { code?: string; name?: string };
      const words = error instanceof Foreign ? "their file holds something else" : (code ?? name);
      if (fault !== words) console.error(`Votes cannot be counted: ${words}`);
      fault = words ?? "";
      return no("Votes cannot be counted now", 503);
    }
  }

  /** Checks every vote once more, drops what is not proven, and ends the round for good. */
  function close() {
    if (!isOn) throw new Error("There is no vote");
    if (!proof) throw new Error("Counting starts later");
    if (ends === undefined || !isOver()) throw new Error("Voting has not ended");
    if (settled && !settled(ends)) throw new Error("Some hunts are still waiting");
    const s = store();
    s.db.transaction(() => {
      if (s.end.get(round)) throw new Error("This round is closed");
      for (const { village } of s.voters.all(round))
        s.mark.run(proof(village, who) ? "proven" : "refused", round, village);
      s.close.run(round, now(), JSON.stringify(totals().votes));
    })();
    return totals();
  }

  return {
    take,
    close,
    stop() {
      opened?.db.close();
      opened = undefined;
    },
  };
}
