// Character of the street surfaces in each part of the city. Shared by the uber material and the wear layer.
import { STRETCH, inStretch } from './stretch';

export const Zone = { bay: 0, cbd: 1, civic: 2, heritage: 3, orchard: 4, older: 5, fullerton: 6 } as const;
export type Zone = (typeof Zone)[keyof typeof Zone];

export interface ZoneStyle {
  /** Multipliers on the shared albedo. */
  asphalt: [number, number, number];
  paving: [number, number, number];
  kerb: [number, number, number];
  /** Granite slab size in metres and the offset of alternate rows. */
  slab: [number, number, number];
  /** Brightness of the course laid across the path every few metres. */
  course: number;
  /** Age of the surfaces, 0 new .. 1.5 old. */
  age: number;
  /** Concrete paving laid by the shader, or null to keep the scanned blocks: [length, width, row offset]. */
  blocks: [number, number, number] | null;
  /** Density of decal families. */
  repairs: number; cracks: number; grime: number; leaves: number; stains: number;
}

export const ZONES: ZoneStyle[] = [
  // Marina Bay and the Gardens: new, cool, large-format
  { asphalt: [0.95, 0.96, 0.98], paving: [1.06, 1.07, 1.1], kerb: [1.04, 1.05, 1.07], slab: [0.9, 0.45, 0.5], course: 0.72, age: 0.7, blocks: [0.6, 0.3, 0.5], repairs: 0.6, cracks: 0.5, grime: 0.8, leaves: 0.8, stains: 0.6 },
  // CBD: grey granite in running bond with darker cross courses
  { asphalt: [1, 1, 1], paving: [0.97, 0.98, 1], kerb: [0.95, 0.95, 0.96], slab: [0.6, 0.3, 0.5], course: 0.55, age: 1, blocks: [0.4, 0.2, 0.5], repairs: 1, cracks: 0.9, grime: 1.1, leaves: 0.7, stains: 1.1 },
  // Civic district: warm stone under old trees
  { asphalt: [1.02, 1.01, 0.99], paving: [1.08, 1.0, 0.9], kerb: [1.0, 0.97, 0.92], slab: [0.6, 0.6, 0], course: 0.7, age: 1, blocks: [0.4, 0.4, 0], repairs: 0.9, cracks: 1, grime: 0.9, leaves: 1.7, stains: 0.8 },
  // Chinatown, the river and Tanjong Pagar: older, warmer, busier
  { asphalt: [1.05, 1.03, 1.0], paving: [1.02, 0.97, 0.93], kerb: [0.93, 0.91, 0.87], slab: [0.45, 0.3, 0.5], course: 0.75, age: 1.3, blocks: null, repairs: 1.4, cracks: 1.4, grime: 1.3, leaves: 0.8, stains: 1.6 },
  // Orchard: flamed grey granite in 450 mm strips of mixed lengths (URA Annex D). A negative shift selects that layout.
  { asphalt: [0.98, 0.98, 0.98], paving: [1.04, 1.02, 1.0], kerb: [1.0, 1.0, 1.0], slab: [0.9, 0.45, -1], course: 0.6, age: 0.8, blocks: [0.9, 0.45, -1], repairs: 0.7, cracks: 0.6, grime: 1, leaves: 1.2, stains: 1 },
  // Outram, Bugis and Kallang: harder used
  { asphalt: [1.07, 1.06, 1.04], paving: [0.96, 0.95, 0.93], kerb: [0.9, 0.89, 0.86], slab: [0.6, 0.3, 0.5], course: 0, age: 1.35, blocks: null, repairs: 1.5, cracks: 1.6, grime: 1.3, leaves: 1, stains: 1.3 },
  // Fullerton Road, fitted by hand
  { asphalt: [1, 1, 1], paving: [1, 1, 1], kerb: [1, 1, 1], slab: [0.6, 0.3, 0.5], course: 1, age: 1, blocks: null, repairs: 1, cracks: 1, grime: 1, leaves: 1, stains: 1 },
];

