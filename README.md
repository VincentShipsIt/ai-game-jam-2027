# Goliath Falls

You hunt giants the size of mountains. You are too small to break one, so you hook its armour and let its own movement rip it off.

Work in progress for Asmongold's AI Game Jam, started on January 1, 2027.

![Concept art: tearing a plate off a giant](https://cdn.goliathfalls.com/concept/b/2-break.1b8f9b0ee8d027d0.png)

_Concept art, not a screenshot. The game still uses plain shapes._

## Play it from source

```sh
bun install
bun run dev
```

Move with W A S D and the mouse. Hold right mouse to hook, Space to dodge, Shift to hang on or walk quietly, left mouse to strike, Q to call the company. Controllers work too.

F8 saves the moves of the whole hunt as a small file. Open the game with `?replay` and choose that file to watch its last 20 seconds again. The format is described in `src/replay.ts`.

Between hunts you build your town. To keep it on a server and open it on your phone as well:

```sh
bun run online
```

`bun run zip` makes the download in `dist-zip/`: one ZIP that starts with a double click on `index.html`, without a server or internet. `bun run zip:play` also unpacks it and lets the computer play it to the end.

The website, goliathfalls.com, is the plain page in `site/`. Look at it with `bunx serve site/public`.

Pictures, models and sounds are not in this repository. `assets.json` lists them, and `bun run assets` fetches what the game needs into `assets/`. The sounds are private: without access to them, your build plays the sounds made by code.

- [Design](docs/design.md)
- [Helping out](CONTRIBUTING.md)
- [Credits and AI tools](CREDITS.md)
