// Which of render's shared scans each road surface samples, and how it is laid out.
import { layerDefs, scanDefs, scanIndex, type ScanName } from '../../../render/materials/pbr/catalog';
import type { SurfaceName } from '../kit/surfaces';
import { Zone, ZONE_VERTEX_PARS } from './zones';

/** Surface families named by looks. */
export const FAMILIES = ['asphalt', 'asphaltWorn', 'concrete', 'kerb', 'pavers', 'granite', 'cobble', 'timber', 'grass', 'soil', 'gravel', 'seawall', 'generic', 'grate', 'tactile'] as const;
export type LayerName = (typeof FAMILIES)[number];

/** How a surface is laid out. */
export const Lay = { tile: 0, scatter: 1, slab: 2, mixed: 3, kerb: 4, ashlar: 5, cover: 6, unit: 7, studs: 8, race: 9, none: 10 } as const;
export type Lay = (typeof Lay)[keyof typeof Lay];

interface Family { scan: ScanName; lay: Lay; /** metres of the earlier packed layer, so look overrides keep their proportion */ was: number; gain: number; normal: number }
const fam = (scan: ScanName, lay: Lay, was: number, gain = 1.2, normal = 1.1): Family => ({ scan, lay, was, gain, normal });
export const FAMILY: Record<LayerName, Family> = {
  // The even race scan matches photographed city tarmac best.
  asphalt: fam('asphalt-race', Lay.scatter, 2.5, 0.9, 1.1),
  asphaltWorn: fam('asphalt-worn', Lay.scatter, 3, 1.1, 1),
  concrete: fam('concrete-floor', Lay.scatter, 2.5, 1.1, 0.9),
  kerb: fam('kerb', Lay.kerb, 2.25, 1.4, 1.2),
  pavers: fam('paving', Lay.tile, 2, 1.2, 1.1),
  // Local granite is finer and quieter than the scan.
  granite: fam('granite-grain', Lay.slab, 4.3, 0.85, 0.8),
  cobble: fam('paving', Lay.tile, 2.6, 1.5, 1.5),
  timber: fam('timber', Lay.tile, 1.8, 1, 1),
  grass: fam('grass', Lay.scatter, 1.6, 1, 0.8),
  soil: fam('soil', Lay.scatter, 2, 1, 1),
  gravel: fam('gravel', Lay.scatter, 2, 1.1, 1.1),
  seawall: fam('stone', Lay.tile, 2.7, 1.3, 1.2),
  generic: fam('painted-metal', Lay.tile, 2, 1.2, 1),
  grate: fam('louvre', Lay.tile, 1.2, 1.2, 1),
  tactile: fam('concrete-white', Lay.studs, 0.6, 1, 0.5),
};

export interface ScanLook {
  scan?: ScanName; lay?: Lay; color?: [number, number, number]; rough?: number; normal?: number; contrast?: number; metres?: number;
  /** concrete that becomes drain cover slabs beside the hotel forecourt */ drain?: boolean;
  /** generic surface whose look follows the district */ local?: boolean;
  /** mixed only on the hotel forecourt */ forecourt?: boolean;
  /** laid as separate modelled slabs on Fullerton Road */ unit?: boolean;
}

const BUFF: [number, number, number] = [0.32, 0.225, 0.145];
const STONE_KERB: ScanLook = { scan: 'granite-grain', lay: Lay.kerb, color: [0.17, 0.15, 0.128], rough: 0.68, normal: 0.9, contrast: 1 };
const MIXED: ScanLook = { lay: Lay.mixed, color: BUFF, rough: 0.62 };
const ASHLAR: ScanLook = { scan: 'cast-stone', lay: Lay.ashlar, color: [0.36, 0.352, 0.33], rough: 0.7, normal: 1, contrast: 1.1, metres: 2.5 };
const OFF: ScanLook = { lay: Lay.none };

export const SCAN_LOOKS: Partial<Record<SurfaceName, ScanLook>> = {
  asphalt: { color: [0.102, 0.101, 0.099], rough: 0.84, normal: 1.1, contrast: 0.85, metres: 2 },
  asphaltFresh: { normal: 0.9, contrast: 1.1 },
  asphaltRace: { lay: Lay.race, color: [0.098, 0.097, 0.095], rough: 0.82, normal: 1.3, contrast: 1, metres: 2 },
  concreteBay: { scan: 'concrete-floor', metres: 2, normal: 0.5, contrast: 0.8 },
  cycleTrack: { normal: 0.6, contrast: 0.7 },
  concrete: { drain: true },
  concreteSlab: { contrast: 0.9 },
  kerb: { ...STONE_KERB, local: true },
  kerbStone: STONE_KERB,
  pavers: { local: true },
  paversRed: { local: true },
  granite: { ...MIXED, local: true, forecourt: true },
  graniteMixed: MIXED,
  graniteBuff: { unit: true, color: BUFF, rough: 0.62 },
  graniteDark: { unit: true, color: [0.1, 0.1, 0.1], rough: 0.6 },
  tile: { normal: 0.5, contrast: 0.7, metres: 1 },
  stone: ASHLAR,
  stoneAshlar: ASHLAR,
  steel: { scan: 'brushed-metal' },
  steelDark: { scan: 'steel-dark' },
  stainless: { scan: 'brushed-metal' },
  aluminium: { scan: 'aluminium' },
  galvanised: { scan: 'aluminium', contrast: 1.8 },
  terracotta: { scan: 'plaster', contrast: 1.5 },
  hedge: { scan: 'foliage', metres: 3.5 },
  plastic: OFF, signGreen: OFF, glassOpaque: OFF, glow: OFF, nightGlow: OFF,
};

