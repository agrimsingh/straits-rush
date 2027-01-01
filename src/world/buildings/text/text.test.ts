import * as THREE from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TextReq } from '../core/sink';
import { AtlasCore, packPainter } from './atlas';
import { GLYPH_ASSET, createTextAtlas } from './index';
import { FontPack, shape } from './glyphs';
import { renderText } from './layout';
import { estimateAspect } from './measure';
import { AtlasUpload, MipChain } from './upload';

/** A pack whose glyphs are all rectangles. */
function toyPack() {
  const faces: any[] = [], chunks: number[] = [];
  const face = (id: string, script: string, chars: string, n: number, clusters?: object) => {
    const table = chunks.length, dv = new DataView(new ArrayBuffer(n * 16)), data: number[] = [];
    const vi = (v: number) => { while (v > 127) { data.push((v & 127) | 128); v >>= 7; } data.push(v); };
    const zz = (v: number) => (v < 0 ? -v * 2 - 1 : v * 2);
    for (let g = 0; g < n; g++) {
      const sp = script === 'latin' && g === 0;
      [600, sp ? 0 : 100, 0, sp ? 0 : 500, sp ? 0 : 700].forEach((v, i) => dv.setInt16(g * 16 + i * 2, v, true));
      dv.setUint32(g * 16 + 12, data.length, true);
      if (sp) { vi(0); continue; }
      vi(1); vi(4);
      for (const [x, y] of [[100, 0], [0, 700], [400, 0], [0, -700]]) { vi((zz(x) << 1) | 1); vi(zz(y)); }
    }
    chunks.push(...new Uint8Array(dv.buffer)); const at = chunks.length; chunks.push(...data);
    while (chunks.length % 4) chunks.push(0);
    const cps = [...chars].map((c) => [c.codePointAt(0)!, [...chars].indexOf(c)]).sort((a, b) => a[0] - b[0]);
    faces.push({ id, script, cap: 700, xh: 500, asc: 800, desc: 200, glyphs: n, table, data: at, cmap: cps.flatMap(([c, g], i) => [c - (i ? cps[i - 1][0] : 0), g]), clusters });
  };
  face('bold', 'latin', ' ABCDabcd', 9);
  face('han-sans', 'han', '咖啡店', 3);
  face('tamil-sans', 'tamil', 'கெிா', 4, { 'கொ': [[1, 600], [0, 600], [3, 600]] });
  const raw = new TextEncoder().encode(JSON.stringify({ v: 1, faces })), hj = new Uint8Array(Math.ceil(raw.length / 4) * 4).fill(32); hj.set(raw);
  const out = new Uint8Array(8 + hj.length + chunks.length);
  out.set([83, 82, 70, 49]); new DataView(out.buffer).setUint32(4, hj.length, true); out.set(hj, 8); out.set(chunks, 8 + hj.length);
  return out.buffer;
}
const req = (text: string, o: Partial<TextReq> = {}): TextReq => ({ text, face: 'bold', vertical: false, aspect: 4, ...o });
const ink = (a: ArrayLike<number>, t: number) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] > t) n++; return n; };

