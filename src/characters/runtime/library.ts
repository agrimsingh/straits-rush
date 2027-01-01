/** Assembles characters of a set into one batch. */
import { pickLod, type CharacterDef, type CharacterPart, type CharMesh, type LodName, type PartLod, type TintName } from '../shared/format';
import { CharBatch, type Resident } from './batch';
import { buildLevel, type Piece, type Placement } from './build';
import type { Img } from './image';
import { loadSet, type LoadedSet } from './loader';
import { baseTints, parseHex } from './match';
import { measureCut, type Cut } from './standin';
import { builtinProp, PROP_COLORS, PROP_KINDS, type PropKind } from './props';
import { TextureBank } from './textures';

export interface PropRes { r: Resident; base: Partial<Record<TintName, number>> }
export interface Figure {
  def: CharacterDef;
  lods: Partial<Record<LodName, Resident>>;
  base: Partial<Record<TintName, number>>;
  props: Partial<Record<PropKind, PropRes>>;
  cut?: Cut | null;
}
export interface LibraryOptions { size: number; surfSize: number; layers: number; items: number; verts: number; indices: number; rich?: boolean; castShadow?: boolean; aniso?: number; scale?: number;
  /** Footprint per texture key, overriding `scale`. */
  scales?: Map<string, number>;
  /** Streamed libraries free what was used least recently to make room. */
  evict?: boolean; sharedScale?: number;
  /** Footprint of shared prop textures. */
  propScale?: number;
  /** Also load the shared utensil set. */
  extraProps?: boolean }

export const EXTRA_PROPS = 'motion-props';
let extraSet: Promise<LoadedSet | null> | null = null;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
/** Next frame, or soon after when frames are not running. */
const nextFrame = () => new Promise<void>((r) => { const t = setTimeout(r, 50); if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });

export function piecesOf(set: LoadedSet, def: CharacterDef, lod: LodName) {
  const out: { part: CharacterPart; l: PartLod }[] = [];
  for (const id of def.parts ?? []) { const part = set.parts.get(id), l = part && pickLod(part, lod); if (part && l) out.push({ part, l }); }
  return out;
}
/** The level name actually available closest to `want` for the whole character. */
export function levelFor(set: LoadedSet, def: CharacterDef, want: LodName): LodName | null {
  const ps = piecesOf(set, def, want).filter((p) => !p.part.prop);
  if (!ps.length) return null;
  const main = ps.reduce((a, b) => (b.l.tris > a.l.tris ? b : a));
  return (Object.keys(main.part.lods) as LodName[]).find((k) => main.part.lods[k] === main.l) ?? want;
}

/**
 * Share texture space. Textures only coarser levels use get a quarter of the area; when that still
 * overflows, the later characters shrink first.
 */
export function planTextures(set: LoadedSet, chars: CharacterDef[], lods: LodName[], layers: number) {
  const rank = new Map<string, number>();
  for (const c of chars) {
    const ls = [...new Set(lods.map((w) => levelFor(set, c, w)))].filter((l): l is LodName => !!l);
    ls.forEach((l, i) => { for (const p of piecesOf(set, c, l)) rank.set(p.l.tex, Math.min(i, rank.get(p.l.tex) ?? 9)); });
  }
  const out = new Map<string, number>(), room = Math.max(1, layers - 0.25);
  let area = 0;
  const tight = rank.size > room;
  for (const [k, r] of rank) { const s = !tight || r === 0 ? 1 : r === 1 ? 0.5 : 0.25; out.set(k, s); area += s * s; }
  for (const [from, to] of [[1, 0.5], [0.5, 0.25]] as const) for (const k of [...out.keys()].reverse()) {
    if (area <= room) return out;
    if (out.get(k) === from) { out.set(k, to); area -= from * from - to * to; }
  }
  return out;
}

export class Library {
  readonly batch: CharBatch;
  readonly tex: TextureBank;
  readonly shared: Partial<Record<PropKind, PropRes>> = {};
  private placed = new Map<string, Promise<Placement | null>>();
  private built = new Map<string, Promise<Resident | null>>();
  private refs = new Map<string, { n: number; at: Placement | null }>();
  private held = new Map<Resident, { key: string; tex: string[]; used: number; fig: Figure; lod: LodName }>();
  private loading = new Map<string, Promise<boolean>>();
  private failed = new Set<string>();
  private retry = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Longest main-thread slice spent building a streamed level. */
  worstBuild = 0;
  private ran = 0;
  /** Clock for eviction, advanced by the owner. */
  now = 0;
  /** Levels used within this many ticks are kept. */
  keep = 30;
  private propCache = new Map<string, Promise<PropRes | null>>();
  gone = false;

