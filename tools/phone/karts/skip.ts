import * as THREE from 'three';
import { CH, code, type SkipMeta, type V3 } from '../../../src/phone/karts/format';
import { SkipModel } from '../../../src/vehicles/recovery';
import { BEACON, HOISTS, HULL, MODE, REST_CLAMPS, REST_CORNERS, ROTORS, ROTOR_R, SWIVEL_Y } from '../../../src/vehicles/recovery/geometry';
import { look } from '../../../src/vehicles/recovery/material';
import type { Atlas } from './atlas';
import { PASS, type Capturer } from './capture';
import { NF, chart, field, toVerts } from './convert';
import { Mesh, Packer, attr, indices, norm, simplify, vert, vkey, weld, type Vert } from './mesh';

export function bakeSkip(cap: Capturer, atlas: Atlas): Packer {
  const s = new SkipModel();
  s.mood.joy = 0; s.update(0, 0.5);
  look.value.set(1, 1, 0, 0);
  const mesh = s.object.getObjectByName('skip-body') as THREE.SkinnedMesh, g = mesh.geometry, body = g.drawRange.count;
  const all = indices(g), P = attr(g, 'position'), N = attr(g, 'normal'), SI = attr(g, 'skinIndex'), SW = attr(g, 'skinWeight'), SF = attr(g, 'sSrf');
  const verts: Vert[] = [];
  for (let i = 0; i < P.length / 3; i++) {
    const a = SI[i * 4], w = SW[i * 4 + 1];
    verts.push(vert({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n: norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]), uv: atlas.white.slice(), b0: a, b1: w > 0 ? SI[i * 4 + 1] : a, w }));
  }
  const mode = (i: number) => Math.round(SF[i * 4 + 3] * 255);
  const shoot = (list: number[], n: number) => {
    const [col, srf, em] = cap.tris(mesh, g, list, [PASS.col, PASS.srf, PASS.em], n);
    const F = field(list.length / 3, n), codes = new Int32Array(list.length / 3);
    for (let t = 0; t < codes.length; t++) {
      const md = mode(list[t * 3]);
      const ch = md === MODE.eye ? CH.always : md === MODE.beacon ? CH.beacon : md === MODE.window ? CH.head : 0;
      codes[t] = code(0, ch);
      for (let k = 0; k < F.S; k++) {
        const i = t * F.S + k, o = i * 4;
        F.cov[i] = 1;
        let c = [col[o], col[o + 1], col[o + 2]], e = 0;
        if (md === MODE.eye) { const m = Math.max(em[o], 0.01); c = [em[o] / m, em[o + 1] / m, em[o + 2] / m]; e = Math.min(3, m); }
        else if (md === MODE.beacon) { c = [1, 0.34, 0.02]; e = 2.5; }
        else if (md === MODE.window) { c = [0.9, 0.55, 0.28]; e = 0.9; }
        F.d.set([c[0], c[1], c[2], srf[o], srf[o + 1], srf[o + 2], md <= 1 ? 0.5 : 0, e, 0, 0, 0], i * NF);
      }
    }
    return { F, codes };
  };
  const hull: number[] = [], rich: number[] = [], rig: number[] = [];
  for (let t = 0; t < all.length; t += 3) (t >= body ? rig : mode(all[t]) === MODE.hull ? rich : hull).push(all[t], all[t + 1], all[t + 2]);
  const conv = (l: number[]) => { const r = shoot(l, 4); return weld(toVerts(verts, l, r.F, { code: (t) => r.codes[t], split: 0.16 }), vkey); };
  const out = new Mesh().append(simplify(conv(hull), 2600, { prune: true }));
  // Simplify the hull shell before giving its faces texels.
  const shell = new Mesh(); shell.v = verts; shell.i = rich;
  const keep = new Map(verts.map((v, i) => [v, i]));
  const smesh = simplify(shell, 500, { col: 0 });
  const sl = smesh.i.map((i) => keep.get(smesh.v[i])!);
  const r = shoot(sl, 8);
  out.append(chart(atlas, verts, sl, r.F, 8, (t) => r.codes[t]));
  out.stowed = out.i.length;
  out.append(simplify(conv(rig), 500));
  const pk = new Packer();
  const meta: SkipMeta = { kind: 'skip', id: 'skip', rest: [[0, 0, 0], ...REST_CORNERS, ...REST_CLAMPS, ...HOISTS].map((p) => [...p] as V3), rotors: ROTORS.map((p) => [...p] as V3), rotorR: ROTOR_R, beacon: [...BEACON] as V3, hullZ: HULL.z, swivelY: SWIVEL_Y };
  pk.model(meta, [out]);
  console.log(`skip: ${out.tris}`);
  s.dispose();
  return pk;
}
