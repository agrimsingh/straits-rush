import * as THREE from 'three';
import { CH, F_ITEM, F_THIN, code, type ItemMeta, type V3 } from '../../../src/phone/karts/format';
import type { VehicleEnv } from '../../../src/vehicles/core/types';
import { ItemBatch, instState } from '../../../src/vehicles/items/batch';
import { footing } from '../../../src/vehicles/items/footing';
import { itemGeometry, preloadItemModels } from '../../../src/vehicles/items';
import { PAT, RIG, type KitResult } from '../../../src/vehicles/items/kit';
import { syncItemLook } from '../../../src/vehicles/items/material';
import type { Atlas, Cell } from './atlas';
import { PASS, type Capturer } from './capture';
import { NF, chart, field, toVerts, type Field } from './convert';
import { Mesh, Packer, attr, indices, norm, simplify, vert, vkey, weld, type Vert } from './mesh';

/** key, source lod, triangle budget, chart texels for patterned faces */
const LIST: [string, 0 | 1, number, number][] = [
  ['guli', 1, 400, 0], ['tingkat', 0, 1400, 0], ['tingkat3', 0, 1500, 0], ['tingkat/far', 1, 500, 0], ['tingkat3/far', 1, 560, 0],
  ['takraw_ball', 1, 400, 16], ['homing_kite', 1, 900, 32], ['durian_trap', 0, 1400, 0], ['ice_kacang', 1, 600, 16],
  ['sky_toll', 1, 2200, 64], ['chope_lane', 1, 400, 32], ['@festoons', 1, 600, 0], ['@fender', 1, 200, 0], ['@rope', 1, 100, 0],
];
const PATTERNED = new Set<number>([PAT.sail, PAT.led, PAT.chope, PAT.weave, PAT.ice, PAT.emblem]);
const MORPH: Record<string, { open?: number; brk?: number }> = { sky_toll: { open: 1 }, tingkat: { open: 1.8 }, tingkat3: { open: 1.8 }, durian_trap: { brk: 1 } };

function batch(g: KitResult, st: { open?: number; brk?: number } = {}) {
  const b = new ItemBatch(g, 1), s = instState();
  Object.assign(s, { motion: 0, open: 0, brk: 0, extra: 1, tintA: new THREE.Color(1, 0.55, 0.12), tintB: new THREE.Color(0.95, 0.2, 0.12) }, st);
  b.add(new THREE.Matrix4(), s); b.flush();
  return b;
}

/** Per-vertex deformed positions. */
function posed(cap: Capturer, g: KitResult, st: { open?: number; brk?: number }): Float32Array {
  const b = batch(g, st), src = b.mesh.geometry, n = src.attributes.position.count;
  const idx = new Uint32Array(n * 3); for (let i = 0; i < n; i++) idx.fill(i, i * 3, i * 3 + 3);
  const [p] = cap.tris(b.mesh, src, idx, [PASS.pos], 2);
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) out.set([p[i * 4], p[i * 4 + 1], p[i * 4 + 2]], i * 3);
  b.dispose();
  return out;
}

function pickupColour(col: Float32Array, srf: Float32Array, ex: Float32Array, o: number, out: number[]) {
  const kind = ex[o + 3], ao = 0.45 + 0.55 * srf[o + 2];
  for (let k = 0; k < 3; k++) out[k] = kind === 4 ? ex[o + k] : col[o + k] * ao;
  return kind;
}

