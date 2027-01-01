# Game design

Approved on January 1, 2027: the game, the look (Direction B, "The Drowned Shore") and large companies. The name is still open. "One World" is the working idea.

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

## Order of work

1. Outside fight with one giant, in plain shapes. Is it fun?
2. Inside the giant, its guardian, the heart and the choice.
3. Forge, second and third giant, ending.
4. Online company, once step 1 is fun. It needs a server, so its cost is decided first.
5. The final art replaces the plain shapes as each part proves itself.
