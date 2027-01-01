// Evening light of The Pinnacle@Duxton: flats lit in pairs, gold crown fins, a brighter walkway and deeper recesses.
// It only acts after dusk.

const v4 = (a: number[]) => `vec4(${a.map((v) => v.toFixed(4)).join(', ')})`;
// share lit, gain, fill of each window, desaturation
const PL_A = [0.38, 1.35, 0.75, 0.2];
// crown gain, crown reach, band gain, core gain
const PL_B = [1.7, 7, 1.5, 1.8];
// wall tone, recess tone, wall warmth, gable windows
const PL_C = [1.25, 0.6, 0.15, 1.5];

const rnd = (a: number, b: number, c: number) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 13, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/**
 * Evening state of one window in the same layout as photoCell. Flats span two or three bays and tend to light together;
 * windows already seen lit keep their place.
 */
export function eveningCell(face: number, row: number, col: number, seen: readonly number[], dayTiles: number): number[] {
  const flat = Math.floor((col + (face % 2)) / 3);
  const fr = rnd(face, row, flat), own = rnd(face + 20, row, col);
  const hueR = rnd(face + 40, row, flat);
  const hue = hueR < 0.34 ? 0 : hueR < 0.72 ? 1 : hueR < 0.9 ? 2 : 3;
  const level = 0.45 + 0.55 * rnd(face + 60, row, col);
  if (seen[3] / 255 < 0.2) return [seen[0], seen[1], Math.max(seen[2], Math.round(level * 200)), seen[3]];
  // Ranks from 0.2 up, shared within a flat.
  const rank = 0.2 + 0.8 * Math.min(1, fr * 0.75 + own * 0.3);
  const tile = dayTiles + hue * 12 + Math.floor(own * 12);
  return [seen[0], tile, Math.round(level * 255), Math.round(rank * 255)];
}

export const PL_PARS = /* glsl */`
const vec4 PLK_A = ${v4(PL_A)}, PLK_B = ${v4(PL_B)}, PLK_C = ${v4(PL_C)};
float plGain(vec4 P) { return step(P.a, PLK_A.x * uLmOccupancy) * (1.2 + 2.6 * P.b * P.b) * PLK_A.y; }
vec3 plTone(vec3 c) {
  float l = dot(c, vec3(0.3, 0.6, 0.1));
  return mix(c, l * vec3(1.04, 1.0, 0.94), PLK_A.w);
}
`;
