/** Tunables for Clock Run and Lepak Cruise. Times in seconds, distances in metres. */
export const MODES_TUNING = {
  clock: {
    sampleHz: 20,
    /** Position quantum in metres. */
    quantum: 0.02,
    maxSeconds: 600,
    top: 5,
    /** Spacing of the live-delta table. */
    deltaStep: 5,
    /** Rough spacing of split announcements, in seconds at top speed. */
    splitEvery: 12,
    /** A jump larger than this between samples is treated as a teleport. */
    cutDistance: 8,
    opacity: 0.35,
    fadeDistance: 4,
    fadeStart: 1,
    /** Seconds the echo lingers past the line before hiding. */
    linger: 1.5,
    pacerStretch: 1.08,
    pacerSkill: 85,
    pacerName: 'Studio Pacer',
    pacerSeed: 20261,
    /** Ticks of pacer generation per slice when generated in the background. */
    pacerSlice: 120,
    /** Milliseconds per frame the app spends building a pacer, while playing and while paused. */
    pacerBudget: 4,
    pacerBudgetPaused: 14,
    /** Sim seconds built per second of a manual capture clock. */
    pacerManualRate: 60,
    keepArchives: 2,
    /** Further attempts, with other seeds and skills, when a pacer run fails or respawns. */
    pacerRetries: [80, 70],
    /** Target times as multiples of the expert run behind the pacer. Silver is the pacer itself. */
    targets: { gold: 1.02, bronze: 1.18 },
  },
  roam: {
    discover: 90,
    startRadius: 7,
    markerHeight: 5,
    countdown: 3,
    /** How long retry stays offered after an errand ends. */
    retryWindow: 12,
    height: 6,
    goalRadius: 8,
    pickupRadius: 4,
    gateRadius: 7,
    chaseRadius: 6,
    chaseLead: 45,
    chaseSpeed: 0.72,
    /** Rubber band on the chased target so it stays in sight. */
    chaseEase: 0.25,
    chaseBand: 160,
    /** Gold time as a fraction of the pass time when nothing is measured. */
    goldTime: 0.8,
    /** Per difficulty pip. Pass and gold as multiples of a measured clean run with drifts (`par`). */
    passPar: [1.4, 1.33, 1.28],
    goldPar: [1.09, 1.07, 1.05],
    /** Floor for gold as a multiple of the clean run without drifts. */
    goldGrip: [1.05, 1.01, 0.97],
    /** Gold score as a multiple of the pass score. */
    goldScore: 1.15,
    score: { drift: 100, driftLevel: [150, 350, 600], trick: 400, air: 200, rail: 250, wall: 300, glide: 120, comboStep: 0.25, comboMax: 3, comboWindow: 3 },
    knockImpact: 10,
    entryRadius: 12,
    entrySpeed: 4,
    waypointRadius: 15,
    /** Errand entities spawned within this range of the player. */
    spawnRange: 400,
    hintShare: 0.5,
    hintRadius: 60,
    /** Pace model for generated errands. */
    pace: 27.5,
    paceMin: 12,
    paceGrip: 22,
    launch: 1.3,
    boostFade: 0.002,
    hardCurv: 0.04,
    /** Fixed chases, per difficulty pip: share of the reference speed without drifts, starting lead, seconds to
     * the final catch, catches needed, and the paces (shares of the reference) that still earn gold and a pass. */
    chaseShare: [0.62, 0.65, 0.75],
    chaseLeads: [55, 55, 60],
    chaseTime: [16, 18, 20],
    chaseCatches: [3, 3, 3],
    chaseGold: [0.95, 0.955, 0.96],
    /** Bounds on chase gold as a multiple of par. */
    chaseGoldMin: 1.15,
    chaseGoldMax: 1.25,
    chasePass: [0.76, 0.78, 0.87],
    /** Extra seconds on the pass limit. */
    chaseExtra: [0, 3, 0],
    /** Ceiling on chase gold once settled against a driven run. */
    chaseGoldCap: 1.3,
    /** Burst after a catch that is not the last: default extra metres, ceiling as a multiple of top speed,
     * acceleration into it and the longest it may last. */
    burst: 30,
    burstCap: 1.3,
    burstAccel: 25,
    burstMax: 6,
    /** Rolling start of a profiled target, and its light easing once far behind. */
    chaseRoll: 6,
    chaseLaunch: 9,
    profileSlack: 60,
    profileEase: 0.06,
    /** Shadow plans per pip: seconds to stay close, rider speed as a share of the reference pace, lead. */
    shadowHold: [6, 8, 10],
    shadowShare: [0.6, 0.64, 0.68],
    shadowGold: [1.12, 1.1, 1.08],
    shadowPass: 1.5,
    shadowSpeed: 18,
    shadowLead: 30,
    shadowRadius: 25,
    claimRadius: 14,
    /** Claim plans: zones laid, zones needed, seconds held, and per pip the rival's speed and hold. */
    claimZones: 6,
    claimNeed: 4,
    claimHold: 1.5,
    claimRival: [11, 13, 15],
    claimRivalHold: [5, 4.5, 4],
    claimPace: 18,
    claimStop: 0.6,
    claimGold: [1.1, 1.06, 1.03],
    claimPass: 1.6,
    /** Courses whose claim errand keeps clear of pads, rails and hazards. */
    clearClaims: ['marina-night'] as string[],
    /** Roaming rivals. */
    rivalSpeed: 13,
    rivalRange: 300,
    rivalOffer: 16,
    rivalRest: 60,
    duelLen: [480, 620, 760],
    /** Spacing of guide gates on a stunt line. */
    guideGap: 90,
    /** Ceiling on gold as a multiple of par when a grip run is much slower. */
    goldCap: [1.25, 1.2, 1.15],
    /** Runtime repair of city content: wall clearance, search step and reach, allowed height change, share of points an errand may lose. */
    placement: { clearance: 1.5, step: 1.5, reach: 15, laneReach: 40, rise: 4, maxLost: 0.25 },
    credits: { pass: 100, gold: 50, collectible: 25 },
    /** City generator. */
    city: {
      seed: 6061,
      errands: 32,
      maxErrands: 35,
      /** Metres of carriageway a district needs to stand alone, and per errand. */
      minDistrict: 1500,
      minDepth: 300,
      perDistrict: [2, 6],
      cards: 5,
      rivals: 4,
      /** Seconds of clean driving aimed for, per pip. */
      seconds: [21, 24, 26],
      chaseLen: 1300,
      shadowLen: [560, 620, 680],
      tries: 10,
      /** An errand is added when none starts within this distance of the arrival point. */
      welcome: 300,
      /** Speed model for street routes. */
      top: 27.8,
      grip: 15,
      floor: 11,
      accel: 9,
      brake: 9,
      /** Share of the model's time a drifting run saves on corners. */
      driftGain: 0.35,
      clearance: 1.3,
      claimZones: 6,
      claimNeed: 3,
      driftSeconds: 40,
      driftPerCorner: 320,
      driftMin: 1000,
    },
  },
};
