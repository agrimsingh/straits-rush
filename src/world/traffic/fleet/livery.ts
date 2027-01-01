/** Paint mixes and operator liveries. Colours are sRGB hex. */

export const L_CHECK = 1;     // paintC region becomes a checker of paintC and paintB
export const L_BANDS = 2;     // legacy SBS-style sweep livery on buses // paintB unused: keep body paint

export const L_POLICE = 8;    // stripes drawn by the shader
export const L_ROOF = 4;      // contrast roof in paintB

export interface Livery {
  name: string;
  a: number; metal: number;
  b?: number; c?: number;
  /** Rim finish: 0 silver, 1 dark, 2 two-tone, 3 hubcap. */
  rim?: number;
  decal?: number; decalColor?: number;
  flags?: number;
  weight?: number;
  /** Keeps full saturation. */
  rich?: boolean;
}

// Decal slot ids in the text atlas.
export const D = { none: 0, comfort: 1, grabcab: 2, transcab: 3, strides: 4, prime: 5, police: 6, sgbus: 7, scdf: 8, owner: 9, grab: 10, panda: 11, sbst: 12, smrt: 13, tts: 14, gas: 15 } as const;

const car = (name: string, a: number, metal: number, weight: number, rim = 0): Livery => ({ name, a, metal, weight, rim });

export const PRIVATE: Livery[] = [
  car('pearl white', 0xe4e4e0, 0.15, 13, 2),
  car('solid white', 0xdedfdd, 0.0, 6, 0),
  car('silver', 0xa9adb1, 0.75, 11, 0),
  car('light grey', 0x8b9196, 0.5, 6, 1),
  car('gunmetal', 0x5a5e63, 0.7, 9, 2),
  car('black', 0x101113, 0.35, 11, 2),
  car('dark blue', 0x21335c, 0.6, 7, 0),
  car('blue', 0x30508e, 0.6, 6, 0),
  car('red', 0x982222, 0.4, 7, 1),
  car('maroon', 0x5e1c21, 0.6, 4, 0),
  car('champagne', 0xb3a68d, 0.6, 4, 0),
  car('bronze', 0x786048, 0.6, 3, 2),
  car('dark green', 0x31493c, 0.6, 3.5, 1),
  car('sky blue', 0x82a1b9, 0.4, 3.5, 1),
  car('orange', 0xb8622a, 0.4, 2, 1),
  car('teal', 0x30696c, 0.5, 2.5, 2),
  car('sage', 0x7d8b78, 0.3, 2, 1),
  { ...car('white two-tone', 0xe0e0dc, 0.1, 2.5, 1), b: 0x141416, c: 0x141416, flags: L_ROOF },
  { ...car('red two-tone', 0x962424, 0.3, 1.5, 1), b: 0x141416, c: 0x141416, flags: L_ROOF },
  { ...car('yellow two-tone', 0xc4a12c, 0.2, 1, 1), b: 0x141416, c: 0x141416, flags: L_ROOF },
];

export const TAXI: Livery[] = [
  { name: 'comfortdelgro blue', a: 0x1647b0, metal: 0.2, decal: D.comfort, decalColor: 0xffffff, rim: 2, weight: 50 },
  { name: 'comfortdelgro yellow', a: 0xeec022, metal: 0.05, decal: D.comfort, decalColor: 0x1d3f9c, rim: 1, weight: 12 },
  { name: 'grabcab green', a: 0x106a56, metal: 0.45, decal: D.grabcab, decalColor: 0xffffff, rim: 1, weight: 10 },
  { name: 'transcab red', a: 0xa41a1e, metal: 0.15, decal: D.transcab, decalColor: 0xffffff, rim: 3, weight: 7 },
  { name: 'strides premier silver', a: 0xb4b6b8, metal: 0.7, decal: D.strides, decalColor: 0xc42a2a, rim: 3, weight: 8 },
  { name: 'strides premier maroon', a: 0x3a1a20, metal: 0.55, decal: D.strides, decalColor: 0xe0403a, rim: 1, weight: 6 },
  { name: 'prime copper', a: 0xb88675, metal: 0.6, decal: D.prime, decalColor: 0x3b2a26, rim: 3, weight: 6 },
  { name: 'prime black', a: 0x121214, metal: 0.35, decal: D.prime, decalColor: 0xd9b39a, rim: 1, weight: 1.5 },
];

