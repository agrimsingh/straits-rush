/** CPU work of the dense kit that can leave the main thread. Shared by the worker and the fallback. */
import { DataUtils } from 'three';
import { decodeImage } from '../core/atlas';
import { buildMips, type Img } from '../runtime/mips';
import { KitGeo, buildSection, type KitCell, type Lod, type Section } from './hedges/geo';
import { packClumps, type ClumpKit } from './clumps/clumps';
import { LampIndex, type Fixture } from './hedges/lamps';
import { grow, VF, type Model, type Species } from './palms/grow';

/** One chunk of beds, packed for upload. */
export interface Packed { pos: Float32Array; nrm: Int8Array; uv: Float32Array; tint: Uint8Array; up: Int8Array; idx: Uint32Array }
/** A palm model whose levels are packed for the geometry store. */
export type Grown = Omit<Model, 'lods'> & { lods: Uint32Array[] };

export type Work =
  | { type: 'atlas'; buf: ArrayBuffer; tile?: number }
  | { type: 'layers'; color: ArrayBuffer; mask: ArrayBuffer; w: number; h: number }
  | { type: 'palm'; species: Species; variant: number }
  | { type: 'beds'; cells: Record<string, KitCell>; secs: Section[]; lod: Lod; lamps: readonly Fixture[]; lit: number }
  | { type: 'clumps'; kit: ClumpKit; secs: Section[]; lod: Lod; lamps: readonly Fixture[]; lit: number };
export interface Done { atlas: Img[]; layers: Uint8Array; palm: Grown; beds: Packed; clumps: Packed }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const s16 = (v: number) => clamp(Math.round(v * 1024), -32768, 32767) & 0xffff;
const s8 = (v: number) => clamp(Math.round(v * 127), -127, 127) & 255;
const u8 = (v: number) => Math.round(clamp(v, 0, 1) * 255);
const c8 = (v: number) => u8(Math.sqrt(Math.max(0, v) / 0.5));

function packPalm(src: Float32Array) {
  const D = new Uint32Array((src.length / VF) * 8);
  for (let i = 0, o = 0; i < src.length; i += VF, o += 8) {
    D[o] = s16(src[i]) | (s16(src[i + 1]) << 16);
    D[o + 1] = s16(src[i + 2]) | (src[i + 12] << 16) | (Math.round(clamp(src[i + 15], 0, 1) * 4095) << 20);
    D[o + 2] = DataUtils.toHalfFloat(src[i + 6]) | (DataUtils.toHalfFloat(src[i + 7]) << 16);
    D[o + 3] = c8(src[i + 8]) | (c8(src[i + 9]) << 8) | (c8(src[i + 10]) << 16) | (u8(src[i + 11]) << 24);
    D[o + 4] = s8(src[i + 3]) | (s8(src[i + 4]) << 8) | (s8(src[i + 5]) << 16) | (u8(src[i + 13]) << 24);
    D[o + 5] = u8(src[i + 14]);
  }
  return D;
}

export function growPacked(species: Species, variant: number): Grown {
  const m = grow(species, variant);
  return { ...m, lods: m.lods.map(packPalm) };
}

export function packBeds(cells: Record<string, KitCell>, secs: Section[], lod: Lod, lamps: LampIndex): Packed {
  const k = new KitGeo();
  for (const s of secs) buildSection(k, cells, s, lod);
  const up = lamps.write(k.pos);
  const n = k.count, nrm = new Int8Array(n * 4), tint = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) nrm[i * 4 + j] = Math.round(k.nrm[i * 3 + j] * 127);
  for (let i = 0; i < n * 4; i++) tint[i] = Math.round(Math.max(0, Math.min(1, (i & 3) === 3 ? k.tint[i] : k.tint[i] / 2)) * 255);
  return { pos: new Float32Array(k.pos), nrm, uv: new Float32Array(k.uv), tint, up, idx: new Uint32Array(k.idx) };
}

async function pixels(file: ArrayBuffer, w: number, h: number) {
  const bmp = await createImageBitmap(new Blob([file]), { colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high'; c.drawImage(bmp, 0, 0, w, h); bmp.close();
  return new Uint8Array(c.getImageData(0, 0, w, h).data.buffer);
}

let lampCache: { key: number; index: LampIndex } | null = null;
function lampsOf(list: readonly Fixture[], key: number) {
  if (lampCache?.key !== key) lampCache = { key, index: new LampIndex(list) };
  return lampCache.index;
}

export async function runWork(j: Work): Promise<{ result: Done[Work['type']]; move: Transferable[] }> {
  const bufs = (a: ArrayBufferView[]) => [...new Set(a.map((x) => x.buffer as ArrayBuffer))];
  switch (j.type) {
    case 'atlas': {
      const im = await decodeImage(j.buf), result = buildMips(im, 'coverage', j.tile ?? im.w / 8);
      return { result, move: bufs(result.map((m) => m.data)) };
    }
    case 'layers': {
      const [px, mask] = await Promise.all([pixels(j.color, j.w, j.h), pixels(j.mask, j.w, j.h)]);
      for (let i = 3; i < px.length; i += 4) px[i] = mask[i - 3];
      return { result: px, move: bufs([px]) };
    }
    case 'palm': {
      const result = growPacked(j.species, j.variant);
      return { result, move: bufs(result.lods) };
    }
    case 'beds': {
      const result = packBeds(j.cells, j.secs, j.lod, lampsOf(j.lamps, j.lit));
      return { result, move: bufs(Object.values(result)) };
    }
    case 'clumps': {
      const result = packClumps(j.kit, j.secs, j.lod, lampsOf(j.lamps, j.lit));
      return { result, move: bufs(Object.values(result)) };
    }
    default: {
      const never: never = j;
      throw new Error(`unknown work ${String(never)}`);
    }
  }
}

// ---------- client ----------

interface Task { job: Work; ok: (v: any) => void; no: (e: unknown) => void }
interface Slot { w: Worker; task: Task | null }

let slots: Slot[] = [], broken = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined';
const queue: Task[] = [];
let idle: ReturnType<typeof setTimeout> | undefined;

/** Whether work can run off the main thread. */
export const canOffload = () => !broken;

const here = (t: Task) => { runWork(t.job).then((r) => t.ok(r.result), t.no); };

function stop() {
  const left = [...slots.flatMap((s) => (s.task ? [s.task] : [])), ...queue.splice(0)];
  for (const s of slots) s.w.terminate();
  slots = [];
  left.forEach(here);
}

function open() {
  try {
    for (let i = 0; i < 2; i++) {
      const s: Slot = { w: new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' }), task: null };
      slots.push(s);
      s.w.onerror = (e) => { e.preventDefault(); broken = true; stop(); };
      s.w.onmessage = (e: MessageEvent) => {
        const t = s.task!;
        s.task = null;
        // Let the main thread have the last word on a failure.
        if (e.data.error) here(t); else t.ok(e.data.result);
        pump();
      };
    }
  } catch { broken = true; stop(); }
}

function pump() {
  clearTimeout(idle);
  for (const s of slots) {
    if (s.task || !queue.length) continue;
    s.task = queue.shift()!;
    s.w.postMessage(s.task.job);
  }
  if (slots.length && slots.every((s) => !s.task)) idle = setTimeout(stop, 20000);
}

/** Run `job` in a worker, or on this thread when there is none. Inputs are copied, not moved. */
export function offload<J extends Work>(job: J): Promise<Done[J['type']]> {
  return new Promise((ok, no) => {
    const t: Task = { job, ok, no };
    if (!broken && !slots.length) open();
    if (broken) { here(t); return; }
    queue.push(t); pump();
  });
}
