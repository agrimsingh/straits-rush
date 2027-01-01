import * as THREE from 'three';
import type { Quality } from '../kit/layer';
import { encodeLayer, lawnGain, macroDepth, macroLayers, type MacroData } from './macro';

export const TIERS: Record<Quality, { level: number; macro: number }> = {
  low: { level: 0, macro: 256 },
  medium: { level: 1, macro: 512 },
  high: { level: 2, macro: 512 },
  ultra: { level: 3, macro: 512 },
};

export function arrayTexture(data: Uint8Array, n: number, depth: number, srgb: boolean, aniso: number, mips = true): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, n, n, depth);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = mips ? aniso : 1;
  t.needsUpdate = true;
  return t;
}

export function flatMacro(rich = false): THREE.Texture {
  return arrayTexture(new Uint8Array([128, 0, 0, 0, 128, 0, 0, 100, 128, 0, 0, 128, 128, 0, 0, 0, ...(rich ? [64, 128, 128, 128, 128, 128, 128, 128] : [])]), 1, macroDepth(rich), false, 1, false);
}

/** Rejects when no worker can start or it stays silent, so boot never hangs on it. */
function inWorker(n: number, rich: boolean): Promise<MacroData> {
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./macro.worker.ts', import.meta.url), { type: 'module' });
    const stop = (why: string) => { clearTimeout(timer); w.terminate(); fail(new Error(why)); };
    const timer = setTimeout(() => stop('macro worker timed out'), 8000);
    w.onmessage = (e: MessageEvent<MacroData>) => { clearTimeout(timer); w.terminate(); done(e.data); };
    w.onerror = (e) => stop(e.message);
    w.onmessageerror = () => stop('macro worker message failed');
    w.postMessage({ n, rich });
  });
}

/** Fallback without workers: one layer per task. */
async function inTasks(n: number, rich: boolean): Promise<MacroData> {
  const depth = macroDepth(rich), data = new Uint8Array(n * n * 4 * depth);
  let gain: MacroData['gain'] = [1, 1, 1], l = 0;
  for (const ch of macroLayers(n, rich)) {
    encodeLayer(data, l, ch, n);
    if (l++ === 2) gain = lawnGain(ch);
    await new Promise((r) => setTimeout(r, 0));
  }
  return { data, depth, gain };
}

let macroCache: { key: number; p: Promise<THREE.Texture> } | null = null;
/** Builds the wear masks off the main thread. `rich` appends the two layers the high tiers read. */
export function buildMacro(n: number, rich = false): Promise<THREE.Texture> {
  const key = n * 2 + (rich ? 1 : 0);
  if (macroCache?.key === key) return macroCache.p;
  const p = inWorker(n, rich).catch(() => inTasks(n, rich)).then(({ data, depth, gain }) => {
    const t = arrayTexture(data, n, depth, false, rich ? 4 : 2);
    t.userData.lawnGain = gain;
    return t;
  });
  macroCache = { key, p };
  return p;
}
