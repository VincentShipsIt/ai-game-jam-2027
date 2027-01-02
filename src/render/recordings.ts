import { Shelf } from "./samples";

/**
 * The one switch for the recorded sounds and the music. Off, the game makes its sounds in code.
 * `VITE_RECORDED_SOUND=on` in front of a build turns them on, if the packs lie in `assets/sound/`.
 */
const IS_ON = import.meta.env.VITE_RECORDED_SOUND === "on";

const PACKS: Record<string, string> = IS_ON
  ? import.meta.glob<string>("../../assets/sound/*.pack", {
      query: "?url",
      import: "default",
      eager: true,
    })
  : {};
const address = (name: string): string | undefined => PACKS[`../../assets/sound/${name}.pack`];

const NAMES = ["breakpalm", "keelpicker", "hushbill"];
/** What has to be there before the first blow, each with its share of the work, and what can follow. */
const needed = (map: number): [name: string, share: number][] => [
  ["core", 0.6],
  [NAMES[map], 0.15],
  ["town", 0.25],
];
const LATER = "music";

/** Do all recordings of this hunt belong to this build? */
export const hasRecordings = (map: number) =>
  [...needed(map).map(([name]) => name), LATER].every(address);
export const townPack = () => address("town");

/** Every recording that is ready to play. */
export const shelf = new Shelf();

type Report = (share: number) => void;
const reports = new Set<Report>();
let share = 0;
let loading: Promise<boolean> | undefined;

/**
 * For a loading screen: gets and prepares everything that can be heard in the first fight, and
 * reports how much of it is done, from 0 to 1. The music follows by itself. It may be called more
 * than once and never fails: `false` means that the game makes its sounds in code.
 */
export function loadSounds(map: number, report?: Report): Promise<boolean> {
  if (report) {
    reports.add(report);
    report(share);
  }
  loading ??= load(map).finally(() => {
    share = 1;
    for (const tell of reports) tell(1);
    reports.clear();
  });
  return loading;
}

async function load(map: number) {
  if (!hasRecordings(map)) return false;
  let done = 0;
  try {
    for (const [name, part] of needed(map)) {
      await shelf.load(name, address(name)!, (k) => {
        share = done + part * k;
        for (const tell of reports) tell(share);
      });
      done += part;
    }
  } catch {
    return false;
  }
  // Without it the fight still sounds, only without music.
  void shelf.load(LATER, address(LATER)!).catch(() => {});
  return true;
}
