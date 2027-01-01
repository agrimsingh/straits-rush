// Takes over the barriers of the Smith Street dressing where the market stands.
import * as THREE from 'three';
import { Buf, G, STRIDE } from '../../../lookdev/stretch/dress/geo';
import type { Layer, Route } from '../../../lookdev/stretch/dress/site';
import { MARKET, handover, type Market } from './plan';

/** Splits a buffer by the centre of each triangle. */
function split(b: Buf, take: (x: number, z: number) => boolean): [Buf, Buf] {
  const a = b.a, I = b.idx, side = new Uint8Array(b.tris);
  for (let t = 0; t < b.ni; t += 3) {
    const p = I[t]! * STRIDE, q = I[t + 1]! * STRIDE, r = I[t + 2]! * STRIDE;
    side[t / 3] = take((a[p]! + a[q]! + a[r]!) / 3, (a[p + 2]! + a[q + 2]! + a[r + 2]!) / 3) ? 1 : 0;
  }
  const part = (k: number) => {
    const o = new Buf(), map = new Int32Array(b.n).fill(-1);
    o.a = new Float32Array(b.n * STRIDE); o.idx = new Uint32Array(b.ni);
    for (let t = 0; t < b.ni; t++) {
      if (side[(t / 3) | 0] !== k) continue;
      const v = I[t]!;
      if (map[v]! < 0) { map[v] = o.n; o.a.set(a.subarray(v * STRIDE, (v + 1) * STRIDE), o.n++ * STRIDE); }
      o.idx[o.ni++] = map[v]!;
    }
    return o;
  };
  return [part(1), part(0)];
}

/** Where the market ends on one side: the nearest joint between two modules of the stretch's own barrier, which stops at s 922 on the left. */
export function seam(R: Route, side: number, at = MARKET[1]) {
  const len = (side > 0 ? 922 : R.s1) - R.s0, L = len / Math.round(len / 2.5);
  return R.s0 + Math.round((at - R.s0) / L) * L;
}

/** Takes the barriers inside the market out of `list`. Returns what to keep for dev captures. */
export function handMarket<C extends { layer: Layer; g: G }>(list: C[], o: Omit<Market, 'bufs'> & { former: Buf[] }): C[] {
  if (!handover.kit) return [];
  const { former, ...rest } = o, R = o.site.route;
  const left = seam(R, 1), right = seam(R, -1);
  const take = (x: number, z: number) => { const l = R.loc(x, z); return l.s < (l.offset > 0 ? left : right); };
  const kept: C[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i]!;
    if (c.layer !== 'barrier') continue;
    const [yes, no] = split(c.g.b, take);
    if (!yes.ni) continue;
    if (handover.dev) kept.push({ ...c, g: new G(yes) });
    if (no.ni) list[i] = { ...c, g: new G(no) }; else list.splice(i, 1);
  }
  const bufs = [...list.filter((c) => c.layer !== 'ground' && c.layer !== 'barrier').map((c) => ({ layer: c.layer, b: c.g.b })), ...former.map((b) => ({ layer: 'facade', b }))];
  handover.market = { ...rest, bufs };
  const next = handover.next;
  if (next) {
    // A second market carries on past this one.
    const l2 = seam(R, 1, next.end), r2 = seam(R, -1, next.end);
    const more = (x: number, z: number) => { const l = R.loc(x, z); return l.s < (l.offset > 0 ? l2 : r2); };
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i]!;
      if (c.layer !== 'barrier') continue;
      const [yes, no] = split(c.g.b, more);
      if (!yes.ni) continue;
      if (next.dev) next.stock.push(yes);
      if (no.ni) list[i] = { ...c, g: new G(no) }; else list.splice(i, 1);
    }
    next.bufs = bufs;
  }
  return kept;
}

export function keepStock(root: THREE.Object3D, b: Buf, mat: THREE.Material) {
  const m = new THREE.Mesh(b.geometry(), mat); m.name = 'it-chinatown-d-stock'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false;
  root.add(m); handover.stock.push(m);
}