  constructor(readonly set: LoadedSet, readonly o: LibraryOptions, private paced = false) {
    this.tex = new TextureBank(o.size, o.layers, o.surfSize, o.aniso ?? 4);
    this.batch = new CharBatch(this.tex, o.items, o.verts, o.indices, o);
  }
  private async pace() { if (this.paced) await tick(); }
  /** One heavy step per tick, so several arrivals don't land in the same frame. */
  private serial<T>(fn: () => T): Promise<T> {
    const run = async () => {
      if (this.paced) await (performance.now() - this.ran < 12 ? nextFrame() : tick());
      const t = performance.now();
      try { return fn(); } finally { this.ran = performance.now(); this.worstBuild = Math.max(this.worstBuild, performance.now() - t); }
    };
    const job = this.queue.then(run);
    this.queue = job.catch(() => null);
    return job;
  }

  private place(key: string, scale?: number) {
    let p = this.placed.get(key);
    if (!p) {
      p = (async () => {
        const k = scale ?? this.o.scales?.get(key) ?? this.o.scale ?? 1, d = await this.set.texture(key, Math.max(64, this.o.size * k), Math.max(64, this.o.surfSize * k));
        if (!d || this.gone) return null;
        const t = this.set.set.textures[key]!;
        if (this.o.evict) return this.serial(() => {
          if (this.gone) return null;
          let at = this.tex.add(t, d);
          while (!at && this.evictOne()) at = this.tex.add(t, d);
          return at ?? this.tex.add(t, d, 0.5);
        });
        await this.pace();
        if (this.gone) return null;
        return this.tex.add(t, d) ?? this.tex.add(t, d, 0.5);
      })();
      this.placed.set(key, p);
    }
    return p;
  }

  private async pieces(list: { part: CharacterPart; l: PartLod }[]): Promise<Piece[] | null> {
    const got = await Promise.all(list.map(async ({ part, l }) => {
      const [mesh, at] = await Promise.all([this.set.mesh(l.mesh), this.place(l.tex)]);
      return mesh && at ? { mesh, part, tex: this.set.set.textures[l.tex]!, at } : null;
    }));
    return got.every(Boolean) ? (got as Piece[]) : null;
  }

  level(def: CharacterDef, lod: LodName): Promise<Resident | null> {
    const list = piecesOf(this.set, def, lod).filter((p) => !p.part.prop);
    if (!list.length) return Promise.resolve(null);
    const key = list.map((p) => `${p.part.id}:${p.l.mesh}:${p.l.tex}`).join('|');
    let r = this.built.get(key);
    if (!r) {
      r = (async () => {
        try {
          const ps = await this.pieces(list);
          if (!ps || this.gone) return null;
          await this.pace();
          return this.gone ? null : this.batch.add(buildLevel(ps));
        } catch { return null; }
      })();
      this.built.set(key, r);
    }
    return r;
  }

  private prop(part: CharacterPart, lod: LodName) {
    let r = this.propCache.get(part.id);
    if (!r) {
      r = (async () => {
        try {
          const l = pickLod(part, lod);
          if (l && this.o.propScale) void this.place(l.tex, this.o.propScale);
          if (l && this.o.evict) {
            // Props stay for good, so their texture is pinned.
            const ref = this.refs.get(l.tex) ?? { n: 0, at: null }; ref.n++; this.refs.set(l.tex, ref);
            void this.place(l.tex, 0.25);
          }
          const ps = l && (await this.pieces([{ part, l }]));
          if (!ps || this.gone) return null;
          const res = this.batch.add(buildLevel(ps));
          return res ? { r: res, base: baseTints([part]) } : null;
        } catch { return null; }
      })();
      this.propCache.set(part.id, r);
    }
    return r;
  }

  private extraTex = new Map<string, Promise<Placement | null>>();
  private async foreign(set: LoadedSet, part: CharacterPart, lod: LodName): Promise<PropRes | null> {
    try {
      const l = pickLod(part, lod); if (!l) return null;
      const t = set.set.textures[l.tex]!;
      let at = this.extraTex.get(l.tex);
      if (!at) { at = set.texture(l.tex, 128).then((d) => (d && !this.gone ? this.tex.add(t, d) : null)); this.extraTex.set(l.tex, at); }
      const [mesh, a] = await Promise.all([set.mesh(l.mesh), at]);
      if (!mesh || !a || this.gone) return null;
      const r = this.batch.add(buildLevel([{ mesh, part, tex: t, at: a }]));
      return r ? { r, base: baseTints([part]) } : null;
    } catch { return null; }
  }

