# Fault detector

`bun run faults [--map n] [--seeds n] [--minutes n] [--players bot,swing,wild] [--fps 60] [--out folder] [--meshes]`
plays hunts without a browser and compares hunter, camera and cable with the triangles of the drawn giant.

`bun run faults --replay file.json` plays a recorded hunt again.

`doing.ts` names what the hunter does. `LIMIT` in `detect.ts` holds the thresholds.

`bun run faults --boxes [--map n]` compares the drawn surface of each part with its box.

`bun run faults --standard` uses fixed seeds, players, minutes and limits from `standard.ts`.

`--look path/to/module.ts` takes another look class. See `custom.ts`.
