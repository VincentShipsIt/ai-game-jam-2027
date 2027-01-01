import { Vector3 } from "three";
import type { Fighter } from "./sim/fighter";
import { GOODS, type Goods } from "./sim/goods";
import type { Hollow } from "./sim/hollow";
import { HEART, type Inside } from "./sim/inside";
import { goal, LANDS, type Round } from "./sim/round";
import { HEART_PAYS } from "./sim/town";
import { T } from "./sim/tuning";
import type { World } from "./sim/world";

/** A place the screen points at, also when it is behind you. */
export interface Mark {
  at: Vector3;
  label: string;
}
/** Where am I, what do I do now, and where is it. Every moment after the fall answers all three. */
export interface Step {
  where: string;
  goal: string;
  hint: string;
  marks: Mark[];
}

const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
const nearest = <E>(all: E[], at: (x: E) => Vector3, me: Fighter) =>
  all.sort((p, q) => at(p).distanceTo(me.pos) - at(q).distanceTo(me.pos))[0];
const above = (p: Vector3, y: number) => new Vector3(p.x, p.y + y, p.z);

/** Guards of this part that still have to go, also those who have not come out yet. */
const guards = (hall: Inside) =>
  hall.spirits.filter((s) => s.area === hall.area && (s.alive || s.mood === "asleep"));
function guardMark(hall: Inside, me: Fighter): Mark[] {
  const s = nearest(
    hall.spirits.filter((x) => x.alive && x.area === hall.area),
    (x) => x.pos,
    me,
  );
  return s ? [{ at: above(s.pos, 3), label: "Guard" }] : [];
}
/** On the way from the bud to the next part, where no guard waits yet. */
const isCrossing = (hall: Inside, me: Fighter) => {
  const bud = hall.buds.find((b) => b.area === hall.area);
  return !!bud?.open && me.pos.z < bud.box.pos.z + 3 && me.pos.y > -3;
};

/** From the wound to the heart. `land` is the giant you are in. */
export function insideStep(hall: Inside, me: Fighter, land: number): Step {
  const where = `Inside ${LANDS[land]}, part ${hall.area + 1} of 3`;
  const heart = { at: above(HEART, 4), label: "Heart" };
  if (hall.outcome === "take" || hall.outcome === "spare")
    return {
      where: `The heart of ${LANDS[land]}`,
      goal: hall.outcome === "take" ? "The heart is yours" : "You let it live",
      hint: "",
      marks: [],
    };
  if (hall.choosing) {
    const isThere = flat(me.pos, HEART) < T.inside.heart.reach;
    return {
      where: `The heart of ${LANDS[land]}`,
      goal: isThere ? "Take the heart, or spare it?" : "The guardian gives up. Go to the heart",
      hint: "",
      marks: isThere ? [] : [heart],
    };
  }
  if (hall.area === 2) {
    const g = hall.guardian;
    const plates = g.plates.filter((p) => !p.broken);
    if (!plates.length)
      return {
        where,
        goal: "Strike the guardian until it gives up",
        hint: "Left mouse to strike",
        marks: [{ at: above(g.pos, 3), label: "Guardian" }],
      };
    const p = nearest(plates, (x) => x.box.pos, me);
    return {
      where,
      goal: `The guardian stands before the heart. Tear off its shoulder plates: ${plates.length} left`,
      hint:
        me.state === "tether"
          ? "Keep holding while it pulls. Left mouse tears harder"
          : "Aim at a shoulder plate and hold right mouse",
      marks: [{ at: p.box.pos.clone(), label: "Shoulder plate" }],
    };
  }
  const left = guards(hall).length;
  if (left)
    return {
      where,
      goal: `Beat the guards to open the way to the heart: ${left} left`,
      hint: "",
      marks: guardMark(hall, me),
    };
  if (isCrossing(hall, me))
    return {
      where,
      goal: "Go on toward the heart",
      hint: "W to move",
      marks: [{ at: above(hall.starts[hall.area + 1], 2), label: "This way" }],
    };
  const bud = hall.buds.find((b) => b.area === hall.area)!;
  return {
    where,
    goal: "The way is open. Hook the glowing bud",
    hint: me.hook
      ? ""
      : flat(bud.box.pos, me.pos) > me.rig.range - 14
        ? "Walk closer to it"
        : "Look at it and press right mouse",
    marks: [{ at: bud.box.pos.clone(), label: "Bud" }],
  };
}

/** Seconds before the sea arrives in which the screen stops asking for more. */
const HURRY = 20;

