/** Decoder and shaper for the baked glyph pack (see bake_fonts.py). Pure, worker-safe. */
import type { FontFace } from '../core/sink';
import { TAMIL_SCALE, hanScale, isHanChar, isTamilChar } from './measure';

export interface GlyphRun { g: number; adv: number; dx: number; dy: number }
export interface Glyph { adv: number; x0: number; y0: number; x1: number; y1: number; off: number }

interface FaceHeader {
  id: string; script: 'latin' | 'han' | 'tamil'; cap: number; xh: number; asc: number; desc: number;
  glyphs: number; table: number; data: number; cmap: number[];
  clusters?: Record<string, number[][]>; kern?: number[];
}

export class Face {
  readonly id: string; readonly script: FaceHeader['script'];
  readonly cap: number; readonly xh: number; readonly asc: number; readonly desc: number;
  readonly cmap = new Map<number, number>();
  readonly clusters = new Map<string, GlyphRun[]>();
  maxCluster = 1;
  private kern = new Map<number, number>();
  private outlines = new Map<number, Float32Array[]>();

  constructor(private h: FaceHeader, private dv: DataView, private bytes: Uint8Array) {
    this.id = h.id; this.script = h.script; this.cap = h.cap; this.xh = h.xh; this.asc = h.asc; this.desc = h.desc;
    let c = 0;
    for (let i = 0; i < h.cmap.length; i += 2) { c += h.cmap[i]; this.cmap.set(c, h.cmap[i + 1]); }
    if (h.clusters) for (const k in h.clusters) {
      this.clusters.set(k, h.clusters[k].map((r) => ({ g: r[0], adv: r[1], dx: r[2] ?? 0, dy: r[3] ?? 0 })));
      this.maxCluster = Math.max(this.maxCluster, k.length);
    }
    const kn = h.kern ?? [];
    for (let i = 0; i < kn.length; i += 3) this.kern.set(kn[i] * 65536 + kn[i + 1], kn[i + 2]);
  }

  glyph(g: number): Glyph {
    const o = this.h.table + g * 16, d = this.dv;
    return { adv: d.getInt16(o, true), x0: d.getInt16(o + 2, true), y0: d.getInt16(o + 4, true), x1: d.getInt16(o + 6, true), y1: d.getInt16(o + 8, true), off: d.getUint32(o + 12, true) };
  }
  kerning(a: number, b: number) { return this.kern.size ? this.kern.get(a * 65536 + b) ?? 0 : 0; }

  /** Outline contours as flat [x, y, onCurve, ...] in 1/1000 em, y up. */
  outline(g: number): Float32Array[] {
    let o = this.outlines.get(g);
    if (o) return o;
    const b = this.bytes;
    let p = this.h.data + this.glyph(g).off;
    const read = () => { let v = 0, s = 0, c: number; do { c = b[p++]; v |= (c & 127) << s; s += 7; } while (c & 128); return v; };
    const unzz = (v: number) => (v & 1 ? -((v + 1) >> 1) : v >> 1);
    o = [];
    let x = 0, y = 0;
    for (let n = read(); n > 0; n--) {
      const m = read(), c = new Float32Array(m * 3);
      for (let i = 0; i < m; i++) {
        const a = read();
        x += unzz(a >> 1); y += unzz(read());
        c[i * 3] = x; c[i * 3 + 1] = y; c[i * 3 + 2] = a & 1;
      }
      o.push(c);
    }
    this.outlines.set(g, o);
    return o;
  }
}


