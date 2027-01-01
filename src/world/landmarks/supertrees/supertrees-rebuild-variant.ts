// Lighting balance of the rebuilt Supertrees at night, in the display units of supertrees-fit.ts.
export const VARIANT = {
  /** cone gain, cone paleness, cone hot spot, cone rim tint */
  a: [1.1, 0.65, 0.8, 0.2],
  /** branch gain, branch falloff, branch saturation, branches in front of the cone */
  b: [1.05, 2.6, 0.8, 0.85],
  /** trunk gain, trunk contrast, leaf saturation, share of the shared trunk image */
  c: [1.1, 1.05, 1.0, 0.0],
  /** trunk falloff with height, rim light on trunks, pool contrast, near trunk gain */
  d: [0.6, 1.0, 0.75, 0.9],
  /** far side of the canopy, show colour on branches, share of lamps lit, rib gain */
  e: [0.6, 0.25, 0.15, 1.1],
  /** column gain, overgrowth of columns, scale of the trunk image, trunk tint */
  f: [1.0, 0.6, 0.9, 0.05],
  /** silver branch gain, silver cone gain, silver trunk gain, far trunk gain */
  g: [0.8, 0.7, 0.9, 1.05],
  /** cone rise, cone foot light, branch floor, cone boost */
  h: [0.5, 0.3, 0.05, 1.5],
};
