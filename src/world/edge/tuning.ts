// Tunables for the in-world edge. Metres and sRGB colours.

export const EDGE_VIS = {
  /** Outer distance of each detail level at medium. */
  lod: [30, 85, 260],
  /** Detail distance scale by quality level (low, medium, high, ultra). */
  lodScale: [0.7, 1, 1.4, 1.8],
  /** Metres the camera moves before the visible set is rebuilt. */
  refresh: 4,
  /** Most instances drawn at once. */
  capacity: 1600,
  /** Instances nearer than this cast sun shadows. */
  shadow: 70,
  /** Culling cell size. */
  cell: 48,

  roam: {
    /** Length of one stretch that keeps a single treatment. */
    zone: 150,
    /** Half-height hoarding beside each road crossing. */
    splay: 14,
    /** Metres of water barrier beside a crossing. */
    wing: 4,
    /** Longest gap worth filling. */
    minRun: 1.2,
    /** Spacing of lit marker buoys and of boom sections. */
    buoyEvery: 48,
    /** How far a boom bows between buoys. */
    bow: 1.6,
    /** Cones stand this far inside the line. */
    coneInset: 2.2,
    /** Advance warning sign distance inside the line. */
    advance: 28,
    /** Clearance kept inside the edge of a deck. */
    deckInset: 0.5,
    /** Largest step between neighbouring samples of one surface. */
    deckStep: 0.45,
    /** Spacing of site gates along hoarding. */
    gateEvery: 70,
    /** Width from which a crossing gets the larger layout. */
    major: 11,
  },
  race: {
    /** Closure setback behind a barrier the trackside kit already drew. */
    setback: 2.6,
    /** Clearance kept from any drivable surface. */
    margin: 0.6,
    /** Clearance kept around racing lines and rails. */
    lineMargin: 2.2,
    /** Clearance around glide corridors. */
    glideMargin: 4,
    /** Height of the volume a prop occupies. */
    headroom: 4.8,
    /** Least distance between two closures. */
    spacing: 22,
    /** Most closures per course. */
    maxClosures: 28,
    /** Widest closure. */
    maxWidth: 22,
    /** Height difference allowed between course and side street. */
    step: 1.6,
    /** Shortest gap in the barriers worth filling. */
    minGap: 2,
    /** Clearance kept from spectators. */
    crowd: 3.5,
    /** Clearance kept from trackside chevron boards. */
    boards: 4,
    /** A kit barrier this close covers the wall. */
    cover: 1.6,
  },
  /** Road vehicles vanish this far in front of and behind a free-roam closure and fade in beyond. */
  traffic: { front: 5, back: 7, fade: 10, level: 3 },
  /** Spacing of beacons along a closure. */
  beaconEvery: 6,

  color: {
    red: 0xb23a30,
    white: 0xcfcbc2,
    cone: 0xd2502c,
    amber: 0xffa21e,
    yellow: 0xc99a2e,
    frame: 0xc4a030,
    buoy: 0xd2a62c,
    boom: 0xd08a2a,
    fence: 0x3d5a48,
    hoard: 0xc9c6bd,
    navy: 0x2c3a55,
    concrete: 0x9a968d,
    galv: 0x9a9fa3,
    steel: 0x55595d,
    rubber: 0x2a2a2a,
  },
};
