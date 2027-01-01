// Night colours of the Fullerton group in sRGB 0..255, midway between measurements from 2023 street photos
// and late-2026 photos of the east front. One Fullerton's come from street and passage photos.
import { Vector4 } from 'three';

const COLOURS: Record<string, [number, number, number]> = {
  // Colonnade.
  foot: [224, 202, 178], colLow: [172, 136, 108], colMid: [139, 110.5, 89], colUp: [129, 101.5, 82], wall: [183, 141, 107],
  wallLow: [160, 123, 95], ceil: [230, 198, 157], win: [221, 197, 157], winLow: [154, 127, 102], parapet: [205, 187, 170],
  // Entablature and attic.
  arch: [117, 93, 77], frieze: [104, 79.5, 65], cornice: [182.5, 149, 120], lip: [227, 202, 175], attic: [66, 55.5, 49.5],
  // Terrace storey and mansard.
  balustrade: [134, 119, 97.5], terrace: [106, 88.5, 71], terWin: [213.5, 189, 140], eave: [180, 157, 121], tiles: [35, 26, 24],
  dormer: [61, 52, 47],
  // Upper storey.
  pier: [201, 180, 158], pierFoot: [243, 229, 206.5], upFrieze: [88, 79, 72.5], upCornice: [130, 114, 102], upWin: [127, 110.5, 95.5],
  band: [66, 60, 57.5], sign: [229, 230, 183],
  // Base and fittings.
  base: [64, 54.5, 47.5], lamp: [255, 249, 235], wing: [155, 122, 96],
  // One Fullerton. The glazing colours offset the cool cast of the baked pass, so lit halls read neutral white.
  clad: [110, 106, 100], soffit: [108, 101, 90], eaveGlow: [215, 170, 140], glass: [138.9, 125.5, 113.4], glassDark: [40.4, 37.9, 36.1],
  shop: [150, 132, 108], drop: [160, 164, 150], letter: [255, 252, 246], led: [190, 190, 190], frame: [122, 123, 121],
  fascia: [100, 99, 99],
};

const KNOBS: Record<string, number> = {
  // Strength of directional relief, occlusion, beam shaping and falloff under the eave.
  relief: 1.2, shade: 1.2, contrast: 1.2, shape: 1,
  // Share of the authored light's variation kept, variation between bays, and the hot column feet.
  keep: 0.4, vary: 0.15, flare: 1,
  // Share of windows lit: upper and lower loggia, terrace, upper storey.
  litShare: 0.95, lowShare: 0.8, terShare: 0.5, upShare: 0.75,
  grounds: 0.5,
  glassShare: 0.5, glassMix: 0.7, oneKeep: 0.9,
  // Undoes the contrast and saturation of the night grade.
  calA: 0.8, calB: 1.15, calC: 1.05,
};

const NAMES = Object.keys(COLOURS);
export const NC = NAMES.length;
export function col(n: string) {
  const i = NAMES.indexOf(n);
  if (i < 0) throw new Error(`fullerton-fit: no colour ${n}`);
  return `uFfC[${i}].rgb`;
}
export function knob(n: string) {
  if (!(n in KNOBS)) throw new Error(`fullerton-fit: no setting ${n}`);
  return KNOBS[n].toFixed(3);
}

const lin = (v: number) => Math.pow(v / 255, 2.2);
export const fullertonFitU = { uFfC: { value: NAMES.map((n) => { const [r, g, b] = COLOURS[n]; return new Vector4(lin(r), lin(g), lin(b), 1); }) } };
