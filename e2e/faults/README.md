# Fault detector

Finds where the hunter, the camera or the cable go inside the giant as it is drawn. It runs in Bun without a browser.

```sh
bun run faults [--map 0,1] [--seeds 2] [--minutes 3] [--players bot,bot2,swing,wild] [--fps 30,60,144,300]
bun run faults --standard            # fixed seeds, players, minutes and limits, for before and after
bun run faults --boxes [--map 0]     # how far the drawn surface lies from each box
bun run faults --company [--map 0]   # how often the hunters of the company are inside
bun run faults --replay file.json [--film folder] [--worst 5] [--at 1234,5678]
bun run faults --look path/to/look.ts [--map 0]
bun run faults:guard [--strict] [--write]
```

Other options: `--out folder` (default `test-results/faults`), `--meshes` lists every mesh used or left out, `--workers n`, `--engine bun|chromium`.

## What is counted

| Kind   | Counts when                                                                                 |
| ------ | ------------------------------------------------------------------------------------------- |
| hunter | the capsule around the drawn hunter (radius 0.3 m) sinks 0.15 m or more into the drawn body |
| camera | the sphere of the near plane (0.3 m) around the lens sinks 0.05 m or more in                |
| rope   | the cable runs 0.1 m or more inside, leaving out the last metre at the hook                 |
| hover  | a clinging hunter has more than 1 m of air between body, hands, feet and the surface        |

`--company` looks at every computer hunter ten times a second, with the same capsule and limit, and gives the share of looks that found one inside. It plays two one-minute hunts per giant unless told otherwise.

A fault ends after 0.1 s without contact. Depth, part, speeds and what the hunter did describe its deepest step. `box` is the signed distance of that spot to the nearest box of the rules: positive means outside every box, so the drawn shape bulges out or armour is in the way; negative means the rules let the hunter in.

## How it works

- `drawn.ts` builds the real look in an empty scene and poses it every step. Lit, opaque meshes count. See-through, unlit and shader meshes are left out and listed. A look can set `userData.solid` on a mesh to decide itself.
- `shells.ts` and `solid.ts` split each mesh into connected shells and test each with the generalized winding number. Rigid meshes get a distance grid in their own space; bending meshes are refitted when needed. Loose sheets under 4 m² (grass, weed) are ignored.
- `body.ts` fits the capsule to the posed `HunterLook`.
- `doing.ts` names the movement. Unknown states and moves keep their own name.
- `players.ts` holds the computer players and the wild one.
- `standard.ts` holds the fixed settings. Add a new number instead of editing a pushed one.

## Replays

Replays are read and written with the game's own `src/replay.ts` (format 2). The camera follows the direction saved with each step. `?replay` in the game opens the files this tool writes, shortly before their worst fault.

Files named `replay-<map>-<player>-<seed>-<fps>.json` come from this tool. Any other file is taken as a hunt saved by a person with K and is checked in Chromium, because maths in Bun and Chromium drift apart. `bun e2e/faults/proof.ts <folder>` saves such a hunt in the game and compares its faults with the same hunt played directly.

Films need `ffmpeg` and a folder outside the repository.

## A giant that is not in the game

`--look` loads a module that exports a look class built like `new Look(scene, giant, onLand)` with `draw(dt, time)`, or a function `make(scene, giant)`. With an exported `frame()` returning `{ parts, plates? }` only the comparison with those boxes runs. Without it the look replaces the one of `--map` and is hunted too.

## Guard

`bun run faults:guard` plays 18 one-minute hunts and compares them with `limits.json`. It only fails with `--strict`.
