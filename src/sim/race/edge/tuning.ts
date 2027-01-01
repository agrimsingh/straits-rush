// Tunables for the playable edge. Metres, seconds, radians.

export interface EdgeBand {
  /** Distance at which the warning starts. */
  warn: number;
  /** Extra warning distance per m/s of approach. */
  lead: number;
  /** Distance at which the turn-back starts. */
  turn: number;
  /** Extra turn-back distance per m/s of approach. */
  turnLead: number;
  /** Turn rate at full strength, rad/s. */
  rate: number;
  /** Distance inside the edge where outward motion stops. */
  stop: number;
  /** Speed at which a body outside is drawn back in, m/s. */
  pull: number;
  /** Speed a kart is slowed to for a U-turn, and how hard (m/s²). */
  pace?: number;
  slow?: number;
  /** Least closing speed, and least outward share of motion, that raise a warning. */
  closing?: number;
}

export const EDGE = {
  shape: {
    /** Sampling step along the free-roam boundary and longest span. */
    step: 20,
    maxSpan: 240,
    /** Longest race span and point thinning tolerance. */
    raceSpan: 160,
    thin: 0.15,
    /** Crossings: smallest angle (cosine with the normal), merge gap, widest span, height tolerance in races. */
    crossCos: 0.5,
    crossMerge: 3,
    crossMax: 40,
    crossDy: 2.5,
    /** Height difference that separates stacked crossings. */
    level: 3,
    /** Open race edges shorter than this are junction seams. */
    minOpen: 8,
    /** Raster cell for race outlines. */
    cell: 2.5,
  },
  roam: {
    drive: { warn: 60, lead: 2.5, turn: 14, turnLead: 1.2, rate: 1.8, stop: 4, pull: 6, pace: 3, slow: 13, closing: 1 } as EdgeBand,
    air: { warn: 90, lead: 2, turn: 25, turnLead: 1.4, rate: 2.0, stop: 4, pull: 10, closing: 1 } as EdgeBand,
    walk: { warn: 14, lead: 1, turn: 4, turnLead: 0.4, rate: 3, stop: 1, pull: 2, closing: 0.1 } as EdgeBand,
    fly: { warn: 120, lead: 1.5, turn: 40, turnLead: 1.2, rate: 1.6, stop: 5, pull: 12, closing: 1 } as EdgeBand,
  },
  race: {
    /** Invisible containment along a course. */
    drive: { warn: 2.5, lead: 0.25, turn: 1.6, turnLead: 0.2, rate: 2.2, stop: 1.1, pull: 4 } as EdgeBand,
    /** Leaving the course through an open edge. */
    leave: { warn: 0, lead: 0.15, turn: -0.5, turnLead: 0.1, rate: 2.6, stop: -6, pull: 6 } as EdgeBand,
    air: { warn: 2, lead: 0.3, turn: 0, turnLead: 0.2, rate: 2.4, stop: 0, pull: 10 } as EdgeBand,
    /** Glide corridors: the track's own boundary does the turning. */
    glide: { warn: 4, lead: 0.4, turn: 1.5, turnLead: 0, rate: 0, stop: -4, pull: 0 } as EdgeBand,
    /** Outward share of motion needed before containment along a course reacts. */
    approach: 0.25,
    /** How far ahead of straight inward the aim leans along the course. */
    lean: 1.2,
    /** Seconds outside, or metres outside, before the kart is recovered. */
    lostTime: 4,
    lostDist: 30,
    /** Air time before an airborne kart counts as flying. */
    airTime: 0.5,
  },
  /** How far past parallel to the edge the turn-back aims. */
  bite: 0.45,
  /** U-turn for karts driving at the city edge. */
  uturn: {
    /** Outward share of motion that calls for a U-turn; shallower approaches are deflected. */
    head: 0.5,
    /** Speed above `pace` at which the swing begins. */
    swing: 6,
    /** Seconds over which the turn-back eases in. */
    ease: 0.6,
    /** Inward share of motion at which a steering player gets control back; hands-off, the heading error left. */
    release: 0.3,
    settle: 0.06,
    /** Longest a turn-back lasts. */
    limit: 6,
    /** On a road: how far back along it to aim, and clearance kept from the kerb. */
    ahead: 25,
    kerb: 2,
    /** Fastest sideways easing away from the kerb. */
    centre: 4,
    /** Least inward share of the exit direction. */
    inward: 0.6,
  },
  /** Outward share of motion below which travel counts as parallel. */
  parallel: 0.25,
  /** Share of the player's steering left at full strength. */
  keep: 0.2,
  /** Seconds a turn-back must persist to be shown as such. */
  show: 0.15,
  /** Outward speed allowed per metre of room left. */
  brake: 2.5,
  /** Waypoints stay this far inside. */
  inset: 100,
  /** Search radii for a street to put a moved waypoint on. */
  snap: [250, 800],
  /** No early warning within this distance of a waypoint that lies ahead. */
  goalQuiet: 150,
  /** Activities must keep every point this far inside. */
  activityInset: 10,
  text: {
    roam: { near: 'Edge of the city ahead', turn: 'Turning back into the city', halt: 'Stopping at the edge', walk: 'This is as far as you can go', out: 'Head back into the city' },
    race: { near: 'Edge of the course', turn: 'Turning back to the course', out: 'Head back to the course' },
  },
};
