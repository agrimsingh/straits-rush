import type { KitId, District, EdgeCtx, NameSource, Names, SrcBuilding, Vec2 } from './types';

/** On-disk format written by tools/bake.ts. Coordinates are integer decimetres. */
export interface CityFile {
  v: 1; release: string; bounds: [number, number, number, number];
  strs: string[];
  /** coarse far-field blocks outside coverage: [x, z, w, d, rot, h, residential] */
  far?: number[][];
  b: PackedBuilding[];
}
export interface PackedPart { i?: string; p: number[]; o?: number[][]; y: [number, number]; e: number[]; l?: number; rs?: string; rh?: number; a?: (string | 0)[]; n?: string; kit?: string; rd?: number; ra?: 0 | 1; fe?: number[] }
export interface PackedBuilding {
  i: string; p?: number[]; o?: number[][]; c: [number, number]; m: PackedPart[];
  h: number; q: number; t?: string; l?: number; n?: string; ns?: Names; u?: string; lu?: string; s?: string; y?: number;
  no?: string; st?: number; ad?: string; k?: number; ly?: number; a?: (string | 0)[]; d: number; g: number;
  kit?: string; ty?: string; cv?: number; ff?: number; pr?: number; ca?: number; er?: number;
  pl?: [number, number, string, number, number, Names | 0, number?, number?][];
}

export const DISTRICTS: District[] = ['other', 'marina-bay', 'gardens', 'cbd', 'civic', 'river', 'chinatown', 'tanjong-pagar', 'outram', 'bugis'];
export const SOURCES: NameSource[] = ['none', 'osm', 'overture', 'official', 'fitted'];

export function packRing(r: Vec2[]): number[] {
  const o: number[] = []; let px = 0, pz = 0;
  for (const q of r) { const x = Math.round(q[0] * 10), z = Math.round(q[1] * 10); o.push(x - px, z - pz); px = x; pz = z; }
  return o;
}
export function unpackRing(o: number[]): Vec2[] {
  const r: Vec2[] = []; let x = 0, z = 0;
  for (let i = 0; i < o.length; i += 2) { x += o[i]; z += o[i + 1]; r.push([x / 10, z / 10]); }
  return r;
}
function ringArea(r: Vec2[]) { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); }

export function decodeBuilding(f: CityFile, q: PackedBuilding): SrcBuilding {
  const S = (i: number) => (i > 0 ? f.strs[i] : null);
  const app = (a?: (string | 0)[]) => a ? { color: a[0] || undefined, mat: a[1] || undefined, roofColor: a[2] || undefined, roofMat: a[3] || undefined } : {};
  const parts = q.m.map((m) => {
    const edges: EdgeCtx[] = [];
    for (let i = 0; i < m.e.length; i += 4) edges.push({ abut: m.e[i], road: m.e[i + 1], roadClass: m.e[i + 2], street: S(m.e[i + 3]) });
    return { id: m.i ?? q.i, poly: unpackRing(m.p), holes: (m.o ?? []).map(unpackRing), y0: m.y[0], y1: m.y[1], levels: m.l, roofShape: m.rs, roofH: m.rh, name: m.n, kit: m.kit as KitId | undefined, roofDir: m.rd, roofAlong: m.ra === undefined ? undefined : m.ra ? 'along' as const : 'across' as const, frontEdges: m.fe, edges, ...app(m.a) };
  });
  const poly = q.p ? unpackRing(q.p) : parts[0].poly, holes = q.p ? (q.o ?? []).map(unpackRing) : parts[0].holes;
  const c: Vec2 = [q.c[0] / 10, q.c[1] / 10];
  return {
    id: q.i, poly, holes, c, tile: `${Math.floor(c[0] / 256)}_${Math.floor(c[1] / 256)}`, area: ringArea(poly),
    h: q.h, hSrc: q.q as 0 | 1 | 2, levels: q.l, name: q.n, names: q.ns, type: q.t ?? 'yes', use: q.u, landuse: q.lu, site: q.s, year: q.y,
    num: q.no, street: q.st ? f.strs[q.st] : undefined, addr: q.ad, construction: !!q.k, layer: q.ly, district: DISTRICTS[q.d] ?? 'other', ground: q.g, parts,
    kit: q.kit as KitId | undefined, typology: q.ty, conserved: !!q.cv, fiveFootWay: q.ff === undefined ? undefined : !!q.ff, progress: q.pr, conservation: q.ca ? f.strs[q.ca] : undefined, era: q.er ? f.strs[q.er] : undefined,
    places: q.pl?.map((p) => ({ x: p[0] / 10, z: p[1] / 10, name: p[2], cat: f.strs[p[3]], src: SOURCES[p[4]], names: p[5] || undefined, food: !!((p[6] ?? 0) & 1), brand: !!((p[6] ?? 0) & 2), cuisine: p[7] ? f.strs[p[7]] : undefined })),
    ...app(q.a),
  };
}
