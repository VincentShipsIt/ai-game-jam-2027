# AI Game Jam 2027

Entry for Asmongold's AI Game Jam. Official rules: https://joinaigamejam.com/#/rules (re-read on January 1, 2027, just after the build window opened; the entry terms are still a draft, so re-read them before submitting).

## Start rule

No game design document, prompts, art, music, story, levels, code or prototype for this game before January 1, 2027 at 07:00 CET (12:00 AM Central). Broad ideas and general tools only.

## Entry rules

- Submit by January 28, 11:59 PM Central (January 29, 06:59 CET).
- New work only. Reuse general-purpose tools and libraries, and credit them.
- Windows or browser, free, at least 30 minutes of gameplay, with a clear beginning and ending.
- One standalone ZIP on a new itch.io page: at most 512 MiB packed, 2 GiB unpacked, 10,000 files, 512 MiB per file. No passwords, nested archives or links. No launcher that downloads the game.
- Online play needs a build that organizers can review from the ZIP, plus an explanation of the server.
- Trailer on YouTube or Vimeo: at least 60 seconds, with 30 seconds of unedited gameplay. No QR codes, download links or playtest requests.
- List every AI tool used, for code, art, writing and audio.
- Keep dated history as proof. Never backdate.
- Never post builds or store links in the jam Discord, or ask jam members to playtest.
- A free game hosted on Spawn (spawn.co) is accepted instead of the itch.io ZIP. Our plan is the itch.io ZIP.
- The ZIP must be the page's only upload, with stored or Deflate compression and at most 200x expansion per file and overall. Browser games include their playable export.
- No real person's name, likeness, voice or persona without written permission, Asmongold included.
- Every creator links Discord (account created before December 1, 2026) and Twitch. The submitter also links itch.io and puts the proof code in the game description.
- The first submission locks the team and the listing. The build can be updated until the deadline, then must stay unchanged.

## How it is judged

- Both public votes use trailers only: January 29-31 for the top 30, then a new vote after the live showcase on February 1. The trailer must sell the game alone.
- Judges' Choice: fun and gameplay 40%, originality and creativity 20%, execution and polish 15%, visual and audio presentation 15%, replayability 10%.
- Draft terms: we keep ownership and may publish anywhere. The jam gets a non-exclusive license to show the game and its footage. Nothing found in them forbids open source.

## Status

- January 1, 2027: the game and Direction B (The Drowned Shore) are approved. Design in `docs/design.md`, art in `concept/`. The name is Goliath Falls.
- Git history started on January 1, 2027. Never import or backdate.
- This folder becomes a public repository: no secrets, private project names, machine names or home paths in any file.

## Code

- Bun, Vite, TypeScript and Three.js. `bun run dev`, `bun run test`, `bun run e2e`, `bun run build`, `bun run format`.
- `src/sim` holds all rules, runs at a fixed 60 steps a second and never touches the page, so tests and a future server can run it. `src/render` only draws what the sim says.
- `src/sim/town.ts` holds the town's rules, shared by the pages (`town.html`, `hunter.html`), the hunt and the optional server (`server/town.ts`). Pages change the town only through `src/town/store.ts`.
- To check two copies at once on one computer, set `GAME_PORT` and `TOWN_PORT` for `bun run e2e`.
- `src/sim/tuning.ts` holds the numbers that decide how the fight feels.
- `CREDITS.md` lists every AI tool and every reused library. Update it with each addition.
