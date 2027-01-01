/** Limits for the phone version. The whole page, graphics included, aims for about 1 GB. */
export const PHONE_BUDGET = {
  /** Peak of the page and graphics processes together. */
  totalMB: 1000,
  /** Longest edge of an ordinary texture. Shared atlases may reach `atlas`. */
  texture: { max: 512, atlas: 2048 },
};

/** Pixel ratio the phone renderer starts from. */
export const PHONE_PIXEL_RATIO = 1.5;