  /** Props any character may hold: the set's unassigned prop parts, then plain stand-ins. */
  async loadProps(lod: LodName = 'near', plain = false) {
    const owned = new Set(this.set.set.characters.flatMap((c) => c.parts ?? []));
    const n = 16, img: Img = { w: n, h: n, data: new Uint8Array(n * n * 4) };
    for (let i = 0; i < n * n; i++) {
      const c = parseHex(PROP_COLORS[Math.floor((i % n) / 4) + Math.floor(i / n / 4) * 4]) ?? 0x808080;
      img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
    }
    const at = this.tex.add({ albedo: '' }, { albedo: img, normal: null, orm: null });
    const mine = (k: PropKind) => this.set.set.parts.find((p) => p.prop === k && !owned.has(p.id));
    // Utensils and tools ship once beside the sets that lack them.
    if (plain) {
      // Stand-ins now, authored props when they arrive.
      for (const k of PROP_KINDS) if (at) this.shared[k] = this.standIn(k, at) ?? undefined;
    }
    const extra = this.o.extraProps && !mine('spoon') ? await (extraSet ??= loadSet(EXTRA_PROPS, true)) : null;
    for (const k of PROP_KINDS) {
      const own = mine(k), more = !own && extra ? extra.set.parts.find((p) => p.prop === k) : undefined;
      if (plain && !own && !more) continue;
      let r = own ? await this.prop(own, lod) : more ? await this.foreign(extra!, more, lod) : null;
      if (this.gone) return;
      if (!r && at && !plain) r = this.standIn(k, at);
      if (r) this.shared[k] = r;
    }
  }

  private standIn(k: PropKind, at: Placement): PropRes | null {
    const { mesh, part } = builtinProp(k);
    const r = this.batch.add(buildLevel([{ mesh, part, tex: { albedo: '' }, at }]));
    return r ? { r, base: baseTints([part]) } : null;
  }

  async figure(def: CharacterDef, lods: LodName[]): Promise<Figure | null> {
    const f: Figure = { def, lods: {}, base: baseTints((def.parts ?? []).map((i) => this.set.parts.get(i)).filter((p): p is CharacterPart => !!p && !p.prop)), props: {} };
    for (const want of lods) {
      const lv = levelFor(this.set, def, want);
      if (!lv || f.lods[lv]) continue;
      const r = await this.level(def, lv);
      if (r) f.lods[lv] = r;
    }
    const got = Object.keys(f.lods) as LodName[];
    if (!got.length) return null;
    if (def.colors && !def.recolor) {
      const ms = await Promise.all(piecesOf(this.set, def, got[got.length - 1]!).filter((p) => !p.part.prop).map((p) => this.set.mesh(p.l.mesh)));
      f.cut = measureCut(ms.filter((m) => !!m));
    }
    for (const id of def.parts ?? []) {
      const p = this.set.parts.get(id);
      if (p?.prop) { const r = await this.prop(p, 'near'); if (r) f.props[p.prop] = r; }
    }
    return f;
  }

  /** A figure with nothing loaded yet. */
  shell(def: CharacterDef): Figure {
    return { def, lods: {}, base: baseTints((def.parts ?? []).map((i) => this.set.parts.get(i)).filter((p): p is CharacterPart => !!p && !p.prop)), props: {}, cut: def.cut ?? null };
  }

  /** Mark a level as wanted now. */
  touch(r: Resident | undefined) { const h = r && this.held.get(r); if (h) h.used = this.now; }

