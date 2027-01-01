# Goliath Falls: game design

Approved on January 1, 2027: the game, the look (Direction B, "The Drowned Shore") and large companies. The name is Goliath Falls: the giant goes down, and waterfalls run off its shoulders.

## The game

You hunt mountain-sized giants in third person. You are far too small to break one, so you hook its armour, lock the cable and let its own movement rip the plate off. Then you climb, break in, fight to the heart, and take it or spare it.

- Three giants, 12 to 15 minutes each, with a real ending. About 40 minutes in total.
- What you break changes the fight and decides what you can forge.
- Take the heart: power now, one ally fewer later. Spare it: a harder next hunt, and the giant may return in the last battle.

## Rules of a hunt

1. The giant walks toward the town. If it arrives, the hunt is lost.
2. Its steps and blows send out rings on the ground. Dodge through a ring to avoid it.
3. Hook a plate and hold. The plate tears as the giant moves away from you. Between its movements you haul with your own strength, and a haul just as the cable pulls tight tears much more. Tension rises at the same time: move toward the plate to ease it, or the cable snaps.
4. Two plates gone from one leg: it falls to its knees and its hands become ramps.
5. On its body, it will try to shake you off. Brace, or hang from the cable.
6. Tear off the chest plate and go in.
7. Inside, the giant keeps trying to get up and the whole hall leans. Plant the lance to stand firm; whoever is off balance slides, defenders too.
8. Each stretch ends at a closed bud. It opens when its guards are gone, and the hook carries you on.
9. The guardian follows the rule of the giants: hold its shoulder plates and let its own movement tear them off. Then it can be beaten, and it kneels.
10. At the heart: three cuts take it, laying down the lance spares it.
11. When you fall, you carry on as another fighter of the company. The company is your shared pool of lives.

## One company, filled by people or by the computer

Every fighter is the same kind of object with a slot for whoever controls it: a person here, a person online, or the computer. Nobody waits for a full lobby.

- A person who joins takes over a computer fighter. When they leave, the computer takes it back.
- One battle is one instance with a fixed number of fighters. When the people slots are full, the next person opens another instance of the same hunt.
- Instances share the same world: giants that fall in one can appear on the horizon in the others.
- The number of people per instance is set by measurement, not by promise: 4 first, then 16, then as far as it stays smooth.
- The main version is always playable from start to finish. Unfinished work stays on its own branch.
- The game rules run without graphics (`src/sim`), so the same code can run on a server.
- The entry always works alone and offline.

## From map to map

Direction given on January 1, 2027. Built for one person and for people online, with the first two giants. The third giant and the ending are still open.

1. A giant walks toward the town. The big fight is an event for everyone: online, people hunt it together; alone, the computer fills the company.
2. It falls, and its body stays on the map. Take the heart and the body is dead. Spare it and the giant lies down alive and lets people in: the same dungeons and portal, less bronze, and it may help in the last battle.
3. The body holds small dungeons of a few minutes each, for one person or a small group. They give the goods that the town and the way onward need.
4. Everyone fills one shared goal. It grows with the number of people, so one person can fill it alone. Online, up to eight towns on the same map gather in one camp. Only people seen in the last ten minutes count, so nobody waits for someone who left, and what they gave stays.
5. Full, it opens a portal behind the falls. People have to find it.
6. The portal leads to another map with another, bigger giant.

The goal on the first map is 400 timber, 400 stone and 500 bronze, and grows by a quarter on each map. The best hunt pays 360 bronze, so the rest has to come out of the body: about two runs after taking the heart, or five after sparing it. The rules are in `src/sim/round.ts`.

Nothing comes back to life. The same steps work alone and online, and the entry must work offline, so the version for one person comes first: one full round with the first giant, then maps two and three.

## The town

Asked for on January 1, 2027: an online part where you gather and build in a web page, and the buildings then stand in the game.

- The loop: create your hunter, hunt, bring home what you tore off, build, and go into the next hunt stronger.
- Timber and stone come in by themselves, also while you are away. Bronze only comes from giants: 30 for each plate, and 150 more for a heart you take. Sparing it brings 250 timber and 250 stone instead. The small dungeons in its body bring some of each.
- Six buildings with five levels each. Sawmill, quarry and storehouse feed the town. The longhouse adds hunters to the reserve, the forge tears plates faster, and the bell tower lets you call the company sooner.
- Buildings stand on the shore that the giant walks toward. One finished during a hunt appears in it and helps at once.
- There is one hunter for now, with a name and four coat colours.
- `src/sim/town.ts` holds the rules. The browser, the tests and the server run the same file.

### Offline and online

- The entry keeps the town in the browser and needs no server.
- `bun run online` starts the same game with a small server (`server/town.ts`, one SQLite file). The town then opens on any device with its secret link, and other towns on the shore are listed.
- The browser only sends wishes. Goods, building times and rewards are worked out on the server, and a hunt that ended faster than it can be played pays nothing. It does not prove that a person played it.
- The server runs as one small container next to other services on a machine we already have, so it adds no cost. `deploy/town.sh` puts main there. Its data is one file on that machine, without a backup.

## Order of work

1. Outside fight with one giant, in plain shapes. Is it fun?
2. Inside the giant, its guardian, the heart and the choice.
3. One full round: the dead body, its small dungeons, the shared goal and the portal. Then maps two and three with their giants, and the ending.
4. Online company, once step 1 is fun. It needs a server, so its cost is decided first.
5. The final art replaces the plain shapes as each part proves itself.
