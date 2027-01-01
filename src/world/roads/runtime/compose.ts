import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { inRect, tileRect } from '../kit/geom';
import type { LayerDef, Lod, PropDef, PropInstance, Quality, TileBuild, TileCtx } from '../kit/layer';
import { mergeMeshes, MeshBuilder, type MeshData } from '../kit/mesh';
import { RacePass } from '../race/tile';
import { PaintClip } from './paint-clip';
import { chunkRole, DETAIL, DETAIL_BUDGET, KERB, packChunks, SWAP, type ChunkedMesh } from './chunks';

/** TileBuild with per-chunk detail split out, when `Composer.chunked` is set. */
export interface ChunkedBuild extends TileBuild { chunks?: ChunkedMesh[] }

/** Runs layer generators for one tile and merges their output per channel. */
export class Composer {
  readonly props = new Map<string, PropDef>();
  private inited = false;
  private failed = new Set<string>();
  private propCache = new Map<string, MeshData | null>();
  private race: RacePass;
  private paint: PaintClip;
  constructor(readonly city: City, readonly clear: Clearance, readonly layers: LayerDef[], readonly quality: Quality = 'high') {
    for (const l of layers) for (const p of l.props ?? []) this.props.set(p.id, p);
    this.race = new RacePass(city, clear);
    this.paint = new PaintClip(clear);
  }
  /** A failing layer is switched off so the rest of the city still draws. */
  strict = false;
  /** Pack LOD0 detail into per-chunk ranges (see chunks.ts). */
  chunked = false;
  private guard(id: string, f: () => void) {
    try { f(); } catch (e) { if (this.strict) throw e; this.failed.add(id); console.error(`[roads] layer ${id} failed`, e); }
  }
  propMesh(id: string, lod: Lod): MeshData | null {
    const key = id + lod;
    if (!this.propCache.has(key)) {
      const def = this.props.get(id), m = new MeshBuilder();
      this.propCache.set(key, def && def.build(m, lod) !== false && m.triCount ? m.build() : null);
    }
    return this.propCache.get(key)!;
  }
  build(tx: number, tz: number, lod: Lod): ChunkedBuild {
    const B = DETAIL_BUDGET[this.quality] ?? DETAIL_BUDGET.high, chunk = this.chunked && lod === 0;
    if (!this.inited) { this.inited = true; for (const l of this.layers) this.guard(l.id, () => l.init?.(this.city, this.clear)); }
    const rect = tileRect(tx, tz), builders = new Map<string, MeshBuilder>();
    const out: ChunkedBuild = { meshes: new Map(), instances: [], lights: [], emitted: [], stats: {} };
    const total = () => { let t = 0; for (const b of builders.values()) t += b.triCount; return t; };
    const race = this.race.tile(rect, lod), done: [string, MeshData][] = [];
    const clip = this.paint.touches(rect);
    let into = builders;
    const mesh = (ch = 'solid') => { let b = into.get(ch); if (!b) into.set(ch, (b = new MeshBuilder())); return b; };
    for (const l of this.layers) {
      if (lod > (l.maxLod ?? 2) || this.failed.has(l.id)) continue;
      const t0 = performance.now(), before = total();
      for (const b of builders.values()) b.reset().use(0);
      const ctx: TileCtx = {
        city: this.city, clear: this.clear, lod, quality: this.quality, tx, tz, rect, mesh,
        payload: <T>() => (this.city.data.layers[l.id] ?? undefined) as T | undefined,
        owns: (x, z) => inRect(rect, x, z),
        light: (e) => out.lights.push(e),
        note: lod === 0 ? (o) => (out.objects ??= []).push(o) : undefined,
        plant: (p) => (out.planting ??= []).push(p),
        emit: (data) => out.emitted.push({ layer: l.id, data }),
        prop: (p: PropInstance, kind = 'props') => {
          const def = this.props.get(p.prop);
          if (!def || lod > (def.maxLod ?? 1)) return false;
          if (kind && this.clear.blocked(kind, p.x, p.z, def.radius, p.y, p.y + def.height)) return false;
          if (def.mode === 'instance') { out.instances.push(p); return true; }
          const g = this.propMesh(p.prop, lod);
          if (!g) return false;
          const put = (ch: string, d: MeshData) => { const b = mesh(ch); b.use(0, p.tint ?? 0xffffff).place(p.x, p.y, p.z, p.heading, ...(p.scale ?? [1, 1, 1])).append(d); b.reset().use(0); };
          if (def.near ?? def.height < 1.4) { put('solid:near', g); return true; }
          const ch = def.castShadow === false || (this.chunked && def.height < B.shadowMin) ? 'solid:flat' : 'solid';
          const low = chunk && g.index.length / 3 >= B.autoTris ? this.propMesh(p.prop, 1) : null;
          if (low && low.index.length < g.index.length / 2) { put(ch + ':close', g); put(ch + ':far', low); }
          else put(ch, g);
          return true;
        },
      };
      let own = 0;
      const raced = race?.filters(l.id) ? race : null, clipped = clip && (l.id === 'markings' || l.id === 'wear');
      if (raced || clipped) into = new Map();
      this.guard(l.id, () => l.build(ctx));
      if (into !== builders) {
        for (const [ch, b] of into) if (b.triCount) {
          own += b.triCount;
          let g = raced ? raced.filter(l.id, ch, b.build()) : b.build();
          if (clipped) g = this.paint.clip(g);
          done.push([ch, g]);
        }
        into = builders;
      }
      out.stats[l.id] = { tris: total() - before + own, ms: performance.now() - t0 };
    }
    if (race) this.guard('race', () => {
      const t0 = performance.now(), g = race.build();
      if (g) { done.push(['solid:flat', g]); out.stats.race = { tris: g.index.length / 3, ms: performance.now() - t0 }; }
    });
    for (const [ch, b] of builders) if (b.triCount) done.push([ch, b.build()]);
    for (const [ch, g] of done) {
      if (!g.index.length) continue;
      // Far tiles cast no shadows, so surfaces sharing the uber material collapse into one mesh.
      let name = ch;
      if (lod > 0) {
        const r = chunkRole(ch);
        if (r?.role === 'close' && done.some(([c]) => c === r.base + ':far')) continue;
        if (r) name = r.base.replace(/:kerb$/, '');
        if (name === 'solid:flat' || name === 'solid:near') name = 'solid';
      } else if (!this.chunked) {
        const r = chunkRole(ch);
        if (r?.role === 'far') continue;
        if (r?.role === 'close') name = r.base.replace(/:kerb$/, '');
      }
      const prev = out.meshes.get(name);
      out.meshes.set(name, prev ? mergeMeshes([prev, g]) : g);
    }
    if (chunk) {
      const bases = new Set<string>();
      for (const ch of out.meshes.keys()) { const r = chunkRole(ch); if (r) bases.add(r.base); }
      const take = (ch: string) => { const m = out.meshes.get(ch); out.meshes.delete(ch); return m; };
      out.chunks = [];
      const pending: Record<string, MeshData> = {}, swaps: Record<string, { kind: number; near?: MeshData; far?: MeshData }> = {}, kerbs: typeof swaps = {};
      for (const base of bases) {
        if (base.endsWith(':kerb')) { kerbs[base.slice(0, -5)] = { kind: KERB, near: take(base + ':close'), far: take(base + ':far') }; continue; }
        const near = take(base + ':near'), close = take(base + ':close'), far = take(base + ':far');
        // Small detail shares the shadowless mesh of its material when there is one.
        const host = base.endsWith(':flat') || !(bases.has(base + ':flat') || bases.has(base + ':flat:kerb') || out.meshes.has(base + ':flat')) ? base : base + ':flat';
        if (near && host !== base) (pending[host] = near);
        else if (near) pending[base] = near;
        swaps[base] = { kind: SWAP, near: close, far };
      }
      for (const base of new Set([...Object.keys(swaps), ...Object.keys(kerbs), ...Object.keys(pending)])) {
        const parts = [];
        if (pending[base]) parts.push({ kind: DETAIL, near: pending[base] });
        if (swaps[base]?.near || swaps[base]?.far) parts.push(swaps[base]);
        if (kerbs[base]) parts.push(kerbs[base]);
        if (!parts.length) continue;
        const onlyDetail = parts.length === 1 && parts[0].kind === DETAIL && !out.meshes.has(base);
        out.chunks.push(packChunks(base, !onlyDetail, rect.minX, rect.minZ, take(base), parts));
      }
    }
    return out;
  }
}