const OF: Record<string, Zone> = {
  'marina-bay': Zone.bay, 'gardens-by-the-bay': Zone.bay, cbd: Zone.cbd, 'civic-district': Zone.civic,
  chinatown: Zone.heritage, 'singapore-river': Zone.heritage, 'tanjong-pagar': Zone.heritage, orchard: Zone.orchard,
  outram: Zone.older, bugis: Zone.older, kallang: Zone.older,
};
export const zoneOf = (district: string): Zone => OF[district] ?? Zone.older;

/** Coarse map of the road data's districts, so the shader needs no extra attribute. Rows run north to south. */
const X0 = -2720, Z0 = -2240, CELL = 160, NX = 32;
const MAP = [
  '44444444444442555555555555555555',
  '44444444444422555555555555555555',
  '44444444444422255555555555555555',
  '44444444444222225555555555555555',
  '34444444442222225555550555555555',
  '33334444432222225555500555555555',
  '33333333333222222220000055555555',
  '33333333333332222200000000555555',
  '33333333333333222220000000550005',
  '33333333333333222220000000000000',
  '33333333333333332120000000000000',
  '55533333333333331111000000000000',
  '55555555333333311111000000000000',
  '55555555333333111110000000000000',
  '55555555533333111100000000000000',
  '55555555533333111000000000000000',
  '55555555533333110000000000000000',
  '55555555333333330000000000000000',
  '55555553333333333000000000000000',
  '55555553333333333000000000000000',
  '55555533333333333300000000000000',
  '55555533333333333330000000000000',
  '55555333333333333000000000000000',
  '55533333333333333300000000000000',
  '55533333333333333300000000000000',
  '55533333333333333300000000000000',
  '53333333333333333330000000000000',
  '53333333333333333330000000000000',
  '33333333333333333333000000000000',
  '33333333333333333333000000000000',
];

export function zoneAt(x: number, z: number): Zone {
  if (inStretch(x, z)) return Zone.fullerton;
  const i = Math.min(NX - 1, Math.max(0, Math.floor((x - X0) / CELL))), j = Math.min(MAP.length - 1, Math.max(0, Math.floor((z - Z0) / CELL)));
  return +MAP[j][i] as Zone;
}

const f = (v: number) => v.toFixed(3);
const v3 = (a: number[]) => `vec3(${a.map(f).join(',')})`;
const v4 = (a: number[]) => `vec4(${a.map(f).join(',')})`;
const table = (t: string, n: string, items: string[]) => `const ${t} ${n}[${items.length}] = ${t}[${items.length}](${items.join(',')});`;

/** Eight cells of three bits per int. */
const packed = MAP.flatMap((r) => [0, 1, 2, 3].map((k) => String([...r.slice(k * 8, k * 8 + 8)].reduce((a, c, i) => a | (+c << (i * 3)), 0))));
const S = STRETCH ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

/** Looked up per vertex; constant tables indexed per fragment are costly. */
export const ZONE_VERTEX_PARS = /* glsl */ `
${table('vec4', 'RD_ZA', ZONES.map((z) => v4([...z.asphalt, z.age])))}
${table('vec3', 'RD_ZP', ZONES.map((z) => v3(z.paving)))}
${table('vec3', 'RD_ZK', ZONES.map((z) => v3(z.kerb)))}
${table('vec4', 'RD_ZS', ZONES.map((z) => v4([...z.slab, 0])))}
${table('vec4', 'RD_ZB', ZONES.map((z) => v4([...(z.blocks ?? [0, 0, 0]), z.course])))}
${table('int', 'RD_ZMAP', packed)}
int rdZone(vec2 p) {
  if (p.x > ${f(S.minX)} && p.x < ${f(S.maxX)} && p.y > ${f(S.minZ)} && p.y < ${f(S.maxZ)}) return ${Zone.fullerton};
  ivec2 c = clamp(ivec2(floor((p - vec2(${f(X0)}, ${f(Z0)})) / ${f(CELL)})), ivec2(0), ivec2(${NX - 1}, ${MAP.length - 1}));
  return (RD_ZMAP[c.y * 4 + (c.x >> 3)] >> ((c.x & 7) * 3)) & 7;
}
`;