  private evictOne() {
    let old: Resident | null = null, t = this.now - this.keep;
    for (const [r, h] of this.held) if (h.used < t) { t = h.used; old = r; }
    if (!old) return false;
    const h = this.held.get(old)!;
    this.held.delete(old); this.built.delete(h.key); delete h.fig.lods[h.lod];
    this.batch.remove(old);
    for (const k of h.tex) this.unref(k);
    return true;
  }
  private unref(k: string) {
    const r = this.refs.get(k);
    if (r && --r.n <= 0) { this.refs.delete(k); this.placed.delete(k); if (r.at) this.tex.release(r.at); }
  }
  /** Whether asking for this level now would start a load. */
  canStream(f: Figure, lod: LodName) {
    if (f.lods[lod]) return false;
    const id = `${f.def.id}/${lod}`;
    return !this.loading.has(id) && !this.failed.has(id) && !((this.retry.get(id) ?? -1) > this.now);
  }
  get pending() { return this.loading.size; }
  get resident() { return this.held.size; }
  /** Resolves once nothing is loading. */
  async idle() { while (this.loading.size) await Promise.all(this.loading.values()); }

  private tightPool?: boolean;
  /** Whether the set's shared atlases would take most of the pool. */
  private get crowded() {
    if (this.tightPool === undefined) {
      const sh = this.o.sharedScale ?? 1, n = Object.values(this.set.set.textures).filter((t) => t.shared && t.normal).length;
      this.tightPool = n * sh * sh > this.o.layers * 0.5;
    }
    return this.tightPool;
  }
  private footprint(k: string, scale: number) {
    const t = this.set.set.textures[k], sh = this.o.sharedScale ?? 1;
    if (!t?.shared) return scale;
    // Shared strand cards carry less than a shared body atlas.
    if (t.alphaTest && (!t.normal || this.crowded)) return sh / 2;
    return sh;
  }

  /** Load one level of a shell on demand. `scale` is its share of a texture layer's side. */
  stream(f: Figure, lod: LodName, scale: number): Promise<boolean> {
    const id = `${f.def.id}/${lod}`;
    if (f.lods[lod]) return Promise.resolve(true);
    const cur = this.loading.get(id);
    if (cur) return cur;
    if (this.failed.has(id)) return Promise.resolve(false);
    const job = (async () => {
      await null;
      const list = piecesOf(this.set, f.def, lod).filter((p) => !p.part.prop);
      const tex = [...new Set(list.map((p) => p.l.tex))];
      for (const k of tex) { const r = this.refs.get(k) ?? { n: 0, at: null }; r.n++; this.refs.set(k, r); }
      try {
        // Issue every read in one tick so a packed set answers with one range request.
        const meshes = list.map((p) => this.set.mesh(p.l.mesh));
        const ats = tex.map((k) => this.place(k, this.footprint(k, scale)));
        const [ms, as] = await Promise.all([Promise.all(meshes), Promise.all(ats)]);
        tex.forEach((k, i) => { const r = this.refs.get(k); if (r) r.at = as[i] ?? null; });
        if (this.gone) return false;
        if (!list.length || ms.some((m) => !m)) { this.failed.add(id); throw 0; }
        if (as.some((a) => !a)) throw 0;
        await this.serial(() => {
          if (this.gone) throw 0;
          const b = buildLevel(list.map((p, i) => ({ mesh: ms[i]!, part: p.part, tex: this.set.set.textures[p.l.tex]!, at: as[tex.indexOf(p.l.tex)]! })));
          if (!f.cut) f.cut = measureCut(ms as CharMesh[]);
          let r = this.batch.add(b);
          while (!r && this.evictOne()) r = this.batch.add(b);
          if (!r) throw 0;
          f.lods[lod] = r;
          this.held.set(r, { key: id, tex, used: this.now, fig: f, lod });
        });
        for (const pid of f.def.parts ?? []) {
          const p = this.set.parts.get(pid);
          if (p?.prop && !f.props[p.prop]) void this.prop(p, 'near').then((r) => { if (r) f.props[p.prop!] = r; });
        }
        return true;
      } catch { for (const k of tex) this.unref(k); this.retry.set(id, this.now + 90); return false; }
      finally { this.loading.delete(id); if (!this.loading.size) this.set.forget(); }
    })();
    this.loading.set(id, job);
    return job;
  }

  propFor(f: Figure, k: PropKind) { return f.props[k] ?? this.shared[k]; }
  dispose() { this.gone = true; this.batch.dispose(); }
}

const ORDER: LodName[] = ['hero', 'near', 'mid', 'far'];
export function resident(f: Figure, want: LodName): Resident | undefined {
  const i = ORDER.indexOf(want);
  for (let k = i; k < 4; k++) if (f.lods[ORDER[k]!]) return f.lods[ORDER[k]!];
  for (let k = i - 1; k >= 0; k--) if (f.lods[ORDER[k]!]) return f.lods[ORDER[k]!];
  return undefined;
}
