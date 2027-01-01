// All tunables of the tactics layer. Distances in metres, times in seconds.

export const TACTICS_TUNING = {
  /** Ticks between lane and strategy updates (10 ticks = 12 Hz). */
  period: 10,
  /** Ticks between pacing updates (2 Hz). */
  directorPeriod: 60,

  persona: {
    jitter: 0.1,
    bias: 0.8,
    // aggression, risk, flair, greed, patience
    archetypes: {
      brawler: [0.9, 0.6, 0.4, 0.3, 0.3],
      daredevil: [0.6, 0.9, 0.9, 0.4, 0.4],
      tactician: [0.4, 0.4, 0.4, 0.6, 0.9],
      collector: [0.3, 0.4, 0.4, 0.9, 0.6],
      cruiser: [0.2, 0.2, 0.3, 0.4, 0.6],
      showboater: [0.5, 0.6, 1.0, 0.5, 0.3],
      balanced: [0.5, 0.5, 0.5, 0.5, 0.5],
    } as Record<string, readonly number[]>,
  },

  lane: {
    bins: 24,
    lookTime: 0.8,
    lookMin: 8,
    lookMax: 40,
    /** Corridor inset for each edge kind. */
    inset: { wall: 1.3, verge: 0.9, drop: 2.2 },
    waterScale: 1.4,
    fastScale: 1.3,
    /** Class scale from which the faster-class margins apply. */
    fastClass: 1.2,
    gridHold: 2.5,
    grace: 0.4,
    bendCurv: 0.014,
    bendShift: 2.5,
    bendSeek: 0.5,
    /** Widest dodge and extra wall clearance in a tight bend. */
    tightDodge: 3.5,
    tightInset: 1.2,
    tightUrgency: 0.7,

    prefWeight: 1.1,
    prefWidth: 8,
    moveCost: 0.09,
    stability: 0.35,
    hold: 1.0,
    reverseHold: 1.6,
    /** Pause after handing back to the line before an optional move. */
    settle: 0.5,
    switchMargin: 0.3,
    /** Allowance when leaving the line or starting a chosen pass or draft. */
    enterEase: 0.35,
    /** Danger difference that overrides the hold timer. */
    urgentDanger: 1.0,
    /** Cost of reversing an urgent move within `reverseHold`. */
    flipCost: 1.2,
    minShift: 0.5,
    /** Widest voluntary detour from the preferred line on open road. */
    wideShift: 7,
    snap: 1.2,

    hazardTime: 1.6,
    hazardTimeFast: 2.0,
    /** Resting and dropping traps are noticed earlier. */
    trapTime: 2.5,
    trapTimeFast: 2.9,
    trapNotice: 0.5,
    hazardInflate: 1.5,
    trapInflate: 0.7,
    hazardSoft: 1.0,
    hazardDanger: 4,
    unseenScale: 0.2,
    blastRadius: 4,
    strikeRadius: 4,
    ownGrace: 1.0,
    heightGap: 4,

    kartClear: 2.3,
    kartSoft: 0.8,
    kartDanger: 3,
    contactTime: 1.4,
    /** Clear road needed beside a rival to pass, and to keep passing. */
    passGap: 2.6,
    passKeep: 2.2,
    passOffset: 2.9,
    passTime: 1.2,
    passClose: 0.025,
    passAggr: 0.02,
    passMax: 4,
    passCooldown: 2,
    passWeight: 1.8,
    apexBias: 0.5,
    followGap: 0.22,
    followMin: 0.35,

    draftMin: 4,
    draftMax: 14,
    draftSeek: 20,
    draftTime: 3.2,
    draftCooldown: 3,
    draftWeight: 1.3,
    draftSpeed: 0.65,
    draftDetour: 5,
    /** Closing (fraction of V) above which a pass beats a draft. */
    draftMaxClose: 0.06,

    defendChance: 0.7,
    defendTime: 0.7,
    defendHold: 1.5,
    defendWeight: 0.9,

    seekTime: 1.8,
    seekRate: 4.5,
    pickupWeight: 1.7,
    pickupSecond: 0.7,
    doubleBonus: 0.4,
    coinWeight: 0.9,
    coinDetour: 5,
    padWeight: 1.5,
    padDetour: 7,
    ramWeight: 1.2,
    ramDetour: 3,
    aimWeight: 1.4,
    aimHold: 0.5,

    urgencyIdle: 0,
    urgencySeek: 0.55,
    urgencyPass: 0.65,
    urgencyAvoid: 1,
    /** Avoidance started early can be gentler. */
    urgencyAvoidFar: 0.9,
    urgencySpace: 0.55,
  },

  items: {
    cooldown: 0.35,
    /** Gap between charges of a multi-shot attack. */
    salvoMin: 1.0,
    salvoMax: 2.2,
    /** Spread of first-use delays for attacks, scaled by the time to the next row. */
    staggerMin: 0.3,
    staggerMax: 6,
    staggerShare: 0.6,
    retry: 0.8,
    endSpend: 5,
    endBoost: 8,
    dumpLead: 1.4,
    dumpValue: 0.7,
    straightFrac: 1.0,
    openCurv: 0.014,
    straightLenient: 0.6,
    saveWindow: 20,
    saveEdge: -0.2,
    saveFloor: 0.3,
    /** Share of the save window a weak racer looks ahead. */
    saveReachLo: 0.6,
    /** How early to clear the front slot for a boost waiting in reserve. */
    freeLead: 7,
    recoverBoost: 0.8,
    recoverWindow: 3,
    boostChain: 0.15,
    guardPlace: 3,
    guardPlaceSeeker: 1,
    /** Share of racers further back who keep their last guard while a rival chases. */
    guardMid: 0.25,
    guardMidSeeker: 0.06,
    guardReach: 4,
    guardExtend: 1.5,
    /** Chance scale and lift for answering threats. */
    counterLift: 0.15,
    /** Chance a racer who mistimes a boost fires it almost anywhere. */
    sloppyBoost: 0.6,
    /** Tight bends: no boosts into them, and fewer attacks that would land inside them. */
    tightCurv: 0.018,
    tightLook: 2.6,
    tightPatience: 0.8,
    /** Seconds before a target's finish in which deliberate attacks on it stop. */
    lateHold: 5,
    /** Seconds before that in which held attacks are spent more freely. */
    lastCall: 6,
    /** Least flight time for a deliberate straight shot, so the target can see it coming. */
    shotMinTime: 0.6,
    /** Seconds of road behind that must be clear before a shot is thrown away backward. */
    clearBack: 3.5,
    /** Relaxed attack rules after this share of maxHold. */
    relaxAt: 0.6,
    shotSpeed: 1.7,
    backShotSpeed: 0.8,
    shotTol: 1.0,
    shotTolGrow: 0.03,
    missTol: 4,
    /** Chance an attack with a straight shot is aimed truly. */
    accuracyLo: 0.15,
    accuracyHi: 0.8,
    /** Missed shots go off beside their target, outside this miss distance. */
    missMin: 2.5,
    missSlope: 0.16,
    missWait: 4,
    backTime: 1.0,
    /** Backward shots land too easily to be taken freely. */
    backShare: 0.6,
    backGap: 1.6,
    seekerMin: 0.55,
    seekerMax: 3.0,
    seekerShielded: 0.35,
    trapChaser: 2.4,
    /** Few traps are dropped point-blank, where nobody can steer away. */
    trapMin: 1.7,
    trapClose: 0.05,
    trapAlign: 3,
    trapZoneCap: 2,
    trapZoneLen: 30,
    trapPerRoute: 8,
    narrowHalf: 6.5,
    leaderMin: 1,
    leaderMax: 4,
    leaderGap: 3,
    invMin: 1,
    invMax: 2,
    invWait: 4,
    invTraffic: 3,
    counterWindow: 2.0,
    hunterCounter: 1.5,
    counterShot: 0.8,
    dodgeWindow: 0.4,
    defenseMax: 8,
    blastRadius: 3.5,
    blastSafe: 12,
    /** Least gap in seconds before a blast is dropped in front of a chaser. */
    blastMin: 0.8,
    blastLead: 0.4,
    blastAlign: 2.2,
    tetherMin: 12,
    tetherCone: 0.7,
    chainWindow: 9,
    budgetHold: 3,
    /** Floor and scale on the per-target grace after a hit. */
    minGrace: 4,
    graceScale: 1.3,
    endGrace: 1,
    /** Spacing between deliberate attacks anywhere in one stretch of road. */
    packGap: 0.5,
    packReach: 3,
    budgetEarly: 3,
  },

  routes: {
    lead: 3.0,
    minLead: 1.5,
    /** Extra seconds a decision may wait for an item roll. */
    rollGrace: 0.4,
    leadFloor: 0.8,
    commitLead: 0.45,
    weightGain: 1.25,
    groupSpan: 1.2,
    failCost: 1.5,
    crowd: 0.08,
    altCrowd: 0.3,
    crowdWindow: 3,
    altTemp: 0.35,
    altNoise: 0.15,
    altBalance: 0.6,
    noise: 0.2,
    flairBias: 0.4,
    riskBias: 0.3,
    defaultCap: 6,
    /** Authored shortcut caps below this are raised to it. */
    capFloor: 6,
    railCap: 3,
    glideCap: 5,
    /** Lift on the chance to take a route, and least share of that chance an authored weight leaves. */
    lift: 0.3,
    boostLift: 0.4,
    weightFloor: 0.75,
    successSlack: 0.06,
    gainCap: 4,
    boostCover: 1.5,
    altCap: 99,
    mountGap: 0.6,
    speedSlack: 0.85,
    alignLimit: 1.0,
    exitGrace: 25,
    invincibleCover: 3,
  },

  pacing: {
    startAfter: 10,
    pushTaper: [0.68, 0.82],
    easeTaper: [0.7, 0.9],
    minSpeed: 0.5,
    packAhead: 3,
    packBlend: 0.5,
    fullPush: 3,
    runaway: 3,
    runawayFull: 7,
    runawayShare: 0.4,
    tiers: {
      relaxed: { dead: 1.0, full: 5, ease: 4, push: 1, slew: 0.5, lateEase: 0.5 },
      casual: { dead: 1.5, full: 6, ease: 2.5, push: 1.5, slew: 0.4, lateEase: 0.5 },
      standard: { dead: 2.0, full: 7, ease: 1.5, push: 1.5, slew: 0.3, lateEase: 0 },
      expert: { dead: 2.0, full: 7, ease: 1.5, push: 1, slew: 0.3, lateEase: 0 },
    } as Record<string, { dead: number; full: number; ease: number; push: number; slew: number; lateEase: number }>,
  },
};

export type TacticsTuning = typeof TACTICS_TUNING;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
