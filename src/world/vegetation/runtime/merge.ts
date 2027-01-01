/** Merge every part of a LOD into one vertex stream for the shared instanced material. */
import { LOD_DISTANCES, type PlantKind } from '../core/catalog';
import type { PlantLod, PlantModel } from '../core/model';
import { BIG_LAYER, visRemap } from './grade';
import { HERO_CODE } from './hero';

export const KINDS = Object.keys(LOD_DISTANCES) as PlantKind[];
export const hasImpostor = (k: PlantKind) => k === 'tree' || k === 'palm';

export interface LayerInfo { layer: number; rough: number; kind: number /* 0 bark repeat, 1 bark clamp, 2 leaf */ }
export interface MergedLod {
  count: number; tris: number;
  position: Float32Array; normal: Int8Array; uv: Float32Array; tint: Uint8Array; wind: Uint8Array;
  part: Uint8Array; index: Uint16Array | Uint32Array;
}
export interface PreparedModel {
  species: string; variant: number; height: number; crown: number; clearHeight: number;
  min: [number, number, number]; max: [number, number, number];
  sway: number; branchSway: number; centre: number; radius: number; bias: number;
  lods: MergedLod[];
  hero?: boolean;
  /** The replaced model, drawn only inside reserved stretches. */
  kept?: boolean;
  /** Comes from an overriding definition. */
  grown?: boolean;
  /** Its crown cards follow the layout that near leaf sprays replace. */
  sprays?: boolean;
  /** Form of a model made for one stretch; only instances that name it draw it. */
  site?: string;
  /** One-based index of the hero look of the main foliage atlas. */
  look?: number;
  /** Levels finer than this have not been loaded; their entries hold only a triangle count. */
  held?: number;
}

/** Per left-out level, [atlas, triangles] of each part. */
export type HeldLevels = [string, number][][];

/**
 * Early hero-b bakes darkened levels 2 and 3 (tint x0.72, visibility x0.85) to offset a shadow bug
 * that is now fixed. Recognise exactly that signature and undo it. Later bakes keep visibility at full
 * range and apply their own measured tint gains, which must pass through untouched.
 */
function undoFarCompensation(src: PlantLod[], layers: Record<string, LayerInfo>): PlantLod[] {
  const stat = (l: PlantLod) => {
    let top = 0, sum = 0, n = 0;
    for (const p of l.parts) if (p.atlas === 'hero-b/leaves' && layers[p.atlas]?.kind === 2) {
      const t = p.geometry.tint;
      for (let i = 0; i < p.geometry.vertexCount * 4; i += 4) { top = Math.max(top, t[i + 3]); sum += t[i + 1]; n++; }
    }
    return { top, mean: n ? sum / n : 0 };
  };
  if (src.length < 3) return src;
  const ref = stat(src[1]);
  // The old bakes left LOD1 at the same tint as LOD0.
  if (ref.top < 250 || Math.abs(stat(src[0]).mean / ref.mean - 1) > 0.04) return src;
  return src.map((l, i) => {
    if (i < 2) return l;
    const s = stat(l), k = s.mean / ref.mean;
    if (Math.abs(s.top - 217) > 3 || Math.abs(k - 0.72) > 0.04) return l;
    return { parts: l.parts.map((p) => {
      if (layers[p.atlas]?.kind !== 2) return p;
      const tint = p.geometry.tint.map((v, j) => Math.min(255, Math.round(v / ((j & 3) === 3 ? 0.85 : 0.72))));
      return { ...p, geometry: { ...p.geometry, tint } };
    }) };
  });
}

