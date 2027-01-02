// Turns large static RGBA textures into block-compressed ones, encoded off the main thread.
import * as THREE from 'three';
import { canRelease, releaseCopy } from '../../core/releaseCopy';
import type { Encoded, Source } from './encode';
import { ruleFor } from './rules';
import { Pacer, packedFormat, stage } from './pace';
import { forgetSaved, intact, releaseLevels, shedImage } from '../mem/gputex/copies';
import { gpuTexOn } from '../mem/gputex/on';
import { canReadBack, readBack } from '../mem/gputex/readback';
import { fixedForGood, hasCodec, setCodecs, withExtra } from '../mem/gputex/rules';
import type { LeanRule } from '../mem/gputex/rules';
import { heldAway, isArray, onCpu, ownLevels, parked, readable } from '../mem/gputex/source';

const MIN_TEXELS = 512 * 512, IDLE_MS = 5000, MAX_WORKERS = 2;

interface Entry { t: any; note: PackNote; packed: boolean; again: number; tries: number; pack(): void; unpack(): void }
export interface PackNote { key: string; mat: string; size: string; mb: number; saved: number; db: number; state: string }

class Pool {
  private idle: Worker[] = []; private all: Worker[] = []; private waiting: ((w: Worker) => void)[] = []; private timer?: ReturnType<typeof setTimeout>;
  private async take() {
    clearTimeout(this.timer);
    const w = this.idle.pop(); if (w) return w;
    if (this.all.length < MAX_WORKERS) { const m = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }); this.all.push(m); return m; }
    return new Promise<Worker>((r) => this.waiting.push(r));
  }
  private give(w: Worker) {
    const next = this.waiting.shift(); if (next) { next(w); return; }
    this.idle.push(w); clearTimeout(this.timer);
    if (this.idle.length === this.all.length) this.timer = setTimeout(() => this.stop(), IDLE_MS);
  }
  async run(job: Source): Promise<Encoded> {
    const w = await this.take();
    try {
      return await new Promise<Encoded>((ok, no) => {
        w.onmessage = (e) => (e.data.r ? ok(e.data.r) : no(new Error(e.data.error)));
        w.onerror = (e) => no(new Error(e.message || 'worker failed'));
        w.postMessage(job, [job.image ?? (job.px!.buffer as ArrayBuffer), ...(job.chain ?? []).map((c) => c.buffer as ArrayBuffer)]);
      });
    } finally { this.give(w); }
  }
  stop() { clearTimeout(this.timer); for (const w of this.all) w.terminate(); this.all = []; this.idle = []; }
}

const bytes = (d: any, n: number) => (d instanceof Uint8Array || d instanceof Uint8ClampedArray) && d.length === n;
/** Whether a 2D data texture carries a whole chain of its own levels. */
function ownChain(t: any) {
  const M = t.mipmaps, img = t.image;
  if (!t.isDataTexture || t.generateMipmaps || t.flipY || !(M?.length > 1)) return false;
  let w = img.width, h = img.height;
  for (const m of M) { if (m.width !== w || m.height !== h || !bytes(m.data, w * h * 4)) return false; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  const z = M[M.length - 1]; return z.width === 1 && z.height === 1;
}

/** `chain` also admits textures that bring their own mip levels. */
export function eligible(t: any, chain = false): boolean {
  const img = t?.image;
  if (!t?.isTexture || !img || t.isCompressedTexture || t.isCompressedArrayTexture || t.isRenderTargetTexture || t.isDepthTexture || t.isData3DTexture || t.isCubeTexture || t.isVideoTexture) return false;
  if (t.userData?.keepRaw || t.userData?.gpuPacked || t.internalFormat || t.compareFunction) return false;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.minFilter !== THREE.LinearMipmapLinearFilter) return false;
  if (t.premultiplyAlpha || ((!t.generateMipmaps || t.mipmaps?.length) && !(chain && ownChain(t)))) return false;
  const w = img.width ?? 0, h = img.height ?? 0, d = t.isDataArrayTexture ? img.depth : 1;
  if (!(w * h * d >= MIN_TEXELS && w >= 64 && h >= 64 && w % 4 === 0 && h % 4 === 0)) return false;
  // only textures that still hold their pixels
  if (t.isDataTexture || t.isDataArrayTexture) return (img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray) && img.data.length === w * h * d * 4 && !(t.isDataArrayTexture && t.flipY);
  return !!t.isCanvasTexture || (!t.flipY && typeof VideoFrame !== 'undefined' && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap);
}

