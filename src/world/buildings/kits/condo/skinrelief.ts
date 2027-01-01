// Near-tier versions of the tower skins. They keep each skin's layout and give its members real depth.
import { trimBox } from '../../core/detail';
import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../core/sink';
import type { Surf } from '../../core/sink';
import { hash } from './common';
import type { Look } from './common';
import { finishOf, flatQ, sideQ } from './relief';
import type { Finish } from './relief';
import type { Face } from './tower';

const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM, RB = 3.1;

export const DEEP_SKINS = new Set(['boxes', 'stagger', 'ribs', 'checker', 'wave', 'slot']);

class Skin {
  readonly g; readonly f; readonly F: Finish; readonly hs: number; readonly floors: number;
  constructor(readonly L: Look, readonly face: Face, readonly budget: number) {
    this.g = L.ctx.g; this.f = face.f; this.F = finishOf(L);
    this.hs = Math.ceil((face.lo - 0.01) / L.fh) * L.fh; this.floors = Math.max(0, Math.floor((face.hi - this.hs) / L.fh + 0.05));
  }
  spec(o: Partial<FacadeSpec>) {
    const { p } = this.L, glow = p.glowMode === 'edges' || p.glowMode === 'bands' ? p.glowMode : 'none';
    return this.L.ctx.spec(p, { floor: this.L.fh, bay: RB, glowMode: glow, height: this.L.part.top, group: 1, panelVar: 0.45, reflect: 1.5, wobble: 0.45, blinds: 0.4, emit: 0.8, mat: 'metal', split: [2, 1], ...o });
  }
  /** Glazing behind modelled slabs. */
  doors(o: Partial<FacadeSpec> = {}) {
    return this.spec({ pattern: 'grid', win: [0.94, 0.84], sill: 0.08, recess: 0.05, wall: '#4a4c4e', trim: '#4a4c4e', autoRelief: false, ...o });
  }
  wall(slot: number, s0 = 0, s1 = this.f.len, lo = this.face.lo, hi = this.face.hi, d = 0, bay = RB, a0 = 1, a1 = 1) {
    const w = s1 - s0; if (w < 0.05 || hi - lo < 0.05) return;
    const k = (Math.max(1, Math.round(w / bay)) * bay) / w, u = (Math.round(this.face.s0 / bay) + this.face.i * 3) * bay - s0 * k;
    const A = (h: number) => clamp(0.62 + (this.f.y + h - this.L.ctx.b.groundY) / 260, 0.62, 1);
    this.g.facade(slot); this.g.rect(this.f, s0, lo, s1, hi, d, [u, 0, k], A(lo) * a0, A(hi) * a1);
  }
  /** Floors that `per` triangles each can cover. */
  rows(per: number) { return clamp(Math.floor(this.budget / Math.max(1, per)), 0, this.floors); }
  /** One balcony floor in front of the wall. */
  slab(s0: number, s1: number, h: number, d: number, S: Surf, ends = true) {
    const { g, f } = this;
    g.surf(S); trimBox(g, f, s0, h - 0.28, 0, s1, h + 0.04, d, TH | (ends ? F_LEFT | F_RIGHT : 0), 0.5);
  }
  /** Cheaper balustrade for tall towers. */
  cheapRail(s0: number, s1: number, h: number, d: number) {
    const { g, f } = this;
    g.surf(this.F.glass); g.rect(f, s0, h, s1, h + 0.6, d, undefined, 0.8, 1);
    g.surf(this.F.metal); g.rect(f, s0, h + 1.03, s1, h + 1.1, d);
  }
}

