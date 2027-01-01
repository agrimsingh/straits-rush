import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, NearestFilter, RGBAFormat, UnsignedByteType } from 'three';

/** A coarse height and reflectance map of the buildings around the camera, drawn from the city data. */

type V2 = [number, number];
type Rect = { minX: number; minZ: number; maxX: number; maxZ: number };
interface Shape { footprint: V2[]; holes?: V2[][]; height: number; minHeight?: number; kit?: string; appearance?: { colour?: string } }
interface Bld extends Shape { id: string; centroid?: V2; parts?: Shape[]; typology?: string; type?: string }
interface Tile { id: string; buildings: readonly Bld[]; green: readonly Shape[]; water?: readonly Shape[]; refs: readonly { layer: string; id: string; tile: string }[] }
export interface Geo {
  heightAt(x: number, z: number): number;
  tilesIn(r: Rect): string[];
  peekTile(id: string): Tile | undefined;
  loadTiles(ids: readonly string[]): Promise<Tile[]>;
  loadHiddenBuildings?(): Promise<readonly Bld[]>;
}

export const HM = 320, CELL = 5, SPAN = HM * CELL;

type RGB = [number, number, number];
/** Mean reflectance of whole facades, windows included, after the palettes of the building kits. */
const PAL: Record<string, string[]> = {
  glass: ['#6f8794', '#6e8a84', '#8c8474', '#7d8794', '#9a8a70', '#80908c'],
  concrete: ['#b8ae9a', '#a8a49a', '#c0b49c', '#a89880', '#bdb6a8', '#a89a88'],
  colonial: ['#d2c8ac', '#d0bc94', '#ccc8bc'],
  shophouse: ['#d0b48a', '#a9bca4', '#cc9a84', '#9fb4c2', '#d4b06c', '#c08c70'],
  condo: ['#c4bcae', '#b4b2ac', '#c8b49c', '#a8acac'],
  hdb: ['#cfc4b0', '#c8a890', '#b8c0b4', '#d0c098'],
  mall: ['#b0a898', '#9c9c98', '#b8a890'],
  utility: ['#9a9a96'],
};
const GROUND: RGB = [0.2, 0.19, 0.175], GRASS: RGB = [0.1, 0.16, 0.05];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [lin((n >> 16) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

function albedo(s: Shape, b: Bld): RGB {
  const kit = s.kit ?? b.kit ?? 'concrete', pal = PAL[kit] ?? PAL.concrete!;
  let c = rgb(pal[hash(b.id) % pal.length]!);
  const hex = s.appearance?.colour ?? b.appearance?.colour;
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) { const m = rgb(hex); c = [0.4 * c[0] + 0.6 * m[0], 0.4 * c[1] + 0.6 * m[1], 0.4 * c[2] + 0.6 * m[2]]; }
  // Windows and recesses take a share of every wall.
  const k = kit === 'glass' ? 0.9 : 0.7;
  return [c[0] * k, c[1] * k, c[2] * k];
}

export class CityMap {
  /** r roof height, g ground height, b highest roof nearby, a closeness to a building. */
  readonly height: DataTexture;
  /** rgb reflectance of walls, or of the ground where nothing stands. */
  readonly colour: DataTexture;
  x0 = 0; z0 = 0; ready = false; version = 0;
  private h = new Float32Array(HM * HM * 4);
  private hb = new Uint16Array(HM * HM * 4);
  private c = new Uint8Array(HM * HM * 4);
  private tiles = new Map<string, Tile>();
  private hidden: readonly Bld[] = [];
  private busy = false;
  private asked = '';
  private job: Generator<void> | null = null;
  private sliced = false;
  private index = new Map<string, Map<string, Bld>>();

  constructor(private geo: Geo, private track: (p: Promise<unknown>) => void = () => {}) {
    this.height = new DataTexture(this.hb, HM, HM, RGBAFormat, HalfFloatType);
    this.colour = new DataTexture(this.c, HM, HM, RGBAFormat, UnsignedByteType);
    for (const t of [this.height, this.colour]) { t.minFilter = t.magFilter = NearestFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = false; }
    if (geo.loadHiddenBuildings) track(geo.loadHiddenBuildings().then((l) => { this.hidden = l; this.asked = ''; }).catch(() => {}));
  }

  /** Keeps the map centred near (x, z). With `sliced`, a redraw of a map already shown is spread over several calls. */
  follow(x: number, z: number, sliced = false) {
    const cx = this.x0 + SPAN / 2, cz = this.z0 + SPAN / 2;
    const away = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    // A jump of the camera needs the new map at once.
    this.sliced = sliced && this.ready && away < 400;
    if (this.job) { this.advance(); return; }
    if (this.busy) return;
    if (this.ready && this.asked && away < 200) return;
    const snap = 80, x0 = Math.round(x / snap) * snap - SPAN / 2, z0 = Math.round(z / snap) * snap - SPAN / 2;
    this.asked = `${x0},${z0}`;
    const ids = this.geo.tilesIn({ minX: x0, minZ: z0, maxX: x0 + SPAN, maxZ: z0 + SPAN });
    const missing = () => {
      const out = new Set<string>();
      for (const id of ids) {
        const t = this.tile(id);
        if (!t) { out.add(id); continue; }
        for (const r of t.refs) if (r.layer === 'buildings' && !this.tile(r.tile)) out.add(r.tile);
      }
      return [...out];
    };
    if (!missing().length) { this.job = this.draw(x0, z0, ids); this.advance(); return; }
    this.busy = true;
    const load = async () => {
      for (let i = 0; i < 2; i++) { const m = missing(); if (!m.length) break; for (const t of await this.geo.loadTiles(m)) this.tiles.set(t.id, t); }
      this.job = this.draw(x0, z0, ids); this.advance();
    };
    this.track(load().catch(() => {}).finally(() => { this.busy = false; }));
  }

  private tile(id: string) {
    let t = this.tiles.get(id);
    if (!t && (t = this.geo.peekTile(id))) this.tiles.set(id, t);
    return t;
  }

  private advance() {
    const end = performance.now() + 1.5;
    while (this.job) {
      if (this.job.next().done) this.job = null;
      else if (this.sliced && performance.now() > end) return;
    }
  }

  private find(tile: string, id: string) {
    let m = this.index.get(tile);
    if (!m) {
      const t = this.tile(tile);
      if (!t) return undefined;
      this.index.set(tile, (m = new Map(t.buildings.map((b) => [b.id, b]))));
    }
    return m.get(id);
  }

  private *draw(x0: number, z0: number, ids: string[]): Generator<void> {
    const h = this.h, c = this.c;
    // Terrain varies slowly; sample it coarsely.
    const G = 8, n = HM / G + 1, coarse = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) coarse[j * n + i] = this.geo.heightAt(x0 + i * G * CELL, z0 + j * G * CELL);
    for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) {
      if (i === 0 && (j & 63) === 63) yield;
      const gi = i >> 3, gj = j >> 3, fx = ((i & 7) + 0.5) / G, fz = ((j & 7) + 0.5) / G, q = gj * n + gi;
      const g = (coarse[q]! * (1 - fx) + coarse[q + 1]! * fx) * (1 - fz) + (coarse[q + n]! * (1 - fx) + coarse[q + n + 1]! * fx) * fz;
      const k = (j * HM + i) * 4;
      h[k] = h[k + 1] = h[k + 2] = g; h[k + 3] = 0;
      c[k] = GROUND[0] * 255; c[k + 1] = GROUND[1] * 255; c[k + 2] = GROUND[2] * 255; c[k + 3] = 0;
    }
    yield;
    const seen = new Set<string>(), list: Bld[] = [];
    const add = (b: Bld | undefined) => { if (b && !seen.has(b.id)) { seen.add(b.id); list.push(b); } };
    for (const id of ids) {
      const t = this.tile(id);
      if (!t) continue;
      for (const s of t.water ?? []) if (s.footprint) this.fill(s, x0, z0, (k) => { c[k] = 12; c[k + 1] = 14; c[k + 2] = 14; });
      for (const s of t.green) if (s.footprint) this.fill(s, x0, z0, (k) => { c[k] = GRASS[0] * 255; c[k + 1] = GRASS[1] * 255; c[k + 2] = GRASS[2] * 255; });
      for (const b of t.buildings) add(b);
      for (const r of t.refs) if (r.layer === 'buildings' && !seen.has(r.id)) add(this.find(r.tile, r.id));
      yield;
    }
    for (const b of this.hidden) add(b);
    for (let n = 0; n < list.length; n++) {
      const b = list[n]!;
      if ((n & 63) === 63) yield;
      const at = b.centroid ?? b.footprint?.[0] ?? b.parts?.[0]?.footprint?.[0];
      if (!at) continue;
      const g = this.geo.heightAt(at[0], at[1]);
      for (const s of b.parts?.length ? b.parts : [b]) {
        if (!s.footprint?.length || !(s.height > 2)) continue;
        if (b.typology === 'canopy' || b.type === 'roof') continue;
        const top = g + s.height, col = albedo(s, b);
        this.fill(s, x0, z0, (k) => {
          if (top <= h[k]!) return;
          h[k] = top; c[k] = col[0] * 255; c[k + 1] = col[1] * 255; c[k + 2] = col[2] * 255; c[k + 3] = 255;
        });
      }
    }
    // Reach a few cells past each footprint, since modelled facades stray from the mapped outline.
    const R = 2, tmpH = new Float32Array(HM * HM), tmpA = new Float32Array(HM * HM);
    for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) {
      if (i === 0 && (j & 31) === 31) yield;
      let top = h[(j * HM + i) * 4 + 1]!, a = 0;
      for (let o = -R; o <= R; o++) {
        const k = (j * HM + Math.min(HM - 1, Math.max(0, i + o))) * 4;
        if (c[k + 3]) { top = Math.max(top, h[k]!); a = Math.max(a, 1 - Math.abs(o) / (R + 1)); }
      }
      tmpH[j * HM + i] = top; tmpA[j * HM + i] = a;
    }
    yield;
    for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) {
      if (i === 0 && (j & 31) === 31) yield;
      let top = h[(j * HM + i) * 4 + 1]!, a = 0;
      for (let o = -R; o <= R; o++) {
        const q = Math.min(HM - 1, Math.max(0, j + o)) * HM + i;
        if (tmpA[q]! > 0) { top = Math.max(top, tmpH[q]!); a = Math.max(a, Math.min(tmpA[q]!, 1 - Math.abs(o) / (R + 1))); }
      }
      h[(j * HM + i) * 4 + 2] = top; h[(j * HM + i) * 4 + 3] = a;
    }
    for (let i = 0; i < h.length; i++) {
      if ((i & 0xffff) === 0) yield;
      this.hb[i] = DataUtils.toHalfFloat(h[i]!);
    }
    this.height.needsUpdate = this.colour.needsUpdate = true;
    this.x0 = x0; this.z0 = z0; this.ready = true; this.version++;
  }

  private fill(s: Shape, x0: number, z0: number, put: (k: number) => void) {
    let lo = Infinity, hi = -Infinity, l = Infinity, r = -Infinity;
    for (const p of s.footprint) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); l = Math.min(l, p[0]); r = Math.max(r, p[0]); }
    if (hi < z0 || lo > z0 + SPAN || r < x0 || l > x0 + SPAN) return;
    const rings = s.holes?.length ? [s.footprint, ...s.holes] : [s.footprint];
    const j0 = Math.max(0, Math.ceil((lo - z0) / CELL - 0.5)), j1 = Math.min(HM - 1, Math.floor((hi - z0) / CELL - 0.5));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * CELL;
      xs.length = 0;
      for (const ring of rings) for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const p = ring[a]!, q = ring[b]!;
        if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
      xs.sort((m, n) => m - n);
      for (let e = 0; e + 1 < xs.length; e += 2) {
        const i0 = Math.max(0, Math.ceil((xs[e]! - x0) / CELL - 0.5)), i1 = Math.min(HM - 1, Math.floor((xs[e + 1]! - x0) / CELL - 0.5));
        for (let i = i0; i <= i1; i++) put((j * HM + i) * 4);
      }
    }
  }

  dispose() { this.job = null; this.height.dispose(); this.colour.dispose(); }
}