/** Metres per repeat of the scan a look samples. */
export function scanMetres(name: SurfaceName, family: LayerName, metres?: number): number {
  const F = FAMILY[family], own = scanDefs[scanIndex(F.scan)].metres;
  return SCAN_LOOKS[name]?.metres ?? (metres ? (metres / F.was) * own : own);
}

const f = (v: number) => v.toFixed(4);
const arr = (type: string, name: string, items: string[]) => `const ${type} ${name}[${items.length}] = ${type}[${items.length}](${items.join(',')});`;

/** Scans the table refers to, compacted. */
const USED: number[] = [];
const slot = (s: ScanName) => { const l = scanDefs[scanIndex(s)].layer; let i = USED.indexOf(l); if (i < 0) i = USED.push(l) - 1; return i; };
const K_ = slot('kerb'), G_ = slot('granite-grain'), W_ = slot('concrete-barrier');
const code = (s: number, lay: number, flags = 0) => (s | (lay << 5) | flags) + '.0';

export const SCAN_VARY = 'flat varying vec4 vRdS;\nflat varying vec4 vRdI;\nflat varying vec4 vRdL;';

/**
 * One vec4 per surface: (code, gain rgb).
 * code = slot | lay << 5 | drain << 9 | local << 10 | forecourt << 11 | unit << 12
 */
export function scanVertexPars(names: readonly SurfaceName[], families: LayerName[], base: Float32Array): string {
  const items = names.map((n, i) => {
    const L = SCAN_LOOKS[n] ?? {}, F = FAMILY[families[i]], o = i * 16;
    const g = [0, 1, 2].map((k) => (L.color ? L.color[k] / Math.max(base[o + k], 1e-3) : 1));
    return `vec4(${code(slot(L.scan ?? F.scan), L.lay ?? F.lay, (L.drain ? 512 : 0) | (L.local ? 1024 : 0) | (L.forecourt ? 2048 : 0) | (L.unit ? 4096 : 0))},${g.map(f).join(',')})`;
  });
  const defs = USED.map((l) => layerDefs[l]);
  return `${arr('vec4', 'rdScanLut', items)}
${arr('vec4', 'RD_INV', defs.map((d) => `vec4(${d.albedo.map((a) => f(1 / a)).join(',')},${f(d.rough)})`))}
${arr('vec3', 'RD_CAV', defs.map((d) => `vec3(${d.layer}.0,${f(d.cavity[0])},${f(d.cavity[1])})`))}
${SCAN_VARY}${ZONE_VERTEX_PARS}`;
}

/**
 * Resolves the district look per vertex, because constant tables indexed per fragment are costly.
 * vRdS = (scan layer | lay << 6 | short course << 10, cavity, cavity gain, course tone); vRdL = (slab size, shift, age).
 */
export const SCAN_VERTEX = /* glsl */ `
  {
    vec4 sl = rdScanLut[id];
    vec4 zw = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    zw = instanceMatrix * zw;
    #endif
    vec2 zp = (modelMatrix * zw).xz;
    int zone = rdZone(zp), hc = int(sl.x + 0.5), sc = hc & 31, lay = (hc >> 5) & 15, zwr = (code >> 5) & 7, zk = (code >> 15) & 3;
    bool up = objectNormal.y > 0.7;
    vec4 za = RD_ZA[zone], zs = RD_ZS[zone], zb = RD_ZB[zone];
    vec3 gain = sl.yzw * (zwr == 0 ? za.rgb : zwr == 1 && zk != 1 ? RD_ZP[zone] : vec3(1.0));
    vec3 slab = vec3(0.6, 0.3, 0.5);
    float course = 0.0;
    if (zone == ${Zone.fullerton}) {
      // corridor frame of kit/fullerton: along and across the road
      vec2 cq = zp - vec2(0.0, -150.0), cu = normalize(vec2(90.0, -220.0));
      float along = dot(cq, cu), east = dot(cq, vec2(-cu.y, cu.x));
      bool fore = along > 70.0 && along < 162.0;
      if ((hc & 2048) != 0 && !(fore && east < -12.0)) {
        // plain grey slabs matching the modelled ones beside One Fullerton
        gain = vec3(0.8, 0.8, 0.82); lay = ${Lay.slab}; slab = vec3(0.9, 0.45, 0.5);
      } else if ((hc & 4096) != 0) lay = ${Lay.unit};
      else if ((hc & 512) != 0 && up && uv.x > -0.05 && uv.x < 0.95 && fore && east > -26.0 && east < -8.0) {
        sc = ${G_}; lay = ${Lay.cover}; vRdA.y = 1.8; vRdB.x = 0.62;
        gain = vec3(0.15 / 0.28, 0.148 / 0.268, 0.145 / 0.242);
      }
    } else if ((hc & 1024) != 0) {
      gain = zk == 1 ? RD_ZK[zone] : RD_ZP[zone];
      if (zk == 1) { sc = ${K_}; vRdA.yz = vec2(${f(1 / 1.6)}, 1.4); vRdB.x = 0.8; }
      else if (zk == 3) { lay = ${Lay.slab}; slab = zs.xyz; course = zb.w; }
      else if (zb.x > 0.0 && up) { sc = ${G_}; lay = ${Lay.slab}; slab = zb.xyz; course = zb.w; vRdA.y = ${f(1 / 0.9)}; vRdB.x = 0.78; }
    }
    if (zk == 2 && !up && sc != ${G_}) sc = ${W_};
    vRdCol.rgb *= gain;
    float age = zwr < 2 ? za.w : 1.0;
    vRdA.w *= mix(1.0, age, 0.6);
    vec3 cav = RD_CAV[sc];
    vRdS = vec4(cav.x + float(lay * 64 + (zone == ${Zone.orchard} ? 1024 : 0)), cav.yz, course);
    vRdI = RD_INV[sc];
    vRdL = vec4(slab, age);
  }`;
