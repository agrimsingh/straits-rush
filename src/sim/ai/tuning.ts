// Tunables for the driving side of the AI. Metres, seconds, radians unless noted.
// Assumptions about glide, rail, wall and water controls live in `traversal.ts`.

export const AI_TUNING = {
  nav: {
    /** Clearance kept from each kind of edge. Wall and drop clearances are measured from the hard edge. */
    margin: { verge: 1.0, wall: 2.8, drop: 3.0 },
    wallPerScale: 0.8,
    /** Extra clearance from a drop on the outside of the corner around or just ahead. */
    dropOutside: 1.5,
    /** Grip and drift yaw spent in planning beside such a drop. */
    dropGrip: 0.8,
    dropDrift: 0.85,
    /** Fastest the corridor may narrow, metres per metre. */
    taper: 0.12,
    /** Weight of the track compiler's fast line in ours. */
    trackLine: 0.3,
    /** How strongly slower classes treat gentle bends as corners. */
    flowAssist: 2,
    flowBend: 1.8,
    /** Minimum clearance from the road edge when a wall or drop sits behind runoff. */
    roadMargin: 1.0,
    /** Drop clearance grows with speed class above standard. */
    dropPerScale: 1.5,
    /** Keep at least this fraction of the half width on very narrow roads. */
    minCorridorFrac: 0.35,
    safeExtra: 1.6,
    /** 0 keeps the fast line, 1 pulls fully to the middle of the corridor. */
    safeCentre: 0.55,
    /** 0 = minimum curvature, 1 = shortest path, where the corner is comfortable. */
    shortness: 0.3,
    /** Reserve between the fast line and the corridor edge, plus extra outside corners. */
    lineReserve: 1.0,
    outsideReserve: 0.8,
    relaxIters: 14,
    cacheSize: 16,
    /** Braking used for the baked speed profile, as a fraction of full braking. */
    planBrake: 0.65,
    /** Usable fraction of the tightest drift yaw and of full grip yaw. */
    driftUse: 1.0,
    gripUse: 0.95,
    minPlanSpeed: 7,
    driftMargin: 0.05,
    /** Corner detection, as multiples of neutral (on) and widest (off) drift yaw. */
    cornerOn: 0.55,
    cornerOff: 1.1,
    cornerMinTurn: 0.35,
    cornerMergeGap: 12,
    maxCornerLen: 130,
    straightCurv: 0.011,
    straightMax: 400,
    /** Metres of lead-in and run-out used when baking a branch. */
    branchContext: 45,
    /** Metres by which a branch end may lie off its nominal split or merge before the true position is used. */
    endSlack: 3,
    driftOverhead: 0.1,
    fitSlack: 1.05,
    chargeEff: 0.88,
    /** Excess heading tolerated when stretching a drift over slack road, and max seconds each side. */
    driftSlack: 0.04,
    driftReach: 1.5,
    forcedLead: 0.5,
    stretchWidthRef: 7,
    branchPenalty: 0.3,
    /** Longest stretch past a split counted as shared with the main road. */
    joinMax: 30,
    /** Scale on the sideways room used to turn into a branch before its split, and metres past the mouth allowed. */
    entryCut: 1.3,
    /** Share of grip yaw above which the bend at a branch mouth is drifted. */
    mouthDrift: 1,
    entryCutSpare: 2,
    /** Weight of an authored gain against the modelled one. */
    authored: 0.5,
    authoredTrack: 0.15,
    kickShare: 0.7,
    trickTime: 1,
    recoverAccel: 1.1,
    decay: 9,
    boostStretch: 0.15,
    boostRisk: 0.6,
    minOpen: 0.55,
    /** Scale on authored route risk at skill 0 and 100. */
    riskLow: 0.8,
    riskHigh: 0.2,
    hazardMargin: 1.8,
  },
  steer: {
    lookTime: 0.42,
    lookMin: 5,
    lookMax: 26,
    /** Look-ahead factor in the tightest corners and under urgent tactical moves. */
    lookTight: 0.75,
    lookUrgent: 0.9,
    rateUrgent: 5,
    guard: 0.45,
    guardGain: 2,
    /** Weight of baked curvature feed-forward against pure pursuit. */
    feedForward: 0.4,
    latency: 0.08,
    crossScale: 1.2,
    headGain: 3.5,
    rate: 9,
  },
  lane: {
    biasStraight: 0.8,
    biasCorner: 0.25,
    maxBias: 4.5,
    sectorLen: 220,
    sectorJitter: 0.2,
    /** Lateral rate in m/s for relaxed and urgent moves. */
    rate: 2.5,
    rateUrgent: 5,
    rateLine: 6,
    /** Lateral acceleration limits, m/s². */
    accel: 6,
    accelUrgent: 14,
    /** Share of the urgent rate available in corners. */
    cornerCalm: 0.6,
    /** Contract with tactics: urgency at this value or above follows the offset fully. */
    urgencyFull: 0.5,
    overreach: 8,
        startHold: 2.0,
    startBlend: 2.5,
    noiseTime: 3,
    mistakeTime: 1.2,
    mistakeShift: 3,
  },
  drift: {
    decideTime: 0.8,
    entryMargin: 0.08,
    hopStick: 0.45,
    /** Seconds the drift engages before the geometric entry. */
    preLead: 0.05,
    minInnerRoom: 1.2,
    /** Demanded yaw, in units of the widest drift, before an optional drift starts. */
    startYaw: 0.2,
    /** Skilled drivers swing the stick between fast-charge and counter positions. */
    pulseMinSkill: 30,
    greedSkill: 75,
    band: 0.015,
    dwell: 0.03,
    leak: 3,
    modFloor: 0.5,
    /** Release once heading is this close to the exit. */
    exitAngle: 0.15,
    maxStretch: 0.6,
    wrongYaw: 0.6,
    flowSlack: 1.3,
    /** Drift-following slack: how far inside the line an uncharged drift may run on a gentle bend. */
    flowCut: 0.5,
    flowMod: -1,
    slackTime: 0.4,
    abortOut: 0.9,
    /** Extra room toward an inside wall for a drift still charging. */
    innerSpare: 0.8,
    cooldown: 0.2,
    /** Corners asking for this share of grip yaw at the current speed are treated as needing a drift. */
    hardYaw: 0.85,
    /** The same on water, where travel lags the chassis. */
    wetHardYaw: 0.7,
    /** Seconds of lag on water, and yaw taken off a drift's demand per radian of excess slip. */
    slipLag: 0.35,
    slipComp: 1.5,
    /** Most seconds a drift may engage before the entry of such a corner. */
    hardLead: 0.1,
    /** Share of grip yaw the road just ahead must ask for before a hard corner's drift starts. */
    hardTurn: 0.3,
    /** Radians the kart may already point inside the road when that drift starts. */
    hardAngle: 0.25,
    /** Seconds ahead at which a drift closing on the inside edge is judged, and the overlap allowed then. */
    innerLook: 0.3,
    innerTol: 1.2,
    /** Overlap of the inside edge tolerated while the kart is already moving away from it. */
    innerHold: 2.2,
    /** Radians past the exit heading at which a stretched drift ends. */
    overTurn: 0.12,
    /** Drifts allowed in one corner after the first ends early. */
    retries: 2,
    /** Share of an inward tactical shift followed just before a hard corner. */
    approachPull: 0.3,
    /** Seconds of corner that must remain for another drift. */
    retryLeft: 0.7,
    /** Below this urgency, tactical shifts are limited during a drift. */
    holdUrgency: 0.8,
  },
  speed: {
    lookahead: 0.25,
    brakeOver: 0.8,
    /** Low-skill drivers take grip corners a little slower. */
    lowSkillCorner: 0.93,
    /** Do not slow below this share of top speed for the profile. */
    floor: 0.3,
    finished: 0.6,
  },
  drop: {
    /** Extra clearance kept from a drop with rivals alongside. */
    crowd: 1.5,
    crowdRange: 9,
    /** Seconds ahead at which a slide toward a drop is judged, and the gap left at that point. */
    horizon: 0.7,
    gap: 1.3,
    near: 6,
    /** Below this gap, brake while turning away. */
    brakeGap: 0.6,
    /** Share of grip yaw above which a boosted kart drifts beside an outside drop. */
    needYaw: 0.9,
  },
  route: {
    /** Prepare this many seconds before the split. */
    approachTime: 1.6,
    /** Longest approach, used when the entry lies far across the road. */
    approachMax: 3,
    /** Metres across per second planned for on the approach, and seconds in hand. */
    crossRate: 4,
    approachSpare: 0.8,
    lockTime: 0.15,
    lateEntry: 15,
    /** Share of top speed needed to cross into a branch after passing its split. */
    lateSpeed: 0.5,
    exitEarly: 3,
    settle: 0.6,
    /** Radians across the main road at a merge from which the target is carried on, and the scale of that carry. */
    mergeLean: 0.15,
    mergeCarry: 1.5,
    loseDistance: 4,
    loseTime: 0.6,
    /** Metres across per second a kart can cover to reach a branch entry, and the miss forgiven. */
    reachRate: 10,
    reachSlack: 5,
    /** The same for road branches, measured from the edge of the mouth. */
    mouthRate: 9,
    mouthSlack: 2,
    /** Share of the joined stretch past the split counted as room to cross. */
    joinUse: 0.5,
    /** Metres the entry lies off the line before an optional drift the other way is skipped. */
    awayDrift: 3,
  },
  recover: {
    wrongAngle: 1.75,
    wrongClear: 0.7,
    wrongDelay: 0.25,
    turnSpeed: 9,
    offroadDelay: 0.3,
    rejoinTime: 0.8,
    stuckFrac: 0.1,
    stuckTime: 0.8,
    netWindow: 0.4,
    turnTimeout: 3,
    respawnWait: 2,
    reverseTime: 0.9,
    retries: 2,
    /** Share of an inward tactical shift followed just before a hard corner. */
    approachPull: 0.3,
    noProgress: 5,
    retryReset: 25,
    uTurnRoom: 10,
  },
  pace: {
    /** Percent of pace per skill point. */
    perPoint: 0.13,
    skillShare: 0.3,
    maxAdjustUp: 3,
    maxAdjustDown: -6,
    /** Response to the pacing director's easing and pushing, per tier. */
    easeGain: { relaxed: 1.5, casual: 1.4, standard: 1.3, expert: 1 } as Record<string, number>,
    pushGain: { relaxed: 0.3, casual: 0.6, standard: 0.6, expert: 1 } as Record<string, number>,
    /** Deficit at skill 0 and the shape of the curve up to skill 100. */
    curve: 0.095,
    curveShape: 1.15,
    driftWeight: 0.8,
    trickWeight: 0.5,
    lineWeight: 0.6,
    noiseWeight: 0.006,
    /** Share of a cap's nominal slowdown that shows up in lap time. */
    capEffect: 0.88,
    minOpen: 0.3,
    /** Share of the cap kept during boosts, and seconds before a jump at which boosts run free. */
    boostShare: 1,
    boostRunUp: 2.5,
    openPrior: 0.75,
    /** Seconds over which the measured share of capped driving replaces the estimate. */
    openMemory: 25,
    /** Share of a kart's top-speed lead over the field average that pacing cancels. */
    kartComp: 0.8,
    floor: 0.7,
  },
};
