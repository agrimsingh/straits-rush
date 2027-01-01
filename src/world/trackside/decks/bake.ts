// Soft deck detail written into the maps the kit already samples, so it costs nothing per pixel.
import * as THREE from 'three';
import { BIN_CAP, BIN_LEN, WEAR, type Bake } from '../bake';
import type { Ctx } from '../ctx';
import { clamp, smooth } from '../geo';
import { STEP } from '../street/layout';
import { laneHalf, type DeckRow, type Decks } from './layout';
import { KIND } from './styles';

/** Visit every texel of a folded strip (see bakeTextures) over the main route's deck rows. */
function eachTexel(u: Record<string, THREE.IUniform>, tex: string, lay: string, w: number, h: number, k: number, b: Bake, d: Decks, f: (o: number, r: DeckRow, x: number, s: number) => void) {
  const t = u[tex]?.value as THREE.DataTexture | undefined, L = u[lay]?.value as THREE.Vector4 | undefined;
  if (!t?.image?.data || !L) return;
  const R = L.x, W = L.z;
  for (let c = 0; c < L.y; c++) for (let r = -1; r <= R; r++) {
    const j = clamp(c * R + r, 0, h - 1), s = ((j + 0.5) / h) * b.total;
    const row = d.rows[Math.round(s / STEP)];
    if (s > b.len || !row?.r) continue;
    const o = (r + 1) * W + c * w * k;
    for (let i = 0; i < w; i++) f(o + i, row, ((i + 0.5) / w) * 2 * b.half - b.half, s);
  }
  t.needsUpdate = true;
}

/** Wheel ruts in the rubber map, contact shade in the occlusion map, and fewer scattered decals under decks. */
export function bakeDecks(u: Record<string, THREE.IUniform>, b: Bake, ctx: Ctx, d: Decks, lean: boolean) {
  const pi = ctx.paths[0]!, hw = (s: number) => ctx.sample(pi, s).halfWidth;
  const rub = (u.uRub?.value as THREE.DataTexture | undefined)?.image?.data as Uint8Array | undefined;
  if (rub) eachTexel(u, 'uRub', 'uRubL', b.ww, b.wh, 1, b, d, (o, r, x, s) => {
    const st = r.r!, half = laneHalf(st, r.hw), lw = (2 * half) / (st.lanes || 1);
    let add = 0;
    if (st.lanes && r.lanes > 0 && Math.abs(x) < half) {
      const lane = Math.floor((half - x) / lw), lc = half - x - (lane + 0.5) * lw;
      const vary = 0.75 + 0.25 * Math.sin(s * 0.21 + lane * 2.1) * Math.sin(s * 0.057 + lane);
      add = (0.34 * Math.exp(-(((Math.abs(lc) - 0.85) / 0.4) ** 2)) + 0.12 * Math.exp(-((lc / 0.3) ** 2))) * vary * r.lanes;
    }
    // Grime along the foot of the gutter.
    const k = x > 0 ? 0 : 1, e = hw(s) - Math.abs(x);
    if (e > 0) add = Math.max(add, 0.25 * (1 - smooth(st.st.margin, st.st.margin + 0.6, e)) * r.side[k]);
    rub[o] = Math.min(255, rub[o]! + Math.round(255 * add * r.w));
  });

  const light = (u.uBake?.value as THREE.DataTexture | undefined)?.image?.data as Uint16Array | undefined;
  if (light) eachTexel(u, 'uBake', 'uBakeL', b.w, b.h, 2, b, d, (o, r, x, s) => {
    const st = r.r!.st, k = x > 0 ? 0 : 1, e = hw(s) - Math.abs(x);
    if (e < -0.5) return;
    let occ = (1 - smooth(0, st.margin + 0.8, e)) * r.side[k] * (st.kind === KIND.circuit ? 0.15 : 0.25);
    if (r.kerb[k] > 0.3) occ = Math.max(occ, 0.2 * (1 - smooth(0, 0.6, Math.abs(e - (r.inset[k] - r.kerb[k])))));
    if (occ > 0) light[o * 4 + 3] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(light[o * 4 + 3]!) * (1 - occ * r.w));
  });

  // The chase shader ignores cracks and tar, and laned decks keep the first three marks of each bin.
  const bins = (u.uBins?.value as THREE.DataTexture | undefined)?.image?.data as Float32Array | undefined;
  if (lean && bins) for (const r of d.stretches) for (let i = Math.ceil(r.i0 / BIN_LEN); (i + 1) * BIN_LEN <= r.i1; i++) {
    const o = i * BIN_CAP * 8, keep = r.lanes ? 3 : 5;
    let n = 0;
    for (let m = 0; m < BIN_CAP && bins[o + m * 8 + 2]! > 0; m++) {
      const a = o + m * 8, cell = Math.round(bins[a + 6]!);
      if (n >= keep || (!b.local && cell >= WEAR.crack && cell !== 11 && cell !== 12 && cell !== WEAR.scuff)) continue;
      bins.copyWithin(o + n * 8, a, a + 8); n++;
    }
    bins.fill(0, o + n * 8, o + BIN_CAP * 8);
  }
}