export const VAN: Livery[] = [
  car('van white', 0xe2e2de, 0, 70, 3), car('van silver', 0xa8acb0, 0.6, 22, 3), car('van blue', 0x2a437c, 0.3, 4, 3), car('van black', 0x151517, 0.2, 4, 1),
];
const goods = (name: string, a: number, b: number, weight: number, ink = 0xf0f0ec): Livery => ({ name, a, metal: 0.05, b, c: b, weight, rim: 3, decal: D.owner, decalColor: ink });
export const LORRY: Livery[] = [
  goods('lorry white', 0xe2e2de, 0xc4c6c4, 40, 0x1a1c20), goods('lorry white blue', 0xe2e2de, 0x1f58a8, 18, 0x1a1c20), goods('lorry blue', 0x1c58b0, 0x9a9c9c, 14),
  goods('lorry yellow', 0xe8ae00, 0x8a8c8c, 10, 0x1a1c20), goods('lorry green', 0x2f8244, 0xb0b2ae, 8), goods('lorry red', 0xbc1c16, 0xb8b8b4, 10),
];
export const POLICE: Livery[] = [{ name: 'police', a: 0xe8e8e6, metal: 0.05, b: 0x17308c, c: 0xc0181c, decal: D.police, decalColor: 0x111111, rim: 0, flags: L_POLICE }];
export const AMBULANCE: Livery[] = [
  { name: 'scdf blue', a: 0xe6e6e4, metal: 0.05, b: 0x1f3c9e, c: 0xf0b81a, decal: D.scdf, decalColor: 0xc02020, rim: 0, weight: 3, flags: L_CHECK },
  { name: 'scdf checker', a: 0xe6e6e4, metal: 0.05, b: 0x2448b0, c: 0xf2c01e, decal: D.scdf, decalColor: 0xc02020, rim: 0, weight: 1, flags: L_CHECK },
];
// matched to the median of about thirty photographs of buses in service
const LUSH = 0x8ac814;
export const BUS: Livery[] = [
  { name: 'lush SBST', a: LUSH, metal: 0, rich: true, b: 0xc9cdd0, c: 0x1a1a1a, decal: D.sbst, decalColor: 0x101010, rim: 4 },
  { name: 'lush SMRT', a: LUSH, metal: 0, rich: true, b: 0xc9cdd0, c: 0x1a1a1a, decal: D.smrt, decalColor: 0x101010, rim: 4 },
  { name: 'lush TTS', a: LUSH, metal: 0, rich: true, b: 0xc9cdd0, c: 0x1a1a1a, decal: D.tts, decalColor: 0x101010, rim: 4 },
  { name: 'lush GAS', a: LUSH, metal: 0, rich: true, b: 0xc9cdd0, c: 0x1a1a1a, decal: D.gas, decalColor: 0x101010, rim: 4 },
  { name: 'sbs legacy', a: 0xe6e4e2, metal: 0, b: 0x6e2a78, c: 0xd8301e, decal: D.sbst, decalColor: 0xc8281e, rim: 4, flags: L_BANDS },
];
// a = bike paint, b = jacket, c = box
export const RIDER: Livery[] = [
  { name: 'grab', a: 0x2a2c30, metal: 0.4, b: 0x1f8a3c, c: 0x1c9440, decal: D.grab, decalColor: 0xffffff, weight: 30 },
  { name: 'grab white', a: 0xd8d8d4, metal: 0.2, b: 0x23883e, c: 0x22923f, decal: D.grab, decalColor: 0xffffff, weight: 14 },
  { name: 'grab red', a: 0xa01818, metal: 0.3, b: 0x1f8a3c, c: 0x1c9440, decal: D.grab, decalColor: 0xffffff, weight: 10 },
  { name: 'panda', a: 0x1c1c1e, metal: 0.3, b: 0xc8245e, c: 0xd02a64, decal: D.panda, decalColor: 0xffffff, weight: 18 },
  { name: 'panda silver', a: 0x9a9da2, metal: 0.6, b: 0x2a2a2c, c: 0xd02a64, decal: D.panda, decalColor: 0xffffff, weight: 10 },
  { name: 'commuter', a: 0x23407a, metal: 0.5, b: 0x30343a, c: 0x202020, weight: 9 },
  { name: 'commuter 2', a: 0xc9c9c6, metal: 0.3, b: 0x8a7a64, c: 0x202020, weight: 9 },
];
export const EBIKE: Livery[] = [
  { name: 'ebike grab', a: 0x303236, metal: 0.3, b: 0x1f8a3c, c: 0x1c9440, decal: D.grab, decalColor: 0xffffff, weight: 5 },
  { name: 'ebike panda', a: 0xb03020, metal: 0.3, b: 0xc8245e, c: 0xd02a64, decal: D.panda, decalColor: 0xffffff, weight: 4 },
  { name: 'ebike plain', a: 0x8a6a2a, metal: 0.3, b: 0x5a6a7a, c: 0x303030, weight: 3 },
];

export const LIVERIES: Livery[] = [];
export interface LiveryRange { start: number; cdf: number[] }
function range(list: Livery[]): LiveryRange {
  const start = LIVERIES.length, total = list.reduce((s, l) => s + (l.weight ?? 1), 0);
  let acc = 0;
  const cdf = list.map((l) => { LIVERIES.push(l); acc += (l.weight ?? 1) / total; return acc; });
  return { start, cdf };
}
export const RANGES = {
  private: range(PRIVATE), taxi: range(TAXI), van: range(VAN), police: range(POLICE),
  ambulance: range(AMBULANCE), bus: range(BUS), rider: range(RIDER), ebike: range(EBIKE), lorry: range(LORRY),
};
export function pickLivery(r: LiveryRange, u: number) {
  for (let i = 0; i < r.cdf.length; i++) if (u < r.cdf[i]) return r.start + i;
  return r.start + r.cdf.length - 1;
}