export function prepareModel(m: PlantModel, kind: PlantKind, layers: Record<string, LayerInfo>, hero = false, held: HeldLevels = []): PreparedModel {
  const cls = KINDS.indexOf(kind);
  const centre = Math.max(0, (m.min[1] + m.max[1]) / 2);
  const rx = Math.max(-m.min[0], m.max[0]), rz = Math.max(-m.min[2], m.max[2]), ry = Math.max(m.max[1] - centre, centre - m.min[1]);
  const radius = Math.hypot(rx, ry, rz);
  const bias = hero ? Math.min(0.35, Math.max(0.03, radius * 0.025)) : Math.min(0.8, Math.max(0.04, radius * 0.05));
  let src: PlantLod[] = [...held.map(() => ({ parts: [] })), ...m.lods].slice(0, hero ? 4 : 3);
  if (hero && !held.length) src = undoFarCompensation(src, layers);
  while (src.length < 3) src = [...src, src[src.length - 1]];
  const hist = new Uint32Array(256);
  let nh = 0;
  for (const p of src[0].parts) if (layers[p.atlas]?.kind === 2) for (let i = 0; i < p.geometry.vertexCount * 4; i += 4) {
    hist[p.geometry.tint[i + 3]]++; nh++;
  }
  const remap = hero ? null : visRemap(hist, nh);
  const lut = remap && Uint8Array.from({ length: 256 }, (_, i) => Math.round(remap(i / 255) * 255));
  const lods = src.map((l: PlantLod, lod): MergedLod => {
    const parts = l.parts.filter((p) => layers[p.atlas] && p.geometry.index.length);
    if (lod < held.length) return { count: 0, tris: held[lod].reduce((t, [a, n]) => t + (layers[a] ? n : 0), 0), position: new Float32Array(0), normal: new Int8Array(0), uv: new Float32Array(0), tint: new Uint8Array(0), wind: new Uint8Array(0), part: new Uint8Array(0), index: new Uint16Array(0) };
    let n = 0, ni = 0;
    for (const p of parts) { n += p.geometry.vertexCount; ni += p.geometry.index.length; }
    const g: MergedLod = {
      count: n, tris: ni / 3, position: new Float32Array(n * 3), normal: new Int8Array(n * 4), uv: new Float32Array(n * 2),
      tint: new Uint8Array(n * 4), wind: new Uint8Array(n * 4), part: new Uint8Array(n * 4),
      index: n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni),
    };
    let vo = 0, io = 0;
    for (const { atlas, geometry: s } of parts) {
      const L = layers[atlas], c = s.vertexCount;
      g.position.set(s.position.subarray(0, c * 3), vo * 3);
      g.uv.set(s.uv.subarray(0, c * 2), vo * 2);
      g.tint.set(s.tint.subarray(0, c * 4), vo * 4);
      g.wind.set(s.wind.subarray(0, c * 4), vo * 4);
      for (let i = 0; i < c; i++) {
        const o = (vo + i) * 4;
        for (let k = 0; k < 3; k++) g.normal[o + k] = Math.round(Math.max(-1, Math.min(1, s.normal[i * 3 + k])) * 127);
        if (lut && L.kind === 2) g.tint[o + 3] = lut[g.tint[o + 3]];
        g.part[o] = L.layer; g.part[o + 1] = Math.round(Math.min(1, Math.max(0, L.rough)) * 255); g.part[o + 2] = L.kind; g.part[o + 3] = hero ? HERO_CODE + (cls < 2 ? 0 : 4) + lod : cls * 4 + lod;
      }
      for (let i = 0; i < s.index.length; i++) g.index[io + i] = s.index[i] + vo;
      vo += c; io += s.index.length;
    }
    return g;
  });
  if (!lods[held.length]?.count) throw new Error(`empty model ${m.species}`);
  for (let i = held.length + 1; i < lods.length; i++) if (!lods[i].count) {
    const prev = lods[i - 1], part = prev.part.slice();
    for (let k = 3; k < part.length; k += 4) part[k] = hero ? HERO_CODE + (cls < 2 ? 0 : 4) + i : cls * 4 + i;
    lods[i] = { ...prev, part };
  }
  return { species: m.species, variant: m.variant, height: m.height, crown: m.crown, clearHeight: m.clearHeight, min: m.min, max: m.max, sway: m.sway || 0, branchSway: m.branchSway || 0, centre, radius, bias, lods, hero, look: hero ? Math.max(0, ...(held[0]?.map((h) => h[0]) ?? src[0].parts.map((p) => p.atlas)).map((a) => (layers[a]?.kind === 2 ? layers[a].layer - BIG_LAYER + 1 : 0))) : 0, ...(held.length ? { held: held.length } : {}) };
}

export function transferables(m: PreparedModel): ArrayBuffer[] {
  const s = new Set<ArrayBuffer>();
  for (const l of m.lods) for (const a of [l.position, l.normal, l.uv, l.tint, l.wind, l.part, l.index]) s.add(a.buffer as ArrayBuffer);
  return [...s];
}
