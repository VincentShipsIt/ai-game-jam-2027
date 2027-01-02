# Credits

Made by Vincent for Asmongold's AI Game Jam 2027. All work on this game started on January 1, 2027.

## AI tools

| Tool                                     | Used for                                                          |
| ---------------------------------------- | ----------------------------------------------------------------- |
| Claude (Opus 5.6)                        | Design, code, sound code, tests, documentation                    |
| GPT-6.3 Astra and Codex image generation | Concept art listed in `assets.json`                               |
| GPT-6.3 Astra in Codex                   | Concept trailer: storyboard, recording, editing and sound effects |
| Grok                                     | Research on the jam and other entries, with ideas for the trailer |
| Gemini 4 Neon                            | Story lines in the menu, the hunts and the town                   |

GPT-6.3 Astra in Codex also wrote the procedural giant and hunter models, armour damage, waterfalls, company figures and character animation. It also built the climbable coastal slopes, storm lighting, HDR rendering, rain, tidal reflections, spray, interior landscapes, shell defenders, guardian, buds and beating heart.

## Reused, general-purpose

| Library                                  | Used for                                   | Licence     |
| ---------------------------------------- | ------------------------------------------ | ----------- |
| Three.js                                 | 3D drawing and vector maths                | MIT         |
| Vite, TypeScript, Bun, Biome, Playwright | Building and testing. Not part of the game | Open source |

No level, character, menu or game rule comes from an earlier game.

## Website

GPT-6.3 Astra in Codex built the website and recorded the game footage. The website hosts three Latin web fonts from Fontsource under the SIL Open Font License 1.1.

- [Marcellus](https://fontsource.org/fonts/marcellus), regular · [licence](site/public/fonts/marcellus-OFL.txt)
- [EB Garamond](https://fontsource.org/fonts/eb-garamond), italic · [licence](site/public/fonts/eb-garamond-OFL.txt)
- [Barlow](https://fontsource.org/fonts/barlow), semibold · [licence](site/public/fonts/barlow-OFL.txt)

## Shore library study

Kay Lousberg's [KayKit Dungeon Remastered 1.0](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) supplies twelve prop and architecture meshes under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The study reuses their geometry substantially. GPT-6.3 Astra in Codex wrote the Blender conversion, palette, new arrangement and Three.js study. Blender and its glTF exporter are build tools only. Individual changes and hashes are in `assets.json`. No level or demo scene was imported. These assets are absent from the playable build.
