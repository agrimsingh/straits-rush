// Runtime side of photo packs: finds packed stretches, decodes and compresses their textures and
// swaps resolution in place as the camera moves.
import * as THREE from 'three';
import { assetIO, type AssetPack } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { imageSize } from '../../../engine/assets/textures';
import type { BudgetLease } from '../../../engine/stream/budget';
import { STRETCHES, type Stretch, type TextureOpts } from '../core/api';
import type { Work } from './encode.worker';
import { PACK_DIR, codecOf, gpuBytes, looksLikeDetail, packPath, signature, type Codec, type PackedTex, type PackIndex, type TexKind } from './format';
import type { Mip } from './pixels';
import { tierPlan, type TierPlan } from './plan';
import { TexStream, type Slot } from './stream';

const MB = 1048576;
const FORMAT = { bc1: THREE.RGB_S3TC_DXT1_Format, bc3: THREE.RGBA_S3TC_DXT5_Format } as const;

// ---------------------------------------------------------------- workers

interface Done { codec: Codec; mips: Mip[] }
type Job = Omit<Work, 'n'>;

class Workers {
  private pool: { w: Worker; n: number }[] = [];
  private jobs = new Map<number, { ok(d: Done): void; no(e: Error): void }>();
  private seq = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  broken = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined';

  run(j: Job): Promise<Done> {
    clearTimeout(this.idle);
    const size = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    let p = this.pool.reduce<(typeof this.pool)[0] | undefined>((a, b) => (!a || b.n < a.n ? b : a), undefined);
    if (!p || (p.n > 0 && this.pool.length < size)) {
      const me = (p = { w: new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }), n: 0 });
      me.w.onmessage = (e) => {
        me.n--;
        const q = this.jobs.get(e.data.n); this.jobs.delete(e.data.n);
        if (e.data.mips) q?.ok(e.data); else q?.no(new Error(e.data.error));
        if (!this.jobs.size) this.idle = setTimeout(() => this.stop('idle'), 8000);
      };
      me.w.onerror = (e) => { this.broken = true; this.stop(e.message || 'texture worker failed'); };
      this.pool.push(me);
    }
    const n = ++this.seq, w = p;
    w.n++;
    return new Promise((ok, no) => { this.jobs.set(n, { ok, no }); w.w.postMessage({ ...j, n }); });
  }

  stop(why = 'stopped') {
    clearTimeout(this.idle);
    for (const p of this.pool) p.w.terminate();
    this.pool = [];
    for (const q of this.jobs.values()) q.no(new Error(why));
    this.jobs.clear();
  }
}

// ---------------------------------------------------------------- packs

export interface OpenPack { path: string; pack: AssetPack; index: PackIndex }

const packedStretches = async (): Promise<Stretch[]> => STRETCHES;

const opened = new Map<string, Promise<OpenPack | null>>();
/** Open a stretch pack made by `tools/photo/pack`, or null when there is none. */
export function openPack(stretch: string): Promise<OpenPack | null> {
  let p = opened.get(stretch);
  if (!p) {
    const path = packPath(stretch);
    p = (async () => {
      if (!(await assetIO.has(path))) return null;
      const pack = await assetIO.pack(path);
      if (!pack.has('index.json')) return null;
      const index = await pack.json<PackIndex>('index.json');
      return index?.v === 1 && index.textures ? { path, pack, index } : null;
    })().catch((e) => { console.warn(`[photo-pack] ${path}:`, e); return null; });
    opened.set(stretch, p);
  }
  return p;
}

// ---------------------------------------------------------------- textures

interface Held { tex: THREE.Texture | null; pack: AssetPack; codec: Codec; first: ArrayBuffer | null; repeat: boolean; kind: TexKind }
interface Found { pack: AssetPack; key: string; tex: PackedTex }
type Opts = TextureOpts;

const ext = (b: ArrayBuffer) => { const h = new DataView(b).getUint32(0); return h === 0x89504e47 ? 'x.png' : h === 0x52494646 ? 'x.webp' : 'x.jpg'; };

function fill(t: THREE.Texture, d: Done) {
  const m = d.mips[0]!;
  if (d.codec === 'rgba') { t.source.data = { data: m.data, width: m.width, height: m.height }; t.mipmaps = []; }
  else { t.source.data = { width: m.width, height: m.height }; t.mipmaps = d.mips as unknown as THREE.CompressedTextureMipmap[]; }
  t.source.needsUpdate = true; t.needsUpdate = true;
}

export class PhotoTextures {
  readonly stream: TexStream<Held, Done>;
  readonly tier: TierPlan;
  readonly bc: boolean;
  private workers = new Workers();
  private lease: BudgetLease | undefined;
  private bySig = new Map<string, Found[]>();
  private kept = new Set<string>();
  private known: Promise<void> | undefined;
  private swapping = false;
  private base: number;
  private squeeze = 1;
  private loose = { count: 0, bytes: 0 };
  private clock = performance.now();
  private settling: Promise<void> | null = null;
  private spent = 0;
  /** Captures ignore memory pressure. */
  private fixed: boolean;
  closed = false;

