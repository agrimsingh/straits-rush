// Lets kit.cut() reach the markings drawn in the road shader.
import * as THREE from 'three';
import { Ctx } from '../ctx';
import { D } from '../surface';
import type { Trackside } from '../types';
import { STEP, TEXELS, widthOf, type Layout } from './layout';

/** Same shape as TracksideCut, which this kit may predate. */
export interface Cut { layers: string[]; box: THREE.Box3; hit(x: number, y: number, z: number, v: number, g: THREE.BufferGeometry): boolean }
type Cutter = { cut?: (c: Cut) => () => void };

/** Bits in texel 4.z: street paint, left limit line, right limit line. */
export const HIDE = { paint: 1, left: 2, right: 4 } as const;

/** A stand-in decal vertex, so cuts that inspect attributes see a plain marking. */
function probe() {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['aUv', 2], ['color', 3], ['aMat', 4], ['aExt', 4], ['aLit', 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n), n));
  g.setIndex([0, 0, 0]);
  g.attributes.aMat!.setX(0, D.rect);
  g.attributes.normal!.setY(0, 1);
  return g;
}

/** Rows whose markings a decal cut removes. */
export function cutRows(ctx: Ctx, l: Layout, c: Cut): Map<number, number> {
  const out = new Map<number, number>();
  if (!c.layers.includes('decal')) return out;
  const pi = ctx.paths[0]!, g = probe(), b = c.box;
  const hit = (q: ReturnType<Ctx['frameAt']>, d: number) => {
    const [x, y, z] = Ctx.pt(q, d, ctx.lift);
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) return false;
    g.attributes.position!.setXYZ(0, x, y, z); g.attributes.aUv!.setXY(0, d, q.s);
    return c.hit(x, y, z, 0, g);
  };
  try {
    l.rows.forEach((r, i) => {
      if (!r.run) return;
      const q = ctx.frameAt(pi, Math.min(l.length - 0.01, i * STEP)), m = q.halfWidth + 1;
      if (q.pos.x < b.min.x - m || q.pos.x > b.max.x + m || q.pos.z < b.min.z - m || q.pos.z > b.max.z + m) return;
      const bits = (hit(q, r.left - widthOf(r.run, r.laneW) / 2) ? HIDE.paint : 0) | (hit(q, q.halfWidth - 0.16) ? HIDE.left : 0) | (hit(q, 0.16 - q.halfWidth) ? HIDE.right : 0);
      if (bits) out.set(i, bits);
    });
  } catch { out.clear(); }
  return out;
}

/** Something outside the kit's meshes that belongs to one stretch of edge. */
export interface Beside { at: [number, number, number]; show(): () => void }

/**
 * Show each item until a cut removes the kit's solid geometry at its point. Probing a little above
 * the ground reaches cuts that start at road level.
 */
export function keepBeside(items: Beside[]) {
  const g = probe(), live = new Set<Cut>();
  g.attributes.aMat!.setXYZW(0, 0.8, 0, 1, 0);
  const state = items.map((it) => ({ it, hide: it.show() as (() => void) | null }));
  const gone = (c: Cut, [x, y, z]: Beside['at']) => {
    const b = c.box;
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) return false;
    g.attributes.position!.setXYZ(0, x, y + 0.5, z);
    try { return c.hit(x, y + 0.5, z, 0, g); } catch { return false; }
  };
  const sync = () => {
    for (const s of state) {
      const off = [...live].some((c) => gone(c, s.it.at));
      if (off && s.hide) { s.hide(); s.hide = null; } else if (!off && !s.hide) s.hide = s.it.show();
    }
  };
  return {
    cut(c: Cut): () => void {
      if (!state.length || !c.layers.includes('solid')) return () => {};
      live.add(c); sync();
      return () => { if (live.delete(c)) sync(); };
    },
    clear() { for (const s of state) { s.hide?.(); s.hide = null; } state.length = 0; },
  };
}

/** Follow cuts made through kit.cut() and mirror them into the layout texture. */
export function followCuts(kit: Trackside, ctx: Ctx, l: Layout, data: Float32Array, changed: () => void, beside: Beside[] = []): () => void {
  const k = kit as Trackside & Cutter, cut = k.cut, side = keepBeside(beside);
  if (!cut) return side.clear;
  const live = new Set<Map<number, number>>();
  const write = () => {
    for (let i = 0; i < l.rows.length; i++) data[(i * TEXELS + 4) * 4 + 2] = 0;
    for (const rows of live) for (const [i, bits] of rows) { const o = (i * TEXELS + 4) * 4 + 2; data[o] = data[o]! | bits; }
    changed();
  };
  k.cut = (c) => {
    const undo = cut.call(kit, c), rows = cutRows(ctx, l, c), back = side.cut(c);
    if (!rows.size) return () => { back(); undo(); };
    live.add(rows); write();
    return () => { live.delete(rows); write(); back(); undo(); };
  };
  return () => { k.cut = cut; side.clear(); };
}
