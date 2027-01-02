# Hunter motion trial

Run `bun run dev` and open `/trial/hunter.html`. This page is outside the game's navigation and production build. Use the motion menu, time slider and camera switch to compare the same 24-second sequence. The last run pulls back to normal play size.

The left side calls the existing HunterLook. A trial-only adapter hides the lance and outline, places the equipment on the belt and gloves, and turns the airborne pose about the waist. The present strike fires three times and the grounded dodge crouches. The right side blends eight Quaternius clips on an original mesh. Its rope pose starts with Jump_Loop, its offhand cut augments Sword_Regular_Combo, and its overhead grip uses arm IK over TreeChopping_Loop. All timing lives in the presentation. No simulation input or rule is added.

## Reproduce

The GLB is ready to use. To rebuild with Blender 5.3, extract only the two [Standard GLBs](licences/README.md) outside the checkout. Run this from the repository root with the two source paths set in the environment.

```sh
blender -b -Y --python-exit-code 1 -P trial/forge.py -- "$UAL1_GLB" "$UAL2_GLB" trial/hunter.glb
```

The generator discards the original mannequin, builds and weights the new mesh, adds coat, curl and lamp joints, then copies only selected motion tracks. The old bone names are mapped to their equivalents on the second rig. The blades, reel and light use runtime geometry.

```sh
bunx tsc -p trial
bunx biome check trial
node trial/check.mjs
```

The check starts a local Vite server and runs Chromium with WebGL. It checks the weapon tips and grip spacing at 30 samples per second, then prints raw timings. Each case warms for 60 frames and runs 15 alternating batches of 40 frames, synchronized by one pixel readback per batch. Times are milliseconds per frame, excluding the environment, simulation and display wait. The current case uses the unmodified player and instanced company. The rigged stress case animates all 24 skeletons, with a point light only for the player. Load times use 11 uncached local requests in an already running page.

For recording, `?capture` pauses playback and exposes `window.draw(seconds)` to sample the canvas at fixed intervals.
