// Night levels of the URA Centre. Multipliers apply to every emitter of their kind.
// Fitted to eleven 2023 night photos: the colonnade is the brightest part (about 2.5 times the granite, warm),
// the louvred tiers are darker than the granite with about a tenth lit, and about one tower window in five is lit.
export const NIGHT = {
  lit: 1, glow: 1, lamp: 1, light: 1.2,
  /** Share of tower windows lit. */
  share: 0.22,
  /** Light level of a lit tower window. */
  win: 0.85,
  /** Glow of the photographed lit tower windows. */
  litwin: 0.7,
  /** Faint neutral fill that keeps the granite readable after dark. */
  fill: 0.012,
  /** Light behind the few lit runs of the podium louvres. */
  screen: 0.4,
  /** Share of podium glazing lit at distant LODs. */
  screenShare: 0.1,
  /** Faint cool light in the unlit runs, so the glass keeps its teal. */
  dusk: 0.07,
  /** Glow of the photographed teal glazing. */
  glass: 0.1,
  /** Colour the coated glass lends to the rooms behind it. */
  cast: '#a6d4cc',
  /** Strength of the downlight washes in the colonnade. */
  wash: 0.4,
  /** Glow of the photographed interiors behind the street-level glazing. */
  room: 0.6,
  /** Scale of the lit runs on the tower's northwest end. */
  end: 1.1,
  /** Second variant: a more open approach and slightly stronger light. */
  open: false,
};
