# Fault detector

`bun run faults [--map n] [--seeds n] [--minutes n] [--players bot,swing,wild] [--fps 60] [--out folder] [--meshes]`
plays hunts without a browser and compares hunter, camera and cable with the triangles of the drawn giant.

`bun run faults --replay file.json` plays a recorded hunt again.

`doing.ts` names what the hunter does. `LIMIT` in `detect.ts` holds the thresholds.
