/**
 * Appearance of individual stalls, read from photographs of Maxwell Food Centre.
 * Each entry: stall number, palette, flags.
 * r rectangular sign, p photos on the sign, b tall menu board, f mirrored frontage,
 * l bare bulbs, t text menu, n no menu strip, c panelled counter, o open counter, g lit counter panel.
 */
const SEEN = `5 6 p, 6 3, 7 1, 10 1, 11 1, 14 5 l, 19 3, 20 7 p, 21 0, 26 0 p, 35 1, 39 22 r, 40 1, 41 2 p,
45 2 r, 46 4 p b o t, 47 5 c, 49 7 p, 50 21, 52 1 p, 53 13 l g, 54 12 n c, 56 3, 57 3, 58 14, 60 3 p, 61 2 p, 65 15,
66 17 f n, 67 5, 74 1, 77 20, 83 18, 84 1, 85 3, 86 2, 87 0 p b o, 88 6 p, 90 16, 91 3, 92 3 b, 94 5, 95 2, 96 1, 99 18`;

export interface Look { pal: number; has: (flag: string) => boolean }
export const LOOKS = new Map<number, Look>();
for (const e of SEEN.split(',')) {
  const [n, pal, ...fl] = e.trim().split(' '), flags = fl.join('');
  LOOKS.set(Number(n), { pal: Number(pal), has: (f) => flags.includes(f) });
}

/** Stalls photographed open or shuttered. */
export const SEEN_OPEN = [49, 51, 52, 53, 55, 56, 57, 58, 59, 60, 61, 62, 63, 69, 70, 71, 72, 88, 90, 91, 92, 21, 22, 24];
export const SEEN_SHUT = [19, 20, 25, 26, 45, 65, 67, 89];