  constructor(private ctx: WorldContext, private track: string) {
    const r = ctx.renderer;
    this.tier = tierPlan(budgetTier(ctx.quality));
    this.bc = !this.workers.broken && !!r?.extensions?.has('WEBGL_compressed_texture_s3tc') && r.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
    this.base = this.tier.mb * MB;
    this.fixed = !!ctx.params.manual;
    this.lease = ctx.services.get('streamBudget')?.join('photo', {
      memoryMB: tierPlan('medium').mb, reclaim: (b) => { if (this.fixed) return; this.squeeze = Math.max(0.5, this.squeeze - b / this.base); this.retune(); this.report(); },
    });
    this.stream = new TexStream<Held, Done>({
      load: (s, l) => this.fetch(s, l),
      apply: (s, _l, d) => this.apply(s, d.data),
      room: (b) => { if (this.lease) return this.lease.take(0.5, b); this.spent += b; return this.spent < 6 * MB; },
    }, { budget: this.base, reach: this.tier.reach, parallel: 4, ...(ctx.params.manual ? { hold: false, ahead: 0 } : {}) });
  }

  private index() {
    return (this.known ??= packedStretches().then(async (all) => {
      const track = this.track || this.ctx.race?.track.def.id;
      for (const o of await Promise.all(all.filter((s) => !track || s.track === track).map((s) => openPack(s.id)))) {
        if (!o) continue;
        for (const k of o.index.kept ?? []) this.kept.add(k);
        for (const [key, tex] of Object.entries(o.index.textures)) {
          const f = { pack: o.pack, key, tex }, l = this.bySig.get(tex.sig);
          if (l) l.push(f); else this.bySig.set(tex.sig, [f]);
        }
      }
    }));
  }

  /** Share of the load range kept while memory is short. */
  get share() { return this.fixed ? 1 : this.squeeze * (this.lease?.level === 'critical' ? 0.8 : 1); }

  private retune() { this.stream.setBudget(this.base * this.squeeze, this.tier.reach * (this.fixed ? 1 : this.lease?.detailScale ?? 1)); }
  private report() { const b = this.stream.used + this.loose.bytes; this.lease?.report(b, b); }

