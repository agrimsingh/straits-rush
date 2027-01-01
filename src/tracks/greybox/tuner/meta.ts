export interface KeyMeta {
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  help?: string;
  /** Numeric 0/1 flag shown as a checkbox. */
  flag?: boolean;
}

const m = (min: number, max: number, help: string, unit?: string, step?: number): KeyMeta => ({ min, max, unit, help, step });

/** Overrides and help for well-known keys. Everything else gets an inferred range. */
export const KEY_META: Record<string, KeyMeta> = {
  'speed.topSpeed': m(10, 60, 'Top speed of the standard class, before coins and boosts.', 'm/s', 0.5),
  'speed.accelRate': m(0.2, 3, 'Acceleration per m/s below top speed. Higher is quicker.', '1/s'),
  'speed.accelMaxRate': m(0.1, 2, 'Cap on acceleration, as a fraction of top speed per second.', '×/s'),
  'speed.accelMin': m(0.1, 10, 'Floor on acceleration near top speed.', 'm/s²'),
  'speed.coastDecel': m(0.5, 20, 'Deceleration with no throttle.', 'm/s²'),
  'speed.brakeDecel': m(5, 60, 'Deceleration while braking.', 'm/s²'),
  'speed.reverseSpeed': m(1, 20, 'Top speed in reverse.', 'm/s'),
  'speed.reverseAccel': m(1, 30, 'Acceleration in reverse.', 'm/s²'),
  'speed.overspeedDecel': m(1, 40, 'How quickly speed bleeds off after a boost ends.', 'm/s²'),
  'speed.slopeInfluence': m(0, 1, 'Share of gravity felt on slopes.', '×'),
  'speed.turnSpeedLoss': m(0, 0.2, 'Fraction of top speed lost at full steering lock.', 'frac'),

  'steer.yawRateDeg': m(10, 120, 'Full-lock grip turn rate at top speed.', '°/s', 0.5),
  'steer.lowSpeedYawRateDeg': m(10, 150, 'Full-lock grip turn rate at low speed.', '°/s', 0.5),
  'steer.minRadius': m(0.5, 15, 'Tightest turning radius at crawling speed.', 'm'),
  'steer.responseTime': m(0.005, 0.4, 'Time constant of steering smoothing. Lower is twitchier.', 's', 0.005),
  'steer.boostSteerFactor': m(0.3, 2, 'Steering multiplier while boosting.', '×'),
  'steer.leanDeg': m(0, 20, 'Visual body lean at full steer.', '°'),

  'hop.velocity': m(1, 12, 'Upward speed of a hop.', 'm/s'),
  'hop.minDriftSpeedFrac': m(0.1, 1, 'Fraction of top speed needed to start a drift.', 'frac'),
  'hop.intentThreshold': m(0.05, 0.9, 'Steer needed during a hop to pick a drift direction.', 'stick'),

  'drift.yawNeutralDeg': m(5, 90, 'Drift turn rate with the stick centred.', '°/s', 0.5),
  'drift.yawTightDeg': m(20, 160, 'Drift turn rate with full stick into the turn.', '°/s', 0.5),
  'drift.yawWideDeg': m(0, 60, 'Drift turn rate with full counter-steer.', '°/s', 0.5),
  'drift.biasResponse': m(1, 30, 'How fast drift tightness follows the stick.', '/s'),
  'drift.settleTime': m(0.01, 1, 'Time for drift rotation to build up after entry.', 's'),
  'drift.entryKickDeg': m(0, 20, 'Instant rotation into the turn when a drift starts.', '°'),
  'drift.minSpeedFrac': m(0.1, 1, 'Drift cancels below this fraction of top speed.', 'frac'),
  'drift.slipNeutralDeg': m(0, 60, 'Visual drift angle with the stick centred.', '°'),
  'drift.chargeThresholds': m(0.1, 6, 'Charge needed for each boost tier, in seconds at full charge rate.', 's', 0.05),
  'drift.chargeSlowRate': m(0.05, 1.5, 'Charge rate outside the tight zone.', '×'),
  'drift.tightChargeThreshold': m(0.1, 1, 'Steer into the turn needed for full charge rate.', 'stick', 0.01),
  'drift.assistMaxLevel': m(1, 3, 'Highest drift tier allowed with steering assist.', 'tier', 1),
  'drift.brakeDecel': m(0, 40, 'Deceleration from braking mid-drift.', 'm/s²'),
  'drift.brakeYawBonus': m(0, 1, 'Extra drift rotation from braking mid-drift.', 'frac'),
  'drift.boostDurations': m(0.1, 5, 'Boost length awarded by each drift tier.', 's', 0.01),

  'boost.driftMult': m(1, 2, 'Speed multiplier of a drift boost.', '×', 0.01),
  'boost.launchMult': m(1, 2, 'Speed multiplier of a launch boost.', '×', 0.01),
  'boost.trickMult': m(1, 2, 'Speed multiplier of a trick boost.', '×', 0.01),
  'boost.padMult': m(1, 2.5, 'Speed multiplier of a boost pad.', '×', 0.01),
  'boost.itemMult': m(1, 2.5, 'Speed multiplier of an item boost.', '×', 0.01),
  'boost.accel': m(5, 100, 'Acceleration while boosting.', 'm/s²'),
  'boost.padDuration': m(0.1, 4, 'Length of a boost pad boost.', 's'),
  'boost.itemDuration': m(0.1, 5, 'Length of an item boost.', 's'),
  'boost.keepOffroadSpeed': { flag: true, help: 'Boosts ignore off-road slowdown.' },

  'air.gravity': m(5, 60, 'Gravity in the air.', 'm/s²'),
  'air.yawRateDeg': m(0, 90, 'Turn rate in the air.', '°/s'),
  'trick.boostDuration': m(0.1, 3, 'Length of a trick boost.', 's'),

  'camera.distance': m(1, 15, 'Distance of the camera behind the kart.', 'm', 0.05),
  'camera.height': m(0.3, 8, 'Height of the camera above the kart.', 'm', 0.05),
  'camera.lookAhead': m(0, 25, 'How far ahead of the kart the camera looks.', 'm', 0.1),
  'camera.lookHeight': m(-1, 5, 'Height of the look-at point.', 'm', 0.05),
  'camera.fovDeg': m(30, 110, 'Vertical field of view.', '°', 0.5),
  'camera.fovBoostDeg': m(30, 120, 'Vertical field of view while boosting.', '°', 0.5),

  'input.deadzone': m(0, 0.5, 'Radial stick deadzone.', 'stick', 0.01),
  'input.steerCurve': m(0.5, 3, 'Stick response exponent. Above 1 softens the centre.'),
  'input.rumbleEnabled': { help: 'Gamepad vibration.' },
  'stage.rivals': m(0, 11, 'Number of rival karts.', '', 1),
  'stage.laps': m(1, 9, 'Laps per race.', '', 1),
};