export async function bakeItems(env: VehicleEnv, cap: Capturer, atlas: Atlas): Promise<Packer> {
  if (!(await preloadItemModels(env.assets))) throw new Error('no baked pickups');
  syncItemLook(0.3);
  const pk = new Packer();
  const cell: Cell = atlas.cell(512);
  // All pickups share one atlas.
  {
    const R = 1024, img = new Float32Array(R * R * 4), c = [0, 0, 0];
    for (const key of ['tingkat', 'tingkat3', 'guli']) for (const l of [1, 0] as const) {
      const g = itemGeometry(key, l), b = batch(g), src = b.mesh.geometry;
      const [col, srf, ex] = cap.uv(b.mesh, src, indices(src), attr(src, 'uv'), R, [PASS.col, PASS.srf, PASS.extra]);
      for (let o = 0; o < img.length; o += 4) if (col[o + 3]) { pickupColour(col, srf, ex, o, c); img.set([c[0], c[1], c[2], 1], o); }
      b.dispose();
    }
    atlas.put(cell, img, R);
  }
  const models = new Map<string, { meta: ItemMeta; lods: Mesh[] }>();
  for (const [name, lod, budget, texels] of LIST) {
    const key = name.split('/')[0], g = itemGeometry(key, lod), baked = g.solid.userData.pickup === 3;
    const st = key === '@festoons' ? { open: 1 } : {};
    const b = batch(g, st), src = b.mesh.geometry, idx = indices(src);
    const P = key === '@festoons' ? posed(cap, g, st) : attr(src, 'position'), nA = src.attributes.normal as THREE.BufferAttribute;
    const rig = attr(src, 'iRig'), pat = attr(src, 'iPat'), pbr = attr(src, 'iPbr'), UV = attr(src, 'uv');
    const mo = MORPH[key], Q = mo ? posed(cap, g, mo) : null;
    const verts: Vert[] = [];
    for (let i = 0; i < P.length / 3; i++) {
      const v = vert({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n: norm([nA.getX(i), nA.getY(i), nA.getZ(i)]), uv: baked ? atlas.map(cell, UV[i * 2], UV[i * 2 + 1]) : atlas.white.slice() });
      if (Q) v.q = [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]];
      const op = rig[i * 4];
      if (!baked && op === RIG.tail) { v.x = rig[i * 4 + 1]; v.b0 = 1; }
      else if (!baked && op === RIG.flutter) v.x = Math.min(1, rig[i * 4 + 1] * 20);
      else if (!baked && op === RIG.unwind) { v.x = Math.min(1, Math.max(0, (v.p[2] + 1.2) / 3.8)); v.b0 = 1; }
      if (!baked && pat[i * 4 + 1] >= 0) { v.b1 = 1 + Math.round(pat[i * 4 + 1] * 200); }
      verts.push(v);
    }
    const T = idx.length / 3;
    const fill = (list: number[], N: number, charted: boolean) => {
      const [col, srf, em, ex] = cap.tris(b.mesh, src, list, [PASS.col, PASS.srf, PASS.em, PASS.extra], N);
      const F: Field = field(list.length / 3, N), codes = new Int32Array(list.length / 3), c = [0, 0, 0];
      for (let t = 0; t < list.length / 3; t++) {
        const i0 = list[t * 3];
        let peak = 0;
        for (let s = 0; s < F.S; s++) { const o = (t * F.S + s) * 4; peak = Math.max(peak, em[o], em[o + 1], em[o + 2]); }
        let ch = 0, flags = F_ITEM;
        if (baked) {
          const kind = pat[i0 * 4];
          if (kind === 4 || kind === 3) ch = CH.always;
        } else {
          if (peak > 0.08) ch = pat[i0 * 4 + 1] >= 0 ? CH.beacon : CH.always;
          if (pat[i0 * 4] === PAT.sail || pat[i0 * 4] === PAT.cloth) flags |= F_THIN;
        }
        codes[t] = code(0, ch, flags);
        for (let s = 0; s < F.S; s++) {
          const i = t * F.S + s, o = i * 4, d = i * NF;
          if (!col[o + 3]) continue;
          F.cov[i] = 1;
          let e = 0;
          if (baked) {
            const kind = pickupColour(col, srf, ex, o, c);
            e = kind === 4 ? 0.7 : kind === 3 ? Math.min(3, 0.6 + pbr[i0 * 4 + 2]) : 0;
            F.d.set([c[0], c[1], c[2], srf[o], srf[o + 1], 0.7 + 0.3 * srf[o + 2], kind === 0 || kind === 6 ? 0.8 : 0.2, e, 0, 0, 0], d);
            continue;
          }
          for (let k = 0; k < 3; k++) c[k] = col[o + k];
          if (ch) {
            e = Math.min(3.5, Math.max(0.8, peak * 0.6));
            for (let k = 0; k < 3; k++) c[k] = charted ? Math.max(col[o + k] * 0.5, em[o + k] / peak) : em[o + k] / peak;
          }
          F.d.set([c[0], c[1], c[2], srf[o], srf[o + 1], 0.75 + 0.25 * srf[o + 2], srf[o] < 0.35 && srf[o + 1] < 0.5 ? 0.6 : 0, e, 0, 0, 0], d);
        }
      }
      return { F, codes };
    };
    const plain: number[] = [], rich: number[] = [];
    for (let t = 0; t < T; t++) (!baked && texels && PATTERNED.has(pat[idx[t * 3] * 4]) ? rich : plain).push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    const m = new Mesh();
    if (plain.length) {
      const r = fill(plain, 4, false);
      let p = toVerts(verts, plain, r.F, { colour: !baked, code: (t) => r.codes[t], split: 0.14, post: (v, f) => { if (baked) v.ao = f[5]; } });
      if (!baked) p = weld(p, vkey);
      m.append(simplify(p, Math.max(100, budget - rich.length / 3), { uv: baked ? 4 : 0 }));
    }
    if (rich.length) {
      const n = rich.length / 3 > 300 ? Math.min(texels, 8) : texels;
      const r = fill(rich, n, true);
      m.append(chart(atlas, verts, rich, r.F, n, (t) => r.codes[t]));
    }
    b.dispose();
    const f = footing(key, g);
    const meta: ItemMeta = { kind: 'item', id: key, size: g.size.toArray() as V3, drop: f.drop, radius: f.R, half: g.solid.userData.half ?? g.size.y / 2, morph: mo ? mo.open ?? mo.brk ?? 0 : 0 };
    const e = models.get(key);
    if (e) e.lods.push(m); else models.set(key, { meta, lods: [m] });
    console.log(`item ${name}: ${m.tris} (${rich.length / 3} charted)`);
  }
  for (const { meta, lods } of models.values()) pk.model(meta, lods);
  return pk;
}
