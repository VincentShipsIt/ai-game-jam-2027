# Player hunter rig

This standalone study is excluded from the public build. Run the following from the repository root with the `art/arms` branch fetched and the [local model](#rebuild-and-verify) available. The build reads the real weapon and winch modules at the revision pinned in [build.ts](build.ts) using Git. Set `ARMS_REVISION` to test another revision with the same interfaces. No files are copied into the game.

```sh
bun trial/build.ts
```

Open [the resulting page](dist/hunter.html) directly from a folder. Keep its one plain script alongside it. Vite embeds the GLB and the loader parses a byte array in memory. There is no model request, server or network dependency during playback. For development, `bun trial/build.ts --dev` serves the source page at `/trial/hunter.html`.

The menu, scrubber, distance, sky, rock and silhouette controls share one timeline. The left side uses the existing HunterLook with a trial adapter for the new equipment. It keeps the old strike and grounded dodge and uses the closest existing movement for each new action. The right side uses a single skinned body. Both sides use the game’s Storm dye and oilskin material. The base outfit has wool sleeves, leather boots and gloves. Both actors have the same thin exterior rim in addition to the ghost that reveals the body behind rock. The current benchmark uses the original lance with both outlines.

## Posing

[sequence.ts](sequence.ts) supplies demonstration inputs. [Rigged.draw](motion.ts) samples local tracks at normalized progress with an optional previous sample and blend weight. Progress 0.4 holds the heavy wind-up. Neither a timer callback nor clip completion advances an action. Root tracks are omitted. The stage supplies translation, speed, turn and an optional world anchor.

| Source                                      | Actions                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Quaternius Standard 1](licences/README.md) | Idle_Loop, Walk_Loop, Sprint_Loop, Jump_Start, Jump_Loop, Jump_Land, Roll, Hit_Chest |
| Quaternius Standard 2                       | Hit_Knockback                                                                        |
| Original travel and recovery                | Slide, Hang, Swing, Reel, Zip, Climb, Ceiling, Shake, Down                           |
| Original attacks                            | Quick, Heavy, Flight, Dive, Rising, Counter, Wrench, Sword, Lance                    |

The rope poses rotate about the waist. The legs, shoulders, head, hair and two joints per coat panel react to speed, turn and phase. A vertex pass resolves the skirt against leg capsules and the ground. The exported cloth retains its `_DYE` mask and uses the game’s cloth colour ranges. Both [skinned outline passes](outline.ts) use the body skeleton and the same skirt correction. The body and equipment mask their visible pixels in the stencil so neither pass washes out the clothes or winch.

The hand bones carry `grip-right` and `grip-left`. Weapon +Y follows the blade and +Z faces the edge. For both two-handed grips the wrist solver reads the weapon's actual `grip2` offset. The pelvis carries `belt` at the rear seam and `lamp` on a separate leather drop below and outboard of the left drum. The hinge swings outward as the belt pitches over. The deployed line begins at the moving winch `ring`. The stage's loose plate demonstrates the wrench without requiring a giant or a simulation.

## Rebuild and verify

The build reads `trial/assets/hunter.glb` from the ignored local asset folder. Keep models, textures and audio there. To create the model with Blender 5.3, extract only the two [Standard GLBs](licences/README.md) outside the checkout and set their paths in the environment. The generator discards the mannequin, builds the mesh and weights, transfers nine clips, then bakes original poses from [actions.py](actions.py) in the armature's exported axes.

```sh
mkdir -p trial/assets
blender -b -Y --python-exit-code 1 -P trial/forge.py -- "$UAL1_GLB" "$UAL2_GLB" trial/assets/hunter.glb
bunx tsc -p trial
bunx biome check trial
bun trial/build.ts
node trial/check.mjs
node trial/record.mjs "$OUTPUT_DIRECTORY"
```

The check opens a file URL offline in Playwright Chromium and Firefox, rejects fetch and XHR, exercises all four viewing conditions, checks blade framing, socket drift and direct seeking, and prints JSON. The frame benchmark warms 60 frames and alternates 15 batches of 40 frames per player with one pixel readback per batch. It excludes the stage, simulation and display wait. The startup samples include 11 in-memory decodes, parses and player builds. The recorder needs FFmpeg. It writes seven silhouettes and a silent 30 fps movie with close sky and eight-metre rock passes.
