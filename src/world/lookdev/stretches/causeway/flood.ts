// Light thrown by the one-sided truss, evaluated in route coordinates.
import * as THREE from 'three';
import { S0, S1, TRUSS_H, TRUSS_OUT, trussPosts, type Deck } from './plan';

export interface Flood { s: number; d: number; h: number; aim: number; k: number; near: boolean }
export const SPAN = 22, MAP0 = S0 - 10, MAP1 = S1 + 20;

/** Metres between fixture groups on the truss. */
export const PITCH = 8;
export const perSpan = (a: number, b: number) => Math.max(2, Math.round((b - a) / PITCH));

/** Fixture groups along the truss, alternately aimed near and far across the deck. */
export function fixtures(D: Deck): Flood[] {
  const posts = trussPosts(), out: Flood[] = [];
  for (let i = 0; i + 1 < posts.length; i++) {
    const a = posts[i], b = posts[i + 1], n = perSpan(a, b);
    for (let j = 0; j < n; j++) {
      const s = a + ((j + 0.5) / n) * (b - a), hw = D.hw(s), near = j % 2 === 0;
      out.push({ s, d: hw + TRUSS_OUT - 1.1, h: TRUSS_H - 0.7, aim: near ? hw * 0.65 : -hw * 0.6, k: (near ? 1.5 : 3.4) * ((b - a) / n / PITCH), near });
    }
  }
  return out;
}

/** Irradiance on the deck from the fixture row. */
export function irradiance(list: Flood[], s: number, d: number, h = 0) {
  let e = 0;
  for (const f of list) {
    const ds = s - f.s;
    if (ds > 36 || ds < -36) continue;
    const dd = d - f.d, dh = h - f.h, d2 = ds * ds + dd * dd + dh * dh, dist = Math.sqrt(d2);
    const ad = f.aim - f.d, al = Math.hypot(ad, f.h);
    const c = (dd * ad - dh * f.h) / (dist * al);
    const c0 = f.near ? 0.5 : 0.55, cone = Math.min(1, Math.max(0, (c - c0) / (0.98 - c0)));
    e += (f.k * cone * cone * Math.max(0, -dh / dist) * 120) / (d2 + 20);
  }
  return e;
}

/** r: irradiance / 4, g: 1 where a barrier stands on that side. */
export function bakeFlood(D: Deck, list: Flood[]) {
  const W = 320, H = 88, data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W; i++) {
    const s = MAP0 + ((i + 0.5) / W) * (MAP1 - MAP0), hw = D.hw(s);
    for (let j = 0; j < H; j++) {
      const d = (((j + 0.5) / H) * 2 - 1) * SPAN, k = (j * W + i) * 4;
      let e = irradiance(list, s, d, D.rise(s));
      // The barrier shades the strip at its foot.
      const side = d > 0 ? 1 : -1, edge = hw - Math.abs(d);
      if (D.walled(s, side)) e *= 0.55 + 0.45 * Math.min(1, Math.max(0, edge / (side > 0 ? 2.4 : 0.8)));
      data[k] = Math.min(255, (e / 4) * 255);
      data[k + 1] = D.walled(s, side) ? 255 : 0;
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, W, H);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