describe('text atlas', () => {
  const pack = new FontPack(toyPack());

  it('shapes mixed scripts and drops unsupported characters', () => {
    expect(shape(pack, 'A 咖啡 ☃').map((c) => c.text).join('')).toBe('A 咖啡');
    expect(shape(pack, 'கொ')[0].runs.map((r) => r.g)).toEqual([1, 0, 3]);
  });

  it('fills the requested box without touching the margin', () => {
    for (const [t, v, w, h] of [['ABCD', false, 200, 64], ['ABCD\n咖啡', false, 160, 96], ['咖啡店', true, 64, 192], ['ab cd ab', false, 96, 96]] as const) {
      const c = renderText(pack, t, 'bold', v, w, h, 3)!;
      expect(ink(c, 0.5)).toBeGreaterThan(w * h * 0.1);
      expect(ink(c.subarray(0, w * 2), 0.01)).toBe(0);
      expect(ink(c.subarray(w * (h - 2)), 0.01)).toBe(0);
    }
    // 4 glyphs of 600 units minus side bearings: (2200 x 700) at full width
    expect(ink(renderText(pack, 'ABCD', 'bold', false, 222, 72, 0)!, 0.5)).toBeCloseTo(4 * 40 * 70, -3);
    expect(estimateAspect('Kopitiam Corner')).toBeGreaterThan(8);
  });

  it('shares, ref-counts and recycles slots', () => {
    const a = new AtlasCore(512, packPainter(pack, true));
    const s = a.acquire(req('AB'))!;
    expect(a.acquire(req('AB'))).toBe(s);
    expect(ink(a.data, 128)).toBeGreaterThan(100);
    a.release(req('AB'));
    let i = 0;
    while (i < 400 && a.acquire(req('A'.repeat(1) + String.fromCharCode(0x1000 + i++)))) { /* fill */ }
    expect(a.misses).toBe(1);
    expect(a.acquire(req('AB'))).toBe(s);
    a.release(req('A' + String.fromCharCode(0x1000)));
    expect(a.acquire(req('BC'))).not.toBeNull();
    a.clear(); expect(a.count).toBe(0);
  });

  it('works headless, with or without assets', async () => {
    const t = createTextAtlas({ size: 256, read: async () => toyPack() });
    const early = t.acquire(req('CD'));
    await t.ready!(); t.flush();
    expect(early).not.toBeNull(); expect(t.mode).toBe('baked'); expect(ink(t.core.data, 128)).toBeGreaterThan(50);
    t.dispose();
    const warn = console.warn; console.warn = () => {};
    const m = createTextAtlas({ size: 256, read: () => Promise.reject(new Error('missing')) });
    await m.ready!(); console.warn = warn;
    expect(m.acquire(req('CD'))).toBeNull();
  });

  it('uploads only changed rows and keeps every mip in step', () => {
    const S = 1024, a = new AtlasCore(S, packPainter(pack, true)), tex = new THREE.DataTexture(a.data, S, S, THREE.RedFormat);
    const u = new AtlasUpload(a, tex); tex.needsUpdate = true;
    a.acquire(req('AB'));
    const v = tex.version; u.flush();
    expect(tex.version).toBe(v + 1);
    const gpu = u.chain.levels.map((l) => l.data.slice()), store: Record<number, number> = {};
    const gl = {
      TEXTURE_2D: 1, UNPACK_ALIGNMENT: 2, UNPACK_FLIP_Y_WEBGL: 3, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 4, UNPACK_ROW_LENGTH: 5, RED: 6, UNSIGNED_BYTE: 7,
      isContextLost: () => false,
      texSubImage2D: (_t: number, i: number, x: number, y: number, w: number, h: number, _f: number, _ty: number, d: Uint8Array, o: number) => {
        for (let k = 0; k < h; k++) gpu[i].set(d.subarray(o + k * store[5], o + k * store[5] + w), (y + k) * (S >> i) + x);
      },
    };
    const props = { __webglTexture: {}, __version: tex.version };
    u.bind({ getContext: () => gl, properties: { get: () => props }, state: { bindTexture() {}, pixelStorei: (k: number, n: number) => { store[k] = n; } } } as any);
    const many = Array.from({ length: 300 }, (_, i) => req('C' + String.fromCharCode(0x1000 + i)));
    a.acquire(many[0]); u.flush();
    expect(u.bytes).toBeGreaterThan(0); expect(u.bytes).toBeLessThan(S * S * 0.05);
    for (const r of many.slice(1)) { if (!a.acquire(r)) for (const q of many.slice(0, 40)) a.release(q); a.acquire(r); u.flush(); }
    for (const r of many) a.release(r);
    a.acquire(req('DCBA', { aspect: 9 })); u.flush();
    expect(tex.version).toBe(v + 1); expect(store[5]).toBe(0);
    u.chain.levels.forEach((l, i) => expect(Buffer.compare(gpu[i], l.data)).toBe(0));
    const full = new MipChain(a.data, S); full.update({ x0: 0, y0: 0, x1: S, y1: S });
    full.levels.forEach((l, i) => expect(Buffer.compare(gpu[i], l.data)).toBe(0));
  });

  const real = `public/__cursor/assets/${GLYPH_ASSET}`;
  it.skipIf(!existsSync(real))('reorders Tamil vowel signs with the shipped pack', () => {
    const p = new FontPack(new Uint8Array(readFileSync(real)));
    const ka = shape(p, 'க')[0].runs[0].g, ko = shape(p, 'கொ')[0].runs;
    expect(ko.length).toBe(3); expect(ko[1].g).toBe(ka);
    expect(shape(p, 'ஸ்ரீ')[0].text).toBe('ஸ்ரீ');
    expect(shape(p, 'Kedai Kopi 咖啡店', 'serif').length).toBe(14);
  });
});