/** Draw a deep version of one face. Returns false to fall back to the shared skin. */
export function deepSkin(L: Look, face: Face, budget: number): boolean {
  const len = face.f.len, H = face.hi - face.lo;
  if (!DEEP_SKINS.has(L.skin) || len < 8 || H < 8 || budget < 200) return false;
  const K = new Skin(L, face, budget), { g, f, F, hs } = K, { p, fh } = L, key = L.seed + face.i * 131 + face.tier * 17;
  switch (L.skin) {
    case 'boxes': {
      const cols = Math.max(1, Math.round(len / 8)), w = len / cols, rows = Math.max(1, Math.round(H / (fh * 3))), rh = H / rows, d = 1.6, t = 0.6;
      const grey = mixHex(p.accent, p.wall, 0.5);
      const grid = L.ctx.spec(p, { pattern: 'grid', floor: fh, bay: RB, split: [2, 1], frameW: 2, wall: grey, trim: p.wall, win: [0.84, 0.74], sill: 0.14, recess: 1.5, glowMode: 'none' });
      const S: Surf = { mat: 'concrete', color: p.trim, glow: 0.04 }, D: Surf = { mat: 'concrete', color: shadeHex(grey, 0.9) };
      const inner = K.doors({ wall: shadeHex(p.accent, 0.8), trim: shadeHex(p.accent, 0.8) });
      const cells = Math.ceil((rows * cols) / 2), full = clamp(Math.floor((budget - cells * 24) / (cols * 30)), 0, rows);
      K.wall(inner, 0, len, face.lo, face.lo + full * rh, 0, RB, 0.9, 0.8); K.wall(grid, 0, len, face.lo + full * rh, face.hi);
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const a = j * w, b = a + w, h0 = face.lo + i * rh, h1 = Math.min(face.hi, h0 + rh), boxed = (i + j) % 2 === 0;
        if (boxed) {
          g.surf(S);
          trimBox(g, f, a, h0, 0, a + t, h1, d, TV, 0.55); trimBox(g, f, b - t, h0, 0, b, h1, d, TV, 0.55);
          trimBox(g, f, a + t, h0, 0, b - t, h0 + t, d, TH, 0.55); trimBox(g, f, a + t, h1 - t, 0, b - t, h1, d, TH, 0.55);
        }
        if (i >= full) continue;
        // balconies fill the boxes; the bays between them sit further back
        const e = boxed ? t : 0.05, lo = h0 + (boxed ? t : 0), hi = h1 - (boxed ? t : 0), z = boxed ? d - 0.25 : 0.9;
        const first = Math.ceil((lo + 1.2) / fh) * fh;
        if (!boxed) K.slab(a + e, b - e, lo + 0.28, z, D, false);
        for (let h = first; h < hi - 1.2; h += fh) K.slab(a + e, b - e, h, z, D, false);
        for (let h = first - fh; h < hi - 1.2; h += fh) {
          const y = Math.max(h, lo + (boxed ? 0 : 0.28)) + 0.04;
          if (y > hi - 1.2) continue;
          g.surf(D); g.rect(f, a + e, y, b - e, y + 0.4, z - 0.05, undefined, 0.85, 1);
          g.surf(F.metal); g.rect(f, a + e, y + 1.0, b - e, y + 1.08, z - 0.05);
        }
        if (!boxed) { g.surf(D); trimBox(g, f, (a + b) / 2 - 0.15, lo, 0, (a + b) / 2 + 0.15, hi, z + 0.05, TV, 0.55); }
      }
      return true;
    }
    case 'stagger': {
      const light = mixHex(p.trim, '#e6e8e6', 0.5), cool = mixHex(p.glass, '#b0c4d8', 0.55);
      K.wall(K.spec({ frit: 0.35, panelVar: 0.5, win: [0.96, 0.68], freeSpandrel: true, wall: mixHex(p.wall, p.glass, 0.15), trim: cool, frameW: 2 }));
      const per = Math.max(1, Math.round(len / 14)), seg = len / per, d = clamp(L.balc, 0.6, 1.2);
      const deep = K.rows(per * 22);
      for (let i = 0; i < K.floors; i++) for (let j = 0; j < per; j++) {
        const w = Math.min(seg, 7 + 11 * hash(key, i, j)), s = j * seg + (seg - w) * hash(key, i + 99, j), h = hs + i * fh;
        const S: Surf = { mat: 'metal', color: hash(key, i, j + 7) < 0.4 ? cool : light, rough: -0.2 };
        g.surf(S);
        if (i < deep) {
          trimBox(g, f, s, h - 0.25, 0, s + w, h + 0.35, d, TH | F_LEFT | F_RIGHT, 0.55);
          if ((i + j) % 4 === 0 && w > 6 && i + 1 < K.floors) {
            const k = s + w * 0.55 - 2.5, r = Math.min(1.6, fh * 0.5), e = s + w;
            g.quad(at(f, k, h + 0.35, d), at(f, e, h + 0.35 + r, d), at(f, e, h + 0.95 + r, d), at(f, k, h + 0.95, d));
            g.quad(at(f, k, h + 0.95, d), at(f, e, h + 0.95 + r, d), at(f, e, h + 0.95 + r, 0), at(f, k, h + 0.95, 0));
            g.quad(at(f, k, h + 0.35, 0), at(f, e, h + 0.35 + r, 0), at(f, e, h + 0.35 + r, d), at(f, k, h + 0.35, d), [0.6, 0.6, 0.85, 0.85]);
            sideQ(g, f, e, h + 0.35 + r, h + 0.95 + r, 0, d, 1);
          } else K.cheapRail(s, s + w, h + 0.35, d - 0.05);
        } else trimBox(g, f, s, h, 0, s + w, h + fh * 0.4, 0.5, F_FRONT | F_BOTTOM | F_TOP, 0.7);
      }
      return true;
    }
    case 'ribs': {
      const k = clamp(Math.round(len / 7), 1, 8), w = 0.7 + (p.fins[1] > 0 ? 0.3 : 0), d = Math.max(0.9, p.fins[1] + 0.3);
      const deep = K.rows(8 + k * 8), top = hs + deep * fh;
      const glass = K.spec({ pattern: 'vertical', win: [0.8, 0.95], wall: mixHex(p.frame, p.wall, 0.2), frameW: 3, split: [2, 2] });
      K.wall(K.doors(), 0, len, face.lo, top, 0, RB, 0.9, 0.8); K.wall(glass, 0, len, top, face.hi);
      const S: Surf = { mat: 'metal', color: mixHex(p.frame, p.trim, 0.4), scan: 'aluminium' }, pos = (i: number) => (k === 1 ? len / 2 : w / 2 + (i * (len - w)) / (k - 1));
      g.surf(S);
      for (let i = 0; i < k; i++) trimBox(g, f, pos(i) - w / 2, face.lo, 0, pos(i) + w / 2, face.hi, d, TV | F_BOTTOM, 0.6);
      for (let r = 0; r < deep; r++) {
        const h = hs + r * fh;
        K.slab(0, len, h, d * 0.8, { mat: 'concrete', color: p.trim });
        for (let i = 0; i + 1 < k; i++) if ((i + L.seed) % 2 === 0) K.cheapRail(pos(i) + w / 2, pos(i + 1) - w / 2, h + 0.04, d * 0.75);
      }
      g.surf(S);
      for (let r = deep; r < K.floors; r += 4) trimBox(g, f, 0, hs + r * fh - 0.4, 0, len, hs + r * fh + 0.3, d * 0.8, TH, 0.6);
      return true;
    }
    case 'checker': {
      const rows = Math.max(1, Math.round(H / (fh * 3))), rh = H / rows, cols = Math.max(1, Math.round(len / 7)), w = len / cols;
      K.wall(K.spec({ pattern: 'grid', win: [0.86, 0.74], sill: 0.13, wall: mixHex(p.wall, p.trim, 0.5), frameW: 2.5 }));
      const inner = K.doors(), far = K.spec({ pattern: 'balcony', wall: mixHex(p.accent, p.wall, 0.4), trim: p.wall, win: [0.92, 0.84], sill: 0.1, balustrade: 'glass' });
      const S: Surf = { mat: 'metal', color: p.frame, scan: 'aluminium' }, cells = Math.ceil((rows * cols) / 2), full = Math.floor((budget - cells * 16) / 30);
      let c = 0;
      for (let i = 0; i < rows; i++) for (let j = i % 2; j < cols; j += 2, c++) {
        const a = j * w + 0.4, b = (j + 1) * w - 0.4, h0 = face.lo + i * rh + 0.4, h1 = h0 + rh - 0.8, d = 1.3;
        g.surf(S);
        trimBox(g, f, a, h0, 0, a + 0.3, h1, d, TV, 0.55); trimBox(g, f, b - 0.3, h0, 0, b, h1, d, TV, 0.55);
        trimBox(g, f, a + 0.3, h0, 0, b - 0.3, h0 + 0.3, d, TH, 0.55); trimBox(g, f, a + 0.3, h1 - 0.3, 0, b - 0.3, h1, d, TH, 0.55);
        if (c >= full) { K.wall(far, a + 0.3, b - 0.3, h0 + 0.3, h1 - 0.3, 0.05); continue; }
        K.wall(inner, a + 0.3, b - 0.3, h0 + 0.3, h1 - 0.3, 0.03, RB, 0.85, 0.55);
        for (let h = Math.ceil((h0 + 1.8) / fh) * fh; h < h1 - 1.8; h += fh) K.slab(a + 0.3, b - 0.3, h, d - 0.1, S, false);
        for (let h = Math.floor((h0 + 0.3) / fh) * fh; h < h1 - 1.8; h += fh) K.cheapRail(a + 0.3, b - 0.3, Math.max(h, h0 + 0.3), d - 0.15);
      }
      return true;
    }
    case 'wave': {
      const pale = mixHex(p.trim, '#e4e4e0', 0.3), S: Surf = { mat: 'paint', color: pale };
      const deep = K.rows(14), top = hs + deep * fh;
      K.wall(K.doors(), 0, len, face.lo, top, 0, RB, 0.9, 0.8);
      K.wall(K.spec({ pattern: 'balcony', mat: 'concrete', wall: shadeHex(pale, 0.8), trim: pale, win: [0.97, 0.8], sill: 0.18, recess: 2.4, balustrade: 'glass', reflect: 1.1, panelVar: 0.2 }), 0, len, top, face.hi);
      for (let r = 0; r < deep; r++) { K.slab(0, len, hs + r * fh, 1.1, S); K.cheapRail(0, len, hs + r * fh + 0.04, 1.05); }
      const k = clamp(Math.round(len / 8) + 1, 3, 4), rows = Math.max(2, Math.round(H / (fh * 3.5))), bh = H / rows, d = 1.4, amp = clamp(len * 0.03, 0.7, 1.1), w = 0.6;
      g.surf(S);
      for (let j = 0; j < k; j++) {
        const c = j === 0 ? amp * 0.6 : j === k - 1 ? len - amp * 0.6 : (j * len) / (k - 1);
        for (let r = 0; r < rows; r++) {
          const sg = (r + j + face.tier) % 2 ? 1 : -1, wide = (r + j) % 2 ? w * 1.6 : w * 0.7, a = c - sg * amp, b = c + sg * amp, h0 = face.lo + r * bh, h1 = h0 + bh;
          g.quad(at(f, a - w, h0, d), at(f, a + w, h0, d), at(f, b + wide, h1, d), at(f, b - w, h1, d));
          g.quad(at(f, a - w, h0, 0), at(f, a - w, h0, d), at(f, b - w, h1, d), at(f, b - w, h1, 0), [0.6, 1, 1, 0.6]);
          g.quad(at(f, a + w, h0, d), at(f, a + w, h0, 0), at(f, b + wide, h1, 0), at(f, b + wide, h1, d), [1, 0.6, 0.6, 1]);
        }
      }
      return true;
    }
    case 'slot': {
      if (len < 20) return false;
      const c = len * 0.6, w = Math.min(2.2, len * 0.15), slot = L.ctx.spec(p, { floor: fh, bay: L.bay, glowMode: 'none' });
      K.wall(slot, 0, c - w, face.lo, face.hi, 0, L.bay); K.wall(slot, c + w, len, face.lo, face.hi, 0, L.bay);
      K.wall(K.doors({ glass: '#2e363a' }), c - w, c + w, face.lo, face.hi, -1.2, RB, 0.7, 0.7);
      g.surf(F.wall); sideQ(g, f, c - w, face.lo, face.hi, -1.2, 0, 1, 0.5); sideQ(g, f, c + w, face.lo, face.hi, -1.2, 0, -1, 0.5);
      flatQ(g, f, c - w, c + w, face.lo, -1.2, 0, true); flatQ(g, f, c - w, c + w, face.hi, -1.2, 0, false);
      g.surf(F.trim);
      for (let r = 0; r <= K.floors; r += 2) { const h = hs + r * fh; trimBox(g, f, 0, h - 0.2, 0, c - w, h + 0.1, 0.35, TH); trimBox(g, f, c + w, h - 0.2, 0, len, h + 0.1, 0.35, TH); }
      return true;
    }
  }
  return false;
}
