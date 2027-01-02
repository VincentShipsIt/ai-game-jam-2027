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
    /** Fighters braver than this do not plant the lance in the wind. */
    brave: 0.93,
  },
  fighter: {
    run: 12,
    /** Walking without a sound. */
    quiet: 5,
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
    /** Seconds after a jump before you can touch stone again. */
    clear: 0.3,
  },
  /** Flying on the cable. Speeds in metres a second. */
  swing: {
    steer: 30,
    /** How hard the reel pulls until it runs at full speed. */
    winch: 110,
    /** Full speed of the reel: in with Space, out with Shift. It starts slow, so a tap is a step. */
    reel: 40,
    pay: 22,
    step: 7,
    hold: 0.9,
    wind: 70,
    /** The first moment of steering at low speed is a small move. Held on, it becomes a swing. */
    nudge: 14,
    stroll: 5,
    press: 0.65,
    build: 0.6,
    /** Hands off the keys: after this long, or up to `glide` longer in full flight, you come to rest. */
    wait: 0.08,
    glide: 0.5,
    rest: 14,
    drag: 2,
    /** Nearly at rest, you follow the hook this much tighter. */
    snug: 8,
    /** Further out than the second angle you sink to the first. Inside it you stay where you stopped. */
    lean: [0.4, 0.75],
    sink: 20,
    /** You hang this far out from the stone, so you see what you pull and it does not hide you. */
    clear: 7,
    /** Extra brake when you steer against your own movement. */
    counter: 30,
    /** Inside, under a bud: the reel with your hands off the keys, and while you steer. */
    idle: 20,
    take: 4,
    start: 28,
    /** A hook thrown from the ground lifts you off. */
    launch: 15,
    lift: 9,
    /** A press shorter than this is a tap: straight to the hook. */
    tap: 0.16,
    near: 8,
    fast: 54,
    most: 74,
    air: 0.45,
    /** Hook again within this time and you get up to `boost` faster. */
    chain: 0.8,
    boost: 7,
    /** How fast you can turn in free flight, in radians a second. */
    turn: 1.5,
    /** Arriving faster than this turns into a run along the stone. */
    flow: 17,
    run: 34,
    wear: 7,
    stop: 60,
    climbing: 9,
    /** A run faster than this leaves the edge instead of going around it. */
    vault: 16,
    slide: 24,
    /** The most a moving arm or wheel adds when you jump off it. */
    toss: 30,
    /** Without anything under the crosshair a hook in the air still looks this far around it. */
    assist: 0.2,
  },
  hook: {
    range: 68,
    speed: 190,
    zip: 62,
    assist: 0.11,
    /** As close as the reel takes you to a plate. */
    near: 4,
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
  },
  /** Breakpalm strikes at whoever sticks to it. Seconds. */
  slap: {
    /** It puts up with you this long. */
    patience: 2.5,
    /** The hand is over you and still follows. Then it has made up its mind, and comes down. */
    follow: 0.7,
    aim: 1.6,
    down: 0.2,
    back: 1.1,
    /** Whoever leaps away from a coming blow kicks off at least this fast. */
    flee: 26,
    /** How long it shudders in mid stride after the warning. */
    heave: 1.6,
    /** A blow that lands this close without hitting counts as just missed. */
    near: 40,
    /** With someone this close to its chest it lifts its head. */
    bares: 40,
  },
  giant: {
    hip: 58,
    stance: 14,
    stride: 12.5,
    swing: 2.0,
    settle: 1.5,
    lift: 11,
    /** A hand reaches forward while the opposite foot steps, and comes down a little earlier. */
    handSwing: 1.6,
    handLift: 12,
    handAhead: 21,
    stepsBetweenAttacks: 2,
    kneel: 12,
    rest: 9,
    shakeWarn: 1.3,
    shake: 3.2,
    patienceOnBody: 4.5,
    blind: 6,
  },
  /** The second giant. It wears a wheel. */
  keelpicker: {
    radius: 45,
    /** How far its wheel stands behind its body. */
    behind: 46,
    stride: 17,
    reach: 1.1,
    heave: 1.6,
    settle: 0.5,
    turnsBetweenAttacks: 4,
    /** It digs in, then pulls twice. Each pull moves it back and turns the wheel further. */
    warn: 2.2,
    pull: 1.5,
    breath: 0.8,
    back: 4,
    slip: 1.15,
    /** How often it rolls although nobody tore anything. */
    whim: 0.25,
    /** How far such a roll may turn away from the town. */
    ahead: 1,
    /** It curls up, and stops following you shortly before it rolls. */
    curl: 2.2,
    fair: 0.55,
    speed: 40,
    far: 85,
    edge: 95,
    uncurl: 1.8,
    hit: { radius: 17, damage: 60 },
    /** Piers on its way to the town. It eats them, unless it rolled over them first. */
    piers: [
      [-26, -430],
      [30, -310],
      [-30, -190],
      [26, -70],
    ],
    eat: 4.2,
    /** This many cables from the other side, together with yours, jam the wheel. */
    jam: 3,
    fallen: 15,
    rest: 9,
  },
  /** The giant on stilts. Everything it does follows one breath. */
  hushbill: {
    /** It walks while it breathes out. */
    stride: 9,
    swing: 1,
    settle: 0.35,
    steps: 3,
    /** How high it stands when empty, and how far each gulp of air lifts it. */
    tall: 50,
    lift: 6.5,
    /** The reed whistles, then it gulps three times, then it is silent, then it stabs. */
    whistle: 2.2,
    gulps: 3,
    gulp: 0.65,
    between: 0.85,
    hush: 1.5,
    fall: 0.32,
    stuck: 1.6,
    /** Seconds of one heave while something holds its bill down. */
    heave: 2.6,
    /** The wind in front of its bill, and how far it reaches. Someone who runs makes 12. */
    wind: 19,
    far: 130,
    gullet: { radius: 8, damage: 40 },
    fallen: 15,
    rest: 9,
  },
  /** The giants you spared, in the last hunt. */
  friend: {
    /** Seconds from the horn until it is there. */
    come: 5,
    palm: {
      /** Where its hand lands: beside the giant and in front of it. */
      x: 58,
      ahead: 66,
      hand: 34,
      reach: 58,
      /** How much farther out it starts. */
      from: 150,
      lands: 1.9,
      holds: 10,
    },
    wheel: { from: 130, away: 190, far: 260, hits: 30 },
  },
  /** How the moves of a weapon are recognised. Seconds. */
  moves: {
    /** A press longer than this is a hold. */
    hold: 0.2,
    /** A tap during a blow is remembered this long. */
    buffer: 0.3,
    /** After a leap, a strike within this time rises. */
    rise: 0.4,
    /** After a dodge, a strike within this time answers it. */
    counter: 0.9,
    /** Leaping away from a coming blow: how long you stay ready, how hard you brake, how much weight you shed. */
    flee: 1.5,
    brake: 2.2,
    hang: 0.75,
    /** After a blow just missed, the answer is stronger for this long. */
    close: 2.2,
    /** A different move within `mix` seconds cuts `mixed` times as deep. */
    mix: 2.5,
    mixed: 1.15,
    /** The next other move through a seam that a full chain opened cuts this many times as deep. */
    seam: 2.2,
  },
  /** Armour is cracked from the first share on, and loose from the second. */
  stages: [0.3, 0.75],
  /** Cutting the giant with what you hold. */
  cut: {
    /** How far in front of the giant the company sets out. */
    start: 130,
    /** Share that the plate over the wound lets through while the giant stands. */
    standing: 0.5,
    /** Holding on with both legs while it shakes: each blow costs this much grip, in seconds. */
    grip: 0.18,
    /** Share of what better barbs add that also helps blows on the plate the hook bit into. */
    barbs: 0.5,
    /** A dive needs this much air below, and looks this far around the crosshair for a plate. */
    diveFrom: 8,
    assist: 0.7,
    /** How far around the crosshair a tap in the air looks for a plate to sweep past. */
    sweepAssist: 0.8,
    /** A hook thrown while clinging skips this much of what is under you, and finds plates this far off its line. */
    past: 8,
    along: 0.45,
    /** The reel gets going upward this many times sooner than elsewhere. */
    brisk: 2.5,
    /** How far out from the stone you cling, so that you and the camera stay outside the armour. */
    off: 0.5,
  },
  plate: {
    leg: 360,
    shoulder: 200,
    chest: 660,
    hand: 200,
    guardian: 90,
    coil: 150,
    collar: 260,
    ring: 150,
    hub: 240,
    shutter: 210,
    reed: 300,
  },
  hit: {
    step: { radius: 11, damage: 55, ring: 24, ringDamage: 12 },
    /** A hand that comes down while it walks. */
    knuckle: { radius: 12, damage: 20, ring: 19, ringDamage: 5 },
    stomp: { radius: 15, damage: 80, ring: 46, ringDamage: 28 },
    slam: { radius: 16, damage: 70, ring: 42, ringDamage: 26 },
    /** The bill of the giant that breathes. */
    stab: { radius: 15, damage: 70, ring: 40, ringDamage: 24 },
    sweep: { radius: 13, damage: 45 },
    /** Its hand on its own body, where you stick. It tears its own armour there. */
    slap: { radius: 11, damage: 40, tear: 70 },
    /** Thrown off by a stomp or a shake in a fight where you cling to cut. */
    thrown: 22,
    ringSpeed: 30,
  },
  call: { time: 8, cooldown: 24 },
  /** How loud things are to a giant that hunts by sound. Someone who runs is 1. */
  noise: {
    run: 1,
    dodge: 1.3,
    haul: 1.1,
    strike: 1.2,
    call: 5,
    /** The company splashes about all the time. It hears them when nobody else makes a sound. */
    company: 0.2,
    /** At this distance a sound is half as loud. */
    half: 60,
    /** Seconds until it has half forgotten what it heard. */
    forget: 3.5,
    /** Seconds between two rings at the same noise. */
    ring: 0.8,
  },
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
    /** How much higher than a normal step a stone may be to get onto it, and how fast. Metres. */
    step: { height: 1.7, rise: 18 },
    heart: { reach: 11, cuts: 3, spare: 2.6 },
    /**
     * Breakpalm's salt. How much of a tile breaks for each metre you run, when you land, and when a
     * defender is thrown on it. `give` is the warning, `back` the time it takes to grow again.
     */
    /**
     * The turning street, in seconds and metres. `grip` and `hold` are how level the ground must
     * be to stand on it, walking and with a planted lance: 1 is flat, 0 upright.
     */
    street: {
      first: 7,
      every: 9,
      warn: 2,
      time: 4,
      slide: 32,
      grip: 0.94,
      hold: 0.64,
      /** After a slide this long you crash, and it hurts. Defenders lose their balance. */
      crash: 5,
      damage: 10,
    },
    /**
     * The lung, in seconds and metres. The wind carries walkers a little (`drift`), pushes who is
     * in the air (`gust`) and takes along who is thrown (`thrown`).
     */
    lung: {
      in: 8,
      out: 6,
      warn: 1.6,
      rise: 0.9,
      tall: 5.5,
      drift: 3.5,
      gust: 11,
      thrown: 15,
      fish: 15,
    },
    /**
     * Under a lamp or a fish: as short as the cable gets, how fast it lifts you, how soon you
     * hang still, and how much of the usual push you have.
     */
    hang: { length: 7, lift: 16, calm: 2, steer: 0.3 },
    salt: { run: 0.12, land: 0.35, thrown: 0.55, give: 0.6, back: 14, heal: 0.015 },
  },
  /** Breakpalm's salt shaft. Its white salt keeps the numbers of `inside.salt`. */
  shaft: {
    /** A leap off the ground, and off a wall: out and up. */
    leap: 14,
    kick: { out: 15, up: 17 },
    /** Leaping clear of a blow: how fast sideways and up. */
    flee: { out: 17, up: 8 },
    /** A rising cut looks this far for a ledge above and lifts you this high at most. Along a guard it ends this far out. */
    rise: { near: 11, high: 13, out: 8 },
    /** How soon the speed of the crossing dies away behind the mouth. */
    arrive: 2.5,
    /** Seconds the next guard and its ledge are lit after one falls. */
    herald: 0.5,
    /** How fast you go over the edge of a ledge. */
    vault: 16,
    /** How fast a blow drives someone on their feet back over the ground. */
    knock: 16,
    /** How near a blow has to miss to count as just missed. */
    near: 10,
    /** What a falling pillar and a long fall take from a guard, as a share of its strength. */
    crush: 0.25,
    drop: 0.12,
    /** How far a guard has to fall to be hurt, in metres. */
    high: 7,
    /** Seconds a cut pillar trembles before it falls, and how far around it crushes. */
    pillar: { tremble: 0.35, reach: 5.5 },
    /** How much more gets through while a guard is open after its blow. */
    open: 1.35,
    spitter: {
      health: 170,
      windup: 1.2,
      /** Share of the wind-up after which its aim stands still. */
      lock: 0.6,
      shot: 28,
      damage: 10,
      recover: 1.4,
      rest: 2.2,
      /** It leaves when you come this near. */
      shy: 9,
      crouch: 0.8,
      hop: 1.1,
      far: 36,
    },
    leaper: {
      health: 210,
      windup: 1.1,
      lock: 0.6,
      leap: 0.85,
      hop: 0.9,
      radius: 4,
      damage: 15,
      recover: 2.4,
      rest: 1.8,
      far: 30,
    },
    flier: {
      health: 240,
      speed: 8,
      windup: 1.2,
      lock: 0.6,
      swoop: 0.7,
      radius: 2.6,
      damage: 13,
      recover: 2.4,
      rest: 2.6,
      /** How long it bears someone clinging to it. */
      bears: 2.4,
      /** It slips aside from whoever comes near: the beat of wings before, how far, how long. */
      slip: { near: 14, warn: 0.3, far: 4, time: 0.3, again: 4 },
      far: 28,
    },
    shell: {
      health: 220,
      speed: 3.5,
      /** Radians a second it turns. */
      turn: 1.3,
      /** What its front covers, as the cosine of the angle. */
      front: 0.35,
      windup: 1,
      lock: 0.6,
      rush: 0.5,
      dash: 20,
      radius: 2.6,
      damage: 15,
      recover: 2.4,
      rest: 1.6,
      near: 13,
    },
    crust: {
      health: 360,
      speed: 3,
      windup: 1.2,
      lock: 0.6,
      radius: 5,
      damage: 15,
      recover: 2.4,
      rest: 1.8,
      near: 10,
      /** From afar it throws salt onto a marked spot. */
      far: 26,
      lob: 1.1,
      /** After two heavy blows in a row: how long its bound takes, and how far on the same ledge. */
      shift: 1,
      step: 4.5,
      /** Seconds in the air for the leap that shakes salt down. */
      quake: 0.8,
    },
  },
  /** Seconds to watch the giant go down, before you are inside. */
  fall: 4.5,
  /** The giant lying on the shore. */
  body: { out: 92, mouth: -6, reach: 4.5 },
  /** The portal to the next map: under an arm, where the falls meet the sea. */
  portal: { side: 49, front: 3.5, reach: 4 },
  /**
   * The company fills the portal. The first of them is `near` it, the last one starts `ahead` of
   * where you step out. They run faster than you, so nobody waits. `most` is in seconds.
   */
  carry: { people: 14, near: 16, ahead: 7, wide: 4, speed: 13.5, drop: 7, most: 14 },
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
