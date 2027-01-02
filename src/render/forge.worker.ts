import { buffersOf, type Forged, forge, namesFor, type Place } from "./forge";
import { finish } from "./steps";

const say = (message: Forged, transfer: ArrayBuffer[] = []) => postMessage(message, { transfer });

/** Makes the shapes of a hall while the fight outside goes on. */
addEventListener("message", ({ data: place }: MessageEvent<Place>) => {
  for (const name of namesFor(place)) {
    const result = finish(forge(name, place));
    say({ name, result }, [...buffersOf(result)]);
  }
  say({ done: true });
});