export class FontPack {
  readonly faces = new Map<string, Face>();
  constructor(buf: ArrayBuffer | Uint8Array) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.byteLength < 8 || dv.getUint32(0) !== 0x53524631) throw new Error('not a glyph pack');
    const n = dv.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + n))) as { faces: FaceHeader[] };
    const blob = u8.subarray(8 + n), bdv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    for (const f of head.faces) this.faces.set(f.id, new Face(f, bdv, blob));
  }
  private chains = new Map<string, Face[]>();
  chain(style: FontFace): Face[] {
    let c = this.chains.get(style);
    if (!c) {
      const serif = style === 'serif' || style === 'script';
      const ids = [style, 'bold', ...(serif ? ['han-serif', 'han-sans', 'tamil-serif', 'tamil-sans'] : ['han-sans', 'tamil-sans']), 'hangul'];
      c = [...new Set(ids)].map((i) => this.faces.get(i)).filter((f): f is Face => !!f);
      this.chains.set(style, c);
    }
    return c;
  }
}

/** One shaped cluster. `adv` and offsets are in layout units (1/1000 em); glyph coordinates scale by `k` and shift up by `lift`. */
export interface Cluster { face: Face; runs: GlyphRun[]; adv: number; k: number; lift: number; text: string; space: boolean; han: boolean }

const SWAPS: Record<string, string> = { '\u00a0': ' ', '\u200b': '', '\u200d': '', '\u200c': '', '\ufeff': '', '®': '', '™': '', '©': '' };

/** Normalise and drop characters no face can draw. */
export function shape(pack: FontPack, input: string, style: FontFace = 'bold'): Cluster[] {
  let s = input.normalize('NFC').replace(/[\u00a0\u200b-\u200d\ufeff®™©]/g, (m) => SWAPS[m]).replace(/[\u{1d400}-\u{1d7ff}]/gu, (m) => m.normalize('NFKC'));
  s = s.replace(/\s+/g, ' ').trim();
  const chain = pack.chain(style);
  const out: Cluster[] = [], hs = hanScale(style), cap = chain[0]?.cap ?? 720;
  const add = (face: Face, runs: GlyphRun[], text: string, c: number) => {
    const han = face.script === 'han', k = han ? hs : face.script === 'tamil' ? TAMIL_SCALE : 1;
    // CJK ideographs are centred on about 0.38 em; align that centre with the Latin capitals.
    const lift = han ? cap / 2 - 380 * k : 0;
    out.push({ face, runs, adv: runs.reduce((a, q) => a + q.adv, 0) * k, k, lift, text, space: c === 32, han: isHanChar(c) });
  };
  let i = 0, skip: Face | undefined;
  const serifHan = chain.find((f) => f.id === 'han-serif');
  if (serifHan) for (const ch of s) { const c = ch.codePointAt(0)!; if (isHanChar(c) && c < 0xac00 && !serifHan.cmap.has(c)) { skip = serifHan; break; } }
  while (i < s.length) {
    const c = s.codePointAt(i)!;
    const len = c > 0xffff ? 2 : 1;
    const ch = s.slice(i, i + len);
    if (isTamilChar(c)) {
      let done = false;
      for (const f of chain) {
        if (f.script !== 'tamil') continue;
        for (let L = Math.min(f.maxCluster, s.length - i); L > 0; L--) {
          const k = s.slice(i, i + L), r = f.clusters.get(k);
          if (r) { add(f, r, k, c); i += L; done = true; break; }
          if (L === 1 && f.cmap.has(c)) {
            const g = f.cmap.get(c)!;
            add(f, [{ g, adv: f.glyph(g).adv, dx: 0, dy: 0 }], k, c); i++; done = true;
          }
        }
        if (done) break;
      }
      if (!done) i++;
      continue;
    }
    i += len;
    let face: Face | undefined, g: number | undefined;
    for (const f of chain) { if (f === skip) continue; g = f.cmap.get(c); if (g !== undefined) { face = f; break; } }
    if (!face) {
      const alt = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (alt && alt !== ch && [...alt].every((a) => chain.some((f) => f.cmap.has(a.codePointAt(0)!)))) out.push(...shape(pack, alt, style));
      continue;
    }
    const space = ch === ' ';
    if (space && (!out.length || out[out.length - 1].space)) continue;
    add(face, [{ g: g!, adv: face.glyph(g!).adv, dx: 0, dy: 0 }], ch, c);
  }
  while (out.length && out[out.length - 1].space) out.pop();
  return out;
}