async function source(t: any, pacer: Pacer): Promise<Pick<Source, 'px' | 'image' | 'exact' | 'flip' | 'chain'>> {
  const img = t.image;
  if (!t.generateMipmaps && t.mipmaps?.length) {
    const all: Uint8Array[] = [];
    for (const m of t.mipmaps) all.push(await pacer.copy(m.data));
    return { px: all[0], chain: all.slice(1) };
  }
  if (img.data) return { px: await pacer.copy(img.data), flip: !!t.flipY };
  await pacer.ready();
  return pacer.run(() => bitmap(t));
}
function bitmap(t: any): Promise<Pick<Source, 'image' | 'exact' | 'flip'>> {
  const img = t.image;
  if (t.isCanvasTexture) return createImageBitmap(img).then((image) => ({ image, flip: !!t.flipY }));
  return createImageBitmap(img, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then((image) => ({ image, exact: true }));
}

const FIELDS = ['isCompressedTexture', 'isCompressedArrayTexture', 'isDataTexture', 'isDataArrayTexture', 'format', 'mipmaps', 'flipY', 'generateMipmaps', 'premultiplyAlpha', 'unpackAlignment'];

/**
 * Turn `t` into a compressed texture where it stands, so every material holding it follows. Returns the way back.
 * `staged` hands over an uploaded copy, which `adopt` attaches to `t`. With `drop` the original pixels are let go for good;
 * the compressed levels stay, so the texture can still be uploaded again.
 */
export function packInPlace(t: any, e: Encoded, onRepaint: () => void, staged?: THREE.Texture | null, adopt?: () => void, drop = false) {
  const home = t.source, image = home.data;
  const was = FIELDS.map((k) => [k, Object.prototype.hasOwnProperty.call(t, k), t[k]] as const);
  const arr = !!t.isDataArrayTexture || !!t.isCompressedArrayTexture;
  const bump = () => { t.version++; t.source.needsUpdate = true; };
  let on = false;
  const unpack = (force = false, freed = false) => {
    if (!on || (drop && !force)) return; on = false;
    if (!freed) t.dispose();
    if (t.source !== home) { if (t.source.data !== image && image?.data) home.data = t.source.data; t.source = home; }
    for (const [k, own, v] of was) { if (own) t[k] = v; else delete t[k]; }
    delete t.needsUpdate; bump();
  };
  const pack = () => {
    if (on) return; on = true;
    t.dispose();
    t.isDataTexture = false; t.isDataArrayTexture = false; t.isCompressedTexture = true; if (arr) t.isCompressedArrayTexture = true;
    t.format = packedFormat(e);
    t.mipmaps = e.mips; t.flipY = false; t.generateMipmaps = false; t.premultiplyAlpha = false; t.unpackAlignment = 4;
    // whoever repaints the original gets it back
    if (!drop) Object.defineProperty(t, 'needsUpdate', { configurable: true, set(v: boolean) { if (v) { unpack(); onRepaint(); } } });
    if (staged) { t.source = staged.source; t.version++; adopt?.(); staged.dispose(); staged = null; } else bump();
    if (drop) { if (heldAway(t.image) || t.image.data) t.image.data = null; if (gpuTexOn()) forgetSaved(was); }
  };
  return { pack, unpack, packed: () => on };
}

export interface GpuMemService { stats(): TexturePacker['stats']; notes: PackNote[]; scan(): Promise<void>; show(packed: boolean): void }
declare module '../../core/world-types' {
  interface ServiceMap { perfGpuMem: GpuMemService }
}

/** Atlases that gain a few entries while streaming are packed again once they settle. */
const REPACKS = 6, SETTLE_MS = 4000;
const MAPS = ['map', 'emissiveMap'] as const;

export class TexturePacker {
  readonly stats = { packed: 0, rejected: 0, failed: 0, restored: 0, pending: 0, savedMB: 0, /** Main-thread time spent. */ mainMs: 0, worstMs: 0, /** Most spent in one frame of play. */ frameMs: 0, /** Original pixels let go. */ freedMB: 0 };
  readonly notes: PackNote[] = [];
  // weak, so textures of a finished race can be collected
  private entries = new WeakMap<object, Entry>();
  private all: WeakRef<Entry>[] = [];
  private pool = new Pool();
  private queue: (() => Promise<void>)[] = [];
  private active = 0;
  private off = false;
  private waiters: (() => void)[] = [];
  private seen = new WeakSet<object>();

  private pacer: Pacer;
  private proven = new Set<string>();
  private lean = gpuTexOn();
  private reads = false;

  /** `loading` tells when a loading screen hides the work. */
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Object3D, private rule: (key: string, mat: string, t: THREE.Texture) => LeanRule | null = withExtra(ruleFor), loading: () => boolean = () => false) {
    this.pacer = new Pacer(loading);
    if (this.lean) { setCodecs(r); this.reads = canReadBack(r); }
  }

  private handle(t: THREE.Texture): WebGLTexture | undefined { return (this.r.properties.get(t) as any).__webglTexture; }

  /** Look for new textures. Resolves when everything found so far is done. */
  scan(): Promise<void> {
    if (this.off) return Promise.resolve();
    return (this.looking ??= this.walk().finally(() => { this.looking = null; this.spent(); })).then(() => this.idle());
  }
  private looking: Promise<void> | null = null;

  private async walk() {
    const steps = this.look();
    for (;;) {
      await this.pacer.ready();
      if (this.off || this.pacer.run(() => steps.next().done)) return;
    }
  }

  private *look(): Generator<void> {
    const mats = new Set<any>(), found: [any, string, any][] = [], users = new Map<object, any>();
    const look = (t: any, key: string, m: any) => {
      if (!t?.isTexture) return;
      const u = users.get(t.source); if (u === undefined) users.set(t.source, t); else if (u !== t) users.set(t.source, null);
      found.push([t, key, m]);
    };
    const take = (t: any, key: string, m: any) => {
      if (!t?.isTexture || this.seen.has(t)) return;
      const old = this.entries.get(t) ?? this.entries.get(t.source);
      if (old && (!old.again || performance.now() < old.again)) return;
      const own = !t.generateMipmaps && t.mipmaps?.length > 1 && !t.isCompressedTexture;
      if (this.reads && heldAway(t.image)) { if (!this.far(t, key, m, old)) this.seen.add(t); return; }
      if (!own && !eligible(t)) { if (!this.lean || !this.far(t, key, m, old)) this.seen.add(t); return; }
      if (own && this.reads && !onCpu(t)) { if (!this.far(t, key, m, old)) this.seen.add(t); return; }
      const cold = !this.handle(t);
      if (cold && !this.lean) return;
      const mat = m.name || m.type, rule = this.rule(key, mat, t);
      // Fixed pixels are packed before their first upload, so the raw copy never reaches the GPU.
      if (cold && !(rule?.early && t.image.data && !t.onUpdate && t.version > 0)) return;
      if (!rule || (own && !(rule.chain && eligible(t, true)))) { this.seen.add(t); return; }
      this.start(t, key, mat, rule, old ? old.tries + 1 : 0);
    };
    const stack: THREE.Object3D[] = [this.scene];
    for (let n = 0; stack.length;) {
      const o = stack.pop()!;
      for (const c of o.children) stack.push(c);
      if (++n % 200 === 0) yield;
      const mm = (o as THREE.Mesh).material; if (!mm) continue;
      for (const m of (Array.isArray(mm) ? mm : [mm]) as any[]) {
        if (!m || mats.has(m)) continue; mats.add(m);
        for (const k of MAPS) if (m[k]) look(m[k], k, m);
        const u = m.uniforms ?? (this.r.properties.get(m) as any).uniforms;
        if (u) for (const k in u) { const v = u[k]?.value; if (v?.isTexture) look(v, k, m); }
      }
    }
    yield;
    // clones share one upload, which packing a single clone would not free
    // a texture shared by several materials goes by the first that has a rule for it
    const pick = new Map<any, [any, string, any]>();
    for (const f of found) {
      const [t, k, m] = f;
      if (!users.get(t.source) || this.seen.has(t)) continue;
      const p = pick.get(t);
      if (!p) pick.set(t, f);
      else if (p[2] !== m && !this.rule(p[1], p[2].name || p[2].type, t) && this.rule(k, m.name || m.type, t)) pick.set(t, f);
    }
    for (const [t, k, m] of pick.values()) take(t, k, m);
  }

  /** Take a texture whose pixels are only on the GPU. False when it is of no interest. */
  private far(t: any, key: string, m: any, old?: Entry): boolean {
    if (!this.reads || !t.image || t.isRenderTargetTexture || (t.isCompressedTexture && t.format !== THREE.RGBAFormat)) return false;
    const mat = m.name || m.type, rule = this.rule(key, mat, t);
    if (!rule || onCpu(t) || !(heldAway(t.image) || fixedForGood(rule))) return false;
    const H = this.handle(t);
    if (!H) return !!rule.gpu;
    if (!readable(t, !!rule.chain)) return false;
    this.start(t, key, mat, rule, old ? old.tries + 1 : 0, true);
    return true;
  }

  idle(): Promise<void> { return this.stats.pending ? new Promise((r) => this.waiters.push(r)) : Promise.resolve(); }

  private start(t: any, key: string, mat: string, rule: LeanRule, tries: number, far = false) {
    const { width: w, height: h } = t.image, layers = isArray(t) ? t.image.depth : 1, raw = (w * h * layers * 16) / 3, version = t.version;
    const note: PackNote = { key, mat, size: `${w}x${h}${layers > 1 ? 'x' + layers : ''}`, mb: +(raw / 1048576).toFixed(1), saved: 0, db: 0, state: 'queued' };
    const e: Entry = { t, note, packed: false, again: 0, tries, pack() {}, unpack() {} };
    const retry = () => { if (tries < REPACKS) e.again = performance.now() + SETTLE_MS * (1 + tries); };
    const home = t.source, image = home.data;
    this.entries.set(home, e); this.entries.set(t, e); this.notes.push(note);
    this.all = this.all.filter((w) => w.deref()); this.all.push(new WeakRef(e));
    let cold = this.lean && !this.handle(t), gone = false;
    const left = () => { gone = true; };
    if (cold) t.addEventListener('dispose', left);
    const live = () => !!this.handle(t) || (cold && !gone);
    const same = () => !this.off && t.version === version && live();
    this.stats.pending++;
    this.queue.push(async () => {
      try {
        if (this.off) { note.state = 'gone'; return; }
        if (this.lean && !far && this.reads && ((rule.shed && parked(image)) || heldAway(image))) far = true;
        if (this.lean && !far && !intact(t.image, w, h)) { if (!this.reads || !this.handle(t) || !fixedForGood(rule)) { note.state = 'gone'; return; } far = true; }
        let got: Awaited<ReturnType<typeof source>>;
        if (far) {
          const H = this.handle(t), px = H && await readBack(this.r, H, w, h, layers, isArray(t), ownLevels(t) || 1, this.pacer, () => same() && this.handle(t) === H);
          if (!px) { note.state = 'unread'; retry(); return; }
          got = { px: px[0], chain: px.length > 1 ? px.slice(1) : undefined };
        } else if (this.lean) {
          try { got = await source(t, this.pacer); } catch (err) { if (intact(image, w, h)) throw err; note.state = 'gone'; retry(); return; }
        } else got = await source(t, this.pacer);
        await this.pacer.ready();
        const res = await this.pool.run({ ...got, w, h, layers, srgb: THREE.ColorManagement.getTransfer(t.colorSpace) === THREE.SRGBTransfer, minDb: rule.minDb, mask: rule.mask, opaque: rule.opaque, codec: rule.codec, orBc7: this.lean && hasCodec('bc7') });
        note.db = +res.db.toFixed(1);
        if (this.off) { note.state = 'gone'; return; }
        if (!res.mips.length || t.version !== version || !live()) { note.state = res.mips.length ? 'changed' : 'rejected'; this.stats.rejected++; if (res.mips.length) retry(); return; }
        const saved = (raw - res.mips.reduce((a, m) => a + m.data.byteLength, 0)) / 1048576;
        // one checked upload per kind of texture catches a format or path this GPU refuses
        const kind = `${isArray(t) ? 'a' : '2'}${res.codec ?? (res.alpha ? '3' : '1')}${t.colorSpace}${far || t.image.data ? 'd' : 'i'}`, check = !this.proven.has(kind);
        const staged = await stage(this.r, t, res, this.pacer, same, check);
        if (staged) this.proven.add(kind);
        await this.pacer.ready();
        if (!staged || !same()) { staged?.dispose(); note.state = this.off ? 'gone' : 'changed'; if (!this.off) { this.stats.rejected++; retry(); } return; }
        // With no original left there is no way back, so the compressed levels stay unless copies may go.
        const shed = this.lean && !!rule.shed && !('data' in image) && canRelease();
        const lost = shed || (this.lean && !intact(image, w, h));
        if (lost && !fixedForGood(rule)) { staged.dispose(); note.state = 'rejected'; this.stats.rejected++; return; }
        const data = !lost && (heldAway(t.image) || !!t.image.data);
        const final = lost ? canRelease() : (!!rule.drop || !!rule.final) && data && canRelease();
        const drop = lost || ((!!rule.drop || final) && data);
        const io = packInPlace(t, res, () => { e.packed = false; retry(); note.state = 'repainted'; this.stats.restored++; this.stats.savedMB -= saved; }, staged, () => this.r.initTexture(t), drop);
        if (cold) { t.removeEventListener('dispose', left); cold = false; }
        try { this.pacer.run(() => io.pack()); } catch (err) { io.unpack(true); staged.dispose(); throw err; }
        if (drop && !lost) this.stats.freedMB += (w * h * layers * 4) / 1048576;
        if (final) releaseCopy(t, 'packed atlases');
        if (shed && shedImage(image)) this.stats.freedMB += (w * h * 4) / 1048576;
        if (this.lean && !drop && key !== 'rpAtlas') releaseLevels(t, home, () => { if (!e.packed || !io.packed()) return; io.unpack(false, true); e.packed = false; e.again = 1; note.state = 'freed'; this.stats.savedMB -= saved; });
        e.pack = io.pack; e.unpack = io.unpack; e.packed = true;
        note.saved = +saved.toFixed(1); note.state = res.codec ?? (res.alpha ? 'bc3' : 'bc1');
        this.stats.packed++; this.stats.savedMB += saved;
      } catch (err) { note.state = 'failed ' + String(err); this.stats.failed++; }
      finally { if (cold) t.removeEventListener('dispose', left); this.spent(); if (--this.stats.pending === 0) for (const f of this.waiters.splice(0)) f(); }
    });
    this.pump();
  }

  private pump() {
    while (this.active < MAX_WORKERS && this.queue.length) { const j = this.queue.shift()!; this.active++; void j().finally(() => { this.active--; this.pump(); }); }
  }

  private spent() { this.stats.mainMs = this.pacer.total; this.stats.worstMs = this.pacer.worst; this.stats.frameMs = this.pacer.worstFrame; }

  /** Switch between originals and packed copies, for comparisons. */
  show(packed: boolean) { for (const w of this.all) { const e = w.deref(); if (e?.packed) packed ? e.pack() : e.unpack(); } }

  dispose() { this.off = true; for (const j of this.queue.splice(0)) void j(); this.pool.stop(); }
}
