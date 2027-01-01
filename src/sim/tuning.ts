/** Every number that decides how the fight feels. Metres, seconds, health out of 100. */
export const T = {
  step: 1 / 60,
  field: { giantStart: -640, playerStart: -430, town: 90, halfWidth: 190 },
  company: {
    size: 80,
    reserves: 120,
    respawn: 7,
    aiTear: 0.16,
    /** The company loosens a plate up to this share. A person has to finish it. */
    aiLimit: 0.55,
    maxAiHooksPerPlate: 5,
  },
  fighter: {
    run: 12,
    accel: 70,
    airAccel: 16,
    gravity: 24,
    dodgeSpeed: 25,
    dodgeTime: 0.42,
    dodgeSafe: 0.36,
    dodgeCooldown: 0.62,
    climbTop: 11,
    climbWall: 8.5,
    leap: 13,
    strikeTime: 0.42,
    strikeReach: 6,
    strikeTear: 5,
    regenDelay: 5,
    regen: 9,
    grip: 4,
    fallSafe: 44,
  },
  hook: {
    range: 68,
    speed: 190,
    zip: 52,
    assist: 0.11,
    hang: 9,
    braceOut: 6,
    braceDown: 5,
    braceForce: 16,
    tearPerMetre: 2.5,
    tearHanging: 2.2,
    /** The chest plate only gives way when the giant kneels or tries to shake you off. */
    chestStanding: 0.06,
    strain: 0.032,
    ease: 0.34,
    easeIn: 1.1,
    snapDamage: 12,
    /** Hauling: a short pull of your own. Better right after the giant pulls the cable tight. */
    haulTime: 0.5,
    haulTear: 4,
    haulStrain: 0.19,
    taut: 9,
    catchTime: 0.45,
    catchTear: 15,
    catchStrain: 0.1,
    /** Standing firm on one part while you pull at another: the giant tears itself. */
    tearAnchored: 2.3,
    strainAnchored: 0.3,
  },
  giant: {
    hip: 58,
    stance: 14,
    stride: 12.5,
    swing: 2.0,
    settle: 1.5,
    lift: 11,
    stepsBetweenAttacks: 2,
    kneel: 17,
    rest: 9,
    shakeWarn: 1.3,
    shake: 3.2,
    patienceOnBody: 4.5,
    blind: 6,
  },
  /** The second giant. It crawls by lifting one coil of its body after the other. */
  serpent: {
    /** Length of ground it gains with each coil, and how high the coil rises for it. */
    stride: 8,
    lift: 24,
    rise: 2.1,
    hold: 0.5,
    fall: 0.35,
    settle: 0.9,
    /** A broken coil only drags along. */
    drag: 1.7,
    liftsBetweenAttacks: 2,
    /** How far its head reaches from the front of its body. */
    reach: 66,
    /** Seconds its head stays stuck after a bite, and how much longer for each broken coil. */
    stuck: 1,
    stuckMore: 1.3,
    pullFree: 2.6,
    fallen: 8,
  },
  /** The third giant. It drags itself along on two arms. */
  hauler: {
    stride: 15,
    /** A hand reaches forward, then the body follows. */
    reach: 2,
    lift: 21,
    heave: 1.6,
    settle: 0.8,
    drag: 1.3,
    turnsBetweenAttacks: 3,
    /** The fist goes up, waits above you, comes down and lies there for a moment. */
    raise: 1.8,
    aim: 1.5,
    blow: 0.42,
    wait: 1.6,
    /** It crouches, rears up this high and drops. */
    warn: 1.5,
    rise: 2.2,
    rear: 21,
    fallen: 9,
    rest: 7,
  },
  plate: {
    leg: 150,
    shoulder: 130,
    chest: 260,
    guardian: 90,
    coil: 150,
    collar: 260,
    wrist: 170,
    cap: 280,
    gate: 300,
  },
  hit: {
    step: { radius: 11, damage: 55, ring: 24, ringDamage: 12 },
    stomp: { radius: 15, damage: 80, ring: 46, ringDamage: 28 },
    slam: { radius: 14, damage: 70, ring: 42, ringDamage: 26 },
    hammer: { radius: 17, damage: 85, ring: 50, ringDamage: 26 },
    coil: { radius: 15, damage: 60, ring: 36, ringDamage: 16 },
    sweep: { radius: 11, damage: 45 },
    ringSpeed: 30,
  },
  call: { time: 8, cooldown: 24 },
  inside: {
    /** Three strikes in a row. The last one is heavy and throws light defenders back. */
    strike: { reach: 4.6, width: 0.3, damage: [10, 10, 22], chain: 0.95, time: 0.34, throw: 17 },
    fall: 15,
    dancer: { health: 54, speed: 7, near: 6.5, windup: 0.8, damage: 15, dash: 23, recover: 1 },
    singer: { health: 30, speed: 5, near: 17, windup: 1.1, damage: 12, shot: 15, recover: 2 },
    /** How many defenders may attack at the same moment. */
    attackers: 2,
    stagger: 1.4,
    guardian: {
      health: 330,
      speed: 6,
      near: 9,
      windup: 0.95,
      damage: 24,
      recover: 1.15,
      reach: 7.5,
      leap: 1.05,
      ring: 20,
      /** Share of a strike that gets through while it still wears its shoulder plates. */
      armour: 0.25,
      tearPerMetre: 2.1,
    },
    /** The giant tries to get up, and its whole inside leans over. */
    sway: { every: 15, warn: 1.6, time: 3.4, push: 17, lean: 0.24 },
    heart: { reach: 11, cuts: 3, spare: 2.6 },
  },
  /** The giant lying on the shore. */
  body: { out: 92, mouth: -6, reach: 4.5 },
  /** The portal to the next map: under an arm, where the falls meet the sea. */
  portal: { side: 49, front: 3.5, reach: 4 },
  /** The small dungeon in the body. The sea rises in it, so it cannot take long. */
  hollow: {
    tide: { start: -7, speed: 0.088, hurt: 16, deep: 0.5 },
    /** Seconds of holding still at a shaft of light before you are out. */
    leave: 1.5,
    /** What one deposit holds on the first level, and how much more on each next one. */
    goods: 4,
    deeper: 3,
    /** A deposit high on a wall is harder to reach and holds more. */
    high: 2,
    deposit: 40,
    hookDamage: 20,
    /** Share you keep when you fall. */
    saved: 0.5,
    /** Share of the bronze a spared giant lets you take. */
    spared: 0.75,
  },
} as const;