  private make(d: Done, kind: TexKind, repeat: boolean, name: string, detail = false) {
    const m = d.mips[0]!;
    const t: THREE.Texture = d.codec === 'rgba'
      ? new THREE.DataTexture(m.data, m.width, m.height, THREE.RGBAFormat, THREE.UnsignedByteType)
      : new THREE.CompressedTexture(d.mips as unknown as THREE.CompressedTextureMipmap[], m.width, m.height, FORMAT[d.codec] as THREE.CompressedPixelFormat);
    t.name = name; t.flipY = false; t.generateMipmaps = d.codec === 'rgba';
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    // Grain on the road is seen at a grazing angle and blurs without strong filtering.
    t.anisotropy = Math.min(detail ? 16 : this.tier.anisotropy, this.ctx.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
    if (repeat || detail) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (detail) t.userData.photoDetail = true;
    t.needsUpdate = true;
    return t;
  }

  private async fetch(s: Slot<Held>, level: number) {
    const h = s.user, file = s.tex.levels[level]!.file;
    const buf = level === 0 && h.first ? h.first : await h.pack.read(file);
    const d = await this.workers.run({ file: buf, name: file, kind: h.kind, codec: h.codec, max: 8192 });
    return { data: d, bytes: gpuBytes(d.mips[0]!.width, d.mips[0]!.height, d.codec) };
  }

  private apply(s: Slot<Held>, d: Done) {
    const h = s.user;
    h.first = null;
    if (!h.tex) {
      const t = (h.tex = this.make(d, h.kind, h.repeat, s.key, !!s.tex.detail));
      t.userData.photoPack = s.key;
      t.addEventListener('dispose', () => { if (!this.swapping) { this.stream.remove(s); this.report(); } });
    } else {
      // Storage is immutable, so free it before the new size goes up.
      this.swapping = true;
      try { h.tex.dispose(); } finally { this.swapping = false; }
      fill(h.tex, d);
    }
    this.ctx.renderer?.initTexture(h.tex);
    queueMicrotask(() => this.report());
  }

  private async streamed(f: Found, first: ArrayBuffer | null, o: Opts) {
    if (this.closed) throw new Error('stream closed');
    const codec = codecOf(f.tex, this.bc && !o.raw && !o.detail), repeat = !!o.repeat, data = !!o.data;
    if (!this.stream.slots.size) this.move();
    const s = this.stream.add(f.key, f.tex, f.tex.levels.map((l) => gpuBytes(l.w, l.h, codec)), { tex: null, pack: f.pack, codec, first, repeat, kind: data ? (f.tex.kind === 'normal' ? 'normal' : 'data') : 'color' });
    await this.stream.first(s);
    return s.user.tex!;
  }

  /** Stream a packed texture by its address `<pack>.pack.bin/<entry>`, fetching only the level needed. Null if unknown. */
  async open(address: string, o: Opts = {}): Promise<THREE.Texture | null> {
    const i = address.indexOf('.pack.bin/');
    if (i < 0 || this.workers.broken) return null;
    const id = address.slice(address.indexOf(PACK_DIR) + PACK_DIR.length, i), p = await openPack(id), key = address.slice(i + 10), tex = p?.index.textures[key];
    if (!p || !tex || this.closed) return null;
    // Null hands the file back to the core's own loader.
    try { return await this.streamed({ pack: p.pack, key, tex }, null, o); } catch (e) { console.warn(`[photo-pack] ${key}:`, e); return null; }
  }

  /** The core's texture hook. Null leaves the file to the core's own loader. */
  async load(file: string, buf: ArrayBuffer, o: Opts): Promise<THREE.Texture | null> {
    const size = imageSize(buf);
    if (!size || this.workers.broken || this.closed) return null;
    await this.index();
    const hits = this.bySig.get(signature(buf));
    const hit = hits?.find((h) => file.endsWith(h.key)) ?? hits?.find((h) => h.key.endsWith(file)) ?? hits?.[0];
    try {
      if (hit) return await this.streamed(hit, buf, o);
      for (const k of this.kept) if (k === file || k.endsWith('/' + file)) return null;
      // Loose files: grain stays exact, colour is compressed, other data is left to the core.
      const detail = looksLikeDetail(file, o), kind: TexKind = o.data ? 'data' : 'color';
      if (!detail && (o.data || o.raw || !this.bc || size[0] * size[1] < 256 * 256)) return null;
      const d = await this.workers.run(detail ? { file: buf, name: ext(buf), kind, codec: 'rgba', max: 8192 } : { file: buf, name: ext(buf), kind, codec: 'bc1', auto: true, max: 4096 });
      const t = this.make(d, kind, !!o.repeat, file, detail), b = gpuBytes(d.mips[0]!.width, d.mips[0]!.height, d.codec);
      this.loose.count++; this.loose.bytes += b; this.report();
      const off = () => { t.removeEventListener('dispose', off); this.loose.count--; this.loose.bytes -= b; this.report(); };
      t.addEventListener('dispose', off);
      return t;
    } catch (e) {
      console.warn(`[photo-pack] ${file}:`, e);
      return null;
    }
  }

  private move() {
    const now = performance.now(), p = this.ctx.camera.position;
    this.spent = 0;
    this.stream.update(p.x, p.y, p.z, Math.min(1, (now - this.clock) / 1000));
    this.clock = now;
  }

  update() {
    if (!this.stream.slots.size) return;
    if (this.squeeze < 1 && (!this.lease || this.lease.level === 'ok')) this.squeeze = Math.min(1, this.squeeze + 0.002);
    this.retune(); this.move();
    // Captures wait for tracked work, so a still never shows a half-loaded level.
    if (this.ctx.params.manual && !this.settling && this.stream.pending) this.settling = this.ctx.track(this.stream.settle().finally(() => { this.settling = null; }));
  }

  settle() { this.move(); return this.stream.settle(); }

  stats() {
    const levels = [0, 0, 0, 0]; let full = 0, raw = 0;
    for (const s of this.stream.slots) { if (s.held >= 0) levels[Math.min(3, s.held)]!++; full += s.cost[0]!; raw += gpuBytes(s.tex.levels[0]!.w, s.tex.levels[0]!.h, 'rgba'); }
    const mb = (b: number) => +(b / MB).toFixed(1);
    return { bc: this.bc, budgetMB: mb(this.stream.budget), usedMB: mb(this.stream.used), peakMB: mb(this.stream.peak), fullMB: mb(full), rawMB: mb(raw),
      textures: this.stream.slots.size, levels, pending: this.stream.pending, loads: this.stream.loads, failed: this.stream.failed, loose: this.loose.count, looseMB: mb(this.loose.bytes) };
  }

  dispose() { this.closed = true; this.stream.clear(); this.workers.stop(); this.lease?.leave(); }
}

let live: PhotoTextures | null = null;
/** The one texture stream of the running race. */
export function textures(ctx: WorldContext): PhotoTextures {
  if (!live) {
    const t = (live = new PhotoTextures(ctx, ctx.race?.track.def.id ?? ''));
    (window as unknown as Record<string, unknown>).__photoPack = { stats: () => t.stats(), settle: () => t.settle(), live: t };
  }
  return live;
}
export const liveTextures = () => live;
export function releaseTextures() { live?.dispose(); live = null; }
