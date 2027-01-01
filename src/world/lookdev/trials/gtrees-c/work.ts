// CPU work for the hero garden trees: texture preparation and light baking, off the main thread when it can be.
import type { V } from '../../../../tracks/supertree-loop/mesh';
import { decodeImage } from '../../../vegetation/core/atlas';
import { nextFrame } from '../../../vegetation/dense/stream';
import { buildMips, type Img, type MipKind } from '../../../vegetation/runtime/mips';
import { Lighter, geo, mesh, type Geo, type Lamp, type Look } from './bake';
import type { AtlasInfo, Grown } from './grow';

export type Packed = { [K in keyof Geo]: K extends 'idx' ? Uint16Array | Uint32Array : Float32Array };
export type Work =
  | { type: 'mips'; buf: ArrayBuffer; kind: MipKind; tile: number }
  | { type: 'bake'; g: Grown; lamps: Lamp[]; look: Look; atlas: AtlasInfo; at: V };
export interface Done { mips: Img[]; bake: Packed[] }

function pack(G: Geo): Packed {
  const f = (a: number[]) => new Float32Array(a);
  return { pos: f(G.pos), nrm: f(G.nrm), uv: f(G.uv), lit: f(G.lit), amb: f(G.amb), dir: f(G.dir), face: f(G.face), idx: G.pos.length / 3 < 65536 ? new Uint16Array(G.idx) : new Uint32Array(G.idx) };
}

export async function runWork(j: Work): Promise<{ result: Done[Work['type']]; move: Transferable[] }> {
  const bufs = (a: ArrayBufferView[]) => [...new Set(a.map((x) => x.buffer as ArrayBuffer))];
  switch (j.type) {
    case 'mips': {
      const result = buildMips(await decodeImage(j.buf), j.kind, j.tile);
      return { result, move: bufs(result.map((m) => m.data)) };
    }
    case 'bake': {
      const L = new Lighter(j.g, j.lamps, j.look, j.atlas.cover[j.g.habit.fam]);
      const result = [0, 1].map((lod) => { const G = geo(); mesh(j.g, L, j.atlas, j.at, lod, G); return pack(G); });
      return { result, move: bufs(result.flatMap((G) => Object.values(G))) };
    }
    default: {
      const never: never = j;
      throw new Error(`unknown work ${String(never)}`);
    }
  }
}

export interface Pool { run<J extends Work>(j: J): Promise<Done[J['type']]>; stop(): void }

/** One worker for the length of a build. Work it cannot do runs here, one job a frame when `paced`. */
export function pool(paced: boolean): Pool {
  const waiting = new Map<number, { j: Work; ok: (v: any) => void; no: (e: unknown) => void }>();
  let w: Worker | null = null, id = 0, chain: Promise<unknown> = Promise.resolve();
  const here = (t: { j: Work; ok: (v: any) => void; no: (e: unknown) => void }) => {
    chain = chain.then(async () => { if (paced) await nextFrame(); return runWork(t.j); }).then((r) => t.ok(r.result), t.no);
  };
  const stop = () => { w?.terminate(); w = null; waiting.forEach(here); waiting.clear(); };
  try {
    if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      w = new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' });
      w.onerror = (e) => { e.preventDefault(); stop(); };
      w.onmessage = (e: MessageEvent) => {
        const t = waiting.get(e.data.id);
        if (!t) return;
        waiting.delete(e.data.id);
        if (e.data.error) here(t); else t.ok(e.data.result);
      };
    }
  } catch { stop(); }
  return {
    run(j) {
      return new Promise((ok, no) => {
        const t = { j, ok, no };
        if (!w) { here(t); return; }
        waiting.set(++id, t); w.postMessage({ id, j });
      });
    },
    stop,
  };
}
