// Deterministic layout of the sign atlas, shared by gen (worker) and view (main thread).

export const ATLAS = 2048;
export type Px = [x: number, y: number, w: number, h: number];

const LABEL_W = 146, LABEL_H = 60, LABEL_COLS = 14, LABEL_TOP = 1028;
export const MAX_SIGNS = LABEL_COLS * 17;
export const labelPx = (i: number): Px => [(i % LABEL_COLS) * LABEL_W, LABEL_TOP + Math.floor(i / LABEL_COLS) * LABEL_H, LABEL_W, LABEL_H];

export const AD_COUNT = 6;
export const adPx = (i: number): Px => [(i % AD_COUNT) * 336, 0, 336, 504];

export const FIXED = {
  header: [0, 508, 256, 160],
  notice: [0, 672, 256, 352],
  map: [256, 508, 320, 512],
  live: [576, 508, 256, 384],
  taxi: [832, 508, 320, 248],
  taxiStop: [1152, 508, 320, 248],
  generic: [576, 896, 256, 128],
  board: [1480, 730, 24, 24],
} satisfies Record<string, Px>;

/** UV rect [u0, v0, u1, v1], inset against mip bleeding. Canvas textures keep flipY off. */
export const uvOf = ([x, y, w, h]: Px, inset = 2) => [(x + inset) / ATLAS, (y + h - inset) / ATLAS, (x + w - inset) / ATLAS, (y + inset) / ATLAS];
export const signUv = (i: number | undefined) => uvOf(labelPx(i !== undefined && i < MAX_SIGNS - 1 ? i : MAX_SIGNS - 1));

/** Service number tiles, one per distinct number. */
export const SVC = { x: 832, y: 760, w: 48, h: 37, cols: 25, max: 175 };
export const svcPx = (i: number): Px => [SVC.x + (i % SVC.cols) * SVC.w, SVC.y + Math.floor(i / SVC.cols) * SVC.h, SVC.w, SVC.h];

/** Street banners hung from lamp columns. */
export const BANNERS = 5;
export const bannerPx = (i: number): Px => [1520 + (i % BANNERS) * 104, 508, 104, 248];

/** The most common service numbers, which get their own tile. */
export function serviceList(signs: { services: string[] }[]): string[] {
  const n = new Map<string, number>();
  for (const s of signs) for (const v of s.services) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, SVC.max).map((q) => q[0]);
}
