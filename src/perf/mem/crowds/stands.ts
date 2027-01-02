/**
 * Grandstand textures are read once more after loading, to find each body's shirt. That result is kept per crowd,
 * so the pixels and vertex tables can go as soon as it is known.
 */
import type * as THREE from 'three';
import { gpuMemOn } from '../../gpumem/flags';
import { crowdRelease, crowdSave, dropNow, fixed } from './free';
import { settled } from './standsRule';

const OWNER = 'stands';
interface Packer { scan(): Promise<void> }
/** Scans given to the packer, the pause between them (longer than its retry delay) and the most one may take. */
export const TRIES = 3, GAP_MS = 5000, LIMIT_MS = 60000;
interface Ctx { quality: { level: number }; params: { raw: URLSearchParams }; services: { get<T>(k: string): T | undefined } }
interface Kit { t: THREE.Texture; dyes: (i: number) => boolean }

interface Held { tex: THREE.Texture[]; col: THREE.Texture; ctx: Ctx; up: Set<THREE.Texture>; due: Set<THREE.Texture>; read: boolean; gone: boolean; timer?: ReturnType<typeof setTimeout>; wake?: () => void; drawn?: () => void }
const held = new WeakMap<object, Held>();
const kits = new WeakMap<object, Kit>();

const soon = (H: Held, t: THREE.Texture) => { if (H.up.has(t)) dropNow(t, OWNER); else H.due.add(t); };

function release(H: Held) {
  if (H.read) return;
  H.read = true;
  for (const t of H.tex) soon(H, t);
  void afterPacking(H);
}

const pause = (H: Held, ms: number) => new Promise<void>((ok) => { H.wake = ok; H.timer = setTimeout(ok, ms); });

/**
 * The colour map may still be compressed by the texture packer, which needs its pixels until then.
 * A scan resolves once everything it found is settled, so the state of this very texture afterwards is the verdict.
 */
async function afterPacking(H: Held) {
  const t = H.col as THREE.Texture & { isCompressedTexture?: boolean };
  const packer = H.ctx.quality.level < 2 && gpuMemOn('more') ? H.ctx.services.get<Packer>('perfGpuMem') : undefined;
  if (!packer) { soon(H, t); return; }
  settled.add(t);
  if (!H.up.has(t) && !t.isCompressedTexture) await new Promise<void>((ok) => { H.drawn = ok; });
  for (let i = 0; i < TRIES && !H.gone && !t.isCompressedTexture; i++) {
    if (i) await pause(H, GAP_MS);
    if (H.gone) return;
    await Promise.race([packer.scan().catch(() => {}), pause(H, LIMIT_MS)]);
    clearTimeout(H.timer);
  }
  if (H.gone) return;
  if (t.isCompressedTexture) dropNow(t, OWNER); else soon(H, t);
}

/** Registers a crowd's textures. `key` is its uniforms object. Returns what to call when the crowd goes. */
export function holdStands(key: object, ctx: Ctx, col: THREE.Texture, tex: THREE.Texture[]): () => void {
  if (!crowdRelease()) return () => {};
  const H: Held = { tex, col, ctx, up: new Set(), due: new Set(), read: false, gone: false };
  held.set(key, H);
  for (const t of [col, ...tex]) t.onUpdate = () => { t.onUpdate = null; H.up.add(t); if (H.due.delete(t)) dropNow(t, OWNER); if (t === col) H.drawn?.(); };
  // Nobody reads them when the supporters are off.
  if (ctx.params.raw.get('standrig') === '0') release(H);
  return () => {
    H.gone = true; clearTimeout(H.timer); H.wake?.(); H.drawn?.(); held.delete(key);
    kits.get(key)?.t.dispose(); kits.delete(key);
  };
}

/** The shirt map of one crowd, made once. */
export function kitOnce<K extends Kit>(key: object, make: () => K): K {
  if (!crowdSave()) return make();
  let k = kits.get(key) as K | undefined;
  if (!k) {
    k = make();
    const H = held.get(key);
    if (H) { kits.set(key, k); fixed(k.t, OWNER); release(H); }
  }
  return k;
}

/** Whether the shirt map belongs to the crowd and outlives one dressing of it. */
export const kitKept = (key: object) => kits.has(key);
