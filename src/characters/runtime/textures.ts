/**
 * Texture arrays shared by every character of a batch.
 * albedo: rgb + coverage (cut-outs) or tint mask. surface: normal xy, occlusion, roughness.
 */
import * as THREE from 'three';
import type { TextureSet } from '../shared/format';
import type { Placement } from './build';
import { resize, type Img } from './image';

export interface Decoded { albedo: Img; normal: Img | null; orm: Img | null }

const CELLS = 4; // each layer is a 4x4 grid of cells

export class TextureBank {
  readonly albedo: THREE.DataArrayTexture; readonly surface: THREE.DataArrayTexture;
  private A: Uint8Array; private S: Uint8Array;
  private used: Uint8Array;
  readonly bytes: number;

  constructor(readonly size: number, readonly layers: number, readonly surfSize: number, aniso = 4) {
    this.A = new Uint8Array(size * size * 4 * layers); this.S = new Uint8Array(surfSize * surfSize * 4 * layers);
    this.used = new Uint8Array(layers * CELLS * CELLS);
    this.bytes = (this.A.length + this.S.length) * 1.34;
    const mk = (d: Uint8Array, n: number, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(d, n, n, layers);
      t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
      return t;
    };
    this.albedo = mk(this.A, size, true); this.surface = mk(this.S, surfSize, false);
  }

  /** Cells a texture of this pixel size wants. */
  static span(px: number, size: number) { return px > size / 2 ? 4 : px > size / 4 ? 2 : 1; }

  private alloc(cw: number, ch: number): [number, number, number] | null {
    for (let l = 0; l < this.layers; l++) for (let y = 0; y + ch <= CELLS; y += ch) for (let x = 0; x + cw <= CELLS; x += cw) {
      let free = true;
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (this.used[(l * CELLS + y + j) * CELLS + x + i]) free = false;
      if (!free) continue;
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) this.used[(l * CELLS + y + j) * CELLS + x + i] = 1;
      return [l, x, y];
    }
    return null;
  }

  /** Share of the bank in use. */
  get fill() { let n = 0; for (const u of this.used) n += u; return n / this.used.length; }
  release(at: Placement) {
    const s = at.slot; if (!s) return;
    for (let j = 0; j < s[3]; j++) for (let i = 0; i < s[2]; i++) this.used[(at.layer * CELLS + s[1] + j) * CELLS + s[0] + i] = 0;
    at.slot = undefined;
  }

  /** `scale` shrinks the footprint when space is short. */
  add(tex: TextureSet, d: Decoded, scale = 1): Placement | null {
    const cw = TextureBank.span(d.albedo.w * scale, this.size), ch = TextureBank.span(d.albedo.h * scale, this.size);
    const slot = this.alloc(cw, ch);
    if (!slot) return null;
    const [layer, cx, cy] = slot, cell = this.size / CELLS, w = cw * cell, h = ch * cell;
    const whole = cw === CELLS && ch === CELLS, pad = whole ? 0 : Math.max(2, this.size / 128);
    const iw = w - pad * 2, ih = h - pad * 2, cut = (tex.alphaTest ?? 0) > 0;
    const alb = resize(d.albedo, iw, ih), orm = d.orm ? resize(d.orm, iw, ih) : null;
    const px = new Uint8Array(alb.data);
    for (let i = 3; i < px.length; i += 4) if (!cut) px[i] = orm ? orm.data[i]! : 255;
    if (cut) bleed(px, iw, ih);
    blit(this.A, this.size, layer, cx * cell, cy * cell, px, iw, ih, pad);

    const k = this.surfSize / this.size, sp = Math.round(pad * k), sw = w * k - sp * 2, sh = h * k - sp * 2;
    const nrm = d.normal ? resize(d.normal, sw, sh).data : null, o2 = d.orm ? resize(d.orm, sw, sh).data : null;
    const sf = new Uint8Array(sw * sh * 4);
    for (let i = 0; i < sf.length; i += 4) {
      sf[i] = nrm ? nrm[i]! : 128; sf[i + 1] = nrm ? nrm[i + 1]! : 128;
      sf[i + 2] = o2 ? o2[i]! : 255; sf[i + 3] = o2 ? o2[i + 1]! : 180;
    }
    blit(this.S, this.surfSize, layer, cx * cell * k, cy * cell * k, sf, sw, sh, sp);
    for (const t of [this.albedo, this.surface]) { t.addLayerUpdate(layer); t.needsUpdate = true; }

    const at: Placement = { layer, u0: (cx * cell + pad) / this.size, v0: (cy * cell + pad) / this.size, su: iw / this.size, sv: ih / this.size, slot: [cx, cy, cw, ch] };
    if (orm) {
      const O = orm.data, tap = (c: number) => (u: number, v: number) => O[(Math.min(ih - 1, Math.max(0, Math.floor(v * ih))) * iw + Math.min(iw - 1, Math.max(0, Math.floor(u * iw)))) * 4 + c]! / 255;
      at.metal = tap(2); at.ao = tap(0);
      if (cut) at.mask = tap(3);
    }
    return at;
  }

  dispose() { this.albedo.dispose(); this.surface.dispose(); }
}

function blit(D: Uint8Array, n: number, layer: number, x0: number, y0: number, src: Uint8Array, w: number, h: number, pad: number) {
  for (let y = -pad; y < h + pad; y++) {
    const s = Math.min(h - 1, Math.max(0, y)) * w * 4, d = ((layer * n + y0 + pad + y) * n + x0) * 4;
    D.set(src.subarray(s, s + w * 4), d + pad * 4);
    for (let i = 0; i < pad; i++) {
      D.copyWithin(d + i * 4, d + pad * 4, d + pad * 4 + 4);
      const e = d + (pad + w - 1) * 4; D.copyWithin(e + (i + 1) * 4, e, e + 4);
    }
  }
}

/** Fill fully transparent texels with the average covered colour so mips don't fringe. */
function bleed(px: Uint8Array, w: number, h: number) {
  let r = 0, g = 0, b = 0, n = 0, empty = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3]! > 127) { r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; n++; } else if (px[i + 3] === 0) empty++;
  }
  if (!n || empty < w * h * 0.02) return;
  r /= n; g /= n; b /= n;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 0 && px[i]! + px[i + 1]! + px[i + 2]! < 6) { px[i] = r; px[i + 1] = g; px[i + 2] = b; }
}