/** In the small dungeon: what is still to get on this level, and the two ways on. */
export function hollowStep(hall: Hollow, me: Fighter, land: number): Step {
  const where = `In the body of ${LANDS[land]}, level ${hall.area + 1} of ${hall.starts.length}`;
  const shaft = hall.shafts.find((s) => s.area === hall.area)!;
  const out = { at: above(shaft.at, 3), label: "Way out" };
  const isOut = !!hall.under(me);
  if (hall.dry <= 0)
    return {
      where,
      goal: "The sea is here. Get to the light and hold Shift",
      hint: "",
      marks: [out],
    };
  const left = guards(hall).length;
  const bud = hall.buds.find((b) => b.area === hall.area);
  const up = bud?.open ? [{ at: bud.box.pos.clone(), label: "Up" }] : [];
  if (hall.dry < HURRY && !isCrossing(hall, me))
    return {
      where,
      goal: `The sea is close. ${up.length ? "Go up, or leave" : "Leave"} through the light`,
      hint: isOut ? "" : "Stand in the light and hold Shift. If the sea gets you, half is lost",
      marks: [out, ...up],
    };
  if (left)
    return {
      where,
      goal: `Beat the guards, then take what shines: ${left} left`,
      hint: "",
      marks: guardMark(hall, me),
    };
  const rest = hall.deposits.filter((d) => d.health > 0 && d.area === hall.area);
  if (rest.length) {
    const d = nearest(rest, (x) => x.box.pos, me);
    return {
      where,
      goal: `Break loose what shines: ${rest.length} left`,
      hint: d.high
        ? "This one is high up. Look at it and press right mouse"
        : "Left mouse to strike",
      marks: [{ at: d.box.pos.clone(), label: d.good }],
    };
  }
  if (!bud)
    return { where, goal: "You have it all. Leave through the light", hint: "", marks: [out] };
  if (isCrossing(hall, me))
    return {
      where,
      goal: "Go on to the next level",
      hint: "W to move",
      marks: [{ at: above(hall.starts[hall.area + 1], 2), label: "This way" }],
    };
  return {
    where,
    goal: "Go up for more, or leave with what you have",
    hint: isOut ? "" : "Up: hook the bud. Out: stand in the light and hold Shift",
    marks: [...up, out],
  };
}

/** As many goods as are worth a walk to the portal. */
const LOAD = 60;
/** How much of a stock the portal would take. */
const worth = (round: Round, goods: Goods) =>
  GOODS.reduce((n, g) => n + Math.min(Math.floor(goods[g]), goal(round)[g] - round.given[g]), 0);

/** What the portal to the next land still needs beyond your stock, such as "120 timber and 400 stone". */
export function missing(round: Round, goods: Goods = { timber: 0, stone: 0, bronze: 0 }) {
  const whole = goal(round);
  const parts = GOODS.map((g) => [Math.ceil(whole[g] - round.given[g] - goods[g]), g] as const)
    .filter(([n]) => n > 0)
    .map(([n, g]) => `${n} ${g}`);
  return parts.join(", ").replace(/, ([^,]*)$/, " and $1");
}

/** On the shore beside the fallen giant. Without a town there is no portal to fill. */
export function shoreStep(
  world: World,
  me: Fighter,
  spared: boolean,
  round: Round,
  goods: Goods,
): Step {
  const name = LANDS[world.map];
  const where = `On the shore. ${name} ${spared ? "sleeps" : "is dead"}`;
  const portal = above(world.portal(new Vector3()), 5);
  if (world.portalOpen)
    return {
      where,
      goal:
        world.map === LANDS.length - 1
          ? "The portal is open. Walk through it"
          : "The portal to the next land is open. Walk through it",
      hint: "",
      marks: [{ at: portal, label: "Portal" }],
    };
  const left = missing(round, goods);
  // The few goods your hands make meanwhile are not worth the walk. Near the portal they go in anyway.
  if (round.phase === "gather" && (!left || worth(round, goods) >= LOAD))
    return {
      where,
      goal: "Bring what you have to the portal. It leads to the next land",
      hint: "",
      marks: [{ at: portal, label: "Portal" }],
    };
  const needs = round.phase === "gather" ? left : "";
  return {
    where,
    goal: needs
      ? `The portal to the next land still needs ${needs}`
      : "Climb its back and go in where it glows",
    hint: me.onGiant
      ? "Climb to the light on its back and step in"
      : needs
        ? "Find it in the body: hook the rock with right mouse and climb to the light"
        : "Hook the rock with right mouse to get up",
    marks: [{ at: above(world.mouth(new Vector3()), 2), label: "Way in" }],
  };
}

/** What both choices at the heart mean, before you make one. */
export const choices = (land: number) => ({
  take: `Take it: the giant dies. You get ${HEART_PAYS.take} bronze`,
  spare: `Spare it: the giant lives. You get ${HEART_PAYS.spare} timber and ${HEART_PAYS.spare} stone${
    land < LANDS.length - 1 ? ", and it helps you in the last hunt" : ""
  }`,
});
